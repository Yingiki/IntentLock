import { PROGRAM_ID, explorerAddress } from '../config'
import { useOwner } from '../owner'
import { vaultPda } from '../solana'

const short = (s: string) => `${s.slice(0, 4)}…${s.slice(-4)}`

export function Header() {
  const { mode, owner } = useOwner()
  const vault = vaultPda(owner).toBase58()
  return (
    <header className="header">
      <div className="brand">
        <span className="logo">IntentLock</span>
        <span className="badge badge-devnet">Devnet</span>
      </div>
      <p className="tagline">
        On-chain guardrails for AI agent wallets. The AI can only brake — Anchor has the last word.
      </p>
      <div className="header-links">
        <a href={explorerAddress(vault)} target="_blank" rel="noreferrer" className="mono">
          {mode === 'wallet' ? 'Your vault' : 'Demo vault'} {short(vault)} ↗
        </a>
        <a href={explorerAddress(PROGRAM_ID.toBase58())} target="_blank" rel="noreferrer" className="mono">
          Program {short(PROGRAM_ID.toBase58())} ↗
        </a>
      </div>
    </header>
  )
}
