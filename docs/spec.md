# IntentLock - spec for NoahAI

Build this as a Full Stack Dapp on Solana devnet. Keep it simple: one main flow.

## Product vision
IntentLock is an on-chain guardrail and semantic escrow system for autonomous AI agent wallets on Solana. It combines hard spending limits enforced by an Anchor program with sub-second semantic intent verification (powered by the decision model `baseten/bison-1` via OpenRouter) so an AI agent can execute legitimate x402 micropayments autonomously while suspicious or prompt-injected payments—even small ones within the spending cap—are frozen in an on-chain escrow for human approval.

Core security invariant: the AI evaluator can only slow down or freeze a payment into escrow; it can never authorize a transaction that violates the on-chain Anchor policy limits.

## Target users
Crypto-native developers and small technical teams running autonomous AI agents on Solana (API/x402 micropayments, automated purchasing, or trading/ops bots) who want safe budget delegation without handing over raw private keys or manually approving every payment.

## Problem
Today, developers either fund hot wallets manually with tiny amounts, rely on off-chain spending rules that break if the bot or server is compromised, or set numeric caps that fail to catch small malicious transfers triggered by prompt injection—while manual approval for every payment destroys agent autonomy.

## Main user flow
1. The user opens the IntentLock web app and connects a Phantom wallet (Solana devnet).
2. The user creates their on-chain `VaultPolicy` (setting `max_per_tx_lamports`, `daily_limit_lamports`, and the authorized Relayer Guardian pubkey) and deposits devnet SOL into their Vault PDA.
3. In the built-in Agent Chat panel (or via the standalone Python/TS agent client), the user gives the AI agent a purchasing instruction (e.g., buy data from a demo merchant endpoint that responds with HTTP `402 Payment Required` using x402 v2 headers and CAIP-2 network `solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1`).
4. The agent sends the payment request (`POST /pay`) to the Rust Relayer Guardian (`axum` + `solana-client` + `reqwest`). The relayer simulates the transaction, extracts the state diff / payment context, calls the decoupled `SemanticEvaluator` interface (`baseten/bison-1` via OpenRouter), and co-signs the appropriate Anchor instruction:
   - **Case 1 (Legitimate purchase within limits & funds):** Bison 1 scores the payment as safe; the relayer calls `execute_payment`. Anchor verifies hard limits and transfers SOL from the Vault PDA directly to the merchant. The agent retries with `PAYMENT-SIGNATURE` and unlocks the `200 OK` resource.
   - **Case 2 (Exceeds hard cap or insufficient vault balance):** Even if the agent requests the payment, Anchor rejects the transaction on-chain with an explicit error (`ExceedsPerTxLimit`, `ExceedsDailyLimit`, or `InsufficientVaultBalance`), proving hard rules cannot be bypassed.
   - **Case 3 (Sufficient funds & within cap, but prompt injection / fraud attempt):** Bison 1 flags the intent mismatch with calibrated confidence; the relayer calls `escrow_payment`. Anchor locks the requested lamports inside a `PendingPayment` PDA with `reason_code` and `confidence_bps`.
5. The owner sees the held payment in the Pending Approvals queue with a plain-English explanation mapped from `reason_code`, the calibrated confidence score, and a Solana Explorer devnet link, then clicks **Approve** (releases SOL to recipient and closes escrow, refunding rent) or **Reject** (returns SOL to Vault PDA and closes escrow, refunding rent).

