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
    expect(cfg.GEMINI_API_KEY).toBeUndefined();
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

  it("rejects invalid CORS_ORIGIN and out-of-range PORT", () => {
    expect(() =>
      parseEnv({ ...VALID_BASE, CORS_ORIGIN: "not-a-url" })
    ).toThrow(/CORS_ORIGIN/);
    expect(() => parseEnv({ ...VALID_BASE, PORT: "99999" })).toThrow(/PORT/);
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

  it("requires paired SUPABASE_URL and SUPABASE_SECRET_KEY", () => {
    expect(() =>
      parseEnv({
        ...VALID_BASE,
        SUPABASE_URL: "https://pgndlvqofguakgqjvsof.supabase.co",
      })
    ).toThrow(/SUPABASE_SECRET_KEY/);
  });
});
