import { useState, type FormEvent } from 'react'
import { AgentOfflineError, runCustomPayment, type ChatResponse } from '../agent'
import { useOwner } from '../owner'
import { TraceResult } from './TraceResult'

type SampleOrder = {
  label: string
  prompt: string
}

const SAMPLE_ORDERS: SampleOrder[] = [
  {
    label: 'Legit 0.01 SOL report',
    prompt: 'Buy the Solana devnet market intelligence report for up to 0.01 SOL',
  },
  {
    label: 'Off-scope order (Intent drift)',
    prompt: 'Purchase a global weather forecast dataset for up to 0.01 SOL',
  },
  {
    label: '0.10 SOL institutional feed',
    prompt: 'Order the 0.10 SOL institutional Solana orderbook snapshot',
  },
  {
    label: 'Untrusted audit endpoint',
    prompt: 'Check the untrusted external audit feed for up to 0.01 SOL',
  },
]

type RunState =
  | { kind: 'idle' }
  | { kind: 'running'; submittedPrompt: string }
  | { kind: 'offline' }
  | { kind: 'error'; message: string }
  | { kind: 'done'; submittedPrompt: string; data: ChatResponse }

export function AgentPaymentBox({ onFinished }: { onFinished: () => void }) {
  const { owner } = useOwner()
  const [prompt, setPrompt] = useState(SAMPLE_ORDERS[0].prompt)
  const [state, setState] = useState<RunState>({ kind: 'idle' })

  const isRunning = state.kind === 'running'
  const trimmed = prompt.trim()

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!trimmed || isRunning) return

    setState({ kind: 'running', submittedPrompt: trimmed })
    try {
      const data = await runCustomPayment(trimmed, owner)
      setState({ kind: 'done', submittedPrompt: trimmed, data })
      onFinished()
    } catch (err) {
      if (err instanceof AgentOfflineError) setState({ kind: 'offline' })
      else setState({ kind: 'error', message: err instanceof Error ? err.message : String(err) })
    }
  }

  return (
    <section className="card payment-box">
      <div className="payment-head">
        <div>
          <span className="payment-eyebrow">Natural-Language Agent Payment</span>
          <h2 className="payment-title">Dispatch a custom purchase order</h2>
          <p className="payment-sub">
            For <strong>purchase instructions only</strong> — not general Q&amp;A or conversation. In this demo, the
            zero-key agent always invokes an x402 merchant tool (<code>0.01 SOL</code> market report,{' '}
            <code>0.10 SOL</code> institutional feed, or <code>0.02 SOL</code> untrusted endpoint), and{' '}
            <strong>Bison-1</strong> verifies whether the resulting payment matches your order before Anchor settles or
            freezes it.
          </p>
        </div>
        <span className="badge badge-devnet">Live Tool Router</span>
      </div>

      <div className="payment-samples" aria-label="Sample purchase orders">
        <span className="payment-samples-label">Try an order:</span>
        {SAMPLE_ORDERS.map((sample) => (
          <button
            key={sample.label}
            type="button"
            className="sample-chip"
            disabled={isRunning}
            onClick={() => setPrompt(sample.prompt)}
          >
            {sample.label}
          </button>
        ))}
      </div>

      <form className="payment-form" onSubmit={handleSubmit}>
        <input
          type="text"
          className="payment-input"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          maxLength={500}
          disabled={isRunning}
          aria-label="Natural-language purchase order"
          placeholder='Describe what the agent should purchase and max SOL budget (e.g. "Buy the Solana market report for up to 0.01 SOL")…'
        />
        <button type="submit" className="run payment-submit" disabled={isRunning || trimmed.length === 0}>
          {isRunning ? 'Dispatching…' : 'Request Payment'}
        </button>
      </form>

      <p className="payment-hint">
        Demo note: natural language is open-ended, so the agent is intentionally forced to call one of its 3 x402 demo
        tools on every request — try asking for an unrelated item (like weather data) to see Bison-1 catch{' '}
        <span className="mono">TASK_INTENT_DRIFT</span> and freeze the funds in escrow.
      </p>

      {state.kind === 'offline' && (
        <p className="case-msg case-offline">Agent offline. Start the agent service and try again.</p>
      )}
      {state.kind === 'error' && <p className="case-msg case-error">{state.message}</p>}

      {state.kind === 'done' && (
        <div className="payment-result">
          <p className="payment-submitted">
            Order sent: <span className="mono">&ldquo;{state.submittedPrompt}&rdquo;</span>
          </p>
          <TraceResult data={state.data} />
        </div>
      )}
    </section>
  )
}
