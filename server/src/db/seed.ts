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
    fullName: "Demo Campus Technician",
    role: "staff",
    queueScope: "*",
  },
  {
    id: "00000000-0000-4000-8000-000000000106",
    email: "elecstaff@campusfix.demo",
    fullName: "Demo Electrical Technician",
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

    const elecPolicy = await policyRepo.getByCategory("ELECTRICAL");
    const itPolicy = await policyRepo.getByCategory("IT_NETWORK");
    const plumbPolicy = await policyRepo.getByCategory("PLUMBING");

    const requester1 = SYNTHETIC_POSTGRES_USERS[0]!;
    const requester2 = SYNTHETIC_POSTGRES_USERS[1]!;
    const electricalTech = SYNTHETIC_POSTGRES_USERS[2]!;
    const adminActor = SYNTHETIC_POSTGRES_USERS[4]!;

    // 1. Electrical escalation awaiting review (visible to User 1, Electrical Staff & Admin)
    const r1 = await reqRepo.createRequestWithAudit({
      requesterId: requester1.id,
      requesterRole: "requester",
      title: "Hallway light flickering outside Room 204",
      description:
        "Overhead fluorescent light flickers continuously and emits a faint buzz near the stairwell.",
      building: "Science Hall",
      locationDetail: "Floor 2 Corridor",
      categoryHint: "ELECTRICAL",
      urgencyHint: "HIGH",
    });
    const r1Routed = await reqRepo.assignOrEscalateInTransaction({
      requestId: r1.id,
      normalizedCategory: "ELECTRICAL",
      priority: "HIGH",
      nextState: "needs_human_review",
      assignedQueue: elecPolicy?.queueName ?? "facilities-electrical",
      aiSummary: "Flickering hallway light with electrical buzz in Science Hall.",
      aiConfidence: 0.71,
      aiRationale: "Potential ballast or wiring fault flagged for staff review.",
      missingInfo: [],
      requiresHumanReview: true,
      emergencyFlagged: false,
      reason: "Escalated for technician safety verification before dispatch",
    });
    const exec1 = await agentRepo.createExecution({
      requestId: r1Routed.id,
      graphName: "campusfix_service_triage_v1",
      planSteps: [
        "Validate request intake details",
        "Categorize issue and assess urgency",
        "Check campus service policy thresholds",
        "Hold for staff review",
      ],
      modelId: "policy-baseline",
    });
    await agentRepo.appendToolTrace({
      executionId: exec1,
      requestId: r1Routed.id,
      stepIndex: 0,
      toolName: "lookup_service_policy",
      sanitizedInputSummary: { category: "ELECTRICAL" },
      observedResultSummary: {
        queueName: elecPolicy?.queueName ?? "facilities-electrical",
        slaTargetHours: elecPolicy?.slaTargetHours ?? 12,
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
        assignedQueue: elecPolicy?.queueName ?? "facilities-electrical",
      },
      status: "success",
      durationMs: 5,
    });
    await agentRepo.completeExecution({
      executionId: exec1,
      status: "completed",
      usedFallback: false,
      errorSummary: null,
    });

    // 2. Electrical remaining queued ticket ready to start
    const r2 = await reqRepo.createRequestWithAudit({
      requesterId: requester1.id,
      requesterRole: "requester",
      title: "Power outlet dead at lab bench",
      description:
        "Twin wall sockets along the north lab bench have no power after breaker check.",
      building: "Science Hall",
      locationDetail: "Chemistry Lab 108",
      categoryHint: "ELECTRICAL",
      urgencyHint: "MEDIUM",
    });
    await reqRepo.assignOrEscalateInTransaction({
      requestId: r2.id,
      normalizedCategory: "ELECTRICAL",
      priority: "MEDIUM",
      nextState: "assigned",
      assignedQueue: elecPolicy?.queueName ?? "facilities-electrical",
      aiSummary: "Unpowered wall outlet in Chemistry Lab 108.",
      aiConfidence: 0.92,
      aiRationale: "Clear electrical repair with room number.",
      missingInfo: [],
      requiresHumanReview: false,
      emergencyFlagged: false,
      reason: "Assigned to Electrical Team",
    });

    // 3. Electrical active work in progress
    const r3 = await reqRepo.createRequestWithAudit({
      requesterId: requester1.id,
      requesterRole: "requester",
      title: "Loose wall switch plate near west exit",
      description:
        "Light switch housing is cracked and shifts when pressed.",
      building: "Engineering Annex",
      locationDetail: "Ground Floor West Exit",
      categoryHint: "ELECTRICAL",
      urgencyHint: "LOW",
    });
    await reqRepo.assignOrEscalateInTransaction({
      requestId: r3.id,
      normalizedCategory: "ELECTRICAL",
      priority: "LOW",
      nextState: "assigned",
      assignedQueue: elecPolicy?.queueName ?? "facilities-electrical",
      aiSummary: "Damaged light switch cover at Engineering Annex exit.",
      aiConfidence: 0.9,
      aiRationale: "Routine electrical hardware replacement.",
      missingInfo: [],
      requiresHumanReview: false,
      emergencyFlagged: false,
      reason: "Assigned to Electrical Team",
    });
    await reqRepo.updateStateWithAudit({
      requestId: r3.id,
      actor: electricalTech,
      nextState: "in_progress",
      reason: "Technician picked up replacement faceplate",
    });

    // 4. Electrical resolved awaiting user confirmation (shows in Worked & Cleared + User Action Needed)
    const r4 = await reqRepo.createRequestWithAudit({
      requesterId: requester1.id,
      requesterRole: "requester",
      title: "Dim stairwell reading lamp on Mezzanine",
      description:
        "Corner study desk lamp flickered and stopped turning on.",
      building: "Main Library",
      locationDetail: "Mezzanine Quiet Zone",
      categoryHint: "ELECTRICAL",
      urgencyHint: "LOW",
    });
    await reqRepo.assignOrEscalateInTransaction({
      requestId: r4.id,
      normalizedCategory: "ELECTRICAL",
      priority: "LOW",
      nextState: "assigned",
      assignedQueue: elecPolicy?.queueName ?? "facilities-electrical",
      aiSummary: "Desk lamp failure in Main Library Mezzanine.",
      aiConfidence: 0.89,
      aiRationale: "Clear lighting repair request.",
      missingInfo: [],
      requiresHumanReview: false,
      emergencyFlagged: false,
      reason: "Assigned to Electrical Team",
    });
    await reqRepo.updateStateWithAudit({
      requestId: r4.id,
      actor: electricalTech,
      nextState: "in_progress",
      reason: "Inspecting Mezzanine study desk lighting",
    });
    await reqRepo.updateStateWithAudit({
      requestId: r4.id,
      actor: electricalTech,
      nextState: "resolved",
      resolutionNotes: "Installed new LED bulb and tested dimmer switch.",
      reason: "Replaced faulty bulb and verified operation",
    });

    // 5. IT Network open issue
    const r5 = await reqRepo.createRequestWithAudit({
      requesterId: requester1.id,
      requesterRole: "requester",
      title: "Classroom Wi-Fi drops during morning lectures",
      description:
        "Students lose wireless connection every 15 minutes near the back projector row.",
      building: "Academic Block B",
      locationDetail: "Lecture Hall 201",
      categoryHint: "IT_NETWORK",
      urgencyHint: "HIGH",
    });
    await reqRepo.assignOrEscalateInTransaction({
      requestId: r5.id,
      normalizedCategory: "IT_NETWORK",
      priority: "HIGH",
      nextState: "assigned",
      assignedQueue: itPolicy?.queueName ?? "campus-it-network",
      aiSummary: "Intermittent Wi-Fi dropouts in Lecture Hall 201.",
      aiConfidence: 0.94,
      aiRationale: "Specific lecture hall and recurring network symptom provided.",
      missingInfo: [],
      requiresHumanReview: false,
      emergencyFlagged: false,
      reason: "Assigned to IT Network Team",
    });

    // 6. Plumbing closed ticket (clean historical completion)
    const r6 = await reqRepo.createRequestWithAudit({
      requesterId: requester2.id,
      requesterRole: "requester",
      title: "Restroom sink faucet leaking steadily",
      description:
        "Cold water tap continues dripping after being shut completely.",
      building: "Student Union",
      locationDetail: "First Floor Washroom",
      categoryHint: "PLUMBING",
      urgencyHint: "MEDIUM",
    });
    await reqRepo.assignOrEscalateInTransaction({
      requestId: r6.id,
      normalizedCategory: "PLUMBING",
      priority: "MEDIUM",
      nextState: "assigned",
      assignedQueue: plumbPolicy?.queueName ?? "facilities-plumbing",
      aiSummary: "Dripping sink faucet in Student Union washroom.",
      aiConfidence: 0.93,
      aiRationale: "Standard plumbing repair with room location.",
      missingInfo: [],
      requiresHumanReview: false,
      emergencyFlagged: false,
      reason: "Assigned to Plumbing Team",
    });
    await reqRepo.updateStateWithAudit({
      requestId: r6.id,
      actor: adminActor,
      nextState: "in_progress",
      reason: "Plumber dispatched with replacement cartridge",
    });
    await reqRepo.updateStateWithAudit({
      requestId: r6.id,
      actor: adminActor,
      nextState: "resolved",
      resolutionNotes: "Replaced worn valve washer and checked seal.",
      reason: "Faucet leak stopped",
    });
    await reqRepo.updateStateWithAudit({
      requestId: r6.id,
      actor: requester2,
      nextState: "closed",
      reason: "Confirmed fixed by requester",
    });

    return { usersSeeded: SYNTHETIC_POSTGRES_USERS.length, requestsSeeded: 6 };
  } finally {
    await lockClient.query("SELECT pg_advisory_unlock(72491001)");
    lockClient.release();
  }
}
