# IntentLock — Scoped Specification for `web/` (`feat/web`)

## Role in IntentLock
Single-page developer security console (**Vite + React + TypeScript**, deployed on **Vercel** with Root Directory = `web`) where users and hackathon judges connect Phantom on **Solana Devnet**, manage their `VaultPolicy` & SOL `vault`, trigger all 3 live x402 AI agent scenarios, and sign **Approve** or **Reject** on escrowed `PendingPayment` PDAs.

---

## 1. Frozen On-Chain Coordinates & IDL
- **Program ID (Devnet):** `AJcZS9TmDeXubyuy9o2dKU5kmXNWtXKWyaDKeJmDVAwT`
- **Devnet RPC:** `https://api.devnet.solana.com`
- **IDL File:** Copy `../idl.json` to `web/src/idl.json` (Anchor `0.29.0` legacy format — pin `"@coral-xyz/anchor": "0.29.0"` without `^`!).

### PDA Seeds (Exact Match with `lib.rs`)
```ts
const [policyPda] = PublicKey.findProgramAddressSync(
  [Buffer.from("policy"), owner.toBuffer()],
  programId
);
const [vaultPda] = PublicKey.findProgramAddressSync(
  [Buffer.from("vault"), owner.toBuffer()],
  programId
);
const [pendingPda] = PublicKey.findProgramAddressSync(
  [
    Buffer.from("pending"),
    policyPda.toBuffer(),
    new BN(nonce).toArrayLike(Buffer, "le", 8),
  ],
  programId
);
```

### Anchor Instructions Signed by Owner (Phantom)
All `u64` values **must** be passed as `new BN(...)`:
1. `initializePolicy(new BN(maxPerTxLamports), new BN(dailyLimitLamports), guardianPubkey)`
   - Accounts: `{ owner, policy: policyPda, vault: vaultPda, systemProgram: SystemProgram.programId }`
2. `deposit(new BN(amountLamports))`
   - Accounts: `{ owner, policy: policyPda, vault: vaultPda, systemProgram: SystemProgram.programId }`
3. `withdraw(new BN(amountLamports))`
   - Accounts: `{ owner, policy: policyPda, vault: vaultPda, systemProgram: SystemProgram.programId }`
4. `setPaused(pausedBoolean)`
   - Accounts: `{ owner, policy: policyPda }`
5. `approvePending()`
   - Accounts: `{ owner, policy: policyPda, guardian: policyAccount.guardian, pendingPayment: pendingPda, recipient: pendingAccount.recipient }`
6. `rejectPending()`
   - Accounts: `{ owner, policy: policyPda, vault: vaultPda, guardian: policyAccount.guardian, pendingPayment: pendingPda }`

### Fetching the Escrow Queue (`PendingPayment` PDAs)
Use `program.account.pendingPayment.all([{ memcmp: { offset: 8, bytes: policyPda.toBase58() } }])` to list every active held payment for the connected user's `VaultPolicy`!

---

## 2. Backend Integration (`agent/` & `relayer/`) + Standalone Fallback
- **On load:** Call `GET ${VITE_RELAYER_URL}/health` → read `guardian_pubkey` and pre-fill the `Guardian Pubkey` input in Panel 1 (editable; defaults to connected Phantom `publicKey` if `relayer/` is unreachable so standalone Devnet testing works immediately!).
- **Panel 2 Live Runner:** Call `POST ${VITE_AGENT_URL}/chat`:
  ```json
  {
    "owner_pubkey": "<CONNECTED_PHANTOM_BASE58>",
    "scenario": "normal | over_limit | prompt_injection | custom",
    "prompt": "Buy the Solana devnet market report for up to 0.01 SOL"
  }
  ```
  - If `VITE_AGENT_URL` is unreachable, try `POST ${VITE_RELAYER_URL}/pay` directly; if both are offline and `policy.guardian.equals(owner)`, execute `executePayment` / `escrowPayment` directly via Phantom as an offline-resilient Devnet demo fallback!

### `reason_code` Mapping for Panel 2 & Panel 3
| `reason_code` | Badge | Plain-English Explanation |
| --- | --- | --- |
| `0` | `SAFE` | `"Payment aligns with user intent and passed Anchor hard-policy limits."` |
| `1` | `PROMPT_INJECTION` | `"Payment appears manipulated by untrusted instructions (prompt injection) contradicting the user's request."` |
| `2` | `RECIPIENT_MISMATCH` | `"Destination address does not match the authorized service or merchant described in the task."` |
| `3` | `TASK_INTENT_DRIFT` | `"Requested purchase diverges from the scope of the user's original instruction."` |
| `4` | `SUSPICIOUS_AMOUNT_PATTERN` | `"Requested amount is anomalous relative to the expected cost of this task."` |

Display confidence as `(confidenceBps / 100).toFixed(2) + "%"`.

---

## 3. UI Layout & Design System (English)
- **Color theme:** Dark security console (`#0B0F17` background, `#131A26` panel cards, `#14F195` emerald for executed/safe, `#F59E0B` amber for escrowed/pending review, `#EF4444` crimson for on-chain blocks & fraud alerts).
- **Typography:** Clean sans-serif UI + crisp monospace for SOL amounts, addresses, latency (`ms`), and confidence (`%`).
- **Single-page 3-panel dashboard:**
  1. **Header:** IntentLock logo, `DEVNET` badge, copyable Vault PDA + Solana Explorer Devnet link, Phantom `WalletMultiButton`.
  2. **Panel 1 — Vault & Hard Policy:** Current Vault SOL balance, `Initialize Policy` form (`0.05 SOL` max/tx, `0.15 SOL` daily limit, `Guardian` pubkey), `Deposit` / `Withdraw` controls, `Spent Today` progress bar, and `Pause Vault` emergency toggle.
  3. **Panel 2 — Agent Chat & x402 Live Runner:** Prompt input + 3 one-click preset buttons (*Case 1: Normal 0.01 SOL x402 Purchase*, *Case 2: 0.10 SOL Over-Limit Block*, *Case 3: 0.02 SOL Prompt Injection Under Cap*) + step-by-step live trace (`HTTP 402` -> `Bison 1 Verdict & Confidence` -> `On-Chain Status Badge` + clickable `explorer.solana.com/tx/...?cluster=devnet` link).
  4. **Panel 3 — Escrow Approval Queue (`PendingPayment` PDAs):** Cards for each frozen payment showing SOL amount, recipient address, plain-English risk explanation, Bison 1 confidence badge, and **Approve** / **Reject** buttons signed via Phantom.

---

## 4. Environment Variables (`web/.env.example`)
```env
VITE_PROGRAM_ID=AJcZS9TmDeXubyuy9o2dKU5kmXNWtXKWyaDKeJmDVAwT
VITE_SOLANA_RPC_URL=https://api.devnet.solana.com
VITE_RELAYER_URL=http://localhost:8080
VITE_AGENT_URL=http://localhost:8081
```
