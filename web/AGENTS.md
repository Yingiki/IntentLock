# AGENTS.md — `web/` Workspace Rules (Branch: `feat/web`)

## 1. Strict Folder Isolation (Zero Merge Conflicts)
- **ONLY create, edit, or delete files inside `web/`.**
- **DO NOT** modify root files (`README.md`, `idl.json`, `ProgramID.md`, `programs/`, `programa/`) or sibling workspaces (`relayer/`, `agent/`).
- Copy `../idl.json` into `web/src/idl.json` so Vite bundles it cleanly inside `web/` (essential when Vercel deploys with Root Directory = `web`).

## 2. Mandatory ChileDAO Step 5 Rules (Vite + Anchor 0.29.0)
Follow **"Después: la interfaz y la demo en vivo"** in `../docs/05-construir-y-entregar.md` strictly:
1. **Framework:** **Vite + React + TypeScript** (`npm create vite@latest . -- --template react-ts` inside `web/`).
2. **Exact Anchor version:** In `web/package.json`, pin `"@coral-xyz/anchor": "0.29.0"` **exact, WITHOUT `^`**, because `idl.json` uses the legacy Anchor 0.29 schema (`"version": "0.1.0"`, `"publicKey"`). Anchor `0.30+` will crash reading this IDL!
3. **`u64` numbers as `BN`:** Always wrap `u64` instruction arguments (`maxPerTxLamports`, `dailyLimitLamports`, `amountLamports`) with `new BN(...)` from `@coral-xyz/anchor`. Never pass raw JS numbers to Anchor `u64` args.
4. **Browser `Buffer` polyfill:** Install `buffer` (or `vite-plugin-node-polyfills`) and set `window.Buffer = Buffer` at the very top of `src/main.tsx` before importing `@solana/web3.js` or `@coral-xyz/anchor`.
5. **Wallet Adapter:** Connect Phantom on **Solana Devnet** (`https://api.devnet.solana.com`) via `@solana/wallet-adapter-react` and `@solana/wallet-adapter-react-ui`.

## 3. Seamless Integration + Standalone Fallback Mode
- Default env vars (`web/.env.example`):
  - `VITE_PROGRAM_ID=AJcZS9TmDeXubyuy9o2dKU5kmXNWtXKWyaDKeJmDVAwT`
  - `VITE_SOLANA_RPC_URL=https://api.devnet.solana.com`
  - `VITE_RELAYER_URL=http://localhost:8080`
  - `VITE_AGENT_URL=http://localhost:8081`
- **Guardian auto-discovery:** Fetch `GET ${VITE_RELAYER_URL}/health` on load to pre-fill `guardian` pubkey when initializing `VaultPolicy`. If `relayer/` is offline during standalone testing, fall back to the connected Phantom wallet pubkey as `guardian` (allowing Panel 2's 3 demo presets to also execute directly on Devnet via Phantom if the backend services aren't running yet!).

## 4. Required Verification Before Merging
1. `npm install && npm run build` inside `web/` succeeds with zero TypeScript/Vite errors (so Vercel deployment succeeds first try).
2. Connecting Phantom (Devnet) loads `VaultPolicy` & `vault` balance, runs all 3 demo presets, and signs `Approve` / `Reject` on `PendingPayment` PDAs.
