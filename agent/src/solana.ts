import { PublicKey } from "@solana/web3.js";
import { FROZEN_PROGRAM_ID } from "./config.js";

/**
 * Frozen deployed Solana Devnet Anchor Program ID.
 * Note: This module is strictly READ-ONLY and holds ZERO private keys or SOL.
 */
export const INTENTLOCK_PROGRAM_ID = new PublicKey(FROZEN_PROGRAM_ID);

export function isValidSolanaPubkey(value: string): boolean {
  if (!value || value.length < 32 || value.length > 44) return false;
  try {
    new PublicKey(value);
    return true;
  } catch {
    return false;
  }
}

export function derivePolicyPda(ownerPubkey: string): string {
  const owner = new PublicKey(ownerPubkey);
  const [policyPda] = PublicKey.findProgramAddressSync(
    [Buffer.from("policy"), owner.toBuffer()],
    INTENTLOCK_PROGRAM_ID
  );
  return policyPda.toBase58();
}

export function deriveVaultPda(ownerPubkey: string): string {
  const owner = new PublicKey(ownerPubkey);
  const [vaultPda] = PublicKey.findProgramAddressSync(
    [Buffer.from("vault"), owner.toBuffer()],
    INTENTLOCK_PROGRAM_ID
  );
  return vaultPda.toBase58();
}

export function derivePendingPda(policyPda: string, nonce: bigint | number): string {
  const policy = new PublicKey(policyPda);
  const nonceBuf = Buffer.alloc(8);
  nonceBuf.writeBigUInt64LE(BigInt(nonce));
  const [pendingPda] = PublicKey.findProgramAddressSync(
    [Buffer.from("pending"), policy.toBuffer(), nonceBuf],
    INTENTLOCK_PROGRAM_ID
  );
  return pendingPda.toBase58();
}

export function buildExplorerTxUrl(txSignature: string): string {
  return `https://explorer.solana.com/tx/${txSignature}?cluster=devnet`;
}

export interface VerifySignatureOptions {
  txSignature: string;
  rpcUrl: string;
  mockFallbackEnabled: boolean;
  expectedRecipient?: string;
  expectedAmountLamports?: number;
  strictTransferCheck?: boolean;
  fetchFn?: typeof fetch;
  /**
   * Maximum retries when a freshly confirmed Devnet signature has not yet
   * propagated across load-balanced RPC nodes (defaults to 3 on live RPC, 0 when fetchFn is mocked).
   */
  maxRetries?: number;
  /**
   * Base backoff delay in ms between propagation retries (stepped: delay * (attempt + 1)).
   */
  retryDelayMs?: number;
}

export interface VerifySignatureResult {
  valid: boolean;
  mode: "mock" | "rpc" | "rejected";
  reason?: string;
  observedRecipientDeltaLamports?: number;
}

interface SignatureStatusRpcResponse {
  result?: {
    value?: Array<{
      slot?: number;
      confirmations?: number | null;
      err?: unknown;
      confirmationStatus?: string | null;
    } | null>;
  };
  error?: { code?: number; message?: string };
}

interface GetTransactionRpcResponse {
  result?: {
    meta?: {
      err?: unknown;
      preBalances?: number[];
      postBalances?: number[];
    } | null;
    transaction?: {
      message?: {
        accountKeys?: Array<string | { pubkey: string }>;
      };
    };
  } | null;
  error?: { code?: number; message?: string };
}

async function callSolanaRpc<T>(
  rpcUrl: string,
  method: string,
  params: unknown[],
  fetchFn: typeof fetch
): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8_000);
  try {
    const response = await fetchFn(rpcUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method,
        params,
      }),
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new Error(`Solana RPC returned HTTP ${response.status}`);
    }
    return (await response.json()) as T;
  } finally {
    clearTimeout(timeout);
  }
}

