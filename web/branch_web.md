# Branch Guide — `feat/web` (Teammate 3: Web Console & Vercel Deploy)

## 1. Switch to Your Pre-Created Git Branch
```bash
git fetch origin
git checkout feat/web
```
**Rule:** Work **only** inside the `web/` folder so merging into `main` produces zero conflicts with `relayer/` and `agent/`.
**Fastest start:** Open `web/PROMPT_START.md` — it already has the complete ChileDAO Step 5 prompt + `web/spec.md` + `Program ID` + `idl.json` combined into one copy-paste prompt!

---

## 2. How This Branch Connects to Paso 5 (Método Hackathon ChileDAO)
- In `docs/05-construir-y-entregar.md`, **Steps 1–8 of «Meta mínima» (Anchor program on Devnet) are ALREADY DONE** (`Program ID`: `AJcZS9TmDeXubyuy9o2dKU5kmXNWtXKWyaDKeJmDVAwT`, IDL at `../idl.json`).
- Your branch executes **«Después: la interfaz y la demo en vivo» (Steps 1–6)** inside the `web/` folder!

---

## 3. Copy-Paste Kickoff Prompt for Your AI
Reference `@[web/AGENTS.md]`, `@[web/spec.md]`, `@[web/branch_web.md]`, `@[idl.json]`, and `@[docs/05-construir-y-entregar.md]` in your coding agent (or paste them into ChatGPT/Claude/DeepSeek) with this prompt:

```text
Voy a construir la interfaz web en `web/` (rama `feat/web`) de nuestro proyecto IntentLock para la Dev3pack Global Hackathon sobre Solana, siguiendo la sección «Después: la interfaz y la demo en vivo» de `docs/05-construir-y-entregar.md` (dame un paso a la vez, espera a que te cuente cómo me fue, devuélveme archivos completos si hay un error, y recuérdame cómo usar Phantom y pedir SOL de prueba según «Antes de construir» cada vez que haga falta).

IMPORTANTE:
1. El programa Anchor YA ESTÁ DESPLEGADO en Solana Devnet en `AJcZS9TmDeXubyuy9o2dKU5kmXNWtXKWyaDKeJmDVAwT` y su IDL está en `idl.json` (cópialo a `web/src/idl.json`).
2. Trabaja ÚNICAMENTE dentro de la carpeta `web/` como una app Vite + React + TypeScript.
3. Aplica obligatoriamente las reglas de `docs/05-construir-y-entregar.md` y `web/AGENTS.md`:
   - Usa el wallet adapter de Solana con Phantom en Devnet.
   - Fija `"@coral-xyz/anchor": "0.29.0"` exacto en `web/package.json`, SIN el símbolo `^`.
   - Envía todos los `u64` como `new BN(...)`.
   - Configura el polyfill de `Buffer` en el navegador (`window.Buffer = Buffer`) en `src/main.tsx`.
   - Usa pocos archivos, claros y completos, implementando los 3 paneles y el modo conectado (`VITE_AGENT_URL` / `VITE_RELAYER_URL`) + fallback standalone descritos en `web/spec.md`.
4. Si después de un par de intentos nos trabamos sin avanzar por la ruta gratis, recomiéndame pasar a NoahAI con `docs/spec.md`.

Primero pregúntame si tengo Node LTS y Phantom en modo Devnet con SOL de prueba listos, y dame el primer paso.
```

---

## 4. Phantom & Devnet SOL Reminder (From «Antes de construir»)
Before running `npm run dev` inside `web/`:
1. Install Phantom from https://phantom.com/download and use a **separate hackathon wallet** (never a personal wallet with real funds; never share your recovery phrase).
2. In Phantom: **Settings → Developer Settings → enable Testnet Mode → choose Solana Devnet**.
3. Copy your address and request **at least 1 SOL** at https://faucet.solana.com **signing in with GitHub** (raises the limit above 2 requests per 8 hours).

---

## 5. Local Testing & Deploying to Vercel (Paso 4, 5 & 6)
1. Test locally inside `web/`:
   ```bash
   cd web
   npm install
   npm run dev
   ```
   Open `http://localhost:5173` and test Panel 1 (Initialize Policy + Deposit), Panel 2 (all 3 presets), and Panel 3 (Approve / Reject in Phantom).
2. Verify production build succeeds cleanly before pushing:
   ```bash
   npm run build
   ```
3. Commit & push `feat/web` (**never** upload `node_modules` or `.env`):
   ```bash
   git add web/
   git commit -m "feat(web): add IntentLock Vite React security console"
   git push -u origin feat/web
   ```
4. **Publish on Vercel (Step 6):**
   - Sign in to https://vercel.com with GitHub, import the repository, and **set Root Directory to `web`**.
   - Add environment variables (`VITE_PROGRAM_ID`, `VITE_SOLANA_RPC_URL`, and once merged, your teammates' deployed `VITE_RELAYER_URL` and `VITE_AGENT_URL`).
   - Click **Deploy** to get your live `*.vercel.app` link!
