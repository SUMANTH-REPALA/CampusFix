import { z } from "zod";

const OptionalNonEmptyString = z.preprocess(
  (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
  z.string().min(1).optional()
);

const OptionalPostgresUrl = z.preprocess(
  (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
  z
    .string()
    .refine((value) => {
      try {
        const parsed = new URL(value);
        return (
          (parsed.protocol === "postgres:" ||
            parsed.protocol === "postgresql:") &&
          Boolean(parsed.hostname)
        );
      } catch {
        return false;
      }
    }, "DATABASE_URL must be a valid postgres:// or postgresql:// connection URI")
    .optional()
);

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
    GEMINI_API_KEY: OptionalNonEmptyString,
    GEMINI_MODEL: z.string().min(1).default("gemini-3.8-flash"),
    DATABASE_URL: OptionalPostgresUrl,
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
