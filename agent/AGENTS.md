# AGENTS.md — `agent/` Workspace Rules (Branch: `feat/agent`)

## 1. Strict Folder Isolation (Zero Merge Conflicts)
- **ONLY create, edit, or delete files inside `agent/`.**
- **DO NOT** modify root files (`README.md`, `idl.json`, `ProgramID.md`, `programs/`, `programa/`) or sibling workspaces (`relayer/`, `web/`).
- Read shared context from `../ProgramID.md`, `./spec.md`, and `./branch_agent.md`.

## 2. Role & Zero-Key Invariant
- **The AI agent NEVER holds private keys or SOL.** It only discovers HTTP `402 Payment Required` paywalls, forwards payment requests to the Relayer Guardian (`POST ${RELAYER_URL}/pay`), and retries with `PAYMENT-SIGNATURE` when settled.
- The Solana Anchor program is **already deployed on Devnet** at `AJcZS9TmDeXubyuy9o2dKU5kmXNWtXKWyaDKeJmDVAwT`. Do **NOT** rewrite or redeploy `lib.rs`.

## 3. Tech Stack & Port
- **Recommended stack:** TypeScript (Node.js + `hono` or `express`) **or** Python (`fastapi` + `uvicorn` + `httpx`) — keep dependencies minimal so deployment to Render / Railway / Fly.io takes under 2 minutes.
- **Default local port:** `8081` (`http://localhost:8081`), with **CORS enabled** for `http://localhost:5173` and `*.vercel.app`.
- **Standalone development mode:** Include a fallback (`MOCK_RELAYER_FALLBACK=true` when `RELAYER_URL` is unreachable locally) so `agent/` can be built and tested end-to-end before `feat/relayer` is merged.

## 4. Secrets & Configuration
- Put secrets in `agent/.env` (ignored by git) and commit `agent/.env.example`.
- Never commit API keys or wallet files.

## 5. Required Verification Before Merging
1. `GET http://localhost:8081/health` returns `200 OK`.
2. `GET http://localhost:8081/api/report` without `PAYMENT-SIGNATURE` returns HTTP `402` with a valid Base64 `PAYMENT-REQUIRED` v2 header (`solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1`).
3. `POST http://localhost:8081/chat` drives all 3 scenarios (`normal`, `over_limit`, `prompt_injection`) and returns the frozen JSON trace expected by `web/`.
