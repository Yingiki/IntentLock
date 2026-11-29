# IntentLock `agent/` — Audit & Commit Trace (`commits.md`)

> Full, iterative trace of every commit on the `feat/agent` branch, from the initial audit (Iteration 0) through each TDD fix-and-hardening cycle, until every spec requirement was covered with no ambiguities or gaps.

---

## Iteration 0 — Initial Base Implementation (Audited)

### `7e222ae` — `chore(agent): scaffold TypeScript Hono workspace and log ADR decisions`
- **Added:** TypeScript project setup (`package.json`, `tsconfig.json`, `bun.lock`, `.gitignore`, `.env.example`) inside `agent/`, and `agent/Decisions.md` with the TypeScript (`Hono` + Bun/Node) vs. Python (`FastAPI`) comparison, the resolution of the initial discrepancies, and the dedicated section on Jev and Solana on-chain bytecode.
- **Audit result:** Solid isolation and minimal dependencies. A later audit found that `loadConfig()` should not mutate `process.env` when given a custom `env` object, and should validate pubkeys at startup (fixed in Iteration 3).

### `980b7d5` — `test(agent): add TDD test suites for x402, Solana Devnet, merchant, relayer, router, and chat E2E`
- **Added:** 6 initial automated suites (`x402`, `solana`, `merchant`, `relayer-client`, `router`, `chat-e2e`), written red-first (TDD), covering Base64 headers, PDAs, live Devnet RPC, a mock HTTP Relayer, routing, and end-to-end `POST /chat` flows.
- **Audit result:** Good coverage of the happy path and basic errors. Missing: negative CORS tests, signature anti-replay, on-chain recipient/amount verification via `getTransaction`, `4xx` errors from a live Relayer, and semantic `reason_code` 2–4 (added in Iterations 1–3).

### `2e49613` — `feat(agent): implement x402 v2 header codec and read-only Solana Devnet verifier`
- **Added:** `src/config.ts`, `src/x402.ts` and `src/solana.ts` with Zod schemas for `PAYMENT-REQUIRED` / `PAYMENT-SIGNATURE` / `PAYMENT-RESPONSE`, canonical PDA derivation (`policy`, `vault`, `pending`) with no private keys, and verification against Devnet RPC.
- **Audit result (gaps found):**
  1. `verifyPaymentSignature` only checked `getSignatureStatuses` (that the tx exists) without confirming via `getTransaction` that the `recipient` actually received `>= amountLamports`.
  2. `PaymentRequiredSchema` and `PaymentSignatureSchema` did not validate real base58 `PublicKey` format or safe integer bounds for `amountLamports`.

### `7509fcb` — `feat(agent): implement demo x402 v2 merchant endpoints, health check, and CORS`
- **Added:** `src/merchant.ts` (`/api/report`, `/api/expensive`, `/api/poisoned`) and the base of `src/app.ts` (`GET /health` + CORS middleware exposing `PAYMENT-REQUIRED` and `PAYMENT-RESPONSE`).
- **Audit result (gaps found):**
  1. No anti-replay protection: one valid `txSignature` could be reused indefinitely, or even on a more expensive endpoint (`/api/expensive`).
  2. Missing discovery endpoints (`GET /`, `GET /api/catalog`), uniform JSON handlers for `404`/`500`, and `X-Request-Id` tracing.

### `7152431` — `feat(agent): implement Relayer Guardian HTTP client, fallback mode, and OpenRouter prompt router`
- **Added:** `src/relayer-client.ts` (exact `POST ${RELAYER_URL}/pay` contract + `MOCK_RELAYER_FALLBACK`) and `src/router.ts` (deterministic presets + OpenRouter for `custom`).
- **Audit result (gaps found):**
  1. **Critical integration bug:** an HTTP `4xx` from a **live** Relayer (e.g. an uninitialized `VaultPolicy`) raised `RelayerUnavailableError` and, with `MOCK_RELAYER_FALLBACK=true`, was silently replaced by a fake simulated `executed`.
  2. Fallback mode only simulated `reason_code` `0` and `1`, leaving out `2` (`RECIPIENT_MISMATCH`), `3` (`TASK_INTENT_DRIFT`) and `4` (`SUSPICIOUS_AMOUNT_PATTERN`), and `pending_pda` always used `nonce = 0n`.
  3. `src/router.ts` used plain JSON classification instead of OpenRouter's native *function/tool calling* (`fetch_x402_resource`).

