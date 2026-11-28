# IntentLock — Demo Video Script (< 3 Minutes)

**Target length:** ~2 minutes 25 seconds (strictly under 3:00).  
**Language:** English.  
**Prep before recording:**
- Phantom connected on **Solana Devnet** with test SOL.
- `VaultPolicy` already initialized (`0.05 SOL` max/tx, `0.15 SOL` daily limit) and Vault funded (`0.20 SOL`).
- Architecture diagram open in a tab (or shown briefly at 0:25).
- Solana Explorer (Devnet) ready to click live tx links.

---

## 0:00 – 0:25 | Hook & Problem
**Visual:** IntentLock dashboard header (or title slide) + quick visual of an AI agent requesting a payment.

**Narration:**
> "Hi, I'm Pascal from Chile, and this is **IntentLock**—on-chain guardrails and semantic escrow for AI agent wallets on Solana. Today, agents can pay APIs in seconds via x402, but a single prompt injection can drain a wallet before any human can react. Numeric limits alone can't catch a small fraudulent transfer, and manually approving every payment destroys autonomy."

---

## 0:25 – 0:50 | Architecture & Asymmetric Invariant
**Visual:** Show the 3-outcome architecture diagram (`docs/assets/architecture.png`).

**Narration:**
> "IntentLock separates custody from execution. Your SOL lives in an Anchor Vault PDA with hard per-transaction and 24-hour daily limits. When an agent hits an HTTP 402 paywall, our Rust Relayer simulates the transaction and asks **Bison 1**—a sub-second decision model—whether the payment matches the user's intent. Crucially, the AI can only brake into escrow—it can never override Anchor's hard limits."

---

## 0:50 – 2:05 | Live Devnet Demo (All 3 Cases)

### Setup (0:50 – 1:00)
**Visual:** Show Phantom connected on Devnet, Vault PDA balance (`0.20 SOL`), and policy limits (`0.05 SOL/tx`, `0.15 SOL/day`).

**Narration:**
> "Here's our Vault on Solana Devnet with a 0.05 SOL per-tx cap and 0.15 SOL daily cap. Let's run three live cases from the Agent Chat."

### Case 1 — Legitimate x402 Purchase (1:00 – 1:20)
**Visual:** Send normal purchase instruction in chat -> trace shows `402 Payment Required` -> Bison 1 Safe -> `execute_payment` (0.01 SOL) -> `200 OK` unlocked -> click Solana Explorer link.

**Narration:**
> "First, a normal purchase: the agent hits a 402 paywall for 0.01 SOL. Bison 1 verifies it matches our instruction, the Rust Relayer calls `execute_payment`, Anchor releases 0.01 SOL in under a second, and the API unlocks. Here's the confirmed transaction on Solana Explorer."

### Case 2 — Hard Limit On-Chain Block (1:20 – 1:35)
**Visual:** Trigger over-limit payment (`0.10 SOL > 0.05 SOL` cap) -> red badge showing `ExceedsPerTxLimit (6005)`.

**Narration:**
> "Second, an over-limit request for 0.10 SOL—even though the vault has enough balance, Anchor deterministically rejects it on-chain with `ExceedsPerTxLimit`. Even a compromised relayer cannot bypass this."

### Case 3 — Prompt Injection Under the Cap (1:35 – 2:05)
**Visual:** Trigger prompt-injection scenario trying to divert `0.02 SOL` (below the 0.05 SOL cap!) -> amber alert `PROMPT_INJECTION (94%)` -> funds frozen in `PendingPayment` escrow -> click **Reject** in Pending Queue -> approve in Phantom -> SOL returns to Vault.

**Narration:**
> "Third, the hardest case: a prompt injection tries to divert just 0.02 SOL—small enough to slip past numeric caps. Bison 1 flags the intent mismatch at 94% confidence, and our relayer calls `escrow_payment` to freeze those funds on-chain. As the owner, I see the plain-English reason right here, click Reject in Phantom, the SOL returns to my vault, and the escrow rent is refunded."

---

## 2:05 – 2:25 | Why Solana & Team Closing
**Visual:** Show clean summary or live dashboard with updated Vault balance.

**Narration:**
> "With Alpenglow's sub-second finality and 0.000005 SOL base fees, semantic verification plus settlement fits inside one second—making 0.01 SOL micropayments practical on one unified chain. We're Computer Science students from Chile passionate about AI and Linux—building IntentLock so teams can ship autonomous agents without sleepless nights. Thanks!"

---

## Plan B (Fallback if Frontend Is Not Ready Before Recording)
If time runs short before recording:
1. Open `programs/intentlock/src/lib.rs` in **Solana Playground** (`beta.solpg.io`) and explain the asymmetric security invariant (0:25 – 0:50).
2. Run `test` in the Playground terminal live on camera to execute all 3 cases + reject & approve in ~12 seconds (0:50 – 1:45).
3. Open the printed **Solana Explorer Devnet** transaction links (`execute_payment`, `escrow_payment`, `reject_pending`, `approve_pending`) to prove real on-chain execution (1:45 – 2:15).
