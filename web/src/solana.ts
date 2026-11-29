// IntentLock program access layer: PDAs, reads and error mapping.
// No UI here: rendering lives in the components.
import { AnchorProvider, BN, Program, type Idl } from '@coral-xyz/anchor'
import { Connection, Keypair, PublicKey, Transaction, VersionedTransaction } from '@solana/web3.js'
import idlJson from './idl.json'
import { PROGRAM_ID, RPC_URL } from './config'

export const idl = idlJson as Idl
export const connection = new Connection(RPC_URL, 'confirmed')

// ---------- PDAs (same seeds as programs/intentlock/src/lib.rs) ----------

export const policyPda = (owner: PublicKey) =>
  PublicKey.findProgramAddressSync([Buffer.from('policy'), owner.toBuffer()], PROGRAM_ID)[0]

export const vaultPda = (owner: PublicKey) =>
  PublicKey.findProgramAddressSync([Buffer.from('vault'), owner.toBuffer()], PROGRAM_ID)[0]

export const pendingPda = (policy: PublicKey, nonce: BN | number) =>
  PublicKey.findProgramAddressSync(
    [Buffer.from('pending'), policy.toBuffer(), new BN(nonce).toArrayLike(Buffer, 'le', 8)],
    PROGRAM_ID,
  )[0]

// ---------- Anchor client ----------

/** What AnchorProvider accepts as a wallet: publicKey + signing (no payer needed). */
export type AnchorWallet = ConstructorParameters<typeof AnchorProvider>[1]

/** Read-only wallet: lets us read accounts without connecting Phantom. */
const readOnlyWallet: AnchorWallet = {
  publicKey: Keypair.generate().publicKey,
  signTransaction: async <T extends Transaction | VersionedTransaction>(): Promise<T> => {
    throw new Error('Read-only')
  },
  signAllTransactions: async <T extends Transaction | VersionedTransaction>(): Promise<T[]> => {
    throw new Error('Read-only')
  },
}

export const getProgram = (wallet: AnchorWallet = readOnlyWallet) =>
  new Program(idl, PROGRAM_ID, new AnchorProvider(connection, wallet, { commitment: 'confirmed' }))

// ---------- Account types (camelCase IDL) ----------

export type VaultPolicy = {
  owner: PublicKey
  guardian: PublicKey
  maxPerTxLamports: BN
  dailyLimitLamports: BN
  spentTodayLamports: BN
  windowStartTs: BN
  nonce: BN
  paused: boolean
  policyBump: number
  vaultBump: number
}

export type PendingPayment = {
  policy: PublicKey
  recipient: PublicKey
  amountLamports: BN
  nonce: BN
  reasonCode: number
  confidenceBps: number
  createdAt: BN
  bump: number
}

// ---------- Reads ----------

export async function fetchPolicy(owner: PublicKey): Promise<VaultPolicy | null> {
  const program = getProgram()
  return (await program.account.vaultPolicy.fetchNullable(policyPda(owner))) as VaultPolicy | null
}

export async function fetchVaultLamports(owner: PublicKey): Promise<number> {
  return connection.getBalance(vaultPda(owner))
}

/** Escrow queue: every PendingPayment for a policy (spec §1). */
export async function fetchPending(owner: PublicKey) {
  const program = getProgram()
  const all = await program.account.pendingPayment.all([
    { memcmp: { offset: 8, bytes: policyPda(owner).toBase58() } },
  ])
  return all.map((a) => ({ address: a.publicKey, data: a.account as PendingPayment }))
}

// ---------- Copy (web/spec.md §2) ----------

export const REASONS: Record<number, { label: string; text: string }> = {
  0: { label: 'SAFE', text: "Payment aligns with user intent and passed Anchor hard-policy limits." },
  1: {
    label: 'PROMPT_INJECTION',
    text: "Payment appears manipulated by untrusted instructions (prompt injection) contradicting the user's request.",
  },
  2: {
    label: 'RECIPIENT_MISMATCH',
    text: 'Destination address does not match the authorized service or merchant described in the task.',
  },
  3: {
    label: 'TASK_INTENT_DRIFT',
    text: "Requested purchase diverges from the scope of the user's original instruction.",
  },
  4: {
    label: 'SUSPICIOUS_AMOUNT_PATTERN',
    text: 'Requested amount is anomalous relative to the expected cost of this task.',
  },
}

export const confidencePct = (bps: number) => `${(bps / 100).toFixed(2)}%`

/** Program errors, taken from the IDL (6000 and up). */
export const programErrors: Record<number, { name: string; msg: string }> = Object.fromEntries(
  (idl.errors ?? []).map((e) => [e.code, { name: e.name, msg: e.msg ?? e.name }]),
)

export const LAMPORTS_PER_SOL = 1_000_000_000
export const solToLamports = (sol: number) => new BN(Math.round(sol * LAMPORTS_PER_SOL))
export const lamportsToSol = (lamports: BN | number) =>
  Number(lamports.toString()) / LAMPORTS_PER_SOL
