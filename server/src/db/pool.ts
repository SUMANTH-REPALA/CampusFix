import { Pool } from "pg";
import type { DatabaseHealthStatus } from "@campusfix/shared";
import { isLocalDatabaseHostName, type AppConfig } from "../config/env.js";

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
    return isLocalDatabaseHostName(new URL(connectionString).hostname);
  } catch {
    return false;
  }
}

/**
 * Normalizes non-local DATABASE_URL query parameters so pg-connection-string
 * does not overwrite our explicit TLS verification config or emit sslmode warnings.
 */
export function preparePoolConnectionConfig(connectionString: string): {
  connectionString: string;
  isLocal: boolean;
} {
  const parsed = new URL(connectionString);
  const isLocal = isLocalDatabaseHostName(parsed.hostname);

  if (isLocal) {
    return { connectionString, isLocal: true };
  }

  const hasCustomCertFiles =
    parsed.searchParams.has("sslcert") ||
    parsed.searchParams.has("sslkey") ||
    parsed.searchParams.has("sslrootcert");

  parsed.searchParams.delete("uselibpqcompat");
  if (hasCustomCertFiles) {
    parsed.searchParams.set("sslmode", "verify-full");
  } else {
    parsed.searchParams.delete("sslmode");
    parsed.searchParams.delete("ssl");
  }

  return { connectionString: parsed.toString(), isLocal: false };
}

/**
 * Creates a bounded pg.Pool suitable for Supabase Nano (max <= 10, default 5).
 * Enforces TLS certificate verification (rejectUnauthorized: true) for non-local hosts.
 */
export function createDatabasePool(
  config: Pick<AppConfig, "DATABASE_URL" | "PG_POOL_MAX"> & {
    DATABASE_SSL_CA?: string;
  }
): Pool | null {
  if (!config.DATABASE_URL) {
    return null;
  }

  const { connectionString, isLocal } = preparePoolConnectionConfig(
    config.DATABASE_URL
  );
  const normalizedCa = config.DATABASE_SSL_CA?.replace(/\\n/g, "\n");
  return new Pool({
    connectionString,
    max: config.PG_POOL_MAX,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
    ssl: isLocal
      ? undefined
      : normalizedCa
        ? { rejectUnauthorized: true, ca: normalizedCa }
        : { rejectUnauthorized: true },
  });
}

/**
 * Runs a bounded connectivity probe (SELECT 1) when a pool is configured.
 * Distinguishes configured vs. actually connected without ever exposing credentials.
 */
export function createDatabaseHealthChecker(
  pool: Pool | null,
  persistenceImplemented = Boolean(pool)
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
        persistenceImplemented,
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
