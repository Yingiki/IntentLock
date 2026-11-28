# AGENTS.md — `relayer/` Workspace Rules (Branch: `feat/relayer`)

## 1. Strict Folder Isolation (Zero Merge Conflicts)
- **ONLY create, edit, or delete files inside `relayer/`.**
- **DO NOT** modify root files (`README.md`, `idl.json`, `ProgramID.md`, `programs/`, `programa/`) or sibling workspaces (`agent/`, `web/`).
- Read shared context from `../ProgramID.md`, `../idl.json`, `./spec.md`, and `./branch_relayer.md`.

## 2. On-Chain Status (Already Deployed!)
- The Solana Anchor program is **already compiled, deployed, and verified on Devnet** at:
  `AJcZS9TmDeXubyuy9o2dKU5kmXNWtXKWyaDKeJmDVAwT`
- **Do NOT** rewrite or redeploy `lib.rs` in Solana Playground. Your job on this branch is exclusively building the **Relayer Guardian HTTP service** inside `relayer/`.

## 3. Tech Stack & 30-Minute Fallback Rule
- **Primary stack:** Rust (`axum`, `tokio`, `tower-http` with permissive CORS, `reqwest`, `serde`, `serde_json`, `solana-client`, `solana-sdk`, `borsh`, `sha2`).
- **Avoid `anchor-client` crate conflicts:** Build the 8-byte Anchor instruction discriminators directly via `sha256("global:<snake_case_ix_name>")[0..8]` and serialize arguments in little-endian / Borsh format (exact byte layout is in `./spec.md`).
- **30-minute fallback rule:** If Rust Solana crate versions stall compilation for more than two attempts / 30 minutes, switch cleanly inside `relayer/` to Node.js + TypeScript (`hono` + `@solana/web3.js` + `"@coral-xyz/anchor": "0.29.0"` exact, without `^`), preserving the **exact same port (`8080`) and JSON HTTP contract**.

## 4. Security & Secrets
- Store configuration in `relayer/.env` (never committed) and provide a tracked `relayer/.env.example`.
- **NEVER** commit `guardian*.json`, `*keypair*.json`, or `OPENROUTER_API_KEY`.
- Support loading the Guardian keypair from either `GUARDIAN_KEYPAIR_PATH` (local JSON file outside git) or `GUARDIAN_SECRET_KEY_BASE58` / JSON array env var (for Railway/Render/Fly.io deployment).

## 5. Required Verification Before Merging
1. `GET http://localhost:8080/health` returns `200 OK` with `program_id` and `guardian_pubkey`.
2. `POST http://localhost:8080/pay` handles all 3 IntentLock outcomes (`executed`, `blocked_onchain`, `escrowed`) with CORS headers enabled for `http://localhost:5173` and `*.vercel.app`.
