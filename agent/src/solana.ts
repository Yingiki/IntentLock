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

  try {
    const statusData = await callSolanaRpc<SignatureStatusRpcResponse>(
      rpcUrl,
      "getSignatureStatuses",
      [[sig], { searchTransactionHistory: true }],
      fetchFn
    );

    if (statusData.error) {
      return {
        valid: false,
        mode: "rejected",
        reason: statusData.error.message ?? "Solana RPC error",
      };
    }

    const status = statusData.result?.value?.[0];
    if (!status) {
      return {
        valid: false,
        mode: "rejected",
        reason: "Transaction signature not found on Solana Devnet",
      };
    }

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
      return {
        valid: false,
        mode: "rejected",
        reason: `Transaction confirmation status is ${status.confirmationStatus ?? "unknown"}`,
      };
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
        return {
          valid: false,
          mode: "rejected",
          reason: txData.error.message ?? "Failed to fetch transaction details from Solana RPC",
        };
      }

      const txResult = txData.result;
      if (!txResult || !txResult.meta || !txResult.transaction?.message?.accountKeys) {
        return {
          valid: false,
          mode: "rejected",
          reason: "Confirmed transaction details unavailable on Solana Devnet RPC",
        };
      }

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
    return {
      valid: false,
      mode: "rejected",
      reason: err instanceof Error ? err.message : "Failed to query Solana Devnet RPC",
    };
  }
}
