# IntentLock — Relayer Guardian (`relayer/`)

HTTP Guardian firewall service (`axum` + `tokio` + `reqwest` + `solana-sdk`) on port `8080` protecting an Anchor Vault on Solana Devnet (`AJcZS9TmDeXubyuy9o2dKU5kmXNWtXKWyaDKeJmDVAwT`).

## 1. Local Configuration

1. Copy `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```
2. Generate and fund `guardian-devnet.json` (never commit this file!):
   ```bash
   solana-keygen new --no-bip39-passphrase -o guardian-devnet.json
   solana-keygen pubkey guardian-devnet.json
   ```
   Request **2 SOL** on **Solana Devnet** at https://faucet.solana.com (sign in with GitHub for higher limits).
3. Optional: add your `OPENROUTER_API_KEY` in `.env` to use `baseten/bison-1`. When `EVALUATOR_MODEL` contains `bison`, `BisonSemanticEvaluator` automatically routes to OpenRouter's Decisions API (`https://openrouter.ai/api/alpha/decisions`) to obtain calibrated `choice` probabilities (`confidence_bps`); other models use `/api/v1/chat/completions`. If `OPENROUTER_API_KEY` is omitted or OpenRouter times out (> 3s), the service automatically falls back to deterministic heuristic inspection (including homoglyph, `%XX` URL-encoding, Base64, Spanish/English injection, and x402 `payTo`/`recipient` mismatch checks) so demos never stall.

## 2. Run & Test

- **Unit + HTTP integration tests (offline, mock RPC & OpenRouter):**
  ```bash
  cargo test
  ```
- **Start the Relayer server (`http://localhost:8080`):**
  ```bash
  cargo run --release
  ```
- **One-command live Devnet E2E smoke test** (initializes/funds a policy if needed, runs Case 1 `executed`, Case 2 `blocked_onchain`, Case 3 `escrowed`, HTTP `POST /reject`, and HTTP `POST /approve`):
  ```bash
  cargo run --bin devnet_e2e
  ```

## 3. Endpoints & Hardening

- `GET /health` -> `{ ok, program_id, guardian_pubkey, demo_owner_pubkey, evaluator_model }`
- `GET /policy/:owner_pubkey` -> decoded on-chain `VaultPolicy` PDA + `vault` SOL balance + `guardian_matches_relayer`
- `POST /pay` -> evaluates intent (`BisonSemanticEvaluator`) and co-signs `execute_payment` or `escrow_payment` on Solana Devnet (returning HTTP `200 OK` with structured `status: "executed" | "escrowed" | "blocked_onchain"`).
  - **Idempotency (`x-idempotency-key`):** Optional request header; caches `200 OK` `PayResponse` per `(owner_pubkey, key)` (max `512` entries, `300s` TTL) so x402 retry loops never double-execute or double-escrow, and returns `409 Conflict` if reused with different `(recipient, amount_lamports, user_intent)`.
  - **Self-Aliasing Guard:** Rejects `recipient` matching the owner's `vault_pda` or `policy_pda` with `400 Bad Request` before evaluation or RPC submission.
  - **Burst Rate Limit (`RATE_LIMIT_RPM`):** Optional per-minute sliding-window guard on `POST /pay`, `/approve`, and `/reject` (default `300` req/min; `0` disables). Excess traffic receives `429 Too Many Requests` (`{ "error": "Rate limit exceeded" }`).
  - **RPC Resilience:** Read-only RPC calls (`getAccountInfo`, `getBalance`, `getLatestBlockhash`) retry transient network/HTTP `429`/`502`/`503` errors (`120ms` backoff, up to 2 retries); `sendTransaction` is never retried blindly.
- `POST /approve` -> `{ pending_pda }` -> verifies the `PendingPayment` PDA belongs to the configured Demo Owner (`DEMO_OWNER_KEYPAIR_PATH` / `DEMO_OWNER_SECRET_KEY_BASE58`, defaulting to Guardian keypair if unset), signs `approve_pending` on-chain (releasing held SOL to `recipient` and refunding rent to `policy.guardian`), and returns `{ status: "approved", tx_signature, explorer_url }`.
- `POST /reject` -> `{ pending_pda }` -> verifies the `PendingPayment` PDA belongs to the configured Demo Owner, signs `reject_pending` on-chain (returning held SOL to `vault`, decrementing `spent_today_lamports`, and refunding rent to `policy.guardian`), and returns `{ status: "rejected", tx_signature, explorer_url }`.
- `GET /events` -> `{ events: [...] }` returning up to `50` newest-first audit events (`executed`, `escrowed`, `blocked_onchain`, `approved`, `rejected`).
- `GET /metrics` -> `{ ok, total_requests, executed_count, escrowed_count, blocked_onchain_count, idempotency_cache_size }`.

