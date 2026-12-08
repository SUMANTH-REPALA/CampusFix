import { z } from "zod";
import {
  AuthUserSchema,
  ClassificationOutputSchema,
  RequestPrioritySchema,
  RequestStateSchema,
  ServiceCategorySchema,
  UserRoleSchema,
  type AuthUser,
  type ClassificationOutput,
  type RequestPriority,
  type RequestRecord,
  type ServiceCategory,
  type ServicePolicy,
} from "@campusfix/shared";
import type { GeminiClassificationAdapter } from "../ai/geminiAdapter.js";
import type {
  PostgresPolicyRepository,
  PostgresRequestRepository,
} from "../db/repositories.js";

export interface SanitizedToolResult<TOutput> {
  output: TOutput;
  sanitizedInputSummary: Record<string, unknown>;
  observedResultSummary: Record<string, unknown>;
  status: "success" | "fallback" | "error";
  durationMs: number;
}

export interface CampusFixToolDependencies {
  geminiAdapter: GeminiClassificationAdapter;
  policyRepo: PostgresPolicyRepository;
  requestRepo: PostgresRequestRepository;
}

export const ClassifyRequestToolInputSchema = z.object({
  title: z.string().min(3).max(160),
  description: z.string().min(5).max(4000),
  building: z.string().min(1).max(120),
  locationDetail: z.string().max(160).optional(),
  categoryHint: z.string().max(60).optional(),
});
export type ClassifyRequestToolInput = z.infer<
  typeof ClassifyRequestToolInputSchema
>;

export interface ClassifyRequestToolOutput {
  classification: ClassificationOutput;
  model: string;
  usedFallback: boolean;
  attempts: number;
  errorSummary: string | null;
}

export const LookupPolicyToolInputSchema = z.object({
  category: ServiceCategorySchema,
});
export type LookupPolicyToolInput = z.infer<typeof LookupPolicyToolInputSchema>;

export const CreateRequestToolInputSchema = z.object({
  requesterId: z.string().min(1),
  requesterRole: UserRoleSchema,
  title: z.string().min(3).max(160),
  description: z.string().min(5).max(4000),
  building: z.string().min(1).max(120),
  locationDetail: z.string().max(160).optional(),
  categoryHint: z.string().max(60).optional(),
  urgencyHint: RequestPrioritySchema.optional(),
  clientRequestId: z.string().uuid().optional(),
});
export type CreateRequestToolInput = z.infer<
  typeof CreateRequestToolInputSchema
>;

export const AssignOrEscalateToolInputSchema = z.object({
  requestId: z.string().uuid(),
  normalizedCategory: ServiceCategorySchema,
  priority: RequestPrioritySchema,
  nextState: z.enum(["needs_clarification", "needs_human_review", "assigned"]),
  assignedQueue: z.string().nullable(),
  aiSummary: z.string().min(1).max(200),
  aiConfidence: z.number().min(0).max(1),
  aiRationale: z.string().min(1).max(300),
  missingInfo: z.array(z.string()).max(5),
  requiresHumanReview: z.boolean(),
  emergencyFlagged: z.boolean(),
  reason: z.string().min(3).max(500),
  metadata: z.record(z.string(), z.unknown()).optional(),
});
export type AssignOrEscalateToolInput = z.infer<
  typeof AssignOrEscalateToolInputSchema
>;

export const GetAuthorizedRequestsToolInputSchema = z.object({
  actor: AuthUserSchema,
  filters: z
    .object({
      state: RequestStateSchema.optional(),
      category: ServiceCategorySchema.optional(),
      queue: z.string().optional(),
      requiresHumanReview: z.boolean().optional(),
    })
    .optional(),
});
export type GetAuthorizedRequestsToolInput = z.infer<
  typeof GetAuthorizedRequestsToolInputSchema
>;

export const UpdateRequestStatusToolInputSchema = z.object({
  actor: AuthUserSchema,
  requestId: z.string().uuid(),
  nextState: RequestStateSchema,
  reason: z.string().min(3).max(500),
  overrideCategory: ServiceCategorySchema.optional(),
  overridePriority: RequestPrioritySchema.optional(),
  overrideQueue: z.string().nullable().optional(),
  requiresHumanReview: z.boolean().optional(),
  resolutionNotes: z.string().max(2000).optional(),
  clarifiedBuilding: z.string().max(120).optional(),
  clarifiedLocationDetail: z.string().max(160).optional(),
  clarificationNotes: z.string().max(2000).optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
});
export type UpdateRequestStatusToolInput = z.infer<
  typeof UpdateRequestStatusToolInputSchema
