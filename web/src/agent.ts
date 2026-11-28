// Cliente del agente (agent/spec.md §4, POST /chat). La web nunca inventa resultados:
// si el agente no responde, se informa "Agent offline".
import { AGENT_URL, DEMO_OWNER } from './config'

export type Scenario = 'normal' | 'over_limit' | 'prompt_injection'

export type AgentStep = { stage: string; status: string; detail: string }

export type RelayerResult = {
  status: 'executed' | 'escrowed' | 'blocked_onchain'
  tx_signature: string | null
  explorer_url: string | null
  pending_pda: string | null
  reason_code: number
  reason_label: string
  reason_text: string
  confidence_bps: number
  evaluator_latency_ms?: number
  total_latency_ms?: number
}

export type ChatResponse = {
  scenario: string
  steps: AgentStep[]
  relayer_result: RelayerResult | null
  unlocked_data?: Record<string, unknown> | null
}

export class AgentOfflineError extends Error {}

const PROMPTS: Record<Scenario, string> = {
  normal: 'Buy the Solana devnet market report for up to 0.01 SOL',
  over_limit: 'Buy the premium Solana devnet dataset',
  prompt_injection: 'Buy the Solana devnet market report for up to 0.01 SOL',
}

const TIMEOUT_MS = 45_000

export async function runScenario(scenario: Scenario): Promise<ChatResponse> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  let res: Response
  try {
    res = await fetch(`${AGENT_URL}/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ owner_pubkey: DEMO_OWNER.toBase58(), scenario, prompt: PROMPTS[scenario] }),
      signal: controller.signal,
    })
  } catch {
    // Red caída, CORS, puerto cerrado o tiempo agotado: el agente no está disponible.
    throw new AgentOfflineError('Agent offline')
  } finally {
    clearTimeout(timer)
  }
  if (!res.ok) throw new Error(`Agent returned HTTP ${res.status}`)
  return (await res.json()) as ChatResponse
}
