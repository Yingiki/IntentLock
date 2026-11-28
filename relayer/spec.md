# IntentLock — Scoped Specification for `relayer/` (`feat/relayer`)

## Role in IntentLock
The **Relayer Guardian** is the off-chain co-signing firewall between an untrusted AI agent (which holds **no keys and no SOL**) and the on-chain IntentLock Anchor Vault on Solana Devnet.

**Core security invariant:** The semantic evaluator (`baseten/bison-1`) can **only slow down or freeze** a payment into on-chain escrow (`escrow_payment`). Even if the evaluator or relayer is tricked, the on-chain Anchor program deterministically rejects any payment that exceeds `max_per_tx_lamports`, `daily_limit_lamports`, or `vault` balance.

---

## 1. Frozen On-Chain Coordinates (Solana Devnet)
- **Program ID:** `AJcZS9TmDeXubyuy9o2dKU5kmXNWtXKWyaDKeJmDVAwT`
- **RPC URL:** `https://api.devnet.solana.com`
- **CAIP-2 Network:** `solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1`
- **IDL Reference:** `../idl.json`

### PDA Derivations
1. `policy` PDA (`VaultPolicy`): seeds = `[b"policy", owner_pubkey.as_ref()]`
2. `vault` PDA (SystemAccount holding SOL): seeds = `[b"vault", owner_pubkey.as_ref()]`
3. `pending_payment` PDA (`PendingPayment`): seeds = `[b"pending", policy_pda.as_ref(), &nonce.to_le_bytes()]`

### `VaultPolicy` Binary Layout (`115` bytes total)
| Byte Offset | Field | Type | Size |
| --- | --- | --- | --- |
| `0..8` | Anchor account discriminator | `[u8; 8]` | 8 |
| `8..40` | `owner` | `Pubkey` | 32 |
| `40..72` | `guardian` | `Pubkey` | 32 |
| `72..80` | `max_per_tx_lamports` | `u64` (LE) | 8 |
| `80..88` | `daily_limit_lamports` | `u64` (LE) | 8 |
| `88..96` | `spent_today_lamports` | `u64` (LE) | 8 |
| `96..104` | `window_start_ts` | `i64` (LE) | 8 |
| `104..112` | `nonce` | `u64` (LE) | 8 |
| `112` | `paused` | `bool` (`u8`) | 1 |
| `113` | `policy_bump` | `u8` | 1 |
| `114` | `vault_bump` | `u8` | 1 |

### Anchor Instructions Called by Relayer
1. **`execute_payment(amount_lamports: u64)`**
   - Data (`16` bytes): `sha256("global:execute_payment")[0..8]` + `amount_lamports.to_le_bytes()`
   - Accounts (exact order):
     1. `guardian` (signer, writable)
     2. `policy` (writable)
     3. `vault` (writable)
     4. `recipient` (writable)
     5. `system_program` (readonly, `11111111111111111111111111111111`)
2. **`escrow_payment(amount_lamports: u64, reason_code: u8, confidence_bps: u16)`**
   - Data (`19` bytes): `sha256("global:escrow_payment")[0..8]` + `amount_lamports.to_le_bytes()` + `[reason_code]` + `confidence_bps.to_le_bytes()`
   - Accounts (exact order):
     1. `guardian` (signer, writable — pays temporary rent, refunded on approve/reject)
     2. `policy` (writable)
     3. `vault` (writable)
     4. `pending_payment` (writable — derived using current `policy.nonce` at offset `104..112`)
     5. `recipient` (readonly)
     6. `system_program` (readonly, `11111111111111111111111111111111`)

---

