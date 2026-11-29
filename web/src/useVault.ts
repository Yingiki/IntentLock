// Reads the active owner's policy and vault balance, and refreshes them every 10 s.
import { useCallback, useEffect, useState } from 'react'
import type { PublicKey } from '@solana/web3.js'
import { fetchPolicy, fetchVaultLamports, type VaultPolicy } from './solana'

export type VaultState = {
  policy: VaultPolicy | null
  vaultLamports: number
  loading: boolean
  error: string | null
  refresh: () => void
}

const REFRESH_MS = 10_000

export function useVault(owner: PublicKey): VaultState {
  const [policy, setPolicy] = useState<VaultPolicy | null>(null)
  const [vaultLamports, setVaultLamports] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const refresh = useCallback(() => {
    Promise.all([fetchPolicy(owner), fetchVaultLamports(owner)])
      .then(([p, lamports]) => {
        setPolicy(p)
        setVaultLamports(lamports)
        setError(null)
      })
      .catch((e: unknown) => setError(`Couldn't reach devnet: ${String(e)}`))
      .finally(() => setLoading(false))
  }, [owner])

  useEffect(() => {
    setLoading(true)
    refresh()
    const id = setInterval(refresh, REFRESH_MS)
    return () => clearInterval(id)
  }, [refresh])

  return { policy, vaultLamports, loading, error, refresh }
}
