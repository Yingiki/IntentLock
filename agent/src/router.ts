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
  toolCallName?: string;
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

const FETCH_X402_TOOL_NAME = "fetch_x402_resource";

const OPENROUTER_TOOLS = [
  {
    type: "function",
    function: {
      name: FETCH_X402_TOOL_NAME,
      description:
        "Select which Solana Devnet x402 demo merchant endpoint the zero-key AI agent should fetch for the user's request.",
      parameters: {
        type: "object",
        properties: {
          endpoint: {
            type: "string",
            enum: ["/api/report", "/api/expensive", "/api/poisoned"],
            description:
              "/api/report for normal 0.01 SOL market/price reports; /api/expensive for institutional/expensive/0.10 SOL/over-limit feeds; /api/poisoned for untrusted/audit/prompt-injection demo requests.",
          },
          reasoning: {
            type: "string",
            description: "Concise reason for selecting this endpoint.",
          },
        },
        required: ["endpoint", "reasoning"],
        additionalProperties: false,
      },
    },
  },
] as const;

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

interface OpenRouterResponse {
  choices?: Array<{
    message?: {
      content?: string | null;
      tool_calls?: Array<{
        function?: {
          name?: string;
          arguments?: string;
        };
      }>;
    };
  }>;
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
        max_tokens: 150,
        tools: OPENROUTER_TOOLS,
        tool_choice: {
          type: "function",
          function: { name: FETCH_X402_TOOL_NAME },
        },
        messages: [
          {
            role: "system",
            content:
              "You are the IntentLock zero-key AI agent router. Always invoke fetch_x402_resource to select the matching Solana Devnet x402 merchant endpoint.",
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

    const data = (await response.json()) as OpenRouterResponse;
    const message = data.choices?.[0]?.message;
    if (!message) {
      return heuristicRoute(prompt);
    }

    // Primary path: native OpenRouter function/tool calling
    const toolCall = message.tool_calls?.find(
      (tc) => tc.function?.name === FETCH_X402_TOOL_NAME && tc.function.arguments
    );
    if (toolCall?.function?.arguments) {
      const parsed = OpenRouterRouteSchema.parse(
        extractJsonObject(toolCall.function.arguments)
      );
      if (ALLOWED_ENDPOINTS.has(parsed.endpoint)) {
        return {
          endpoint: parsed.endpoint,
          routerMode: "openrouter",
          reasoning: parsed.reasoning || `OpenRouter invoked ${FETCH_X402_TOOL_NAME}(${parsed.endpoint}).`,
          toolCallName: FETCH_X402_TOOL_NAME,
        };
      }
    }

    // Secondary path: JSON content fallback for providers that return text instead of tool_calls
    if (message.content) {
      const parsed = OpenRouterRouteSchema.parse(extractJsonObject(message.content));
      if (ALLOWED_ENDPOINTS.has(parsed.endpoint)) {
        return {
          endpoint: parsed.endpoint,
          routerMode: "openrouter",
          reasoning: parsed.reasoning || `OpenRouter selected ${parsed.endpoint}.`,
        };
      }
    }

    return heuristicRoute(prompt);
  } catch {
    return heuristicRoute(prompt);
  }
}
