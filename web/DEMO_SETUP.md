# Cuenta de demo y decisiones de la web

Este documento resume lo que se decidió y se preparó para la demo de IntentLock en `feat/web`, y lo que falta.

## Decisiones

Las tomamos a partir de lo que pidió la organización: **sin logins en la demo, basta con mostrar los casos de prueba**.

| Tema | Decisión |
| --- | --- |
| Login | El jurado **no conecta Phantom**. La web lee una cuenta de demo fija en devnet. |
| Casos de prueba | Los 3 casos (pago normal, bloqueo por tope, prompt injection) se ejecutan con **un botón cada uno**, que llama al agente (`POST /chat`). |
| Pago retenido (caso 3) | Aprobar y Rechazar son botones que llaman al **relayer**, que firma con la llave del dueño de demo. |
| Estilo | Estilo Solana: fondo oscuro con degradado de morado a celeste. |
| Contrato legible | El programa en devnet es bytecode. Para que el jurado lo lea, Pascal sube el IDL on-chain (Playground → IDL → Upload, o `anchor idl init`). Así Solana Explorer decodifica cada instrucción. |

La llave del dueño en el servidor existe **solo porque es una demo en devnet**. En un producto real, el dueño firma con su propia wallet.

## Wallets

| Rol | Dirección pública | Dónde vive la llave privada |
| --- | --- | --- |
| Dueño de demo | `37WMv2Lk4nRio8r7Zp1iqXUf6cDiwfoVtkEpqvjWP1nk` | `~/intentlock-demo-owner.json` en el computador de Giovanni; copia en el `.env` del relayer (nunca en el repo) |
| Guardián (relayer) | Pendiente: la genera Pascal | `.env` del relayer |
| Comerciante (caso 1) | `DeXTwFg7uWay5eZCqU4sGbihiP3QFdbvuxYuQnwQ4nmt` | No se necesita |
| Atacante (caso 3) | `Hfu2NAB4s5pZDBSrmF27d8UvVwZUNa2XKGCBVnPWjrCa` | No se necesita |

## Lo que ya está hecho

1. **Base de `web/`** (Vite + React + TypeScript): conexión a devnet, IDL, cliente Anchor 0.29 de solo lectura, PDAs y textos de `reason_code`. `npm run build` pasa y la web encuentra el programa en devnet.
2. **Wallet del dueño de demo** creada con `solana-keygen` y fondeada con **0,5 SOL** desde Phantom.
3. **Script `scripts/init-demo.mjs`** para crear la política y depositar. Probado en modo `--dry-run`: las cuentas y los datos coinciden con el programa.

## Lo que falta

- [ ] Pascal genera la llave del guardián y comparte su **dirección pública**.
- [ ] Mandarle 0,5 SOL al guardián desde Phantom (paga comisiones y la renta del escrow).
- [ ] Correr el script para crear la política de demo y depositar.
- [ ] Pascal agrega `POST /approve` y `POST /reject` al relayer, con `{ "pending_pda": "..." }`.
- [ ] Pascal sube el IDL on-chain.
- [ ] Interfaz de la web con los 3 casos.

## Cómo crear la política de demo

El guardián **no se puede cambiar** después de crear la política. Revisa su dirección antes de correr esto.

```bash
cd web
# 1. Prueba sin enviar nada
npm run init-demo -- --owner ~/intentlock-demo-owner.json --guardian <PUBKEY_DEL_GUARDIAN> --dry-run
# 2. Envía las transacciones
npm run init-demo -- --owner ~/intentlock-demo-owner.json --guardian <PUBKEY_DEL_GUARDIAN>
```

Valores por defecto: **0,05 SOL** por pago, **0,15 SOL** diarios y **0,3 SOL** de depósito. Se cambian con `--max`, `--daily` y `--deposit`. Si la política ya existe, el script no la vuelve a crear: solo revisa que el guardián coincida y deposita.

El script imprime los links a Solana Explorer y la línea `VITE_DEMO_OWNER=...` para la web y el agente.

## Variables de entorno de la web

Ver `.env.example`. La nueva es:

```env
VITE_DEMO_OWNER=37WMv2Lk4nRio8r7Zp1iqXUf6cDiwfoVtkEpqvjWP1nk
```
