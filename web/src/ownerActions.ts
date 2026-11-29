// Owner-signed actions for visitors who use their own wallet. Every transaction here is
// signed and sent by the visitor's Phantom: the relayer never holds their key.
import { BN } from '@coral-xyz/anchor'
import { PublicKey, SystemProgram, type Transaction } from '@solana/web3.js'
import type { PhantomProvider } from './phantom'
import { connection, getProgram, policyPda, vaultPda, type AnchorWallet, type PendingPayment, type VaultPolicy } from './solana'

// Same limits as the demo account, so the three cases behave the same way.
export const OWN_MAX_PER_TX_SOL = 0.05
export const OWN_DAILY_LIMIT_SOL = 0.15
export const OWN_DEPOSIT_SOL = 0.1
const LAMPORTS_PER_SOL = 1_000_000_000

const toWallet = (phantom: PhantomProvider, owner: PublicKey): AnchorWallet => ({
  publicKey: owner,
  signTransaction: (tx) => phantom.signTransaction(tx),
  signAllTransactions: (txs) => phantom.signAllTransactions(txs),
})

const lamports = (sol: number) => new BN(Math.round(sol * LAMPORTS_PER_SOL))

const CONFIRM_TIMEOUT_MS = 60_000

/**
 * Phantom signs AND sends through its own RPC. Sending the signed transaction ourselves
 * through the public devnet RPC fails with "Blockhash not found" when Phantom adds a
 * priority fee and refreshes the blockhash from a newer node. We then wait for confirmation.
 */
async function sendWithPhantom(phantom: PhantomProvider, owner: PublicKey, tx: Transaction): Promise<string> {
  tx.feePayer = owner
  tx.recentBlockhash = (await connection.getLatestBlockhash('confirmed')).blockhash
  const { signature } = await phantom.signAndSendTransaction(tx, { maxRetries: 5 })

  const deadline = Date.now() + CONFIRM_TIMEOUT_MS
  while (Date.now() < deadline) {
    const { value } = await connection.getSignatureStatuses([signature])
    const status = value[0]
    if (status?.err) throw new Error(`Transaction failed on-chain: ${JSON.stringify(status.err)}`)
    if (status?.confirmationStatus === 'confirmed' || status?.confirmationStatus === 'finalized') return signature
    await new Promise((r) => setTimeout(r, 1_500))
  }
  throw new Error(`Sent, but not confirmed after 60 s. Check it on Explorer: ${signature}`)
}

/** Creates the visitor's policy (guardian = the relayer's guardian) and funds the vault, in one transaction. */
export async function createGuardedVault(phantom: PhantomProvider, owner: PublicKey, guardian: PublicKey) {
  const program = getProgram(toWallet(phantom, owner))
  const accounts = {
    owner,
    policy: policyPda(owner),
    vault: vaultPda(owner),
    systemProgram: SystemProgram.programId,
  }
  const deposit = await program.methods.deposit(lamports(OWN_DEPOSIT_SOL)).accounts(accounts).instruction()
  const tx = await program.methods
    .initializePolicy(lamports(OWN_MAX_PER_TX_SOL), lamports(OWN_DAILY_LIMIT_SOL), guardian)
    .accounts(accounts)
    .postInstructions([deposit])
    .transaction()
  return sendWithPhantom(phantom, owner, tx)
}

/** Withdraws everything from the visitor's vault back to their wallet. */
export async function withdrawAll(phantom: PhantomProvider, owner: PublicKey) {
  const amount = await connection.getBalance(vaultPda(owner))
  if (amount === 0) throw new Error('Your vault is already empty.')
  const program = getProgram(toWallet(phantom, owner))
  const tx = await program.methods
    .withdraw(new BN(amount))
    .accounts({ owner, policy: policyPda(owner), vault: vaultPda(owner), systemProgram: SystemProgram.programId })
    .transaction()
  return sendWithPhantom(phantom, owner, tx)
}

/** Owner approves a held payment: funds go to the recipient, rent goes back to the guardian. */
export async function approveAsOwner(
  phantom: PhantomProvider,
  owner: PublicKey,
  policy: VaultPolicy,
  pendingAddress: PublicKey,
  pending: PendingPayment,
) {
  const program = getProgram(toWallet(phantom, owner))
  const tx = await program.methods
    .approvePending()
    .accounts({
      owner,
      policy: policyPda(owner),
      guardian: policy.guardian,
      pendingPayment: pendingAddress,
      recipient: pending.recipient,
    })
    .transaction()
  return sendWithPhantom(phantom, owner, tx)
}

/** Owner rejects a held payment: funds go back to the vault, rent goes back to the guardian. */
export async function rejectAsOwner(phantom: PhantomProvider, owner: PublicKey, policy: VaultPolicy, pendingAddress: PublicKey) {
  const program = getProgram(toWallet(phantom, owner))
  const tx = await program.methods
    .rejectPending()
    .accounts({
      owner,
      policy: policyPda(owner),
      vault: vaultPda(owner),
      guardian: policy.guardian,
      pendingPayment: pendingAddress,
    })
    .transaction()
  return sendWithPhantom(phantom, owner, tx)
}

/** Phantom rejects with code 4001 when the user closes the approval window. */
export const isUserRejection = (e: unknown) =>
  typeof e === 'object' && e !== null && ((e as { code?: number }).code === 4001 || /reject/i.test(String(e)))
