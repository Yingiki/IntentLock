import { useEffect, useState } from 'react'
import { AgentOfflineError, runScenario, type ChatResponse, type Scenario } from '../agent'
import { explorerTx } from '../config'
import { useOwner } from '../owner'
import { confidencePct } from '../solana'

export type CaseDef = {
  scenario: Scenario
  number: number
  title: string
  description: string
  amount: string
  expected: 'ok' | 'blocked' | 'held'
}

const OUTCOME: Record<string, { label: string; className: string }> = {
  executed: { label: 'Executed', className: 'badge-ok' },
  blocked_onchain: { label: 'Blocked on-chain', className: 'badge-blocked' },
  escrowed: { label: 'Held in escrow', className: 'badge-held' },
}

const EXPECTED_LABEL = { ok: 'Expected: executed', blocked: 'Expected: blocked', held: 'Expected: held' }

type RunState =
  | { kind: 'idle' }
  | { kind: 'running' }
  | { kind: 'offline' }
  | { kind: 'error'; message: string }
  | { kind: 'done'; data: ChatResponse }

export function CaseCard({ def, onFinished }: { def: CaseDef; onFinished: () => void }) {
  const { owner } = useOwner()
  const [state, setState] = useState<RunState>({ kind: 'idle' })

  // A result belongs to one owner: clear it when switching between the demo and a wallet.
  useEffect(() => setState({ kind: 'idle' }), [owner])

  const run = async () => {
    setState({ kind: 'running' })
    try {
      const data = await runScenario(def.scenario, owner)
      setState({ kind: 'done', data })
      onFinished()
    } catch (e) {
      if (e instanceof AgentOfflineError) setState({ kind: 'offline' })
      else setState({ kind: 'error', message: e instanceof Error ? e.message : String(e) })
    }
  }

  const result = state.kind === 'done' ? state.data.relayer_result : null
  const outcome = result ? OUTCOME[result.status] : null
  const sig = result?.tx_signature

  return (
    <article className={`card case case-${def.expected}`}>
      <div className="case-head">
        <span className="case-number">Case {def.number}</span>
        <span className="case-amount mono">{def.amount}</span>
      </div>
      <h3 className="case-title">{def.title}</h3>
      <p className="case-desc">{def.description}</p>
      <p className="case-expected">{EXPECTED_LABEL[def.expected]}</p>

      <button className="run" onClick={run} disabled={state.kind === 'running'}>
        {state.kind === 'running' ? 'Running…' : 'Run'}
      </button>

      {state.kind === 'offline' && (
        <p className="case-msg case-offline">Agent offline. Start the agent service and try again.</p>
      )}
      {state.kind === 'error' && <p className="case-msg case-error">{state.message}</p>}

      {state.kind === 'done' && (
        <div className="trace">
          <ol className="steps">
            {state.data.steps.map((s, i) => (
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
        </div>
      )}
    </article>
  )
}
