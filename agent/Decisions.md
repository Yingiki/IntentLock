# IntentLock `agent/` — Architectural Decisions Log (`Decisions.md`)

> Living document updated iteratively during implementation on branch `feat/agent`.
> Scope strictly isolated inside `agent/` (zero modifications outside `agent/`).

---

## ADR-001: Runtime & Language Selection — TypeScript (Hono on Bun / Node.js) vs. Python (FastAPI)

**Status:** Accepted  
**Date:** 2026-11-28

### Context
`agent/AGENTS.md` and `agent/spec.md` explicitly allow building `agent/` in either:
- **TypeScript** (`Node.js` / `Bun` + `Hono` or `Express`), or
- **Python** (`FastAPI` + `uvicorn` + `httpx`).

We evaluated both options against the local developer environment, hackathon timeline, Solana ecosystem tooling, and cloud deployment targets (Render, Railway, Fly.io).

### Evaluation Matrix

| Criterion | TypeScript (`Hono` + `@solana/web3.js` + `Zod`) | Python (`FastAPI` + `uvicorn` + `httpx`) |
| --- | --- | --- |
| **Local Environment** | `bun 1.4.4` installed natively (`/usr/bin/bun`); zero compilation setup, built-in TS transpiler & test runner (`bun test`). | `python3 3.14.10` + `uv 0.13.8` installed; Python 3.14 is bleeding-edge and binary wheels (`pydantic-core`, `solders`) risk compilation delays or incompatibilities. |
| **Solana Ecosystem Fit** | First-class `@solana/web3.js` (`PublicKey.findProgramAddressSync`) matches `web/` and `tests/anchor.test.ts` identically for Vault/Policy/Pending PDA derivation. | Requires `solders` (Rust-backed wheel) or manual Ed25519 curve math for PDA derivation. |
| **Team & Schema Alignment** | `web/` (Vite + React + TS) and `tests/anchor.test.ts` are TypeScript. Sharing identical TS types & Zod schemas prevents contract drift. | Separate language ecosystem from `web/` (while `relayer/` is Rust). |
| **x402 & HTTP Ergonomics** | `Hono` is ultra-lightweight, natively supports Fetch API (`app.request()` for instant zero-port testing), CORS header exposure, and runs on **both** Bun and Node.js (`@hono/node-server`). | `FastAPI` + `TestClient` is also ergonomic, slightly heavier dependency graph. |
| **AI / OpenRouter Integration** | Stateless HTTP `fetch` to OpenRouter Chat Completions API (`https://openrouter.ai/api/v1/chat/completions`) — no heavy ML libraries needed. | Equivalent over `httpx`; Python's ML ecosystem advantage is unused since LLM inference is remote via OpenRouter. |
| **Deployment (< 2 min)** | Portable across Bun, Node.js 20+ (`tsc` → `dist/`), and Docker (`Render` / `Railway` / `Fly.io`). | Portable via `uv` / `pip` / Docker (subject to Python version pinning). |

### Decision
Choose **TypeScript with Hono (`hono`, `@hono/node-server`, `zod`, `@solana/web3.js`)**, runnable directly with **Bun** (`bun run dev`, `bun test`) and also buildable/runnable on standard **Node.js 20+** (`npm run build && npm start`) and via `agent/Dockerfile`.

### Consequences
- Fast, deterministic test execution with `bun test` and zero-port Hono `app.request()` plus real HTTP server E2E tests.
- Exact PDA derivation parity with `programs/intentlock/src/lib.rs`, `relayer/spec.md`, and `web/spec.md` using `@solana/web3.js` (`PublicKey` only — **zero `Keypair` usage**, preserving the zero-key invariant).
- Zero Python 3.14 native wheel risk.

---

## ADR-002: Spec Discrepancies Resolved

### Discrepancy 2.1 — `POST /pay` Payload & Response Field Names (`tasks.md` Diagram 2 vs. Frozen Specs)
- **Observation:** `tasks.md` Diagram 2 (line 52) informally illustrates `{vault_owner, recipient, amount, user_intent, resource_context}` and `{reason, confidence_pct}`, whereas `agent/spec.md` §4, `relayer/spec.md` §3, and `tasks.md` §2.C all freeze the exact wire contract as:
  - Request: `{ owner_pubkey, recipient, amount_lamports, user_intent, merchant_context, raw_tool_payload }`
  - Response: `{ status, tx_signature, explorer_url, pending_pda, reason_code, reason_label, reason_text, confidence_bps, evaluator_latency_ms, total_latency_ms }`
