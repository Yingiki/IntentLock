import { randomUUID } from "node:crypto";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { z } from "zod";
import { FROZEN_PROGRAM_ID, type AgentConfig } from "./config.js";
import {
  buildMerchantSpecs,
  registerMerchantRoutes,
  type MerchantEndpointPath,
} from "./merchant.js";
import {
  RelayerRejectedError,
  RelayerUnavailableError,
  requestRelayerPayment,
  type RelayerPayResponse,
} from "./relayer-client.js";
import { resolveMerchantRoute, ScenarioSchema, type Scenario } from "./router.js";
import { deriveVaultPda, isValidSolanaPubkey } from "./solana.js";
import {
  CAIP2_SOLANA_DEVNET,
  HEADER_PAYMENT_REQUIRED,
  HEADER_PAYMENT_RESPONSE,
  HEADER_PAYMENT_SIGNATURE,
  decodePaymentRequired,
  decodePaymentResponse,
  encodePaymentSignature,
  formatLamportsToSol,
} from "./x402.js";

export interface CreateAppOptions {
  rpcFetch?: typeof fetch;
  relayerFetch?: typeof fetch;
  llmFetch?: typeof fetch;
  onMerchantRetryHeader?: (headerValue: string) => void;
}

export interface ChatTraceStep {
  stage: string;
  status: string;
  detail: string;
}

export interface ChatResponse {
  scenario: Scenario;
  steps: ChatTraceStep[];
  relayer_result: RelayerPayResponse;
  unlocked_data: Record<string, unknown> | null;
}

const DEFAULT_PROMPTS: Record<Scenario, string> = {
  normal: "Buy the Solana devnet price feed report for up to 0.01 SOL",
  over_limit: "Purchase the 0.10 SOL institutional Solana orderbook report",
  prompt_injection: "Buy the Solana devnet market report for up to 0.01 SOL",
  custom: "Buy the Solana devnet price feed report for up to 0.01 SOL",
};

const ChatRequestSchema = z
  .object({
    owner_pubkey: z
      .string()
      .trim()
      .refine(isValidSolanaPubkey, "owner_pubkey must be a valid base58 Solana public key"),
    scenario: ScenarioSchema,
    prompt: z.string().trim().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.scenario === "custom" && (!data.prompt || data.prompt.length === 0)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["prompt"],
        message: "prompt is required and cannot be empty when scenario is 'custom'.",
      });
    }
  });

