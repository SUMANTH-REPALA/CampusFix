import { z } from "zod";

export const USER_ROLES = ["requester", "staff", "admin"] as const;
export type UserRole = (typeof USER_ROLES)[number];
export const UserRoleSchema = z.enum(USER_ROLES);

export const REQUEST_STATES = [
  "submitted",
  "needs_clarification",
  "needs_human_review",
  "assigned",
  "in_progress",
  "resolved",
  "closed",
  "reopened",
] as const;
export type RequestState = (typeof REQUEST_STATES)[number];
export const RequestStateSchema = z.enum(REQUEST_STATES);

export const SERVICE_CATEGORIES = [
  "ELECTRICAL",
  "PLUMBING",
  "HVAC",
  "FACILITIES_GENERAL",
  "IT_NETWORK",
  "IT_HARDWARE",
  "UNKNOWN",
] as const;
export type ServiceCategory = (typeof SERVICE_CATEGORIES)[number];
export const ServiceCategorySchema = z.enum(SERVICE_CATEGORIES);

export const REQUEST_PRIORITIES = [
  "LOW",
  "MEDIUM",
  "HIGH",
  "CRITICAL",
] as const;
export type RequestPriority = (typeof REQUEST_PRIORITIES)[number];
export const RequestPrioritySchema = z.enum(REQUEST_PRIORITIES);

export const LoginRequestSchema = z
  .object({
    email: z.string().trim().email("Enter a valid email address").max(254),
    password: z
      .string()
      .min(8, "Password must be at least 8 characters")
      .max(128),
  })
  .strict();
export type LoginRequest = z.infer<typeof LoginRequestSchema>;

export const AuthUserSchema = z.object({
  id: z.string().min(1),
  email: z.string().email(),
  fullName: z.string().min(1),
  role: UserRoleSchema,
  queueScope: z.string().nullable(),
});
export type AuthUser = z.infer<typeof AuthUserSchema>;

export const ClassificationOutputSchema = z.object({
  category: ServiceCategorySchema.describe(
    "Normalized campus maintenance or IT category."
  ),
  summary: z
    .string()
    .min(5)
    .max(200)
    .describe("Concise neutral summary of the reported campus issue."),
  priority: RequestPrioritySchema.describe(
    "Suggested urgency tier based on impact and safety."
  ),
  confidence: z
    .number()
    .min(0)
    .max(1)
    .describe("Self-reported model confidence in [0, 1]."),
  rationale: z
    .string()
    .min(5)
    .max(300)
    .describe("Short explanation referencing only facts in the request."),
  missingInfo: z
    .array(z.string().min(1).max(120))
    .max(5)
    .describe("Required operational details missing from the request."),
  abstain: z
    .boolean()
    .describe("True when evidence is insufficient for reliable classification."),
  needsReview: z
    .boolean()
    .describe("True when human review is recommended."),
  safetySignals: z
    .array(z.string().min(1).max(80))
    .max(5)
    .describe("Detected hazard or life-safety phrases, if any."),
});
export type ClassificationOutput = z.infer<typeof ClassificationOutputSchema>;

export const DatabaseHealthStatusSchema = z.enum([
  "not_configured",
  "connected",
  "unavailable",
]);
export type DatabaseHealthStatus = z.infer<typeof DatabaseHealthStatusSchema>;

export const HealthResponseSchema = z.object({
  ok: z.boolean(),
  service: z.literal("campusfix-api"),
  environment: z.enum(["development", "test", "production"]),
  timestamp: z.string(),
  database: z.object({
    configured: z.boolean(),
    connected: z.boolean(),
    status: DatabaseHealthStatusSchema,
    engine: z.literal("postgresql"),
    persistenceImplemented: z.boolean(),
  }),
  ai: z.object({
    configured: z.boolean(),
    model: z.string(),
  }),
});
export type HealthResponse = z.infer<typeof HealthResponseSchema>;
