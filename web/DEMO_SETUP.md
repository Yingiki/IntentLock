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
| Dueño de demo | `AysmWTCfbJ8zrYFQPvWpx58z7Ga7fnKurJNZcRzdGNSv` | `~/intentlock-demo-owner-v2.json` (Giovanni); copia en el `.env` del relayer para aprobar y rechazar. Nunca en el repo |
| Guardián (relayer) | `ATWNjjcLk1LrT15dgs39XLDXd4ywnpHK8H6NkhRz6SEc` | `~/intentlock-guardian.json` (Giovanni); copia en el `.env` del relayer. Nunca en el repo |
| Comerciante (caso 1) | `DeXTwFg7uWay5eZCqU4sGbihiP3QFdbvuxYuQnwQ4nmt` | No se necesita |
| Atacante (caso 3) | `Hfu2NAB4s5pZDBSrmF27d8UvVwZUNa2XKGCBVnPWjrCa` | No se necesita |

## Cuentas on-chain de la demo (devnet)

| Cuenta | Dirección |
| --- | --- |
| Policy PDA | [`Fj5ugK8m8B25oq4L4Vt49uE5XywoaVQxDSsMGhpaabtB`](https://explorer.solana.com/address/Fj5ugK8m8B25oq4L4Vt49uE5XywoaVQxDSsMGhpaabtB?cluster=devnet) |
| Vault PDA | [`As26p5iXQ85JcbbWS8W7vFFtfiK4fACFezbsndHTKMAf`](https://explorer.solana.com/address/As26p5iXQ85JcbbWS8W7vFFtfiK4fACFezbsndHTKMAf?cluster=devnet) |

Política: 0,05 SOL por pago, 0,15 SOL diarios, 0,3 SOL depositados.

- `initializePolicy`: [tx](https://explorer.solana.com/tx/4A6FQZFtYT8AtQ3ttngdAM2PovEPkFTYaxKg7d1MMPpHD1oo8U9EUw2z6XA3bXwEbBCC4Msp2SdkgwwzwbcxxwEF?cluster=devnet)
- `deposit`: [tx](https://explorer.solana.com/tx/5exGGRL1gAyXUNBK1UgCzHNMYtqLWw8Mx7aQ38RjWKz8AAkVj3rHwhgjzFXnV4RfdrLZF8UQLYq7sVP6EcJ8HcFg?cluster=devnet)

### Primer intento (descartado)

La primera política se creó por error con dueño y guardián iguales (`37WMv2Lk4nRio8r7Zp1iqXUf6cDiwfoVtkEpqvjWP1nk`). Como el programa no permite cambiar el guardián, se retiraron sus 0,3 SOL con `npm run withdraw-demo` y se creó una política nueva con un guardián separado. Esa política vieja queda en devnet sin fondos y no se usa.

## Lo que ya está hecho

1. **Base de `web/`** (Vite + React + TypeScript): conexión a devnet, IDL, cliente Anchor 0.29 de solo lectura, PDAs y textos de `reason_code`. `npm run build` pasa y la web encuentra el programa en devnet.
2. **Wallets de demo** (dueño y guardián) creadas con `solana-keygen` y fondeadas desde Phantom.
3. **Scripts** `scripts/init-demo.mjs` (crear política y depositar) y `scripts/withdraw-demo.mjs` (retirar del vault).
4. **Política de demo creada en devnet** con 0,3 SOL en el vault (ver tablas de arriba).

## Lo que falta

- [ ] Giovanni le pasa a Pascal, por privado, `intentlock-guardian.json` y `intentlock-demo-owner-v2.json` para el `.env` del relayer.
- [ ] Revisar que el guardián tenga SOL para comisiones y renta del escrow (unos 0,08 SOL; recargar desde Phantom si hace falta).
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
VITE_DEMO_OWNER=AysmWTCfbJ8zrYFQPvWpx58z7Ga7fnKurJNZcRzdGNSv
```
