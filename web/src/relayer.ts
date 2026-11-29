// Relayer client for resolving held payments (web/TEAM.md §4).
// The relayer signs approve_pending / reject_pending with the demo owner's key.
import { RELAYER_URL } from './config'

export type ResolveAction = 'approve' | 'reject'

export type ResolveResponse = {
  status: 'approved' | 'rejected'
  tx_signature: string
  explorer_url: string
}

export class RelayerOfflineError extends Error {}

const TIMEOUT_MS = 45_000

export async function resolvePending(action: ResolveAction, pendingPda: string): Promise<ResolveResponse> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  let res: Response
  try {
    res = await fetch(`${RELAYER_URL}/${action}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pending_pda: pendingPda }),
      signal: controller.signal,
    })
  } catch {
    throw new RelayerOfflineError('Relayer offline')
  } finally {
    clearTimeout(timer)
  }
  if (!res.ok) {
    // The relayer answers { error: string } on failure.
    let message = `Relayer returned HTTP ${res.status}`
    try {
      const body = (await res.json()) as { error?: string }
      if (body.error) message = body.error
    } catch {
      // empty or non-JSON body: keep the generic message
    }
    throw new Error(message)
  }
  return (await res.json()) as ResolveResponse
}

/** The relayer's guardian public key (GET /health), used when a visitor creates their own policy. */
export async function fetchGuardian(): Promise<string> {
  let res: Response
  try {
    res = await fetch(`${RELAYER_URL}/health`)
  } catch {
    throw new RelayerOfflineError('Relayer offline')
  }
  if (!res.ok) throw new Error(`Relayer returned HTTP ${res.status}`)
  const body = (await res.json()) as { guardian_pubkey?: string }
  if (!body.guardian_pubkey) throw new Error('The relayer did not report a guardian key.')
  return body.guardian_pubkey
}