- **Decision:** Implement the frozen HTTP JSON contract from `agent/spec.md` §4 and `relayer/spec.md` §3 byte-for-byte.

### Discrepancy 2.2 — `payerVault` Field in `PAYMENT-SIGNATURE` Header
- **Observation:** `agent/spec.md` §2.B specifies `"payerVault": "<VAULT_PDA_OR_OWNER>"`, while `tasks.md` §2.D specifies `"payerVault": "<VAULT_PDA>"`.
- **Decision:** Derive the canonical Solana Devnet Vault PDA (`["vault", owner_pubkey]` under Program ID `AJcZS9TmDeXubyuy9o2dKU5kmXNWtXKWyaDKeJmDVAwT`) using pure public-key math (no private keys) and send that Vault PDA as `payerVault`. This satisfies both contracts simultaneously.

### Discrepancy 2.3 — `POST /chat` Response Shape for Non-Executed Outcomes (`blocked_onchain` & `escrowed`)
- **Observation:** `agent/spec.md` §4 provides a complete JSON example for `scenario: "normal"` (`executed`), but leaves the exact `steps` statuses and `unlocked_data` value for `over_limit` (`blocked_onchain`) and `prompt_injection` (`escrowed`) implicit.
- **Decision:** Keep the exact same top-level schema (`scenario`, `steps`, `relayer_result`, `unlocked_data`) across all outcomes:
  - `executed`: 3 steps (`x402_challenge: "402"`, `relayer_pay: "executed"`, `merchant_unlock: "200"`) + non-null `unlocked_data`.
  - `blocked_onchain`: 3 steps (`x402_challenge: "402"`, `relayer_pay: "blocked_onchain"`, `merchant_unlock: "blocked"`) + `unlocked_data: null`.
  - `escrowed`: 3 steps (`x402_challenge: "402"`, `relayer_pay: "escrowed"`, `merchant_unlock: "pending_approval"`) + `unlocked_data: null`.

### Discrepancy 2.4 — `PAYMENT-SIGNATURE` Verification Across All 3 Merchant Endpoints
- **Observation:** `agent/spec.md` §3 explicitly describes `PAYMENT-SIGNATURE` verification for `/api/report`, and leaves post-approval unlock behavior on `/api/expensive` and `/api/poisoned` unspecified.
- **Decision:** Support full x402 v2 `PAYMENT-SIGNATURE` verification on all 3 merchant endpoints (`/api/report`, `/api/expensive`, `/api/poisoned`). If a user explicitly approves an escrowed payment in `web/` Panel 3 (or pays an expensive report), retrying with the confirmed Solana Devnet signature returns `200 OK` + `PAYMENT-RESPONSE` header + endpoint-specific unlocked payload.

---

## ADR-003: Technology Gaps Filled

### Gap 3.1 — `scenario: "custom"` AI Routing via OpenRouter
- **Gap:** `agent/spec.md` lists `"scenario": "normal | over_limit | prompt_injection | custom"` and `OPENROUTER_API_KEY=sk-or-v1-optional-for-custom-llm-routing`, without specifying the model or routing mechanism.
- **Decision:** Implement `src/router.ts`:
  - For preset scenarios (`normal`, `over_limit`, `prompt_injection`), map deterministically to `/api/report`, `/api/expensive`, `/api/poisoned` with zero LLM overhead so the 3 one-click console buttons are sub-second and deterministic.
  - For `scenario: "custom"`, call OpenRouter (`https://openrouter.ai/api/v1/chat/completions`, configurable via `AGENT_LLM_MODEL`, default `openai/gpt-4o-mini`, 5s timeout) asking the LLM to select the appropriate merchant endpoint tool (`/api/report`, `/api/expensive`, or `/api/poisoned`) based on the user's natural-language prompt.
  - If `OPENROUTER_API_KEY` is absent/placeholder or OpenRouter times out/errors, fall back seamlessly to a deterministic keyword/intent router so local development and live demos never fail or hang.

