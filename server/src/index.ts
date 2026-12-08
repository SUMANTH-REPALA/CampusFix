import { parseEnv } from "./config/env.js";
import { InMemoryAuthStore, seedDemoUsersIfEnabled } from "./auth/store.js";
import {
  createDatabaseHealthChecker,
  createDatabasePool,
} from "./db/pool.js";
import { createApp } from "./app.js";

async function bootstrap(): Promise<void> {
  const config = parseEnv(process.env);
  const authStore = new InMemoryAuthStore();
  const dbPool = createDatabasePool(config);
  const dbHealthChecker = createDatabaseHealthChecker(dbPool);

  const seededCount = await seedDemoUsersIfEnabled(authStore, config);

  const app = createApp(config, { authStore, dbHealthChecker });
  const server = app.listen(config.PORT, () => {
    console.info(
      `[campusfix-api] listening on port ${config.PORT} (env=${config.NODE_ENV}, dbConfigured=${Boolean(dbPool)}, demoUsers=${seededCount})`
    );
  });

  let shuttingDown = false;
  const shutdown = async () => {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
    if (dbPool) {
      await dbPool.end();
    }
  };
  process.once("SIGINT", () => {
    void shutdown();
  });
  process.once("SIGTERM", () => {
    void shutdown();
  });
}

bootstrap().catch((err: unknown) => {
  const message =
    err instanceof Error ? err.message : "Failed to start server";
  console.error(`[campusfix-api] startup failed: ${message}`);
  process.exit(1);
});
