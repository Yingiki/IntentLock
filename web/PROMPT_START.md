# Ready-to-Use Start Prompt — Branch `feat/web` (`web/`)

You are already on branch `feat/web`. Choose **Option A** (if using an IDE coding agent like Antigravity, Cursor, Claude Code, or Codex) or **Option B** (if pasting into ChatGPT, Claude, or DeepSeek web).

---

## Option A — For IDE Coding Agents (Recommended)
Copy and send this directly in your IDE agent chat:

```text
Voy a construir la interfaz web de mi proyecto IntentLock para la Dev3pack Global Hackathon sobre Solana en la rama `feat/web`. Lee `@[web/AGENTS.md]`, `@[web/spec.md]`, `@[web/idl.json]`, `@[ProgramID.md]` y `@[docs/05-construir-y-entregar.md]`.

Guíame con la sección «Después: la interfaz y la demo en vivo» de `docs/05-construir-y-entregar.md`, sin saltarte pasos ni cambiarlos por otros:
- Trabaja EXCLUSIVAMENTE dentro de la carpeta `web/` como una app Vite + React + TypeScript (nunca modifiques archivos fuera de `web/` para mantener cero conflictos de git).
- El programa Anchor YA ESTÁ DESPLEGADO en Solana Devnet en `AJcZS9TmDeXubyuy9o2dKU5kmXNWtXKWyaDKeJmDVAwT` y su IDL está en `web/idl.json` (muévelo/cópialo a `web/src/idl.json` al crear Vite).
- Usa el wallet adapter de Solana con Phantom en Devnet (`https://api.devnet.solana.com`), fija `"@coral-xyz/anchor": "0.29.0"` exacto en `web/package.json` SIN `^`, envía todos los `u64` como `new BN(...)`, y agrega el polyfill `window.Buffer = Buffer` en `web/src/main.tsx`.
- Dame un paso a la vez y espera a que te cuente cómo me fue. Si te pego un error, corrígelo y devuélveme el archivo completo. Si después de un par de intentos no avanzo por la ruta gratis, recomiéndame pasar a NoahAI con `docs/spec.md`.
- Cada vez que tenga que usar Phantom o pedir SOL de prueba, recuérdame cómo se hace con la sección «Antes de construir».

Primero pregúntame qué tengo listo (Node LTS, Phantom en modo Devnet con SOL de prueba, y cuenta de Vercel al final) y dame el primer paso.
```

---

## Option B — Single All-in-One Prompt for Web Chat AIs (Step 5 + `web/spec.md` + Program ID + IDL Combined)
Copy the entire block below into a new conversation:

```text
Voy a construir la interfaz web en `web/` (rama `feat/web`) de mi proyecto IntentLock para la Dev3pack Global Hackathon sobre Solana. Abajo van mi especificación, la dirección del programa desplegado en Devnet, su IDL completo y el paso 5 del Método Hackathon ChileDAO («Después: la interfaz y la demo en vivo»). Guíame sin saltarte pasos: primero pregúntame qué tengo listo (Node LTS y Phantom en modo Devnet con SOL de prueba), dame un paso a la vez y espera a que te cuente cómo me fue. Si te pego un error, corrígelo y devuélveme el archivo completo con su ruta dentro de `web/`. Si después de un par de intentos no avanzo por la ruta gratis, recomiéndame pasar a NoahAI con la misma especificación. Cada vez que tenga que usar Phantom o pedir SOL de prueba, recuérdame cómo se hace con la sección «Antes de construir».

REGLAS OBLIGATORIAS DE LA RUTA GRATIS Y DEL EQUIPO:
1. Trabaja ÚNICAMENTE dentro de la carpeta `web/` como una app Vite + React + TypeScript (puerto `5173`). Cuando publiquemos en Vercel elegiremos `web` como Root Directory.
2. Usa el wallet adapter de Solana con Phantom en Devnet (`https://api.devnet.solana.com`).
3. Fija `"@coral-xyz/anchor": "0.29.0"` exacto en `web/package.json`, SIN el símbolo `^`, porque el IDL viene en el formato antiguo de Anchor (`0.29`).
4. Envía todos los números `u64` como `new BN(...)` de `@coral-xyz/anchor`.
5. Configura el polyfill `Buffer` en `web/src/main.tsx` (`import { Buffer } from "buffer"; window.Buffer = Buffer;`) antes de importar Solana o Anchor.
6. Usa la menor cantidad de archivos posible y entrégame cada archivo completo con su ruta dentro de `web/`.

Dirección del programa (Solana Devnet):
AJcZS9TmDeXubyuy9o2dKU5kmXNWtXKWyaDKeJmDVAwT

