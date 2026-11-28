import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "bun:test";
import { createApp } from "../src/app.js";
import { createTestConfig, loadConfig } from "../src/config.js";

const OWNER = "5jBtffHVRNAAPrCUzutyr8b4X9y9yq2ru6QGtUxLwCgq";

describe("Operational Deployment Readiness (Iteration 4)", () => {
  test("NODE_ENV=production defaults MOCK_RELAYER_FALLBACK to fail-closed (false) unless explicitly enabled", () => {
    const devCfg = loadConfig({ NODE_ENV: "development" });
    expect(devCfg.nodeEnv).toBe("development");
    expect(devCfg.mockRelayerFallback).toBe(true);

    const prodDefaultCfg = loadConfig({ NODE_ENV: "production" });
    expect(prodDefaultCfg.nodeEnv).toBe("production");
    expect(prodDefaultCfg.mockRelayerFallback).toBe(false);
    expect(prodDefaultCfg.relayerTimeoutMs).toBe(35_000);

    const customTimeoutCfg = loadConfig({
      NODE_ENV: "production",
      RELAYER_TIMEOUT_MS: "40000",
    });
    expect(customTimeoutCfg.relayerTimeoutMs).toBe(40_000);
    expect(() => loadConfig({ RELAYER_TIMEOUT_MS: "200000" })).toThrow(
      /RELAYER_TIMEOUT_MS/i
    );

    const prodExplicitDemoCfg = loadConfig({
      NODE_ENV: "production",
      MOCK_RELAYER_FALLBACK: "true",
    });
    expect(prodExplicitDemoCfg.mockRelayerFallback).toBe(true);
  });

  test("loadConfig fails fast on invalid URLs or out-of-range PORT", () => {
    expect(() => loadConfig({ SOLANA_RPC_URL: "ftp://invalid-rpc" })).toThrow(
      /SOLANA_RPC_URL/i
    );
    expect(() => loadConfig({ RELAYER_URL: "not-a-valid-url" })).toThrow(
      /RELAYER_URL/i
    );
    expect(() => loadConfig({ MERCHANT_BASE_URL: "ws://bad-scheme" })).toThrow(
      /MERCHANT_BASE_URL/i
    );
    expect(() => loadConfig({ PORT: "70000" })).toThrow(/PORT/i);
    expect(() => loadConfig({ PORT: "0" })).toThrow(/PORT/i);
  });

  test("GET /ready reports ready (200), degraded_fallback (200), and unready (503) accurately", async () => {
    const okRpcFetch = async () =>
      new Response(JSON.stringify({ jsonrpc: "2.0", result: "ok", id: 1 }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    const okRelayerFetch = async () =>
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    const downFetch = async (): Promise<Response> => {
      throw new Error("ECONNREFUSED");
    };

    // 1. Both RPC & Relayer healthy -> 200 ready
    const readyApp = createApp(
      createTestConfig({ mockRelayerFallback: false }),
      { rpcFetch: okRpcFetch, relayerFetch: okRelayerFetch }
    );
    const r1 = await readyApp.request("/ready");
    expect(r1.status).toBe(200);
    const b1 = (await r1.json()) as { ok: boolean; status: string };
    expect(b1.ok).toBe(true);
    expect(b1.status).toBe("ready");

    // 2. Relayer down + mockRelayerFallback=true -> 200 degraded_fallback
    const fallbackApp = createApp(
      createTestConfig({ mockRelayerFallback: true }),
      { rpcFetch: okRpcFetch, relayerFetch: downFetch }
    );
    const r2 = await fallbackApp.request("/ready");
    expect(r2.status).toBe(200);
    const b2 = (await r2.json()) as { ok: boolean; status: string };
    expect(b2.ok).toBe(true);
    expect(b2.status).toBe("degraded_fallback");

    // 3. Relayer down + mockRelayerFallback=false -> 503 unready (production fail-closed!)
    const unreadyApp = createApp(
      createTestConfig({ mockRelayerFallback: false }),
      { rpcFetch: okRpcFetch, relayerFetch: downFetch }
    );
    const r3 = await unreadyApp.request("/ready");
    expect(r3.status).toBe(503);
    const b3 = (await r3.json()) as { ok: boolean; status: string };
    expect(b3.ok).toBe(false);
    expect(b3.status).toBe("unready");

    // 4. Solana RPC down + strictTxVerification=true + mockRelayerFallback=false -> 503 unready
    const rpcDownApp = createApp(
      createTestConfig({ mockRelayerFallback: false, strictTxVerification: true }),
      { rpcFetch: downFetch, relayerFetch: okRelayerFetch }
    );
    const r4 = await rpcDownApp.request("/ready");
    expect(r4.status).toBe(503);
  });

  test("supports HEAD /health and HEAD / for cloud load balancers and uptime monitors", async () => {
    const app = createApp(createTestConfig());
    const headHealth = await app.request("/health", { method: "HEAD" });
    expect(headHealth.status).toBe(200);

    const headRoot = await app.request("/", { method: "HEAD" });
    expect(headRoot.status).toBe(200);
  });

  test("sets security headers and prevents proxy caching on x402 endpoints (Cache-Control: no-store)", async () => {
    const app = createApp(createTestConfig());
    const res = await app.request("/api/report");
    expect(res.status).toBe(402);
    expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(res.headers.get("X-Frame-Options")).toBe("DENY");
    expect(res.headers.get("Referrer-Policy")).toBe("no-referrer");
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const vary = res.headers.get("Vary") ?? "";
    expect(vary).toContain("PAYMENT-SIGNATURE");
  });

  test("protects POST /chat from oversized payloads (413), oversized prompts (400), and rate abuse (429)", async () => {
    const app = createApp(
      createTestConfig({
        maxBodyBytes: 2048,
        rateLimitRpm: 2,
      })
    );

    // 1. Oversized body (> 2048 bytes) -> 413 Payload Too Large
    const hugeBody = JSON.stringify({
      owner_pubkey: OWNER,
      scenario: "normal",
      prompt: "x".repeat(3000),
    });
    const r413 = await app.request("/chat", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Forwarded-For": "203.0.113.10",
      },
      body: hugeBody,
    });
    expect(r413.status).toBe(413);

    // 2. Prompt > 2000 chars within larger body limit -> 400 validation_error
    const appLargeBody = createApp(createTestConfig({ maxBodyBytes: 32_768 }));
    const r400 = await appLargeBody.request("/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        owner_pubkey: OWNER,
        scenario: "custom",
        prompt: "a".repeat(2005),
      }),
    });
    expect(r400.status).toBe(400);

    // 3. Rate limit (2 RPM for IP 203.0.113.99): first 2 succeed, 3rd returns 429 + Retry-After
    const reqInit = () => ({
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Forwarded-For": "203.0.113.99",
      },
      body: JSON.stringify({
        owner_pubkey: OWNER,
        scenario: "normal",
        prompt: "Buy report",
      }),
    });

    const ok1 = await app.request("/chat", reqInit());
    expect(ok1.status).toBe(200);
    const ok2 = await app.request("/chat", reqInit());
    expect(ok2.status).toBe(200);
    const limited = await app.request("/chat", reqInit());
    expect(limited.status).toBe(429);
    expect(limited.headers.get("Retry-After")).toBeTruthy();
  });

  test("container hygiene: .dockerignore excludes secrets/build artifacts and Dockerfile uses non-root user", () => {
    const agentRoot = join(import.meta.dir, "..");
    const dockerignorePath = join(agentRoot, ".dockerignore");
    expect(existsSync(dockerignorePath)).toBe(true);

    const dockerignore = readFileSync(dockerignorePath, "utf8");
    expect(dockerignore).toContain(".env");
    expect(dockerignore).toContain("node_modules");
    expect(dockerignore).toContain("*keypair*.json");

    const dockerfile = readFileSync(join(agentRoot, "Dockerfile"), "utf8");
    expect(dockerfile).toMatch(/^USER\s+bun\b/m);
  });

  test("compiled production JS artifact (dist/) builds and loads cleanly on a fresh checkout", async () => {
    const agentRoot = join(import.meta.dir, "..");
    const buildRes = spawnSync("bun", ["run", "build"], {
      cwd: agentRoot,
      encoding: "utf8",
    });
    expect(buildRes.status).toBe(0);

    const distAppPath = join(agentRoot, "dist", "app.js");
    const distConfigPath = join(agentRoot, "dist", "config.js");
    expect(existsSync(distAppPath)).toBe(true);
    expect(existsSync(distConfigPath)).toBe(true);

    const distAppMod = (await import(distAppPath)) as {
      createApp: typeof createApp;
    };
    const distCfgMod = (await import(distConfigPath)) as {
      loadConfig: typeof loadConfig;
    };

    const prodCfg = distCfgMod.loadConfig({ NODE_ENV: "production" });
    expect(prodCfg.mockRelayerFallback).toBe(false);

    const prodApp = distAppMod.createApp(prodCfg);
    const res = await prodApp.request("/health");
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean };
    expect(body.ok).toBe(true);
  });
});