### Gap 3.2 — Internal Merchant Loopback (`merchantFetch`)
- **Gap:** Both the Merchant endpoints and `POST /chat` live in the same HTTP process on port `8081`. Making a raw TCP call to `http://localhost:8081` can break behind cloud proxies or port remapping.
- **Decision:** Inject a `merchantFetch` adapter into the agent runner that by default dispatches real Fetch API `Request`/`Response` objects directly through the Hono app (`app.request(...)`) unless `MERCHANT_BASE_URL` is explicitly configured for an external merchant. Every `POST /chat` call still performs genuine HTTP `402` challenge parsing (`PAYMENT-REQUIRED`), Base64 `PAYMENT-SIGNATURE` construction, and `PAYMENT-RESPONSE` verification.

### Gap 3.3 — On-Chain Transaction Verification on Solana Devnet
- **Gap:** `agent/spec.md` allows `getSignatureStatuses` / `getTransaction` on Devnet RPC, plus mock acceptance when `MOCK_RELAYER_FALLBACK=true`.
- **Decision:** Implement `verifyPaymentSignature` in `src/solana.ts`:
  1. When `MOCK_RELAYER_FALLBACK=true` and `txSignature` starts with `mock_`, accept immediately for offline standalone development.
  2. Otherwise, call Solana Devnet JSON-RPC `getSignatureStatuses([txSignature], { searchTransactionHistory: true })`, verifying that the transaction exists on Devnet, `err === null`, and `confirmationStatus` is `"confirmed"` or `"finalized"` (or `confirmations === null` when finalized). Reject invalid, unconfirmed, or failed signatures with HTTP `402`.

### Gap 3.4 — Security & Secret Hygiene
- **Decision:** Store the working `OPENROUTER_API_KEY` solely in `agent/.env`, explicitly ignored by both root `.gitignore` and `agent/.gitignore`. Never commit secrets or keypairs. Enforce a unit test verifying no `Keypair` or private key material exists in `agent/src/`.

---

## Special Section for Jev: Mentors' Recommendation on Contract Bytecode Reversal / Reading Deployed Contracts

> **Mentor Quote (translated from Spanish):** *"The contract is stored as bytecode; we need to reverse or decode it somehow to read the contract."*

### 1. Technical Context on Solana (Why Mentors Raised This)
When an Anchor/Rust program is deployed on Solana Devnet (`AJcZS9TmDeXubyuy9o2dKU5kmXNWtXKWyaDKeJmDVAwT`), Solana does **not** store the Rust source code on-chain. Instead, the `BPFLoaderUpgradeable` stores compiled **sBPF (eBPF) ELF binary bytecode** inside a linked **ProgramData** account. Because an autonomous AI agent (or security auditor / judge) only sees a `Program ID` on-chain, anyone wanting to *verify* or *understand* what a deployed contract actually executes must bridge the gap between raw on-chain bytecode and human/AI-readable semantics.

### 2. Does This Belong Inside `agent/`?
**Assessment: Primarily NO for the runtime `agent/` MVP; belongs in On-Chain Verification + `relayer/` (with an optional read-only pre-flight inspection tool in `agent/` for v2).**

| Component | Should Bytecode Reversal / Contract Reading Live Here? | Rationale |
| --- | --- | --- |
| **`agent/` (Current Hackathon MVP)** | **No (Out of MVP scope)** | `agent/` is intentionally minimal, stateless, and untrusted (zero keys, zero SOL). Its job is x402 v2 payment discovery + calling `relayer/`. Adding heavy ELF/sBPF disassemblers bloats the container and adds no security guarantee because `agent/` is the *untrusted* side of the trust boundary. |
| **`relayer/` (Primary Home for IntentLock v2)** | **YES — High Value Security Upgrade** | The Relayer Guardian is the **trusted security boundary** (Rust service + `SemanticEvaluator`). Before co-signing a transaction interacting with an arbitrary third-party Solana program, the Relayer can inspect the target program's on-chain metadata/IDL/bytecode and feed a structured risk profile into `baseten/bison-1` (e.g., flagging unverified bytecode, unexpected `upgrade_authority`, or hidden CPI drain instructions). |
| **On-Chain Program Tooling (DevOps / Judging)** | **YES — Immediate Quick Win (No `lib.rs` Rewrite!)** | Without modifying or redeploying `lib.rs`, the team can publish the IDL on-chain and verify the build so judges and tools can read IntentLock's deployed contract directly from Devnet without reversing raw bytecode. |
| **`agent/` (Optional v2 Read-Only Tool)** | **Optional / Secondary** | In v2, `agent/` can expose a lightweight read-only RPC helper (`inspect_program`) that checks whether a target program has an on-chain Anchor IDL PDA or verified build before asking the Relayer to pay — strictly informational, never trusted as a security gate. |

