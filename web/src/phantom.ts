// Minimal Phantom integration (no wallet adapter): connect, sign and listen for account changes.
import type { PublicKey, Transaction, VersionedTransaction } from '@solana/web3.js'

export type PhantomProvider = {
  isPhantom?: boolean
  publicKey: PublicKey | null
  connect: (opts?: { onlyIfTrusted?: boolean }) => Promise<{ publicKey: PublicKey }>
  disconnect: () => Promise<void>
  signTransaction: <T extends Transaction | VersionedTransaction>(tx: T) => Promise<T>
  signAllTransactions: <T extends Transaction | VersionedTransaction>(txs: T[]) => Promise<T[]>
  signAndSendTransaction: <T extends Transaction | VersionedTransaction>(
    tx: T,
    opts?: { skipPreflight?: boolean; maxRetries?: number },
  ) => Promise<{ signature: string }>
  on: (event: 'accountChanged' | 'disconnect', handler: (arg?: PublicKey | null) => void) => void
  removeListener?: (event: string, handler: (...args: unknown[]) => void) => void
}

export const PHANTOM_DOWNLOAD_URL = 'https://phantom.com/download'

export function getPhantom(): PhantomProvider | null {
  const w = window as unknown as { phantom?: { solana?: PhantomProvider }; solana?: PhantomProvider }
  const provider = w.phantom?.solana ?? w.solana
  return provider?.isPhantom ? provider : null
}
