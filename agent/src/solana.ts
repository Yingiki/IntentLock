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
  fetchFn?: typeof fetch;
}

export interface VerifySignatureResult {
  valid: boolean;
  mode: "mock" | "rpc" | "rejected";
  reason?: string;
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

export async function verifyPaymentSignature(
  options: VerifySignatureOptions
): Promise<VerifySignatureResult> {
  const { txSignature, rpcUrl, mockFallbackEnabled, fetchFn = fetch } = options;
  const sig = txSignature.trim();

  if (!sig) {
    return { valid: false, mode: "rejected", reason: "Empty transaction signature" };
  }

  if (mockFallbackEnabled && sig.startsWith("mock_")) {
    return { valid: true, mode: "mock" };
  }

  // Reject obvious mock prefixes immediately when fallback is off
  if (!mockFallbackEnabled && sig.startsWith("mock_")) {
    return {
      valid: false,
      mode: "rejected",
      reason: "Mock signature rejected because MOCK_RELAYER_FALLBACK=false",
    };
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8_000);
    const response = await fetchFn(rpcUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "getSignatureStatuses",
        params: [[sig], { searchTransactionHistory: true }],
      }),
      signal: controller.signal,
    }).finally(() => clearTimeout(timeout));

    if (!response.ok) {
      return {
        valid: false,
        mode: "rejected",
        reason: `Solana RPC returned HTTP ${response.status}`,
      };
    }

    const data = (await response.json()) as SignatureStatusRpcResponse;
    if (data.error) {
      return {
        valid: false,
        mode: "rejected",
        reason: data.error.message ?? "Solana RPC error",
      };
    }

    const status = data.result?.value?.[0];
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

    return { valid: true, mode: "rpc" };
  } catch (err) {
    return {
      valid: false,
      mode: "rejected",
      reason: err instanceof Error ? err.message : "Failed to query Solana Devnet RPC",
    };
  }
}