### 3. Concrete Action Plan to Apply Later (3 Tiers — From Easiest to Deepest)

#### Tier 1 — On-Chain Anchor IDL Publishing (Fastest, 5 minutes, Zero Code Change)
Publish the frozen `idl.json` to the program's canonical on-chain IDL PDA so Solana Explorer, Solscan, `relayer/`, and any client can read the contract interface straight from Devnet:
```bash
anchor idl init \
  --filepath idl.json \
  --provider.cluster devnet \
  AJcZS9TmDeXubyuy9o2dKU5kmXNWtXKWyaDKeJmDVAwT
```
Once published, any service (including `relayer/` or `agent/` via RPC) can fetch and decompress (`zlib.inflate`) the IDL directly from the deterministic Anchor IDL PDA (`PublicKey.createWithSeed(base, "anchor:idl", programId)`).

#### Tier 2 — Verifiable On-Chain Bytecode Attestation (`solana-verify` / OtterSec)
Prove cryptographically that the on-chain sBPF bytecode in the ProgramData account matches `programs/intentlock/src/lib.rs` on GitHub:
```bash
solana-verify build
solana-verify verify-from-repo \
  --url https://api.devnet.solana.com \
  --program-id AJcZS9TmDeXubyuy9o2dKU5kmXNWtXKWyaDKeJmDVAwT \
  https://github.com/<ORG>/<REPO>
```
This eliminates the need to reverse-engineer IntentLock's own bytecode because anyone can verify `sha256(onchain_bytecode) == sha256(reproducible_build)`.

#### Tier 3 — True sBPF Bytecode Dumping & Reversal (For Auditing Unknown Third-Party Contracts in v2)
When an AI agent encounters an **unverified** third-party Solana program with no published IDL, apply this pipeline (best hosted as an async Rust module in `relayer/` or a dedicated analysis microservice):
1. **Fetch Executable Bytecode via RPC:**
   - Call `getAccountInfo(program_id)` → decode `UpgradeableLoaderState::Program { programdata_address }`.
   - Call `getAccountInfo(programdata_address)` → strip the 45-byte `ProgramData` header to obtain the raw ELF `.so` binary (equivalent to `solana program dump <PROGRAM_ID> program.so --url devnet`).
2. **Static ELF & sBPF Extraction (Rust crates: `goblin` + `solana_rbpf`):**
   - Check `upgrade_authority` (mutable vs. immutable program risk).
   - Disassemble `.text` section (`solana_rbpf::disassembler` or `llvm-objdump -d --arch=sbf program.so`) to detect:
     - Known syscalls (`sol_invoke_signed_c` / `sol_invoke_signed_rust` for CPI calls).
     - Embedded well-known Program IDs in `.rodata` (System Program, SPL Token, Token-2022, Jupiter, etc.).
     - Anchor 8-byte instruction discriminators compared against known sighash dictionaries (`sha256("global:<ix>")[0..8]`).
     - Error strings / Anchor `#[msg(...)]` literals in `.rodata` (`strings`).
3. **LLM-Assisted Decompilation / Semantic Summary:**
   - Pass the extracted disassembly/CFG summary + CPI targets + `.rodata` strings to an LLM (`baseten/bison-1` or coding LLM) to generate a human-readable behavioral summary and risk score before allowing the agent to interact with the unknown contract.

### Summary for Jev
- **Do NOT block the hackathon MVP** trying to reverse-engineer sBPF bytecode inside `agent/`.
- **Quick win before submission:** Run Tier 1 (`anchor idl init`) so IntentLock's deployed Devnet contract is self-describing on-chain.
- **Post-hackathon v2 roadmap:** Implement Tier 3 inside **`relayer/`** as a `BytecodeInspector` companion to `SemanticEvaluator`, turning IntentLock into a firewall that audits *unknown* Solana program bytecode in real time before co-signing!

---

## ADR-004: Dual Bun + Node.js Server Entrypoint & Verification Log

