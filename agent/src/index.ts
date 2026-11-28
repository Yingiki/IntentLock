import { serve } from "@hono/node-server";
import { createApp } from "./app.js";
import { loadConfig } from "./config.js";
import { CAIP2_SOLANA_DEVNET } from "./x402.js";

const config = loadConfig();
const app = createApp(config);

const logStartup = () => {
  console.log(
    `[intentlock-agent] listening on http://0.0.0.0:${config.port} | network=${CAIP2_SOLANA_DEVNET} | relayer=${config.relayerUrl} | fallback=${config.mockRelayerFallback} | strict_tx=${config.strictTxVerification}`
  );
};

interface BunServerHandle {
  stop: (closeActiveConnections?: boolean) => void;
}

interface BunRuntime {
  serve: (options: {
    port: number;
    hostname: string;
    fetch: typeof app.fetch;
  }) => BunServerHandle;
}

const bunRuntime = (globalThis as unknown as { Bun?: BunRuntime }).Bun;

let shutdown: (() => void) | undefined;

if (bunRuntime) {
  const server = bunRuntime.serve({
    port: config.port,
    hostname: "0.0.0.0",
    fetch: app.fetch,
  });
  shutdown = () => server.stop();
  logStartup();
} else {
  const server = serve(
    {
      fetch: app.fetch,
      port: config.port,
      hostname: "0.0.0.0",
    },
    () => {
      logStartup();
    }
  );
  shutdown = () => server.close();
}

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    console.log(`[intentlock-agent] received ${signal}, shutting down cleanly...`);
    shutdown?.();
    process.exit(0);
  });
}
