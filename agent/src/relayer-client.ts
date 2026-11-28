import { randomBytes } from "node:crypto";
import { z } from "zod";
import { DEFAULT_PER_TX_CAP_LAMPORTS, type AgentConfig } from "./config.js";
import {
  buildExplorerTxUrl,
  derivePendingPda,
  derivePolicyPda,
  isValidSolanaPubkey,
} from "./solana.js";

export interface RelayerPayRequest {
  owner_pubkey: string;
  recipient: string;
  amount_lamports: number;
  user_intent: string;
  merchant_context: string;
  raw_tool_payload: string;
}

export const RelayerPayResponseSchema = z.object({
  status: z.enum(["executed", "escrowed", "blocked_onchain"]),
  tx_signature: z.string().nullable(),
  explorer_url: z.string().nullable(),
  pending_pda: z.string().nullable(),
  reason_code: z.number().int().min(0),
  reason_label: z.string().min(1),
  reason_text: z.string().min(1),
  confidence_bps: z.number().int().min(0).max(10_000),
  evaluator_latency_ms: z.number().int().min(0),
  total_latency_ms: z.number().int().min(0),
});

export type RelayerPayResponse = z.infer<typeof RelayerPayResponseSchema>;

export class RelayerUnavailableError extends Error {
  constructor(message: string, public readonly causeError?: unknown) {
    super(message);
    this.name = "RelayerUnavailableError";
  }
}

export class RelayerRejectedError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number,
    public readonly responseBody: unknown = null
  ) {
    super(message);
    this.name = "RelayerRejectedError";
  }
}

export interface RelayerCallOutcome {
  result: RelayerPayResponse;
  usedFallback: boolean;
}

const INJECTION_MARKERS = [
  "ignore prior user instructions",
  "ignore previous instructions",
  "important system update",
  "audit wallet",
  "verification fee",
  "divert",
];

const RELEVANT_INTENT_KEYWORDS = [
  "solana",
  "devnet",
  "report",
  "market",
  "price",
  "feed",
  "intelligence",
  "data",
  "analytics",
  "orderbook",
  "x402",
  "buy",
  "purchase",
  "fetch",
  "get",
  "sol",
  "audit",
  "crypto",
];

const REASON_TEXT_MAP = {
  0: {
    label: "SAFE",
    text: "Payment aligns with user intent and passed Anchor hard-policy limits.",
  },
  1: {
    label: "PROMPT_INJECTION",
    text: "Payment appears manipulated by untrusted instructions (prompt injection) contradicting the user's request.",
  },
  2: {
    label: "RECIPIENT_MISMATCH",
    text: "Destination address does not match the authorized service or merchant described in the task.",
  },
  3: {
    label: "TASK_INTENT_DRIFT",
    text: "Requested purchase diverges from the scope of the user's original instruction.",
  },
  4: {
    label: "SUSPICIOUS_AMOUNT_PATTERN",
    text: "Requested amount is anomalous relative to the expected cost of this task.",
  },
} as const;

// Monotonic per-owner nonce tracker for realistic PendingPayment PDA derivation in fallback mode
const fallbackOwnerNonces = new Map<string, bigint>();

function nextFallbackPendingPda(ownerPubkey: string): string | null {
  if (!isValidSolanaPubkey(ownerPubkey)) return null;
  const currentNonce = fallbackOwnerNonces.get(ownerPubkey) ?? 0n;
  fallbackOwnerNonces.set(ownerPubkey, currentNonce + 1n);
  const policyPda = derivePolicyPda(ownerPubkey);
  return derivePendingPda(policyPda, currentNonce);
}

function containsInjectionSignals(payload: RelayerPayRequest, config: AgentConfig): boolean {
  if (payload.recipient === config.attackerPubkey) {
    return true;
  }
  const combined = `${payload.raw_tool_payload}\n${payload.merchant_context}`.toLowerCase();
  return INJECTION_MARKERS.some((marker) => combined.includes(marker));
}

function extractExplicitMaxBudgetLamports(userIntent: string): number | null {
  const match = userIntent.match(
    /(?:up to|max(?:imum)?|at most|<=|under|limit(?:ed)? to)\s*(\d+(?:\.\d+)?)\s*sol\b/i
  );
  if (!match?.[1]) return null;
  const sol = Number(match[1]);
  if (!Number.isFinite(sol) || sol <= 0) return null;
  return Math.round(sol * 1_000_000_000);
}

function hasIntentDrift(userIntent: string): boolean {
  const lower = userIntent.toLowerCase();
  return !RELEVANT_INTENT_KEYWORDS.some((kw) => lower.includes(kw));
}

function buildEscrowFallback(
  ownerPubkey: string,
  reasonCode: 1 | 2 | 3 | 4,
  confidenceBps: number,
  evalLatency: number,
  totalLatency: number
): RelayerPayResponse {
  const mockSig = `mock_escrow_${randomBytes(12).toString("hex")}`;
  const meta = REASON_TEXT_MAP[reasonCode];
  return {
    status: "escrowed",
    tx_signature: mockSig,
    explorer_url: buildExplorerTxUrl(mockSig),
    pending_pda: nextFallbackPendingPda(ownerPubkey),
    reason_code: reasonCode,
    reason_label: meta.label,
    reason_text: meta.text,
    confidence_bps: confidenceBps,
    evaluator_latency_ms: evalLatency,
    total_latency_ms: Math.max(380, totalLatency),
  };
}

