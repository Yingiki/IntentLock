# 5. Construir y entregar (Método Hackathon ChileDAO)

Fuente original: https://raw.githubusercontent.com/GonzaloCamps/metodo-hackathon-chiledao/main/05-construir-y-entregar.md

## Si construyes con tu IA

Esta es la segunda conversación del método. Abre una conversación nueva en tu IA y pega tres cosas: este prompt, tu especificación y este archivo completo.

```
Voy a construir mi proyecto para la Dev3pack Global Hackathon sobre Solana. Abajo van mi especificación y el paso 5 del Método Hackathon ChileDAO. Guíame con lo que dice ese archivo, sin saltarte pasos ni cambiarlos por otros que conozcas. Primero pregúntame por cuál ruta voy, la gratis o NoahAI, y qué tengo listo. Dame un paso a la vez y espera a que te cuente cómo me fue. Si te pego un error, corrígelo y devuélveme el archivo completo. Si después de un par de intentos no avanzo por la ruta gratis, recomiéndame pasar a NoahAI con la misma especificación. Cada vez que tenga que usar Phantom o pedir SOL de prueba, recuérdame cómo se hace, con lo que dice la sección «Antes de construir».

MI ESPECIFICACIÓN:
[pega aquí]

PASO 5 DEL MÉTODO:
[pega aquí este archivo completo]
```

## Antes de construir

- **Inscripción:** en la [plataforma de Dev3pack](https://app.dev3pack.xyz/s/CHILE) y, si vas a la Build Station, en el [Luma de ChileDAO](https://luma.com/ovbwi0fj), con el mismo correo.
- **Cuentas:** GitHub, Vercel (el plan gratis alcanza y la cuenta se crea con GitHub) y una IA gratuita, como DeepSeek, ChatGPT o Claude. NoahAI (entras con Google en [trynoah.ai](https://trynoah.ai)) solo si vas por esa ruta.
- **Phantom en modo de prueba:** instala la extensión desde [phantom.com/download](https://phantom.com/download) y crea una wallet. Si Phantom te muestra una frase de recuperación, anótala fuera del computador y no se la des a nadie, tampoco a una IA. En Configuración, entra a Developer Settings, activa Testnet Mode y elige Solana Devnet. Copia tu dirección con el botón que está junto al nombre de tu cuenta. Si ya usas Phantom con fondos reales, crea una cuenta aparte para la hackathon: la organización recomienda no desarrollar con tu wallet personal.
- **SOL de prueba:** se pide en [faucet.solana.com](https://faucet.solana.com), entrando con GitHub: sin GitHub permite dos solicitudes cada 8 horas, y con GitHub el límite sube. Pídelo apenas puedas: la organización advirtió que durante la hackathon todos lo piden a la vez y el faucet se satura. Para usar una app basta 1 SOL en Phantom. Si vas por la ruta gratis, necesitas además 5 SOL para la billetera de Solana Playground. El saldo aparece en Phantom, con Solana Devnet elegida.

## Ruta gratis

### Meta mínima: programa, repositorio y video

> **Nota del equipo IntentLock:** Los pasos 1 a 8 (programa Anchor `lib.rs`, compilación, despliegue en Devnet en `AJcZS9TmDeXubyuy9o2dKU5kmXNWtXKWyaDKeJmDVAwT`, exportación de `idl.json` y pruebas en Devnet) **ya están completados** en este repositorio. No vuelvas a desplegar el programa salvo que todo el equipo acuerde cambiar `lib.rs`.

1. **Pídele el programa a tu IA** (`lib.rs` único para Solana Playground, sin `init_if_needed`, Token-2022 ni eventos, espacio exacto `8 + campos`).
2. **Abre Solana Playground** en [beta.solpg.io](https://beta.solpg.io) y crea su billetera.
3. **Dale SOL de prueba a esa billetera** en [faucet.solana.com](https://faucet.solana.com) con GitHub (5 SOL).
4. **Crea el proyecto y pega el programa** en `src/lib.rs`.
5. **Compila con Build.** Si sale un error, pégaselo completo a tu IA y reemplaza el archivo entero.
6. **Despliega con Deploy** hasta leer «Deployment successful».
7. **Anota la dirección del programa y baja el IDL.** Comprueba en [explorer.solana.com](https://explorer.solana.com) (Devnet) que diga «Program Account» y «Executable: Yes».
8. **Prueba el programa sin interfaz** (`tests/anchor.test.ts`).
9. **Sube el código a un repositorio público** con `programa/lib.rs`, `programa/idl.json` y `README.md` indicando qué problema resuelve, la dirección del programa en devnet y cómo probarlo.
10. **Graba el video** de menos de 3 minutos.

### Después: la interfaz y la demo en vivo

1. **Instala Node** LTS desde [nodejs.org](https://nodejs.org).
2. **Crea el proyecto** con `npm create vite@latest`, eligiendo React y TypeScript.
3. **Pídele la interfaz a tu IA,** pegando la dirección del programa y el IDL:
   - Usa el wallet adapter de Solana con Phantom en devnet.
   - Fija `"@coral-xyz/anchor": "0.29.0"` exacto en `package.json`, **sin el símbolo `^`**, porque el IDL viene en el formato antiguo de Anchor.
   - Envía los números de tipo `u64` como `BN` (por ejemplo `new BN(10)`).
   - Usa la menor cantidad de archivos posible y entrega cada archivo completo con su ruta.
4. **Pruébala en tu computador** con `npm install` y `npm run dev`, conectando Phantom en modo de prueba (Solana Devnet) y con SOL de prueba.
5. **Súbela al mismo repositorio** (sin `node_modules`).
6. **Publícala en Vercel:** importa el repositorio (eligiendo `web` como Root Directory en nuestro monorepo) y presiona Deploy.

## Ruta NoahAI (Plan de respaldo si la ruta gratis se traba tras un par de intentos)

1. Cambia el modelo de **Ultra** a **Core** antes de cada prompt.
2. Elige **Full Stack Dapp** y pega `docs/spec.md`.
3. Responde las preguntas de diseño con la sección final de `docs/spec.md`.
4. Deja que construya y despliegue en devnet (pide SOL en el faucet si la dirección de despliegue lo solicita).
5. Anota el Program ID en Publish → Smart Contract (no subas la llave privada).
6. Conecta GitHub (recuerda pasar el repo de privado a **público** en Settings → Danger Zone y agregar `README.md`).
7. Publica en Vercel desde Publish → Web App («All Projects» → Deploy).
8. Prueba con Phantom en modo Devnet.

## Qué necesitas para entregar (Domingo 29, 04:00 hora de Chile)

- **Dirección del programa en Devnet:** `AJcZS9TmDeXubyuy9o2dKU5kmXNWtXKWyaDKeJmDVAwT`
- **Repositorio público en GitHub** (sin claves privadas ni `program-keypair.json`, con `README.md` completo + diagrama).
- **Demo en vivo publicada en Vercel** (app interactiva real, no una landing).
- **Video de menos de 3 minutos** con link público.
