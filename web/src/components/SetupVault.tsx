// Shown when a visitor's wallet has no policy yet: one Phantom signature creates the
// policy (guarded by the relayer) and funds the vault.
import { PublicKey } from '@solana/web3.js'
import { useState } from 'react'
import { explorerTx } from '../config'
import { useOwner } from '../owner'
import {
  OWN_DAILY_LIMIT_SOL,
  OWN_DEPOSIT_SOL,
  OWN_MAX_PER_TX_SOL,
  createGuardedVault,
  isUserRejection,
} from '../ownerActions'
import { RelayerOfflineError, fetchGuardian } from '../relayer'
import { connection } from '../solana'

export function SetupVault({ onCreated }: { onCreated: () => void }) {
  const { owner, phantom } = useOwner()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sig, setSig] = useState<string | null>(null)

  const create = async () => {
    if (!phantom) return
    setBusy(true)
    setError(null)
    try {
      const balance = await connection.getBalance(owner)
      if (balance < (OWN_DEPOSIT_SOL + 0.01) * 1e9) {
        throw new Error(
          `Your wallet has ${(balance / 1e9).toFixed(3)} SOL on devnet. You need about ${OWN_DEPOSIT_SOL + 0.01} SOL: get some at faucet.solana.com.`,
        )
      }
      const guardian = new PublicKey(await fetchGuardian())
      const signature = await createGuardedVault(phantom, owner, guardian)
      setSig(signature)
      onCreated()
    } catch (e) {
      if (e instanceof RelayerOfflineError) setError("The relayer is offline, so we can't read the guardian key. Try again in a minute.")
      else if (isUserRejection(e)) setError('Cancelled in Phantom.')
      else setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="card setup">
      <h2 className="escrow-title">Create your guarded vault</h2>
      <p className="case-desc">
        One signature in Phantom creates your own IntentLock policy on devnet and moves {OWN_DEPOSIT_SOL} SOL into your
        vault. The relayer becomes your guardian: it can execute or freeze payments, but never beyond your limits.
      </p>
      <ul className="setup-limits mono">
        <li>Max per payment: {OWN_MAX_PER_TX_SOL} SOL</li>
        <li>Daily limit: {OWN_DAILY_LIMIT_SOL} SOL</li>
        <li>Deposit: {OWN_DEPOSIT_SOL} SOL (withdraw it anytime)</li>
      </ul>
      <button className="run" onClick={create} disabled={busy}>
        {busy ? 'Waiting for Phantom…' : 'Create my vault'}
      </button>
      {error && <p className="case-msg case-error">{error}</p>}
      {sig && (
        <p className="case-msg escrow-approved">
          Vault created.{' '}
          <a href={explorerTx(sig)} target="_blank" rel="noreferrer" className="mono">
            View transaction ↗
          </a>
        </p>
      )}
    </section>
  )
}
