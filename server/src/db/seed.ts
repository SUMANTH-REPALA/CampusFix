import type { Pool } from "pg";
import type { UserRole } from "@campusfix/shared";
import { hashPassword } from "../auth/jwt.js";
import type { AppConfig } from "../config/env.js";
import {
  PostgresAgentRepository,
  PostgresPolicyRepository,
  PostgresRequestRepository,
  PostgresUserRepository,
} from "./repositories.js";

interface SyntheticUserSpec {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  queueScope: string | null;
}

export const SYNTHETIC_POSTGRES_USERS: readonly SyntheticUserSpec[] = [
  {
    id: "00000000-0000-4000-8000-000000000101",
    email: "requester@campusfix.demo",
    fullName: "Demo Campus Requester",
    role: "requester",
    queueScope: null,
  },
  {
    id: "00000000-0000-4000-8000-000000000104",
    email: "requester2@campusfix.demo",
    fullName: "Demo Second Requester",
    role: "requester",
    queueScope: null,
  },
  {
    id: "00000000-0000-4000-8000-000000000102",
    email: "staff@campusfix.demo",
    fullName: "Demo Facilities Technician",
    role: "staff",
    queueScope: "facilities-electrical",
  },
  {
    id: "00000000-0000-4000-8000-000000000105",
    email: "itstaff@campusfix.demo",
    fullName: "Demo Campus IT Specialist",
    role: "staff",
    queueScope: "campus-it-network",
  },
  {
    id: "00000000-0000-4000-8000-000000000103",
    email: "admin@campusfix.demo",
    fullName: "Demo Operations Admin",
    role: "admin",
    queueScope: "*",
  },
];

/**
 * Idempotent synthetic non-production database seeder.
 * Refuses to run in production and requires DEMO_SEED_PASSWORD from local env.
 */
