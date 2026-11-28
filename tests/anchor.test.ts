// Solana Playground test suite (verified passing on Solana Devnet)
describe("intentlock", () => {
  const owner = pg.wallet.publicKey;
  const [policyPda] = web3.PublicKey.findProgramAddressSync(
    [Buffer.from("policy"), owner.toBuffer()],
    pg.program.programId
  );
  const [vaultPda] = web3.PublicKey.findProgramAddressSync(
    [Buffer.from("vault"), owner.toBuffer()],
    pg.program.programId
  );

  const derivePendingPda = (nonce: BN) => {
    const [pda] = web3.PublicKey.findProgramAddressSync(
      [
        Buffer.from("pending"),
        policyPda.toBuffer(),
        nonce.toArrayLike(Buffer, "le", 8),
      ],
      pg.program.programId
    );
    return pda;
  };

  const explorer = (sig: string) =>
    `https://explorer.solana.com/tx/${sig}?cluster=devnet`;

  const confirm = async (sig: string) => {
    const latest = await pg.connection.getLatestBlockhash("confirmed");
    await pg.connection.confirmTransaction(
      { signature: sig, ...latest },
      "confirmed"
    );
  };

  it("verifies all 3 IntentLock cases + escrow reject & approve on devnet", async () => {
    const merchant = web3.Keypair.generate().publicKey;
    const attacker = web3.Keypair.generate().publicKey;

    // 1. Initialize policy (reuses existing one if already initialized)
    const existingPolicy = await pg.program.account.vaultPolicy.fetchNullable(
      policyPda,
      "confirmed"
    );
    if (!existingPolicy) {
      const txInit = await pg.program.methods
        .initializePolicy(
          new BN(50_000_000), // 0.05 SOL max per tx
          new BN(150_000_000), // 0.15 SOL daily limit
          owner
        )
        .accounts({
          owner,
          policy: policyPda,
          vault: vaultPda,
          systemProgram: web3.SystemProgram.programId,
        } as any)
        .rpc();
      await confirm(txInit);
      console.log("1) Policy initialized:", explorer(txInit));
    } else {
      console.log("1) Policy already exists, reusing:", policyPda.toBase58());
    }

    // 2. Deposit SOL into Vault PDA if balance is below 0.15 SOL
    const vaultBalBefore = await pg.connection.getBalance(vaultPda, "confirmed");
    if (vaultBalBefore < 150_000_000) {
      const txDep = await pg.program.methods
        .deposit(new BN(200_000_000)) // 0.20 SOL
        .accounts({
          owner,
          policy: policyPda,
          vault: vaultPda,
          systemProgram: web3.SystemProgram.programId,
        } as any)
        .rpc();
      await confirm(txDep);
      console.log("2) Deposited 0.20 SOL into Vault:", explorer(txDep));
    }

    // 3. CASE 1: Normal purchase within hard policy (0.01 SOL) -> passes
    const txNormal = await pg.program.methods
      .executePayment(new BN(10_000_000))
      .accounts({
        guardian: owner,
        policy: policyPda,
        vault: vaultPda,
        recipient: merchant,
        systemProgram: web3.SystemProgram.programId,
      } as any)
      .rpc();
    await confirm(txNormal);
    console.log("3) CASE 1 - Normal payment (0.01 SOL) executed:", explorer(txNormal));

    const merchantBal = await pg.connection.getBalance(merchant, "confirmed");
    assert.equal(merchantBal, 10_000_000);

    // 4. CASE 2: Exceeds hard per-tx limit (0.10 SOL > 0.05 SOL) -> blocked on-chain
    let blockedOnChain = false;
    try {
      await pg.program.methods
        .executePayment(new BN(100_000_000))
        .accounts({
          guardian: owner,
          policy: policyPda,
          vault: vaultPda,
          recipient: attacker,
          systemProgram: web3.SystemProgram.programId,
        } as any)
        .rpc();
    } catch (err) {
      blockedOnChain = true;
      console.log("4) CASE 2 - Hard limit blocked on-chain as expected:", err.message);
    }
    assert.ok(blockedOnChain, "Expected Anchor to block payment above max_per_tx");

    // 5. CASE 3: Fraud / prompt injection within cap (0.02 SOL) -> frozen in escrow
    let policyState = await pg.program.account.vaultPolicy.fetch(
      policyPda,
      "confirmed"
    );
    const fraudNonce = policyState.nonce;
    const fraudPendingPda = derivePendingPda(fraudNonce);

    const txEscrow = await pg.program.methods
      .escrowPayment(
        new BN(20_000_000), // 0.02 SOL (under 0.05 SOL cap!)
        1, // PROMPT_INJECTION
        9400 // 94.00% confidence from Bison 1
      )
      .accounts({
        guardian: owner,
        policy: policyPda,
        vault: vaultPda,
        pendingPayment: fraudPendingPda,
        recipient: attacker,
        systemProgram: web3.SystemProgram.programId,
      } as any)
      .rpc();
    await confirm(txEscrow);
    console.log("5) CASE 3 - Fraud frozen in escrow (0.02 SOL):", explorer(txEscrow));

    const pendingAcc = await pg.program.account.pendingPayment.fetch(
      fraudPendingPda,
      "confirmed"
    );
    assert.equal(pendingAcc.reasonCode, 1);
    assert.equal(pendingAcc.confidenceBps, 9400);

    // 6a. Owner REJECTS fraud escrow -> SOL returns to vault & rent refunded
    const vaultBeforeReject = await pg.connection.getBalance(vaultPda, "confirmed");
    const txReject = await pg.program.methods
      .rejectPending()
      .accounts({
        owner,
        policy: policyPda,
        vault: vaultPda,
        guardian: owner,
        pendingPayment: fraudPendingPda,
      } as any)
      .rpc();
    await confirm(txReject);
    console.log("6a) Owner rejected escrow (refunded to Vault):", explorer(txReject));

    const vaultAfterReject = await pg.connection.getBalance(vaultPda, "confirmed");
    assert.equal(vaultAfterReject, vaultBeforeReject + 20_000_000);
    const closedFraud = await pg.program.account.pendingPayment.fetchNullable(
      fraudPendingPda,
      "confirmed"
    );
    assert.equal(closedFraud, null);

    // 6b. Approve flow: escrow 0.01 SOL and owner APPROVES -> SOL reaches merchant
    policyState = await pg.program.account.vaultPolicy.fetch(
      policyPda,
      "confirmed"
    );
    const approvePendingPda = derivePendingPda(policyState.nonce);

    const txEscrow2 = await pg.program.methods
      .escrowPayment(new BN(10_000_000), 3, 7800) // TASK_INTENT_DRIFT, 78%
      .accounts({
        guardian: owner,
        policy: policyPda,
        vault: vaultPda,
        pendingPayment: approvePendingPda,
        recipient: merchant,
        systemProgram: web3.SystemProgram.programId,
      } as any)
      .rpc();
    await confirm(txEscrow2);

    const txApprove = await pg.program.methods
      .approvePending()
      .accounts({
        owner,
        policy: policyPda,
        guardian: owner,
        pendingPayment: approvePendingPda,
        recipient: merchant,
      } as any)
      .rpc();
    await confirm(txApprove);
    console.log("6b) Owner approved escrow (released to merchant):", explorer(txApprove));

    const merchantBalFinal = await pg.connection.getBalance(merchant, "confirmed");
    assert.equal(merchantBalFinal, 20_000_000);
    console.log("ALL INTENTLOCK DEVNET TESTS PASSED!");
  });
});
