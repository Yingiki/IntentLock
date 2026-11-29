// Panel 3: escrow queue of held payments.
// Demo account: Approve / Reject go through the relayer (it holds the demo owner key).
// Own wallet: the visitor signs Approve / Reject in their own Phantom.
import { useState } from 'react'
import { PublicKey } from '@solana/web3.js'
import { explorerAddress, explorerTx } from '../config'
import { useOwner } from '../owner'
import { approveAsOwner, isUserRejection, rejectAsOwner } from '../ownerActions'
import { RelayerOfflineError, resolvePending, type ResolveAction, type ResolveResponse } from '../relayer'
import { REASONS, confidencePct, lamportsToSol } from '../solana'
import type { PendingState } from '../usePending'
import type { VaultPolicy } from '../solana'

const short = (addr: string) => `${addr.slice(0, 4)}…${addr.slice(-4)}`

const timeAgo = (unixSeconds: number) => {
  const s = Math.max(0, Math.floor(Date.now() / 1000 - unixSeconds))
  if (s < 60) return `${s}s ago`
  if (s < 3600) return `${Math.floor(s / 60)} min ago`
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`
  return `${Math.floor(s / 86400)} d ago`
}

type Resolved = ResolveResponse & { amount: string }

export function EscrowQueue({
  pending,
  policy,
  onResolved,
}: {
  pending: PendingState
  policy: VaultPolicy | null
  onResolved: () => void
}) {
  const { mode, owner, phantom } = useOwner()
  const [busy, setBusy] = useState<{ address: string; action: ResolveAction } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [last, setLast] = useState<Resolved | null>(null)

  const resolve = async (address: string, action: ResolveAction, amount: string) => {
    setBusy({ address, action })
    setError(null)
    try {
      let res: ResolveResponse
      if (mode === 'wallet') {
        if (!phantom || !policy) throw new Error('Connect Phantom to resolve payments from your own vault.')
        const item = pending.items.find((i) => i.address === address)
        if (!item) throw new Error('This payment is no longer in the queue.')
        const pda = new PublicKey(address)
        const sig =
          action === 'approve'
            ? await approveAsOwner(phantom, owner, policy, pda, item.data)
            : await rejectAsOwner(phantom, owner, policy, pda)
        res = { status: action === 'approve' ? 'approved' : 'rejected', tx_signature: sig, explorer_url: explorerTx(sig) }
      } else {
        res = await resolvePending(action, address)
      }
      setLast({ ...res, amount })
      pending.refresh()
      onResolved()
    } catch (e) {
      if (e instanceof RelayerOfflineError) setError('Relayer offline. Start the relayer service and try again.')
      else if (isUserRejection(e)) setError('Cancelled in Phantom.')
      else setError(e instanceof Error ? e.message : String(e))
      pending.refresh()
    } finally {
      setBusy(null)
    }
  }

  return (
    <section className="card escrow">
      <div className="escrow-head">
        <div>
          <h2 className="escrow-title">Escrow queue</h2>
          <p className="escrow-sub">
            Payments flagged by the AI evaluator stay frozen on-chain until the owner approves or rejects them.
            {mode === 'wallet' ? ' You sign the decision in your own Phantom.' : ''}
          </p>
        </div>
        <span className="badge badge-held">{pending.items.length} held</span>
      </div>

      {error && <p className="case-msg case-error">{error}</p>}
      {pending.error && <p className="case-msg case-error">{pending.error}</p>}

      {last && (
        <p className={`case-msg ${last.status === 'approved' ? 'escrow-approved' : 'escrow-rejected'}`}>
          {last.status === 'approved'
            ? `Approved: ${last.amount} SOL released to the recipient.`
            : `Rejected: ${last.amount} SOL returned to the vault.`}{' '}
          <a href={last.explorer_url} target="_blank" rel="noreferrer" className="mono">
            View transaction ↗
          </a>
        </p>
      )}

      {pending.loading ? (
        <p className="escrow-empty">Loading escrow queue…</p>
      ) : pending.items.length === 0 ? (
        <p className="escrow-empty">No payments held. Run Case 3 to see one land here.</p>
      ) : (
        <ul className="escrow-list">
          {pending.items.map(({ address, data }) => {
            const reason = REASONS[data.reasonCode] ?? { label: `REASON_${data.reasonCode}`, text: '' }
            const amount = lamportsToSol(data.amountLamports).toString()
            const recipient = data.recipient.toBase58()
            const isBusy = busy?.address === address
            return (
              <li key={address} className="escrow-item">
                <div className="escrow-row">
                  <span className="escrow-amount mono">{amount} SOL</span>
                  <span className="mono escrow-meta">
                    #{data.nonce.toString()} · {timeAgo(Number(data.createdAt.toString()))}
                  </span>
                </div>
                <p className="escrow-recipient">
                  To{' '}
                  <a href={explorerAddress(recipient)} target="_blank" rel="noreferrer" className="mono">
                    {short(recipient)} ↗
                  </a>
                </p>
                <span className="mono verdict-reason">
                  {reason.label} · {confidencePct(data.confidenceBps)}
                </span>
                {reason.text && <p className="verdict-text">{reason.text}</p>}
                <div className="escrow-actions">
                  <button
                    className="btn-approve"
                    disabled={busy !== null}
                    onClick={() => resolve(address, 'approve', amount)}
                  >
                    {isBusy && busy?.action === 'approve' ? 'Approving…' : 'Approve'}
                  </button>
                  <button
                    className="btn-reject"
                    disabled={busy !== null}
                    onClick={() => resolve(address, 'reject', amount)}
                  >
                    {isBusy && busy?.action === 'reject' ? 'Rejecting…' : 'Reject'}
                  </button>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
