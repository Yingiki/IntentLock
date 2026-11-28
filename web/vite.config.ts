import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // web3.js y Anchor esperan `global` de Node en el navegador.
  define: { global: 'globalThis' },
})
