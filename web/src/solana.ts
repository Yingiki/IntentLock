// Capa de acceso al programa IntentLock: PDAs, lecturas y mapeo de errores.
// Sin interfaz: la UI se decide aparte.
import { AnchorProvider, BN, Program, type Idl, type Wallet } from '@coral-xyz/anchor'
import { Connection, Keypair, PublicKey, Transaction, VersionedTransaction } from '@solana/web3.js'
import idlJson from './idl.json'
import { PROGRAM_ID, RPC_URL } from './config'

export const idl = idlJson as Idl
export const connection = new Connection(RPC_URL, 'confirmed')

// ---------- PDAs (mismas seeds que programs/intentlock/src/lib.rs) ----------

export const policyPda = (owner: PublicKey) =>
  PublicKey.findProgramAddressSync([Buffer.from('policy'), owner.toBuffer()], PROGRAM_ID)[0]

export const vaultPda = (owner: PublicKey) =>
  PublicKey.findProgramAddressSync([Buffer.from('vault'), owner.toBuffer()], PROGRAM_ID)[0]

export const pendingPda = (policy: PublicKey, nonce: BN | number) =>
  PublicKey.findProgramAddressSync(
    [Buffer.from('pending'), policy.toBuffer(), new BN(nonce).toArrayLike(Buffer, 'le', 8)],
    PROGRAM_ID,
  )[0]

// ---------- Cliente de Anchor ----------

/** Wallet de solo lectura: permite leer cuentas sin conectar Phantom. */
const readOnlyWallet: Wallet = {
  publicKey: Keypair.generate().publicKey,
  payer: Keypair.generate(),
  signTransaction: async <T extends Transaction | VersionedTransaction>(): Promise<T> => {
    throw new Error('Solo lectura')
  },
  signAllTransactions: async <T extends Transaction | VersionedTransaction>(): Promise<T[]> => {
    throw new Error('Solo lectura')
  },
}

export const getProgram = (wallet: Wallet = readOnlyWallet) =>
  new Program(idl, PROGRAM_ID, new AnchorProvider(connection, wallet, { commitment: 'confirmed' }))

// ---------- Tipos de cuentas (IDL en camelCase) ----------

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

// ---------- Lecturas ----------

export async function fetchPolicy(owner: PublicKey): Promise<VaultPolicy | null> {
  const program = getProgram()
  return (await program.account.vaultPolicy.fetchNullable(policyPda(owner))) as VaultPolicy | null
}

export async function fetchVaultLamports(owner: PublicKey): Promise<number> {
  return connection.getBalance(vaultPda(owner))
}

/** Cola de escrow: todas las PendingPayment de una política (spec §1). */
export async function fetchPending(owner: PublicKey) {
  const program = getProgram()
  const all = await program.account.pendingPayment.all([
    { memcmp: { offset: 8, bytes: policyPda(owner).toBase58() } },
  ])
  return all.map((a) => ({ address: a.publicKey, data: a.account as PendingPayment }))
}

// ---------- Textos (web/spec.md §2) ----------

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

/** Errores del programa, desde el IDL (6000 en adelante). */
export const programErrors: Record<number, { name: string; msg: string }> = Object.fromEntries(
  (idl.errors ?? []).map((e) => [e.code, { name: e.name, msg: e.msg ?? e.name }]),
)

export const LAMPORTS_PER_SOL = 1_000_000_000
export const solToLamports = (sol: number) => new BN(Math.round(sol * LAMPORTS_PER_SOL))
export const lamportsToSol = (lamports: BN | number) =>
  Number(lamports.toString()) / LAMPORTS_PER_SOL
