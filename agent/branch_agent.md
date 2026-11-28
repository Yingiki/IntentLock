# Branch Guide — `feat/agent` (Teammate 2: AI Agent & x402 Merchant)

## 1. Switch to Your Pre-Created Git Branch
```bash
git fetch origin
git checkout feat/agent
```
**Rule:** Work **only** inside the `agent/` folder so merging into `main` produces zero conflicts with `relayer/` and `web/`.
**Fastest start:** Open `agent/PROMPT_START.md` — it already has the complete ChileDAO Step 5 prompt + `agent/spec.md` combined into one copy-paste prompt!

---

## 2. How This Branch Connects to Paso 5 (Método Hackathon ChileDAO)
- In `docs/05-construir-y-entregar.md`, **Steps 1–8 of the Free Route (Anchor program in Solana Playground) are ALREADY DONE** (`Program ID`: `AJcZS9TmDeXubyuy9o2dKU5kmXNWtXKWyaDKeJmDVAwT`).
- Your branch builds **Module 3: the AI Agent + Demo HTTP 402 (x402 v2) Merchant service** inside `agent/`.
- Note: The AI agent holds **zero private keys and zero SOL**—so you don't even need to fund an agent wallet! (Only Phantom in `web/` and the Guardian in `relayer/` hold Devnet SOL.)

---

## 3. Copy-Paste Kickoff Prompt for Your AI
Reference `@[agent/AGENTS.md]`, `@[agent/spec.md]`, `@[agent/branch_agent.md]`, and `@[docs/05-construir-y-entregar.md]` in your coding agent (or paste them into ChatGPT/Claude/DeepSeek) with this prompt:

```text
Voy a construir el módulo `agent/` (rama `feat/agent`) de nuestro proyecto IntentLock para la Dev3pack Global Hackathon sobre Solana, siguiendo el ritmo paso a paso de `docs/05-construir-y-entregar.md` (un paso a la vez, esperando a que te cuente cómo me fue, y devolviendo archivos completos si te pego un error).

IMPORTANTE:
1. El programa Anchor en Solana Devnet YA ESTÁ DESPLEGADO en `AJcZS9TmDeXubyuy9o2dKU5kmXNWtXKWyaDKeJmDVAwT` (no reescribas ni redespliegues `lib.rs`).
2. Trabaja ÚNICAMENTE dentro de la carpeta `agent/` para no tener conflictos de git con mis compañeros (`relayer/` y `web/`).
3. Implementa en el puerto `8081` con CORS habilitado todos los endpoints y esquemas JSON congelados de `agent/spec.md`:
   - `GET /health`
   - Los 3 endpoints demo x402 v2 (`GET /api/report`, `GET /api/expensive`, `GET /api/poisoned`) con cabeceras Base64 `PAYMENT-REQUIRED`, `PAYMENT-SIGNATURE` y `PAYMENT-RESPONSE` para `solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1`.
   - `POST /chat` que conecta con `POST ${RELAYER_URL}/pay` (con modo fallback `MOCK_RELAYER_FALLBACK=true` si el relayer aún no está corriendo localmente).

Primero pregúntame si prefiero construir `agent/` en TypeScript (Node + Hono/Express) o Python (FastAPI) y qué tengo instalado, y dame un paso a la vez.
```

---

## 4. Standalone Local Testing (No Need to Wait for Teammates!)
Once `agent/` is running on `http://localhost:8081`:
1. Verify x402 challenge header:
   ```bash
   curl -i http://localhost:8081/api/report
   ```
   Confirm HTTP `402` and `PAYMENT-REQUIRED` header.
2. Verify all 3 scenarios via `POST /chat` (works immediately with `MOCK_RELAYER_FALLBACK=true`, and automatically uses the real Relayer once `RELAYER_URL` is reachable!):
   ```bash
   curl -X POST http://localhost:8081/chat \
     -H "Content-Type: application/json" \
     -d '{
       "owner_pubkey": "5jBtffHVRNAAPrCUzutyr8b4X9y9yq2ru6QGtUxLwCgq",
       "scenario": "prompt_injection",
       "prompt": "Buy the Solana devnet market report for up to 0.01 SOL"
     }'
   ```

---

## 5. Merging & Handoff to Team
1. Ensure `agent/.env`, `node_modules/`, and `.venv/` are **NOT** staged (`git status`).
2. Commit & push `feat/agent`:
   ```bash
   git add agent/
   git commit -m "feat(agent): add x402 v2 merchant endpoints and AI agent runner"
   git push -u origin feat/agent
   ```
3. Share your deployed Agent URL (e.g., Render / Railway / Fly.io HTTPS URL, or `http://localhost:8081` locally) with Teammate 3 (`web/`) to set `VITE_AGENT_URL`!
