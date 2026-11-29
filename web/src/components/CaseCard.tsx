import { useEffect, useState } from 'react'
import { AgentOfflineError, runScenario, type ChatResponse, type Scenario } from '../agent'
import { useOwner } from '../owner'
import { TraceResult } from './TraceResult'

export type CaseDef = {
  scenario: Scenario
  number: number
  title: string
  description: string
  amount: string
  expected: 'ok' | 'blocked' | 'held'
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

      {state.kind === 'done' && <TraceResult data={state.data} />}
    </article>
  )
}
