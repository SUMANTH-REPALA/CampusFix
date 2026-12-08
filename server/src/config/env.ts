import { z } from "zod";

const OptionalNonEmptyString = z.preprocess(
  (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
  z.string().min(1).optional()
);

const INSECURE_SSL_MODES = new Set([
  "disable",
  "allow",
  "prefer",
  "no-verify",
]);

export function isLocalDatabaseHostName(hostname: string): boolean {
  const host = hostname.replace(/^\[|\]$/g, "").toLowerCase();
  return host === "localhost" || host === "127.0.0.1" || host === "::1";
}

const OptionalPostgresUrl = z.preprocess(
  (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
  z
    .string()
    .superRefine((value, ctx) => {
      let parsed: URL;
      try {
        parsed = new URL(value);
      } catch {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message:
            "DATABASE_URL must be a valid postgres:// or postgresql:// connection URI",
        });
        return;
      }

      if (
        (parsed.protocol !== "postgres:" &&
          parsed.protocol !== "postgresql:") ||
        !parsed.hostname
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message:
            "DATABASE_URL must be a valid postgres:// or postgresql:// connection URI",
        });
        return;
      }

      if (!isLocalDatabaseHostName(parsed.hostname)) {
        const sslmode = parsed.searchParams.get("sslmode")?.toLowerCase();
        const ssl = parsed.searchParams.get("ssl")?.toLowerCase();
        const compat = parsed.searchParams
          .get("uselibpqcompat")
          ?.toLowerCase();

        if (sslmode && INSECURE_SSL_MODES.has(sslmode)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message:
              "Non-local DATABASE_URL cannot use insecure sslmode (disable/allow/prefer/no-verify)",
          });
        }
        if (ssl === "0" || ssl === "false" || ssl === "no-verify") {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message:
              "Non-local DATABASE_URL cannot disable TLS certificate verification",
          });
        }
        if (
          compat === "true" &&
          (sslmode === "require" || sslmode === "verify-ca")
        ) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message:
              "Non-local DATABASE_URL with uselibpqcompat=true must use sslmode=verify-full",
          });
        }
      }
    })
    .optional()
);

const OptionalBooleanFlag = z.preprocess((v) => {
  if (typeof v === "boolean") return v;
  if (typeof v === "string") {
    const norm = v.trim().toLowerCase();
    if (norm === "" || norm === "false") return false;
    if (norm === "true") return true;
  }
  return v;
}, z.boolean().default(false));

export const EnvSchema = z
  .object({
    NODE_ENV: z
      .enum(["development", "test", "production"])
      .default("development"),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    CORS_ORIGIN: z
      .string()
      .url("CORS_ORIGIN must be a valid origin URL")
      .default("http://localhost:5173"),
    JWT_SECRET: z
      .string()
      .min(32, "JWT_SECRET must be at least 32 characters long"),
    DEMO_SEED_PASSWORD: z.preprocess(
      (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
      z
        .string()
        .min(10, "DEMO_SEED_PASSWORD must be at least 10 characters")
        .optional()
    ),
    DEMO_LOGIN_ENABLED: OptionalBooleanFlag,
    REVIEWER_ACCESS_ENABLED: OptionalBooleanFlag,
    REVIEWER_ACCESS_CODE: z.preprocess(
      (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
      z
        .string()
        .min(32, "REVIEWER_ACCESS_CODE must be at least 32 characters long")
        .optional()
    ),
    GEMINI_API_KEY: OptionalNonEmptyString,
    GEMINI_MODEL: z.string().min(1).default("gemini-3.8-flash"),
    DATABASE_URL: OptionalPostgresUrl,
    DATABASE_SSL_CA: OptionalNonEmptyString,
    PG_POOL_MAX: z.coerce.number().int().min(1).max(10).default(5),
  })
  .superRefine((val, ctx) => {
    if (val.NODE_ENV === "production" && val.DEMO_SEED_PASSWORD) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["DEMO_SEED_PASSWORD"],
        message: "DEMO_SEED_PASSWORD must not be set in production",
      });
    }
    if (val.REVIEWER_ACCESS_ENABLED && !val.REVIEWER_ACCESS_CODE) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["REVIEWER_ACCESS_CODE"],
        message:
          "REVIEWER_ACCESS_CODE is required when REVIEWER_ACCESS_ENABLED is true",
      });
    }
  });

export type AppConfig = z.infer<typeof EnvSchema>;

/**
 * Parses environment variables safely without ever echoing secret values in error messages.
 */
export function parseEnv(
  rawEnv: Record<string, string | undefined> = process.env
): AppConfig {
  const result = EnvSchema.safeParse(rawEnv);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `${issue.path.join(".") || "env"}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid environment configuration: ${details}`);
  }
  return result.data;
}