## On-chain program (Rust, Anchor, devnet)
- Accounts and data:
  - `VaultPolicy` PDA (seeds: `["policy", owner.key().as_ref()]`):
    - `owner: Pubkey` (32 bytes)
    - `guardian: Pubkey` (32 bytes)
    - `max_per_tx_lamports: u64` (8 bytes)
    - `daily_limit_lamports: u64` (8 bytes)
    - `spent_today_lamports: u64` (8 bytes)
    - `window_start_ts: i64` (8 bytes)
    - `nonce: u64` (8 bytes)
    - `paused: bool` (1 byte)
    - `policy_bump: u8` (1 byte)
    - `vault_bump: u8` (1 byte)
    - Total space: `8 + 107 = 115` bytes.
  - `vault` System-owned PDA (seeds: `["vault", owner.key().as_ref()]`): holds native devnet SOL deposited by the owner.
  - `PendingPayment` PDA (seeds: `["pending", policy.key().as_ref(), &nonce.to_le_bytes()]`):
    - `policy: Pubkey` (32 bytes)
    - `recipient: Pubkey` (32 bytes)
    - `amount_lamports: u64` (8 bytes)
    - `nonce: u64` (8 bytes)
    - `reason_code: u8` (1 byte; `1 = PROMPT_INJECTION`, `2 = RECIPIENT_MISMATCH`, `3 = TASK_INTENT_DRIFT`, `4 = SUSPICIOUS_AMOUNT_PATTERN`)
    - `confidence_bps: u16` (2 bytes; `0..=10000`, e.g., `9400 = 94.00%`)
    - `created_at: i64` (8 bytes)
    - `bump: u8` (1 byte)
    - Total space: `8 + 92 = 100` bytes. Also holds the escrowed `amount_lamports` on top of rent exemption.
- Instructions:
  - `initialize_policy(max_per_tx_lamports: u64, daily_limit_lamports: u64, guardian: Pubkey)`: owner creates `VaultPolicy` PDA.
  - `deposit(amount_lamports: u64)`: owner transfers native SOL into `vault` PDA.
  - `withdraw(amount_lamports: u64)`: owner withdraws native SOL from `vault` PDA back to owner.
  - `set_paused(paused: bool)`: owner emergency kill-switch.
  - `execute_payment(amount_lamports: u64)`: guardian-only; checks `!paused`, `amount > 0`, `amount <= max_per_tx_lamports`, resets 24h window if `now - window_start_ts >= 86400`, checks `spent_today + amount <= daily_limit_lamports`, checks `vault` balance >= `amount`; transfers `amount_lamports` from `vault` PDA to `recipient`; updates `spent_today_lamports` and increments `nonce`.
  - `escrow_payment(amount_lamports: u64, reason_code: u8, confidence_bps: u16)`: guardian-only; enforces the exact same hard limits and vault balance checks; initializes `PendingPayment` PDA (payer = guardian), transfers `amount_lamports` from `vault` PDA into `PendingPayment` PDA, increments `nonce`.
  - `approve_pending()`: owner-only; transfers `amount_lamports` from `PendingPayment` PDA to `recipient`, closes `PendingPayment` returning rent lamports to `guardian`.
  - `reject_pending()`: owner-only; returns `amount_lamports` from `PendingPayment` PDA back to `vault` PDA, closes `PendingPayment` returning rent lamports to `guardian`.
- Rules and errors:
  - `UnauthorizedOwner`, `UnauthorizedGuardian`, `VaultPaused`, `InvalidAmount`, `InvalidPolicyLimits`, `ExceedsPerTxLimit`, `ExceedsDailyLimit`, `InsufficientVaultBalance`, `BelowRentExempt`, `InsufficientEscrowBalance`, `InvalidReasonCode`, `InvalidConfidence`, `InvalidRecipient`, `MathOverflow`.
  - Avoid `init_if_needed`, Token-2022, and Anchor events to keep the program minimal and compatible with Solana Playground and fast devnet deployment.

## Screens
1. **Main Dashboard (Single-page workspace with 3 clear panels):**
   - **Header:** IntentLock logo, `DEVNET` badge, Vault PDA address (copyable + Solana Explorer link), Phantom wallet connect button.
   - **Panel 1 — Vault & Hard Policy:** current Vault SOL balance, `Deposit` / `Withdraw` controls, `Max per Tx (SOL)`, `Daily Limit (SOL)`, `Spent Today` progress bar, and emergency `Pause Vault` kill-switch.
   - **Panel 2 — Agent Chat & x402 Live Runner:** interactive chat box where the user or judge sends a purchase instruction (plus 3 quick-fill preset buttons for the 3 demo scenarios: *Normal x402 Purchase*, *Over-Limit / Insufficient Funds Block*, and *Prompt Injection Fraud Attempt*). Displays the live step-by-step trace: HTTP `402 Payment Required` -> Relayer Simulation -> Bison 1 Verdict & Confidence -> On-Chain Result + Solana Explorer link.
   - **Panel 3 — Escrow Approval Queue (`PendingPayment` PDAs):** lists all held payments with amount in SOL, recipient address, plain-English risk explanation mapped from `reason_code`, Bison 1 confidence badge, and `Approve` / `Reject` buttons signed via Phantom.