### `b7d9f75` — `feat(agent): wire POST /chat x402 agent loop, dual Bun/Node entrypoint, and deployment docs`
- **Added:** The full `POST /chat` flow in `src/app.ts`, a dual Bun/Node entrypoint in `src/index.ts`, a `Dockerfile` and `agent/README.md`.
- **Audit result (gaps found):**
  1. `POST /chat` decoded `PAYMENT-RESPONSE` but did not check `settled === true` or that `txSignature` matched the signature executed by the Relayer.
  2. `scenario: "custom"` accepted an empty `prompt` instead of returning `400`.
  3. The `Dockerfile` had no `HEALTHCHECK`.

### `7b7254e` — `docs(agent): record ADR-004 dual Bun/Node runtime decision and verification results`
- **Added:** A record in `agent/Decisions.md` of the dual Bun/Node compatibility in `src/index.ts`, plus the results of the 36 tests and smoke tests on port `8081`.
- **Audit result:** Clear documentation; to be extended with ADR-005, ADR-006 and ADR-007 as the fix iterations run.

---

## Iteration 1 — Payment Security, x402 Integrity and Relayer Error Separation

### `8bb8ba6` — `test(agent): [iter-1] add commits.md audit baseline and TDD security tests for replay, transfer delta, and live 4xx`
- **Added:** `agent/commits.md` with the Iteration 0 audit, and red-first TDD tests for:
  1. Strict base58 pubkey validation and safe integer bounds in the `PAYMENT-REQUIRED` and `PAYMENT-SIGNATURE` headers.
  2. Real Devnet verification of the recipient's balance delta (`postBalances[i] - preBalances[i] >= expectedAmountLamports`), rejecting underpayments or the wrong recipient.
  3. Anti-replay protection (same endpoint and *cross-endpoint*, so a `0.01 SOL` signature cannot unlock the `0.10 SOL` `/api/expensive`).
  4. Strict propagation of HTTP `4xx` rejections from a live Relayer, without masking them with `MOCK_RELAYER_FALLBACK`.

### `582ab4f` — `fix(agent): [iter-1] enforce strict x402 validation, Devnet transfer-delta check, and replay guard`
- **Added:**
  - `src/x402.ts`: `PaymentRequiredSchema` and `PaymentSignatureSchema` now validate real Solana public keys (`new PublicKey(...)`) and that `amountLamports` is a positive integer within `Number.MAX_SAFE_INTEGER`.
  - `src/solana.ts`: `verifyPaymentSignature` now calls `getTransaction` (`jsonParsed`, `maxSupportedTransactionVersion: 0`) after `getSignatureStatuses`, checking `meta.err === null` and that the recipient received `>= expectedAmountLamports` (controlled by `STRICT_TX_VERIFICATION`, on by default in `src/config.ts`).
  - `src/merchant.ts`: A new bounded in-memory `SignatureReplayGuard` (LRU of up to 10,000 signatures) marks each redeemed `txSignature` and rejects duplicate or *cross-endpoint* retries with HTTP `402` (`payment_signature_already_used`).
- **Verification:** 24/24 tests passing (121 assertions), including a live Devnet RPC query confirming exactly `+10,000,000` lamports for `2yrKmqeH7iGBZr9NC79Ain1xSDde4i2s9WE2AmeoVybV` and rejecting a larger amount or a different recipient.

