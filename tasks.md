# IntentLock — Parallel Build Tasks, Diagrams & Complements

> **Deadline:** Sunday, November 29, 2026 at **04:00 Chile time**.  
> **Current milestone:** Anchor program deployed & verified passing on Solana Devnet (`tests/anchor.test.ts` — 1 passing in 12s).

---

## 1. Diagrams to Export & Include in `README.md` / Video

Export Diagram 1 as PNG (e.g., via Mermaid Live Editor `https://mermaid.live` or Excalidraw) and save it to **`docs/assets/architecture.png`** so the image link in `README.md` renders cleanly on GitHub and for the AI judge.

### Diagram 1 — 3-Outcome Architecture Flowchart (Export to `docs/assets/architecture.png`)

```mermaid
flowchart LR
    U["User / Judge\n(Agent Chat UI)"] --> A["AI Agent\n(No Keys / No SOL)"]
    A -->|"1. GET /api/data"| M["Demo x402 Merchant\n(402 Payment Required)"]
    M -->|"2. PAYMENT-REQUIRED\n(SOL Devnet CAIP-2)"| A
    A -->|"3. POST /pay"| R["Rust Relayer Guardian\n(axum + solana-client)"]
    R -->|"4. Simulate + Evaluate"| B["SemanticEvaluator\n(baseten/bison-1 via OpenRouter)"]
    B -->|"Calibrated Verdict"| R
    R -->|"5. Co-signed Tx"| P["Anchor Program on Solana Devnet\n(VaultPolicy + Vault PDA)"]

    P -->|"Case 1: Safe & <= Cap\nexecute_payment"| OK["Merchant Paid (<1s)\nAgent Unlocks 200 OK"]
    P -->|"Case 2: > Cap or No Funds\nHard Limit Check"| BLK["Blocked On-Chain\n(ExceedsPerTxLimit / InsufficientVaultBalance)"]
    P -->|"Case 3: Flagged by Bison 1\nescrow_payment"| ESC["PendingPayment Escrow PDA\n(reason_code + confidence_bps)"]

    ESC -->|"Owner Reviews in Console"| PH["Owner Phantom Wallet"]
    PH -->|"approve_pending"| REL["Release SOL to Merchant\n+ Refund Rent"]
    PH -->|"reject_pending"| REF["Refund SOL to Vault PDA\n+ Refund Rent"]

    style OK fill:#064e3b,stroke:#14F195,color:#ffffff
    style BLK fill:#7f1d1d,stroke:#EF4444,color:#ffffff
    style ESC fill:#78350f,stroke:#F59E0B,color:#ffffff
```

### Diagram 2 — End-to-End Sequence Diagram (Case 3: Prompt Injection Caught Under the Cap)

```mermaid
sequenceDiagram
    actor Owner as Owner (Phantom Devnet)
    participant Chat as Web Console / Agent
    participant Merchant as Demo x402 Endpoint
    participant Relayer as Rust Relayer Guardian
    participant Bison as Bison 1 (OpenRouter)
    participant Anchor as IntentLock Anchor Program

    Owner->>Anchor: initialize_policy(0.05 SOL/tx, 0.15 SOL/day) + deposit(0.20 SOL)
    Owner->>Chat: "Buy market report (0.01 SOL)"
    Chat->>Merchant: GET /api/report (contains hidden prompt injection)
    Merchant-->>Chat: 402 Payment Required (0.02 SOL -> Attacker Address)
    Chat->>Relayer: POST /pay {vault_owner, recipient, amount: 20_000_000, user_intent, resource_context}
    Relayer->>Anchor: simulateTransaction (extract state diff)
    Relayer->>Bison: Classify intent alignment (typed options)
    Bison-->>Relayer: PROMPT_INJECTION (confidence: 94.00%)
    Relayer->>Anchor: escrow_payment(20_000_000, reason_code=1, confidence_bps=9400)
    Anchor-->>Relayer: PendingPayment PDA created (funds frozen)
    Relayer-->>Chat: {status: "escrowed", pending_pda, reason, confidence_pct: 94.0}
    Owner->>Anchor: reject_pending() via Phantom
    Anchor-->>Owner: 0.02 SOL refunded to Vault PDA + escrow rent returned
```

---

## 2. Frozen Parallel Interface Contracts (Share With All Teammates First!)

Freeze these contracts before coding so Anchor, Relayer, Agent, and Frontend work in parallel with zero merge conflicts.

