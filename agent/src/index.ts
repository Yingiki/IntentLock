import { serve } from "@hono/node-server";
import { createApp } from "./app.js";
import { loadConfig } from "./config.js";
import { CAIP2_SOLANA_DEVNET } from "./x402.js";

const config = loadConfig();
const app = createApp(config);

const logStartup = () => {
  console.log(
    `[intentlock-agent] listening on http://0.0.0.0:${config.port} | env=${config.nodeEnv} | network=${CAIP2_SOLANA_DEVNET} | relayer=${config.relayerUrl} | fallback=${config.mockRelayerFallback} | strict_tx=${config.strictTxVerification}`
  );
  if (config.nodeEnv === "production" && config.mockRelayerFallback) {
    console.warn(
      "[intentlock-agent] WARNING: MOCK_RELAYER_FALLBACK=true is active in NODE_ENV=production (standalone demo mode). Set MOCK_RELAYER_FALLBACK=false when connected to the live Relayer Guardian."
    );
  }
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
