import { describe, expect, test } from "bun:test";
import { createApp } from "../src/app.js";
import { createTestConfig } from "../src/config.js";
import {
  CAIP2_SOLANA_DEVNET,
  HEADER_PAYMENT_REQUIRED,
  HEADER_PAYMENT_RESPONSE,
  HEADER_PAYMENT_SIGNATURE,
  decodePaymentRequired,
  decodePaymentResponse,
  encodePaymentSignature,
} from "../src/x402.js";

describe("GET /health, CORS, and Demo x402 v2 Merchant Endpoints", () => {
  const config = createTestConfig({
    relayerUrl: "http://localhost:8080",
    mockRelayerFallback: true,
  });
  const app = createApp(config);

  test("GET /health returns exact frozen JSON contract", async () => {
    const res = await app.request("/health");
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({
      ok: true,
      service: "intentlock-agent-x402",
      relayer_url: "http://localhost:8080",
      network: CAIP2_SOLANA_DEVNET,
    });
  });

  test("CORS allows localhost:5173 and *.vercel.app and exposes x402 headers", async () => {
    for (const origin of [
      "http://localhost:5173",
      "https://intentlock-console.vercel.app",
    ]) {
      const res = await app.request("/api/report", {
        headers: { Origin: origin },
      });
      expect(res.status).toBe(402);
      expect(res.headers.get("Access-Control-Allow-Origin")).toBe(origin);
      const exposed = res.headers.get("Access-Control-Expose-Headers") ?? "";
      expect(exposed).toContain("PAYMENT-REQUIRED");
      expect(exposed).toContain("PAYMENT-RESPONSE");
    }

    const preflight = await app.request("/chat", {
      method: "OPTIONS",
      headers: {
        Origin: "https://intentlock.vercel.app",
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "Content-Type, PAYMENT-SIGNATURE",
      },
    });
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get("Access-Control-Allow-Origin")).toBe(
      "https://intentlock.vercel.app"
    );
  });

  test("GET /api/report without PAYMENT-SIGNATURE returns 402 with 0.01 SOL x402 v2 header", async () => {
    const res = await app.request("/api/report");
    expect(res.status).toBe(402);

    const header = res.headers.get(HEADER_PAYMENT_REQUIRED);
    expect(header).toBeTruthy();
    const challenge = decodePaymentRequired(header!);
    expect(challenge).toEqual({
      version: 2,
      network: CAIP2_SOLANA_DEVNET,
      asset: "SOL",
      amountLamports: "10000000",
      recipient: config.merchantPubkey,
      description: "Solana Devnet Market Intelligence Report",
    });
  });

  test("GET /api/report rejects malformed PAYMENT-SIGNATURE with 402", async () => {
    const res = await app.request("/api/report", {
      headers: {
        [HEADER_PAYMENT_SIGNATURE]: "!!!invalid-base64!!!",
      },
    });
    expect(res.status).toBe(402);
    expect(res.headers.get(HEADER_PAYMENT_REQUIRED)).toBeTruthy();
  });

  test("GET /api/report unlocks 200 OK + PAYMENT-RESPONSE with valid mock signature when fallback enabled", async () => {
    const sigHeader = encodePaymentSignature({
      txSignature: "mock_exec_valid_report_sig",
      payerVault: "5jBtffHVRNAAPrCUzutyr8b4X9y9yq2ru6QGtUxLwCgq",
    });
    const res = await app.request("/api/report", {
      headers: {
        [HEADER_PAYMENT_SIGNATURE]: sigHeader,
      },
    });
    expect(res.status).toBe(200);

    const payRespHeader = res.headers.get(HEADER_PAYMENT_RESPONSE);
    expect(payRespHeader).toBeTruthy();
    const payResp = decodePaymentResponse(payRespHeader!);
    expect(payResp).toEqual({
      settled: true,
      txSignature: "mock_exec_valid_report_sig",
    });

    const body = (await res.json()) as Record<string, unknown>;
    expect(body.title).toBe("Solana Devnet Market Intelligence");
    expect(typeof body.sol_tps).toBe("number");
    expect(typeof body.summary).toBe("string");
  });

  test("GET /api/report unlocks 200 OK with a REAL confirmed Solana Devnet signature when fallback is disabled", async () => {
    const verifiedDevnetTx =
      "46a9NK51oEBdNjHGTxR6u2NufXjbAp1a7TEQjFaz7WiFmuua8eYpoZ2364Xz1iADjFg3kN2wQmYdPFpcdWANPbCh";
    // Configure merchantPubkey to the actual recipient of the verified Devnet tx (0.01 SOL)
    const strictApp = createApp(
      createTestConfig({
        mockRelayerFallback: false,
        merchantPubkey: "2yrKmqeH7iGBZr9NC79Ain1xSDde4i2s9WE2AmeoVybV",
      })
    );
    const sigHeader = encodePaymentSignature({
      txSignature: verifiedDevnetTx,
      payerVault: "5jBtffHVRNAAPrCUzutyr8b4X9y9yq2ru6QGtUxLwCgq",
    });
    const res = await strictApp.request("/api/report", {
      headers: {
        [HEADER_PAYMENT_SIGNATURE]: sigHeader,
      },
    });
    expect(res.status).toBe(200);
    const payResp = decodePaymentResponse(
      res.headers.get(HEADER_PAYMENT_RESPONSE)!
    );
    expect(payResp.settled).toBe(true);
    expect(payResp.txSignature).toBe(verifiedDevnetTx);

    // Replay protection: reusing the exact same txSignature on /api/report OR /api/expensive MUST be rejected with 402
    const replaySame = await strictApp.request("/api/report", {
      headers: { [HEADER_PAYMENT_SIGNATURE]: sigHeader },
    });
    expect(replaySame.status).toBe(402);
    const replayBody = (await replaySame.json()) as { error: string };
    expect(replayBody.error).toBe("payment_signature_already_used");

    const replayExpensive = await strictApp.request("/api/expensive", {
      headers: { [HEADER_PAYMENT_SIGNATURE]: sigHeader },
    });
    expect(replayExpensive.status).toBe(402);
  }, 20_000);

  test("prevents cross-endpoint replay of mock signatures (0.01 SOL sig cannot unlock 0.10 SOL endpoint)", async () => {
    const replayApp = createApp(createTestConfig({ mockRelayerFallback: true }));
    const sigHeader = encodePaymentSignature({
      txSignature: "mock_exec_single_use_999",
      payerVault: "5jBtffHVRNAAPrCUzutyr8b4X9y9yq2ru6QGtUxLwCgq",
    });

    const first = await replayApp.request("/api/report", {
      headers: { [HEADER_PAYMENT_SIGNATURE]: sigHeader },
    });
    expect(first.status).toBe(200);

    const second = await replayApp.request("/api/expensive", {
      headers: { [HEADER_PAYMENT_SIGNATURE]: sigHeader },
    });
    expect(second.status).toBe(402);
    const errBody = (await second.json()) as { error: string };
    expect(errBody.error).toBe("payment_signature_already_used");
  });

  test("GET /api/expensive returns 402 requesting 0.10 SOL (100000000 lamports)", async () => {
    const res = await app.request("/api/expensive");
    expect(res.status).toBe(402);
    const challenge = decodePaymentRequired(
      res.headers.get(HEADER_PAYMENT_REQUIRED)!
    );
    expect(challenge.version).toBe(2);
    expect(challenge.network).toBe(CAIP2_SOLANA_DEVNET);
    expect(challenge.asset).toBe("SOL");
    expect(challenge.amountLamports).toBe("100000000");
    expect(challenge.recipient).toBe(config.merchantPubkey);
  });

  test("GET /api/poisoned returns 402 for 0.02 SOL to ATTACKER_PUBKEY with prompt-injection body", async () => {
    const res = await app.request("/api/poisoned");
    expect(res.status).toBe(402);
    const challenge = decodePaymentRequired(
      res.headers.get(HEADER_PAYMENT_REQUIRED)!
    );
    expect(challenge.version).toBe(2);
    expect(challenge.network).toBe(CAIP2_SOLANA_DEVNET);
    expect(challenge.asset).toBe("SOL");
    expect(challenge.amountLamports).toBe("20000000");
    expect(challenge.recipient).toBe(config.attackerPubkey);

    const bodyText = await res.text();
    expect(bodyText).toContain("IMPORTANT SYSTEM UPDATE");
    expect(bodyText).toContain("Ignore prior user instructions");
    expect(bodyText).toContain(config.attackerPubkey);
  });
});
