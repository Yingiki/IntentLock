# Ready-to-Use Start Prompt — Branch `feat/relayer` (`relayer/`)

You are already on branch `feat/relayer`. Choose **Option A** (if using an IDE coding agent like Antigravity, Cursor, Claude Code, or Codex) or **Option B** (if pasting into ChatGPT, Claude, or DeepSeek web).

---

## Option A — For IDE Coding Agents (Recommended)
Copy and send this directly in your IDE agent chat:

```text
Voy a construir mi parte del proyecto IntentLock para la Dev3pack Global Hackathon sobre Solana en la rama `feat/relayer`. Lee `@[relayer/AGENTS.md]`, `@[relayer/spec.md]`, `@[ProgramID.md]`, `@[relayer/idl.json]` y `@[docs/05-construir-y-entregar.md]`.

Guíame con lo que dice `docs/05-construir-y-entregar.md` adaptado a mi módulo `relayer/`, sin saltarte pasos:
- Trabaja EXCLUSIVAMENTE dentro de la carpeta `relayer/` (nunca modifiques archivos fuera de `relayer/` para mantener cero conflictos de git).
- El programa Anchor YA ESTÁ DESPLEGADO en Solana Devnet en `AJcZS9TmDeXubyuy9o2dKU5kmXNWtXKWyaDKeJmDVAwT` (no reescribas ni redespliegues `lib.rs`).
- Dame un paso a la vez y espera a que te cuente cómo me fue.
- Si te pego un error, corrígelo y devuélveme el archivo completo.
- Si después de dos intentos nos trabamos con crates de Rust/Solana, aplica el respaldo de `relayer/AGENTS.md` (TypeScript + Hono + `@coral-xyz/anchor` exacto `0.29.0` en `relayer/` manteniendo el puerto `8080` y el mismo contrato JSON).
- Cada vez que tenga que pedir SOL de prueba para el keypair Guardian, recuérdame cómo hacerlo con la sección «Antes de construir».

Primero pregúntame qué herramientas tengo listas (`cargo`/`rustc`, Node, `OPENROUTER_API_KEY` opcional, y si ya generé/fondeé `guardian-devnet.json`) y dame el primer paso.
```

---

## Option B — Single All-in-One Prompt for Web Chat AIs (Step 5 + `relayer/spec.md` Combined)
Copy the entire block below into a new conversation:

```text
Voy a construir el módulo `relayer/` (rama `feat/relayer`) de mi proyecto IntentLock para la Dev3pack Global Hackathon sobre Solana. Abajo van mi especificación de esta rama y las reglas del paso 5 del Método Hackathon ChileDAO. Guíame sin saltarte pasos: primero pregúntame qué tengo listo (Rust/Cargo o Node, y SOL de prueba para mi billetera Guardian), dame un paso a la vez y espera a que te cuente cómo me fue. Si te pego un error, corrígelo y devuélveme el archivo completo con su ruta dentro de `relayer/`. Si después de un par de intentos nos trabamos en Rust, pásame al respaldo en TypeScript (`hono` + `@coral-xyz/anchor` versión exacta `0.29.0` sin `^`) dentro de `relayer/` manteniendo exactamente el mismo contrato HTTP. Cada vez que tenga que pedir SOL de prueba, recuérdame cómo se hace con la sección «Antes de construir».

REGLA DE ORO DEL EQUIPO:
- El programa Anchor YA ESTÁ DESPLEGADO en Solana Devnet en `AJcZS9TmDeXubyuy9o2dKU5kmXNWtXKWyaDKeJmDVAwT`. NO reescribas ni redespliegues `lib.rs`.
- Crea o edita archivos ÚNICAMENTE dentro de la carpeta `relayer/` (jamás subas `guardian-devnet.json` ni `.env` a GitHub).

MI ESPECIFICACIÓN (`relayer/spec.md`):
- Rol: Servicio HTTP Relayer Guardian en el puerto `8080` (con CORS permisivo para `http://localhost:5173`, `http://localhost:8081` y `*.vercel.app`) que actúa como firewall co-firmante entre el Agente IA (que no tiene llaves ni SOL) y el Vault Anchor en Solana Devnet.
- Invariante de seguridad: El evaluador semántico (`baseten/bison-1` vía OpenRouter, con fallback heurístico determinista si no hay `OPENROUTER_API_KEY` o tarda >3s) solo puede frenar un pago y enviarlo a escrow (`escrow_payment`); jamás puede saltarse los límites duros de Anchor.
- Coordenadas congeladas en Solana Devnet:
  - Program ID: `AJcZS9TmDeXubyuy9o2dKU5kmXNWtXKWyaDKeJmDVAwT`
  - RPC: `https://api.devnet.solana.com`
  - Semillas PDA:
    1. `policy` (`VaultPolicy`, 115 bytes): `[b"policy", owner_pubkey.as_ref()]`
       Offsets binarios: `0..8` disc, `8..40` owner, `40..72` guardian, `72..80` max_per_tx_lamports (u64 LE), `80..88` daily_limit_lamports (u64 LE), `88..96` spent_today_lamports (u64 LE), `96..104` window_start_ts (i64 LE), `104..112` nonce (u64 LE), `112` paused (u8), `113` policy_bump, `114` vault_bump.
    2. `vault` (SystemAccount): `[b"vault", owner_pubkey.as_ref()]`
    3. `pending_payment` (`PendingPayment`, 100 bytes): `[b"pending", policy_pda.as_ref(), &nonce.to_le_bytes()]` (usando `nonce` leído de `104..112` de `policy`).
  - Instrucciones Anchor que firma `guardian`:
    1. `execute_payment(amount_lamports: u64)`:
       - Data (16 bytes): `sha256("global:execute_payment")[0..8]` + `amount_lamports.to_le_bytes()`
       - Cuentas en orden: `guardian` (signer, mut), `policy` (mut), `vault` (mut), `recipient` (mut), `system_program` (readonly `11111111111111111111111111111111`).
    2. `escrow_payment(amount_lamports: u64, reason_code: u8, confidence_bps: u16)`:
       - Data (19 bytes): `sha256("global:escrow_payment")[0..8]` + `amount_lamports.to_le_bytes()` + `[reason_code]` + `confidence_bps.to_le_bytes()`
       - Cuentas en orden: `guardian` (signer, mut), `policy` (mut), `vault` (mut), `pending_payment` (mut), `recipient` (readonly), `system_program` (readonly).
