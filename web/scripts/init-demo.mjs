#!/usr/bin/env node
// Creates (or checks) the IntentLock demo account on devnet:
//   1. initializePolicy: per-payment cap, daily cap and guardian (the relayer).
//   2. deposit: funds the demo vault with SOL.
//
// Usage:
//   node scripts/init-demo.mjs --owner ~/intentlock-demo-owner.json --guardian <GUARDIAN_PUBKEY>
// Options:
//   --max 0.05       per-payment cap in SOL
//   --daily 0.15     daily cap in SOL
//   --deposit 0.3    SOL to deposit into the vault (0 to skip)
//   --rpc <url>      devnet RPC (default https://api.devnet.solana.com)
//   --dry-run        builds and prints the instructions without sending anything
//
// The owner key is never committed. The guardian CANNOT be changed
// after the policy is created: double-check its address before running.

import anchorPkg from '@coral-xyz/anchor'
import { Connection, Keypair, PublicKey, SystemProgram } from '@solana/web3.js'
import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'

const { AnchorProvider, BN, Program, Wallet } = anchorPkg
const idl = JSON.parse(readFileSync(new URL('../src/idl.json', import.meta.url), 'utf8'))
const PROGRAM_ID = new PublicKey('AJcZS9TmDeXubyuy9o2dKU5kmXNWtXKWyaDKeJmDVAwT')
const LAMPORTS_PER_SOL = 1_000_000_000

// ---------- argumentos ----------
const args = process.argv.slice(2)
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`)
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback
}
const dryRun = args.includes('--dry-run')
const ownerPath = opt('owner')?.replace(/^~/, homedir())
const guardianArg = opt('guardian')
const maxSol = Number(opt('max', '0.05'))
const dailySol = Number(opt('daily', '0.15'))
const depositSol = Number(opt('deposit', '0.3'))
const rpc = opt('rpc', 'https://api.devnet.solana.com')

if (!ownerPath || !guardianArg) {
  console.error('Missing --owner <file.json> or --guardian <pubkey>. See the script header.')
  process.exit(1)
}

const sol = (x) => new BN(Math.round(x * LAMPORTS_PER_SOL))
const explorerTx = (sig) => `https://explorer.solana.com/tx/${sig}?cluster=devnet`
const explorerAddr = (a) => `https://explorer.solana.com/address/${a}?cluster=devnet`

// ---------- accounts ----------
const owner = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(ownerPath, 'utf8'))))
const guardian = new PublicKey(guardianArg)
const [policy] = PublicKey.findProgramAddressSync([Buffer.from('policy'), owner.publicKey.toBuffer()], PROGRAM_ID)
const [vault] = PublicKey.findProgramAddressSync([Buffer.from('vault'), owner.publicKey.toBuffer()], PROGRAM_ID)

const connection = new Connection(rpc, 'confirmed')
const program = new Program(idl, PROGRAM_ID, new AnchorProvider(connection, new Wallet(owner), { commitment: 'confirmed' }))

console.log('Demo owner    :', owner.publicKey.toBase58())
console.log('Guardian      :', guardian.toBase58())
console.log('Policy PDA    :', policy.toBase58())
console.log('Vault PDA     :', vault.toBase58())
console.log(`Limits        : ${maxSol} SOL per payment, ${dailySol} SOL per day; deposit ${depositSol} SOL\n`)

if (!(maxSol > 0 && dailySol >= maxSol && depositSol >= 0)) {
  console.error('Invalid limits: max > 0 and daily >= max.')
  process.exit(1)
}

const initIx = () =>
  program.methods
    .initializePolicy(sol(maxSol), sol(dailySol), guardian)
    .accounts({ owner: owner.publicKey, policy, vault, systemProgram: SystemProgram.programId })

const depositIx = () =>
  program.methods
    .deposit(sol(depositSol))
    .accounts({ owner: owner.publicKey, policy, vault, systemProgram: SystemProgram.programId })

// ---------- dry run: only prints what would be sent ----------
if (dryRun) {
  for (const [name, builder] of [['initializePolicy', initIx], ['deposit', depositIx]]) {
    const ix = await builder().instruction()
    console.log(`${name}: ${ix.data.length} bytes of data`)
    ix.keys.forEach((k) => console.log(`  ${k.pubkey.toBase58()}  signer=${k.isSigner} writable=${k.isWritable}`))
  }
  console.log('\n--dry-run: nothing was sent.')
  process.exit(0)
}

// ---------- 1. policy ----------
const existing = await program.account.vaultPolicy.fetchNullable(policy)
let shouldDeposit = depositSol > 0
if (existing) {
  console.log('Policy already exists; not creating it again.')
  if (!existing.guardian.equals(guardian)) {
    console.error(`WARNING: the policy has a different guardian (${existing.guardian.toBase58()}) and it cannot be changed.`)
    process.exit(1)
  }
  // If the policy already exists, only deposit when --deposit is passed explicitly.
  shouldDeposit = shouldDeposit && args.includes('--deposit')
  if (!shouldDeposit) console.log('Skipping deposit (use --deposit <SOL> to add funds).')
} else {
  const sig = await initIx().rpc()
  console.log('initializePolicy OK:', explorerTx(sig))
}

// ---------- 2. deposit ----------
if (shouldDeposit) {
  const ownerBalance = await connection.getBalance(owner.publicKey)
  const needed = Math.round(depositSol * LAMPORTS_PER_SOL)
  if (ownerBalance < needed + 10_000) {
    console.error(
      `The owner has ${ownerBalance / LAMPORTS_PER_SOL} SOL, not enough to deposit ${depositSol} SOL plus fees.`,
    )
    process.exit(1)
  }
  const sig = await depositIx().rpc()
  console.log('deposit OK          :', explorerTx(sig))
}

const balance = await connection.getBalance(vault)
console.log(`\nVault balance: ${balance / LAMPORTS_PER_SOL} SOL  ${explorerAddr(vault.toBase58())}`)
console.log('\nFor web/.env and the agent:')
console.log(`VITE_DEMO_OWNER=${owner.publicKey.toBase58()}`)
