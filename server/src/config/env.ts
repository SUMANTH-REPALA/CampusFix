import { z } from "zod";

const OptionalNonEmptyString = z.preprocess(
  (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
  z.string().min(1).optional()
);

const OptionalUrlString = z.preprocess(
  (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
  z.string().url().optional()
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
    SUPABASE_URL: OptionalUrlString,
    SUPABASE_SECRET_KEY: OptionalNonEmptyString,
  })
  .superRefine((val, ctx) => {
    if (val.NODE_ENV === "production" && val.DEMO_SEED_PASSWORD) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["DEMO_SEED_PASSWORD"],
        message: "DEMO_SEED_PASSWORD must not be set in production",
      });
    }
    if (val.SUPABASE_URL && !val.SUPABASE_SECRET_KEY) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["SUPABASE_SECRET_KEY"],
        message: "SUPABASE_SECRET_KEY is required when SUPABASE_URL is set",
      });
    }
    if (val.SUPABASE_SECRET_KEY && !val.SUPABASE_URL) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["SUPABASE_URL"],
        message: "SUPABASE_URL is required when SUPABASE_SECRET_KEY is set",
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
