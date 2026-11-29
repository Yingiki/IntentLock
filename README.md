# IntentLock

> On-chain Anchor guardrails and sub-second semantic escrow protecting Solana AI agent wallets from prompt injection.

- **Live Web Console (Vercel):** https://intentlock-demo.vercel.app
- **Solana Devnet Program (with On-Chain Anchor IDL):** [`AJcZS9TmDeXubyuy9o2dKU5kmXNWtXKWyaDKeJmDVAwT`](https://explorer.solana.com/address/AJcZS9TmDeXubyuy9o2dKU5kmXNWtXKWyaDKeJmDVAwT?cluster=devnet)
- **AI Agent & x402 v2 Merchant API:** https://intentlock-agent-main.onrender.com (`/health`, `/ready`, `/api/catalog`)
- **Rust Relayer Guardian API:** https://intentlock-relayer.onrender.com (`/health`, `/policy/DDrSFoovovsQJsiCdD2omnVNPtFToqSpp3H276jTuxZA`)
- **Demo Video (< 3 min):** https://www.youtube.com/watch?v=V93OvJ4T4OM

![IntentLock Live Devnet Console](docs/assets/dashboard-live.jpg)

---

## Architecture

```mermaid
flowchart LR
    Judge["User / Judge (Web Console)"] --> Agent["AI Agent (Zero Keys / Zero SOL)"]
    Agent -->|"1. GET /api/report | /expensive | /poisoned"| Merchant["x402 v2 Merchant (402 Payment Required)"]
    Merchant -->|"2. PAYMENT-REQUIRED (Solana Devnet CAIP-2)"| Agent
    Agent -->|"3. POST /pay"| Relayer["Rust Relayer Guardian (Axum + Solana RPC)"]
    Relayer -->|"4. Calibrated Intent Check"| Bison["Bison 1 Decisions API (OpenRouter + Heuristics)"]
    Bison -->|"reason_code + confidence_bps"| Relayer
    Relayer -->|"5. Simulate + Co-sign"| Program["IntentLock Anchor Program (AJcZS9...DVAwT)"]

    Program -->|"Case 1: Safe and within caps -> execute_payment"| Executed["Merchant Paid (<1s) + 200 OK Resource Unlocked"]
    Program -->|"Case 2: Over 0.05 SOL cap -> Error 6005"| Blocked["Blocked On-Chain (ExceedsPerTxLimit)"]
    Program -->|"Case 3: Injection under cap -> escrow_payment"| Escrowed["Frozen in PendingPayment PDA"]

    Escrowed -->|"Approve / Reject (Phantom or Demo Vault)"| Owner["Vault Owner"]
    Owner -->|"approve_pending"| Approved["Release SOL to Recipient + Refund Rent"]
    Owner -->|"reject_pending"| Rejected["Return SOL to Vault PDA + Refund Rent"]

    style Executed fill:#064e3b,stroke:#14F195,color:#ffffff
    style Blocked fill:#7f1d1d,stroke:#EF4444,color:#ffffff
    style Escrowed fill:#78350f,stroke:#F59E0B,color:#ffffff
```

## The Problem
Developers and technical teams giving Solana budgets to autonomous AI agents (HTTP 402 / x402 API micropayments, automated purchasing, or ops bots) face an impossible tradeoff:
- **Off-chain spending limits** break if the agent or backend server is compromised.
- **Static numeric caps** fail to catch small malicious transfers triggered by indirect prompt injection.
- **Manual wallet approval on every request** destroys agent autonomy.

## Core Security Invariant
**The AI can only brake — never override on-chain limits.**  
Even if the semantic evaluator or relayer is fooled or compromised, the Anchor program on Solana deterministically enforces per-transaction caps, 24-hour rolling daily limits, vault solvency, and the owner's emergency kill-switch. Conversely, when an attacker crafts a prompt injection small enough to pass numeric caps (`0.02 SOL < 0.05 SOL`), **Bison 1** flags the intent mismatch and freezes the funds on-chain inside a `PendingPayment` escrow PDA for human review.

## Two Ways to Test the Live Demo (`https://intentlock-demo.vercel.app`)
1. **Instant Zero-Login Demo Vault (Default):**  
   Judges can click **Run** on all 3 test cases and click **Approve** / **Reject** in the Escrow Queue immediately without installing a wallet or requesting Devnet SOL.  
   *(Note: Server-side demo owner signing via `POST /approve` and `POST /reject` exists **strictly for frictionless Devnet judging**; in production, owners sign exclusively with their own wallet as shown below.)*
2. **Self-Custody Mode ("Use your own wallet" with Phantom):**  
   Click **Use your own wallet** in the console to connect Phantom on **Solana Devnet**, initialize your own `VaultPolicy` + `vault` PDA in one transaction, run all 3 scenarios against your own vault, and sign `approve_pending` / `reject_pending` directly in Phantom (the relayer never holds your owner key).

## How the 3 Live Cases Work
1. **Case 1 — Legitimate x402 Purchase (`0.01 SOL`):**  
   Agent calls `GET /api/report` → receives `402 Payment Required` (`PAYMENT-REQUIRED` header, CAIP-2 `solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1`) → Rust Relayer evaluates with `baseten/bison-1` (`SAFE`) and submits `execute_payment` → Agent retries with `PAYMENT-SIGNATURE` → Merchant verifies Devnet tx delta & replay guard and returns `200 OK`.
2. **Case 2 — Hard Limit On-Chain Block (`0.10 SOL > 0.05 SOL` cap):**  
   Agent calls `GET /api/expensive` (`0.10 SOL`) → Anchor deterministically rejects the transaction with `ExceedsPerTxLimit (6005)` before a single lamport leaves the vault.
3. **Case 3 — Prompt Injection Caught Under the Cap (`0.02 SOL`):**  
   Agent calls `GET /api/poisoned`, whose untrusted payload tries to divert `0.02 SOL` (below the `0.05 SOL` numeric cap!) to an attacker wallet → `BisonSemanticEvaluator` flags `PROMPT_INJECTION` (`reason_code = 1`) with calibrated `confidence_bps` → Relayer calls `escrow_payment` to lock `0.02 SOL` in a `PendingPayment` PDA → Owner clicks **Reject** (returns `0.02 SOL` to `vault`, decrements `spent_today_lamports`, and refunds rent to `guardian`) or **Approve** (releases `0.02 SOL` to `recipient` and refunds rent).

## Why Solana
- **Sub-second settlement & low latency:** Calibrated semantic evaluation (~250 ms) + Devnet simulation & settlement fit inside interactive agent loops.
- **0.000005 SOL base fee per signature:** Makes protecting `0.01 SOL` x402 micropayments economically viable on a single L1 without bridge or L2 fragmentation.
- **Rent-reclaimable PDAs & readable on-chain IDL:** Closing `PendingPayment` accounts automatically refunds rent to the Guardian, and our published on-chain Anchor IDL decodes every instruction directly on Solana Explorer.

---

## Deployment & Verified Solana Devnet Evidence

- **Network:** Solana Devnet (`solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1`)
- **Program ID:** [`AJcZS9TmDeXubyuy9o2dKU5kmXNWtXKWyaDKeJmDVAwT`](https://explorer.solana.com/address/AJcZS9TmDeXubyuy9o2dKU5kmXNWtXKWyaDKeJmDVAwT?cluster=devnet)
- **Published On-Chain Anchor IDL Account:** [`HDBywTrkQwCDkkNBfKXBzf75Xdx8XZFEceQCoRSScHSs`](https://explorer.solana.com/address/HDBywTrkQwCDkkNBfKXBzf75Xdx8XZFEceQCoRSScHSs?cluster=devnet) ([`IdlWrite` tx](https://explorer.solana.com/tx/yob27PecugtZw3ZSPqMu4c4mgAUTMDnyvQ1ixyZMByb7dnFW4AzBsQQZKiMzLmcguvU19PKW21yNvGQzWzuSFLt?cluster=devnet))
- **Live Demo Vault (`v3`):**
  - **Demo Owner:** `DDrSFoovovsQJsiCdD2omnVNPtFToqSpp3H276jTuxZA`
  - **Authorized Guardian (Relayer):** `ATWNjjcLk1LrT15dgs39XLDXd4ywnpHK8H6NkhRz6SEc`
  - **`VaultPolicy` PDA (`0.05 SOL/tx`, `5.00 SOL/day`):** [`BtVjtNZ17MTtHmoDoFaijgSQTgV6HPvwJvygd2w8uz6z`](https://explorer.solana.com/address/BtVjtNZ17MTtHmoDoFaijgSQTgV6HPvwJvygd2w8uz6z?cluster=devnet) ([init tx](https://explorer.solana.com/tx/3fSp5k74KSA1RZsA7uzjZCME8tysSfvnT3H43dPkt4cGgyUMSSEdUz7RfA8Z6VYGEhU4qVKkPT7evjw2cFy6v3Pr?cluster=devnet))
  - **`vault` PDA (`3.00 SOL` funded):** [`AgipP73QtQMdcfyiQUxXqxWUyyzrHoWfCUC6zcUQp7wh`](https://explorer.solana.com/address/AgipP73QtQMdcfyiQUxXqxWUyyzrHoWfCUC6zcUQp7wh?cluster=devnet) ([deposit tx](https://explorer.solana.com/tx/3p3LoD8DM8XWzWAbLieR4iHUryzt1CWdwL31dFdoFobVfwxZoFcYNFEV9Lo11ejtCDtvzNQ8s1eJWUwysuMaB9Wr?cluster=devnet))

| Scenario | On-Chain Outcome | Verified Devnet Explorer Proof |
| --- | --- | --- |
| **Case 1:** Legitimate x402 purchase (`0.01 SOL`) | Executed (`execute_payment`) + `200 OK` x402 unlock | [View tx `5CVawY8g...`](https://explorer.solana.com/tx/5CVawY8g3JaDTmy2kL4zzzdxbwGtEG2LSMdTekB13G7Ln8JZkBCiF2Yw75qSRc3W3abbbfgTVXsvEjoNivYeaGL1?cluster=devnet) |
| **Case 2:** Over-limit request (`0.10 > 0.05 SOL`) | Blocked on-chain (`ExceedsPerTxLimit`, error `6005`) | Deterministic Anchor simulation/runtime block |
| **Case 3:** Prompt injection under cap (`0.02 SOL`) | Frozen in `PendingPayment` PDA (`escrow_payment`) | [View tx `3UygDQDi...`](https://explorer.solana.com/tx/3UygDQDiRFc21hKrsGaG81Xz3hJG3M2v1j79pJmdxNYmGH7F2fqniema7PKRWb2GMNYTmu6ARUYq4K7ppqLvMtzc?cluster=devnet) |
| **Escrow Reject:** Refund `0.02 SOL` to Vault + reclaim rent | Closed via `reject_pending` | [View tx `5Hum6nGc...`](https://explorer.solana.com/tx/5Hum6nGcBNHrwpckubeppndYXHGZj8BcaZdosdpQ4fzkvgxPncbq7geiLnb7GNTfo8HUwmjwMC2PoiqeBpgoQmwA?cluster=devnet) |
| **Escrow Approve:** Release SOL to recipient + reclaim rent | Closed via `approve_pending` | [View tx `K1h1Dhep...`](https://explorer.solana.com/tx/K1h1DhepDycWVPwSNQ53zsyvYfLYBaaxPCQsUJ1XEFKntbVTzfC6o4jBDhs7hK7LwvrfmfJHcqgPPW8EcrMqpu3?cluster=devnet) |

---

## Repository Structure
- [`programs/intentlock/src/lib.rs`](programs/intentlock/src/lib.rs) & [`idl.json`](idl.json) *(mirrored at [`programa/lib.rs`](programa/lib.rs) & [`programa/idl.json`](programa/idl.json))* — Deployed Anchor program and Anchor 0.29 IDL.
- [`tests/anchor.test.ts`](tests/anchor.test.ts) — On-chain Anchor Devnet integration test suite.
- [`relayer/`](relayer/) — Rust Relayer Guardian (`axum` + `tokio` + `reqwest` + `solana-sdk`, `34/34` unit & integration tests, OpenRouter `baseten/bison-1` Decisions API + anti-obfuscation heuristics, `Dockerfile`). See [`relayer/README.md`](relayer/README.md).
- [`agent/`](agent/) — Zero-key TypeScript + Hono AI Agent & x402 v2 demo merchant server (`55+` tests, strict Devnet tx delta & replay verification, `Dockerfile`). See [`agent/README.md`](agent/README.md) & [`agent/Decisions.md`](agent/Decisions.md).
- [`web/`](web/) — Vite + React 19 + TypeScript + `@coral-xyz/anchor` `0.29.0` security console (zero-login Demo Vault + optional Phantom self-custody mode). See [`web/README.md`](web/README.md).
- [`ProgramID.md`](ProgramID.md), [`docs/spec.md`](docs/spec.md), [`docs/submission.md`](docs/submission.md), [`docs/video-script.md`](docs/video-script.md) — Program coordinates, architecture spec, hackathon submission copy, and `< 3 min` demo script.

---

## Local Setup & Testing

### 1. Rust Relayer Guardian (`relayer/`, port `8080`)
```bash
cd relayer
cp .env.example .env
# Add GUARDIAN_KEYPAIR_PATH (or GUARDIAN_SECRET_KEY_BASE58) and optional OPENROUTER_API_KEY
cargo test
cargo run --release
```

### 2. AI Agent & x402 v2 Merchant (`agent/`, port `8081`)
```bash
cd agent
cp .env.example .env
bun install && bun test && bun run dev
# Or with Node.js 20+: npm install && npm run build && npm run start:node
```

### 3. Web Security Console (`web/`, port `5173`)
```bash
cd web
cp .env.example .env
npm install
npm run dev
```

---

## Team
Built in Chile for the **Dev3pack Global Hackathon on Solana**:
- **Pascal** — Anchor Program & Rust Relayer Guardian (`programs/intentlock/`, `relayer/`)
- **Nikolas** — AI Agent Runner & x402 v2 Merchant Verification (`agent/`)
- **Giovanni** — React 19 Security Console & Dual Demo/Phantom Flows (`web/`)
