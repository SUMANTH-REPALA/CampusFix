import type { IncomingMessage, ServerResponse } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Express } from "express";
import type { Pool } from "pg";
import { parseEnv, type AppConfig } from "./config/env.js";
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

/**
 * Enforces fail-closed PostgreSQL persistence readiness in production mode.
 * Production deployments must never silently fall back to InMemoryAuthStore or unavailable DB.
 */
export async function assertProductionDatabaseReady(
  config: Pick<AppConfig, "NODE_ENV">,
  dbPool: Pool | null
): Promise<void> {
  if (config.NODE_ENV !== "production") {
    return;
  }
  if (!dbPool) {
    throw new Error(
      "DATABASE_URL is required in production mode; refusing in-memory fallback."
    );
  }
  try {
    await dbPool.query("SELECT 1");
  } catch {
    throw new Error(
      "PostgreSQL connectivity check (SELECT 1) failed during production startup."
    );
  }
}

async function bootstrap(): Promise<void> {
  const config = parseEnv(process.env);
  const dbPool = createDatabasePool(config);
  await assertProductionDatabaseReady(config, dbPool);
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

let cachedServerlessApp: Express | null = null;

/**
 * Lazily constructs and caches an Express application instance for serverless runtimes (e.g. Vercel).
 * Refuses in-memory fallback when NODE_ENV=production without DATABASE_URL.
 */
export function getServerlessApp(): Express {
  if (cachedServerlessApp) {
    return cachedServerlessApp;
  }
  const config = parseEnv(process.env);
  const dbPool = createDatabasePool(config);
  if (config.NODE_ENV === "production" && !dbPool) {
    throw new Error(
      "DATABASE_URL is required in production mode; refusing in-memory fallback."
    );
  }
  const dbHealthChecker = createDatabaseHealthChecker(dbPool, Boolean(dbPool));
  const authStore: AuthStore = dbPool
    ? new PostgresUserRepository(dbPool)
    : new InMemoryAuthStore();
  cachedServerlessApp = createApp(config, {
    authStore,
    dbPool,
    dbHealthChecker,
  });
  return cachedServerlessApp;
}

export default function handler(
  req: IncomingMessage,
  res: ServerResponse
): void {
  const app = getServerlessApp();
  app(req as never, res as never);
}

const entryFile = process.argv[1] ? path.resolve(process.argv[1]) : "";
const currentFile = fileURLToPath(import.meta.url);

if (entryFile === currentFile) {
  bootstrap().catch((err: unknown) => {
    const message =
      err instanceof Error ? err.message : "Failed to start server";
    console.error(`[campusfix-api] startup failed: ${message}`);
    process.exit(1);
  });
}
