# IntentLock `web/` — Security Console

Vite + React 19 + TypeScript + `@coral-xyz/anchor` (`0.29.0`) single-page console for IntentLock on **Solana Devnet**.

- **Live Deployment (Vercel):** https://intentlock-demo.vercel.app

## Features
1. **Live Vault Telemetry (`VaultStatus`):** Polls `VaultPolicy` and native `vault` SOL balance directly from Solana Devnet every 10s (and immediately after every action).
2. **Zero-Login Demo Mode + Optional Phantom Self-Custody (`WalletBar`, `SetupVault`):**
   - Opens immediately on the pre-funded Devnet Demo Vault (`DDrSFoovovsQJsiCdD2omnVNPtFToqSpp3H276jTuxZA`: `0.05 SOL/tx`, `5.00 SOL/day`, `3.00 SOL` balance) so judges can test all 3 cases with zero wallet setup.
   - Visitors can click **Use your own wallet** to connect Phantom (Devnet), create & fund their own vault (`0.10 SOL`), run all 3 scenarios against their own policy, sign **Approve / Reject** directly in Phantom, and withdraw their SOL back.
3. **3 Runnable x402 Scenarios (`Cases` / `CaseCard`):** Calls `POST ${VITE_AGENT_URL}/chat` for Case 1 (`normal` -> `executed`), Case 2 (`over_limit` -> `blocked_onchain`), and Case 3 (`prompt_injection` -> `escrowed`), displaying the step-by-step x402 trace, Bison-1 verdict, calibrated confidence %, latency, and Solana Explorer transaction link.
4. **Live `PendingPayment` Escrow Queue (`EscrowQueue`):** Queries held `PendingPayment` PDAs directly on Devnet (`memcmp` on `policy` at offset `8`) and resolves them via **Approve** / **Reject** (through Relayer in Demo Mode, or signed directly by Phantom in Own-Wallet Mode).

## Local Development

```bash
cd web
cp .env.example .env
npm install
npm run dev
```

Production build check:
```bash
npm run build
```

## Admin Scripts (Demo Vault Setup & Withdrawal)
- Initialize or top up a Demo Vault on Devnet:
  ```bash
  npm run init-demo -- --owner ../relayer/intentlock-demo-owner-v3.json --guardian ATWNjjcLk1LrT15dgs39XLDXd4ywnpHK8H6NkhRz6SEc --max 0.05 --daily 5.0 --deposit 3.0
  ```
- Withdraw SOL from a Demo Vault back to its owner keypair:
  ```bash
  npm run withdraw-demo -- --owner ../relayer/intentlock-demo-owner-v3.json
  ```

## Deploying to Vercel

The Vercel project is not connected to this GitHub repository, so merges to `main` are **not** deployed automatically. Deploy from a local checkout with the Vercel CLI:

```bash
git checkout main
git pull origin main
cd web
npm install
npx vercel link     # first time only: pick the existing project, never "Create a new project"
npx vercel --prod   # builds on Vercel and aliases https://intentlock-demo.vercel.app
```

- Run the CLI from `web/`: the project builds from that folder (running it from the repo root fails with `vite build` exit code 127).
- Production values live in **Vercel → Settings → Environment Variables**: `VITE_PROGRAM_ID`, `VITE_SOLANA_RPC_URL`, `VITE_DEMO_OWNER`, `VITE_RELAYER_URL`, `VITE_AGENT_URL`. `VITE_*` values are baked in at build time, so redeploy after changing them.
- `VITE_DEMO_OWNER` must match the relayer's `demo_owner_pubkey` (`GET /health`); otherwise Approve / Reject in demo mode fail.
- Never commit the local `.vercel/` folder: it only links your machine to the Vercel project.
- After deploying, check the site in a private window.
