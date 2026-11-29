# AGENTS.md — `web/` Module Rules

## 1. Scope & Shared Context
- When working on `feat/web`, only modify files inside `web/`.
- `web/src/idl.json` is the bundled copy of `../idl.json` required when deploying to Vercel with Root Directory = `web`.

## 2. Critical Technical Rules (Vite + React 19 + Anchor `0.29.0`)
1. **Exact Anchor version:** Keep `"@coral-xyz/anchor": "0.29.0"` pinned **exact, without `^`**, because `src/idl.json` uses the Anchor 0.29 IDL format (`"version": "0.1.0"`, `"publicKey"`). Anchor `0.30+` breaks on this schema.
2. **`u64` arguments as `BN`:** Always wrap `u64` instruction arguments (`maxPerTxLamports`, `dailyLimitLamports`, `amountLamports`) with `new BN(...)`.
3. **Dual Owner Modes (`src/owner.tsx`):**
   - **Demo Vault Mode (default, zero login):** Reads `VITE_DEMO_OWNER` (`DDrSFoovovsQJsiCdD2omnVNPtFToqSpp3H276jTuxZA`) and resolves held escrows via `POST ${VITE_RELAYER_URL}/approve` and `POST ${VITE_RELAYER_URL}/reject`.
   - **Own-Wallet Mode (Phantom Devnet):** Connects `window.solana`, initializes/deposits/withdraws and signs `approve_pending` / `reject_pending` directly in the user's Phantom wallet (`src/ownerActions.ts`).

## 3. Verification
- Run `npm run build` inside `web/` and verify zero TypeScript / Vite build errors before pushing.