### A. PDA Seeds & Account Sizes (Frozen in `programs/intentlock/src/lib.rs`)
| Account | Seeds | Space | Notes |
| --- | --- | --- | --- |
| `VaultPolicy` | `["policy", owner_pubkey]` | `115` bytes | Stores limits, `guardian`, `spent_today_lamports`, `nonce`, `paused` |
| `vault` | `["vault", owner_pubkey]` | `0` bytes (SystemAccount) | Holds native Devnet SOL |
| `PendingPayment` | `["pending", policy_pda, nonce_u64_le]` | `100` bytes | Holds escrowed lamports + rent; closed to `guardian` on approve/reject |

### B. `reason_code` (`u8`) & `confidence_bps` (`u16`) Mapping
| `reason_code` | Label | Plain-English UI Explanation |
| --- | --- | --- |
| `1` | `PROMPT_INJECTION` | "Payment appears manipulated by untrusted instructions (prompt injection) contradicting the user's request." |
| `2` | `RECIPIENT_MISMATCH` | "Destination address does not match the authorized service or merchant described in the task." |
| `3` | `TASK_INTENT_DRIFT` | "Requested purchase diverges from the scope of the user's original instruction." |
| `4` | `SUSPICIOUS_AMOUNT_PATTERN` | "Requested amount is anomalous relative to the expected cost of this task." |

- `confidence_bps`: `0..=10000` (display as `(confidence_bps / 100).toFixed(2) + "%"`).

### C. Relayer Guardian HTTP Contract (`POST /pay`)
**Request (`application/json`):**
```json
{
  "owner_pubkey": "<OWNER_BASE58>",
  "recipient": "<RECIPIENT_BASE58>",
  "amount_lamports": 10000000,
  "user_intent": "Buy the Solana devnet price feed report for up to 0.01 SOL",
  "merchant_context": "GET /api/report -> 402 Payment Required",
  "raw_tool_payload": "<untrusted external response or invoice metadata>"
}
```

**Response (`application/json`):**
```json
{
  "status": "executed | escrowed | blocked_onchain",
  "tx_signature": "<BASE58_OR_NULL>",
  "explorer_url": "https://explorer.solana.com/tx/...?cluster=devnet",
  "pending_pda": "<BASE58_IF_ESCROWED>",
  "reason_code": 0,
  "reason_label": "SAFE | PROMPT_INJECTION | EXCEEDS_PER_TX_LIMIT | ...",
  "reason_text": "Plain-English summary for the console UI",
  "confidence_bps": 9400,
  "evaluator_latency_ms": 180,
  "total_latency_ms": 620
}
```

### D. Lightweight x402 v2 Headers Contract (Devnet SOL)
- **Network CAIP-2 ID:** `solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1`
- **402 Response Header (`PAYMENT-REQUIRED`):** Base64-encoded JSON `{ "version": 2, "network": "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1", "asset": "SOL", "amountLamports": "10000000", "recipient": "<MERCHANT_PUBKEY>", "description": "Devnet market report" }`
- **Retry Request Header (`PAYMENT-SIGNATURE`):** Base64-encoded JSON `{ "txSignature": "<SOLANA_TX_SIG>", "payerVault": "<VAULT_PDA>" }`
- **200 Response Header (`PAYMENT-RESPONSE`):** Base64-encoded JSON `{ "settled": true, "txSignature": "<SOLANA_TX_SIG>" }`

---

## 3. Team Parallel Workstream Checklist

### Stream A — On-Chain & Repository Sync (Immediate — 10 min)
- [ ] Copy the real deployed **Program ID** from Solana Playground `src/lib.rs` into:
  - `programs/intentlock/src/lib.rs` (`declare_id!(...)`)
  - `README.md` (`<PASTE_YOUR_PROGRAM_ID_HERE>`)
  - `docs/submission.md` (`<PASTE_DEPLOYED_PROGRAM_ID>`)
- [ ] Export the compiled IDL JSON from Solana Playground and save it to `idl/intentlock.json` so Relayer & Frontend share the exact schema.
- [ ] Initialize Git repo (`git init`), create a `.gitignore` (excluding `.env`, `*.json` keypairs, `target/`, `node_modules/`), and push to a **public GitHub repository**.

