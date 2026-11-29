# IntentLock: project status and team tasks

Updated Saturday, November 28, 2026. Submission deadline: **Sunday 29 at 04:00 (Chile time)**. The goal is to finish on Saturday night.

Team: **Pascal** (relayer, `feat/relayer`), **Nicolás** (agent, `feat/agent`) and **Giovanni** (web, `feat/web`).

## 1. Decisions that change the original plan

The organizers asked for two things that change the spec:

1. **"No logins in the demo. Just demonstrate the test cases."**
2. **"The contract is bytecode; it has to be readable."**

What we decided:

| Topic | Before (spec) | Now |
| --- | --- | --- |
| Login | Judges connect Phantom and create their policy | **No Phantom.** The web uses a **fixed demo account**, already created on devnet |
| Test cases | Chat panel with presets | **3 cards with a "Run" button** each, which call the agent |
| Approve or reject the escrow (case 3) | The owner signs with Phantom | **Buttons that call the relayer**, which signs with the demo owner's key |
| Readable contract | Not planned | **Upload the IDL on-chain** so Solana Explorer decodes the instructions |
| Results without a backend | Fallback that signed with Phantom | **"Agent offline"**. The web never fakes results |

The owner key lives on the server **only because this is a devnet demo**. In a real product the owner signs with their own wallet. The README must say this.

### Optional: use your own wallet

The demo vault stays the default, so nobody has to log in. Visitors who want proof that it really works can click **"Use your own wallet"**:

