import { describe, expect, test } from "bun:test";
import { createApp } from "../src/app.js";
import { createTestConfig, FROZEN_PROGRAM_ID, loadConfig } from "../src/config.js";
import { CAIP2_SOLANA_DEVNET } from "../src/x402.js";

describe("Production Hardening: Config, Discovery, Error Handling, Request IDs & Negative CORS", () => {
  test("loadConfig(customEnv) isolates from process.env and fails fast on invalid pubkeys", () => {
    const isolated = loadConfig({
      PORT: "9090",
      STRICT_TX_VERIFICATION: "false",
      ALLOWED_ORIGINS: "https://custom.example.com, https://demo.example.com",
    });
    expect(isolated.port).toBe(9090);
    expect(isolated.strictTxVerification).toBe(false);
    expect(isolated.allowedOrigins).toEqual([
      "https://custom.example.com",
      "https://demo.example.com",
    ]);
    // Must not pull local agent/.env OPENROUTER_API_KEY when explicit empty customEnv is passed
    expect(isolated.openrouterApiKey).toBe("");

    expect(() =>
      loadConfig({ MERCHANT_PUBKEY: "not-a-valid-solana-key" })
    ).toThrow(/MERCHANT_PUBKEY/i);

    expect(() =>
      loadConfig({ ATTACKER_PUBKEY: "bad-attacker-key" })
    ).toThrow(/ATTACKER_PUBKEY/i);
  });

  test("GET / returns structured service discovery JSON for cloud health probes and judges", async () => {
    const app = createApp(createTestConfig());
    const res = await app.request("/");
    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body.ok).toBe(true);
    expect(body.service).toBe("intentlock-agent-x402");
    expect(body.program_id).toBe(FROZEN_PROGRAM_ID);
    expect(body.network).toBe(CAIP2_SOLANA_DEVNET);
    expect(body.zero_key_agent).toBe(true);
    expect(Array.isArray(body.endpoints)).toBe(true);
  });

  test("GET /api/catalog lists all 3 x402 v2 demo merchant resources", async () => {
    const config = createTestConfig();
    const app = createApp(config);
    const res = await app.request("/api/catalog");
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      network: string;
      resources: Array<{
        path: string;
        amount_lamports: number;
        recipient: string;
      }>;
    };
    expect(body.network).toBe(CAIP2_SOLANA_DEVNET);
    expect(body.resources.length).toBe(3);
    expect(body.resources.map((r) => r.path)).toEqual([
      "/api/report",
      "/api/expensive",
      "/api/poisoned",
    ]);
    expect(body.resources[0]?.amount_lamports).toBe(10_000_000);
    expect(body.resources[1]?.amount_lamports).toBe(100_000_000);
    expect(body.resources[2]?.amount_lamports).toBe(20_000_000);
  });

  test("attaches X-Request-Id header and returns structured JSON 404 on unknown routes", async () => {
    const app = createApp(createTestConfig());

    const generatedRes = await app.request("/nonexistent-path");
    expect(generatedRes.status).toBe(404);
    expect(generatedRes.headers.get("X-Request-Id")).toBeTruthy();
    const body = (await generatedRes.json()) as { error: string; path: string };
    expect(body.error).toBe("not_found");
    expect(body.path).toBe("/nonexistent-path");

    const echoedRes = await app.request("/health", {
      headers: { "X-Request-Id": "req-trace-12345" },
    });
    expect(echoedRes.status).toBe(200);
    expect(echoedRes.headers.get("X-Request-Id")).toBe("req-trace-12345");
  });

  test("CORS rejects untrusted and spoofed origins (negative security check)", async () => {
    const app = createApp(createTestConfig());

    for (const evilOrigin of [
      "https://evil-phishing.example",
      "https://intentlock.vercel.app.attacker.com",
      "http://intentlock.vercel.app", // non-HTTPS vercel origin rejected
    ]) {
      const res = await app.request("/health", {
        headers: { Origin: evilOrigin },
      });
      expect(res.status).toBe(200);
      expect(res.headers.get("Access-Control-Allow-Origin")).toBeNull();
    }
  });
});
