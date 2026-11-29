import { AgentPaymentBox } from './components/AgentPaymentBox'
import { Cases } from './components/Cases'
import { EscrowQueue } from './components/EscrowQueue'
import { Header } from './components/Header'
import { SetupVault } from './components/SetupVault'
import { VaultStatus } from './components/VaultStatus'
import { WalletBar } from './components/WalletBar'
import { OwnerProvider, useOwner } from './owner'
import { usePending } from './usePending'
import { useVault } from './useVault'

function Console() {
  const { mode, owner } = useOwner()
  const vault = useVault(owner)
  const pending = usePending(owner)

  // After running a case or resolving an escrow, refresh both the vault and the queue.
  const refreshAll = () => {
    vault.refresh()
    pending.refresh()
  }

  // A connected wallet without a policy first creates its own guarded vault.
  const needsSetup = mode === 'wallet' && !vault.loading && !vault.error && !vault.policy

  return (
    <div className="page">
      <Header />
      <WalletBar vault={vault} />
      {needsSetup ? (
        <SetupVault onCreated={refreshAll} />
      ) : (
        <>
          <VaultStatus vault={vault} />
          <Cases onFinished={refreshAll} />
          <AgentPaymentBox key={owner.toBase58()} onFinished={refreshAll} />
          <EscrowQueue pending={pending} policy={vault.policy} onResolved={vault.refresh} />
        </>
      )}
    </div>
  )
}

export default function App() {
  return (
    <OwnerProvider>
      <Console />
    </OwnerProvider>
  )
}
