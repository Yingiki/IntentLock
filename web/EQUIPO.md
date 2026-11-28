# IntentLock: estado del proyecto y tareas del equipo

Actualizado el sábado 28 de noviembre de 2026. Cierre de entregas: **domingo 29 a las 04:00 (hora de Chile)**. La meta es terminar el sábado en la noche.

Equipo: **Pascal** (relayer, `feat/relayer`), **Nicolás** (agente, `feat/agent`) y **Giovanni** (web, `feat/web`).

## 1. Decisiones que cambian el plan original

La organización pidió dos cosas que cambian la spec:

1. **"No poner logins en la demo. Basta con demostrar los casos de prueba."**
2. **"El contrato queda en bytecode; hay que poder leerlo."**

Lo que decidimos:

| Tema | Antes (spec) | Ahora |
| --- | --- | --- |
| Login | El jurado conecta Phantom y crea su política | **Sin Phantom.** La web usa una **cuenta de demo fija**, ya creada en devnet |
| Casos de prueba | Panel de chat con presets | **3 tarjetas con un botón "Run"** cada una, que llaman al agente |
| Aprobar o rechazar el escrow (caso 3) | El dueño firma con Phantom | **Botones que llaman al relayer**, que firma con la llave del dueño de demo |
| Contrato legible | No estaba | **Subir el IDL on-chain** para que Solana Explorer decodifique las instrucciones |
| Resultados sin backend | Fallback que firmaba con Phantom | **"Agent offline"**. La web nunca inventa resultados |

La llave del dueño en el servidor existe **solo porque es una demo en devnet**. En un producto real el dueño firma con su propia wallet. Esto hay que decirlo en el README.

## 2. Cuenta de demo (ya creada en devnet)