>;

const FALLBACK_UNKNOWN_POLICY: ServicePolicy = {
  id: "fallback-unknown",
  category: "UNKNOWN",
  queueName: "triage-human-review",
  minConfidence: 1,
  alwaysReviewHighRisk: true,
  allowAutoRoute: false,
  safetyKeywords: [
    "fire",
    "smoke",
    "gas leak",
    "sparking",
    "live wire",
    "electric shock",
    "major flood",
    "burning smell",
  ],
  slaTargetHours: 8,
  isActive: true,
};

export interface CampusFixTools {
  classifyRequest(
    rawInput: ClassifyRequestToolInput
  ): Promise<SanitizedToolResult<ClassifyRequestToolOutput>>;
  lookupServicePolicy(
    rawInput: LookupPolicyToolInput
  ): Promise<SanitizedToolResult<ServicePolicy>>;
  createRequest(
    rawInput: CreateRequestToolInput
  ): Promise<SanitizedToolResult<{ request: RequestRecord; duplicate: boolean }>>;
  assignOrEscalateRequest(
    rawInput: AssignOrEscalateToolInput
  ): Promise<SanitizedToolResult<RequestRecord>>;
  getAuthorizedRequests(
    rawInput: GetAuthorizedRequestsToolInput
  ): Promise<SanitizedToolResult<RequestRecord[]>>;
  updateRequestStatus(
    rawInput: UpdateRequestStatusToolInput
  ): Promise<SanitizedToolResult<RequestRecord>>;
}

