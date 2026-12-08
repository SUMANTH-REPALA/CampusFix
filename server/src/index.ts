import { parseEnv } from "./config/env.js";
import {
  InMemoryAuthStore,
  seedDemoUsersIfEnabled,
  type AuthStore,
} from "./auth/store.js";
import {
  createDatabaseHealthChecker,
  createDatabasePool,
  isLocalDatabaseHost,
} from "./db/pool.js";
import { applyLocalMigrationIfEmpty } from "./db/migrate.js";
import { PostgresUserRepository } from "./db/repositories.js";
import { seedCampusFixLocalDatabase } from "./db/seed.js";
import { createApp } from "./app.js";

async function bootstrap(): Promise<void> {
  const config = parseEnv(process.env);
  const dbPool = createDatabasePool(config);
  const dbHealthChecker = createDatabaseHealthChecker(dbPool, Boolean(dbPool));

  let authStore: AuthStore;
  let seededCount = 0;

  if (dbPool) {
    if (
      config.NODE_ENV !== "production" &&
      config.DATABASE_URL &&
      isLocalDatabaseHost(config.DATABASE_URL)
    ) {
      await applyLocalMigrationIfEmpty(dbPool, config.DATABASE_URL);
    }
    if (config.NODE_ENV !== "production" && config.DEMO_SEED_PASSWORD) {
      const seeded = await seedCampusFixLocalDatabase(dbPool, config);
      seededCount = seeded.usersSeeded;
    }
    authStore = new PostgresUserRepository(dbPool);
  } else {
    const memoryStore = new InMemoryAuthStore();
    seededCount = await seedDemoUsersIfEnabled(memoryStore, config);
    authStore = memoryStore;
  }

  const app = createApp(config, { authStore, dbPool, dbHealthChecker });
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
