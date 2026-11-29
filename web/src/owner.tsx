// The "active owner": the fixed demo account by default (no login), or the visitor's own
// Phantom wallet if they choose to connect it.
import { PublicKey } from '@solana/web3.js'
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { DEMO_OWNER } from './config'
import { getPhantom, type PhantomProvider } from './phantom'

export type OwnerMode = 'demo' | 'wallet'

type OwnerContextValue = {
  mode: OwnerMode
  owner: PublicKey
  phantom: PhantomProvider | null
  connecting: boolean
  error: string | null
  connect: () => Promise<void>
  backToDemo: () => Promise<void>
}

const OwnerContext = createContext<OwnerContextValue | null>(null)

export function OwnerProvider({ children }: { children: ReactNode }) {
  const [walletKey, setWalletKey] = useState<PublicKey | null>(null)
  const [connecting, setConnecting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const phantom = getPhantom()

  const connect = useCallback(async () => {
    setError(null)
    const provider = getPhantom()
    if (!provider) {
      setError('Phantom was not found in this browser.')
      return
    }
    setConnecting(true)
    try {
      const { publicKey } = await provider.connect()
      setWalletKey(new PublicKey(publicKey.toBase58()))
    } catch {
      setError('Connection was cancelled in Phantom.')
    } finally {
      setConnecting(false)
    }
  }, [])

  const backToDemo = useCallback(async () => {
    setWalletKey(null)
    setError(null)
    try {
      await getPhantom()?.disconnect()
    } catch {
      // Already disconnected: nothing to do.
    }
  }, [])

  // Follow account switches inside Phantom; drop back to the demo if the wallet disconnects.
  useEffect(() => {
    if (!phantom || !walletKey) return
    const onChange = (next?: PublicKey | null) => setWalletKey(next ? new PublicKey(next.toBase58()) : null)
    phantom.on('accountChanged', onChange)
    phantom.on('disconnect', () => setWalletKey(null))
    return () => {
      phantom.removeListener?.('accountChanged', onChange as (...args: unknown[]) => void)
    }
  }, [phantom, walletKey])

  const value: OwnerContextValue = {
    mode: walletKey ? 'wallet' : 'demo',
    owner: walletKey ?? DEMO_OWNER,
    phantom,
    connecting,
    error,
    connect,
    backToDemo,
  }
  return <OwnerContext.Provider value={value}>{children}</OwnerContext.Provider>
}

export function useOwner(): OwnerContextValue {
  const ctx = useContext(OwnerContext)
  if (!ctx) throw new Error('useOwner must be used inside OwnerProvider')
  return ctx
}
