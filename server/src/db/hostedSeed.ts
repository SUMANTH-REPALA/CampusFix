import crypto from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Pool, PoolClient } from "pg";
import type {
  RequestPriority,
  RequestState,
  ServiceCategory,
  UserRole,
} from "@campusfix/shared";
import { hashPassword } from "../auth/jwt.js";
import { createDatabasePool } from "./pool.js";

export const HOSTED_TARGET_PROJECT_REF = "pgndlvqofguakgqjvsof";
export const HOSTED_SESSION_POOLER_HOST =
  "aws-1-ap-northeast-1.pooler.supabase.com";
export const HOSTED_SEED_ADVISORY_LOCK_KEY = 72491099;

export class HostedSeedConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "HostedSeedConflictError";
  }
}

export interface HostedSyntheticUserSpec {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  queueScope: string | null;
}

export const HOSTED_SYNTHETIC_USERS: readonly HostedSyntheticUserSpec[] = [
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

interface StarterAuditSpec {
  actorId: string | null;
  actorRole: "requester" | "staff" | "admin" | "system";
  fromState: RequestState | null;
  toState: RequestState;
  reason: string;
  metadata?: Record<string, unknown>;
}

export interface HostedStarterRequestSpec {
  ticketCode: string;
  requesterId: string;
  title: string;
  description: string;
  categoryHint: ServiceCategory;
  normalizedCategory: ServiceCategory;
  building: string;
  locationDetail: string;
  urgencyHint: RequestPriority;
  priority: RequestPriority;
  state: RequestState;
  assignedQueue: string;
  assignedStaffId: string | null;
  aiSummary: string;
  aiConfidence: number;
  aiRationale: string;
  requiresHumanReview: boolean;
  emergencyFlagged: boolean;
  resolutionNotes: string | null;
  auditEvents: readonly StarterAuditSpec[];
}

const REQUESTER_1 = HOSTED_SYNTHETIC_USERS[0]!.id;
const REQUESTER_2 = HOSTED_SYNTHETIC_USERS[1]!.id;
const ELECTRICAL_TECH = HOSTED_SYNTHETIC_USERS[2]!.id;
const ADMIN_ACTOR = HOSTED_SYNTHETIC_USERS[4]!.id;

export const HOSTED_STARTER_REQUESTS: readonly HostedStarterRequestSpec[] = [
  {
    ticketCode: "CF-DEMO-0001",
    requesterId: REQUESTER_1,
    title: "Hallway light flickering outside Room 204",
    description:
      "Overhead fluorescent light flickers continuously and emits a faint buzz near the stairwell.",
    categoryHint: "ELECTRICAL",
    normalizedCategory: "ELECTRICAL",
    building: "Science Hall",
    locationDetail: "Floor 2 Corridor",
    urgencyHint: "HIGH",
    priority: "HIGH",
    state: "needs_human_review",
    assignedQueue: "facilities-electrical",
    assignedStaffId: null,
    aiSummary: "Flickering hallway light with electrical buzz in Science Hall.",
    aiConfidence: 0.71,
    aiRationale: "Potential ballast or wiring fault flagged for staff review.",
    requiresHumanReview: true,
    emergencyFlagged: false,
    resolutionNotes: null,
    auditEvents: [
      {
        actorId: REQUESTER_1,
        actorRole: "requester",
        fromState: null,
        toState: "submitted",
        reason: "Request submitted by authenticated user",
      },
      {
        actorId: null,
        actorRole: "system",
        fromState: "submitted",
        toState: "needs_human_review",
        reason: "Escalated for technician safety verification before dispatch",
      },
    ],
  },
  {
    ticketCode: "CF-DEMO-0002",
    requesterId: REQUESTER_1,
    title: "Power outlet dead at lab bench",
    description:
      "Twin wall sockets along the north lab bench have no power after breaker check.",
    categoryHint: "ELECTRICAL",
    normalizedCategory: "ELECTRICAL",
    building: "Science Hall",
    locationDetail: "Chemistry Lab 108",
    urgencyHint: "MEDIUM",
    priority: "MEDIUM",
    state: "assigned",
    assignedQueue: "facilities-electrical",
    assignedStaffId: null,
    aiSummary: "Unpowered wall outlet in Chemistry Lab 108.",
    aiConfidence: 0.92,
    aiRationale: "Clear electrical repair with room number.",
    requiresHumanReview: false,
    emergencyFlagged: false,
    resolutionNotes: null,
    auditEvents: [
      {
        actorId: REQUESTER_1,
        actorRole: "requester",
        fromState: null,
        toState: "submitted",
        reason: "Request submitted by authenticated user",
      },
      {
        actorId: null,
        actorRole: "system",
        fromState: "submitted",
        toState: "assigned",
        reason: "Assigned to Electrical Team",
      },
    ],
  },
  {
    ticketCode: "CF-DEMO-0003",
    requesterId: REQUESTER_1,
    title: "Loose wall switch plate near west exit",
    description:
      "Light switch housing is cracked and shifts when pressed.",
    categoryHint: "ELECTRICAL",
    normalizedCategory: "ELECTRICAL",
    building: "Engineering Annex",
    locationDetail: "Ground Floor West Exit",
    urgencyHint: "LOW",
    priority: "LOW",
    state: "in_progress",
    assignedQueue: "facilities-electrical",
    assignedStaffId: ELECTRICAL_TECH,
    aiSummary: "Damaged light switch cover at Engineering Annex exit.",
    aiConfidence: 0.9,
    aiRationale: "Routine electrical hardware replacement.",
    requiresHumanReview: false,
    emergencyFlagged: false,
    resolutionNotes: null,
    auditEvents: [
      {
        actorId: REQUESTER_1,
        actorRole: "requester",
        fromState: null,
        toState: "submitted",
        reason: "Request submitted by authenticated user",
      },
      {
        actorId: null,
        actorRole: "system",
        fromState: "submitted",
        toState: "assigned",
        reason: "Assigned to Electrical Team",
      },
      {
        actorId: ELECTRICAL_TECH,
        actorRole: "staff",
        fromState: "assigned",
        toState: "in_progress",
        reason: "Technician picked up replacement faceplate",
      },
    ],
  },
  {
    ticketCode: "CF-DEMO-0004",
    requesterId: REQUESTER_1,
    title: "Dim stairwell reading lamp on Mezzanine",
    description:
      "Corner study desk lamp flickered and stopped turning on.",
    categoryHint: "ELECTRICAL",
    normalizedCategory: "ELECTRICAL",
    building: "Main Library",
    locationDetail: "Mezzanine Quiet Zone",
    urgencyHint: "LOW",
    priority: "LOW",
    state: "resolved",
    assignedQueue: "facilities-electrical",
    assignedStaffId: ELECTRICAL_TECH,
    aiSummary: "Desk lamp failure in Main Library Mezzanine.",
    aiConfidence: 0.89,
    aiRationale: "Clear lighting repair request.",
    requiresHumanReview: false,
    emergencyFlagged: false,
    resolutionNotes: "Installed new LED bulb and tested dimmer switch.",
    auditEvents: [
      {
        actorId: REQUESTER_1,
        actorRole: "requester",
        fromState: null,
        toState: "submitted",
        reason: "Request submitted by authenticated user",
      },
      {
        actorId: null,
        actorRole: "system",
        fromState: "submitted",
        toState: "assigned",
        reason: "Assigned to Electrical Team",
      },
      {
        actorId: ELECTRICAL_TECH,
        actorRole: "staff",
        fromState: "assigned",
        toState: "in_progress",
        reason: "Inspecting Mezzanine study desk lighting",
      },
      {
        actorId: ELECTRICAL_TECH,
        actorRole: "staff",
        fromState: "in_progress",
        toState: "resolved",
        reason: "Replaced faulty bulb and verified operation",
      },
    ],
  },
  {
    ticketCode: "CF-DEMO-0005",
    requesterId: REQUESTER_1,
    title: "Classroom Wi-Fi drops during morning lectures",
    description:
      "Students lose wireless connection every 15 minutes near the back projector row.",
    categoryHint: "IT_NETWORK",
    normalizedCategory: "IT_NETWORK",
    building: "Academic Block B",
    locationDetail: "Lecture Hall 201",
    urgencyHint: "HIGH",
    priority: "HIGH",
    state: "assigned",
    assignedQueue: "campus-it-network",
    assignedStaffId: null,
    aiSummary: "Intermittent Wi-Fi dropouts in Lecture Hall 201.",
    aiConfidence: 0.94,
    aiRationale:
      "Specific lecture hall and recurring network symptom provided.",
    requiresHumanReview: false,
    emergencyFlagged: false,
    resolutionNotes: null,
    auditEvents: [
      {
        actorId: REQUESTER_1,
        actorRole: "requester",
        fromState: null,
        toState: "submitted",
        reason: "Request submitted by authenticated user",
      },
      {
        actorId: null,
        actorRole: "system",
        fromState: "submitted",
        toState: "assigned",
        reason: "Assigned to IT Network Team",
      },
    ],
  },
  {
    ticketCode: "CF-DEMO-0006",
    requesterId: REQUESTER_2,
    title: "Restroom sink faucet leaking steadily",
    description:
      "Cold water tap continues dripping after being shut completely.",
    categoryHint: "PLUMBING",
    normalizedCategory: "PLUMBING",
    building: "Student Union",
    locationDetail: "First Floor Washroom",
    urgencyHint: "MEDIUM",
    priority: "MEDIUM",
    state: "closed",
    assignedQueue: "facilities-plumbing",
    assignedStaffId: null,
    aiSummary: "Dripping sink faucet in Student Union washroom.",
    aiConfidence: 0.93,
    aiRationale: "Standard plumbing repair with room location.",
    requiresHumanReview: false,
    emergencyFlagged: false,
    resolutionNotes: "Replaced worn valve washer and checked seal.",
    auditEvents: [
      {
        actorId: REQUESTER_2,
        actorRole: "requester",
        fromState: null,
        toState: "submitted",
        reason: "Request submitted by authenticated user",
      },
      {
        actorId: null,
        actorRole: "system",
        fromState: "submitted",
        toState: "assigned",
        reason: "Assigned to Plumbing Team",
      },
      {
        actorId: ADMIN_ACTOR,
        actorRole: "admin",
        fromState: "assigned",
        toState: "in_progress",
        reason: "Plumber dispatched with replacement cartridge",
      },
      {
        actorId: ADMIN_ACTOR,
        actorRole: "admin",
        fromState: "in_progress",
        toState: "resolved",
        reason: "Faucet leak stopped",
      },
      {
        actorId: REQUESTER_2,
        actorRole: "requester",
        fromState: "resolved",
        toState: "closed",
        reason: "Confirmed fixed by requester",
      },
    ],
  },
];

export interface ValidatedHostedTarget {
  projectRef: string;
  host: string;
  port: string;
  database: string;
  usernameContainsRef: boolean;
}

/**
 * Validates both the explicit CLI/caller target project reference and that the connection
 * string points strictly to the Supabase Session Pooler for CampusFix (never echoing credentials).
 */
export function assertHostedSessionPoolerTarget(params: {
  targetProjectRef: string;
  databaseUrl: string | undefined;
}): ValidatedHostedTarget {
  if (params.targetProjectRef !== HOSTED_TARGET_PROJECT_REF) {
    throw new Error(
      `Refusing hosted seed: expected target project ref "${HOSTED_TARGET_PROJECT_REF}", received "${params.targetProjectRef || "<empty>"}".`
    );
  }

  if (!params.databaseUrl) {
    throw new Error("Refusing hosted seed: DATABASE_URL is not configured.");
  }

  let parsed: URL;
  try {
    parsed = new URL(params.databaseUrl);
  } catch {
    throw new Error("Refusing hosted seed: DATABASE_URL is not a valid URL.");
  }

  const host = parsed.hostname.toLowerCase();
  const port = parsed.port || "5432";
  const database = parsed.pathname.replace(/^\/+/, "");
  const username = decodeURIComponent(parsed.username);
  const sslmode = parsed.searchParams.get("sslmode")?.toLowerCase();

  if (host !== HOSTED_SESSION_POOLER_HOST) {
    throw new Error(
      `Refusing hosted seed: host must be "${HOSTED_SESSION_POOLER_HOST}", got "${host}".`
    );
  }
  if (port !== "5432") {
    throw new Error(
      `Refusing hosted seed: Session Pooler port 5432 is required, got port ${port}.`
    );
  }
  if (database !== "postgres") {
    throw new Error(
      `Refusing hosted seed: database must be "postgres", got "${database}".`
    );
  }
  if (!username.includes(HOSTED_TARGET_PROJECT_REF)) {
    throw new Error(
      `Refusing hosted seed: database username does not match project ref "${HOSTED_TARGET_PROJECT_REF}".`
    );
  }
  if (
    sslmode &&
    ["disable", "allow", "prefer", "no-verify"].includes(sslmode)
  ) {
    throw new Error(
      "Refusing hosted seed: insecure sslmode is not permitted."
    );
  }

  return {
    projectRef: HOSTED_TARGET_PROJECT_REF,
    host,
    port,
    database,
    usernameContainsRef: true,
  };
}

export interface HostedSeedResult {
  action: "seeded" | "noop_already_seeded";
  projectRef: string;
  inserted: {
    userProfiles: number;
    requests: number;
    requestAuditEvents: number;
    agentExecutions: number;
    agentToolTraces: number;
  };
  verifiedCounts: {
    userProfiles: number;
    requests: number;
    servicePolicies: number;
    requestAuditEvents: number;
    agentExecutions: number;
    agentToolTraces: number;
  };
}

interface ExistingUserCheck {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  queue_scope: string | null;
  is_active: boolean;
}

interface ExistingRequestCheck {
  id: string;
  ticket_code: string;
  requester_id: string;
  title: string;
  normalized_category: ServiceCategory;
  priority: RequestPriority;
  state: RequestState;
  assigned_queue: string | null;
  assigned_staff_id: string | null;
}

/**
 * Executes the strict idempotent hosted demo seed inside one transaction using a single
 * already-locked PostgreSQL client connection. Never drops, truncates, or updates rows.
 */
export async function runHostedSeedTransaction(
  client: PoolClient,
  projectRef: string
): Promise<HostedSeedResult> {
  if (projectRef !== HOSTED_TARGET_PROJECT_REF) {
    throw new Error(
      `Refusing hosted seed: expected project ref "${HOSTED_TARGET_PROJECT_REF}".`
    );
  }

  await client.query("BEGIN");
  try {
    const policiesRes = await client.query<{
      category: ServiceCategory;
      queue_name: string;
      sla_target_hours: number;
      is_active: boolean;
    }>(
      `SELECT category, queue_name, sla_target_hours, is_active
       FROM public.service_policies`
    );
    if (policiesRes.rows.length !== 7) {
      throw new HostedSeedConflictError(
        `Expected 7 service_policies rows before seeding, found ${policiesRes.rows.length}.`
      );
    }

    const elecPolicy = policiesRes.rows.find(
      (p) => p.category === "ELECTRICAL" && p.is_active
    );
    if (!elecPolicy) {
      throw new HostedSeedConflictError(
        "Required active ELECTRICAL policy is missing."
      );
    }

    const [
      existingUsersRes,
      existingReqsRes,
      existingAuditCountRes,
      existingExecRes,
      existingTraceRes,
    ] = await Promise.all([
      client.query<ExistingUserCheck>(
        `SELECT id, email, full_name, role, queue_scope, is_active
         FROM public.user_profiles`
      ),
      client.query<ExistingRequestCheck>(
        `SELECT id, ticket_code, requester_id, title, normalized_category, priority, state, assigned_queue, assigned_staff_id
         FROM public.requests`
      ),
      client.query<{ cnt: number }>(
        `SELECT COUNT(*)::int AS cnt FROM public.request_audit_events`
      ),
      client.query<{ id: string; request_id: string; graph_name: string }>(
        `SELECT id, request_id, graph_name FROM public.agent_executions`
      ),
      client.query<{ id: string; execution_id: string; tool_name: string }>(
        `SELECT id, execution_id, tool_name FROM public.agent_tool_traces`
      ),
    ]);

    const existingUsers = existingUsersRes.rows;
    const existingReqs = existingReqsRes.rows;
    const existingAuditCount = existingAuditCountRes.rows[0]?.cnt ?? 0;
    const existingExecs = existingExecRes.rows;
    const existingTraces = existingTraceRes.rows;

    const totalExpectedAuditEvents = HOSTED_STARTER_REQUESTS.reduce(
      (sum, item) => sum + item.auditEvents.length,
      0
    );

    const anyExistingRows =
      existingUsers.length > 0 ||
      existingReqs.length > 0 ||
      existingAuditCount > 0 ||
      existingExecs.length > 0 ||
      existingTraces.length > 0;

    if (anyExistingRows) {
      // Idempotence check: verify whether the EXACT expected demo dataset already exists untouched
      if (
        existingUsers.length !== HOSTED_SYNTHETIC_USERS.length ||
        existingReqs.length !== HOSTED_STARTER_REQUESTS.length ||
        existingExecs.length !== 1 ||
        existingTraces.length !== 2 ||
        existingAuditCount !== totalExpectedAuditEvents
      ) {
        throw new HostedSeedConflictError(
          `Aborting seed: partial or unexpected operational rows exist (users=${existingUsers.length}, requests=${existingReqs.length}, audits=${existingAuditCount}, executions=${existingExecs.length}, traces=${existingTraces.length}).`
        );
      }

      const userByEmail = new Map(existingUsers.map((u) => [u.email, u]));
      for (const spec of HOSTED_SYNTHETIC_USERS) {
        const found = userByEmail.get(spec.email);
        if (
          !found ||
          found.id !== spec.id ||
          found.full_name !== spec.fullName ||
          found.role !== spec.role ||
          found.queue_scope !== spec.queueScope ||
          !found.is_active
        ) {
          throw new HostedSeedConflictError(
            `Aborting seed: user profile collision or field mismatch for ${spec.email}.`
          );
        }
      }

      const reqByCode = new Map(existingReqs.map((r) => [r.ticket_code, r]));
      for (const spec of HOSTED_STARTER_REQUESTS) {
        const found = reqByCode.get(spec.ticketCode);
        if (
          !found ||
          found.title !== spec.title ||
          found.normalized_category !== spec.normalizedCategory ||
          found.priority !== spec.priority ||
          found.state !== spec.state ||
          found.assigned_queue !== spec.assignedQueue ||
          found.requester_id !== spec.requesterId ||
          found.assigned_staff_id !== spec.assignedStaffId
        ) {
          throw new HostedSeedConflictError(
            `Aborting seed: starter request collision or field mismatch for ${spec.ticketCode}.`
          );
        }
      }

      const escalatedReq = reqByCode.get("CF-DEMO-0001")!;
      if (
        existingExecs[0]?.request_id !== escalatedReq.id ||
        existingTraces.some((t) => t.execution_id !== existingExecs[0]?.id)
      ) {
        throw new HostedSeedConflictError(
          "Aborting seed: execution or trace linkage mismatch for CF-DEMO-0001."
        );
      }

      await client.query("COMMIT");
      return {
        action: "noop_already_seeded",
        projectRef,
        inserted: {
          userProfiles: 0,
          requests: 0,
          requestAuditEvents: 0,
          agentExecutions: 0,
          agentToolTraces: 0,
        },
        verifiedCounts: {
          userProfiles: existingUsers.length,
          requests: existingReqs.length,
          servicePolicies: policiesRes.rows.length,
          requestAuditEvents: existingAuditCount,
          agentExecutions: existingExecs.length,
          agentToolTraces: existingTraces.length,
        },
      };
    }

    // 1. Insert the 5 synthetic user profiles with distinct per-account random passwords (never retained)
    for (const user of HOSTED_SYNTHETIC_USERS) {
      const randomPassword = crypto.randomBytes(24).toString("base64url");
      const passwordHash = await hashPassword(randomPassword);
      await client.query(
        `INSERT INTO public.user_profiles (
           id, email, full_name, role, queue_scope, password_hash, is_active
         )
         VALUES ($1, $2, $3, $4, $5, $6, true)`,
        [
          user.id,
          user.email.trim().toLowerCase(),
          user.fullName,
          user.role,
          user.queueScope,
          passwordHash,
        ]
      );
    }

    // 2. Insert the 6 starter requests and their append-only audit events in valid FK order
    let auditInserted = 0;
    let escalatedRequestId: string | null = null;

    for (const reqSpec of HOSTED_STARTER_REQUESTS) {
      const insertedReq = await client.query<{ id: string }>(
        `INSERT INTO public.requests (
           ticket_code,
           requester_id,
           title,
           description,
           category_hint,
           normalized_category,
           building,
           location_detail,
           urgency_hint,
           priority,
           state,
           assigned_queue,
           assigned_staff_id,
           ai_summary,
           ai_confidence,
           ai_rationale,
           missing_info,
           requires_human_review,
           emergency_flagged,
           resolution_notes
         )
         VALUES (
           $1, $2, $3, $4, $5, $6, $7, $8, $9, $10,
           $11, $12, $13, $14, $15, $16, '[]'::jsonb, $17, $18, $19
         )
         RETURNING id`,
        [
          reqSpec.ticketCode,
          reqSpec.requesterId,
          reqSpec.title,
          reqSpec.description,
          reqSpec.categoryHint,
          reqSpec.normalizedCategory,
          reqSpec.building,
          reqSpec.locationDetail,
          reqSpec.urgencyHint,
          reqSpec.priority,
          reqSpec.state,
          reqSpec.assignedQueue,
          reqSpec.assignedStaffId,
          reqSpec.aiSummary,
          reqSpec.aiConfidence,
          reqSpec.aiRationale,
          reqSpec.requiresHumanReview,
          reqSpec.emergencyFlagged,
          reqSpec.resolutionNotes,
        ]
      );

      const requestId = insertedReq.rows[0]!.id;
      if (reqSpec.ticketCode === "CF-DEMO-0001") {
        escalatedRequestId = requestId;
      }

      for (const audit of reqSpec.auditEvents) {
        await client.query(
          `INSERT INTO public.request_audit_events (
             request_id, actor_id, actor_role, from_state, to_state, reason, metadata
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)`,
          [
            requestId,
            audit.actorId,
            audit.actorRole,
            audit.fromState,
            audit.toState,
            audit.reason,
            JSON.stringify(audit.metadata ?? {}),
          ]
        );
        auditInserted += 1;
      }
    }

    if (!escalatedRequestId) {
      throw new Error("Escalated starter request CF-DEMO-0001 was not inserted.");
    }

    // 3. Insert 1 agent_executions record and 2 sanitized agent_tool_traces for CF-DEMO-0001
    const execRes = await client.query<{ id: string }>(
      `INSERT INTO public.agent_executions (
         request_id,
         graph_name,
         plan_steps,
         execution_status,
         model_id,
         used_fallback,
         completed_at
       )
       VALUES ($1, $2, $3::jsonb, 'completed', 'policy-baseline', false, NOW())
       RETURNING id`,
      [
        escalatedRequestId,
        "campusfix_service_triage_v1",
        JSON.stringify([
          "Validate request intake details",
          "Categorize issue and assess urgency",
          "Check campus service policy thresholds",
          "Hold for staff review",
        ]),
      ]
    );
    const executionId = execRes.rows[0]!.id;

    await client.query(
      `INSERT INTO public.agent_tool_traces (
         execution_id,
         request_id,
         step_index,
         tool_name,
         sanitized_input_summary,
         observed_result_summary,
         status,
         duration_ms
       )
       VALUES
         ($1, $2, 0, 'lookup_service_policy', $3::jsonb, $4::jsonb, 'success', 4),
         ($1, $2, 1, 'assign_or_escalate_request', $5::jsonb, $6::jsonb, 'success', 5)`,
      [
        executionId,
        escalatedRequestId,
        JSON.stringify({ category: "ELECTRICAL" }),
        JSON.stringify({
          queueName: elecPolicy.queue_name,
          slaTargetHours: elecPolicy.sla_target_hours,
        }),
        JSON.stringify({ requestId: escalatedRequestId }),
        JSON.stringify({
          state: "needs_human_review",
          assignedQueue: elecPolicy.queue_name,
        }),
      ]
    );

    await client.query("COMMIT");

    return {
      action: "seeded",
      projectRef,
      inserted: {
        userProfiles: HOSTED_SYNTHETIC_USERS.length,
        requests: HOSTED_STARTER_REQUESTS.length,
        requestAuditEvents: auditInserted,
        agentExecutions: 1,
        agentToolTraces: 2,
      },
      verifiedCounts: {
        userProfiles: HOSTED_SYNTHETIC_USERS.length,
        requests: HOSTED_STARTER_REQUESTS.length,
        servicePolicies: policiesRes.rows.length,
        requestAuditEvents: auditInserted,
        agentExecutions: 1,
        agentToolTraces: 2,
      },
    };
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  }
}

/**
 * Acquires one Session Pooler client under a PostgreSQL advisory lock, runs the safe
 * single-transaction seed, and always releases the advisory lock + client.
 */
export async function executeHostedDemoSeed(options: {
  targetProjectRef: string;
  databaseUrl: string | undefined;
  databaseSslCa?: string;
  poolOverride?: Pool;
  skipPoolerUriValidationForTest?: boolean;
}): Promise<HostedSeedResult> {
  if (!options.skipPoolerUriValidationForTest) {
    assertHostedSessionPoolerTarget({
      targetProjectRef: options.targetProjectRef,
      databaseUrl: options.databaseUrl,
    });
  } else if (options.targetProjectRef !== HOSTED_TARGET_PROJECT_REF) {
    throw new Error(
      `Refusing hosted seed: expected target project ref "${HOSTED_TARGET_PROJECT_REF}", received "${options.targetProjectRef || "<empty>"}".`
    );
  }

  const ownedPool =
    options.poolOverride ??
    createDatabasePool({
      DATABASE_URL: options.databaseUrl,
      PG_POOL_MAX: 1,
      DATABASE_SSL_CA: options.databaseSslCa,
    });

  if (!ownedPool) {
    throw new Error("DATABASE_URL is required to execute hosted seeding.");
  }

  const client = await ownedPool.connect();
  let lockAcquired = false;
  try {
    await client.query("SELECT pg_advisory_lock($1)", [
      HOSTED_SEED_ADVISORY_LOCK_KEY,
    ]);
    lockAcquired = true;
    return await runHostedSeedTransaction(client, options.targetProjectRef);
  } finally {
    if (lockAcquired) {
      await client
        .query("SELECT pg_advisory_unlock($1)", [HOSTED_SEED_ADVISORY_LOCK_KEY])
        .catch(() => {});
    }
    client.release();
    if (!options.poolOverride) {
      await ownedPool.end();
    }
  }
}

function parseProjectRefArg(argv: string[]): string {
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i] ?? "";
    if (arg.startsWith("--project-ref=")) {
      return arg.slice("--project-ref=".length).trim();
    }
    if (arg === "--project-ref" && argv[i + 1]) {
      return argv[i + 1]!.trim();
    }
  }
  return "";
}

const entryFile = process.argv[1] ? path.resolve(process.argv[1]) : "";
const currentFile = fileURLToPath(import.meta.url);

if (entryFile === currentFile) {
  const targetProjectRef = parseProjectRefArg(process.argv.slice(2));
  executeHostedDemoSeed({
    targetProjectRef,
    databaseUrl: process.env.DATABASE_URL,
    databaseSslCa: process.env.DATABASE_SSL_CA,
  })
    .then((result) => {
      console.info(JSON.stringify(result, null, 2));
    })
    .catch((err: unknown) => {
      const message =
        err instanceof Error ? err.message : "Hosted seed failed unexpectedly";
      console.error(`[campusfix-hosted-seed] ${message}`);
      process.exit(1);
    });
}
