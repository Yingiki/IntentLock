// Frozen configuration (web/spec.md §4). Vercel injects these variables at build time.
import { PublicKey } from '@solana/web3.js'

const env = import.meta.env
const trimSlash = (url: string) => url.replace(/\/+$/, '')

export const PROGRAM_ID = new PublicKey(
  env.VITE_PROGRAM_ID ?? 'AJcZS9TmDeXubyuy9o2dKU5kmXNWtXKWyaDKeJmDVAwT',
)
export const RPC_URL: string = env.VITE_SOLANA_RPC_URL ?? 'https://api.devnet.solana.com'
export const RELAYER_URL: string = trimSlash(env.VITE_RELAYER_URL ?? 'http://localhost:8080')
export const AGENT_URL: string = trimSlash(env.VITE_AGENT_URL ?? 'http://localhost:8081')

// Demo account owner (no login: the web always shows this policy).
export const DEMO_OWNER = new PublicKey(
  env.VITE_DEMO_OWNER ?? 'DDrSFoovovsQJsiCdD2omnVNPtFToqSpp3H276jTuxZA',
)

// Demo addresses (agent/.env.example).
export const MERCHANT_PUBKEY = new PublicKey('DeXTwFg7uWay5eZCqU4sGbihiP3QFdbvuxYuQnwQ4nmt')
export const ATTACKER_PUBKEY = new PublicKey('Hfu2NAB4s5pZDBSrmF27d8UvVwZUNa2XKGCBVnPWjrCa')

export const explorerTx = (sig: string) => `https://explorer.solana.com/tx/${sig}?cluster=devnet`
export const explorerAddress = (addr: string) =>
  `https://explorer.solana.com/address/${addr}?cluster=devnet`
