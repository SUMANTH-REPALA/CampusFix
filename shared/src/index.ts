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

/**
 * Canonical server-enforced state machine transitions.
 * Prevents bypassing needs_human_review or jumping directly to terminal states.
 */
export const ALLOWED_STATE_TRANSITIONS: Readonly<
  Record<RequestState, readonly RequestState[]>
> = {
  submitted: ["needs_clarification", "needs_human_review", "assigned", "closed"],
  needs_clarification: ["submitted", "needs_human_review", "closed"],
  needs_human_review: ["assigned", "needs_clarification", "closed"],
  assigned: ["in_progress", "needs_human_review", "closed"],
  in_progress: ["resolved", "needs_human_review", "assigned"],
  resolved: ["closed", "reopened"],
  closed: ["reopened"],
  reopened: [
    "needs_human_review",
    "assigned",
    "in_progress",
    "needs_clarification",
    "closed",
  ],
};

export function isValidStateTransition(
  fromState: RequestState,
  toState: RequestState
): boolean {
  return ALLOWED_STATE_TRANSITIONS[fromState].includes(toState);
}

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

export const DemoLoginRequestSchema = z
  .object({
    role: UserRoleSchema,
  })
  .strict();
export type DemoLoginRequest = z.infer<typeof DemoLoginRequestSchema>;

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

export const CreateRequestInputSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(3, "Title must be at least 3 characters")
      .max(160),
    description: z
      .string()
      .trim()
      .min(5, "Description must be at least 5 characters")
      .max(4000),
    building: z
      .string()
      .trim()
      .min(1, "Building or campus area is required")
      .max(120),
    locationDetail: z.string().trim().max(160).optional(),
    categoryHint: z.string().trim().max(60).optional(),
    urgencyHint: RequestPrioritySchema.optional(),
    clientRequestId: z.string().uuid().optional(),
  })
  .strict();
export type CreateRequestInput = z.infer<typeof CreateRequestInputSchema>;

export const ClarifyRequestInputSchema = z
  .object({
    building: z.string().trim().min(1).max(120).optional(),
    locationDetail: z.string().trim().min(1).max(160).optional(),
    clarificationNotes: z
      .string()
      .trim()
      .min(3, "Clarification details must be at least 3 characters")
      .max(2000),
  })
  .strict();
export type ClarifyRequestInput = z.infer<typeof ClarifyRequestInputSchema>;

export const HumanDecisionInputSchema = z
  .object({
    decision: z.enum(["approve", "reject", "request_clarification"]),
    overrideCategory: ServiceCategorySchema.optional(),
    overridePriority: RequestPrioritySchema.optional(),
    overrideQueue: z.string().trim().min(1).max(80).optional(),
    reason: z
      .string()
      .trim()
      .min(3, "Decision reason is required")
      .max(500),
  })
  .strict();
export type HumanDecisionInput = z.infer<typeof HumanDecisionInputSchema>;

export const StaffStatusUpdateInputSchema = z
  .object({
    nextState: z.enum([
      "assigned",
      "in_progress",
      "resolved",
      "needs_human_review",
      "closed",
    ]),
    resolutionNotes: z.string().trim().max(2000).optional(),
    reason: z.string().trim().min(3, "Status update reason is required").max(500),
  })
  .strict();
export type StaffStatusUpdateInput = z.infer<
  typeof StaffStatusUpdateInputSchema
>;

export const RequesterActionInputSchema = z
  .object({
    nextState: z.enum(["closed", "reopened"]),
    reason: z.string().trim().min(3, "Reason is required").max(500),
  })
  .strict();
export type RequesterActionInput = z.infer<typeof RequesterActionInputSchema>;

export const ServicePolicySchema = z.object({
  id: z.string(),
  category: ServiceCategorySchema,
  queueName: z.string(),
  minConfidence: z.number(),
  alwaysReviewHighRisk: z.boolean(),
  allowAutoRoute: z.boolean(),
  safetyKeywords: z.array(z.string()),
  slaTargetHours: z.number().int(),
  isActive: z.boolean(),
});
export type ServicePolicy = z.infer<typeof ServicePolicySchema>;

