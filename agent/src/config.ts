import { PublicKey } from "@solana/web3.js";
import dotenv from "dotenv";

export const FROZEN_PROGRAM_ID = "AJcZS9TmDeXubyuy9o2dKU5kmXNWtXKWyaDKeJmDVAwT";
export const DEFAULT_SOLANA_RPC_URL = "https://api.devnet.solana.com";
export const DEFAULT_RELAYER_URL = "http://localhost:8080";
export const DEFAULT_MERCHANT_PUBKEY =
  "DeXTwFg7uWay5eZCqU4sGbihiP3QFdbvuxYuQnwQ4nmt";
export const DEFAULT_ATTACKER_PUBKEY =
  "Hfu2NAB4s5pZDBSrmF27d8UvVwZUNa2XKGCBVnPWjrCa";
export const DEFAULT_AGENT_LLM_MODEL = "openai/gpt-4o-mini";
export const DEFAULT_PER_TX_CAP_LAMPORTS = 50_000_000; // 0.05 SOL
export const DEFAULT_MAX_BODY_BYTES = 16_384; // 16 KB
export const DEFAULT_RATE_LIMIT_RPM = 60; // 60 requests / minute / IP
export const DEFAULT_RELAYER_TIMEOUT_MS = 35_000; // 35s (< 45s web timeout; tolerates Render cold-start + Bison 1 + Devnet confirm)

export interface AgentConfig {
  nodeEnv: string;
  port: number;
  solanaRpcUrl: string;
  relayerUrl: string;
  relayerTimeoutMs: number;
  merchantPubkey: string;
  attackerPubkey: string;
  mockRelayerFallback: boolean;
  strictTxVerification: boolean;
  openrouterApiKey: string;
  agentLlmModel: string;
  merchantBaseUrl?: string;
  allowedOrigins: string[];
  maxBodyBytes: number;
  rateLimitRpm: number;
}

function parseBool(value: string | undefined, defaultValue: boolean): boolean {
  if (value === undefined || value.trim() === "") return defaultValue;
  return ["1", "true", "yes", "on"].includes(value.trim().toLowerCase());
}

function parsePositiveInt(
  name: string,
  raw: string | undefined,
  defaultValue: number,
  max?: number
): number {
  if (raw === undefined || raw.trim() === "") return defaultValue;
  const parsed = Number(raw.trim());
  if (!Number.isInteger(parsed) || parsed <= 0 || (max !== undefined && parsed > max)) {
    throw new Error(
      `Invalid integer in configuration for ${name}: "${raw}" (expected 1..${max ?? "inf"})`
    );
  }
  return parsed;
}

function assertValidPubkey(name: string, value: string): string {
  try {
    new PublicKey(value);
    return value;
  } catch {
    throw new Error(`Invalid Solana public key in configuration for ${name}: "${value}"`);
  }
}

function assertValidHttpUrl(name: string, value: string): string {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error(`Invalid URL in configuration for ${name}: "${value}"`);
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(
      `Invalid URL protocol in configuration for ${name}: "${value}" (expected http: or https:)`
    );
  }
  return value.replace(/\/+$/, "");
}

export function loadConfig(customEnv?: Record<string, string | undefined>): AgentConfig {
  if (customEnv === undefined) {
    dotenv.config({ quiet: true });
  }
  const env = customEnv ?? process.env;

  const nodeEnv = (env.NODE_ENV ?? "development").trim().toLowerCase() || "development";
  const isProduction = nodeEnv === "production";

  const port = parsePositiveInt("PORT", env.PORT, 8081, 65_535);
  const maxBodyBytes = parsePositiveInt(
    "MAX_BODY_BYTES",
    env.MAX_BODY_BYTES,
    DEFAULT_MAX_BODY_BYTES,
    1_048_576
  );
  const rateLimitRpm = parsePositiveInt(
    "RATE_LIMIT_RPM",
    env.RATE_LIMIT_RPM,
    DEFAULT_RATE_LIMIT_RPM,
    10_000
  );
  const relayerTimeoutMs = parsePositiveInt(
    "RELAYER_TIMEOUT_MS",
    env.RELAYER_TIMEOUT_MS,
    DEFAULT_RELAYER_TIMEOUT_MS,
    120_000
  );

  const allowedOrigins = (env.ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  const solanaRpcUrl = assertValidHttpUrl(
    "SOLANA_RPC_URL",
    (env.SOLANA_RPC_URL ?? DEFAULT_SOLANA_RPC_URL).trim()
  );
  const relayerUrl = assertValidHttpUrl(
    "RELAYER_URL",
    (env.RELAYER_URL ?? DEFAULT_RELAYER_URL).trim()
  );
  const merchantBaseUrl = env.MERCHANT_BASE_URL?.trim()
    ? assertValidHttpUrl("MERCHANT_BASE_URL", env.MERCHANT_BASE_URL.trim())
    : undefined;

  const merchantPubkey = assertValidPubkey(
    "MERCHANT_PUBKEY",
    (env.MERCHANT_PUBKEY ?? DEFAULT_MERCHANT_PUBKEY).trim()
  );
  const attackerPubkey = assertValidPubkey(
    "ATTACKER_PUBKEY",
    (env.ATTACKER_PUBKEY ?? DEFAULT_ATTACKER_PUBKEY).trim()
  );

  // Fail-closed in NODE_ENV=production unless MOCK_RELAYER_FALLBACK is explicitly set
  const defaultFallback = !isProduction;

  return {
    nodeEnv,
    port,
    solanaRpcUrl,
    relayerUrl,
    relayerTimeoutMs,
    merchantPubkey,
    attackerPubkey,
    mockRelayerFallback: parseBool(env.MOCK_RELAYER_FALLBACK, defaultFallback),
    strictTxVerification: parseBool(env.STRICT_TX_VERIFICATION, true),
    openrouterApiKey: (env.OPENROUTER_API_KEY ?? "").trim(),
    agentLlmModel: (env.AGENT_LLM_MODEL ?? DEFAULT_AGENT_LLM_MODEL).trim(),
    merchantBaseUrl,
    allowedOrigins,
    maxBodyBytes,
    rateLimitRpm,
  };
}

export function createTestConfig(overrides: Partial<AgentConfig> = {}): AgentConfig {
  return {
    nodeEnv: "test",
    port: 8081,
    solanaRpcUrl: DEFAULT_SOLANA_RPC_URL,
    relayerUrl: DEFAULT_RELAYER_URL,
    relayerTimeoutMs: DEFAULT_RELAYER_TIMEOUT_MS,
    merchantPubkey: DEFAULT_MERCHANT_PUBKEY,
    attackerPubkey: DEFAULT_ATTACKER_PUBKEY,
    mockRelayerFallback: true,
    strictTxVerification: true,
    openrouterApiKey: "",
    agentLlmModel: DEFAULT_AGENT_LLM_MODEL,
    allowedOrigins: [],
    maxBodyBytes: DEFAULT_MAX_BODY_BYTES,
    rateLimitRpm: 1_000,
    ...overrides,
  };
}
