import { Pool } from "pg";
import type { DatabaseHealthStatus } from "@campusfix/shared";
import type { AppConfig } from "../config/env.js";

export interface DatabaseHealthResult {
  configured: boolean;
  connected: boolean;
  status: DatabaseHealthStatus;
  engine: "postgresql";
  persistenceImplemented: boolean;
}

export type DatabaseHealthChecker = () => Promise<DatabaseHealthResult>;

export function isLocalDatabaseHost(connectionString: string): boolean {
  try {
    const host = new URL(connectionString).hostname.toLowerCase();
    return host === "localhost" || host === "127.0.0.1" || host === "::1";
  } catch {
    return false;
  }
}

/**
 * Creates a bounded pg.Pool suitable for Supabase Nano (max <= 10, default 5).
 * Enforces TLS certificate verification (rejectUnauthorized: true) for non-local hosts.
 */
export function createDatabasePool(
  config: Pick<AppConfig, "DATABASE_URL" | "PG_POOL_MAX">
): Pool | null {
  if (!config.DATABASE_URL) {
    return null;
  }

  const isLocal = isLocalDatabaseHost(config.DATABASE_URL);
  return new Pool({
    connectionString: config.DATABASE_URL,
    max: config.PG_POOL_MAX,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
    ssl: isLocal ? undefined : { rejectUnauthorized: true },
  });
}

/**
 * Runs a bounded connectivity probe (SELECT 1) when a pool is configured.
 * Distinguishes configured vs. actually connected without ever exposing credentials.
 */
export function createDatabaseHealthChecker(
  pool: Pool | null
): DatabaseHealthChecker {
  return async (): Promise<DatabaseHealthResult> => {
    if (!pool) {
      return {
        configured: false,
        connected: false,
        status: "not_configured",
        engine: "postgresql",
        persistenceImplemented: false,
      };
    }

    try {
      await pool.query("SELECT 1");
      return {
        configured: true,
        connected: true,
        status: "connected",
        engine: "postgresql",
        persistenceImplemented: false,
      };
    } catch {
      return {
        configured: true,
        connected: false,
        status: "unavailable",
        engine: "postgresql",
        persistenceImplemented: false,
      };
    }
  };
}