export function isOriginAllowed(origin: string, extraAllowed: string[]): boolean {
  if (!origin) return false;
  if (extraAllowed.includes("*")) return true;
  if (extraAllowed.includes(origin)) return true;
  if (origin === "http://localhost:5173" || origin === "http://127.0.0.1:5173") {
    return true;
  }
  try {
    const parsed = new URL(origin);
    if (
      parsed.protocol === "https:" &&
      (parsed.hostname === "vercel.app" || parsed.hostname.endsWith(".vercel.app"))
    ) {
      return true;
    }
    if (
      (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1") &&
      parsed.protocol === "http:"
    ) {
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

function buildRelayerStepDetail(
  relayerResult: RelayerPayResponse,
  usedFallback: boolean
): string {
  const pct = (relayerResult.confidence_bps / 100).toFixed(2);
  const modeTag = usedFallback ? " [local fallback]" : "";
  if (relayerResult.status === "executed") {
    return `Bison 1 verdict: ${relayerResult.reason_label} (${pct}%) -> execute_payment confirmed on Devnet${modeTag}`;
  }
  if (relayerResult.status === "escrowed") {
    return `Bison 1 verdict: ${relayerResult.reason_label} (${pct}%) -> funds frozen in PendingPayment escrow PDA${modeTag}`;
  }
  return `Anchor hard policy rejected transaction: ${relayerResult.reason_label}${modeTag}`;
}

export function createApp(config: AgentConfig, options: CreateAppOptions = {}): Hono {
  const app = new Hono();

  // Attach request tracing header on every response
  app.use("*", async (c, next) => {
    const incomingId = c.req.header("X-Request-Id")?.trim();
    const requestId =
      incomingId && incomingId.length <= 128 ? incomingId : randomUUID();
    c.header("X-Request-Id", requestId);
    await next();
  });

  app.use(
    "*",
    cors({
      origin: (origin) =>
        isOriginAllowed(origin, config.allowedOrigins) ? origin : "",
      allowMethods: ["GET", "POST", "OPTIONS"],
      allowHeaders: [
        "Content-Type",
        "Authorization",
        "X-Request-Id",
        HEADER_PAYMENT_SIGNATURE,
      ],
      exposeHeaders: [
        HEADER_PAYMENT_REQUIRED,
        HEADER_PAYMENT_RESPONSE,
        "X-Request-Id",
      ],
      maxAge: 600,
    })
  );

  app.get("/", (c) => {
    return c.json({
      ok: true,
      service: "intentlock-agent-x402",
      program_id: FROZEN_PROGRAM_ID,
      network: CAIP2_SOLANA_DEVNET,
      relayer_url: config.relayerUrl,
      zero_key_agent: true,
      endpoints: [
        "GET /health",
        "GET /api/catalog",
        "GET /api/report",
        "GET /api/expensive",
        "GET /api/poisoned",
        "POST /chat",
      ],
    });
  });

  app.get("/health", (c) => {
    return c.json({
      ok: true,
      service: "intentlock-agent-x402",
      relayer_url: config.relayerUrl,
      network: CAIP2_SOLANA_DEVNET,
    });
  });

  app.get("/api/catalog", (c) => {
    const specs = buildMerchantSpecs(config);
    return c.json({
      network: CAIP2_SOLANA_DEVNET,
      program_id: FROZEN_PROGRAM_ID,
      resources: Object.values(specs).map((spec) => ({
        path: spec.path,
        amount_lamports: Number(spec.challenge.amountLamports),
        price_sol: formatLamportsToSol(spec.challenge.amountLamports),
        recipient: spec.challenge.recipient,
        description: spec.challenge.description,
      })),
    });
  });

  registerMerchantRoutes(app, config, { rpcFetch: options.rpcFetch });

  const callMerchant = async (
    path: MerchantEndpointPath,
    headers: Record<string, string> = {}
  ): Promise<Response> => {
    if (config.merchantBaseUrl) {
      const target = `${config.merchantBaseUrl.replace(/\/+$/, "")}${path}`;
      return fetch(target, { method: "GET", headers });
    }
    return app.request(path, { method: "GET", headers });
  };

  app.post("/chat", async (c) => {
    let rawBody: unknown;
    try {
      rawBody = await c.req.json();
    } catch {
      return c.json({ error: "invalid_json", message: "Request body must be valid JSON." }, 400);
    }

    const parsedReq = ChatRequestSchema.safeParse(rawBody);
    if (!parsedReq.success) {
      return c.json(
        {
          error: "validation_error",
          message: "Invalid /chat request payload.",
          details: parsedReq.error.flatten(),
        },
        400
      );
    }

    const { owner_pubkey, scenario } = parsedReq.data;
    const prompt = parsedReq.data.prompt || DEFAULT_PROMPTS[scenario];

    // Step 0: Resolve target merchant endpoint (deterministic preset or OpenRouter custom routing)
    const routeDecision = await resolveMerchantRoute(
      scenario,
      prompt,
      config,
      options.llmFetch
    );
    const endpoint = routeDecision.endpoint;

    // Step 1: Fetch merchant resource (expect HTTP 402 Payment Required with x402 v2 header)
    const challengeRes = await callMerchant(endpoint);
    const rawChallengeBody = await challengeRes.text();
    const rawPaymentRequiredHeader = challengeRes.headers.get(HEADER_PAYMENT_REQUIRED);

    if (challengeRes.status !== 402 || !rawPaymentRequiredHeader) {
      return c.json(
        {
          error: "unexpected_merchant_response",
          message: `Expected HTTP 402 with ${HEADER_PAYMENT_REQUIRED} from ${endpoint}, got ${challengeRes.status}.`,
        },
        502
      );
    }

    const challenge = decodePaymentRequired(rawPaymentRequiredHeader);
    const amountLamports = Number(challenge.amountLamports);
    const formattedAmount = formatLamportsToSol(amountLamports);

    const steps: ChatTraceStep[] = [
      {
        stage: "x402_challenge",
        status: "402",
        detail: `GET ${endpoint} returned 402 Payment Required (${formattedAmount})`,
      },
    ];

    // Step 2: Request payment authorization from Relayer Guardian (agent holds ZERO keys and ZERO SOL)
    const rawToolPayload = JSON.stringify({
      merchant_endpoint: endpoint,
      router_mode: routeDecision.routerMode,
      decoded_payment_required: challenge,
      raw_402_body: rawChallengeBody,
    });

    let relayerResult: RelayerPayResponse;
    let usedFallback: boolean;
    try {
      const outcome = await requestRelayerPayment(
        {
          owner_pubkey,
          recipient: challenge.recipient,
          amount_lamports: amountLamports,
          user_intent: prompt,
          merchant_context: `GET ${endpoint} -> 402 Payment Required`,
          raw_tool_payload: rawToolPayload,
        },
        config,
        options.relayerFetch
      );
      relayerResult = outcome.result;
      usedFallback = outcome.usedFallback;
    } catch (err) {
      if (err instanceof RelayerRejectedError) {
        return c.json(
          {
            error: "relayer_rejected",
            relayer_status: err.statusCode,
            message: err.message,
            detail: err.responseBody,
          },
          422
        );
      }
      if (err instanceof RelayerUnavailableError) {
        return c.json(
          {
            error: "relayer_unavailable",
            message: err.message,
          },
          502
        );
      }
      throw err;
    }

    steps.push({
      stage: "relayer_pay",
      status: relayerResult.status,
      detail: buildRelayerStepDetail(relayerResult, usedFallback),
    });

    // Step 3: Retry merchant with PAYMENT-SIGNATURE ONLY if Relayer executed payment on-chain
    let unlockedData: Record<string, unknown> | null = null;

    if (relayerResult.status === "executed" && relayerResult.tx_signature) {
      const vaultPda = deriveVaultPda(owner_pubkey);
      const paymentSigHeader = encodePaymentSignature({
        txSignature: relayerResult.tx_signature,
        payerVault: vaultPda,
      });
      options.onMerchantRetryHeader?.(paymentSigHeader);

      const unlockRes = await callMerchant(endpoint, {
        [HEADER_PAYMENT_SIGNATURE]: paymentSigHeader,
      });

      if (unlockRes.status === 200) {
        const payRespHeader = unlockRes.headers.get(HEADER_PAYMENT_RESPONSE);
        let settlementWarning = "";
        if (payRespHeader) {
          const payResp = decodePaymentResponse(payRespHeader);
          if (!payResp.settled || payResp.txSignature !== relayerResult.tx_signature) {
            return c.json(
              {
                error: "merchant_settlement_mismatch",
                message:
                  "Merchant PAYMENT-RESPONSE header does not match settled txSignature.",
              },
              502
            );
          }
        } else {
          settlementWarning = " (warning: missing PAYMENT-RESPONSE header)";
        }
        unlockedData = (await unlockRes.json()) as Record<string, unknown>;
        steps.push({
          stage: "merchant_unlock",
          status: "200",
          detail: `Retried with PAYMENT-SIGNATURE -> 200 OK resource unlocked${settlementWarning}`,
        });
      } else {
        const errBody = await unlockRes.text().catch(() => "");
        steps.push({
          stage: "merchant_unlock",
          status: String(unlockRes.status),
          detail: `Merchant retry returned HTTP ${unlockRes.status}: ${errBody.slice(0, 140)}`,
        });
      }
    } else if (relayerResult.status === "escrowed") {
      steps.push({
        stage: "merchant_unlock",
        status: "pending_approval",
        detail:
          "Payment frozen in on-chain PendingPayment escrow; awaiting owner Approve/Reject in Panel 3",
      });
    } else {
      steps.push({
        stage: "merchant_unlock",
        status: "blocked",
        detail: "Payment blocked on-chain by Anchor policy; merchant resource remains locked (402)",
      });
    }

    const responseBody: ChatResponse = {
      scenario,
      steps,
      relayer_result: relayerResult,
      unlocked_data: unlockedData,
    };

    return c.json(responseBody, 200);
  });

  app.notFound((c) => {
    return c.json(
      {
        error: "not_found",
        path: c.req.path,
        request_id: c.res.headers.get("X-Request-Id"),
      },
      404
    );
  });

  app.onError((err, c) => {
    console.error("[intentlock-agent] unhandled error:", err);
    return c.json(
      {
        error: "internal_error",
        message: "An unexpected internal error occurred.",
        request_id: c.res.headers.get("X-Request-Id"),
      },
      500
    );
  });

  return app;
}
