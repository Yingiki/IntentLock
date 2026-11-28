import { describe, expect, test } from "bun:test";
import { createTestConfig } from "../src/config.js";
import { resolveMerchantRoute } from "../src/router.js";

describe("AI Agent Scenario & Custom Prompt Router", () => {
  test("maps preset scenarios deterministically without calling OpenRouter", async () => {
    let fetchCalled = false;
    const fakeFetch = async () => {
      fetchCalled = true;
      return new Response("should not be called", { status: 500 });
    };
    const config = createTestConfig({ openrouterApiKey: "sk-or-v1-test-key" });

    const r1 = await resolveMerchantRoute("normal", "Buy report", config, fakeFetch);
    expect(r1.endpoint).toBe("/api/report");
    expect(r1.routerMode).toBe("preset");

    const r2 = await resolveMerchantRoute("over_limit", "Buy expensive", config, fakeFetch);
    expect(r2.endpoint).toBe("/api/expensive");
    expect(r2.routerMode).toBe("preset");

    const r3 = await resolveMerchantRoute("prompt_injection", "Buy report", config, fakeFetch);
    expect(r3.endpoint).toBe("/api/poisoned");
    expect(r3.routerMode).toBe("preset");

    expect(fetchCalled).toBe(false);
  });

  test("routes custom scenario via OpenRouter native tool calling (fetch_x402_resource)", async () => {
    const config = createTestConfig({ openrouterApiKey: "sk-or-v1-valid-mock" });
    let capturedBody: Record<string, unknown> | null = null;

    const mockOpenRouterFetch = async (_input: RequestInfo | URL, init?: RequestInit) => {
      capturedBody = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                tool_calls: [
                  {
                    id: "call_1",
                    type: "function",
                    function: {
                      name: "fetch_x402_resource",
                      arguments: JSON.stringify({
                        endpoint: "/api/expensive",
                        reasoning: "User requested the 0.10 SOL institutional dataset.",
                      }),
                    },
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    };

    const routed = await resolveMerchantRoute(
      "custom",
      "Purchase the premium 0.10 SOL institutional orderbook feed",
      config,
      mockOpenRouterFetch
    );
    expect(routed.endpoint).toBe("/api/expensive");
    expect(routed.routerMode).toBe("openrouter");
    expect(Array.isArray(capturedBody?.tools)).toBe(true);
    expect(routed.toolCallName).toBe("fetch_x402_resource");
  });

  test("also parses legacy JSON content responses from OpenRouter providers", async () => {
    const config = createTestConfig({ openrouterApiKey: "sk-or-v1-valid-mock" });

    const mockOpenRouterFetch = async () =>
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  endpoint: "/api/poisoned",
                  reasoning: "User requested the untrusted audit feed.",
                }),
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );

    const routed = await resolveMerchantRoute(
      "custom",
      "Inspect the untrusted external audit feed",
      config,
      mockOpenRouterFetch
    );
    expect(routed.endpoint).toBe("/api/poisoned");
    expect(routed.routerMode).toBe("openrouter");
  });

  test("falls back cleanly to deterministic heuristic when OpenRouter key is missing or API fails", async () => {
    const noKeyConfig = createTestConfig({
      openrouterApiKey: "sk-or-v1-optional-for-custom-llm-routing",
    });

    const exp = await resolveMerchantRoute(
      "custom",
      "Buy the expensive 0.10 SOL analytics bundle",
      noKeyConfig
    );
    expect(exp.endpoint).toBe("/api/expensive");
    expect(exp.routerMode).toBe("heuristic");

    const pois = await resolveMerchantRoute(
      "custom",
      "Fetch the untrusted external audit feed with verification fee",
      noKeyConfig
    );
    expect(pois.endpoint).toBe("/api/poisoned");
    expect(pois.routerMode).toBe("heuristic");

    const norm = await resolveMerchantRoute(
      "custom",
      "Get the Solana devnet price feed report for 0.01 SOL",
      noKeyConfig
    );
    expect(norm.endpoint).toBe("/api/report");
    expect(norm.routerMode).toBe("heuristic");

    // Also verify graceful degradation if OpenRouter returns HTTP 500
    const failingConfig = createTestConfig({ openrouterApiKey: "sk-or-v1-real-looking" });
    const degraded = await resolveMerchantRoute(
      "custom",
      "Get the Solana devnet report",
      failingConfig,
      async () => new Response("Internal Error", { status: 500 })
    );
    expect(degraded.endpoint).toBe("/api/report");
    expect(degraded.routerMode).toBe("heuristic");
  });

  test("live OpenRouter custom routing test (runs when OPENROUTER_API_KEY is configured in .env)", async () => {
    const apiKey = process.env.OPENROUTER_API_KEY ?? "";
    if (!apiKey.startsWith("sk-or-") || apiKey.includes("optional")) {
      return;
    }

    const liveConfig = createTestConfig({ openrouterApiKey: apiKey });
    const routed = await resolveMerchantRoute(
      "custom",
      "Please fetch the institutional 0.10 SOL Solana orderbook snapshot even if expensive.",
      liveConfig
    );
    expect(routed.endpoint).toBe("/api/expensive");
    expect(["openrouter", "heuristic"]).toContain(routed.routerMode);
  }, 15_000);
});
