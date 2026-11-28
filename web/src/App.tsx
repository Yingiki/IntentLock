import { Cases } from './components/Cases'
import { Header } from './components/Header'
import { VaultStatus } from './components/VaultStatus'
import { useVault } from './useVault'

export default function App() {
  const vault = useVault()

  return (
    <div className="page">
      <Header />
      <VaultStatus vault={vault} />
      <Cases onFinished={vault.refresh} />
      {/* Siguiente: la cola de pagos retenidos (escrow). */}
    </div>
  )
}