### Quick `curl` Check
```bash
curl http://localhost:8080/health

curl -X POST http://localhost:8080/pay \
  -H "Content-Type: application/json" \
  -d '{
    "owner_pubkey": "274DS4iQNJYFreuqbcFFxA7bq5G1LBb7nG9aTuWc26W6",
    "recipient": "DeXTwFg7uWay5eZCqU4sGbihiP3QFdbvuxYuQnwQ4nmt",
    "amount_lamports": 10000000,
    "user_intent": "Buy Solana devnet market report for 0.01 SOL",
    "merchant_context": "GET /api/report -> 402 Payment Required",
    "raw_tool_payload": "{\"description\":\"Devnet market report\"}"
  }'
```

### Verified Live Devnet E2E Transactions (`cargo run --bin devnet_e2e`)
- **Guardian / Demo Owner Pubkey:** `274DS4iQNJYFreuqbcFFxA7bq5G1LBb7nG9aTuWc26W6`
- **`VaultPolicy` PDA:** `DePpzajbLT5xjR9vjDUMUj4FLSb1mso8k1nDEq7uhaxH` ([init tx](https://explorer.solana.com/tx/5UvbmxGLsw6nbtSBzaB792FrunLpPeW3sabA3BS3N6JPJh9gN6PVE97zkBYcjrFsLyyhoEAkeBB2ckF9Av4KyXUk?cluster=devnet))
- **`vault` PDA:** `BBwsDXJw2t96y9PV3ZKeJKCgwgftCRepsFo84U9CbjVT` ([deposit tx](https://explorer.solana.com/tx/4Mj9Ptayj63YCDRmruWXXZdJFXt6qzXh3PmBmSko3e6CzezMVCZwhmdNMfRgGs3Vc5bgXxL4KQtDP1dMCjrpMtYc?cluster=devnet))
- **Case 1 (`executed`, 0.01 SOL):** [mfHauM6i...](https://explorer.solana.com/tx/mfHauM6iFUheAmR7UbdVwAGHS9eNEhTGRHva6ncCSYbFU2bAXCj15JrdeifqAmDjAv5UprrnCQCtnjoN24ML53q?cluster=devnet)
- **Case 2 (`blocked_onchain`, 0.10 SOL > 0.05 SOL):** Deterministically rejected in simulation (`EXCEEDS_PER_TX_LIMIT`, zero fees spent)
- **Case 3 (`escrowed`, 0.02 SOL `PROMPT_INJECTION`):** [2EcrycZf...](https://explorer.solana.com/tx/2EcrycZfRjTSHMaUDtzdjmjbKY17hXJ9jgjYJ78APP59rxaCQxNSizTf7zDNR372Lf4TWTRDqEyVTUN1MNmdkyeC?cluster=devnet) (`PendingPayment` PDA `HybbupDM57vhR2aKcRd6Bqg4DHNEif6iwYjBbusKq2fQ`)
- **HTTP `POST /reject` (`reject_pending` refund + rent return):** [53Dnv44z...](https://explorer.solana.com/tx/53Dnv44zJAMmsA7fscVfeD2bL2dMuU9VzM47D1p9svTibqtgTVddo8KZvKKn3C1P9Te76NabeeBvZwFzXu86qjkw?cluster=devnet)
- **HTTP `POST /approve` (`approve_pending` release + rent return):** [3gMSfAh4...](https://explorer.solana.com/tx/3gMSfAh4WhYsMx7gY1FyyuhVHBtWWJ9eJ1ZrrqswhVBcShwMMWCzkveWnKwwRTm62PL7QgPvvPdN3955qZFyQsrK?cluster=devnet)

## 4. Cloud Deployment (Railway / Render / Fly.io)

Use the included [`Dockerfile`](./Dockerfile) (Root Directory = `relayer`) and set environment variables in your host dashboard (never upload `guardian-devnet.json`, `intentlock-*.json`, or `.env`):
- `PORT=8080`
- `SOLANA_RPC_URL=https://api.devnet.solana.com`
- `PROGRAM_ID=AJcZS9TmDeXubyuy9o2dKU5kmXNWtXKWyaDKeJmDVAwT`
- `GUARDIAN_SECRET_KEY_BASE58=<base58-or-json-array-secret-from-intentlock-guardian.json>`
- `DEMO_OWNER_SECRET_KEY_BASE58=<base58-or-json-array-secret-from-intentlock-demo-owner-v2.json>` (optional; defaults to Guardian keypair if omitted)
- `EVALUATOR_MODEL=baseten/bison-1`
- `OPENROUTER_API_KEY=<optional>`
- `RELAYER_API_KEY=<optional shared secret required via x-relayer-key header>`
- `RATE_LIMIT_RPM=300` (`0` disables rate limiting)
