# AGENTS.md — `agent/` Module Rules

## 1. Scope & Shared Context
- When working on `feat/agent`, only modify files inside `agent/`.
- Read shared coordinates and wire schemas from `../ProgramID.md`, `./spec.md`, `./README.md`, and `./Decisions.md`.

## 2. Zero-Key Security Invariant
- **The AI agent NEVER holds private keys or SOL.** It discovers HTTP `402 Payment Required` paywalls, forwards payment requests to the Relayer Guardian (`POST ${RELAYER_URL}/pay`), and retries with Base64 `PAYMENT-SIGNATURE` when settled.
- The Solana Anchor program is frozen on Devnet at `AJcZS9TmDeXubyuy9o2dKU5kmXNWtXKWyaDKeJmDVAwT`.

## 3. Tech Stack & Endpoints (`PORT=8081`)
- TypeScript + Hono (compatible with both Bun and Node.js 20+), CORS enabled for `http://localhost:5173`, `*.vercel.app`, and configured `ALLOWED_ORIGINS`.
- Core endpoints: `GET /`, `GET /health`, `GET /ready`, `GET /api/catalog`, `GET /api/report`, `GET /api/expensive`, `GET /api/poisoned`, and `POST /chat`.
- Supports `STRICT_TX_VERIFICATION=true` (verifying on-chain Vault/recipient lamport deltas + replay protection) and fail-closed `MOCK_RELAYER_FALLBACK=false` in production.

## 4. Secrets & Configuration
- Store local secrets in `agent/.env` (ignored by git) and keep `agent/.env.example` up to date. Never commit API keys or wallet files.