export const RequestRecordSchema = z.object({
  id: z.string(),
  ticketCode: z.string(),
  requesterId: z.string(),
  requesterName: z.string().optional(),
  title: z.string(),
  description: z.string(),
  categoryHint: z.string().nullable(),
  normalizedCategory: ServiceCategorySchema,
  building: z.string(),
  locationDetail: z.string().nullable(),
  urgencyHint: RequestPrioritySchema.nullable(),
  priority: RequestPrioritySchema,
  state: RequestStateSchema,
  assignedQueue: z.string().nullable(),
  assignedStaffId: z.string().nullable(),
  aiSummary: z.string().nullable(),
  aiConfidence: z.number().nullable(),
  aiRationale: z.string().nullable(),
  missingInfo: z.array(z.string()),
  requiresHumanReview: z.boolean(),
  emergencyFlagged: z.boolean(),
  resolutionNotes: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type RequestRecord = z.infer<typeof RequestRecordSchema>;

export const AuditEventRecordSchema = z.object({
  id: z.string(),
  requestId: z.string(),
  ticketCode: z.string().optional(),
  requestTitle: z.string().optional(),
  actorId: z.string().nullable(),
  actorRole: z.enum(["requester", "staff", "admin", "system"]),
  fromState: RequestStateSchema.nullable(),
  toState: RequestStateSchema,
  reason: z.string(),
  metadata: z.record(z.string(), z.unknown()),
  createdAt: z.string(),
});
export type AuditEventRecord = z.infer<typeof AuditEventRecordSchema>;

export const AgentExecutionRecordSchema = z.object({
  id: z.string(),
  requestId: z.string(),
  graphName: z.string(),
  planSteps: z.array(z.string()),
  executionStatus: z.enum(["running", "completed", "fallback", "failed"]),
  modelId: z.string().nullable(),
  usedFallback: z.boolean(),
  errorSummary: z.string().nullable(),
  startedAt: z.string(),
  completedAt: z.string().nullable(),
  createdAt: z.string(),
});
export type AgentExecutionRecord = z.infer<typeof AgentExecutionRecordSchema>;

export const AgentToolTraceRecordSchema = z.object({
  id: z.string(),
  executionId: z.string(),
  requestId: z.string(),
  stepIndex: z.number().int(),
  toolName: z.string(),
  sanitizedInputSummary: z.record(z.string(), z.unknown()),
  observedResultSummary: z.record(z.string(), z.unknown()),
  status: z.enum(["success", "fallback", "error"]),
  durationMs: z.number().int(),
  createdAt: z.string(),
});
export type AgentToolTraceRecord = z.infer<typeof AgentToolTraceRecordSchema>;

export const RequestDetailResponseSchema = z.object({
  request: RequestRecordSchema,
  auditEvents: z.array(AuditEventRecordSchema),
  executions: z.array(AgentExecutionRecordSchema),
  toolTraces: z.array(AgentToolTraceRecordSchema),
});
export type RequestDetailResponse = z.infer<typeof RequestDetailResponseSchema>;

export const AdminDashboardMetricsSchema = z.object({
  totals: z.object({
    all: z.number().int(),
    processed: z.number().int(),
    pending: z.number().int(),
    escalated: z.number().int(),
    emergencyFlagged: z.number().int(),
  }),
  byState: z.record(z.string(), z.number().int()),
  byCategory: z.record(z.string(), z.number().int()),
  byPriority: z.record(z.string(), z.number().int()),
  recentAuditEvents: z.array(AuditEventRecordSchema),
  policies: z.array(ServicePolicySchema),
});
export type AdminDashboardMetrics = z.infer<typeof AdminDashboardMetricsSchema>;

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