IDL (`web/src/idl.json`):
{"version":"0.1.0","name":"intentlock","instructions":[{"name":"initializePolicy","accounts":[{"name":"owner","isMut":true,"isSigner":true},{"name":"policy","isMut":true,"isSigner":false},{"name":"vault","isMut":false,"isSigner":false},{"name":"systemProgram","isMut":false,"isSigner":false}],"args":[{"name":"maxPerTxLamports","type":"u64"},{"name":"dailyLimitLamports","type":"u64"},{"name":"guardian","type":"publicKey"}]},{"name":"deposit","accounts":[{"name":"owner","isMut":true,"isSigner":true},{"name":"policy","isMut":false,"isSigner":false},{"name":"vault","isMut":true,"isSigner":false},{"name":"systemProgram","isMut":false,"isSigner":false}],"args":[{"name":"amountLamports","type":"u64"}]},{"name":"withdraw","accounts":[{"name":"owner","isMut":true,"isSigner":true},{"name":"policy","isMut":false,"isSigner":false},{"name":"vault","isMut":true,"isSigner":false},{"name":"systemProgram","isMut":false,"isSigner":false}],"args":[{"name":"amountLamports","type":"u64"}]},{"name":"setPaused","accounts":[{"name":"owner","isMut":false,"isSigner":true},{"name":"policy","isMut":true,"isSigner":false}],"args":[{"name":"paused","type":"bool"}]},{"name":"executePayment","accounts":[{"name":"guardian","isMut":true,"isSigner":true},{"name":"policy","isMut":true,"isSigner":false},{"name":"vault","isMut":true,"isSigner":false},{"name":"recipient","isMut":true,"isSigner":false},{"name":"systemProgram","isMut":false,"isSigner":false}],"args":[{"name":"amountLamports","type":"u64"}]},{"name":"escrowPayment","accounts":[{"name":"guardian","isMut":true,"isSigner":true},{"name":"policy","isMut":true,"isSigner":false},{"name":"vault","isMut":true,"isSigner":false},{"name":"pendingPayment","isMut":true,"isSigner":false},{"name":"recipient","isMut":false,"isSigner":false},{"name":"systemProgram","isMut":false,"isSigner":false}],"args":[{"name":"amountLamports","type":"u64"},{"name":"reasonCode","type":"u8"},{"name":"confidenceBps","type":"u16"}]},{"name":"approvePending","accounts":[{"name":"owner","isMut":true,"isSigner":true},{"name":"policy","isMut":false,"isSigner":false},{"name":"guardian","isMut":true,"isSigner":false},{"name":"pendingPayment","isMut":true,"isSigner":false},{"name":"recipient","isMut":true,"isSigner":false}],"args":[]},{"name":"rejectPending","accounts":[{"name":"owner","isMut":true,"isSigner":true},{"name":"policy","isMut":true,"isSigner":false},{"name":"vault","isMut":true,"isSigner":false},{"name":"guardian","isMut":true,"isSigner":false},{"name":"pendingPayment","isMut":true,"isSigner":false}],"args":[]}],"accounts":[{"name":"VaultPolicy","type":{"kind":"struct","fields":[{"name":"owner","type":"publicKey"},{"name":"guardian","type":"publicKey"},{"name":"maxPerTxLamports","type":"u64"},{"name":"dailyLimitLamports","type":"u64"},{"name":"spentTodayLamports","type":"u64"},{"name":"windowStartTs","type":"i64"},{"name":"nonce","type":"u64"},{"name":"paused","type":"bool"},{"name":"policyBump","type":"u8"},{"name":"vaultBump","type":"u8"}]}},{"name":"PendingPayment","type":{"kind":"struct","fields":[{"name":"policy","type":"publicKey"},{"name":"recipient","type":"publicKey"},{"name":"amountLamports","type":"u64"},{"name":"nonce","type":"u64"},{"name":"reasonCode","type":"u8"},{"name":"confidenceBps","type":"u16"},{"name":"createdAt","type":"i64"},{"name":"bump","type":"u8"}]}}],"errors":[{"code":6000,"name":"UnauthorizedOwner","msg":"Only the policy owner can perform this action."},{"code":6001,"name":"UnauthorizedGuardian","msg":"Only the authorized guardian relayer can perform this action."},{"code":6002,"name":"VaultPaused","msg":"Vault is currently paused by the owner."},{"code":6003,"name":"InvalidAmount","msg":"Amount must be greater than zero."},{"code":6004,"name":"InvalidPolicyLimits","msg":"Daily limit must be greater than or equal to max per tx."},{"code":6005,"name":"ExceedsPerTxLimit","msg":"Payment exceeds the per-transaction hard limit."},{"code":6006,"name":"ExceedsDailyLimit","msg":"Payment exceeds the 24-hour daily hard limit."},{"code":6007,"name":"InsufficientVaultBalance","msg":"Vault does not have enough SOL for this payment."},{"code":6008,"name":"BelowRentExempt","msg":"Remaining vault balance would fall below rent-exempt minimum."},{"code":6009,"name":"InsufficientEscrowBalance","msg":"Pending payment escrow has insufficient lamports."},{"code":6010,"name":"InvalidReasonCode","msg":"Invalid semantic reason code (expected 1..=4)."},{"code":6011,"name":"InvalidConfidence","msg":"Confidence basis points must be between 0 and 10000."},{"code":6012,"name":"InvalidRecipient","msg":"Recipient does not match the pending payment record."},{"code":6013,"name":"MathOverflow","msg":"Arithmetic overflow occurred."}]}

