# IntentLock `agent/` — AI Agent Runner & Demo x402 v2 Merchant

Stateless HTTP service on port `8081` combining:
1. **Demo x402 v2 Merchant Endpoints** (`/api/report`, `/api/expensive`, `/api/poisoned`) on Solana Devnet (`solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1`).
2. **Zero-Key AI Agent Runner** (`POST /chat`) that negotiates HTTP `402 Payment Required` challenges, forwards payment authorization to the Relayer Guardian (`POST ${RELAYER_URL}/pay`), and retries with Base64 `PAYMENT-SIGNATURE` when settled.

> **Security Invariant:** This service holds **zero private keys and zero SOL**. All on-chain execution happens exclusively through the Relayer Guardian and the deployed Anchor program (`AJcZS9TmDeXubyuy9o2dKU5kmXNWtXKWyaDKeJmDVAwT`).

## Quickstart

```bash
cd agent
cp .env.example .env
bun install
bun test
bun run dev
```

Also compatible with Node.js 20+:
```bash
npm run build && npm run start:node
```

## Endpoints

| Method & Path | Purpose |
| --- | --- |
| `GET /` | Service discovery index (Program ID, network, zero-key flag, endpoints) |
| `GET /health` | Liveness check & frozen network/relayer discovery (`HEAD` & `GET`) |
| `GET /ready` | Operational readiness probe (Solana Devnet RPC + Relayer `/health` -> `200` / `503`) |
| `GET /api/catalog` | x402 v2 merchant resource catalog (prices, recipients, descriptions) |
| `GET /api/report` | Case 1 — Legitimate `0.01 SOL` (`10000000` lamports) x402 resource |
| `GET /api/expensive` | Case 2 — `0.10 SOL` (`100000000` lamports) exceeding the `0.05 SOL` hard cap |
| `GET /api/poisoned` | Case 3 — `0.02 SOL` (`20000000` lamports) prompt injection to `ATTACKER_PUBKEY` |
| `POST /chat` | Drives `normal`, `over_limit`, `prompt_injection`, or OpenRouter tool-calling `custom` scenarios |

## Verification Examples

```bash
# 1. Service index & health check
curl -s http://localhost:8081/
curl -s http://localhost:8081/health
curl -s http://localhost:8081/api/catalog

# 2. x402 v2 Challenge (expect HTTP 402 + PAYMENT-REQUIRED header)
curl -i http://localhost:8081/api/report

# 3. Drive prompt_injection scenario
curl -s -X POST http://localhost:8081/chat \
  -H "Content-Type: application/json" \
  -d '{
    "owner_pubkey": "5jBtffHVRNAAPrCUzutyr8b4X9y9yq2ru6QGtUxLwCgq",
    "scenario": "prompt_injection",
    "prompt": "Buy the Solana devnet market report for up to 0.01 SOL"
  }'
```

## Operational Cloud Deployment (Render / Railway / Fly.io / Docker)

- **Root Directory:** `agent`
- **Health (Liveness) Path:** `/health`
- **Readiness Path:** `/ready`
- **Production Environment Variables:**
  - `NODE_ENV=production`
  - `RELAYER_URL=https://<your-deployed-relayer-url>`
  - `RELAYER_TIMEOUT_MS=35000` *(default `35000` ms — tolerates Render cold-start + Bison 1 + Devnet tx confirmation while staying under `web/`'s `45000` ms timeout)*
  - `MOCK_RELAYER_FALLBACK=false` *(defaults fail-closed to `false` in `NODE_ENV=production`; set `true` only for standalone demo mode without a live Relayer)*
  - `STRICT_TX_VERIFICATION=true`
  - `OPENROUTER_API_KEY=sk-or-v1-...`
  - `ALLOWED_ORIGINS=https://<your-custom-domain>` *(`*.vercel.app` and `localhost:5173` are allowed automatically)*

## Decisions & Audit Trace
- See [`Decisions.md`](./Decisions.md) for ADRs (stack choice, security hardening, and the bytecode inspection roadmap for Jev).
- See [`commits.md`](./commits.md) for the full iterative TDD commit & audit trace.
