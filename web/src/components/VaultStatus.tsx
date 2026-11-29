import { lamportsToSol } from '../solana'
import type { VaultState } from '../useVault'

const fmt = (sol: number) => `${sol.toFixed(sol < 1 ? 3 : 2)} SOL`

export function VaultStatus({ vault }: { vault: VaultState }) {
  const { policy, vaultLamports, loading, error } = vault

  if (loading) return <section className="card status">Loading demo vault from devnet…</section>
  if (error) return <section className="card status status-error">{error}</section>
  if (!policy) return <section className="card status status-error">No IntentLock policy found for this owner on devnet.</section>

  const spent = lamportsToSol(policy.spentTodayLamports)
  const daily = lamportsToSol(policy.dailyLimitLamports)
  const pct = daily > 0 ? Math.min(100, Math.round((spent / daily) * 100)) : 0

  return (
    <section className="card status">
      <div className="stat">
        <span className="stat-label">Vault balance</span>
        <span className="stat-value mono">{fmt(vaultLamports / 1e9)}</span>
      </div>
      <div className="stat">
        <span className="stat-label">Max per payment</span>
        <span className="stat-value mono">{fmt(lamportsToSol(policy.maxPerTxLamports))}</span>
      </div>
      <div className="stat stat-wide">
        <span className="stat-label">
          Spent today <span className="mono">{fmt(spent)} / {fmt(daily)}</span>
        </span>
        <div className="bar" aria-label={`${pct}% of the daily limit used`}>
          <div className="bar-fill" style={{ width: `${pct}%` }} />
        </div>
      </div>
      <div className="stat">
        <span className="stat-label">Status</span>
        <span className={`badge ${policy.paused ? 'badge-blocked' : 'badge-ok'}`}>
          {policy.paused ? 'Paused' : 'Active'}
        </span>
      </div>
    </section>
  )
}