## Design
- Interface language: English
- Color theme: Dark terminal-inspired slate (`#0B0F17` background, `#131A26` cards, `#14F195` Solana emerald for approved/safe states, `#F59E0B` amber for escrowed/pending review, `#EF4444` crimson for hard-limit blocks and fraud alerts)
- Style: Clean developer-first security console (inspired by Linear / Squads / terminal telemetry), crisp monospace numbers for SOL amounts, addresses, latency in ms, and confidence percentages.

## Confirmed decisions and assumptions
- Project name: **IntentLock**.
- Interface and AI agent language: **English** (target users are Solana/crypto-literate developers).
- Parallel team architecture (4 decoupled modules sharing a frozen Anchor IDL and `POST /pay` JSON contract):
  1. Solana Anchor Program (Rust, devnet, native SOL).
  2. Relayer Guardian service (Rust: `axum` + `tokio` + `solana-client` + `reqwest`) exposing `POST /pay` and implementing a decoupled `SemanticEvaluator` trait calling `baseten/bison-1` via OpenRouter (swappable with self-hosted open models).
  3. AI Agent (Python or TypeScript) + lightweight demo merchant endpoint implementing HTTP `402 Payment Required` v2 headers (`PAYMENT-REQUIRED`, `PAYMENT-SIGNATURE`, `PAYMENT-RESPONSE`) for `solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1`.
  4. Web Frontend (Next.js / React + Phantom Wallet Adapter, deployed to Vercel) connected to both Solana devnet and the Relayer/Agent demo endpoints so judges can test all 3 cases live without installing a CLI.
- Funding model: native devnet SOL stored in the Vault PDA; the Relayer Guardian devnet keypair pays tx fees and temporary `PendingPayment` rent (refunded on approve/reject); the AI agent never holds private keys or SOL.
- Semantic evaluator: `baseten/bison-1` on OpenRouter returning calibrated probabilities mapped to `reason_code` (`u8`) + `confidence_bps` (`u16`).

## Out of scope
- SPL tokens / USDC (native devnet SOL only).
- Mainnet deployment or real funds.
- Multi-owner multisig or enterprise fleet/role management.
- External managed x402 facilitators (Coinbase CDP / PayAI), Polar/Pollar SDK, and SaaS billing/subscriptions.
- Real DEX swaps / live trading strategies.
- Email, Slack, or Telegram push alerts.

## Answers to NoahAI design questions
- Color theme: Dark developer security console (`#0B0F17` background, `#131A26` panels, `#14F195` emerald for executed payments, `#F59E0B` amber for escrowed payments, `#EF4444` red for on-chain blocks).
- Style: Minimalist developer dashboard with monospace telemetry (SOL amounts, latency ms, Bison 1 confidence %, Solana Explorer links) and zero clutter.
- Scope decision: Single-page dashboard combining Vault Policy setup, an interactive Agent Chat with 3 one-click demo presets (Normal Purchase, On-Chain Hard-Limit Block, Prompt-Injection Escrow), and a live Pending Escrow approval queue on Solana devnet.
- Extra features: None beyond the core flow—keep the Anchor program minimal (2 PDAs + native Vault PDA, no Token-2022, no `init_if_needed`) so every transaction is fast and verifiable on Solana Explorer devnet.
- References or brand notes: IntentLock brand aesthetic inspired by Linear, Squads, and Linux security monitors—clear status badges ("Executed On-Chain", "Blocked by Anchor Policy", "Frozen in Escrow by Bison 1") so judges understand each demo outcome in 3 seconds.