### `fe60fca` — `fix(agent): [iter-1] separate live Relayer 4xx rejections from unreachable fallback and verify PAYMENT-RESPONSE`
- **Added:**
  - `src/relayer-client.ts`: New `RelayerRejectedError` (HTTP `4xx` from a reachable Relayer), separate from `RelayerUnavailableError` (unreachable network / timeout / `5xx`). `MOCK_RELAYER_FALLBACK=true` now **only** applies when the Relayer does not respond, avoiding false positives while integrating with `feat/relayer`.
  - `src/app.ts`: `POST /chat` surfaces `RelayerRejectedError` as a structured HTTP `422` (`{ error: "relayer_rejected", relayer_status, message, detail }`) and explicitly checks that the merchant's `PAYMENT-RESPONSE` header confirms `settled === true` and `txSignature === relayer_result.tx_signature`.
- **Verification:** 40/40 tests passing (215 assertions) and a clean `tsc --noEmit`.

---

## Iteration 2 — Native OpenRouter Tool Calling, `custom` Validation and Full Semantic Coverage (`reason_code` 0–4)

### `9ebe32a` — `test(agent): [iter-2] log iter-1 audit trail and add TDD tests for tool calling, custom prompt validation, and reason_code 0-4`
- **Added:** The Iteration 1 audit trail in `agent/commits.md` + ADR-005 in `agent/Decisions.md`, and red-first TDD tests for:
  1. Native *tool calling* (`fetch_x402_resource`) against OpenRouter in `tests/router.test.ts` (keeping backward compatibility with JSON answers in `message.content`).
  2. An HTTP `400` rejection when `scenario === "custom"` sends an empty or whitespace-only `prompt`, in `tests/chat-e2e.test.ts`.
  3. Full fallback coverage of `reason_code = 2` (`RECIPIENT_MISMATCH`), `3` (`TASK_INTENT_DRIFT`) and `4` (`SUSPICIOUS_AMOUNT_PATTERN`), with per-owner monotonic nonces producing distinct `PendingPayment` PDAs.

### `62da2f9` — `feat(agent): [iter-2] implement OpenRouter tool calling, strict custom prompt validation, and full reason_code 0-4 fallback`
- **Added:**
  - `src/router.ts`: The OpenRouter call now sends the `fetch_x402_resource` tool definition (`tools` + `tool_choice`), parses `message.tool_calls[0].function.arguments`, safely falls back to JSON in `message.content` and, as a last resort, to the deterministic heuristic router.
  - `src/app.ts`: `ChatRequestSchema` uses `.superRefine(...)` to require a non-empty `prompt` when `scenario === "custom"`.
  - `src/relayer-client.ts`: The fallback simulator now implements the 5 frozen semantic codes from `relayer/spec.md` (`0..=4`) with the exact English texts, and a per-`owner_pubkey` monotonic counter (`fallbackOwnerNonces`) to derive realistic `PendingPayment` PDAs across consecutive runs.
- **Verification:** 42/42 tests passing (232 assertions), including a live *tool calling* request against OpenRouter, and a clean `tsc --noEmit`.

---

## Iteration 3 — Production Hardening, Fail-Fast Configuration, Discovery and Negative CORS

### `9f5f84c` — `test(agent): [iter-3] log iter-2 audit trail and add TDD production hardening tests`
- **Added:** The Iteration 2 record in `agent/commits.md` + ADR-006 in `agent/Decisions.md`, and a new red-first TDD suite, `agent/tests/hardening.test.ts`, covering:
  1. Pure isolation of `loadConfig(customEnv)` from `process.env` / `.env`, and *fail-fast* validation of `MERCHANT_PUBKEY` and `ATTACKER_PUBKEY`.
  2. Discovery endpoints `GET /` (for Render/Railway/Fly.io health probes and judges) and `GET /api/catalog` (x402 v2 resource catalog).
  3. `X-Request-Id` tracing (generated, or echoed from the client) and structured JSON responses for `404` / `500`.
  4. Negative CORS tests rejecting malicious origins (`https://evil-phishing.example`, `https://intentlock.vercel.app.attacker.com`, `http://intentlock.vercel.app`).

