import { Cases } from './components/Cases'
import { EscrowQueue } from './components/EscrowQueue'
import { Header } from './components/Header'
import { VaultStatus } from './components/VaultStatus'
import { usePending } from './usePending'
import { useVault } from './useVault'

export default function App() {
  const vault = useVault()
  const pending = usePending()

  // After running a case or resolving an escrow, refresh both the vault and the queue.
  const refreshAll = () => {
    vault.refresh()
    pending.refresh()
  }

  return (
    <div className="page">
      <Header />
      <VaultStatus vault={vault} />
      <Cases onFinished={refreshAll} />
      <EscrowQueue pending={pending} onResolved={vault.refresh} />
    </div>
  )
}
