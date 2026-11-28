import { serve } from "@hono/node-server";
import { createApp } from "./app.js";
import { loadConfig } from "./config.js";
import { CAIP2_SOLANA_DEVNET } from "./x402.js";

const config = loadConfig();
const app = createApp(config);

const logStartup = () => {
  console.log(
    `[intentlock-agent] listening on http://0.0.0.0:${config.port} | network=${CAIP2_SOLANA_DEVNET} | relayer=${config.relayerUrl} | fallback=${config.mockRelayerFallback}`
  );
};

interface BunRuntime {
  serve: (options: {
    port: number;
    hostname: string;
    fetch: typeof app.fetch;
  }) => unknown;
}

const bunRuntime = (globalThis as unknown as { Bun?: BunRuntime }).Bun;

if (bunRuntime) {
  bunRuntime.serve({
    port: config.port,
    hostname: "0.0.0.0",
    fetch: app.fetch,
  });
  logStartup();
} else {
  serve(
    {
      fetch: app.fetch,
      port: config.port,
      hostname: "0.0.0.0",
    },
    () => {
      logStartup();
    }
  );
}
