import { Header } from './components/Header'
import { VaultStatus } from './components/VaultStatus'
import { useVault } from './useVault'

export default function App() {
  const vault = useVault()

  return (
    <div className="page">
      <Header />
      <VaultStatus vault={vault} />
      {/* Siguiente: las 3 tarjetas de casos y la cola de pagos retenidos. */}
    </div>
  )
}
