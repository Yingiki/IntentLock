// Lee la política y el saldo del vault de la cuenta de demo, y los refresca cada 10 s.
import { useCallback, useEffect, useState } from 'react'
import { DEMO_OWNER } from './config'
import { fetchPolicy, fetchVaultLamports, type VaultPolicy } from './solana'

export type VaultState = {
  policy: VaultPolicy | null
  vaultLamports: number
  loading: boolean
  error: string | null
  refresh: () => void
}

const REFRESH_MS = 10_000

export function useVault(): VaultState {
  const [policy, setPolicy] = useState<VaultPolicy | null>(null)
  const [vaultLamports, setVaultLamports] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const refresh = useCallback(() => {
    Promise.all([fetchPolicy(DEMO_OWNER), fetchVaultLamports(DEMO_OWNER)])
      .then(([p, lamports]) => {
        setPolicy(p)
        setVaultLamports(lamports)
        setError(p ? null : 'No demo policy found for this owner on devnet.')
      })
      .catch((e: unknown) => setError(`Couldn't reach devnet: ${String(e)}`))
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    refresh()
    const id = setInterval(refresh, REFRESH_MS)
    return () => clearInterval(id)
  }, [refresh])

  return { policy, vaultLamports, loading, error, refresh }
}
