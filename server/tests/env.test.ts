import { describe, expect, it } from "vitest";
import { parseEnv } from "../src/config/env.js";

const VALID_BASE = {
  NODE_ENV: "test",
  PORT: "4000",
  CORS_ORIGIN: "http://localhost:5173",
  JWT_SECRET: "test-only-jwt-secret-that-is-at-least-32-chars",
};

describe("Environment configuration validation", () => {
  it("parses valid minimal configuration", () => {
    const cfg = parseEnv(VALID_BASE);
    expect(cfg.PORT).toBe(4000);
    expect(cfg.GEMINI_MODEL).toBe("gemini-3.8-flash");
    expect(cfg.PG_POOL_MAX).toBe(5);
    expect(cfg.DATABASE_URL).toBeUndefined();
    expect(cfg.GEMINI_API_KEY).toBeUndefined();
  });

  it("accepts valid postgres DATABASE_URL and bounded PG_POOL_MAX", () => {
    const cfg = parseEnv({
      ...VALID_BASE,
      DATABASE_URL: "postgresql://user:pass@localhost:5432/postgres",
      PG_POOL_MAX: "4",
    });
    expect(cfg.DATABASE_URL).toBe("postgresql://user:pass@localhost:5432/postgres");
    expect(cfg.PG_POOL_MAX).toBe(4);
  });

  it("rejects missing JWT_SECRET", () => {
    expect(() =>
      parseEnv({
        NODE_ENV: "development",
        CORS_ORIGIN: "http://localhost:5173",
      })
    ).toThrow(/JWT_SECRET/);
  });

  it("rejects short JWT_SECRET without echoing secret value", () => {
    const shortSecret = "too-short-secret-value";
    let errorMessage = "";
    try {
      parseEnv({ ...VALID_BASE, JWT_SECRET: shortSecret });
    } catch (err) {
      errorMessage = (err as Error).message;
    }
    expect(errorMessage).toContain("JWT_SECRET");
    expect(errorMessage).not.toContain(shortSecret);
  });

  it("rejects invalid CORS_ORIGIN, out-of-range PORT, invalid DATABASE_URL, and excessive PG_POOL_MAX", () => {
    expect(() =>
      parseEnv({ ...VALID_BASE, CORS_ORIGIN: "not-a-url" })
    ).toThrow(/CORS_ORIGIN/);
    expect(() => parseEnv({ ...VALID_BASE, PORT: "99999" })).toThrow(/PORT/);
    expect(() =>
      parseEnv({ ...VALID_BASE, DATABASE_URL: "https://not-postgres.example.com" })
    ).toThrow(/DATABASE_URL/);
    expect(() =>
      parseEnv({ ...VALID_BASE, PG_POOL_MAX: "50" })
    ).toThrow(/PG_POOL_MAX/);
  });

  it("rejects insecure SSL query parameters on non-local DATABASE_URL without echoing secrets", () => {
    const secretPass = "secret-db-pass-never-echo";
    for (const query of [
      "sslmode=disable",
      "sslmode=prefer",
      "sslmode=no-verify",
      "ssl=false",
      "uselibpqcompat=true&sslmode=require",
    ]) {
      let msg = "";
      try {
        parseEnv({
          ...VALID_BASE,
          DATABASE_URL: `postgresql://postgres:${secretPass}@pooler.example.supabase.com:5432/postgres?${query}`,
        });
      } catch (err) {
        msg = (err as Error).message;
      }
      expect(msg).toContain("DATABASE_URL");
      expect(msg).not.toContain(secretPass);
    }
  });

  it("rejects DEMO_SEED_PASSWORD when NODE_ENV is production", () => {
    expect(() =>
      parseEnv({
        ...VALID_BASE,
        NODE_ENV: "production",
        DEMO_SEED_PASSWORD: "synthetic-demo-password",
      })
    ).toThrow(/DEMO_SEED_PASSWORD/);
  });

  it("enforces fail-closed validation on REVIEWER_ACCESS_ENABLED and REVIEWER_ACCESS_CODE", () => {
    const defaultCfg = parseEnv(VALID_BASE);
    expect(defaultCfg.REVIEWER_ACCESS_ENABLED).toBe(false);
    expect(defaultCfg.REVIEWER_ACCESS_CODE).toBeUndefined();

    const falseStrCfg = parseEnv({
      ...VALID_BASE,
      REVIEWER_ACCESS_ENABLED: "false",
    });
    expect(falseStrCfg.REVIEWER_ACCESS_ENABLED).toBe(false);

    expect(() =>
      parseEnv({
        ...VALID_BASE,
        REVIEWER_ACCESS_ENABLED: "true",
      })
    ).toThrow(/REVIEWER_ACCESS_CODE/);

    const shortCode = "too-short-reviewer-code";
    let errMsg = "";
    try {
      parseEnv({
        ...VALID_BASE,
        REVIEWER_ACCESS_ENABLED: "true",
        REVIEWER_ACCESS_CODE: shortCode,
      });
    } catch (err) {
      errMsg = (err as Error).message;
    }
    expect(errMsg).toContain("REVIEWER_ACCESS_CODE");
    expect(errMsg).not.toContain(shortCode);

    const validCfg = parseEnv({
      ...VALID_BASE,
      NODE_ENV: "production",
      DATABASE_URL: "postgresql://postgres:secret@db.example.supabase.co:6543/postgres",
      DEMO_LOGIN_ENABLED: "true",
      REVIEWER_ACCESS_ENABLED: "true",
      REVIEWER_ACCESS_CODE: "R3v1ewer-Access-Code-Synthetic-32CharsMin!",
    });
    expect(validCfg.DEMO_LOGIN_ENABLED).toBe(true);
    expect(defaultCfg.DEMO_LOGIN_ENABLED).toBe(false);
    expect(validCfg.REVIEWER_ACCESS_ENABLED).toBe(true);
  });
});
