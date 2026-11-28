// The Buffer polyfill must load before any Solana or Anchor import (web/AGENTS.md, rule 4).
import { Buffer } from 'buffer'
;(window as unknown as { Buffer: typeof Buffer }).Buffer = Buffer

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