**Status:** Accepted  
**Date:** 2026-11-28

### Observation
Running `tsc --noEmit` against `tsconfig.json` (which targets standard `"types": ["node"]` for cloud Node.js 20+ compatibility) initially flagged a direct reference to the `Bun` global in `src/index.ts`.

### Decision
Detect the Bun runtime dynamically via a typed `globalThis` check (`(globalThis as unknown as { Bun?: BunRuntime }).Bun`) in `src/index.ts`, falling back to `@hono/node-server`'s `serve()` on Node.js. This guarantees:
- Zero-config native speed under `bun src/index.ts` and `bun test`.
- Clean `tsc --noEmit` and `tsc` compilation (`dist/index.js`) runnable under Node.js 20+ (`npm run start:node`) without requiring `@types/bun` in production builds.

### Verification Results
- **Automated Tests:** 36/36 passing (200 assertions) across 6 suites (`x402`, `solana`, `merchant`, `relayer-client`, `router`, `chat-e2e`), including:
  - Live Solana Devnet RPC verification of confirmed transaction `46a9NK51oEBdNjHGTxR6u2NufXjbAp1a7TEQjFaz7WiFmuua8eYpoZ2364Xz1iADjFg3kN2wQmYdPFpcdWANPbCh`.
  - Live OpenRouter custom prompt routing (`openai/gpt-4o-mini` via `agent/.env`).
  - Automated zero-key invariant check across all `agent/src/*.ts` files.
- **Live Port `8081` Smoke Tests:** Verified `GET /health`, `GET /api/report` (HTTP `402` + Base64 `PAYMENT-REQUIRED` + `Access-Control-Expose-Headers`), and `POST /chat` for `normal`, `over_limit`, `prompt_injection`, and `custom`.

---

## ADR-005: Hardening x402 Payment Verification, Replay Protection & Live Relayer 4xx Semantics (Iteration 1)

**Status:** Accepted  
**Date:** 2026-11-28

### Flaws Identified in Audit
1. Checking only `getSignatureStatuses` allowed any unrelated confirmed Devnet tx (even a 0.000001 SOL transfer to another address) to unlock paid x402 endpoints.
2. Without a replay guard, one valid 0.01 SOL signature could be replayed across `/api/expensive` (0.10 SOL).
3. Treating HTTP `4xx` responses from a reachable Relayer the same as connection errors caused `MOCK_RELAYER_FALLBACK=true` to mask real integration errors (such as an uninitialized `VaultPolicy` PDA) with a fake `executed` response.

### Decisions
1. **Strict On-Chain Transfer Delta Check (`STRICT_TX_VERIFICATION=true` by default):** After `getSignatureStatuses`, query `getTransaction(jsonParsed)` and assert `meta.err === null` and `postBalances[recipientIdx] - preBalances[recipientIdx] >= expectedAmountLamports`.
2. **Bounded `SignatureReplayGuard`:** Record every settled `txSignature` in a bounded in-memory map (10,000 entries FIFO) and reject any duplicate or cross-endpoint reuse with HTTP `402` (`payment_signature_already_used`).
3. **`RelayerRejectedError` vs. `RelayerUnavailableError`:** Only trigger `MOCK_RELAYER_FALLBACK` on network failure / timeout / `5xx`. Surface live Relayer `4xx` responses directly as HTTP `422` (`relayer_rejected`) so `web/` displays actionable setup guidance.
4. **Strict x402 Schema & Settlement Consistency:** Validate base58 Solana public keys in `PAYMENT-REQUIRED` (`recipient`) and `PAYMENT-SIGNATURE` (`payerVault`), enforce `amountLamports <= Number.MAX_SAFE_INTEGER`, and verify `PAYMENT-RESPONSE.settled === true` and `txSignature === relayer_result.tx_signature`.

---

## ADR-006: Native OpenRouter Tool Calling & Complete `reason_code` 0–4 Fallback Fidelity (Iteration 2)

**Status:** Accepted  
**Date:** 2026-11-28

### Flaws Identified in Audit
1. `src/router.ts` used plain JSON completion rather than OpenAI/OpenRouter native function/tool calling (`fetch_x402_resource`) as suggested in `tasks.md` Stream C.
2. Sending `scenario: "custom"` with an empty/whitespace `prompt` silently fell back to a default prompt instead of returning HTTP `400`.
3. `MOCK_RELAYER_FALLBACK=true` only simulated `reason_code` `0` and `1` and always derived `PendingPayment` with `nonce = 0n`.

