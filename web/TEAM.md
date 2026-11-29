# IntentLock: Project Status & Team Integration Summary

All modules (`programs/intentlock`, `relayer/`, `agent/`, and `web/`) are merged on `main` and deployed live on **Solana Devnet**, **Render**, and **Vercel**.

Team: **Pascal** (`relayer/` + Anchor program), **Nikolas** (`agent/`), and **Giovanni** (`web/`).

## 1. Key Product & Architecture Decisions

| Topic | Design on `main` |
| --- | --- |
| **Default Judge Experience** | **Zero-login Demo Vault** (`DDrSFoovovsQJsiCdD2omnVNPtFToqSpp3H276jTuxZA`) pre-funded on Devnet (`0.05 SOL/tx`, `5.00 SOL/day`, `3.00 SOL` vault) for 1-click evaluation |
| **Optional Self-Custody Mode** | **"Use your own wallet"** connects Phantom (Devnet), creates a personal `VaultPolicy` + `vault`, signs Approve/Reject directly in Phantom, and supports 1-click SOL withdrawal |
| **Test Scenarios** | **3 runnable Case Cards** (`normal`, `over_limit`, `prompt_injection`) calling `POST /chat` on `agent/` |
| **Escrow Resolution (Case 3)** | `POST /approve` & `POST /reject` on `relayer/` in Demo Mode; direct Phantom `approve_pending` / `reject_pending` signing in Own-Wallet Mode |
| **Readable Contract Bytecode** | Anchor IDL published on-chain at `HDBywTrkQwCDkkNBfKXBzf75Xdx8XZFEceQCoRSScHSs` so Solana Explorer decodes all instructions |

> The Demo Owner keypair lives on the Relayer server **strictly for the zero-login Devnet demo**. In Own-Wallet mode and real deployments, only the user's wallet signs owner instructions.

## 2. Live Production Coordinates

| Role / Service | Public URL or Address |
| --- | --- |
| **Web Console (Vercel)** | `https://intentlock-demo.vercel.app` |
| **AI Agent & x402 Merchant (Render)** | `https://intentlock-agent-main.onrender.com` |
| **Relayer Guardian (Render)** | `https://intentlock-relayer.onrender.com` |
| **Program ID (Devnet)** | [`AJcZS9TmDeXubyuy9o2dKU5kmXNWtXKWyaDKeJmDVAwT`](https://explorer.solana.com/address/AJcZS9TmDeXubyuy9o2dKU5kmXNWtXKWyaDKeJmDVAwT?cluster=devnet) |
| **Demo Owner (`v3`)** | `DDrSFoovovsQJsiCdD2omnVNPtFToqSpp3H276jTuxZA` |
| **Guardian (Relayer)** | `ATWNjjcLk1LrT15dgs39XLDXd4ywnpHK8H6NkhRz6SEc` |
| **Demo Policy PDA (`v3`)** | [`BtVjtNZ17MTtHmoDoFaijgSQTgV6HPvwJvygd2w8uz6z`](https://explorer.solana.com/address/BtVjtNZ17MTtHmoDoFaijgSQTgV6HPvwJvygd2w8uz6z?cluster=devnet) |
| **Demo Vault PDA (`v3`, `3.00 SOL`)** | [`AgipP73QtQMdcfyiQUxXqxWUyyzrHoWfCUC6zcUQp7wh`](https://explorer.solana.com/address/AgipP73QtQMdcfyiQUxXqxWUyyzrHoWfCUC6zcUQp7wh?cluster=devnet) |
| **Merchant (Cases 1 & 2)** | `DeXTwFg7uWay5eZCqU4sGbihiP3QFdbvuxYuQnwQ4nmt` |
| **Attacker (Case 3)** | `Hfu2NAB4s5pZDBSrmF27d8UvVwZUNa2XKGCBVnPWjrCa` |

## 3. Completed Milestones
- [x] Anchor program deployed on Solana Devnet + Anchor IDL published on-chain (`HDBywTrkQwCDkkNBfKXBzf75Xdx8XZFEceQCoRSScHSs`).
- [x] Rust Relayer (`relayer/`) deployed on Render + Helius Devnet RPC (`34/34` tests, `POST /pay`, `POST /approve`, `POST /reject`, Bison-1 Decisions API).
- [x] TypeScript Agent & x402 v2 Merchant (`agent/`) deployed on Render (`55+` tests, `/ready` probe, strict Devnet tx delta & replay check).
- [x] React 19 Web Console (`web/`) deployed on Vercel with live Devnet telemetry, 3 Case Cards, Escrow Queue, and optional Phantom Own-Wallet mode.
- [x] High-capacity `v3` Demo Vault initialized (`5.00 SOL/day`, `3.00 SOL` balance) and all feature branches merged cleanly into `main`.