MI ESPECIFICACIÓN (`web/spec.md`):
- Idioma de la interfaz: Inglés.
- Tema visual: Consola oscura de seguridad (`#0B0F17` fondo, `#131A26` paneles, `#14F195` verde esmeralda para pagos aprobados/seguros, `#F59E0B` ámbar para pagos en escrow pendientes, `#EF4444` rojo para bloqueos por límite on-chain o fraude), números monoespaciados para SOL, direcciones, latencia en `ms` y confianza `(confidenceBps / 100).toFixed(2) + "%"`.
- Semillas PDA:
  - `policyPda`: `["policy", owner.toBuffer()]`
  - `vaultPda`: `["vault", owner.toBuffer()]`
  - `pendingPda`: `["pending", policyPda.toBuffer(), new BN(nonce).toArrayLike(Buffer, "le", 8)]`
- Dashboard de una sola página con Header + 3 paneles:
  - Header: Logo IntentLock, badge `DEVNET`, dirección `vaultPda` copiable + link a `explorer.solana.com/address/...?cluster=devnet`, y botón Phantom (`WalletMultiButton`).
  - Panel 1 — Vault & Hard Policy: Saldo actual de `vaultPda` en SOL, formulario `Initialize Policy` (`0.05 SOL` max/tx, `0.15 SOL` daily limit, y `Guardian Pubkey` precargado leyendo `GET ${VITE_RELAYER_URL}/health` o usando la pubkey de Phantom si el relayer está apagado), controles `Deposit` / `Withdraw`, barra `Spent Today`, y switch `Pause Vault` (`setPaused`).
  - Panel 2 — Agent Chat & x402 Live Runner: Input de prompt + 3 botones rápidos (*Case 1: Normal 0.01 SOL x402 Purchase*, *Case 2: 0.10 SOL Over-Limit Block*, *Case 3: 0.02 SOL Prompt Injection Under Cap*). Llama a `POST ${VITE_AGENT_URL}/chat` con `{ "owner_pubkey", "scenario": "normal | over_limit | prompt_injection | custom", "prompt" }` (si `VITE_AGENT_URL` está apagado, intenta `POST ${VITE_RELAYER_URL}/pay`; si ambos están apagados y `policy.guardian` es el mismo `owner`, ejecuta `executePayment` / `escrowPayment` directo en Devnet con Phantom como modo demo autónomo). Muestra la traza paso a paso + link a Solana Explorer Devnet.
  - Panel 3 — Escrow Approval Queue: Lista todos los `PendingPayment` PDAs activos (`program.account.pendingPayment.all([{ memcmp: { offset: 8, bytes: policyPda.toBase58() } }])`) mostrando monto en SOL, destinatario, explicación en inglés según `reasonCode` (`1=PROMPT_INJECTION`, `2=RECIPIENT_MISMATCH`, `3=TASK_INTENT_DRIFT`, `4=SUSPICIOUS_AMOUNT_PATTERN`), porcentaje de confianza y botones `Approve` (`approvePending`) y `Reject` (`rejectPending`) firmados con Phantom.

PASO 5 DEL MÉTODO (ANTES DE CONSTRUIR Y DESPUÉS: LA INTERFAZ):
- Antes de construir (Phantom y SOL de prueba): Instala Phantom desde https://phantom.com/download usando una wallet aparte para la hackathon (sin fondos reales; jamás compartas la frase de recuperación). En Configuración -> Developer Settings -> activa Testnet Mode -> elige Solana Devnet. Pide al menos 1 SOL de prueba en https://faucet.solana.com entrando con GitHub (sube el límite de solicitudes).
- Pasos: 1) Confirmar Node LTS, 2) Crear proyecto Vite + React + TypeScript dentro de `web/`, 3) Escribir los archivos completos con `@coral-xyz/anchor` fijo en `0.29.0` sin `^` y `u64` como `BN`, 4) Probar con `npm install` y `npm run dev` + `npm run build`, 5) Subir rama `feat/web` a GitHub sin `node_modules`, 6) Publicar en Vercel (Root Directory = `web`).
```