### Decisions
1. **Native Tool Calling (`fetch_x402_resource`) with Dual Parser:** Send `tools` + `tool_choice` to OpenRouter, parse `tool_calls[0].function.arguments`, keep JSON `message.content` compatibility for non-tool providers, and keep deterministic heuristic fallback if offline or rate-limited.
2. **Strict `custom` Prompt Validation:** Reject blank `prompt` with HTTP `400` when `scenario === "custom"` (while preserving convenience defaults for the 3 preset buttons).
3. **Full Semantic Code Parity (`0..=4`) + Monotonic Nonce:** Mirror all 5 reason labels and plain-English texts from `relayer/spec.md` / `web/spec.md` in fallback mode and increment a per-owner nonce map so sequential escrows yield unique valid Devnet PDAs.

---

## ADR-007: Production Hardening, Fail-Fast Config, Discovery & Graceful Shutdown (Iteration 3)

**Status:** Accepted  
**Date:** 2026-11-28

### Flaws Identified in Audit
1. `loadConfig(customEnv)` unconditionally called `dotenv.config()`, risking `.env` leakage in isolated tests, and did not validate `MERCHANT_PUBKEY` / `ATTACKER_PUBKEY` at startup.
2. Root `GET /` returned plain-text `404` (breaking default cloud health probes on Render/Railway/Fly.io), unknown routes returned non-JSON `404`, and responses lacked `X-Request-Id` tracing.
3. Container lacked a `HEALTHCHECK` and `src/index.ts` lacked `SIGINT`/`SIGTERM` graceful shutdown hooks.

### Decisions
1. **Pure & Fail-Fast `loadConfig`:** Only load `.env` when `customEnv === undefined`, and validate both `MERCHANT_PUBKEY` and `ATTACKER_PUBKEY` with `new PublicKey(...)` on boot.
2. **Discovery & Observability:** Expose `GET /` (service index) and `GET /api/catalog` (x402 resource metadata), attach/echo `X-Request-Id` on every response (exposed in CORS), and return structured JSON on `404` and `500` without leaking stack traces.
3. **Container & Lifecycle Readiness:** Add Docker `HEALTHCHECK` against `/health` and clean `SIGINT`/`SIGTERM` shutdown handlers for both Bun and Node.js runtimes.
4. **Final Audit Status (Iter 3):** 47/47 tests passing (264 assertions across 7 suites), strict `tsc` build clean, live port `8081` smoke tests verified.

---

## ADR-008: Operational Deployment Validation & Fail-Closed Production Posture (Iteration 4)

**Status:** Accepted  
**Date:** 2026-11-28

### Operational Risks Identified Before Cloud Rollout
1. **Default Fallback in Production:** `MOCK_RELAYER_FALLBACK` previously defaulted to `true` regardless of `NODE_ENV`. In a real operational environment (`NODE_ENV=production`), if `MOCK_RELAYER_FALLBACK` was omitted and the Relayer Guardian experienced downtime, the agent could have returned simulated `mock_exec_*` responses instead of failing closed (`502`).
2. **Unvalidated Upstream URLs & Port Bounds:** `SOLANA_RPC_URL`, `RELAYER_URL`, `MERCHANT_BASE_URL`, and `PORT` were not validated at startup for valid `http:`/`https:` schemes and TCP port bounds (`1..65535`).
3. **Liveness vs. Readiness Separation:** `GET /health` is frozen as a lightweight stateless liveness endpoint, leaving operators and orchestrators without a deep readiness probe (`GET /ready`) that verifies upstream Solana Devnet RPC and Relayer connectivity.
4. **Proxy/CDN Caching Hazard on x402 Paywalls:** Without `Cache-Control: no-store` and `Vary: Origin, PAYMENT-SIGNATURE`, reverse proxies or CDNs could cache either a `402` challenge (breaking paid retries) or a `200 OK` unlocked payload (leaking paid data).
5. **Public Endpoint Abuse (Body DoS & Quota Drain):** Publicly deployed `/chat` needed bounded request body size (`413`), bounded prompt length (`<= 2000` chars), and per-IP sliding-window rate limiting (`429` + `Retry-After`) to protect memory and OpenRouter/Relayer quotas.
6. **Container Root Execution & Build Context Hygiene:** Missing `agent/.dockerignore` risked copying local artifacts/secrets into Docker build contexts, and `Dockerfile` ran as `root` instead of non-root `USER bun`.

