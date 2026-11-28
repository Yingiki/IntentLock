import { Hono } from "hono";
import { cors } from "hono/cors";
import type { AgentConfig } from "./config.js";
import { registerMerchantRoutes } from "./merchant.js";
import {
  CAIP2_SOLANA_DEVNET,
  HEADER_PAYMENT_REQUIRED,
  HEADER_PAYMENT_RESPONSE,
  HEADER_PAYMENT_SIGNATURE,
} from "./x402.js";

export interface CreateAppOptions {
  rpcFetch?: typeof fetch;
  relayerFetch?: typeof fetch;
  llmFetch?: typeof fetch;
  onMerchantRetryHeader?: (headerValue: string) => void;
}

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

export function createApp(config: AgentConfig, options: CreateAppOptions = {}): Hono {
  const app = new Hono();

  app.use(
    "*",
    cors({
      origin: (origin) =>
        isOriginAllowed(origin, config.allowedOrigins) ? origin : "",
      allowMethods: ["GET", "POST", "OPTIONS"],
      allowHeaders: [
        "Content-Type",
        "Authorization",
        HEADER_PAYMENT_SIGNATURE,
      ],
      exposeHeaders: [HEADER_PAYMENT_REQUIRED, HEADER_PAYMENT_RESPONSE],
      maxAge: 600,
    })
  );

  app.get("/health", (c) => {
    return c.json({
      ok: true,
      service: "intentlock-agent-x402",
      relayer_url: config.relayerUrl,
      network: CAIP2_SOLANA_DEVNET,
    });
  });

  registerMerchantRoutes(app, config, { rpcFetch: options.rpcFetch });

  return app;
}