### `658a6cc` — `feat(agent): [iter-3] add fail-fast config, discovery endpoints, structured JSON errors, X-Request-Id, and graceful shutdown`
- **Added:**
  - `src/config.ts`: `dotenv.config()` now runs only when `customEnv === undefined`, and `assertValidPubkey` fails fast at startup if `MERCHANT_PUBKEY` or `ATTACKER_PUBKEY` are not valid base58 Solana keys.
  - `src/app.ts`: New `X-Request-Id` middleware (also listed in `Access-Control-Expose-Headers`), `GET /`, `GET /api/catalog`, `app.notFound()` (structured JSON `404`) and `app.onError()` (JSON `500` without leaking stack traces).
  - `src/index.ts`: Graceful shutdown on `SIGINT` and `SIGTERM`, on both Bun and Node.js.
  - `Dockerfile`, `.env.example`, `README.md`: A Docker `HEALTHCHECK`, the documented `STRICT_TX_VERIFICATION=true` variable, and updated endpoints and links to `Decisions.md` and `commits.md`.
- **Verification:** 47/47 tests passing (264 assertions across 7 suites), clean `tsc --noEmit` + `tsc`, and live smoke tests on port `8081` (`GET /`, `GET /api/catalog`, JSON `404` + `X-Request-Id`, `POST /chat` `custom` with real OpenRouter, and a clean `SIGTERM` shutdown).

---

## Iteration 4 — Validation and Hardening for Production Deployment

### `cbd0632` — `test(agent): [iter-4] add operational deployment readiness TDD suite`
- **Added:** A new red-first TDD suite, `agent/tests/operational.test.ts`, validating real production requirements (Render, Railway, Fly.io, Cloud Run, Kubernetes):
  1. *Fail-closed* behavior under `NODE_ENV=production` (`MOCK_RELAYER_FALLBACK` defaults to `false` unless explicitly enabled).
  2. *Fail-fast* URL scheme validation (`http:`/`https:`) for `SOLANA_RPC_URL`, `RELAYER_URL` and `MERCHANT_BASE_URL`, and a `PORT` range check (`1..65535`).
  3. A readiness probe, `GET /ready`, distinguishing `ready` (`200`), `degraded_fallback` (`200`) and `unready` (`503`) based on Solana RPC and Relayer health.
  4. `HEAD /health` and `HEAD /` support for load balancers and uptime monitors.
  5. Security headers (`nosniff`, `DENY`, `no-referrer`) and no intermediate caching of x402 paywalls (`Cache-Control: no-store`, `Vary: PAYMENT-SIGNATURE`).
  6. Abuse protection on `POST /chat`: body size limit (`413`), maximum `prompt` length (`400`) and per-IP *rate limiting* (`429` + `Retry-After`).
  7. Container hygiene: a `.dockerignore` excluding secrets, and running unprivileged (`USER bun`) in the `Dockerfile`.

### `ba7801a` — `feat(agent): [iter-4] implement fail-closed production config, /ready probe, security/cache headers, and rate/payload limits`
- **Added:**
  - `src/config.ts`: New `nodeEnv`, `maxBodyBytes` (default `16384`) and `rateLimitRpm` (default `60`), strict HTTP/HTTPS URL and positive-integer validation, and an automatic *fail-closed* posture when `NODE_ENV=production`.
  - `src/app.ts` & `src/merchant.ts`: A new `GET /ready` endpoint with concurrent probes (2.5 s timeout) to Solana RPC and the Relayer's `/health`, global security headers and `Cache-Control: no-store`, `Vary: ..., PAYMENT-SIGNATURE` on x402 endpoints, a payload limit (`413`) and a bounded per-IP `SlidingWindowRateLimiter` (`429` + `Retry-After`).
  - `src/index.ts` & `.env.example`: Logs `env=` at startup, warns explicitly if `NODE_ENV=production` runs with `MOCK_RELAYER_FALLBACK=true`, and documents the new operational variables.

