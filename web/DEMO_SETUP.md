# Demo Vault Setup & Management

This document records the active Solana Devnet Demo Vault configuration used by `web/` and `relayer/`, along with the CLI scripts to initialize or withdraw demo vaults.

## Active Demo Vault (`v3` — High Judge Capacity)

| Role / Account | Address | Notes |
| --- | --- | --- |
| **Demo Owner (`VITE_DEMO_OWNER`)** | `DDrSFoovovsQJsiCdD2omnVNPtFToqSpp3H276jTuxZA` | Private key stored outside git (`intentlock-demo-owner-v3.json` / Render `DEMO_OWNER_SECRET_KEY_BASE58`) |
| **Guardian (`relayer`)** | `ATWNjjcLk1LrT15dgs39XLDXd4ywnpHK8H6NkhRz6SEc` | Private key stored outside git (`intentlock-guardian.json` / Render `GUARDIAN_SECRET_KEY_BASE58`) |
| **`VaultPolicy` PDA** | [`BtVjtNZ17MTtHmoDoFaijgSQTgV6HPvwJvygd2w8uz6z`](https://explorer.solana.com/address/BtVjtNZ17MTtHmoDoFaijgSQTgV6HPvwJvygd2w8uz6z?cluster=devnet) | `0.05 SOL` max/payment · `5.00 SOL` daily limit (supports up to 500 Case 1 runs/day) |
| **`vault` PDA** | [`AgipP73QtQMdcfyiQUxXqxWUyyzrHoWfCUC6zcUQp7wh`](https://explorer.solana.com/address/AgipP73QtQMdcfyiQUxXqxWUyyzrHoWfCUC6zcUQp7wh?cluster=devnet) | Funded with `3.00 SOL` on Devnet |
| **Merchant (Cases 1 & 2)** | `DeXTwFg7uWay5eZCqU4sGbihiP3QFdbvuxYuQnwQ4nmt` | Demo x402 merchant |
| **Attacker (Case 3)** | `Hfu2NAB4s5pZDBSrmF27d8UvVwZUNa2XKGCBVnPWjrCa` | Demo prompt-injection destination |

Confirmed setup transactions on Solana Devnet:
- `initializePolicy`: [View tx `3fSp5k74...`](https://explorer.solana.com/tx/3fSp5k74KSA1RZsA7uzjZCME8tysSfvnT3H43dPkt4cGgyUMSSEdUz7RfA8Z6VYGEhU4qVKkPT7evjw2cFy6v3Pr?cluster=devnet)
- `deposit` (`3.00 SOL`): [View tx `3p3LoD8D...`](https://explorer.solana.com/tx/3p3LoD8DM8XWzWAbLieR4iHUryzt1CWdwL31dFdoFobVfwxZoFcYNFEV9Lo11ejtCDtvzNQ8s1eJWUwysuMaB9Wr?cluster=devnet)

*(Previous lower-limit `v2` demo vault `AysmWTCfbJ8zrYFQPvWpx58z7Ga7fnKurJNZcRzdGNSv` with `0.15 SOL/day` was superseded by `v3` so hackathon judges never hit `ExceedsDailyLimit` during concurrent evaluation.)*

## Creating or Topping Up a Demo Policy

The `guardian` **cannot be changed** once `VaultPolicy` is initialized for a given owner keypair — verify the Guardian pubkey before running:

```bash
cd web
# 1. Dry run (builds and prints instructions without sending)
npm run init-demo -- --owner ~/intentlock-demo-owner-v3.json --guardian ATWNjjcLk1LrT15dgs39XLDXd4ywnpHK8H6NkhRz6SEc --max 0.05 --daily 5.0 --deposit 3.0 --dry-run

# 2. Execute on Solana Devnet
npm run init-demo -- --owner ~/intentlock-demo-owner-v3.json --guardian ATWNjjcLk1LrT15dgs39XLDXd4ywnpHK8H6NkhRz6SEc --max 0.05 --daily 5.0 --deposit 3.0
```

To withdraw remaining SOL from a demo vault back to its owner wallet:
```bash
npm run withdraw-demo -- --owner ~/intentlock-demo-owner-v3.json
```

## Vercel Environment Variables (`web/`)

```env
VITE_PROGRAM_ID=AJcZS9TmDeXubyuy9o2dKU5kmXNWtXKWyaDKeJmDVAwT
VITE_SOLANA_RPC_URL=https://api.devnet.solana.com
VITE_RELAYER_URL=https://intentlock-relayer.onrender.com
VITE_AGENT_URL=https://intentlock-agent-main.onrender.com
VITE_DEMO_OWNER=DDrSFoovovsQJsiCdD2omnVNPtFToqSpp3H276jTuxZA
```
