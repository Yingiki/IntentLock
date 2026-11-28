# IntentLock `agent/` — Audit & Commit Trace (`commits.md`)

> Trazabilidad completa e iterativa de todos los commits en la rama `feat/agent`, incluyendo la auditoría inicial (Iteración 0) y cada ciclo TDD de corrección y endurecimiento hasta cubrir todas las especificaciones sin ambigüedades ni falencias.

---

## Iteración 0 — Implementación Base Inicial (Auditada)

### `7e222ae` — `chore(agent): scaffold TypeScript Hono workspace and log ADR decisions`
- **Funcionalidad añadida:** Inicialización del proyecto TypeScript (`package.json`, `tsconfig.json`, `bun.lock`, `.gitignore`, `.env.example`) dentro de `agent/` y creación de `agent/Decisions.md` con la evaluación comparativa TypeScript (`Hono` + Bun/Node) vs. Python (`FastAPI`), resolución de discrepancias iniciales y el apartado especial para Jev sobre bytecode on-chain de Solana.
- **Resultado de auditoría:** Sólido en aislamiento y dependencias mínimas; se detectó en auditoría posterior que `loadConfig()` debía evitar mutar `process.env` al recibir un objeto `env` custom y validar pubkeys al inicio (corregido en Iteración 3).

### `980b7d5` — `test(agent): add TDD test suites for x402, Solana Devnet, merchant, relayer, router, and chat E2E`
- **Funcionalidad añadida:** 6 suites automatizadas iniciales (`x402`, `solana`, `merchant`, `relayer-client`, `router`, `chat-e2e`) escritas en fase roja (TDD) cubriendo cabeceras Base64, PDAs, RPC real en Devnet, mock Relayer HTTP, routing y flujos E2E de `POST /chat`.
- **Resultado de auditoría:** Buena cobertura del happy path y errores básicos; faltaban pruebas negativas de CORS, protección anti-replay de firmas, verificación de destinatario/monto on-chain vía `getTransaction`, errores `4xx` de un Relayer vivo y códigos semánticos `reason_code` 2–4 (añadidos en Iteraciones 1–3).

### `2e49613` — `feat(agent): implement x402 v2 header codec and read-only Solana Devnet verifier`
- **Funcionalidad añadida:** `src/config.ts`, `src/x402.ts` y `src/solana.ts` con esquemas Zod para `PAYMENT-REQUIRED` / `PAYMENT-SIGNATURE` / `PAYMENT-RESPONSE`, derivación canónica de PDAs (`policy`, `vault`, `pending`) sin llaves privadas y verificación contra Devnet RPC.
- **Resultado de auditoría (Falencias detectadas):**
  1. `verifyPaymentSignature` solo verificaba `getSignatureStatuses` (existencia de la tx) sin comprobar vía `getTransaction` que el `recipient` recibió efectivamente `>= amountLamports`.
  2. `PaymentRequiredSchema` y `PaymentSignatureSchema` no validaban formato base58 real de `PublicKey` ni cotas seguras de enteros para `amountLamports`.

### `7509fcb` — `feat(agent): implement demo x402 v2 merchant endpoints, health check, and CORS`
- **Funcionalidad añadida:** `src/merchant.ts` (`/api/report`, `/api/expensive`, `/api/poisoned`) y base de `src/app.ts` (`GET /health` + middleware CORS exponiendo `PAYMENT-REQUIRED` y `PAYMENT-RESPONSE`).
- **Resultado de auditoría (Falencias detectadas):**
  1. Sin protección anti-replay: una misma `txSignature` válida podía reutilizarse indefinidamente o incluso usarse en un endpoint más caro (`/api/expensive`).
  2. Faltaban endpoints de descubrimiento (`GET /`, `GET /api/catalog`) y manejadores JSON uniformes para `404`/`500` y trazabilidad `X-Request-Id`.