export function createCampusFixTools(
  deps: CampusFixToolDependencies
): CampusFixTools {
  return {
    async classifyRequest(rawInput) {
      const input = ClassifyRequestToolInputSchema.parse(rawInput);
      const startedAt = Date.now();
      const result = await deps.geminiAdapter.classifyWithFallback(input);
      const classification = ClassificationOutputSchema.parse(
        result.classification
      );

      return {
        output: {
          classification,
          model: result.model,
          usedFallback: result.usedFallback,
          attempts: result.attempts,
          errorSummary: result.errorSummary,
        },
        sanitizedInputSummary: {
          titleLength: input.title.length,
          descriptionLength: input.description.length,
          building: input.building,
          hasLocationDetail: Boolean(input.locationDetail),
          categoryHint: input.categoryHint ?? null,
        },
        observedResultSummary: {
          category: classification.category,
          priority: classification.priority,
          confidence: classification.confidence,
          abstain: classification.abstain,
          needsReview: classification.needsReview,
          safetySignalCount: classification.safetySignals.length,
          missingInfoCount: classification.missingInfo.length,
          usedFallback: result.usedFallback,
        },
        status: result.usedFallback ? "fallback" : "success",
        durationMs: Math.max(1, Date.now() - startedAt),
      };
    },

    async lookupServicePolicy(rawInput) {
      const input = LookupPolicyToolInputSchema.parse(rawInput);
      const startedAt = Date.now();
      const policy =
        (await deps.policyRepo.getByCategory(input.category)) ??
        (await deps.policyRepo.getByCategory("UNKNOWN")) ??
        FALLBACK_UNKNOWN_POLICY;

      return {
        output: policy,
        sanitizedInputSummary: {
          category: input.category,
        },
        observedResultSummary: {
          matchedCategory: policy.category,
          queueName: policy.queueName,
          minConfidence: policy.minConfidence,
          allowAutoRoute: policy.allowAutoRoute,
          alwaysReviewHighRisk: policy.alwaysReviewHighRisk,
          slaTargetHours: policy.slaTargetHours,
        },
        status: "success",
        durationMs: Math.max(1, Date.now() - startedAt),
      };
    },

    async createRequest(rawInput) {
      const input = CreateRequestToolInputSchema.parse(rawInput);
      const startedAt = Date.now();
      const existing = await deps.requestRepo.findDuplicateRequest({
        requesterId: input.requesterId,
        title: input.title,
        building: input.building,
        clientRequestId: input.clientRequestId,
      });

      if (existing) {
        return {
          output: { request: existing, duplicate: true },
          sanitizedInputSummary: {
            requesterRole: input.requesterRole,
            building: input.building,
            hasClientRequestId: Boolean(input.clientRequestId),
          },
          observedResultSummary: {
            requestId: existing.id,
            ticketCode: existing.ticketCode,
            state: existing.state,
            duplicate: true,
          },
          status: "success",
          durationMs: Math.max(1, Date.now() - startedAt),
        };
      }

      const created = await deps.requestRepo.createRequestWithAudit(input);
      return {
        output: { request: created, duplicate: false },
        sanitizedInputSummary: {
          requesterRole: input.requesterRole,
          building: input.building,
          hasLocationDetail: Boolean(input.locationDetail),
          hasClientRequestId: Boolean(input.clientRequestId),
        },
        observedResultSummary: {
          requestId: created.id,
          ticketCode: created.ticketCode,
          state: created.state,
          duplicate: false,
        },
        status: "success",
        durationMs: Math.max(1, Date.now() - startedAt),
      };
    },

    async assignOrEscalateRequest(rawInput) {
      const input = AssignOrEscalateToolInputSchema.parse(rawInput);
      const startedAt = Date.now();
      const updated = await deps.requestRepo.assignOrEscalateInTransaction(input);

      return {
        output: updated,
        sanitizedInputSummary: {
          requestId: input.requestId,
          normalizedCategory: input.normalizedCategory,
          nextState: input.nextState,
          assignedQueue: input.assignedQueue,
        },
        observedResultSummary: {
          ticketCode: updated.ticketCode,
          state: updated.state,
          priority: updated.priority,
          assignedQueue: updated.assignedQueue,
          requiresHumanReview: updated.requiresHumanReview,
          emergencyFlagged: updated.emergencyFlagged,
        },
        status: "success",
        durationMs: Math.max(1, Date.now() - startedAt),
      };
    },

    async getAuthorizedRequests(rawInput) {
      const input = GetAuthorizedRequestsToolInputSchema.parse(rawInput);
      const startedAt = Date.now();
      const items = await deps.requestRepo.listAuthorizedRequests(
        input.actor as AuthUser,
        input.filters
      );

      return {
        output: items,
        sanitizedInputSummary: {
          actorRole: input.actor.role,
          hasQueueScope: Boolean(input.actor.queueScope),
          filterKeys: Object.keys(input.filters ?? {}),
        },
        observedResultSummary: {
          returnedCount: items.length,
        },
        status: "success",
        durationMs: Math.max(1, Date.now() - startedAt),
      };
    },

    async updateRequestStatus(rawInput) {
      const input = UpdateRequestStatusToolInputSchema.parse(rawInput);
      const startedAt = Date.now();
      const updated = await deps.requestRepo.updateStateWithAudit({
        ...input,
        actor: input.actor as AuthUser,
      });

      return {
        output: updated,
        sanitizedInputSummary: {
          requestId: input.requestId,
          actorRole: input.actor.role,
          nextState: input.nextState,
          hasOverrides: Boolean(
            input.overrideCategory ||
              input.overridePriority ||
              input.overrideQueue
          ),
        },
        observedResultSummary: {
          ticketCode: updated.ticketCode,
          state: updated.state,
          assignedQueue: updated.assignedQueue,
          requiresHumanReview: updated.requiresHumanReview,
        },
        status: "success",
        durationMs: Math.max(1, Date.now() - startedAt),
      };
    },
  };
}

export interface DeterministicPolicyDecision {
  normalizedCategory: ServiceCategory;
  priority: RequestPriority;
  nextState: "needs_clarification" | "needs_human_review" | "assigned";
  assignedQueue: string;
  requiresHumanReview: boolean;
  emergencyFlagged: boolean;
  detectedSafetyKeywords: string[];
  missingInfo: string[];
  reason: string;
}

const DEFAULT_SAFETY_KEYWORDS = [
  "fire",
  "smoke",
  "gas leak",
  "sparking",
  "live wire",
  "electric shock",
  "major flood",
  "burning smell",
  "flooding",
];

function maxPriority(a: RequestPriority, b: RequestPriority): RequestPriority {
  const rank: Record<RequestPriority, number> = {
    LOW: 0,
    MEDIUM: 1,
    HIGH: 2,
    CRITICAL: 3,
  };
  return rank[a] >= rank[b] ? a : b;
}

