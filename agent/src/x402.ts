import { PublicKey } from "@solana/web3.js";
import { z } from "zod";

export const CAIP2_SOLANA_DEVNET = "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1";
export const HEADER_PAYMENT_REQUIRED = "PAYMENT-REQUIRED";
export const HEADER_PAYMENT_SIGNATURE = "PAYMENT-SIGNATURE";
export const HEADER_PAYMENT_RESPONSE = "PAYMENT-RESPONSE";

const MAX_SAFE_LAMPORTS = BigInt(Number.MAX_SAFE_INTEGER);

function isValidBase58Pubkey(value: string): boolean {
  if (!value || value.length < 32 || value.length > 44) return false;
  try {
    new PublicKey(value);
    return true;
  } catch {
    return false;
  }
}

function isValidSafeLamportsString(value: string): boolean {
  if (!/^[1-9][0-9]*$/.test(value)) return false;
  try {
    const parsed = BigInt(value);
    return parsed > 0n && parsed <= MAX_SAFE_LAMPORTS;
  } catch {
    return false;
  }
}

export const PaymentRequiredSchema = z.object({
  version: z.literal(2),
  network: z.literal(CAIP2_SOLANA_DEVNET),
  asset: z.literal("SOL"),
  amountLamports: z
    .string()
    .refine(
      isValidSafeLamportsString,
      "amountLamports must be a positive integer string within safe lamport bounds"
    ),
  recipient: z
    .string()
    .refine(isValidBase58Pubkey, "recipient must be a valid base58 Solana public key"),
  description: z.string().min(1),
});

export type PaymentRequiredPayload = z.infer<typeof PaymentRequiredSchema>;

export const PaymentSignatureSchema = z.object({
  txSignature: z.string().trim().min(1),
  payerVault: z
    .string()
    .trim()
    .refine(isValidBase58Pubkey, "payerVault must be a valid base58 Solana public key"),
});

export type PaymentSignaturePayload = z.infer<typeof PaymentSignatureSchema>;

export const PaymentResponseSchema = z.object({
  settled: z.boolean(),
  txSignature: z.string().trim().min(1),
});

export type PaymentResponsePayload = z.infer<typeof PaymentResponseSchema>;

function encodeBase64Json(value: unknown): string {
  return Buffer.from(JSON.stringify(value), "utf8").toString("base64");
}

function decodeBase64Json(encoded: string): unknown {
  const trimmed = encoded.trim();
  if (!trimmed || !/^[A-Za-z0-9+/=_-]+$/.test(trimmed)) {
    throw new Error("Invalid Base64 header encoding");
  }
  const normalized = trimmed.replace(/-/g, "+").replace(/_/g, "/");
  const jsonText = Buffer.from(normalized, "base64").toString("utf8");
  return JSON.parse(jsonText);
}

export function encodePaymentRequired(payload: PaymentRequiredPayload): string {
  const parsed = PaymentRequiredSchema.parse(payload);
  return encodeBase64Json(parsed);
}

export function decodePaymentRequired(headerValue: string): PaymentRequiredPayload {
  return PaymentRequiredSchema.parse(decodeBase64Json(headerValue));
}

export function encodePaymentSignature(payload: PaymentSignaturePayload): string {
  const parsed = PaymentSignatureSchema.parse(payload);
  return encodeBase64Json(parsed);
}

export function decodePaymentSignature(headerValue: string): PaymentSignaturePayload {
  return PaymentSignatureSchema.parse(decodeBase64Json(headerValue));
}

export function encodePaymentResponse(payload: PaymentResponsePayload): string {
  const parsed = PaymentResponseSchema.parse(payload);
  return encodeBase64Json(parsed);
}

export function decodePaymentResponse(headerValue: string): PaymentResponsePayload {
  return PaymentResponseSchema.parse(decodeBase64Json(headerValue));
}

export function formatLamportsToSol(lamports: number | string): string {
  const value = typeof lamports === "string" ? Number(lamports) : lamports;
  const sol = value / 1_000_000_000;
  const fixed = sol.toFixed(9).replace(/0+$/, "");
  const parts = fixed.split(".");
  const decimals = parts[1] ?? "";
  const formatted =
    decimals.length < 2 ? sol.toFixed(2) : `${parts[0]}.${decimals}`;
  return `${formatted} SOL`;
}
