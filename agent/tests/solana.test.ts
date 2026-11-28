import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PublicKey } from "@solana/web3.js";
import {
  INTENTLOCK_PROGRAM_ID,
  buildExplorerTxUrl,
  derivePendingPda,
  derivePolicyPda,
  deriveVaultPda,
  isValidSolanaPubkey,
  verifyPaymentSignature,
} from "../src/solana.js";

const SAMPLE_OWNER = "DeXTwFg7uWay5eZCqU4sGbihiP3QFdbvuxYuQnwQ4nmt";
// Verified Devnet execute_payment tx from README.md
const VERIFIED_DEVNET_TX =
  "46a9NK51oEBdNjHGTxR6u2NufXjbAp1a7TEQjFaz7WiFmuua8eYpoZ2364Xz1iADjFg3kN2wQmYdPFpcdWANPbCh";

describe("Solana read-only PDA derivation & Devnet tx verification", () => {
  test("matches frozen Devnet Program ID", () => {
    expect(INTENTLOCK_PROGRAM_ID.toBase58()).toBe(
      "AJcZS9TmDeXubyuy9o2dKU5kmXNWtXKWyaDKeJmDVAwT"
    );
  });

  test("validates base58 Solana public keys", () => {
    expect(isValidSolanaPubkey(SAMPLE_OWNER)).toBe(true);
    expect(isValidSolanaPubkey("5jBtffHVRNAAPrCUzutyr8b4X9y9yq2ru6QGtUxLwCgq")).toBe(true);
    expect(isValidSolanaPubkey("not-a-pubkey")).toBe(false);
    expect(isValidSolanaPubkey("")).toBe(false);
  });

  test("derives policy, vault, and pending PDAs identically to lib.rs seeds", () => {
    const ownerPk = new PublicKey(SAMPLE_OWNER);
    const [expectedPolicy] = PublicKey.findProgramAddressSync(
      [Buffer.from("policy"), ownerPk.toBuffer()],
      INTENTLOCK_PROGRAM_ID
    );
    const [expectedVault] = PublicKey.findProgramAddressSync(
      [Buffer.from("vault"), ownerPk.toBuffer()],
      INTENTLOCK_PROGRAM_ID
    );
    const nonceBuf = Buffer.alloc(8);
    nonceBuf.writeBigUInt64LE(42n);
    const [expectedPending] = PublicKey.findProgramAddressSync(
      [Buffer.from("pending"), expectedPolicy.toBuffer(), nonceBuf],
      INTENTLOCK_PROGRAM_ID
    );

    expect(derivePolicyPda(SAMPLE_OWNER)).toBe(expectedPolicy.toBase58());
    expect(deriveVaultPda(SAMPLE_OWNER)).toBe(expectedVault.toBase58());
    expect(derivePendingPda(expectedPolicy.toBase58(), 42n)).toBe(
      expectedPending.toBase58()
    );
  });

  test("builds Devnet Solana Explorer URL", () => {
    expect(buildExplorerTxUrl("abc123")).toBe(
      "https://explorer.solana.com/tx/abc123?cluster=devnet"
    );
  });

  test("accepts mock_* signatures ONLY when mockFallbackEnabled is true", async () => {
    const accepted = await verifyPaymentSignature({
      txSignature: "mock_exec_123456",
      rpcUrl: "https://api.devnet.solana.com",
      mockFallbackEnabled: true,
    });
    expect(accepted.valid).toBe(true);
    expect(accepted.mode).toBe("mock");

    const rejected = await verifyPaymentSignature({
      txSignature: "mock_exec_123456",
      rpcUrl: "https://api.devnet.solana.com",
      mockFallbackEnabled: false,
      fetchFn: async () =>
        new Response(
          JSON.stringify({ jsonrpc: "2.0", id: 1, result: { value: [null] } }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        ),
    });
    expect(rejected.valid).toBe(false);
  });

  test("verifies confirmed vs failed vs missing tx signatures via JSON-RPC", async () => {
    const confirmed = await verifyPaymentSignature({
      txSignature: "5realSigConfirmed",
      rpcUrl: "https://mock-rpc.local",
      mockFallbackEnabled: false,
      fetchFn: async () =>
        new Response(
          JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            result: {
              value: [
                {
                  slot: 123456,
                  confirmations: null,
                  err: null,
                  confirmationStatus: "finalized",
                },
              ],
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        ),
    });
    expect(confirmed.valid).toBe(true);
    expect(confirmed.mode).toBe("rpc");

    const failedTx = await verifyPaymentSignature({
      txSignature: "5realSigFailed",
      rpcUrl: "https://mock-rpc.local",
      mockFallbackEnabled: false,
      fetchFn: async () =>
        new Response(
          JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            result: {
              value: [
                {
                  slot: 123456,
                  confirmations: 10,
                  err: { InstructionError: [0, { Custom: 6005 }] },
                  confirmationStatus: "confirmed",
                },
              ],
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        ),
    });
    expect(failedTx.valid).toBe(false);

    const missingTx = await verifyPaymentSignature({
      txSignature: "5missingSig",
      rpcUrl: "https://mock-rpc.local",
      mockFallbackEnabled: false,
      fetchFn: async () =>
        new Response(
          JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            result: { value: [null] },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        ),
    });
    expect(missingTx.valid).toBe(false);
  });

  test("live Solana Devnet RPC check verifies confirmed IntentLock transaction & exact recipient balance delta", async () => {
    // Verified Devnet tx recipient (2yrKmqe... received exactly +10_000_000 lamports from Vault PDA)
    const txRecipient = "2yrKmqeH7iGBZr9NC79Ain1xSDde4i2s9WE2AmeoVybV";
    const res = await verifyPaymentSignature({
      txSignature: VERIFIED_DEVNET_TX,
      rpcUrl: "https://api.devnet.solana.com",
      mockFallbackEnabled: false,
      expectedRecipient: txRecipient,
      expectedAmountLamports: 10_000_000,
      strictTransferCheck: true,
    });
    expect(res.valid).toBe(true);
    expect(res.mode).toBe("rpc");

    // Same real Devnet tx MUST FAIL if merchant expects a higher amount (0.10 SOL > 0.01 SOL paid)
    const underpaid = await verifyPaymentSignature({
      txSignature: VERIFIED_DEVNET_TX,
      rpcUrl: "https://api.devnet.solana.com",
      mockFallbackEnabled: false,
      expectedRecipient: txRecipient,
      expectedAmountLamports: 100_000_000,
      strictTransferCheck: true,
    });
    expect(underpaid.valid).toBe(false);

    // Same real Devnet tx MUST FAIL if merchant expects a different recipient
    const wrongRecipient = await verifyPaymentSignature({
      txSignature: VERIFIED_DEVNET_TX,
      rpcUrl: "https://api.devnet.solana.com",
      mockFallbackEnabled: false,
      expectedRecipient: SAMPLE_OWNER,
      expectedAmountLamports: 10_000_000,
      strictTransferCheck: true,
    });
    expect(wrongRecipient.valid).toBe(false);

    const fake = await verifyPaymentSignature({
      txSignature: "1111111111111111111111111111111111111111111111111111111111111111",
      rpcUrl: "https://api.devnet.solana.com",
      mockFallbackEnabled: false,
    });
    expect(fake.valid).toBe(false);
  }, 20_000);

  test("enforces zero-key invariant: agent/src never imports or uses Keypair or private keys", () => {
    const srcDir = join(import.meta.dir, "..", "src");
    const files = readdirSync(srcDir).filter((f) => f.endsWith(".ts"));
    expect(files.length).toBeGreaterThan(0);

    for (const file of files) {
      const content = readFileSync(join(srcDir, file), "utf8");
      expect(content).not.toMatch(/\bKeypair\b/);
      expect(content).not.toMatch(/\bfromSecretKey\b/);
      expect(content).not.toMatch(/\bsendAndConfirmTransaction\b/);
      expect(content).not.toMatch(/guardian-devnet\.json/);
    }
  });
});
