// Base técnica sin diseño: comprueba que el programa responde en devnet.
// La interfaz (paneles, estilo, flujo de demo) se define con el equipo.
import { useEffect, useState } from 'react'
import { PROGRAM_ID, explorerAddress } from './config'
import { connection } from './solana'

export default function App() {
  const [status, setStatus] = useState('Consultando devnet…')

  useEffect(() => {
    connection
      .getAccountInfo(PROGRAM_ID)
      .then((acc) =>
        setStatus(acc?.executable ? 'Programa encontrado en devnet (executable)' : 'Programa no encontrado'),
      )
      .catch((e: unknown) => setStatus(`Error RPC: ${String(e)}`))
  }, [])

  return (
    <main>
      <h1>IntentLock</h1>
      <p>
        Program ID:{' '}
        <a href={explorerAddress(PROGRAM_ID.toBase58())} target="_blank" rel="noreferrer">
          {PROGRAM_ID.toBase58()}
        </a>
      </p>
      <p>{status}</p>
    </main>
  )
}