1. Phantom connects (Testnet Mode, Solana Devnet).
2. If the wallet has no policy, **"Create my vault"** signs one transaction: `initialize_policy` (0.05 SOL per payment, 0.15 SOL daily, guardian = the relayer's `guardian_pubkey` from `GET /health`) plus `deposit` of 0.1 SOL.
3. The three **Run** buttons send the visitor's wallet as `owner_pubkey`, and the relayer signs as guardian, exactly like the demo.
4. **Approve / Reject are signed in the visitor's own Phantom**: the relayer never holds their key. This is how a real deployment works.
5. **"Withdraw my SOL"** empties their vault back to their wallet; **"Back to demo vault"** returns to the shared demo.

## 2. Demo account (already created on devnet)

| Role | Public address |
| --- | --- |
| Demo owner | `AysmWTCfbJ8zrYFQPvWpx58z7Ga7fnKurJNZcRzdGNSv` |
| Guardian (relayer) | `ATWNjjcLk1LrT15dgs39XLDXd4ywnpHK8H6NkhRz6SEc` |
| Policy PDA | [`Fj5ugK8m8B25oq4L4Vt49uE5XywoaVQxDSsMGhpaabtB`](https://explorer.solana.com/address/Fj5ugK8m8B25oq4L4Vt49uE5XywoaVQxDSsMGhpaabtB?cluster=devnet) |
| Vault PDA | [`As26p5iXQ85JcbbWS8W7vFFtfiK4fACFezbsndHTKMAf`](https://explorer.solana.com/address/As26p5iXQ85JcbbWS8W7vFFtfiK4fACFezbsndHTKMAf?cluster=devnet) |
| Merchant (case 1) | `DeXTwFg7uWay5eZCqU4sGbihiP3QFdbvuxYuQnwQ4nmt` |
| Attacker (case 3) | `Hfu2NAB4s5pZDBSrmF27d8UvVwZUNa2XKGCBVnPWjrCa` |

- Policy: **0.05 SOL per payment**, **0.15 SOL per day**, **0.3 SOL** in the vault.
- The guardian was topped up to about 1.08 SOL for fees and escrow rent.
- The private keys (`intentlock-guardian.json` and `intentlock-demo-owner-v2.json`) are shared **privately only**. **They never go into the repo.**

The details, including the discarded first attempt and the scripts to recreate the account, are in [`DEMO_SETUP.md`](DEMO_SETUP.md).

## 3. Done

**Web (`web/`, branch `feat/web`)**

- Vite + React + TypeScript base, with `@coral-xyz/anchor` pinned to 0.29.0 and wallet-less program reads.
- Scripts `npm run init-demo` (create the policy and deposit) and `npm run withdraw-demo` (withdraw from the vault).
- **Header** in Solana style (purple-to-cyan gradient), Devnet badge and Explorer links.
- **Status bar** for the demo vault: balance, per-payment cap, spent today and status. Reads devnet live and refreshes every 10 s.
- **3 case cards** with a Run button. They call the agent's `POST /chat` and show the steps, the Bison-1 verdict, confidence, latency and the transaction link. If the agent does not respond, they show "Agent offline".
- **Escrow queue** with Approve and Reject, calling the relayer's `/approve` and `/reject`. Refreshes every 10 s and after every case run.
- `npm run build` passes with no errors.

**Relayer and on-chain**

- Pascal's program is deployed: `AJcZS9TmDeXubyuy9o2dKU5kmXNWtXKWyaDKeJmDVAwT`.
- Demo account created and funded (see section 2).
- The relayer exposes `POST /approve` and `POST /reject`, verified end to end on devnet.
- IDL uploaded on-chain.

## 4. Pascal's tasks (relayer)

1. **Relayer variables.** Use the keys Giovanni shares privately:
   ```env
   GUARDIAN_KEYPAIR_PATH=./intentlock-guardian.json        # signs execute_payment and escrow_payment
   DEMO_OWNER_KEYPAIR_PATH=./intentlock-demo-owner-v2.json # signs approve_pending and reject_pending
   ```
   Add the key `*.json` files to `.gitignore` before the first commit.
2. **`GET /health` and `POST /pay`**, as defined in `relayer/spec.md`. `/health` must return `guardian_pubkey: ATWNjjcLk1LrT15dgs39XLDXd4ywnpHK8H6NkhRz6SEc`.
3. **Two new escrow endpoints** (the web calls them):
   - `POST /approve` with body `{ "pending_pda": "<BASE58>" }` → signs `approve_pending` with the demo owner.
     - Accounts: `owner`, `policy`, `guardian`, `pendingPayment`, `recipient`, where `recipient` comes from the `PendingPayment` account.
   - `POST /reject` with the same body → signs `reject_pending`.
     - Accounts: `owner`, `policy`, `vault`, `guardian`, `pendingPayment`.
   - Response for both:
     ```json
     { "status": "approved | rejected", "tx_signature": "<BASE58>", "explorer_url": "https://explorer.solana.com/tx/<SIG>?cluster=devnet" }
     ```
4. **CORS enabled** for the web's Vercel URL (or for all origins while the demo runs).
5. **Upload the IDL on-chain.** Only you can do it, because you are the *upgrade authority*:
   - On beta.solpg.io (the same browser you deployed from) → **Build & Deploy** → **IDL** → **Upload**.
   - To confirm the authority: `solana program show AJcZS9TmDeXubyuy9o2dKU5kmXNWtXKWyaDKeJmDVAwT --url devnet`.
   - Proof it worked: on Explorer, the program shows the **Anchor Program IDL** tab, and the demo transactions show each instruction's name instead of "Unknown".
6. **Deploy the relayer over HTTPS** (for example on Railway) and send the URL to Giovanni for `VITE_RELAYER_URL`. A web app on Vercel (HTTPS) cannot call `http://localhost`.

## 5. Nicolás's tasks (agent)

1. **`POST /chat` and `GET /health`**, as defined in `agent/spec.md`. The web sends:
   ```json
   { "owner_pubkey": "AysmWTCfbJ8zrYFQPvWpx58z7Ga7fnKurJNZcRzdGNSv", "scenario": "normal | over_limit | prompt_injection", "prompt": "..." }
   ```
   The web reads `steps` and `relayer_result`, so the spec format must be respected.
2. **Demo merchants:** `/api/report` (0.01 SOL to the merchant), `/api/expensive` (0.10 SOL) and `/api/poisoned` (0.02 SOL to the attacker, with the prompt injection text).
3. **CORS enabled** for the web's Vercel URL.
4. **Deploy over HTTPS** (for example on Railway) and send the URL to Giovanni for `VITE_AGENT_URL`. The agent needs `RELAYER_URL` pointing to Pascal's deployed relayer.

## 6. Giovanni's tasks (web)

- [x] Escrow queue, with Approve and Reject (calls the relayer's `/approve` and `/reject`).
- [ ] Deploy to Vercel with **Root Directory = `web`** and the variables `VITE_PROGRAM_ID`, `VITE_SOLANA_RPC_URL`, `VITE_DEMO_OWNER`, `VITE_RELAYER_URL` and `VITE_AGENT_URL`.
- [ ] Test the 3 cases end to end once the relayer and agent are up.
- [ ] Screenshots for the form and the README.

## 7. Everyone, before submitting

- [ ] **Public** repo, with no keys or `.env` files (check with `git log -p | grep -i "secret\|BEGIN\|\[[0-9]*,[0-9]*"` before opening it).
- [ ] Merge `feat/relayer`, `feat/agent` and `feat/web` into `main`.
- [ ] README with the diagram, Program ID, demo links, the on-chain IDL link and transaction links for the 3 cases.
- [ ] Video under 3 minutes (script in `docs/video-script.md`).
- [ ] Dev3pack form, with the links opened in a private window to check they are public.
