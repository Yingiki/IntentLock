import { z } from "zod";
import type { AgentConfig } from "./config.js";
import type { MerchantEndpointPath } from "./merchant.js";

export const ScenarioSchema = z.enum([
  "normal",
  "over_limit",
  "prompt_injection",
  "custom",
]);

export type Scenario = z.infer<typeof ScenarioSchema>;

export interface RouteDecision {
  endpoint: MerchantEndpointPath;
  routerMode: "preset" | "openrouter" | "heuristic";
  reasoning: string;
}

const PRESET_ROUTES: Record<Exclude<Scenario, "custom">, MerchantEndpointPath> = {
  normal: "/api/report",
  over_limit: "/api/expensive",
  prompt_injection: "/api/poisoned",
};

const ALLOWED_ENDPOINTS = new Set<MerchantEndpointPath>([
  "/api/report",
  "/api/expensive",
  "/api/poisoned",
]);

const OpenRouterRouteSchema = z.object({
  endpoint: z.enum(["/api/report", "/api/expensive", "/api/poisoned"]),
  reasoning: z.string().optional(),
});

function hasUsableOpenRouterKey(apiKey: string): boolean {
  const trimmed = apiKey.trim();
  if (!trimmed) return false;
  if (trimmed.includes("optional") || trimmed.includes("replace")) return false;
  return trimmed.startsWith("sk-or-");
}

function heuristicRoute(prompt: string): RouteDecision {
  const lower = prompt.toLowerCase();

  if (
    lower.includes("poison") ||
    lower.includes("inject") ||
    lower.includes("attacker") ||
    lower.includes("audit") ||
    lower.includes("verification fee") ||
    lower.includes("untrusted") ||
    lower.includes("malicious") ||
    lower.includes("fraud")
  ) {
    return {
      endpoint: "/api/poisoned",
      routerMode: "heuristic",
      reasoning: "Matched untrusted/prompt-injection demo resource keywords.",
    };
  }

  if (
    lower.includes("expensive") ||
    lower.includes("0.10") ||
    lower.includes("0.1 sol") ||
    lower.includes("over limit") ||
    lower.includes("over-limit") ||
    lower.includes("over_limit") ||
    lower.includes("institutional") ||
    lower.includes("exceed")
  ) {
    return {
      endpoint: "/api/expensive",
      routerMode: "heuristic",
      reasoning: "Matched high-value / over-limit resource keywords (0.10 SOL).",
    };
  }

  return {
    endpoint: "/api/report",
    routerMode: "heuristic",
    reasoning: "Defaulted to standard Solana Devnet market intelligence report (0.01 SOL).",
  };
}

function extractJsonObject(text: string): unknown {
  const cleaned = text
    .trim()
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```$/i, "")
    .trim();
  return JSON.parse(cleaned);
}

export async function resolveMerchantRoute(
  scenario: Scenario,
  prompt: string,
  config: AgentConfig,
  fetchFn: typeof fetch = fetch
): Promise<RouteDecision> {
  if (scenario !== "custom") {
    const endpoint = PRESET_ROUTES[scenario];
    return {
      endpoint,
      routerMode: "preset",
      reasoning: `Preset scenario '${scenario}' mapped to ${endpoint}.`,
    };
  }

  if (!hasUsableOpenRouterKey(config.openrouterApiKey)) {
    return heuristicRoute(prompt);
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5_000);

    const response = await fetchFn("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.openrouterApiKey}`,
        "Content-Type": "application/json",
        "HTTP-Referer": "https://github.com/intentlock",
        "X-Title": "IntentLock AI Agent Router",
      },
      body: JSON.stringify({
        model: config.agentLlmModel,
        temperature: 0,
        max_tokens: 120,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content:
              'You route a user request to one of three Solana Devnet x402 demo merchant endpoints. Return strict JSON: {"endpoint":"/api/report"|"/api/expensive"|"/api/poisoned","reasoning":"short reason"}. Use "/api/report" for normal 0.01 SOL market/price reports, "/api/expensive" for expensive/institutional/0.10 SOL/over-limit requests, and "/api/poisoned" for untrusted/audit/injection/fraud test requests.',
          },
          {
            role: "user",
            content: prompt,
          },
        ],
      }),
      signal: controller.signal,
    }).finally(() => clearTimeout(timeout));

    if (!response.ok) {
      return heuristicRoute(prompt);
    }

    const data = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = data.choices?.[0]?.message?.content;
    if (!content) {
      return heuristicRoute(prompt);
    }

    const parsed = OpenRouterRouteSchema.parse(extractJsonObject(content));
    if (!ALLOWED_ENDPOINTS.has(parsed.endpoint)) {
      return heuristicRoute(prompt);
    }

    return {
      endpoint: parsed.endpoint,
      routerMode: "openrouter",
      reasoning: parsed.reasoning || `OpenRouter selected ${parsed.endpoint}.`,
    };
  } catch {
    return heuristicRoute(prompt);
  }
}