### `7152431` — `feat(agent): implement Relayer Guardian HTTP client, fallback mode, and OpenRouter prompt router`
- **Funcionalidad añadida:** `src/relayer-client.ts` (contrato exacto `POST ${RELAYER_URL}/pay` + `MOCK_RELAYER_FALLBACK`) y `src/router.ts` (presets determinísticos + OpenRouter para `custom`).
- **Resultado de auditoría (Falencias detectadas):**
  1. **Bug crítico de integración:** Un HTTP `4xx` devuelto por un Relayer **vivo** (p. ej. `VaultPolicy` no inicializada) lanzaba `RelayerUnavailableError` y, si `MOCK_RELAYER_FALLBACK=true`, era silenciado devolviendo un falso `executed` simulado.
  2. En modo fallback solo se simulaban `reason_code` `0` y `1`, omitiendo `2` (`RECIPIENT_MISMATCH`), `3` (`TASK_INTENT_DRIFT`) y `4` (`SUSPICIOUS_AMOUNT_PATTERN`), y `pending_pda` usaba siempre `nonce = 0n`.
  3. `src/router.ts` usaba clasificación JSON simple en vez de *function/tool calling* nativo de OpenRouter (`fetch_x402_resource`).

### `b7d9f75` — `feat(agent): wire POST /chat x402 agent loop, dual Bun/Node entrypoint, and deployment docs`
- **Funcionalidad añadida:** Flujo completo `POST /chat` en `src/app.ts`, arranque dual Bun/Node en `src/index.ts`, `Dockerfile` y `agent/README.md`.
- **Resultado de auditoría (Falencias detectadas):**
  1. `POST /chat` decodificaba `PAYMENT-RESPONSE` pero no verificaba `settled === true` ni que `txSignature` coincidiera con la firma ejecutada por el Relayer.
  2. `scenario: "custom"` aceptaba un `prompt` vacío en lugar de retornar `400`.
  3. `Dockerfile` carecía de `HEALTHCHECK`.

### `7b7254e` — `docs(agent): record ADR-004 dual Bun/Node runtime decision and verification results`
- **Funcionalidad añadida:** Registro en `agent/Decisions.md` de la compatibilidad dual Bun/Node en `src/index.ts` y resultados de los 36 tests y smoke tests en puerto `8081`.
- **Resultado de auditoría:** Documentación clara; se ampliará con ADR-005, ADR-006 y ADR-007 conforme se ejecuten las iteraciones de corrección.

---

## Iteración 1 — Seguridad de Pagos, Integridad x402 y Separación de Errores del Relayer

### `8bb8ba6` — `test(agent): [iter-1] add commits.md audit baseline and TDD security tests for replay, transfer delta, and live 4xx`
- **Funcionalidad añadida:** Creación de `agent/commits.md` con la auditoría de la Iteración 0 y adición de pruebas TDD en fase roja para:
  1. Validación estricta de pubkeys base58 y límites seguros de enteros en cabeceras `PAYMENT-REQUIRED` y `PAYMENT-SIGNATURE`.
  2. Verificación real en Devnet de delta de balance del destinatario (`postBalances[i] - preBalances[i] >= expectedAmountLamports`), rechazando pagos insuficientes o a destinatario equivocado.
  3. Protección anti-replay (mismo endpoint y *cross-endpoint*, impidiendo que una firma de `0.01 SOL` desbloquee `/api/expensive` de `0.10 SOL`).
  4. Propagación estricta de rechazos HTTP `4xx` de un Relayer vivo sin enmascararlos con `MOCK_RELAYER_FALLBACK`.

### `582ab4f` — `fix(agent): [iter-1] enforce strict x402 validation, Devnet transfer-delta check, and replay guard`
- **Funcionalidad añadida:**
  - `src/x402.ts`: `PaymentRequiredSchema` y `PaymentSignatureSchema` ahora validan claves públicas reales de Solana (`new PublicKey(...)`) y que `amountLamports` sea un entero positivo dentro de `Number.MAX_SAFE_INTEGER`.
  - `src/solana.ts`: `verifyPaymentSignature` ahora consulta `getTransaction` (`jsonParsed`, `maxSupportedTransactionVersion: 0`) tras confirmar `getSignatureStatuses`, comprobando `meta.err === null` y que el destinatario recibió `>= expectedAmountLamports` (controlado por `STRICT_TX_VERIFICATION`, activado por defecto en `src/config.ts`).
  - `src/merchant.ts`: Nuevo `SignatureReplayGuard` acotado en memoria (LRU de hasta 10,000 firmas) que marca cada `txSignature` redimida y rechaza reintentos duplicados o *cross-endpoint* con HTTP `402` (`payment_signature_already_used`).
- **Verificación:** 24/24 pruebas aprobadas (121 aserciones), incluyendo consulta real en Devnet RPC validando exactamente `+10,000,000` lamports para `2yrKmqeH7iGBZr9NC79Ain1xSDde4i2s9WE2AmeoVybV` y rechazando monto mayor o destinatario distinto.

