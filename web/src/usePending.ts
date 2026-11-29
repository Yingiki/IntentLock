// Reads the active owner's escrow queue (PendingPayment PDAs) and refreshes it every 10 s.
import { useCallback, useEffect, useState } from 'react'
import type { PublicKey } from '@solana/web3.js'
import { fetchPending, type PendingPayment } from './solana'

export type PendingItem = { address: string; data: PendingPayment }

export type PendingState = {
  items: PendingItem[]
  loading: boolean
  error: string | null
  refresh: () => void
}

const REFRESH_MS = 10_000

export function usePending(owner: PublicKey): PendingState {
  const [items, setItems] = useState<PendingItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const refresh = useCallback(() => {
    fetchPending(owner)
      .then((all) => {
        // Newest first.
        const sorted = all
          .map((p) => ({ address: p.address.toBase58(), data: p.data }))
          .sort((a, b) => Number(b.data.createdAt.toString()) - Number(a.data.createdAt.toString()))
        setItems(sorted)
        setError(null)
      })
      .catch((e: unknown) => setError(`Couldn't load the escrow queue: ${String(e)}`))
      .finally(() => setLoading(false))
  }, [owner])

  useEffect(() => {
    setLoading(true)
    setItems([])
    refresh()
    const id = setInterval(refresh, REFRESH_MS)
    return () => clearInterval(id)
  }, [refresh])

  return { items, loading, error, refresh }
}
