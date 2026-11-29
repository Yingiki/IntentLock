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
