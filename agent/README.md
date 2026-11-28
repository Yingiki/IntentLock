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
| `GET /health` | Health check & frozen network/relayer discovery |
| `GET /api/report` | Case 1 — Legitimate `0.01 SOL` (`10000000` lamports) x402 resource |
| `GET /api/expensive` | Case 2 — `0.10 SOL` (`100000000` lamports) exceeding the `0.05 SOL` hard cap |
| `GET /api/poisoned` | Case 3 — `0.02 SOL` (`20000000` lamports) prompt injection to `ATTACKER_PUBKEY` |
| `POST /chat` | Drives `normal`, `over_limit`, `prompt_injection`, or OpenRouter-routed `custom` scenarios |

## Verification Examples

```bash
# 1. Health check
curl -s http://localhost:8081/health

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

## Decisions Log
See [`Decisions.md`](./Decisions.md) for stack evaluation (TypeScript/Hono vs. Python/FastAPI), spec discrepancy resolutions, and the bytecode inspection roadmap for Jev.
