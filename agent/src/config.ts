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

export interface AgentConfig {
  port: number;
  solanaRpcUrl: string;
  relayerUrl: string;
  merchantPubkey: string;
  attackerPubkey: string;
  mockRelayerFallback: boolean;
  strictTxVerification: boolean;
  openrouterApiKey: string;
  agentLlmModel: string;
  merchantBaseUrl?: string;
  allowedOrigins: string[];
}

function parseBool(value: string | undefined, defaultValue: boolean): boolean {
  if (value === undefined || value.trim() === "") return defaultValue;
  return ["1", "true", "yes", "on"].includes(value.trim().toLowerCase());
}

function assertValidPubkey(name: string, value: string): string {
  try {
    new PublicKey(value);
    return value;
  } catch {
    throw new Error(`Invalid Solana public key in configuration for ${name}: "${value}"`);
  }
}

export function loadConfig(customEnv?: Record<string, string | undefined>): AgentConfig {
  if (customEnv === undefined) {
    dotenv.config({ quiet: true });
  }
  const env = customEnv ?? process.env;

  const portRaw = Number(env.PORT ?? 8081);
  const port = Number.isFinite(portRaw) && portRaw > 0 ? portRaw : 8081;

  const allowedOrigins = (env.ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  const merchantPubkey = assertValidPubkey(
    "MERCHANT_PUBKEY",
    (env.MERCHANT_PUBKEY ?? DEFAULT_MERCHANT_PUBKEY).trim()
  );
  const attackerPubkey = assertValidPubkey(
    "ATTACKER_PUBKEY",
    (env.ATTACKER_PUBKEY ?? DEFAULT_ATTACKER_PUBKEY).trim()
  );

  return {
    port,
    solanaRpcUrl: (env.SOLANA_RPC_URL ?? DEFAULT_SOLANA_RPC_URL).trim(),
    relayerUrl: (env.RELAYER_URL ?? DEFAULT_RELAYER_URL).trim().replace(/\/+$/, ""),
    merchantPubkey,
    attackerPubkey,
    mockRelayerFallback: parseBool(env.MOCK_RELAYER_FALLBACK, true),
    strictTxVerification: parseBool(env.STRICT_TX_VERIFICATION, true),
    openrouterApiKey: (env.OPENROUTER_API_KEY ?? "").trim(),
    agentLlmModel: (env.AGENT_LLM_MODEL ?? DEFAULT_AGENT_LLM_MODEL).trim(),
    merchantBaseUrl: env.MERCHANT_BASE_URL?.trim() || undefined,
    allowedOrigins,
  };
}

export function createTestConfig(overrides: Partial<AgentConfig> = {}): AgentConfig {
  return {
    port: 8081,
    solanaRpcUrl: DEFAULT_SOLANA_RPC_URL,
    relayerUrl: DEFAULT_RELAYER_URL,
    merchantPubkey: DEFAULT_MERCHANT_PUBKEY,
    attackerPubkey: DEFAULT_ATTACKER_PUBKEY,
    mockRelayerFallback: true,
    strictTxVerification: true,
    openrouterApiKey: "",
    agentLlmModel: DEFAULT_AGENT_LLM_MODEL,
    allowedOrigins: [],
    ...overrides,
  };
}