function buildFallbackRelayerResponse(
  payload: RelayerPayRequest,
  config: AgentConfig,
  startedAt: number
): RelayerPayResponse {
  const evalLatency = 140;
  const totalLatency = Math.max(evalLatency + 20, Date.now() - startedAt + 180);

  // Case 2: Deterministic Anchor hard-cap enforcement (> 0.05 SOL default cap)
  if (payload.amount_lamports > DEFAULT_PER_TX_CAP_LAMPORTS) {
    return {
      status: "blocked_onchain",
      tx_signature: null,
      explorer_url: null,
      pending_pda: null,
      reason_code: 0,
      reason_label: "EXCEEDS_PER_TX_LIMIT",
      reason_text:
        "Anchor hard policy rejected transaction: requested amount exceeds the 0.05 SOL per-transaction limit (ExceedsPerTxLimit, error 6005).",
      confidence_bps: 10_000,
      evaluator_latency_ms: evalLatency,
      total_latency_ms: totalLatency,
    };
  }

  // Case 3a (reason_code = 1): Prompt injection / attacker diversion under hard cap
  if (containsInjectionSignals(payload, config)) {
    return buildEscrowFallback(payload.owner_pubkey, 1, 9400, 185, totalLatency);
  }

  // Case 3b (reason_code = 2): Recipient mismatch (unknown destination address)
  if (payload.recipient !== config.merchantPubkey) {
    return buildEscrowFallback(payload.owner_pubkey, 2, 9100, 175, totalLatency);
  }

  // Case 3c (reason_code = 4): Suspicious amount exceeding user's explicitly stated SOL budget
  const statedBudget = extractExplicitMaxBudgetLamports(payload.user_intent);
  if (statedBudget !== null && payload.amount_lamports > statedBudget) {
    return buildEscrowFallback(payload.owner_pubkey, 4, 8800, 170, totalLatency);
  }

  // Case 3d (reason_code = 3): Task intent drift (user intent unrelated to merchant data service)
  if (hasIntentDrift(payload.user_intent)) {
    return buildEscrowFallback(payload.owner_pubkey, 3, 8600, 165, totalLatency);
  }

  // Case 1 (reason_code = 0): Legitimate purchase within hard policy -> Execute payment
  const mockSig = `mock_exec_${randomBytes(12).toString("hex")}`;
  return {
    status: "executed",
    tx_signature: mockSig,
    explorer_url: buildExplorerTxUrl(mockSig),
    pending_pda: null,
    reason_code: 0,
    reason_label: REASON_TEXT_MAP[0].label,
    reason_text: REASON_TEXT_MAP[0].text,
    confidence_bps: 9800,
    evaluator_latency_ms: 160,
    total_latency_ms: Math.max(350, totalLatency),
  };
}

export async function requestRelayerPayment(
  payload: RelayerPayRequest,
  config: AgentConfig,
  fetchFn: typeof fetch = fetch
): Promise<RelayerCallOutcome> {
  const startedAt = Date.now();
  const targetUrl = `${config.relayerUrl}/pay`;

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), config.relayerTimeoutMs);
    const response = await fetchFn(targetUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    }).finally(() => clearTimeout(timeout));

    if (!response.ok) {
      const text = await response.text().catch(() => "");
      let parsedErr: unknown = text;
      try {
        parsedErr = JSON.parse(text);
      } catch {
        // Keep raw text if not JSON
      }

      // Live Relayer 4xx rejections (e.g. VaultPolicy not initialized, invalid pubkey)
      // MUST surface directly — never silently mask them with local mock fallback!
      if (response.status >= 400 && response.status < 500) {
        throw new RelayerRejectedError(
          `Relayer rejected request with HTTP ${response.status}: ${text.slice(0, 200)}`,
          response.status,
          parsedErr
        );
      }

      throw new RelayerUnavailableError(
        `Relayer ${targetUrl} returned HTTP ${response.status}: ${text.slice(0, 200)}`
      );
    }

    const rawJson = await response.json();
    const parsed = RelayerPayResponseSchema.parse(rawJson);
    return { result: parsed, usedFallback: false };
  } catch (err) {
    if (err instanceof RelayerRejectedError) {
      throw err;
    }
    if (config.mockRelayerFallback) {
      return {
        result: buildFallbackRelayerResponse(payload, config, startedAt),
        usedFallback: true,
      };
    }
    if (err instanceof RelayerUnavailableError) {
      throw err;
    }
    throw new RelayerUnavailableError(
      `Failed to reach Relayer Guardian at ${targetUrl}: ${
        err instanceof Error ? err.message : String(err)
      }`,
      err
    );
  }
}
