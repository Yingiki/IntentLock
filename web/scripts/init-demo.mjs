#!/usr/bin/env node
// Crea (o revisa) la cuenta de demo de IntentLock en devnet:
//   1. initializePolicy: tope por pago, tope diario y guardián (el relayer).
//   2. deposit: carga SOL en el vault de la demo.
//
// Uso:
//   node scripts/init-demo.mjs --owner ~/intentlock-demo-owner.json --guardian <PUBKEY_DEL_GUARDIAN>
// Opciones:
//   --max 0.05       tope por pago en SOL
//   --daily 0.15     tope diario en SOL
//   --deposit 0.3    SOL a depositar en el vault (0 para no depositar)
//   --rpc <url>      RPC de devnet (por defecto https://api.devnet.solana.com)
//   --dry-run        arma las instrucciones y las muestra, sin enviar nada
//
// La llave del dueño nunca se sube al repo. El guardián NO se puede cambiar
// después de crear la política: revisa bien su dirección antes de correrlo.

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
  console.error('Falta --owner <archivo.json> o --guardian <pubkey>. Ver el encabezado del script.')
  process.exit(1)
}

const sol = (x) => new BN(Math.round(x * LAMPORTS_PER_SOL))
const explorerTx = (sig) => `https://explorer.solana.com/tx/${sig}?cluster=devnet`
const explorerAddr = (a) => `https://explorer.solana.com/address/${a}?cluster=devnet`

// ---------- cuentas ----------
const owner = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(ownerPath, 'utf8'))))
const guardian = new PublicKey(guardianArg)
const [policy] = PublicKey.findProgramAddressSync([Buffer.from('policy'), owner.publicKey.toBuffer()], PROGRAM_ID)
const [vault] = PublicKey.findProgramAddressSync([Buffer.from('vault'), owner.publicKey.toBuffer()], PROGRAM_ID)

const connection = new Connection(rpc, 'confirmed')
const program = new Program(idl, PROGRAM_ID, new AnchorProvider(connection, new Wallet(owner), { commitment: 'confirmed' }))

console.log('Dueño de demo :', owner.publicKey.toBase58())
console.log('Guardián      :', guardian.toBase58())
console.log('Policy PDA    :', policy.toBase58())
console.log('Vault PDA     :', vault.toBase58())
console.log(`Límites       : ${maxSol} SOL por pago, ${dailySol} SOL diarios; depósito ${depositSol} SOL\n`)

if (!(maxSol > 0 && dailySol >= maxSol && depositSol >= 0)) {
  console.error('Límites inválidos: max > 0 y daily >= max.')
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

// ---------- dry run: solo muestra lo que se enviaría ----------
if (dryRun) {
  for (const [name, builder] of [['initializePolicy', initIx], ['deposit', depositIx]]) {
    const ix = await builder().instruction()
    console.log(`${name}: ${ix.data.length} bytes de datos`)
    ix.keys.forEach((k) => console.log(`  ${k.pubkey.toBase58()}  signer=${k.isSigner} writable=${k.isWritable}`))
  }
  console.log('\n--dry-run: no se envió nada.')
  process.exit(0)
}

// ---------- 1. política ----------
const existing = await program.account.vaultPolicy.fetchNullable(policy)
let shouldDeposit = depositSol > 0
if (existing) {
  console.log('La política ya existe; no se vuelve a crear.')
  if (!existing.guardian.equals(guardian)) {
    console.error(`OJO: la política tiene otro guardián (${existing.guardian.toBase58()}) y no se puede cambiar.`)
    process.exit(1)
  }
  // Con la política ya creada, solo se deposita si se pide explícitamente con --deposit.
  shouldDeposit = shouldDeposit && args.includes('--deposit')
  if (!shouldDeposit) console.log('No se deposita de nuevo (usa --deposit <SOL> para agregar fondos).')
} else {
  const sig = await initIx().rpc()
  console.log('initializePolicy OK:', explorerTx(sig))
}

// ---------- 2. depósito ----------
if (shouldDeposit) {
  const ownerBalance = await connection.getBalance(owner.publicKey)
  const needed = Math.round(depositSol * LAMPORTS_PER_SOL)
  if (ownerBalance < needed + 10_000) {
    console.error(
      `El dueño tiene ${ownerBalance / LAMPORTS_PER_SOL} SOL y no alcanza para depositar ${depositSol} SOL más la comisión.`,
    )
    process.exit(1)
  }
  const sig = await depositIx().rpc()
  console.log('deposit OK          :', explorerTx(sig))
}

const balance = await connection.getBalance(vault)
console.log(`\nSaldo del vault: ${balance / LAMPORTS_PER_SOL} SOL  ${explorerAddr(vault.toBase58())}`)
console.log('\nPara web/.env y para el agente:')
console.log(`VITE_DEMO_OWNER=${owner.publicKey.toBase58()}`)
