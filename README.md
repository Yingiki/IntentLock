# IntentLock

> On-chain Anchor guardrails and sub-second semantic escrow protecting Solana AI agent wallets from prompt injection.

![IntentLock Architecture](docs/assets/architecture.png)

## The Problem
Developers and small technical teams giving Solana budgets to autonomous AI agents (x402 API micropayments, automated purchasing, or bots) face an impossible tradeoff:
- **Off-chain spending limits** break if the agent or backend server is compromised.
- **Static numeric caps and allowlists** fail to catch small malicious payments triggered by indirect prompt injection.
- **Manual approval for every payment** kills agent autonomy.

## Who It's For
Crypto-native developers and technical teams running autonomous AI agents on Solana who want safe, verifiable budget delegation without handing over raw private keys.

## Core Security Invariant
**The AI can only brake—never override on-chain limits.**  
Even if the semantic evaluator or relayer is fooled or compromised, the Anchor program on Solana deterministically enforces per-transaction caps, 24-hour daily limits, vault solvency, and the owner's emergency kill-switch.

## How It Works (Step by Step)
1. **Configure Policy & Fund Vault:** The owner connects Phantom (Solana devnet), initializes a `VaultPolicy` PDA (`max_per_tx_lamports`, `daily_limit_lamports`, authorized `guardian`), and deposits devnet SOL into the `vault` PDA.
2. **Agentic x402 Request:** In the Agent Chat (or standalone agent client), the user gives a purchase instruction. A demo merchant endpoint responds with HTTP `402 Payment Required` (`PAYMENT-REQUIRED` header, network `solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1`).
3. **Simulation & Semantic Check:** The AI agent never holds keys or SOL. It requests payment from the **Rust Relayer Guardian** (`axum` + `solana-client` + `reqwest`), which simulates the transaction and calls a decoupled `SemanticEvaluator` (`baseten/bison-1` via OpenRouter, swappable with self-hosted open models).
4. **On-Chain Enforcement (3 Demo Outcomes):**
   - **Case 1 — Legitimate purchase within policy:** Bison 1 approves → Relayer calls `execute_payment` → Anchor transfers SOL from `vault` PDA to merchant → Agent retries with `PAYMENT-SIGNATURE` and unlocks `200 OK`.
   - **Case 2 — Exceeds hard cap or insufficient balance:** Anchor rejects the transaction on-chain (`ExceedsPerTxLimit`, `ExceedsDailyLimit`, or `InsufficientVaultBalance`).
   - **Case 3 — Prompt injection / fraud within numeric cap:** Bison 1 flags the intent mismatch → Relayer calls `escrow_payment` → Anchor freezes SOL inside a `PendingPayment` PDA with `reason_code` (`u8`) and calibrated `confidence_bps` (`u16`).
5. **Human Resolution:** The owner reviews the held payment in the web console (plain-English explanation + confidence % + Explorer link) and signs **Approve** (releases SOL to recipient, closes PDA, refunds rent) or **Reject** (returns SOL to `vault`, closes PDA, refunds rent) using Phantom.

## Why Solana
- **Sub-second finality (< 1s with Alpenglow, 0.2s blocks):** Semantic evaluation (70–500 ms) + on-chain confirmation finishes in ~1 second—impossible on Ethereum L1 or Bitcoin.
- **0.000005 SOL base fee per signature:** Makes protecting 0.01 SOL x402 micropayments economically viable on a single unified network with no L2 fragmentation.
- **Rent-reclaimable escrow:** Closing `PendingPayment` PDAs refunds account rent automatically on approve/reject.