### Architectural & Operational Decisions
1. **Environment-Aware Fail-Closed Default:**
   - When `NODE_ENV !== "production"` (development/test): `MOCK_RELAYER_FALLBACK` defaults to `true` (preserving standalone teammate workflow from `agent/AGENTS.md`).
   - When `NODE_ENV === "production"`: `MOCK_RELAYER_FALLBACK` defaults **fail-closed to `false`** unless explicitly set to `true` (emitting an explicit startup warning when enabled in production for standalone demos).
2. **Deep Readiness Endpoint (`GET /ready`):**
   - Probes Solana RPC (`getHealth`) and Relayer (`GET /health`) concurrently (2.5s timeout each).
   - Returns `200` (`status: "ready"`) when both are up, `200` (`status: "degraded_fallback"`) when Relayer is down and `MOCK_RELAYER_FALLBACK=true`, and `503` (`status: "unready"`) in strict production when required upstreams are down.
3. **x402 Cache-Safety & Security Headers:**
   - Emit `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, and `Vary: ..., PAYMENT-SIGNATURE` on merchant endpoints; support `HEAD /health` and `HEAD /` for cloud uptime monitors.
4. **Resource & Quota Protection:**
   - Enforce `MAX_BODY_BYTES` (default `16384` -> HTTP `413`), `MAX_PROMPT_CHARS = 2000` (HTTP `400`), and bounded per-IP `SlidingWindowRateLimiter` (`RATE_LIMIT_RPM`, default `60` -> HTTP `429` + `Retry-After`).
5. **Hardened Container & Build Verification:**
   - Added `agent/.dockerignore`, switched `Dockerfile` to non-root `USER bun` with `--chown=bun:bun`, declared `"engines": { "node": ">=20.0.0" }`, and added a fresh-checkout `dist/` compilation + execution test.
6. **Operational Verdict:** **READY FOR OPERATIONAL DEPLOYMENT** (55/55 automated tests passing across 8 suites, 318 assertions, compiled `dist/index.js` verified live in `NODE_ENV=production`).

---

## ADR-009: Devnet RPC Propagation Backoff & Render Cold-Start Timeout Alignment (Iteration 5)

**Status:** Accepted  
**Date:** 2026-11-28

### Live Integration Risks Identified
1. **Load-Balanced Devnet RPC Propagation Race (`Case 1`):** Immediately after `relayer/` confirms `execute_payment` on `https://api.devnet.solana.com`, `agent/` retries `/api/report` within milliseconds and queries `getSignatureStatuses` + `getTransaction`. Across Solana's public Devnet load balancer, another backend node can return `null` or `"processed"` for `400ms–2s` before indexing the confirmed slot.
2. **Render Cold-Start & Upstream Confirmation Latency:** With cloud deployment targeting **Render** (and `web/` allowing up to `45,000 ms` on `POST /chat`), a hardcoded `12,000 ms` timeout on `POST ${RELAYER_URL}/pay` risked premature `502` aborts during container wake-up + OpenRouter `baseten/bison-1` evaluation + Devnet block confirmation.

### Decisions
1. **Bounded Stepped Retry on Transient RPC States (`src/solana.ts`):** `verifyPaymentSignature` now retries up to `3` times (`450ms -> 900ms -> 1350ms` stepped backoff on live RPC; `0` retries by default when `fetchFn` is mocked unless overridden) **only** on transient states (`null` status, `"processed"` status, `null` `getTransaction` result, or transient RPC network error), while failing **immediately on attempt 1** for deterministic on-chain errors (`err !== null`), wrong recipient, or underpaid balance deltas.
2. **Configurable `RELAYER_TIMEOUT_MS=35000` (`src/config.ts`, `src/relayer-client.ts`, `src/app.ts`):** Raised default Relayer `POST /pay` timeout from `12s` to `35s` (bounded `1..120000` ms, safely under `web/`'s `45s` ceiling) and widened `/ready` upstream health probes (`6s` RPC / `8s` Relayer).