| Rol | Dirección pública |
| --- | --- |
| Dueño de demo | `AysmWTCfbJ8zrYFQPvWpx58z7Ga7fnKurJNZcRzdGNSv` |
| Guardián (relayer) | `ATWNjjcLk1LrT15dgs39XLDXd4ywnpHK8H6NkhRz6SEc` |
| Policy PDA | [`Fj5ugK8m8B25oq4L4Vt49uE5XywoaVQxDSsMGhpaabtB`](https://explorer.solana.com/address/Fj5ugK8m8B25oq4L4Vt49uE5XywoaVQxDSsMGhpaabtB?cluster=devnet) |
| Vault PDA | [`As26p5iXQ85JcbbWS8W7vFFtfiK4fACFezbsndHTKMAf`](https://explorer.solana.com/address/As26p5iXQ85JcbbWS8W7vFFtfiK4fACFezbsndHTKMAf?cluster=devnet) |
| Comerciante (caso 1) | `DeXTwFg7uWay5eZCqU4sGbihiP3QFdbvuxYuQnwQ4nmt` |
| Atacante (caso 3) | `Hfu2NAB4s5pZDBSrmF27d8UvVwZUNa2XKGCBVnPWjrCa` |

- Política: **0,05 SOL por pago**, **0,15 SOL diarios**, **0,3 SOL** en el vault.
- El guardián tiene unos 0,08 SOL para comisiones y la renta del escrow.
- Las llaves privadas (`intentlock-guardian.json` e `intentlock-demo-owner-v2.json`) las tiene Giovanni y se pasan **solo por privado**. **Nunca van al repo.**

El detalle, incluido el primer intento descartado y los scripts para recrear la cuenta, está en [`DEMO_SETUP.md`](DEMO_SETUP.md).

## 3. Lo que ya está hecho

**Web (`web/`, rama `feat/web`)**

- Base Vite + React + TypeScript, con `@coral-xyz/anchor` 0.29.0 exacto y lectura del programa sin wallet.
- Scripts `npm run init-demo` (crear política y depositar) y `npm run withdraw-demo` (retirar del vault).
- **Encabezado** con estilo Solana (degradado de morado a celeste), badge Devnet y links a Explorer.
- **Barra de estado** del vault de demo: saldo, tope por pago, gastado hoy y estado. Lee devnet en vivo y se refresca cada 10 s.
- **3 tarjetas de casos** con botón Run. Llaman a `POST /chat` del agente y muestran los pasos, el veredicto de Bison-1, la confianza, la latencia y el link a la transacción. Si el agente no responde, muestran "Agent offline".
- `npm run build` pasa sin errores.

**On-chain**

- Programa de Pascal desplegado: `AJcZS9TmDeXubyuy9o2dKU5kmXNWtXKWyaDKeJmDVAwT`.
- Cuenta de demo creada y con fondos (ver sección 2).

## 4. Tareas de Pascal (relayer)

1. **Variables del relayer.** Usar las llaves que te pasa Giovanni por privado:
   ```env
   GUARDIAN_KEYPAIR_PATH=./intentlock-guardian.json        # firma execute_payment y escrow_payment
   DEMO_OWNER_KEYPAIR_PATH=./intentlock-demo-owner-v2.json # firma approve_pending y reject_pending
   ```
   Agrega `*.json` de llaves al `.gitignore` antes del primer commit.
2. **`GET /health` y `POST /pay`**, tal como están en `relayer/spec.md`. `/health` debe devolver `guardian_pubkey: ATWNjjcLk1LrT15dgs39XLDXd4ywnpHK8H6NkhRz6SEc`.
3. **Dos endpoints nuevos para el escrow** (la web ya los va a llamar):
   - `POST /approve` con body `{ "pending_pda": "<BASE58>" }` → firma `approve_pending` con el dueño de demo.
     - Cuentas: `owner`, `policy`, `guardian`, `pendingPayment`, `recipient`, donde `recipient` sale de la cuenta `PendingPayment`.
   - `POST /reject` con el mismo body → firma `reject_pending`.
     - Cuentas: `owner`, `policy`, `vault`, `guardian`, `pendingPayment`.
   - Respuesta de los dos:
     ```json
     { "status": "approved | rejected", "tx_signature": "<BASE58>", "explorer_url": "https://explorer.solana.com/tx/<SIG>?cluster=devnet" }
     ```
4. **CORS habilitado** para la URL de Vercel de la web (o para todos los orígenes, mientras dure la demo).
5. **Subir el IDL on-chain.** Solo puedes hacerlo tú, porque eres la *upgrade authority*:
   - En beta.solpg.io (el mismo navegador donde desplegaste) → **Build & Deploy** → **IDL** → **Upload**.
   - Para confirmar la authority: `solana program show AJcZS9TmDeXubyuy9o2dKU5kmXNWtXKWyaDKeJmDVAwT --url devnet`.
   - Prueba de que quedó: en Explorer, el programa muestra la pestaña **Anchor Program IDL**, y las transacciones de la demo muestran el nombre de cada instrucción en vez de "Unknown".
6. **Desplegar el relayer con HTTPS** (por ejemplo en Railway) y pasarle la URL a Giovanni para `VITE_RELAYER_URL`. Una web en Vercel (HTTPS) no puede llamar a `http://localhost`.

## 5. Tareas de Nicolás (agente)

1. **`POST /chat` y `GET /health`**, tal como están en `agent/spec.md`. La web envía:
   ```json
   { "owner_pubkey": "AysmWTCfbJ8zrYFQPvWpx58z7Ga7fnKurJNZcRzdGNSv", "scenario": "normal | over_limit | prompt_injection", "prompt": "..." }
   ```
   La web lee `steps` y `relayer_result`, así que hay que respetar el formato de la spec.
2. **Comerciantes de demo:** `/api/report` (0,01 SOL al comerciante), `/api/expensive` (0,10 SOL) y `/api/poisoned` (0,02 SOL al atacante, con el texto de prompt injection).
3. **CORS habilitado** para la URL de Vercel de la web.
4. **Desplegar con HTTPS** (por ejemplo en Railway) y pasarle la URL a Giovanni para `VITE_AGENT_URL`. El agente necesita `RELAYER_URL` apuntando al relayer desplegado de Pascal.

## 6. Tareas de Giovanni (web)

- [ ] Cola de pagos retenidos, con Aprobar y Rechazar (llama a `/approve` y `/reject` del relayer).
- [ ] Publicar en Vercel con **Root Directory = `web`** y las variables `VITE_PROGRAM_ID`, `VITE_SOLANA_RPC_URL`, `VITE_DEMO_OWNER`, `VITE_RELAYER_URL` y `VITE_AGENT_URL`.
- [ ] Probar los 3 casos de punta a punta cuando el relayer y el agente estén arriba.
- [ ] Capturas para el formulario y el README.

## 7. Para todos antes de entregar

- [ ] Repo **público**, sin llaves ni `.env` (revisar con `git log -p | grep -i "secret\|BEGIN\|\[[0-9]*,[0-9]*"` antes de abrirlo).
- [ ] Unir `feat/relayer`, `feat/agent` y `feat/web` en `main`.
- [ ] README con diagrama, Program ID, links de la demo, del IDL on-chain y de transacciones de los 3 casos.
- [ ] Video de menos de 3 minutos (guion en `docs/video-script.md`).
- [ ] Formulario de Dev3pack con los links abiertos en una ventana privada para comprobar que son públicos.
