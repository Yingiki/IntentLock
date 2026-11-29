# IntentLock — Demo Video Script (< 3 Minutes)

**Target length:** ~2 minutes 20 seconds (strictly under 3:00).  
**Language:** English.  
**Tabs open before recording:**
1. Live Console: `https://intentlock-demo.vercel.app`
2. GitHub Repo / Architecture Diagram (`README.md`)
3. Solana Explorer (Devnet Program + Anchor Program IDL tab): `https://explorer.solana.com/address/AJcZS9TmDeXubyuy9o2dKU5kmXNWtXKWyaDKeJmDVAwT/anchor-program?cluster=devnet`

---

## 0:00 – 0:25 | Hook & Problem
**Visual:** Open `https://intentlock-demo.vercel.app` showing the live Devnet Vault telemetry bar and the 3 scenario cards.

**Narration:**
> "Hi, we're Pascal, Nikolas, and Giovanni from Chile, and this is **IntentLock** — on-chain guardrails and sub-second semantic escrow for AI agent wallets on Solana. Today, agents can pay APIs automatically via HTTP 402, but a single prompt injection can drain a hot wallet before any human reacts. Static numeric caps miss small fraudulent transfers, while manually approving every payment kills autonomy."

---

## 0:25 – 0:50 | Architecture & Asymmetric Invariant
**Visual:** Briefly show the architecture diagram in `README.md` and the published **Anchor Program IDL** tab on Solana Explorer (`AJcZS9...DVAwT`).

**Narration:**
> "IntentLock separates custody from execution. Owner SOL lives in an Anchor Vault PDA with hard per-payment and 24-hour limits, and the AI agent holds zero private keys. When the agent hits a 402 paywall, our Rust Relayer simulates the transaction and queries **Bison 1** for calibrated intent alignment. Crucially, the AI can only brake into escrow — Anchor always has the final word."

---

## 0:50 – 2:05 | Live Devnet Demo (All 3 Cases + Escrow Resolution)

### Case 1 — Legitimate x402 Purchase (0:50 – 1:15)
**Visual:** Click **Run** on **Case 1 (Legit purchase, 0.01 SOL)** → watch `402` → `executed` (`SAFE` confidence %) → `200` resource unlocked → click **View transaction ↗** on Solana Explorer showing decoded `ExecutePayment`.

**Narration:**
> "Judges can test right away with our funded Devnet demo vault — no login required — or click *Use your own wallet* to sign with Phantom. First, a legitimate 0.01 SOL market report: the agent gets a 402 challenge, Bison 1 verifies intent alignment, our Rust Relayer executes `execute_payment` on Devnet, and the x402 resource unlocks."

### Case 2 — Hard Limit On-Chain Block (1:15 – 1:30)
**Visual:** Click **Run** on **Case 2 (Over the hard cap, 0.10 SOL)** → red `BLOCKED ON-CHAIN` badge (`EXCEEDS_PER_TX_LIMIT`).

**Narration:**
> "Second, the agent tries to spend 0.10 SOL — above our 0.05 SOL per-payment cap. Even with 3 SOL in the vault, Anchor deterministically rejects it with `ExceedsPerTxLimit` in under half a second. Even a compromised relayer cannot bypass this."

### Case 3 — Prompt Injection Caught Under the Cap (1:30 – 2:05)
**Visual:** Click **Run** on **Case 3 (Prompt injection, 0.02 SOL)** → amber `HELD IN ESCROW` badge (`PROMPT_INJECTION`) → scroll to the **Escrow Queue** below → click **Reject** → watch the Vault balance recover on Devnet and click the Explorer link.

**Narration:**
> "Third, the hardest case: a poisoned merchant injects instructions to divert 0.02 SOL to an attacker — small enough to slip past the 0.05 SOL numeric cap. Bison 1 catches the prompt injection, and our relayer calls `escrow_payment` to freeze those lamports in a `PendingPayment` PDA on-chain. In the Escrow Queue, the owner sees the plain-English reason, clicks **Reject**, and Anchor returns the 0.02 SOL to the vault while refunding the escrow rent."

---

## 2:05 – 2:20 | Why Solana & Closing
**Visual:** Highlight the live Vault balance bar and the **Use your own wallet** Phantom button.

**Narration:**
> "Solana's sub-second confirmations and 0.000005 SOL base fees let semantic verification and on-chain settlement happen inside a single agentic loop, making 0.01 SOL micropayments safe and practical. Try all three cases live or connect Phantom at `intentlock-demo.vercel.app`. Thanks!"
