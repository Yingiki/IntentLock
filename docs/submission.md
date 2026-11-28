# IntentLock — Dev3pack Hackathon Submission Drafts

> **Submission deadline:** Sunday, November 29, 2026 at **04:00 Chile time**.  
> **Where to submit:** Project tab in the Dev3pack panel (editable until deadline).

## Project Name (10 / 50 characters)
```text
IntentLock
```

## Short Tagline (114 / 120 characters)
```text
On-chain Anchor guardrails and Bison 1 semantic escrow that protect Solana AI agent wallets from prompt injection.
```

## Description (~195 / 300 words)
```text
Autonomous AI agents can now pay for APIs, data, and services in seconds through HTTP 402 (x402) and MCP tools—but giving an agent a funded wallet creates an immediate risk of total drain from indirect prompt injection or model hallucinations. Today, developers either manually top up tiny hot wallets, rely on off-chain limits that fail if the bot is compromised, or set static numeric caps that miss small fraudulent transfers, while manually approving every payment destroys autonomy.

IntentLock solves this with a two-layer security architecture on Solana:
1. On-chain Anchor Vault & Hard Policy: Owner funds live in a native SOL Vault PDA governed by immutable per-transaction limits, 24-hour daily caps, and an owner kill-switch.
2. Sub-second Semantic Escrow: A decoupled Rust Relayer Guardian simulates each x402 payment and evaluates intent alignment via SemanticEvaluator (baseten/bison-1 on OpenRouter, swappable with self-hosted open models).

Asymmetric security invariant: the AI evaluator can only brake and freeze suspicious payments—even small ones within the spending cap—into an on-chain PendingPayment escrow with a calibrated confidence score and reason code for human approval via Phantom. Even if the AI or relayer is fooled, Anchor still blocks every transaction violating hard limits.

Built natively for Solana's sub-second finality (Alpenglow) and 0.000005 SOL base fee, IntentLock makes real-time micropayment protection practical without L2 bridges or fragmentation.
```

## Deployment & Verified Devnet Evidence
- **Program ID (Devnet):** `AJcZS9TmDeXubyuy9o2dKU5kmXNWtXKWyaDKeJmDVAwT`
- **Public GitHub Repo:** `https://github.com/Yingiki/IntentLock`
- **Live App URL (Vercel / Netlify):** `<PASTE_LIVE_DEMO_URL>`
- **Demo Video URL (< 3 min):** `<PASTE_VIDEO_URL>`
- **Sample Policy PDA:** `5jBtffHVRNAAPrCUzutyr8b4X9y9yq2ru6QGtUxLwCgq`

### Confirmed Devnet Transactions
- **Case 1 — Normal Payment (0.01 SOL, `execute_payment`):** https://explorer.solana.com/tx/46a9NK51oEBdNjHGTxR6u2NufXjbAp1a7TEQjFaz7WiFmuua8eYpoZ2364Xz1iADjFg3kN2wQmYdPFpcdWANPbCh?cluster=devnet
- **Case 2 — Hard Limit Block (0.10 SOL > 0.05 SOL cap):** Rejected on-chain with `AnchorError: ExceedsPerTxLimit (6005)`
- **Case 3 — Fraud / Prompt Injection Frozen in Escrow (0.02 SOL, `escrow_payment`):** https://explorer.solana.com/tx/4BW1bzrxXGyoD3XwjpEd6Mae6S2N6SyNBowP5o8YEcnopjfWteeTbhM6fgmg14FWTkPoCKobbLfn3d9g8Q5FXgYx?cluster=devnet
- **Owner Reject Escrow (`reject_pending`):** https://explorer.solana.com/tx/5Dcn2VMXNhG4PDBKJ6ApSHyTZ8UMwshrFxENgxS9N2zo4ZfyRM4bCwBSg6jf67DZADwTXUcTrdJsWfRnbwB8AMCf?cluster=devnet
- **Owner Approve Escrow (`approve_pending`):** https://explorer.solana.com/tx/5ssT7jfNNn4KJvr7ujW4x8tKtnZEEC6QXaq7VTzM9mPYWsUisLzbpUJZqr6EGw2S1qdeYiSsybCUcEPeh7DFoNzS?cluster=devnet

## Mandatory Submission Checklist
- [ ] Own Rust/Anchor program address deployed on Solana Devnet
- [ ] Public GitHub repository with complete `README.md` (install steps + program ID + architecture diagram)
- [ ] Live deployed web app (Vercel / Netlify) — interactive app, not a landing page
- [ ] Video demo under 3 minutes showing the product working end-to-end
- [ ] If applying to any partner track: explicitly document how it was integrated and cite the exact file path
- [ ] Optional public share tagging `@dev3pack`, `@solana`, and `@TryNoahAI` (if applicable)
