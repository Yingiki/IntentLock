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

*(En progreso — commits registrados a continuación a medida que se completan)*
