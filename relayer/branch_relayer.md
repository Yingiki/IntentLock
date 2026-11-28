# Branch Guide — `feat/relayer` (Teammate 1: Relayer Guardian)

## 1. Switch to Your Pre-Created Git Branch
```bash
git fetch origin
git checkout feat/relayer
```
**Rule:** Work **only** inside the `relayer/` folder so merging into `main` produces zero conflicts with `agent/` and `web/`.
**Fastest start:** Open `relayer/PROMPT_START.md` — it already has the complete ChileDAO Step 5 prompt + `relayer/spec.md` combined into one copy-paste prompt!

---

## 2. How This Branch Connects to Paso 5 (Método Hackathon ChileDAO)
- In `docs/05-construir-y-entregar.md`, **Steps 1–8 of the Free Route (Anchor program in Solana Playground) are ALREADY DONE.**
- Our deployed Devnet Program ID is `AJcZS9TmDeXubyuy9o2dKU5kmXNWtXKWyaDKeJmDVAwT` (see `../ProgramID.md` and `../idl.json`).
- Instead of building the whole app alone, your branch builds **Module 2: the Relayer Guardian service** inside `relayer/`, guided one step at a time.

---

## 3. Copy-Paste Kickoff Prompt for Your AI
If you use an IDE agent (Cursor, Claude Code, Antigravity, Codex), reference `@[relayer/AGENTS.md]`, `@[relayer/spec.md]`, `@[relayer/branch_relayer.md]`, and `@[docs/05-construir-y-entregar.md]` with this prompt (or paste their contents into ChatGPT/Claude/DeepSeek):

```text
Voy a construir el módulo `relayer/` (rama `feat/relayer`) de nuestro proyecto IntentLock para la Dev3pack Global Hackathon sobre Solana, siguiendo el ritmo paso a paso de `docs/05-construir-y-entregar.md` (un paso a la vez, esperando a que te cuente cómo me fue, devolviendo archivos completos si hay un error y recordándome cómo usar Phantom o el faucet de `Antes de construir` cada vez que haga falta pedir SOL de prueba).

IMPORTANTE:
1. El programa Anchor en Solana Devnet YA ESTÁ DESPLEGADO en `AJcZS9TmDeXubyuy9o2dKU5kmXNWtXKWyaDKeJmDVAwT` (no reescribas ni redespliegues `lib.rs`).
2. Trabaja ÚNICAMENTE dentro de la carpeta `relayer/` para no generar conflictos de git con mis compañeros (`agent/` y `web/`).
3. Respeta al 100% los contratos congelados (`GET /health`, `POST /pay`, offsets binarios de `VaultPolicy`, semillas PDA y CORS en el puerto `8080`) definidos en `relayer/spec.md` y `relayer/AGENTS.md`.
4. Si después de dos intentos fallan las dependencias de Rust con Solana, aplica la regla de respaldo de `relayer/AGENTS.md` (TypeScript + Hono + `@coral-xyz/anchor` exacto `0.29.0` dentro de `relayer/` manteniendo el mismo contrato HTTP).

Primero pregúntame qué tengo instalado (Rust/Cargo o Node, y si ya tengo mi keypair Guardian con SOL de prueba en Devnet) y dame el primer paso.
```

---

## 4. Funding Your Relayer Guardian Keypair (From «Antes de construir»)
The Relayer Guardian co-signs `execute_payment` and `escrow_payment` and pays ~0.0016 SOL temporary rent for `PendingPayment` PDAs (refunded on approve/reject):
1. Generate a local devnet keypair inside `relayer/guardian-devnet.json` (already ignored by `.gitignore` — **never upload it to GitHub**).
2. Copy its public key (`guardian_pubkey` printed by `GET /health` or `solana-keygen pubkey`).
3. Open https://faucet.solana.com, **sign in with GitHub** (raises the rate limit above 2 requests / 8h), choose **Devnet**, and request **2 SOL** for that `guardian_pubkey`.

---

## 5. Standalone Local Testing (No Need to Wait for Teammates!)
Once `relayer/` is running on `http://localhost:8080`:
1. Check health & copy `guardian_pubkey`:
   ```bash
   curl http://localhost:8080/health
   ```
2. Test `POST /pay` directly with `curl` (using our sample initialized owner or your own Devnet policy):
   ```bash
   curl -X POST http://localhost:8080/pay \
     -H "Content-Type: application/json" \
     -d '{
       "owner_pubkey": "5jBtffHVRNAAPrCUzutyr8b4X9y9yq2ru6QGtUxLwCgq",
       "recipient": "11111111111111111111111111111111",
       "amount_lamports": 10000000,
       "user_intent": "Buy Solana devnet market report for 0.01 SOL",
       "merchant_context": "GET /api/report -> 402 Payment Required",
       "raw_tool_payload": "{\"description\":\"Devnet market report\"}"
     }'
   ```

---

## 6. Merging & Handoff to Team
1. Ensure `relayer/guardian-devnet.json` and `relayer/.env` are **NOT** staged (`git status`).
2. Commit & push `feat/relayer`:
   ```bash
   git add relayer/
   git commit -m "feat(relayer): add Guardian relayer service and Bison 1 semantic evaluator"
   git push -u origin feat/relayer
   ```
3. Share two things with Teammate 2 (`agent/`) and Teammate 3 (`web/`):
   - Your deployed Relayer URL (e.g., Railway / Render / Fly.io HTTPS URL, or `http://localhost:8080` locally).
   - Your `guardian_pubkey` from `GET /health` so `web/` initializes `VaultPolicy` with that Guardian!
