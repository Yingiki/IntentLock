// Owner-signed actions for visitors who use their own wallet. Every transaction here is
// signed in the visitor's Phantom: the relayer never holds their key.
import { BN } from '@coral-xyz/anchor'
import { PublicKey, SystemProgram } from '@solana/web3.js'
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
  return program.methods
    .initializePolicy(lamports(OWN_MAX_PER_TX_SOL), lamports(OWN_DAILY_LIMIT_SOL), guardian)
    .accounts(accounts)
    .postInstructions([deposit])
    .rpc()
}

/** Withdraws everything from the visitor's vault back to their wallet. */
export async function withdrawAll(phantom: PhantomProvider, owner: PublicKey) {
  const amount = await connection.getBalance(vaultPda(owner))
  if (amount === 0) throw new Error('Your vault is already empty.')
  const program = getProgram(toWallet(phantom, owner))
  return program.methods
    .withdraw(new BN(amount))
    .accounts({ owner, policy: policyPda(owner), vault: vaultPda(owner), systemProgram: SystemProgram.programId })
    .rpc()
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
  return program.methods
    .approvePending()
    .accounts({
      owner,
      policy: policyPda(owner),
      guardian: policy.guardian,
      pendingPayment: pendingAddress,
      recipient: pending.recipient,
    })
    .rpc()
}

/** Owner rejects a held payment: funds go back to the vault, rent goes back to the guardian. */
export async function rejectAsOwner(phantom: PhantomProvider, owner: PublicKey, policy: VaultPolicy, pendingAddress: PublicKey) {
  const program = getProgram(toWallet(phantom, owner))
  return program.methods
    .rejectPending()
    .accounts({
      owner,
      policy: policyPda(owner),
      vault: vaultPda(owner),
      guardian: policy.guardian,
      pendingPayment: pendingAddress,
    })
    .rpc()
}

/** Phantom rejects with code 4001 when the user closes the approval window. */
export const isUserRejection = (e: unknown) =>
  typeof e === 'object' && e !== null && ((e as { code?: number }).code === 4001 || /reject/i.test(String(e)))