export async function seedCampusFixLocalDatabase(
  pool: Pool,
  config: Pick<AppConfig, "NODE_ENV" | "DEMO_SEED_PASSWORD">
): Promise<{ usersSeeded: number; requestsSeeded: number }> {
  if (config.NODE_ENV === "production") {
    throw new Error("Synthetic database seeding is strictly disabled in production");
  }
  if (!config.DEMO_SEED_PASSWORD) {
    return { usersSeeded: 0, requestsSeeded: 0 };
  }

  const lockClient = await pool.connect();
  await lockClient.query("SELECT pg_advisory_lock(72491001)");
  try {
    const userRepo = new PostgresUserRepository(pool);
    const passwordHash = await hashPassword(config.DEMO_SEED_PASSWORD);
    for (const spec of SYNTHETIC_POSTGRES_USERS) {
      await userRepo.upsertUser({
        ...spec,
        passwordHash,
        isActive: true,
      });
    }

    const existingRequests = await pool.query<{ count: string }>(
      `SELECT count(*)::text AS count FROM public.requests`
    );
    if (Number(existingRequests.rows[0]?.count ?? "0") > 0) {
      return { usersSeeded: SYNTHETIC_POSTGRES_USERS.length, requestsSeeded: 0 };
    }

    const policyRepo = new PostgresPolicyRepository(pool);
    const reqRepo = new PostgresRequestRepository(pool);
    const agentRepo = new PostgresAgentRepository(pool);

    const itPolicy = await policyRepo.getByCategory("IT_NETWORK");
    const elecPolicy = await policyRepo.getByCategory("ELECTRICAL");

    // 1. Synthetic escalated high-risk sample
    const r1 = await reqRepo.createRequestWithAudit({
      requesterId: SYNTHETIC_POSTGRES_USERS[0]!.id,
      requesterRole: "requester",
      title: "[DEMO] Sparking electrical breaker panel in Block A",
      description:
        "Synthetic demo request: Intermittent sparking and burning smell near Block A ground-floor electrical distribution panel.",
      building: "Academic Block A",
      locationDetail: "Ground floor hallway",
      categoryHint: "ELECTRICAL",
      urgencyHint: "CRITICAL",
    });
    const r1Routed = await reqRepo.assignOrEscalateInTransaction({
      requestId: r1.id,
      normalizedCategory: "ELECTRICAL",
      priority: "CRITICAL",
      nextState: "needs_human_review",
      assignedQueue: elecPolicy?.queueName ?? "facilities-electrical",
      aiSummary: "Sparking electrical panel reported in Academic Block A.",
      aiConfidence: 0.92,
      aiRationale: "Safety keywords detected: sparking, burning smell.",
      missingInfo: [],
      requiresHumanReview: true,
      emergencyFlagged: true,
      reason: "Deterministic safety policy flagged life-safety keywords for human review",
    });
    const exec1 = await agentRepo.createExecution({
      requestId: r1Routed.id,
      graphName: "campusfix_workflow",
      planSteps: [
        "Validate intake payload",
        "Classify request with schema-validated AI output",
        "Look up service policy & safety keywords",
        "Create persisted request and route/escalate",
      ],
      modelId: "synthetic-demo-seed",
    });
    await agentRepo.appendToolTrace({
      executionId: exec1,
      requestId: r1Routed.id,
      stepIndex: 0,
      toolName: "lookup_service_policy",
      sanitizedInputSummary: { category: "ELECTRICAL" },
      observedResultSummary: {
        queueName: "facilities-electrical",
        safetyTriggered: true,
      },
      status: "success",
      durationMs: 4,
    });
    await agentRepo.appendToolTrace({
      executionId: exec1,
      requestId: r1Routed.id,
      stepIndex: 1,
      toolName: "assign_or_escalate_request",
      sanitizedInputSummary: { requestId: r1Routed.id },
      observedResultSummary: {
        state: "needs_human_review",
        emergencyFlagged: true,
      },
      status: "success",
      durationMs: 6,
    });
    await agentRepo.completeExecution({
      executionId: exec1,
      status: "completed",
      usedFallback: false,
      errorSummary: null,
    });

    // 2. Synthetic routine assigned IT sample
    const r2 = await reqRepo.createRequestWithAudit({
      requesterId: SYNTHETIC_POSTGRES_USERS[0]!.id,
      requesterRole: "requester",
      title: "[DEMO] Wi-Fi access point offline in Lecture Hall 2B",
      description:
        "Synthetic demo request: Campus Wi-Fi SSID is unreachable inside Lecture Hall 2B since 09:00.",
      building: "Academic Block B",
      locationDetail: "Lecture Hall 2B",
      categoryHint: "IT_NETWORK",
      urgencyHint: "MEDIUM",
    });
    await reqRepo.assignOrEscalateInTransaction({
      requestId: r2.id,
      normalizedCategory: "IT_NETWORK",
      priority: "MEDIUM",
      nextState: "assigned",
      assignedQueue: itPolicy?.queueName ?? "campus-it-network",
      aiSummary: "Wi-Fi connectivity outage in Lecture Hall 2B.",
      aiConfidence: 0.91,
      aiRationale: "Clear network issue with room location and routine priority.",
      missingInfo: [],
      requiresHumanReview: false,
      emergencyFlagged: false,
      reason: "Auto-routed routine IT_NETWORK ticket to campus-it-network",
    });

    // 3. Synthetic resolved sample
    const r3 = await reqRepo.createRequestWithAudit({
      requesterId: SYNTHETIC_POSTGRES_USERS[1]!.id,
      requesterRole: "requester",
      title: "[DEMO] Projector HDMI cable damaged in Seminar Room 1",
      description:
        "Synthetic demo request: Seminar Room 1 podium HDMI connector is bent and needs replacement.",
      building: "Admin & Seminar Wing",
      locationDetail: "Seminar Room 1",
      categoryHint: "IT_HARDWARE",
      urgencyHint: "LOW",
    });
    await reqRepo.assignOrEscalateInTransaction({
      requestId: r3.id,
      normalizedCategory: "IT_HARDWARE",
      priority: "LOW",
      nextState: "assigned",
      assignedQueue: "campus-it-hardware",
      aiSummary: "Damaged HDMI cable on Seminar Room 1 podium.",
      aiConfidence: 0.89,
      aiRationale: "Hardware replacement request with clear room details.",
      missingInfo: [],
      requiresHumanReview: false,
      emergencyFlagged: false,
      reason: "Auto-routed routine IT_HARDWARE ticket to campus-it-hardware",
    });
    await reqRepo.updateStateWithAudit({
      requestId: r3.id,
      actor: {
        ...SYNTHETIC_POSTGRES_USERS[4]!,
      },
      nextState: "in_progress",
      reason: "Technician dispatched to inspect Seminar Room 1 podium",
    });
    await reqRepo.updateStateWithAudit({
      requestId: r3.id,
      actor: {
        ...SYNTHETIC_POSTGRES_USERS[4]!,
      },
      nextState: "resolved",
      resolutionNotes: "Replaced HDMI cable and verified projector display.",
      reason: "Hardware repaired and verified",
    });

    return { usersSeeded: SYNTHETIC_POSTGRES_USERS.length, requestsSeeded: 3 };
  } finally {
    await lockClient.query("SELECT pg_advisory_unlock(72491001)");
    lockClient.release();
  }
}