function sleep(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function verifyPaymentSignature(
  options: VerifySignatureOptions
): Promise<VerifySignatureResult> {
  const {
    txSignature,
    rpcUrl,
    mockFallbackEnabled,
    expectedRecipient,
    expectedAmountLamports,
    strictTransferCheck = Boolean(expectedRecipient && expectedAmountLamports),
    fetchFn = fetch,
    maxRetries = options.fetchFn ? 0 : 3,
    retryDelayMs = options.fetchFn ? 0 : 450,
  } = options;
  const sig = txSignature.trim();

  if (!sig) {
    return { valid: false, mode: "rejected", reason: "Empty transaction signature" };
  }

  if (mockFallbackEnabled && sig.startsWith("mock_")) {
    return { valid: true, mode: "mock" };
  }

  if (!mockFallbackEnabled && sig.startsWith("mock_")) {
    return {
      valid: false,
      mode: "rejected",
      reason: "Mock signature rejected because MOCK_RELAYER_FALLBACK=false",
    };
  }

  let lastTransientReason = "Transaction signature not found on Solana Devnet";

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    if (attempt > 0) {
      await sleep(retryDelayMs * attempt);
    }

    try {
      const statusData = await callSolanaRpc<SignatureStatusRpcResponse>(
        rpcUrl,
        "getSignatureStatuses",
        [[sig], { searchTransactionHistory: true }],
        fetchFn
      );

      if (statusData.error) {
        lastTransientReason = statusData.error.message ?? "Solana RPC error";
        continue;
      }

      const status = statusData.result?.value?.[0];
      if (!status) {
        lastTransientReason = "Transaction signature not found on Solana Devnet";
        continue;
      }

      // Deterministic on-chain failure — never retry
      if (status.err !== null && status.err !== undefined) {
        return {
          valid: false,
          mode: "rejected",
          reason: "Transaction failed on-chain",
        };
      }

      const isConfirmed =
        status.confirmationStatus === "confirmed" ||
        status.confirmationStatus === "finalized" ||
        status.confirmations === null;

      if (!isConfirmed) {
        lastTransientReason = `Transaction confirmation status is ${status.confirmationStatus ?? "unknown"}`;
        continue;
      }

      // Strict on-chain transfer verification via getTransaction when expected recipient & amount are specified
      if (strictTransferCheck && expectedRecipient && expectedAmountLamports) {
        const txData = await callSolanaRpc<GetTransactionRpcResponse>(
          rpcUrl,
          "getTransaction",
          [sig, { encoding: "jsonParsed", maxSupportedTransactionVersion: 0, commitment: "confirmed" }],
          fetchFn
        );

        if (txData.error) {
          lastTransientReason =
            txData.error.message ?? "Failed to fetch transaction details from Solana RPC";
          continue;
        }

        const txResult = txData.result;
        if (!txResult || !txResult.meta || !txResult.transaction?.message?.accountKeys) {
          lastTransientReason = "Confirmed transaction details unavailable on Solana Devnet RPC";
          continue;
        }

        // Deterministic on-chain failure — never retry
        if (txResult.meta.err !== null && txResult.meta.err !== undefined) {
          return {
            valid: false,
            mode: "rejected",
            reason: "Transaction execution failed on-chain",
          };
        }

        const keys = txResult.transaction.message.accountKeys.map((entry) =>
          typeof entry === "string" ? entry : entry.pubkey
        );
        const recipientIdx = keys.indexOf(expectedRecipient);
        if (recipientIdx === -1) {
          return {
            valid: false,
            mode: "rejected",
            reason: `Expected recipient ${expectedRecipient} not found in transaction accounts`,
          };
        }

        const preBal = txResult.meta.preBalances?.[recipientIdx];
        const postBal = txResult.meta.postBalances?.[recipientIdx];
        if (typeof preBal !== "number" || typeof postBal !== "number") {
          return {
            valid: false,
            mode: "rejected",
            reason: "Missing balance metadata for recipient in transaction",
          };
        }

        const delta = postBal - preBal;
        if (delta < expectedAmountLamports) {
          return {
            valid: false,
            mode: "rejected",
            reason: `Recipient received ${delta} lamports, less than required ${expectedAmountLamports} lamports`,
            observedRecipientDeltaLamports: delta,
          };
        }

        return {
          valid: true,
          mode: "rpc",
          observedRecipientDeltaLamports: delta,
        };
      }

      return { valid: true, mode: "rpc" };
    } catch (err) {
      lastTransientReason =
        err instanceof Error ? err.message : "Failed to query Solana Devnet RPC";
    }
  }

  return {
    valid: false,
    mode: "rejected",
    reason: lastTransientReason,
  };
}