### `9e0d4b5` — `chore(agent): [iter-4] add .dockerignore, non-root Dockerfile user, Node engines, and fresh-checkout dist test`
- **Added:**
  - `agent/.dockerignore`: Excludes `.env*`, `*keypair*.json`, `guardian*.json`, `node_modules/`, `dist/`, `tests/` and `.git/` from the Docker context.
  - `agent/Dockerfile`: `--chown=bun:bun` permissions and running as the unprivileged `USER bun`.
  - `agent/package.json` & `agent/README.md`: `"engines": { "node": ">=20.0.0" }` for PaaS *buildpacks*, and an operating guide for production deployment vs. the standalone demo.
  - `agent/tests/operational.test.ts`: A self-contained test that builds `dist/` from scratch (a safe `rm -rf dist` in a fresh `git clone`) and imports `dist/app.js` and `dist/config.js`, validating production mode.
- **Verification:** **55/55 tests passing (318 assertions across 8 suites)**, clean `tsc --noEmit` + `tsc`, and a live smoke test running the compiled `dist/index.js` with `NODE_ENV=production` (`HEAD /health` -> `200`, `GET /ready` -> `503 unready` with the Relayer down, and a clean `SIGTERM` shutdown).

---

## Final Operational Meta-Audit (Production Verdict)

Full review against `agent/spec.md`, `relayer/spec.md`, `web/spec.md`, `ProgramID.md`, `agent/AGENTS.md` and SRE criteria for cloud deployment:

| Audited Area | Status | Evidence |
| --- | --- | --- |
| Strict isolation in `agent/` | ✅ Met | `git diff --name-only origin/feat/agent..HEAD` only contains files under `agent/`. |
| Zero keys / zero SOL invariant | ✅ Met | An automated test scans `agent/src/*.ts` and forbids `Keypair`, `fromSecretKey` and transaction signing. |
| x402 v2 contract + anti-cache security | ✅ Met | Base64 validation + base58 pubkeys + `Cache-Control: no-store` + `Vary: PAYMENT-SIGNATURE` + verified `PAYMENT-RESPONSE`. |
| Solana Devnet on-chain verification + anti-replay | ✅ Met | `getSignatureStatuses` + `getTransaction` verifying the real delta to the recipient + bounded `SignatureReplayGuard`. |
| *Fail-closed* posture in production (`NODE_ENV=production`) | ✅ Met | `MOCK_RELAYER_FALLBACK` defaults to `false` in production; live `4xx` errors from the Relayer return `422`. |
| Liveness (`/health`) vs. readiness (`/ready`) probes + `HEAD` | ✅ Met | `/health` keeps the frozen contract; `/ready` checks RPC + Relayer (`200` / `503`); `HEAD` supported. |
| Resource and quota protection (`413` / `400` / `429`) | ✅ Met | Body limit (`16 KB`), `prompt <= 2000` chars and a per-IP *rate limiter* with `Retry-After`. |
| Non-root container, `.dockerignore` and `dist/` artifact | ✅ Met | `USER bun`, `HEALTHCHECK`, a hardened `.dockerignore` and a clean `dist/` test on a *fresh checkout*. |
| Secrets and Git hygiene | ✅ Met | No `push`/`pull`, `agent/.env` ignored, Git history scan 100% free of real keys. |

> **Final verdict:** **SYSTEM FIT AND VALIDATED FOR PRODUCTION DEPLOYMENT.** All tests (58/58) and compiled-artifact checks in production pass, including Iteration 5 (`ADR-009`: bounded retries with *backoff* for RPC propagation lag on `api.devnet.solana.com`, and `RELAYER_TIMEOUT_MS=35000` aligned with Render and `web/`).