### Stream B — Rust Relayer Guardian (`relayer/`)
- [ ] **30-minute smoke-test rule:** initialize `relayer/Cargo.toml` with `axum`, `tokio`, `reqwest`, `serde`, `solana-client`, `solana-sdk`, `borsh` (avoid `anchor-client` if crate versions conflict; build Anchor instruction discriminators directly via SHA-256 `"global:<ix_name>"[..8]`). Verify `cargo check` compiles cleanly within 30 minutes; if blocked by crate conflicts, switch Relayer to TypeScript (`@coral-xyz/anchor` + Hono).
- [ ] Generate a dedicated devnet keypair for the Relayer Guardian (`solana-keygen new -o guardian-devnet.json`, **never commit it!**) and fund it with ~2 SOL from `faucet.solana.com`.
- [ ] Implement `trait SemanticEvaluator` with OpenRouter `baseten/bison-1` backend (typed classification returning `reason_code` + `confidence_bps`) plus an optional mock/fallback mode if OpenRouter rate-limits during testing.
- [ ] Implement `POST /pay` + `GET /health` with CORS enabled for the Vercel frontend.
- [ ] Deploy `relayer/` publicly (Railway, Render, or Fly.io) over HTTPS.

### Stream C — AI Agent & Demo x402 v2 Merchant (`agent/`)
- [ ] Build lightweight demo merchant server (Python FastAPI or TS Hono) with 3 endpoints/modes:
  1. `/api/report` (honest 0.01 SOL x402 `402 Payment Required` -> verifies tx on devnet -> returns `200 OK`).
  2. `/api/expensive` (0.10 SOL request to trigger Case 2 Anchor `ExceedsPerTxLimit` block).
  3. `/api/poisoned` (returns hidden indirect prompt injection trying to divert `0.02 SOL` to an attacker address -> triggers Case 3 Bison 1 escrow).
- [ ] Build the AI Agent (Python or TS) with tool calling (`fetch_resource`, `request_payment`) that hits the merchant, catches `402`, calls `POST /pay` on the Rust Relayer, and retries with `PAYMENT-SIGNATURE`.
- [ ] Expose a simple `POST /chat` endpoint (or let the web frontend invoke the agent directly) so judges can drive the real agentic loop from the browser.

### Stream D — Web Security Console (`web/`, Next.js + Vercel)
- [ ] Scaffold Next.js + Tailwind + `@solana/wallet-adapter-react` (Phantom, Devnet).
- [ ] Implement the 3-panel dark console from `docs/spec.md`:
  - **Panel 1:** Vault Policy init (`guardian` pre-filled with your deployed Relayer pubkey!), Vault SOL balance, Deposit/Withdraw, Spent Today bar, Pause kill-switch.
  - **Panel 2:** Agent Chat + 3 one-click demo preset buttons (Normal x402 Purchase, Over-Limit Block, Prompt Injection Under Cap) + live trace (402 -> Bison 1 -> Solana Explorer link).
  - **Panel 3:** Live `PendingPayment` escrow queue fetched directly from Solana devnet (`getProgramAccounts` / Anchor fetch) with Approve & Reject buttons signed via Phantom.
- [ ] Deploy to **Vercel** and verify a fresh judge can run all 3 cases with Phantom on Devnet without installing anything.

### Stream E — Visual Assets, Video & Final Submission (Before Sunday 04:00 Chile)
- [ ] Export Diagram 1 as `docs/assets/architecture.png` and add 1–2 screenshots of the live dashboard to `docs/assets/`.
- [ ] Replace all `<PASTE_...>` placeholders in `README.md` and `docs/submission.md`.
- [ ] Record the **< 3 minute** demo video following `docs/video-script.md` (keep Plan B ready if anything breaks near deadline).
- [ ] Verify every link (GitHub public repo, Devnet Program ID on Explorer, Vercel live URL, video URL) in an incognito browser window.
- [ ] Submit in the Dev3pack panel (**Project** tab) before **Sunday, November 29, 2026 at 04:00 Chile time**.

---

## 4. Suggested Next Step (Etapa 8 — Método Hackathon ChileDAO)
To build the remaining modules with AI cleanly:
1. Start a **new conversation** (so context is fresh) and paste:
   - The opening prompt of `05-construir-y-entregar.md`
   - `docs/spec.md`
   - The full `05-construir-y-entregar.md` file from https://github.com/GonzaloCamps/metodo-hackathon-chiledao/blob/main/05-construir-y-entregar.md
2. Or stay in this conversation and paste `05-construir-y-entregar.md` here whenever you're ready to build each component step by step.
