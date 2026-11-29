# AGENTS.md — `relayer/` Module Rules

## 1. Scope & Shared Context
- When working on `feat/relayer`, only modify files inside `relayer/`.
- Read shared coordinates and wire schemas from `../ProgramID.md`, `../idl.json`, `./spec.md`, and `./README.md`.

## 2. On-Chain Program (Frozen on Devnet)
- Program ID: `AJcZS9TmDeXubyuy9o2dKU5kmXNWtXKWyaDKeJmDVAwT` (do **not** modify `lib.rs` or `idl.json`).
- Build 8-byte Anchor discriminators directly via `sha256("<namespace>:<name>")[0..8]` and serialize arguments in little-endian format (avoid `anchor-client` crate version conflicts).

## 3. Tech Stack & Endpoints (`PORT=8080`)
- Rust (`axum`, `tokio`, `tower-http` permissive CORS, `reqwest` with `rustls-tls`, `serde`, `solana-sdk`, `borsh`, `sha2`).
- Core endpoints: `GET /health`, `GET /policy/{owner_pubkey}`, `POST /pay`, `POST /approve`, `POST /reject`, `GET /events`, `GET /metrics`.
- `BisonSemanticEvaluator` routes `*bison*` models to OpenRouter's calibrated Decisions API (`https://openrouter.ai/api/alpha/decisions`) with deterministic anti-obfuscation fallback.

## 4. Security & Secrets
- Store local secrets in `relayer/.env` (never committed) and keep `relayer/.env.example` up to date.
- **NEVER** commit `guardian*.json`, `intentlock-*.json`, `*keypair*.json`, or `OPENROUTER_API_KEY`.
- Keypairs load from `GUARDIAN_SECRET_KEY_BASE58` / `GUARDIAN_KEYPAIR_PATH` and optional `DEMO_OWNER_SECRET_KEY_BASE58` / `DEMO_OWNER_KEYPAIR_PATH` (defaulting to the Guardian keypair if unset).