/**
 * Deterministic policy and risk gatekeeper.
 * Ensures AI classifications cannot bypass safety escalation, confidence thresholds,
 * or policy-level review requirements.
 */
export function evaluateDeterministicRoutingPolicy(params: {
  title: string;
  description: string;
  building: string;
  locationDetail?: string | null;
  urgencyHint?: RequestPriority | null;
  classification: ClassificationOutput;
  policy: ServicePolicy;
}): DeterministicPolicyDecision {
  const haystack =
    `${params.title} ${params.description} ${params.locationDetail ?? ""}`.toLowerCase();
  const keywordPool = Array.from(
    new Set([...DEFAULT_SAFETY_KEYWORDS, ...params.policy.safetyKeywords])
  );
  const detectedSafetyKeywords = keywordPool.filter((kw) =>
    haystack.includes(kw.toLowerCase())
  );

  const emergencyFlagged =
    detectedSafetyKeywords.length > 0 ||
    params.classification.safetySignals.length > 0;

  let priority = params.classification.priority;
  if (params.urgencyHint === "CRITICAL") {
    priority = "CRITICAL";
  } else if (params.urgencyHint) {
    priority = maxPriority(priority, params.urgencyHint);
  }
  if (emergencyFlagged) {
    priority = "CRITICAL";
  }

  const missingInfo = [...params.classification.missingInfo];
  const buildingLower = params.building.trim().toLowerCase();
  if (
    ["unknown", "tbd", "na", "n/a", "campus"].includes(buildingLower) &&
    !missingInfo.some((m) => m.toLowerCase().includes("building"))
  ) {
    missingInfo.push("Specific campus building name is required.");
  }

  // Safety hazards ALWAYS escalate directly to human review regardless of missing detail.
  if (emergencyFlagged) {
    return {
      normalizedCategory: params.classification.category,
      priority: "CRITICAL",
      nextState: "needs_human_review",
      assignedQueue: params.policy.queueName,
      requiresHumanReview: true,
      emergencyFlagged: true,
      detectedSafetyKeywords,
      missingInfo,
      reason: `Safety escalation triggered (${
        detectedSafetyKeywords.join(", ") ||
        params.classification.safetySignals.join(", ")
      }); human triage required.`,
    };
  }

  if (missingInfo.length > 0) {
    return {
      normalizedCategory: params.classification.category,
      priority,
      nextState: "needs_clarification",
      assignedQueue: params.policy.queueName,
      requiresHumanReview: false,
      emergencyFlagged: false,
      detectedSafetyKeywords: [],
      missingInfo,
      reason: `Clarification requested: ${missingInfo[0]}`,
    };
  }

  const reviewReasons: string[] = [];
  if (params.classification.abstain) {
    reviewReasons.push("classifier abstained or used fallback");
  }
  if (params.classification.needsReview) {
    reviewReasons.push("classifier flagged needsReview");
  }
  if (!params.policy.allowAutoRoute || !params.policy.isActive) {
    reviewReasons.push("category policy disables auto-routing");
  }
  if (params.classification.category === "UNKNOWN") {
    reviewReasons.push("unknown category requires triage");
  }
  if (params.classification.confidence < params.policy.minConfidence) {
    reviewReasons.push(
      `confidence ${params.classification.confidence.toFixed(2)} below policy minimum ${params.policy.minConfidence.toFixed(2)}`
    );
  }
  if (
    params.policy.alwaysReviewHighRisk &&
    (priority === "HIGH" || priority === "CRITICAL")
  ) {
    reviewReasons.push(`high-risk priority ${priority} requires review`);
  }

  if (reviewReasons.length > 0) {
    return {
      normalizedCategory: params.classification.category,
      priority,
      nextState: "needs_human_review",
      assignedQueue: params.policy.queueName,
      requiresHumanReview: true,
      emergencyFlagged: false,
      detectedSafetyKeywords: [],
      missingInfo: [],
      reason: `Escalated for human review: ${reviewReasons.join("; ")}.`,
    };
  }

  return {
    normalizedCategory: params.classification.category,
    priority,
    nextState: "assigned",
    assignedQueue: params.policy.queueName,
    requiresHumanReview: false,
    emergencyFlagged: false,
    detectedSafetyKeywords: [],
    missingInfo: [],
    reason: `Auto-routed routine ${params.classification.category} request to ${params.policy.queueName} (SLA ${params.policy.slaTargetHours}h).`,
  };
}
