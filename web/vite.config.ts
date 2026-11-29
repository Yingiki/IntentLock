import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // web3.js and Anchor expect Node's `global` in the browser.
  define: { global: 'globalThis' },
})
