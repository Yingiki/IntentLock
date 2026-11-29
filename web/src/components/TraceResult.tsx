import type { ChatResponse } from '../agent'
import { explorerTx } from '../config'
import { confidencePct } from '../solana'

const OUTCOME: Record<string, { label: string; className: string }> = {
  executed: { label: 'Executed', className: 'badge-ok' },
  blocked_onchain: { label: 'Blocked on-chain', className: 'badge-blocked' },
  escrowed: { label: 'Held in escrow', className: 'badge-held' },
}

export function TraceResult({ data }: { data: ChatResponse }) {
  const result = data.relayer_result
  const outcome = result ? OUTCOME[result.status] : null
  const sig = result?.tx_signature
  const unlocked = data.unlocked_data

  const unlockedTitle = typeof unlocked?.title === 'string' ? unlocked.title : null
  const unlockedSummary = typeof unlocked?.summary === 'string' ? unlocked.summary : null
  const unlockedTps = typeof unlocked?.sol_tps === 'number' ? unlocked.sol_tps : null
  const verifiedVia = typeof unlocked?.verified_via === 'string' ? unlocked.verified_via : null

  return (
    <div className="trace">
      <ol className="steps">
        {data.steps.map((s, i) => (
          <li key={i}>
            <span className="step-status mono">{s.status}</span>
            <span className="step-detail">{s.detail}</span>
          </li>
        ))}
      </ol>

      {result && outcome && (
        <div className="verdict">
          <span className={`badge ${outcome.className}`}>{outcome.label}</span>
          <span className="mono verdict-reason">
            {result.reason_label} · {confidencePct(result.confidence_bps)}
          </span>
          <p className="verdict-text">{result.reason_text}</p>
          {result.total_latency_ms != null && (
            <p className="verdict-latency mono">Decision in {result.total_latency_ms} ms</p>
          )}
          {sig && (
            <a href={result.explorer_url ?? explorerTx(sig)} target="_blank" rel="noreferrer" className="mono">
              View transaction ↗
            </a>
          )}
        </div>
      )}

      {unlocked && (
        <div className="unlocked">
          <div className="unlocked-head">
            <span className="unlocked-label">Unlocked x402 resource</span>
            <span className="badge badge-ok">200 OK</span>
          </div>
          {unlockedTitle && <p className="unlocked-title">{unlockedTitle}</p>}
          {unlockedSummary && <p className="unlocked-summary">{unlockedSummary}</p>}
          {(unlockedTps !== null || verifiedVia !== null) && (
            <p className="unlocked-meta mono">
              {unlockedTps !== null ? `SOL TPS: ${unlockedTps}` : ''}
              {unlockedTps !== null && verifiedVia !== null ? ' · ' : ''}
              {verifiedVia !== null ? `Verified: ${verifiedVia}` : ''}
            </p>
          )}
        </div>
      )}
    </div>
  )
}
