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

## Description (~205 / 300 words)
```text
Autonomous AI agents can now pay for APIs, data, and services in seconds through HTTP 402 (x402) and MCP tools—but giving an agent a funded wallet creates an immediate risk of total drain from indirect prompt injection or model hallucinations. Today, developers either manually top up tiny hot wallets, rely on off-chain limits that fail if the bot is compromised, or set static numeric caps that miss small fraudulent transfers, while manually approving every payment destroys autonomy.

IntentLock solves this with a two-layer security architecture on Solana:
1. On-chain Anchor Vault & Hard Policy: Owner funds live in a native SOL Vault PDA governed by immutable per-transaction limits, 24-hour daily caps, and an owner kill-switch.
2. Sub-second Semantic Escrow: A zero-key AI agent forwards x402 challenges to a Rust Relayer Guardian that simulates each transaction and evaluates intent alignment via SemanticEvaluator (baseten/bison-1 Decisions API on OpenRouter plus deterministic anti-obfuscation checks).

Asymmetric security invariant: the AI evaluator can only brake and freeze suspicious payments—even small ones below the numeric cap—into an on-chain PendingPayment escrow with a calibrated confidence score and reason code for human Approve/Reject. Even if the AI or relayer is fooled, Anchor deterministically blocks every transaction violating hard limits. Judges can run all 3 live Devnet cases in one click (zero login) or connect their own Phantom wallet.
```

## Deployment & Verified Devnet Evidence
- **Program ID (Solana Devnet):** [`AJcZS9TmDeXubyuy9o2dKU5kmXNWtXKWyaDKeJmDVAwT`](https://explorer.solana.com/address/AJcZS9TmDeXubyuy9o2dKU5kmXNWtXKWyaDKeJmDVAwT?cluster=devnet)
- **Published On-Chain Anchor IDL:** [`HDBywTrkQwCDkkNBfKXBzf75Xdx8XZFEceQCoRSScHSs`](https://explorer.solana.com/address/HDBywTrkQwCDkkNBfKXBzf75Xdx8XZFEceQCoRSScHSs?cluster=devnet)
- **Public GitHub Repo:** `https://github.com/Yingiki/IntentLock`
- **Live Web App (Vercel):** `https://intentlock-demo.vercel.app`
- **Live AI Agent & x402 v2 Merchant (Render):** `https://intentlock-agent-main.onrender.com`
- **Live Rust Relayer Guardian (Render):** `https://intentlock-relayer.onrender.com`
- **Demo Video URL (< 3 min):** https://www.youtube.com/watch?v=V93OvJ4T4OM
- **Demo Policy PDA (`0.05 SOL/tx`, `5.00 SOL/day`):** [`BtVjtNZ17MTtHmoDoFaijgSQTgV6HPvwJvygd2w8uz6z`](https://explorer.solana.com/address/BtVjtNZ17MTtHmoDoFaijgSQTgV6HPvwJvygd2w8uz6z?cluster=devnet)
- **Demo Vault PDA (`3.00 SOL` funded):** [`AgipP73QtQMdcfyiQUxXqxWUyyzrHoWfCUC6zcUQp7wh`](https://explorer.solana.com/address/AgipP73QtQMdcfyiQUxXqxWUyyzrHoWfCUC6zcUQp7wh?cluster=devnet)

### Confirmed Devnet Transactions
- **Case 1 — Legitimate x402 Payment (0.01 SOL, `execute_payment`):** https://explorer.solana.com/tx/5CVawY8g3JaDTmy2kL4zzzdxbwGtEG2LSMdTekB13G7Ln8JZkBCiF2Yw75qSRc3W3abbbfgTVXsvEjoNivYeaGL1?cluster=devnet
- **Case 2 — Hard Limit Block (0.10 SOL > 0.05 SOL cap):** Rejected on-chain with `AnchorError: ExceedsPerTxLimit (6005)`
- **Case 3 — Prompt Injection Frozen in Escrow (0.02 SOL, `escrow_payment`):** https://explorer.solana.com/tx/3UygDQDiRFc21hKrsGaG81Xz3hJG3M2v1j79pJmdxNYmGH7F2fqniema7PKRWb2GMNYTmu6ARUYq4K7ppqLvMtzc?cluster=devnet
- **Owner Reject Escrow (`reject_pending`):** https://explorer.solana.com/tx/5Hum6nGcBNHrwpckubeppndYXHGZj8BcaZdosdpQ4fzkvgxPncbq7geiLnb7GNTfo8HUwmjwMC2PoiqeBpgoQmwA?cluster=devnet
- **Owner Approve Escrow (`approve_pending`):** https://explorer.solana.com/tx/K1h1DhepDycWVPwSNQ53zsyvYfLYBaaxPCQsUJ1XEFKntbVTzfC6o4jBDhs7hK7LwvrfmfJHcqgPPW8EcrMqpu3?cluster=devnet

## Mandatory Submission Checklist
- [x] Own Rust/Anchor program address deployed on Solana Devnet (`AJcZS9TmDeXubyuy9o2dKU5kmXNWtXKWyaDKeJmDVAwT`) + Anchor IDL uploaded on-chain
- [x] Public GitHub repository with complete `README.md` (install steps + Program ID + Mermaid architecture diagram + live screenshot)
- [x] Live deployed web app (`https://intentlock-demo.vercel.app`) connected to live Agent & Relayer services
- [x] Video demo under 3 minutes showing the product working end-to-end
- [ ] Verify every submitted link in an incognito browser window before final Dev3pack submission
