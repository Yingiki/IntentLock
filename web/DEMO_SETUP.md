# Demo account and web decisions

This document summarizes what was decided and set up for the IntentLock demo on `feat/web`, and what is still pending.

## Decisions

They follow the organizers' request: **no logins in the demo, just show the test cases**.

| Topic | Decision |
| --- | --- |
| Login | Judges **do not connect Phantom**. The web reads a fixed demo account on devnet. |
| Test cases | The 3 cases (legit payment, hard-cap block, prompt injection) each run with **one button** that calls the agent (`POST /chat`). |
| Held payment (case 3) | Approve and Reject are buttons that call the **relayer**, which signs with the demo owner's key. |
| Style | Solana look: dark background with a purple-to-cyan gradient. |
| Readable contract | The devnet program is bytecode. So judges can read it, the IDL is uploaded on-chain (Playground → IDL → Upload, or `anchor idl init`), and Solana Explorer decodes every instruction. |

The owner key lives on the server **only because this is a devnet demo**. In a real product, the owner signs with their own wallet.

## Wallets

| Role | Public address | Where the private key lives |
| --- | --- | --- |
| Demo owner | `AysmWTCfbJ8zrYFQPvWpx58z7Ga7fnKurJNZcRzdGNSv` | `~/intentlock-demo-owner-v2.json` (Giovanni); a copy in the relayer's `.env` to approve and reject. Never in the repo |
| Guardian (relayer) | `ATWNjjcLk1LrT15dgs39XLDXd4ywnpHK8H6NkhRz6SEc` | `~/intentlock-guardian.json` (Giovanni); a copy in the relayer's `.env`. Never in the repo |
| Merchant (case 1) | `DeXTwFg7uWay5eZCqU4sGbihiP3QFdbvuxYuQnwQ4nmt` | Not needed |
| Attacker (case 3) | `Hfu2NAB4s5pZDBSrmF27d8UvVwZUNa2XKGCBVnPWjrCa` | Not needed |

## Demo on-chain accounts (devnet)

| Account | Address |
| --- | --- |
| Policy PDA | [`Fj5ugK8m8B25oq4L4Vt49uE5XywoaVQxDSsMGhpaabtB`](https://explorer.solana.com/address/Fj5ugK8m8B25oq4L4Vt49uE5XywoaVQxDSsMGhpaabtB?cluster=devnet) |
| Vault PDA | [`As26p5iXQ85JcbbWS8W7vFFtfiK4fACFezbsndHTKMAf`](https://explorer.solana.com/address/As26p5iXQ85JcbbWS8W7vFFtfiK4fACFezbsndHTKMAf?cluster=devnet) |

Policy: 0.05 SOL per payment, 0.15 SOL per day, 0.3 SOL deposited.

- `initializePolicy`: [tx](https://explorer.solana.com/tx/4A6FQZFtYT8AtQ3ttngdAM2PovEPkFTYaxKg7d1MMPpHD1oo8U9EUw2z6XA3bXwEbBCC4Msp2SdkgwwzwbcxxwEF?cluster=devnet)
- `deposit`: [tx](https://explorer.solana.com/tx/5exGGRL1gAyXUNBK1UgCzHNMYtqLWw8Mx7aQ38RjWKz8AAkVj3rHwhgjzFXnV4RfdrLZF8UQLYq7sVP6EcJ8HcFg?cluster=devnet)

### First attempt (discarded)

The first policy was created by mistake with the same owner and guardian (`37WMv2Lk4nRio8r7Zp1iqXUf6cDiwfoVtkEpqvjWP1nk`). Since the program does not allow changing the guardian, its 0.3 SOL was withdrawn with `npm run withdraw-demo` and a new policy was created with a separate guardian. That old policy stays on devnet with no funds and is not used.

## Done

1. **`web/` base** (Vite + React + TypeScript): devnet connection, IDL, read-only Anchor 0.29 client, PDAs and `reason_code` copy. `npm run build` passes and the web finds the program on devnet.
2. **Demo wallets** (owner and guardian) created with `solana-keygen` and funded from Phantom.
3. **Scripts** `scripts/init-demo.mjs` (create the policy and deposit) and `scripts/withdraw-demo.mjs` (withdraw from the vault).
4. **Demo policy created on devnet** with 0.3 SOL in the vault (see the tables above).
5. **Keys shared privately with the relayer**, which now exposes `POST /approve` and `POST /reject`.
6. **IDL uploaded on-chain**, so Solana Explorer decodes the instructions.
7. **Web UI**: live vault status, the 3 case cards, and the escrow queue with Approve / Reject.

## Pending

- [ ] Deploy `web/` to Vercel with the relayer and agent HTTPS URLs.

## Creating the demo policy

The guardian **cannot be changed** after the policy is created. Double-check its address before running this.

```bash
cd web
# 1. Dry run, sends nothing
npm run init-demo -- --owner ~/intentlock-demo-owner.json --guardian <GUARDIAN_PUBKEY> --dry-run
# 2. Send the transactions
npm run init-demo -- --owner ~/intentlock-demo-owner.json --guardian <GUARDIAN_PUBKEY>
```

Defaults: **0.05 SOL** per payment, **0.15 SOL** per day and a **0.3 SOL** deposit. Change them with `--max`, `--daily` and `--deposit`. If the policy already exists, the script does not recreate it: it only checks that the guardian matches and deposits.

The script prints the Solana Explorer links and the `VITE_DEMO_OWNER=...` line for the web and the agent.

## Web environment variables

See `.env.example`. The new one is:

```env
VITE_DEMO_OWNER=AysmWTCfbJ8zrYFQPvWpx58z7Ga7fnKurJNZcRzdGNSv
```