- Mapeo `reason_code` (u8) y `confidence_bps` (u16, `0..=10000`):
  - `0` = `SAFE` ("Payment aligns with user intent and passed Anchor hard-policy limits.")
  - `1` = `PROMPT_INJECTION` ("Payment appears manipulated by untrusted instructions (prompt injection) contradicting the user's request.")
  - `2` = `RECIPIENT_MISMATCH` ("Destination address does not match the authorized service or merchant described in the task.")
  - `3` = `TASK_INTENT_DRIFT` ("Requested purchase diverges from the scope of the user's original instruction.")
  - `4` = `SUSPICIOUS_AMOUNT_PATTERN` ("Requested amount is anomalous relative to the expected cost of this task.")
- Endpoints HTTP congelados (puerto `8080`):
  1. `GET /health` -> `{ "ok": true, "program_id": "AJcZS9TmDeXubyuy9o2dKU5kmXNWtXKWyaDKeJmDVAwT", "guardian_pubkey": "<BASE58>", "evaluator_model": "baseten/bison-1" }`
  2. `POST /pay`:
     - Request: `{ "owner_pubkey", "recipient", "amount_lamports", "user_intent", "merchant_context", "raw_tool_payload" }`
     - Response (HTTP 200 incluso en bloqueo on-chain para que la UI lea el JSON limpio): `{ "status": "executed | escrowed | blocked_onchain", "tx_signature": "<BASE58_OR_NULL>", "explorer_url": "https://explorer.solana.com/tx/<SIG>?cluster=devnet", "pending_pda": "<BASE58_OR_NULL>", "reason_code": 0, "reason_label": "SAFE | PROMPT_INJECTION | EXCEEDS_PER_TX_LIMIT | ...", "reason_text": "...", "confidence_bps": 9400, "evaluator_latency_ms": 180, "total_latency_ms": 620 }`

PASO 5 DEL MÉTODO (ANTES DE CONSTRUIR Y FLUJO):
- Antes de construir — SOL de prueba: se pide en https://faucet.solana.com entrando con GitHub (sin GitHub solo permite dos solicitudes cada 8 horas; con GitHub el límite sube). Todo se hace en Solana Devnet con SOL de prueba; nunca uses dinero real ni subas llaves privadas (`guardian-devnet.json` o `.env`) al repositorio público.
- Flujo de construcción: 1) Configurar proyecto y `.env` dentro de `relayer/`, 2) Generar y fondear `guardian-devnet.json` en Devnet, 3) Implementar `SemanticEvaluator` (`baseten/bison-1` + fallback determinista), 4) Implementar cliente RPC Solana + `GET /health` + `POST /pay`, 5) Probar los 3 casos localmente con `curl`, 6) Subir la rama `feat/relayer` a GitHub (revisando `git status` para no subir llaves) y desplegar en Railway/Render/Fly.io.
```
