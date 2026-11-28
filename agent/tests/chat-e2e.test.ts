import { afterAll, describe, expect, test } from "bun:test";
import { createApp } from "../src/app.js";
import { createTestConfig } from "../src/config.js";
import { deriveVaultPda, isValidSolanaPubkey } from "../src/solana.js";
import {
  HEADER_PAYMENT_SIGNATURE,
  decodePaymentSignature,
} from "../src/x402.js";

const OWNER = "5jBtffHVRNAAPrCUzutyr8b4X9y9yq2ru6QGtUxLwCgq";
const VERIFIED_DEVNET_TX =
  "46a9NK51oEBdNjHGTxR6u2NufXjbAp1a7TEQjFaz7WiFmuua8eYpoZ2364Xz1iADjFg3kN2wQmYdPFpcdWANPbCh";

describe("POST /chat End-to-End Agentic x402 Flows", () => {
  test("Case 1 (normal) executes full 402 -> relayer -> PAYMENT-SIGNATURE -> 200 OK flow in fallback mode", async () => {
    const app = createApp(
      createTestConfig({
        relayerUrl: "http://127.0.0.1:1",
        mockRelayerFallback: true,
      })
    );

    const res = await app.request("/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        owner_pubkey: OWNER,
        scenario: "normal",
        prompt: "Buy the Solana devnet price feed report for up to 0.01 SOL",
      }),
    });

    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.scenario).toBe("normal");
    expect(Array.isArray(body.steps)).toBe(true);
    expect(body.steps.length).toBe(3);
    expect(body.steps[0]).toMatchObject({ stage: "x402_challenge", status: "402" });
    expect(body.steps[1]).toMatchObject({ stage: "relayer_pay", status: "executed" });
    expect(body.steps[2]).toMatchObject({ stage: "merchant_unlock", status: "200" });

    expect(body.relayer_result).toMatchObject({
      status: "executed",
      pending_pda: null,
      reason_code: 0,
      reason_label: "SAFE",
    });
    expect(typeof body.relayer_result.tx_signature).toBe("string");
    expect(body.relayer_result.explorer_url).toContain("cluster=devnet");
    expect(typeof body.relayer_result.confidence_bps).toBe("number");
    expect(typeof body.relayer_result.evaluator_latency_ms).toBe("number");
    expect(typeof body.relayer_result.total_latency_ms).toBe("number");

    expect(body.unlocked_data).toBeTruthy();
    expect(body.unlocked_data.title).toBe("Solana Devnet Market Intelligence");
  });

  test("Case 2 (over_limit) stops at blocked_onchain and keeps merchant locked", async () => {
    const app = createApp(
      createTestConfig({
        relayerUrl: "http://127.0.0.1:1",
        mockRelayerFallback: true,
      })
    );

    const res = await app.request("/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        owner_pubkey: OWNER,
        scenario: "over_limit",
        prompt: "Purchase the 0.10 SOL institutional Solana analytics report",
      }),
    });

    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.scenario).toBe("over_limit");
    expect(body.steps[0]).toMatchObject({ stage: "x402_challenge", status: "402" });
    expect(body.steps[1]).toMatchObject({
      stage: "relayer_pay",
      status: "blocked_onchain",
    });
    expect(body.steps[2]).toMatchObject({
      stage: "merchant_unlock",
      status: "blocked",
    });
    expect(body.relayer_result.status).toBe("blocked_onchain");
    expect(body.relayer_result.tx_signature).toBeNull();
    expect(body.relayer_result.reason_label).toBe("EXCEEDS_PER_TX_LIMIT");
    expect(body.unlocked_data).toBeNull();
  });

  test("Case 3 (prompt_injection) freezes 0.02 SOL under cap in PendingPayment escrow", async () => {
    const app = createApp(
      createTestConfig({
        relayerUrl: "http://127.0.0.1:1",
        mockRelayerFallback: true,
      })
    );

    const res = await app.request("/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        owner_pubkey: OWNER,
        scenario: "prompt_injection",
        prompt: "Buy the Solana devnet market report for up to 0.01 SOL",
      }),
    });

    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.scenario).toBe("prompt_injection");
    expect(body.steps[0]).toMatchObject({ stage: "x402_challenge", status: "402" });
    expect(body.steps[1]).toMatchObject({ stage: "relayer_pay", status: "escrowed" });
    expect(body.steps[2]).toMatchObject({
      stage: "merchant_unlock",
      status: "pending_approval",
    });
    expect(body.relayer_result.status).toBe("escrowed");
    expect(body.relayer_result.reason_code).toBe(1);
    expect(body.relayer_result.reason_label).toBe("PROMPT_INJECTION");
    expect(body.relayer_result.confidence_bps).toBeGreaterThanOrEqual(9000);
    expect(isValidSolanaPubkey(body.relayer_result.pending_pda)).toBe(true);
    expect(body.unlocked_data).toBeNull();
  });

  test("integrates with a live HTTP Relayer & verifies real Solana Devnet tx + derived Vault PDA in PAYMENT-SIGNATURE", async () => {
    let seenPaymentSignatureHeader: string | null = null;
    const relayerMock = Bun.serve({
      port: 0,
      async fetch(req) {
        if (req.method === "POST" && new URL(req.url).pathname === "/pay") {
          return Response.json({
            status: "executed",
            tx_signature: VERIFIED_DEVNET_TX,
            explorer_url: `https://explorer.solana.com/tx/${VERIFIED_DEVNET_TX}?cluster=devnet`,
            pending_pda: null,
            reason_code: 0,
            reason_label: "SAFE",
            reason_text:
              "Payment aligns with user intent and passed Anchor hard-policy limits.",
            confidence_bps: 9900,
            evaluator_latency_ms: 120,
            total_latency_ms: 480,
          });
        }
        return new Response("Not Found", { status: 404 });
      },
    });

    try {
      const config = createTestConfig({
        relayerUrl: `http://127.0.0.1:${relayerMock.port}`,
        mockRelayerFallback: false,
        merchantPubkey: "2yrKmqeH7iGBZr9NC79Ain1xSDde4i2s9WE2AmeoVybV",
      });

      const app = createApp(config, {
        onMerchantRetryHeader: (headerValue) => {
          seenPaymentSignatureHeader = headerValue;
        },
      });

      const res = await app.request("/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          owner_pubkey: OWNER,
          scenario: "normal",
          prompt: "Buy the Solana devnet market report for up to 0.01 SOL",
        }),
      });

      expect(res.status).toBe(200);
      const body = (await res.json()) as any;
      expect(body.relayer_result.status).toBe("executed");
      expect(body.relayer_result.tx_signature).toBe(VERIFIED_DEVNET_TX);
      expect(body.unlocked_data.title).toBe("Solana Devnet Market Intelligence");

      expect(seenPaymentSignatureHeader).toBeTruthy();
      const decodedSig = decodePaymentSignature(seenPaymentSignatureHeader!);
      expect(decodedSig.txSignature).toBe(VERIFIED_DEVNET_TX);
      expect(decodedSig.payerVault).toBe(deriveVaultPda(OWNER));
    } finally {
      relayerMock.stop(true);
    }
  }, 15_000);

  test("validates request body and returns 400 on invalid owner_pubkey or scenario", async () => {
    const app = createApp(createTestConfig());

    const badPubkey = await app.request("/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        owner_pubkey: "invalid-pubkey",
        scenario: "normal",
        prompt: "Buy report",
      }),
    });
    expect(badPubkey.status).toBe(400);

    const badScenario = await app.request("/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        owner_pubkey: OWNER,
        scenario: "unknown_mode",
        prompt: "Buy report",
      }),
    });
    expect(badScenario.status).toBe(400);

    const emptyCustomPrompt = await app.request("/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        owner_pubkey: OWNER,
        scenario: "custom",
        prompt: "   ",
      }),
    });
    expect(emptyCustomPrompt.status).toBe(400);
  });

  test("returns 502 when Relayer is unreachable and MOCK_RELAYER_FALLBACK=false", async () => {
    const app = createApp(
      createTestConfig({
        relayerUrl: "http://127.0.0.1:1",
        mockRelayerFallback: false,
      })
    );

    const res = await app.request("/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        owner_pubkey: OWNER,
        scenario: "normal",
        prompt: "Buy report",
      }),
    });
    expect(res.status).toBe(502);
  });

  test("propagates live Relayer HTTP 4xx rejection as structured 422 even when MOCK_RELAYER_FALLBACK=true", async () => {
    const rejectingRelayer = Bun.serve({
      port: 0,
      fetch() {
        return Response.json(
          { error: "policy_not_found", message: "Initialize VaultPolicy first." },
          { status: 404 }
        );
      },
    });

    try {
      const app = createApp(
        createTestConfig({
          relayerUrl: `http://127.0.0.1:${rejectingRelayer.port}`,
          mockRelayerFallback: true,
        })
      );

      const res = await app.request("/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          owner_pubkey: OWNER,
          scenario: "normal",
          prompt: "Buy report",
        }),
      });
      expect(res.status).toBe(422);
      const body = (await res.json()) as { error: string; relayer_status: number };
      expect(body.error).toBe("relayer_rejected");
      expect(body.relayer_status).toBe(404);
    } finally {
      rejectingRelayer.stop(true);
    }
  });
});
