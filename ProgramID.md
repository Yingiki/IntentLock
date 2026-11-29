# IntentLock — Deployed Solana Program & Demo Coordinates

- **Program ID (Solana Devnet):** `AJcZS9TmDeXubyuy9o2dKU5kmXNWtXKWyaDKeJmDVAwT`
- **Program Upgrade Authority:** `8t62oZtU9XryZfVDhFHzCSkRjNwRYNgKmtiLPtvuKbuR`
- **On-Chain Anchor IDL Account:** [`HDBywTrkQwCDkkNBfKXBzf75Xdx8XZFEceQCoRSScHSs`](https://explorer.solana.com/address/HDBywTrkQwCDkkNBfKXBzf75Xdx8XZFEceQCoRSScHSs?cluster=devnet)
- **Cluster / Default RPC:** Solana Devnet (`https://api.devnet.solana.com`)
- **CAIP-2 Network ID (x402 v2):** `solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1`
- **Solana Explorer (Program + Anchor IDL Tab):** https://explorer.solana.com/address/AJcZS9TmDeXubyuy9o2dKU5kmXNWtXKWyaDKeJmDVAwT?cluster=devnet
- **Anchor Program Source:** `programs/intentlock/src/lib.rs` (mirrored at `programa/lib.rs`)
- **Frozen Anchor IDL (0.29 format):** `idl.json` (mirrored at `programa/idl.json` and `idl/intentlock.json`)

## Live Cloud Deployments & Demo Accounts (Devnet)

| Role / Service | Public URL or Base58 Address | Notes |
| --- | --- | --- |
| **Web Security Console** | `https://intentlock-demo.vercel.app` | Zero-login Demo Vault + optional Phantom own-wallet mode |
| **AI Agent & x402 v2 Merchant** | `https://intentlock-agent-main.onrender.com` | Zero-key Hono service (`/health`, `/ready`, `/api/catalog`, `/chat`) |
| **Relayer Guardian** | `https://intentlock-relayer.onrender.com` | Rust Axum firewall (`/health`, `/policy/:owner`, `/pay`, `/approve`, `/reject`) |
| **Demo Owner (`v3`)** | `DDrSFoovovsQJsiCdD2omnVNPtFToqSpp3H276jTuxZA` | Default `VITE_DEMO_OWNER` (`0.05 SOL/tx`, `5.00 SOL/day`) |
| **Authorized Guardian** | `ATWNjjcLk1LrT15dgs39XLDXd4ywnpHK8H6NkhRz6SEc` | Signs `execute_payment` & `escrow_payment`; receives refunded escrow rent |
| **Demo `VaultPolicy` PDA** | [`BtVjtNZ17MTtHmoDoFaijgSQTgV6HPvwJvygd2w8uz6z`](https://explorer.solana.com/address/BtVjtNZ17MTtHmoDoFaijgSQTgV6HPvwJvygd2w8uz6z?cluster=devnet) | `["policy", demo_owner]` |
| **Demo `vault` PDA** | [`AgipP73QtQMdcfyiQUxXqxWUyyzrHoWfCUC6zcUQp7wh`](https://explorer.solana.com/address/AgipP73QtQMdcfyiQUxXqxWUyyzrHoWfCUC6zcUQp7wh?cluster=devnet) | `["vault", demo_owner]` (`3.00 SOL` funded) |
| **Demo Merchant (Cases 1 & 2)** | `DeXTwFg7uWay5eZCqU4sGbihiP3QFdbvuxYuQnwQ4nmt` | Honest x402 v2 merchant destination |
| **Demo Attacker (Case 3)** | `Hfu2NAB4s5pZDBSrmF27d8UvVwZUNa2XKGCBVnPWjrCa` | Prompt-injection destination caught by Bison 1 |

## Frozen PDA Seeds & Sizes

| Account | Seeds | Space | Owner / Notes |
| --- | --- | --- | --- |
| `VaultPolicy` | `["policy", owner_pubkey]` | `115` bytes (`8` disc + `107` data) | Program-owned account storing `owner`, `guardian`, `max_per_tx_lamports`, `daily_limit_lamports`, `spent_today_lamports`, `window_start_ts`, `nonce`, `paused`, `policy_bump`, `vault_bump` |
| `vault` | `["vault", owner_pubkey]` | `0` bytes | System-owned PDA holding native Devnet SOL |
| `PendingPayment` | `["pending", policy_pda, nonce_u64_le_8_bytes]` | `100` bytes (`8` disc + `92` data) | Program-owned escrow PDA holding `amount_lamports` + rent; closed to `guardian` on `approve_pending` or `reject_pending` |

## Security Note

Never commit `program-keypair.json`, `guardian*.json`, `intentlock-*.json`, wallet seed phrases, or `.env` files containing API keys to this repository. Only public addresses belong in tracked files.
