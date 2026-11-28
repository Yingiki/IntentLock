// Configuración congelada (web/spec.md §4). Vercel inyecta estas variables en el build.
import { PublicKey } from '@solana/web3.js'

const env = import.meta.env

export const PROGRAM_ID = new PublicKey(
  env.VITE_PROGRAM_ID ?? 'AJcZS9TmDeXubyuy9o2dKU5kmXNWtXKWyaDKeJmDVAwT',
)
export const RPC_URL: string = env.VITE_SOLANA_RPC_URL ?? 'https://api.devnet.solana.com'
export const RELAYER_URL: string = env.VITE_RELAYER_URL ?? 'http://localhost:8080'
export const AGENT_URL: string = env.VITE_AGENT_URL ?? 'http://localhost:8081'

// Dueño de la cuenta de demo (sin login: la web siempre muestra esta política).
export const DEMO_OWNER = new PublicKey(
  env.VITE_DEMO_OWNER ?? 'AysmWTCfbJ8zrYFQPvWpx58z7Ga7fnKurJNZcRzdGNSv',
)

// Direcciones de la demo (agent/.env.example).
export const MERCHANT_PUBKEY = new PublicKey('DeXTwFg7uWay5eZCqU4sGbihiP3QFdbvuxYuQnwQ4nmt')
export const ATTACKER_PUBKEY = new PublicKey('Hfu2NAB4s5pZDBSrmF27d8UvVwZUNa2XKGCBVnPWjrCa')

export const explorerTx = (sig: string) => `https://explorer.solana.com/tx/${sig}?cluster=devnet`
export const explorerAddress = (addr: string) =>
  `https://explorer.solana.com/address/${addr}?cluster=devnet`