### `fe60fca` — `fix(agent): [iter-1] separate live Relayer 4xx rejections from unreachable fallback and verify PAYMENT-RESPONSE`
- **Funcionalidad añadida:**
  - `src/relayer-client.ts`: Se introdujo `RelayerRejectedError` (HTTP `4xx` de un Relayer alcanzable) separado de `RelayerUnavailableError` (red inaccesible / timeout / `5xx`). `MOCK_RELAYER_FALLBACK=true` ahora **solo** actúa cuando el Relayer no responde, evitando falsos positivos durante la integración con `feat/relayer`.
  - `src/app.ts`: `POST /chat` propaga `RelayerRejectedError` como HTTP `422` estructurado (`{ error: "relayer_rejected", relayer_status, message, detail }`) y valida explícitamente que la cabecera `PAYMENT-RESPONSE` del merchant confirme `settled === true` y `txSignature === relayer_result.tx_signature`.
- **Verificación:** 40/40 pruebas aprobadas (215 aserciones) y `tsc --noEmit` sin errores.

---

## Iteración 2 — Tool Calling Nativo con OpenRouter, Validación `custom` y Cobertura Semántica Completa (`reason_code` 0–4)

### `9ebe32a` — `test(agent): [iter-2] log iter-1 audit trail and add TDD tests for tool calling, custom prompt validation, and reason_code 0-4`
- **Funcionalidad añadida:** Actualización del historial de auditoría de Iteración 1 en `agent/commits.md` + ADR-005 en `agent/Decisions.md`, y adición de pruebas TDD en fase roja para:
  1. Invocación nativa de *tool calling* (`fetch_x402_resource`) contra OpenRouter en `tests/router.test.ts` (manteniendo compatibilidad retroactiva con respuestas JSON en `message.content`).
  2. Rechazo HTTP `400` cuando `scenario === "custom"` envía un `prompt` vacío o solo espacios en `tests/chat-e2e.test.ts`.
  3. Cobertura completa en modo fallback de `reason_code = 2` (`RECIPIENT_MISMATCH`), `3` (`TASK_INTENT_DRIFT`) y `4` (`SUSPICIOUS_AMOUNT_PATTERN`) con nonces monotónicos por propietario produciendo PDAs `PendingPayment` distintos.

### `62da2f9` — `feat(agent): [iter-2] implement OpenRouter tool calling, strict custom prompt validation, and full reason_code 0-4 fallback`
- **Funcionalidad añadida:**
  - `src/router.ts`: Se actualizó la llamada a OpenRouter para enviar definición de herramienta `fetch_x402_resource` (`tools` + `tool_choice`), parsear `message.tool_calls[0].function.arguments`, caer de forma segura a `message.content` JSON y, en última instancia, al router heurístico determinístico.
  - `src/app.ts`: `ChatRequestSchema` usa `.superRefine(...)` para exigir `prompt` no vacío cuando `scenario === "custom"`.
  - `src/relayer-client.ts`: El simulador fallback ahora implementa los 5 códigos semánticos congelados de `relayer/spec.md` (`0..=4`) con textos exactos en inglés y un contador monotónico por `owner_pubkey` (`fallbackOwnerNonces`) para derivar `PendingPayment` PDAs realistas en ejecuciones consecutivas.
- **Verificación:** 42/42 pruebas aprobadas (232 aserciones), incluyendo llamada real de *tool calling* contra OpenRouter, y `tsc --noEmit` limpio.

---

## Iteración 3 — Endurecimiento Productivo, Validación Fail-Fast de Configuración, Descubrimiento y CORS Negativo

### `9f5f84c` — `test(agent): [iter-3] log iter-2 audit trail and add TDD production hardening tests`
- **Funcionalidad añadida:** Registro de Iteración 2 en `agent/commits.md` + ADR-006 en `agent/Decisions.md`, y nueva suite TDD `agent/tests/hardening.test.ts` en fase roja cubriendo:
  1. Aislamiento puro de `loadConfig(customEnv)` respecto a `process.env` / `.env` y validación *fail-fast* de `MERCHANT_PUBKEY` y `ATTACKER_PUBKEY`.
  2. Endpoints de descubrimiento `GET /` (para health probes de Render/Railway/Fly.io y jueces) y `GET /api/catalog` (catálogo de recursos x402 v2).
  3. Trazabilidad `X-Request-Id` (generación o eco del cliente) y respuestas JSON estructuradas en `404` / `500`.
  4. Pruebas negativas de CORS rechazando orígenes maliciosos (`https://evil-phishing.example`, `https://intentlock.vercel.app.attacker.com`, `http://intentlock.vercel.app`).

