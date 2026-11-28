#!/usr/bin/env node
// Withdraws SOL from a demo policy's vault back to its owner.
//
// Usage:
//   node scripts/withdraw-demo.mjs --owner ~/intentlock-demo-owner.json            (withdraws everything)
//   node scripts/withdraw-demo.mjs --owner ~/intentlock-demo-owner.json --amount 0.1
// Options:
//   --rpc <url>   devnet RPC (default https://api.devnet.solana.com)
//   --dry-run     prints what it would do without sending anything

import anchorPkg from '@coral-xyz/anchor'
import { Connection, Keypair, PublicKey, SystemProgram } from '@solana/web3.js'
import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'

const { AnchorProvider, BN, Program, Wallet } = anchorPkg
const idl = JSON.parse(readFileSync(new URL('../src/idl.json', import.meta.url), 'utf8'))
const PROGRAM_ID = new PublicKey('AJcZS9TmDeXubyuy9o2dKU5kmXNWtXKWyaDKeJmDVAwT')
const LAMPORTS_PER_SOL = 1_000_000_000

const args = process.argv.slice(2)
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`)
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback
}
const ownerPath = opt('owner')?.replace(/^~/, homedir())
if (!ownerPath) {
  console.error('Falta --owner <archivo.json>.')
  process.exit(1)
}

const owner = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(ownerPath, 'utf8'))))
const [policy] = PublicKey.findProgramAddressSync([Buffer.from('policy'), owner.publicKey.toBuffer()], PROGRAM_ID)
const [vault] = PublicKey.findProgramAddressSync([Buffer.from('vault'), owner.publicKey.toBuffer()], PROGRAM_ID)
const connection = new Connection(opt('rpc', 'https://api.devnet.solana.com'), 'confirmed')
const program = new Program(idl, PROGRAM_ID, new AnchorProvider(connection, new Wallet(owner), { commitment: 'confirmed' }))

const vaultLamports = await connection.getBalance(vault)
// Without --amount it withdraws everything: the program allows emptying the vault.
const amount = opt('amount') ? Math.round(Number(opt('amount')) * LAMPORTS_PER_SOL) : vaultLamports

console.log('Owner   :', owner.publicKey.toBase58())
console.log('Vault   :', vault.toBase58(), `(${vaultLamports / LAMPORTS_PER_SOL} SOL)`)
console.log('Withdraw:', amount / LAMPORTS_PER_SOL, 'SOL')

if (amount <= 0 || amount > vaultLamports) {
  console.error('Invalid amount, or larger than the vault balance.')
  process.exit(1)
}
if (args.includes('--dry-run')) {
  console.log('--dry-run: nothing was sent.')
  process.exit(0)
}

const sig = await program.methods
  .withdraw(new BN(amount))
  .accounts({ owner: owner.publicKey, policy, vault, systemProgram: SystemProgram.programId })
  .rpc()
console.log(`withdraw OK: https://explorer.solana.com/tx/${sig}?cluster=devnet`)
console.log('Owner balance:', (await connection.getBalance(owner.publicKey)) / LAMPORTS_PER_SOL, 'SOL')