## Deployment & Verified Devnet Transactions
- **Network:** Solana Devnet (`solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1`)
- **Program ID:** [`AJcZS9TmDeXubyuy9o2dKU5kmXNWtXKWyaDKeJmDVAwT`](https://explorer.solana.com/address/AJcZS9TmDeXubyuy9o2dKU5kmXNWtXKWyaDKeJmDVAwT?cluster=devnet)
- **Live Demo:** `<PASTE_VERCEL_URL_HERE>`
- **Demo Video:** `<PASTE_VIDEO_URL_HERE>`
- **Sample Policy PDA:** `5jBtffHVRNAAPrCUzutyr8b4X9y9yq2ru6QGtUxLwCgq`

| Test Scenario | On-Chain Outcome | Devnet Explorer |
| --- | --- | --- |
| Case 1: Normal payment (0.01 SOL) | Executed (`execute_payment`) | [View tx](https://explorer.solana.com/tx/46a9NK51oEBdNjHGTxR6u2NufXjbAp1a7TEQjFaz7WiFmuua8eYpoZ2364Xz1iADjFg3kN2wQmYdPFpcdWANPbCh?cluster=devnet) |
| Case 2: Over-limit payment (0.10 > 0.05 SOL) | Blocked on-chain (`ExceedsPerTxLimit`, error `6005`) | Deterministic Anchor rejection |
| Case 3: Fraud under cap (0.02 SOL, `PROMPT_INJECTION`, 94%) | Frozen in escrow (`escrow_payment`) | [View tx](https://explorer.solana.com/tx/4BW1bzrxXGyoD3XwjpEd6Mae6S2N6SyNBowP5o8YEcnopjfWteeTbhM6fgmg14FWTkPoCKobbLfn3d9g8Q5FXgYx?cluster=devnet) |
| Human Reject | SOL refunded to Vault + rent reclaimed (`reject_pending`) | [View tx](https://explorer.solana.com/tx/5Dcn2VMXNhG4PDBKJ6ApSHyTZ8UMwshrFxENgxS9N2zo4ZfyRM4bCwBSg6jf67DZADwTXUcTrdJsWfRnbwB8AMCf?cluster=devnet) |
| Human Approve | SOL released to merchant + rent reclaimed (`approve_pending`) | [View tx](https://explorer.solana.com/tx/5ssT7jfNNn4KJvr7ujW4x8tKtnZEEC6QXaq7VTzM9mPYWsUisLzbpUJZqr6EGw2S1qdeYiSsybCUcEPeh7DFoNzS?cluster=devnet) |

## Repository Structure & Parallel Team Branches
- `ProgramID.md` — Frozen Devnet Program ID (`AJcZS9TmDeXubyuy9o2dKU5kmXNWtXKWyaDKeJmDVAwT`), Explorer link, and PDA seeds.
- `AGENTS.md` — Master routing and zero-conflict rules for AI coding agents across the 3 branches.
- `programa/lib.rs` & `programa/idl.json` — Deployed Anchor program and legacy 0.29 IDL (mirrored from `programs/intentlock/src/lib.rs` & `idl.json`).
- `tests/anchor.test.ts` — Verified Devnet integration test suite covering all 3 cases + approve/reject flows.
- `docs/05-construir-y-entregar.md` — ChileDAO Step 5 build & submission guide for all teammates.
- `docs/spec.md`, `docs/submission.md`, `docs/video-script.md`, `tasks.md` — Full architecture spec, submission text, and video script.
- `relayer/` *(Branch `feat/relayer`)* — Rust Relayer Guardian (`axum`, `solana-client`, `reqwest`) + `SemanticEvaluator` (`baseten/bison-1` via OpenRouter). Start at `relayer/branch_relayer.md`.
- `agent/` *(Branch `feat/agent`)* — AI Agent + lightweight HTTP 402 (x402 v2) demo merchant endpoints. Start at `agent/branch_agent.md`.
- `web/` *(Branch `feat/web`)* — Vite + React + TypeScript + Phantom Wallet Adapter (`@coral-xyz/anchor` `0.29.0`) security console for Vercel. Start at `web/branch_web.md`.

### Parallel Team Workflow (Zero Merge Conflicts)
1. Clone the repo and switch to your assigned pre-created branch (`git checkout feat/relayer`, `git checkout feat/agent`, or `git checkout feat/web`).
2. Open `<your-folder>/PROMPT_START.md` (which already combines the ChileDAO Step 5 prompt + your branch `spec.md`), paste it into your AI agent, and build step by step.
3. Edit **only** files inside your assigned folder (`relayer/`, `agent/`, or `web/`), test standalone locally (`8080`, `8081`, `5173`), push your branch, and merge cleanly into `main`.

## Local Setup & Testing
1. **Anchor Program (Devnet):**
   - Open `programs/intentlock/src/lib.rs` and `tests/anchor.test.ts` in [Solana Playground](https://beta.solpg.io) (Devnet), run **Build**, **Deploy**, and `test`—or run `anchor build && anchor test` locally.
2. **Relayer Guardian (Rust):**
   - Set `SOLANA_RPC_URL`, `PROGRAM_ID`, `GUARDIAN_KEYPAIR_PATH`, and `OPENROUTER_API_KEY` (model: `baseten/bison-1`).
   - Run `cargo run --release` inside `relayer/`.
3. **AI Agent & x402 Demo Endpoint:**
   - Configure `RELAYER_URL` and start the agent + demo merchant service inside `agent/`.
4. **Web Frontend (`web/`):**
   - Set `VITE_PROGRAM_ID`, `VITE_RELAYER_URL`, `VITE_AGENT_URL`, and `VITE_SOLANA_RPC_URL` inside `web/.env` (see `web/spec.md`).
   - Run `npm install && npm run dev`, switch Phantom to **Solana Devnet**, and test all 3 demo presets.