### `658a6cc` — `feat(agent): [iter-3] add fail-fast config, discovery endpoints, structured JSON errors, X-Request-Id, and graceful shutdown`
- **Funcionalidad añadida:**
  - `src/config.ts`: `dotenv.config()` ahora solo se invoca cuando `customEnv === undefined`, y `assertValidPubkey` falla rápido al arrancar si `MERCHANT_PUBKEY` o `ATTACKER_PUBKEY` no son claves base58 válidas de Solana.
  - `src/app.ts`: Se añadieron middleware `X-Request-Id` (expuesto también en `Access-Control-Expose-Headers`), `GET /`, `GET /api/catalog`, `app.notFound()` (JSON `404` estructurado) y `app.onError()` (JSON `500` sin filtrar *stack traces*).
  - `src/index.ts`: Apagado limpio (*graceful shutdown*) ante `SIGINT` y `SIGTERM` tanto en Bun como en Node.js.
  - `Dockerfile`, `.env.example`, `README.md`: Añadido `HEALTHCHECK` en Docker, documentada variable `STRICT_TX_VERIFICATION=true` y actualizados los endpoints y enlaces a `Decisions.md` y `commits.md`.
- **Verificación:** 47/47 pruebas aprobadas (264 aserciones en 7 suites), `tsc --noEmit` + `tsc` sin errores, y smoke tests en vivo en puerto `8081` (`GET /`, `GET /api/catalog`, `404` JSON + `X-Request-Id`, `POST /chat` `custom` con OpenRouter real y cierre limpio por `SIGTERM`).

---

## Iteración 4 — Validación y Endurecimiento para Despliegue en Entorno Operativo

### `cbd0632` — `test(agent): [iter-4] add operational deployment readiness TDD suite`
- **Funcionalidad añadida:** Nueva suite TDD `agent/tests/operational.test.ts` escrita en fase roja para validar requisitos reales de producción (Render, Railway, Fly.io, Cloud Run, Kubernetes):
  1. Comportamiento *fail-closed* en `NODE_ENV=production` (`MOCK_RELAYER_FALLBACK` pasa a `false` por defecto salvo activación explícita).
  2. Validación *fail-fast* de esquemas URL (`http:`/`https:`) en `SOLANA_RPC_URL`, `RELAYER_URL`, `MERCHANT_BASE_URL` y rango de `PORT` (`1..65535`).
  3. Sonda de preparación operativa `GET /ready` distinguiendo `ready` (`200`), `degraded_fallback` (`200`) y `unready` (`503`) según salud de Solana RPC y Relayer.
  4. Soporte `HEAD /health` y `HEAD /` para balanceadores y monitores de uptime.
  5. Cabeceras de seguridad (`nosniff`, `DENY`, `no-referrer`) y prevención de caché intermedia en paywalls x402 (`Cache-Control: no-store`, `Vary: PAYMENT-SIGNATURE`).
  6. Protección contra abuso en `POST /chat`: límite de tamaño de body (`413`), longitud máxima de `prompt` (`400`) y *rate limiting* por IP (`429` + `Retry-After`).
  7. Higiene de contenedor: existencia de `.dockerignore` excluyendo secretos y ejecución sin privilegios (`USER bun`) en `Dockerfile`.

### `ba7801a` — `feat(agent): [iter-4] implement fail-closed production config, /ready probe, security/cache headers, and rate/payload limits`
- **Funcionalidad añadida:**
  - `src/config.ts`: Añadidos `nodeEnv`, `maxBodyBytes` (`16384` por defecto) y `rateLimitRpm` (`60` por defecto), validación estricta de URLs HTTP/HTTPS y enteros positivos, y postura *fail-closed* automática cuando `NODE_ENV=production`.
  - `src/app.ts` & `src/merchant.ts`: Nuevo endpoint `GET /ready` con sondas concurrentes (timeout 2.5s) a Solana RPC y Relayer `/health`, cabeceras globales de seguridad y `Cache-Control: no-store`, `Vary: ..., PAYMENT-SIGNATURE` en endpoints x402, límite de payload (`413`) y `SlidingWindowRateLimiter` acotado por IP (`429` + `Retry-After`).
  - `src/index.ts` & `.env.example`: Registro de `env=` al iniciar, advertencia explícita si `NODE_ENV=production` corre con `MOCK_RELAYER_FALLBACK=true`, y documentación de nuevas variables operativas.

