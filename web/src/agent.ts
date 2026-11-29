// Agent client (agent/spec.md §4, POST /chat). The web never fakes results:
// if the agent does not respond, it reports "Agent offline".
import type { PublicKey } from '@solana/web3.js'
import { AGENT_URL } from './config'

export type Scenario = 'normal' | 'over_limit' | 'prompt_injection'
type RequestScenario = Scenario | 'custom'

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

async function postChat(scenario: RequestScenario, prompt: string, owner: PublicKey): Promise<ChatResponse> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  let res: Response
  try {
    res = await fetch(`${AGENT_URL}/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ owner_pubkey: owner.toBase58(), scenario, prompt }),
      signal: controller.signal,
    })
  } catch {
    // Network down, CORS, closed port or timeout: the agent is unavailable.
    throw new AgentOfflineError('Agent offline')
  } finally {
    clearTimeout(timer)
  }
  if (!res.ok) {
    let message = `Agent returned HTTP ${res.status}`
    try {
      const errBody = (await res.json()) as { message?: string; error?: string }
      if (errBody.message) message = errBody.message
      else if (errBody.error) message = errBody.error
    } catch {
      // Keep generic HTTP error when response body is non-JSON.
    }
    throw new Error(message)
  }
  return (await res.json()) as ChatResponse
}

export async function runScenario(scenario: Scenario, owner: PublicKey): Promise<ChatResponse> {
  return postChat(scenario, PROMPTS[scenario], owner)
}

export async function runCustomPayment(prompt: string, owner: PublicKey): Promise<ChatResponse> {
  return postChat('custom', prompt.trim(), owner)
}
