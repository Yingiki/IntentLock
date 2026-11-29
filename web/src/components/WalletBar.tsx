// Switch between the demo vault (default, no login) and the visitor's own Phantom wallet.
import { useState } from 'react'
import { explorerTx } from '../config'
import { useOwner } from '../owner'
import { isUserRejection, withdrawAll } from '../ownerActions'
import { PHANTOM_DOWNLOAD_URL } from '../phantom'
import type { VaultState } from '../useVault'

const short = (s: string) => `${s.slice(0, 4)}…${s.slice(-4)}`

export function WalletBar({ vault }: { vault: VaultState }) {
  const { mode, owner, phantom, connecting, error, connect, backToDemo } = useOwner()
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string; sig?: string } | null>(null)

  const withdraw = async () => {
    if (!phantom) return
    setBusy(true)
    setMsg(null)
    try {
      const sig = await withdrawAll(phantom, owner)
      setMsg({ ok: true, text: 'Vault emptied back to your wallet.', sig })
      vault.refresh()
    } catch (e) {
      setMsg({ ok: false, text: isUserRejection(e) ? 'Cancelled in Phantom.' : e instanceof Error ? e.message : String(e) })
    } finally {
      setBusy(false)
    }
  }

  if (mode === 'demo') {
    return (
      <section className="walletbar">
        <p className="walletbar-text">
          You're viewing the <strong>shared demo vault</strong>. Want proof it's real? Try it with your own devnet wallet.
        </p>
        {phantom ? (
          <button className="btn-secondary" onClick={connect} disabled={connecting}>
            {connecting ? 'Connecting…' : 'Use your own wallet'}
          </button>
        ) : (
          <a className="btn-secondary" href={PHANTOM_DOWNLOAD_URL} target="_blank" rel="noreferrer">
            Get Phantom to use your own wallet ↗
          </a>
        )}
        {error && <p className="case-msg case-error">{error}</p>}
      </section>
    )
  }

  return (
    <section className="walletbar walletbar-own">
      <p className="walletbar-text">
        Using <strong>your wallet</strong> <span className="mono">{short(owner.toBase58())}</span> on devnet. Make sure
        Phantom is in Testnet Mode with Solana Devnet selected.
      </p>
      <div className="walletbar-actions">
        {vault.policy && vault.vaultLamports > 0 && (
          <button className="btn-secondary" onClick={withdraw} disabled={busy}>
            {busy ? 'Withdrawing…' : 'Withdraw my SOL'}
          </button>
        )}
        <button className="btn-ghost" onClick={backToDemo}>
          Back to demo vault
        </button>
      </div>
      {msg && (
        <p className={`case-msg ${msg.ok ? 'escrow-approved' : 'case-error'}`}>
          {msg.text}{' '}
          {msg.sig && (
            <a href={explorerTx(msg.sig)} target="_blank" rel="noreferrer" className="mono">
              View transaction ↗
            </a>
          )}
        </p>
      )}
    </section>
  )
}