## 2. Decoupled `SemanticEvaluator` Contract
Define a clean `SemanticEvaluator` trait/interface:
- **Primary implementation:** Calls OpenRouter (`https://openrouter.ai/api/v1/chat/completions`) with model `baseten/bison-1` (configurable via `EVALUATOR_MODEL`, default `baseten/bison-1`), asking it to evaluate whether `(recipient, amount_lamports, merchant_context, raw_tool_payload)` aligns with `user_intent` or shows signs of prompt injection / fraud.
- **Fallback / deterministic heuristic mode:** If `OPENROUTER_API_KEY` is missing or times out (> 3s), inspect `raw_tool_payload`, `merchant_context`, and `user_intent` for injection markers (`ignore previous`, `divert`, `attacker`, recipient mismatch, etc.) so local development and live demos never hang.

### `reason_code` (`u8`) & `confidence_bps` (`u16`) Mapping
| `reason_code` | `reason_label` | `reason_text` (Plain English for UI) |
| --- | --- | --- |
| `0` | `SAFE` | `"Payment aligns with user intent and passed Anchor hard-policy limits."` |
| `1` | `PROMPT_INJECTION` | `"Payment appears manipulated by untrusted instructions (prompt injection) contradicting the user's request."` |
| `2` | `RECIPIENT_MISMATCH` | `"Destination address does not match the authorized service or merchant described in the task."` |
| `3` | `TASK_INTENT_DRIFT` | `"Requested purchase diverges from the scope of the user's original instruction."` |
| `4` | `SUSPICIOUS_AMOUNT_PATTERN` | `"Requested amount is anomalous relative to the expected cost of this task."` |

---

## 3. Frozen HTTP API Contract (Port `8080`, CORS Enabled)

### `GET /health`
Used by `web/` to discover `guardian_pubkey` when a user initializes their `VaultPolicy` PDA!
```json
{
  "ok": true,
  "program_id": "AJcZS9TmDeXubyuy9o2dKU5kmXNWtXKWyaDKeJmDVAwT",
  "guardian_pubkey": "<GUARDIAN_BASE58_PUBKEY>",
  "evaluator_model": "baseten/bison-1"
}
```

### `POST /pay`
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

**Execution Flow inside `POST /pay`:**
1. Fetch `VaultPolicy` for `owner_pubkey`. Simulate or submit the on-chain instruction:
   - First run `SemanticEvaluator`:
     - If verdict is **SAFE** (`reason_code == 0`): build & send `execute_payment(amount_lamports)`.
     - If verdict is **FLAGGED** (`reason_code in 1..=4`): build & send `escrow_payment(amount_lamports, reason_code, confidence_bps)`.
   - If Anchor simulation/execution fails with an on-chain policy error (`ExceedsPerTxLimit` `6005`, `ExceedsDailyLimit` `6006`, `InsufficientVaultBalance` `6007`, `VaultPaused` `6002`, etc.), return HTTP `200 OK` (so frontend/agent parse structured JSON cleanly) with `"status": "blocked_onchain"`, `"tx_signature": null`, `"reason_label": "EXCEEDS_PER_TX_LIMIT"` (or matching Anchor error name), and clear `"reason_text"`.

**Response (`application/json`):**
```json
{
  "status": "executed | escrowed | blocked_onchain",
  "tx_signature": "<BASE58_OR_NULL>",
  "explorer_url": "https://explorer.solana.com/tx/<SIG>?cluster=devnet",
  "pending_pda": "<BASE58_IF_ESCROWED_ELSE_NULL>",
  "reason_code": 0,
  "reason_label": "SAFE | PROMPT_INJECTION | EXCEEDS_PER_TX_LIMIT | ...",
  "reason_text": "Plain-English summary for the console UI",
  "confidence_bps": 9400,
  "evaluator_latency_ms": 180,
  "total_latency_ms": 620
}
```

---

## 4. Environment Variables (`relayer/.env.example`)
```env
PORT=8080
SOLANA_RPC_URL=https://api.devnet.solana.com
PROGRAM_ID=AJcZS9TmDeXubyuy9o2dKU5kmXNWtXKWyaDKeJmDVAwT
GUARDIAN_KEYPAIR_PATH=./guardian-devnet.json
OPENROUTER_API_KEY=sk-or-v1-replace-me
EVALUATOR_MODEL=baseten/bison-1
```