### `9e0d4b5` — `chore(agent): [iter-4] add .dockerignore, non-root Dockerfile user, Node engines, and fresh-checkout dist test`
- **Funcionalidad añadida:**
  - `agent/.dockerignore`: Excluye `.env*`, `*keypair*.json`, `guardian*.json`, `node_modules/`, `dist/`, `tests/` y `.git/` del contexto de Docker.
  - `agent/Dockerfile`: Permisos `--chown=bun:bun` y ejecución como usuario sin privilegios `USER bun`.
  - `agent/package.json` & `agent/README.md`: Declaración `"engines": { "node": ">=20.0.0" }` para *buildpacks* PaaS y guía operativa de despliegue productivo vs. demo standalone.
  - `agent/tests/operational.test.ts`: Test autónomo que compila `dist/` en limpio (`rm -rf dist` seguro en un `git clone` fresco) e importa `dist/app.js` y `dist/config.js` validando modo producción.
- **Verificación:** **55/55 pruebas aprobadas (318 aserciones en 8 suites)**, `tsc --noEmit` + `tsc` limpios, y smoke test en vivo ejecutando el artefacto compilado `dist/index.js` con `NODE_ENV=production` (`HEAD /health` -> `200`, `GET /ready` -> `503 unready` con Relayer apagado y cierre limpio con `SIGTERM`).

---

## Meta-Auditoría Operativa Final (Veredicto de Producción)

Revisión integral contra `agent/spec.md`, `relayer/spec.md`, `web/spec.md`, `ProgramID.md`, `agent/AGENTS.md` y criterios SRE de despliegue cloud:

| Área Auditada | Estado | Evidencia |
| --- | --- | --- |
| Aislamiento estricto en `agent/` | ✅ Cumplido | `git diff --name-only origin/feat/agent..HEAD` contiene únicamente archivos bajo `agent/`. |
| Invariante cero llaves / cero SOL | ✅ Cumplido | Test automatizado escanea `agent/src/*.ts` prohibiendo `Keypair`, `fromSecretKey` y firmas de tx. |
| Contrato x402 v2 + Seguridad Anti-Caché | ✅ Cumplido | Validación Base64 + pubkeys base58 + `Cache-Control: no-store` + `Vary: PAYMENT-SIGNATURE` + `PAYMENT-RESPONSE` verificado. |
| Verificación on-chain Solana Devnet + Anti-Replay | ✅ Cumplido | `getSignatureStatuses` + `getTransaction` verificando delta real al destinatario + `SignatureReplayGuard` acotado. |
| Postura *Fail-Closed* en Producción (`NODE_ENV=production`) | ✅ Cumplido | `MOCK_RELAYER_FALLBACK` cae a `false` por defecto en producción; errores `4xx` vivos del Relayer retornan `422`. |
| Sondas Liveness (`/health`) vs. Readiness (`/ready`) + `HEAD` | ✅ Cumplido | `/health` mantiene contrato congelado; `/ready` verifica RPC + Relayer (`200` / `503`); `HEAD` soportado. |
| Protección de Recursos y Cuotas (`413` / `400` / `429`) | ✅ Cumplido | Límite de body (`16 KB`), `prompt <= 2000` chars y *rate limiter* por IP con `Retry-After`. |
| Contenedor No-Root, `.dockerignore` y Artefacto `dist/` | ✅ Cumplido | `USER bun`, `HEALTHCHECK`, `.dockerignore` blindado y test de `dist/` limpio en *fresh checkout*. |
| Higiene de Secretos y Git | ✅ Cumplido | Sin `push`/`pull`, `agent/.env` ignorado, escaneo de historial Git 100% libre de claves reales. |

> **Veredicto Final:** **SISTEMA APTO Y VALIDADO PARA DESPLIEGUE OPERATIVO.** Todas las pruebas (58/58) y validaciones de artefacto compilado en producción se encuentran aprobadas, incluyendo la Iteración 5 (`ADR-009`: reintentos acotados con *backoff* ante lag de propagación RPC en `api.devnet.solana.com` y `RELAYER_TIMEOUT_MS=35000` alineado con Render y `web/`).
