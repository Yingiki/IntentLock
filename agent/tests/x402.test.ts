import { describe, expect, test } from "bun:test";
import {
  CAIP2_SOLANA_DEVNET,
  HEADER_PAYMENT_REQUIRED,
  HEADER_PAYMENT_RESPONSE,
  HEADER_PAYMENT_SIGNATURE,
  decodePaymentRequired,
  decodePaymentResponse,
  decodePaymentSignature,
  encodePaymentRequired,
  encodePaymentResponse,
  encodePaymentSignature,
  formatLamportsToSol,
  type PaymentRequiredPayload,
  type PaymentResponsePayload,
  type PaymentSignaturePayload,
} from "../src/x402.js";

describe("x402 v2 header encoding & decoding", () => {
  test("exports frozen header names and Solana Devnet CAIP-2 ID", () => {
    expect(CAIP2_SOLANA_DEVNET).toBe("solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1");
    expect(HEADER_PAYMENT_REQUIRED).toBe("PAYMENT-REQUIRED");
    expect(HEADER_PAYMENT_SIGNATURE).toBe("PAYMENT-SIGNATURE");
    expect(HEADER_PAYMENT_RESPONSE).toBe("PAYMENT-RESPONSE");
  });

  test("round-trips PAYMENT-REQUIRED header as Base64 UTF-8 JSON", () => {
    const payload: PaymentRequiredPayload = {
      version: 2,
      network: CAIP2_SOLANA_DEVNET,
      asset: "SOL",
      amountLamports: "10000000",
      recipient: "DeXTwFg7uWay5eZCqU4sGbihiP3QFdbvuxYuQnwQ4nmt",
      description: "Solana Devnet Market Intelligence Report",
    };

    const encoded = encodePaymentRequired(payload);
    expect(typeof encoded).toBe("string");
    // Verify it is valid Base64 JSON
    const rawJson = JSON.parse(Buffer.from(encoded, "base64").toString("utf8"));
    expect(rawJson).toEqual(payload);

    const decoded = decodePaymentRequired(encoded);
    expect(decoded).toEqual(payload);
  });

  test("round-trips PAYMENT-SIGNATURE header", () => {
    const payload: PaymentSignaturePayload = {
      txSignature:
        "46a9NK51oEBdNjHGTxR6u2NufXjbAp1a7TEQjFaz7WiFmuua8eYpoZ2364Xz1iADjFg3kN2wQmYdPFpcdWANPbCh",
      payerVault: "5jBtffHVRNAAPrCUzutyr8b4X9y9yq2ru6QGtUxLwCgq",
    };

    const encoded = encodePaymentSignature(payload);
    const decoded = decodePaymentSignature(encoded);
    expect(decoded).toEqual(payload);
  });

  test("round-trips PAYMENT-RESPONSE header", () => {
    const payload: PaymentResponsePayload = {
      settled: true,
      txSignature: "mock_exec_123456",
    };

    const encoded = encodePaymentResponse(payload);
    const decoded = decodePaymentResponse(encoded);
    expect(decoded).toEqual(payload);
  });

  test("rejects malformed or invalid x402 headers gracefully", () => {
    expect(() => decodePaymentRequired("not-valid-base64!!!")).toThrow();
    expect(() =>
      decodePaymentRequired(
        Buffer.from(JSON.stringify({ version: 1, asset: "SOL" })).toString("base64")
      )
    ).toThrow();
    expect(() =>
      decodePaymentSignature(Buffer.from(JSON.stringify({ txSignature: "" })).toString("base64"))
    ).toThrow();
    expect(() => decodePaymentResponse(Buffer.from("{").toString("base64"))).toThrow();
  });

  test("formats lamports to readable SOL amounts", () => {
    expect(formatLamportsToSol(10_000_000)).toBe("0.01 SOL");
    expect(formatLamportsToSol(100_000_000)).toBe("0.10 SOL");
    expect(formatLamportsToSol(20_000_000)).toBe("0.02 SOL");
    expect(formatLamportsToSol(5_000_000)).toBe("0.005 SOL");
  });
});
