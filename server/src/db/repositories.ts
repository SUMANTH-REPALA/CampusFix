import crypto from "node:crypto";
import type { Pool, PoolClient } from "pg";
import {
  isValidStateTransition,
  type AdminDashboardMetrics,
  type AgentExecutionRecord,
  type AgentToolTraceRecord,
  type AuditEventRecord,
  type AuthUser,
  type RequestDetailResponse,
  type RequestPriority,
  type RequestRecord,
  type RequestState,
  type ServiceCategory,
  type ServicePolicy,
  type UserRole,
} from "@campusfix/shared";
import type { AuthStore, StoredUser } from "../auth/store.js";
import {
  canAccessRequestResource,
  parseQueueScope,
} from "../middleware/auth.js";

interface UserRow {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  queue_scope: string | null;
  password_hash: string;
  is_active: boolean;
}

interface PolicyRow {
  id: string;
  category: ServiceCategory;
  queue_name: string;
  min_confidence: string | number;
  always_review_high_risk: boolean;
  allow_auto_route: boolean;
  safety_keywords: string[];
  sla_target_hours: number;
  is_active: boolean;
}

interface RequestRow {
  id: string;
  ticket_code: string;
  requester_id: string;
  requester_name?: string;
  title: string;
  description: string;
  category_hint: string | null;
  normalized_category: ServiceCategory;
  building: string;
  location_detail: string | null;
  urgency_hint: RequestPriority | null;
  priority: RequestPriority;
  state: RequestState;
  assigned_queue: string | null;
  assigned_staff_id: string | null;
  ai_summary: string | null;
  ai_confidence: string | number | null;
  ai_rationale: string | null;
  missing_info: string[] | null;
  requires_human_review: boolean;
  emergency_flagged: boolean;
  resolution_notes: string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

interface AuditRow {
  id: string;
  request_id: string;
  ticket_code?: string;
  request_title?: string;
  actor_id: string | null;
  actor_role: "requester" | "staff" | "admin" | "system";
  from_state: RequestState | null;
  to_state: RequestState;
  reason: string;
  metadata: Record<string, unknown> | null;
  created_at: Date | string;
}

interface ExecutionRow {
  id: string;
  request_id: string;
  graph_name: string;
  plan_steps: string[] | null;
  execution_status: "running" | "completed" | "fallback" | "failed";
  model_id: string | null;
  used_fallback: boolean;
  error_summary: string | null;
  started_at: Date | string;
  completed_at: Date | string | null;
  created_at: Date | string;
}

interface TraceRow {
  id: string;
  execution_id: string;
  request_id: string;
  step_index: number;
  tool_name: string;
  sanitized_input_summary: Record<string, unknown> | null;
  observed_result_summary: Record<string, unknown> | null;
  status: "success" | "fallback" | "error";
  duration_ms: number;
  created_at: Date | string;
}

function toIso(val: Date | string): string {
  return val instanceof Date ? val.toISOString() : new Date(val).toISOString();
}

function mapUserRow(row: UserRow): StoredUser {
  return {
    id: row.id,
    email: row.email,
    fullName: row.full_name,
    role: row.role,
    queueScope: row.queue_scope,
    passwordHash: row.password_hash,
    isActive: row.is_active,
  };
}

function mapPolicyRow(row: PolicyRow): ServicePolicy {
  return {
    id: row.id,
    category: row.category,
    queueName: row.queue_name,
    minConfidence: Number(row.min_confidence),
    alwaysReviewHighRisk: row.always_review_high_risk,
    allowAutoRoute: row.allow_auto_route,
    safetyKeywords: Array.isArray(row.safety_keywords) ? row.safety_keywords : [],
    slaTargetHours: Number(row.sla_target_hours),
    isActive: row.is_active,
  };
}

function mapRequestRow(row: RequestRow): RequestRecord {
  return {
    id: row.id,
    ticketCode: row.ticket_code,
    requesterId: row.requester_id,
    requesterName: row.requester_name,
    title: row.title,
    description: row.description,
    categoryHint: row.category_hint,
    normalizedCategory: row.normalized_category,
    building: row.building,
    locationDetail: row.location_detail,
    urgencyHint: row.urgency_hint,
    priority: row.priority,
    state: row.state,
    assignedQueue: row.assigned_queue,
    assignedStaffId: row.assigned_staff_id,
    aiSummary: row.ai_summary,
    aiConfidence: row.ai_confidence === null ? null : Number(row.ai_confidence),
    aiRationale: row.ai_rationale,
    missingInfo: Array.isArray(row.missing_info) ? row.missing_info : [],
    requiresHumanReview: row.requires_human_review,
    emergencyFlagged: row.emergency_flagged,
    resolutionNotes: row.resolution_notes,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

function mapAuditRow(row: AuditRow): AuditEventRecord {
  return {
    id: row.id,
    requestId: row.request_id,
    ticketCode: row.ticket_code,
    requestTitle: row.request_title,
    actorId: row.actor_id,
    actorRole: row.actor_role,
    fromState: row.from_state,
    toState: row.to_state,
    reason: row.reason,
    metadata: row.metadata ?? {},
    createdAt: toIso(row.created_at),
  };
}

function mapExecutionRow(row: ExecutionRow): AgentExecutionRecord {
  return {
    id: row.id,
    requestId: row.request_id,
    graphName: row.graph_name,
    planSteps: Array.isArray(row.plan_steps) ? row.plan_steps : [],
    executionStatus: row.execution_status,
    modelId: row.model_id,
    usedFallback: row.used_fallback,
    errorSummary: row.error_summary,
    startedAt: toIso(row.started_at),
    completedAt: row.completed_at ? toIso(row.completed_at) : null,
    createdAt: toIso(row.created_at),
  };
}

function mapTraceRow(row: TraceRow): AgentToolTraceRecord {
  return {
    id: row.id,
    executionId: row.execution_id,
    requestId: row.request_id,
    stepIndex: row.step_index,
    toolName: row.tool_name,
    sanitizedInputSummary: row.sanitized_input_summary ?? {},
    observedResultSummary: row.observed_result_summary ?? {},
    status: row.status,
    durationMs: row.duration_ms,
    createdAt: toIso(row.created_at),
  };
}

export function generateTicketCode(): string {
  const now = new Date();
  const yy = String(now.getUTCFullYear()).slice(-2);
  const mm = String(now.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(now.getUTCDate()).padStart(2, "0");
  const suffix = crypto.randomBytes(2).toString("hex").toUpperCase();
  return `CF-${yy}${mm}${dd}-${suffix}`;
}

export class DomainConflictError extends Error {
  readonly statusCode: number;

  constructor(message: string, statusCode = 409) {
    super(message);
    this.statusCode = statusCode;
  }
}

export class PostgresUserRepository implements AuthStore {
  constructor(private readonly pool: Pool) {}

  async findByEmail(email: string): Promise<StoredUser | null> {
    const normalized = email.trim().toLowerCase();
    const res = await this.pool.query<UserRow>(
      `SELECT id, email, full_name, role, queue_scope, password_hash, is_active
       FROM public.user_profiles
       WHERE email = $1`,
      [normalized]
    );
    const row = res.rows[0];
    return row ? mapUserRow(row) : null;
  }

  async findById(id: string): Promise<StoredUser | null> {
    const res = await this.pool.query<UserRow>(
      `SELECT id, email, full_name, role, queue_scope, password_hash, is_active
       FROM public.user_profiles
       WHERE id = $1`,
      [id]
    );
    const row = res.rows[0];
    return row ? mapUserRow(row) : null;
  }

  async upsertUser(user: StoredUser): Promise<void> {
    const normalized = user.email.trim().toLowerCase();
    await this.pool.query(
      `INSERT INTO public.user_profiles (id, email, full_name, role, queue_scope, password_hash, is_active)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (email) DO UPDATE
       SET full_name = EXCLUDED.full_name,
           role = EXCLUDED.role,
           queue_scope = EXCLUDED.queue_scope,
           password_hash = EXCLUDED.password_hash,
           is_active = EXCLUDED.is_active`,
      [
        user.id,
        normalized,
        user.fullName,
        user.role,
        user.queueScope,
        user.passwordHash,
        user.isActive,
      ]
    );
  }
}

export class PostgresPolicyRepository {
  constructor(private readonly pool: Pool) {}

  async getByCategory(category: ServiceCategory): Promise<ServicePolicy | null> {
    const res = await this.pool.query<PolicyRow>(
      `SELECT id, category, queue_name, min_confidence, always_review_high_risk,
              allow_auto_route, safety_keywords, sla_target_hours, is_active
       FROM public.service_policies
       WHERE category = $1 AND is_active = true`,
      [category]
    );
    const row = res.rows[0];
    return row ? mapPolicyRow(row) : null;
  }

  async listAll(): Promise<ServicePolicy[]> {
    const res = await this.pool.query<PolicyRow>(
      `SELECT id, category, queue_name, min_confidence, always_review_high_risk,
              allow_auto_route, safety_keywords, sla_target_hours, is_active
       FROM public.service_policies
       ORDER BY category ASC`
    );
    return res.rows.map(mapPolicyRow);
  }
}

export interface CreateRequestParams {
  requesterId: string;
  requesterRole: UserRole;
  title: string;
  description: string;
  building: string;
  locationDetail?: string;
  categoryHint?: string;
  urgencyHint?: RequestPriority;
  clientRequestId?: string;
}

export interface RouteOrEscalateParams {
  requestId: string;
  normalizedCategory: ServiceCategory;
  priority: RequestPriority;
  nextState: Extract<
    RequestState,
    "needs_clarification" | "needs_human_review" | "assigned"
  >;
  assignedQueue: string | null;
  aiSummary: string;
  aiConfidence: number;
  aiRationale: string;
  missingInfo: string[];
  requiresHumanReview: boolean;
  emergencyFlagged: boolean;
  reason: string;
  metadata?: Record<string, unknown>;
}

export interface UpdateStateParams {
  requestId: string;
  actor: AuthUser;
  nextState: RequestState;
  allowedFromStates?: readonly RequestState[];
  reason: string;
  overrideCategory?: ServiceCategory;
  overridePriority?: RequestPriority;
  overrideQueue?: string | null;
  requiresHumanReview?: boolean;
  resolutionNotes?: string;
  clarifiedBuilding?: string;
  clarifiedLocationDetail?: string;
  clarificationNotes?: string;
  metadata?: Record<string, unknown>;
}

export interface ListRequestsFilters {
  state?: RequestState;
  category?: ServiceCategory;
  queue?: string;
  requiresHumanReview?: boolean;
}

export class PostgresRequestRepository {
  constructor(private readonly pool: Pool) {}

  private async withTransaction<T>(
    fn: (client: PoolClient) => Promise<T>
  ): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const out = await fn(client);
      await client.query("COMMIT");
      return out;
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  }

  async findDuplicateRequest(params: {
    requesterId: string;
    title: string;
    building: string;
    clientRequestId?: string;
  }): Promise<RequestRecord | null> {
    if (params.clientRequestId) {
      const byClientId = await this.pool.query<RequestRow>(
        `SELECT r.*, u.full_name AS requester_name
         FROM public.requests r
         JOIN public.user_profiles u ON u.id = r.requester_id
         JOIN public.request_audit_events a ON a.request_id = r.id
         WHERE r.requester_id = $1
           AND a.metadata->>'clientRequestId' = $2
         ORDER BY r.created_at DESC
         LIMIT 1`,
        [params.requesterId, params.clientRequestId]
      );
      if (byClientId.rows[0]) {
        return mapRequestRow(byClientId.rows[0]);
      }
    }

    const recentDup = await this.pool.query<RequestRow>(
      `SELECT r.*, u.full_name AS requester_name
       FROM public.requests r
       JOIN public.user_profiles u ON u.id = r.requester_id
       WHERE r.requester_id = $1
         AND lower(trim(r.title)) = lower(trim($2))
         AND lower(trim(r.building)) = lower(trim($3))
         AND r.created_at >= NOW() - INTERVAL '60 seconds'
       ORDER BY r.created_at DESC
       LIMIT 1`,
      [params.requesterId, params.title, params.building]
    );
    return recentDup.rows[0] ? mapRequestRow(recentDup.rows[0]) : null;
  }

  async createRequestWithAudit(
    params: CreateRequestParams
  ): Promise<RequestRecord> {
    const res = await this.findOrCreateRequestWithAudit(params);
    return res.request;
  }

  async findOrCreateRequestWithAudit(
    params: CreateRequestParams
  ): Promise<{ request: RequestRecord; duplicate: boolean }> {
    return this.withTransaction(async (client) => {
      const lockKey = params.clientRequestId
        ? `${params.requesterId}:cid:${params.clientRequestId}`
        : `${params.requesterId}:tb:${params.title.trim().toLowerCase()}::${params.building.trim().toLowerCase()}`;
      await client.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [lockKey]);

      if (params.clientRequestId) {
        const byClientId = await client.query<RequestRow>(
          `SELECT r.*, u.full_name AS requester_name
           FROM public.requests r
           JOIN public.user_profiles u ON u.id = r.requester_id
           JOIN public.request_audit_events a ON a.request_id = r.id
           WHERE r.requester_id = $1
             AND a.metadata->>'clientRequestId' = $2
           ORDER BY r.created_at DESC
           LIMIT 1`,
          [params.requesterId, params.clientRequestId]
        );
        if (byClientId.rows[0]) {
          return { request: mapRequestRow(byClientId.rows[0]), duplicate: true };
        }
      }

      const recentDup = await client.query<RequestRow>(
        `SELECT r.*, u.full_name AS requester_name
         FROM public.requests r
         JOIN public.user_profiles u ON u.id = r.requester_id
         WHERE r.requester_id = $1
           AND lower(trim(r.title)) = lower(trim($2))
           AND lower(trim(r.building)) = lower(trim($3))
           AND r.created_at >= NOW() - INTERVAL '60 seconds'
         ORDER BY r.created_at DESC
         LIMIT 1`,
        [params.requesterId, params.title, params.building]
      );
      if (recentDup.rows[0]) {
        return { request: mapRequestRow(recentDup.rows[0]), duplicate: true };
      }

      const ticketCode = generateTicketCode();
      const inserted = await client.query<RequestRow>(
        `INSERT INTO public.requests (
           ticket_code,
           requester_id,
           title,
           description,
           category_hint,
           building,
           location_detail,
           urgency_hint,
           priority,
           state
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'submitted')
         RETURNING *`,
        [
          ticketCode,
          params.requesterId,
          params.title,
          params.description,
          params.categoryHint ?? null,
          params.building,
          params.locationDetail ?? null,
          params.urgencyHint ?? null,
          params.urgencyHint ?? "MEDIUM",
        ]
      );

      const reqRow = inserted.rows[0]!;
      await client.query(
        `INSERT INTO public.request_audit_events (
           request_id, actor_id, actor_role, from_state, to_state, reason, metadata
         )
         VALUES ($1, $2, $3, NULL, 'submitted', $4, $5::jsonb)`,
        [
          reqRow.id,
          params.requesterId,
          params.requesterRole,
          "Request submitted by authenticated user",
          JSON.stringify(
            params.clientRequestId
              ? { clientRequestId: params.clientRequestId }
              : {}
          ),
        ]
      );

      const nameRes = await client.query<{ full_name: string }>(
        `SELECT full_name FROM public.user_profiles WHERE id = $1`,
        [params.requesterId]
      );
      return {
        request: mapRequestRow({
          ...reqRow,
          requester_name: nameRes.rows[0]?.full_name,
        }),
        duplicate: false,
      };
    });
  }

  async assignOrEscalateInTransaction(
    params: RouteOrEscalateParams
  ): Promise<RequestRecord> {
    return this.withTransaction(async (client) => {
      const locked = await client.query<RequestRow>(
        `SELECT * FROM public.requests WHERE id = $1 FOR UPDATE`,
        [params.requestId]
      );
      const current = locked.rows[0];
      if (!current) {
        throw new DomainConflictError("Request not found", 404);
      }
      if (!isValidStateTransition(current.state, params.nextState)) {
        throw new DomainConflictError(
          `Invalid state transition from ${current.state} to ${params.nextState}`,
          409
        );
      }

      const updated = await client.query<RequestRow>(
        `UPDATE public.requests
         SET normalized_category = $2,
             priority = $3,
             state = $4,
             assigned_queue = $5,
             ai_summary = $6,
             ai_confidence = $7,
             ai_rationale = $8,
             missing_info = $9::jsonb,
             requires_human_review = $10,
             emergency_flagged = $11
         WHERE id = $1
         RETURNING *`,
        [
          params.requestId,
          params.normalizedCategory,
          params.priority,
          params.nextState,
          params.assignedQueue,
          params.aiSummary,
          params.aiConfidence,
          params.aiRationale,
          JSON.stringify(params.missingInfo),
          params.requiresHumanReview,
          params.emergencyFlagged,
        ]
      );

      await client.query(
        `INSERT INTO public.request_audit_events (
           request_id, actor_id, actor_role, from_state, to_state, reason, metadata
         )
         VALUES ($1, NULL, 'system', $2, $3, $4, $5::jsonb)`,
        [
          params.requestId,
          current.state,
          params.nextState,
          params.reason,
          JSON.stringify(params.metadata ?? {}),
        ]
      );

      const nameRes = await client.query<{ full_name: string }>(
        `SELECT full_name FROM public.user_profiles WHERE id = $1`,
        [current.requester_id]
      );
      return mapRequestRow({
        ...updated.rows[0]!,
        requester_name: nameRes.rows[0]?.full_name,
      });
    });
  }

  async updateStateWithAudit(params: UpdateStateParams): Promise<RequestRecord> {
    return this.withTransaction(async (client) => {
      const locked = await client.query<RequestRow>(
        `SELECT * FROM public.requests WHERE id = $1 FOR UPDATE`,
        [params.requestId]
      );
      const current = locked.rows[0];
      if (!current) {
        throw new DomainConflictError("Request not found", 404);
      }

      const allowed = canAccessRequestResource(params.actor, {
        requesterId: current.requester_id,
        assignedQueue: current.assigned_queue,
      });
      if (!allowed) {
        throw new DomainConflictError(
          "Forbidden: request is outside actor authorization scope",
          403
        );
      }

      if (
        params.allowedFromStates &&
        !params.allowedFromStates.includes(current.state)
      ) {
        throw new DomainConflictError(
          `Action requires state [${params.allowedFromStates.join(", ")}]; current state is ${current.state}`,
          409
        );
      }

      if (!isValidStateTransition(current.state, params.nextState)) {
        throw new DomainConflictError(
          `Invalid state transition from ${current.state} to ${params.nextState}`,
          409
        );
      }

      const nextDescription = params.clarificationNotes
        ? `${current.description}\n\n[Clarification]: ${params.clarificationNotes}`
        : current.description;

      const updated = await client.query<RequestRow>(
        `UPDATE public.requests
         SET state = $2,
             normalized_category = COALESCE($3, normalized_category),
             priority = COALESCE($4, priority),
             assigned_queue = CASE WHEN $5::text IS NOT NULL THEN $5 ELSE assigned_queue END,
             requires_human_review = COALESCE($6, requires_human_review),
             resolution_notes = COALESCE($7, resolution_notes),
             assigned_staff_id = CASE WHEN $8::uuid IS NOT NULL THEN $8 ELSE assigned_staff_id END,
             building = COALESCE($9, building),
             location_detail = COALESCE($10, location_detail),
             description = $11
         WHERE id = $1
         RETURNING *`,
        [
          params.requestId,
          params.nextState,
          params.overrideCategory ?? null,
          params.overridePriority ?? null,
          params.overrideQueue === undefined ? null : params.overrideQueue,
          params.requiresHumanReview === undefined
            ? null
            : params.requiresHumanReview,
          params.resolutionNotes ?? null,
          params.actor.role === "staff" ? params.actor.id : null,
          params.clarifiedBuilding ?? null,
          params.clarifiedLocationDetail ?? null,
          nextDescription,
        ]
      );

      await client.query(
        `INSERT INTO public.request_audit_events (
           request_id, actor_id, actor_role, from_state, to_state, reason, metadata
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)`,
        [
          params.requestId,
          params.actor.id,
          params.actor.role,
          current.state,
          params.nextState,
          params.reason,
          JSON.stringify(params.metadata ?? {}),
        ]
      );

      const nameRes = await client.query<{ full_name: string }>(
        `SELECT full_name FROM public.user_profiles WHERE id = $1`,
        [current.requester_id]
      );
      return mapRequestRow({
        ...updated.rows[0]!,
        requester_name: nameRes.rows[0]?.full_name,
      });
    });
  }

  async listAuthorizedRequests(
    actor: AuthUser,
    filters: ListRequestsFilters = {}
  ): Promise<RequestRecord[]> {
    const conditions: string[] = [];
    const values: unknown[] = [];

    if (actor.role === "requester") {
      values.push(actor.id);
      conditions.push(`r.requester_id = $${values.length}`);
    } else if (actor.role === "staff") {
      const scope = parseQueueScope(actor.queueScope);
      if (!scope) {
        return [];
      }
      if (scope !== "*") {
        values.push(scope);
        conditions.push(`r.assigned_queue = ANY($${values.length}::text[])`);
      }
    }

    if (filters.state) {
      values.push(filters.state);
      conditions.push(`r.state = $${values.length}`);
    }
    if (filters.category) {
      values.push(filters.category);
      conditions.push(`r.normalized_category = $${values.length}`);
    }
    if (filters.queue && actor.role === "admin") {
      values.push(filters.queue);
      conditions.push(`r.assigned_queue = $${values.length}`);
    }
    if (filters.requiresHumanReview !== undefined) {
      values.push(filters.requiresHumanReview);
      conditions.push(`r.requires_human_review = $${values.length}`);
    }

    const whereSql =
      conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

    const res = await this.pool.query<RequestRow>(
      `SELECT r.*, u.full_name AS requester_name
       FROM public.requests r
       JOIN public.user_profiles u ON u.id = r.requester_id
       ${whereSql}
       ORDER BY GREATEST(r.updated_at, r.created_at) DESC, r.created_at DESC
       LIMIT 200`,
      values
    );
    return res.rows.map(mapRequestRow);
  }

  async getAuthorizedRequestDetail(
    actor: AuthUser,
    requestId: string
  ): Promise<RequestDetailResponse> {
    const reqRes = await this.pool.query<RequestRow>(
      `SELECT r.*, u.full_name AS requester_name
       FROM public.requests r
       JOIN public.user_profiles u ON u.id = r.requester_id
       WHERE r.id = $1`,
      [requestId]
    );
    const row = reqRes.rows[0];
    if (!row) {
      throw new DomainConflictError("Request not found", 404);
    }

    const allowed = canAccessRequestResource(actor, {
      requesterId: row.requester_id,
      assignedQueue: row.assigned_queue,
    });
    if (!allowed) {
      throw new DomainConflictError(
        "Forbidden: request is outside actor authorization scope",
        403
      );
    }

    const [auditRes, execRes, traceRes] = await Promise.all([
      this.pool.query<AuditRow>(
        `SELECT * FROM public.request_audit_events
         WHERE request_id = $1
         ORDER BY created_at ASC`,
        [requestId]
      ),
      this.pool.query<ExecutionRow>(
        `SELECT * FROM public.agent_executions
         WHERE request_id = $1
         ORDER BY created_at DESC`,
        [requestId]
      ),
      this.pool.query<TraceRow>(
        `SELECT * FROM public.agent_tool_traces
         WHERE request_id = $1
         ORDER BY created_at ASC, step_index ASC`,
        [requestId]
      ),
    ]);

    return {
      request: mapRequestRow(row),
      auditEvents: auditRes.rows.map(mapAuditRow),
      executions: execRes.rows.map(mapExecutionRow),
      toolTraces: traceRes.rows.map(mapTraceRow),
    };
  }

  async getAdminDashboardMetrics(
    policies: ServicePolicy[]
  ): Promise<AdminDashboardMetrics> {
    const [totalsRes, stateRes, catRes, prioRes, auditRes] = await Promise.all([
      this.pool.query<{
        all_count: string;
        processed_count: string;
        pending_count: string;
        escalated_count: string;
        emergency_count: string;
      }>(
        `SELECT
           count(*)::text AS all_count,
           count(*) FILTER (WHERE state IN ('resolved', 'closed'))::text AS processed_count,
           count(*) FILTER (WHERE state IN ('submitted', 'needs_clarification', 'assigned', 'in_progress', 'reopened'))::text AS pending_count,
           count(*) FILTER (WHERE state = 'needs_human_review')::text AS escalated_count,
           count(*) FILTER (WHERE emergency_flagged = true)::text AS emergency_count
         FROM public.requests`
      ),
      this.pool.query<{ state: string; cnt: string }>(
        `SELECT state, count(*)::text AS cnt FROM public.requests GROUP BY state`
      ),
      this.pool.query<{ normalized_category: string; cnt: string }>(
        `SELECT normalized_category, count(*)::text AS cnt FROM public.requests GROUP BY normalized_category`
      ),
      this.pool.query<{ priority: string; cnt: string }>(
        `SELECT priority, count(*)::text AS cnt FROM public.requests GROUP BY priority`
      ),
      this.pool.query<AuditRow>(
        `SELECT a.*, r.ticket_code, r.title AS request_title
         FROM public.request_audit_events a
         JOIN public.requests r ON r.id = a.request_id
         ORDER BY a.created_at DESC
         LIMIT 25`
      ),
    ]);

    const t = totalsRes.rows[0];
    const byState: Record<string, number> = {};
    for (const row of stateRes.rows) byState[row.state] = Number(row.cnt);

    const byCategory: Record<string, number> = {};
    for (const row of catRes.rows) {
      byCategory[row.normalized_category] = Number(row.cnt);
    }

    const byPriority: Record<string, number> = {};
    for (const row of prioRes.rows) byPriority[row.priority] = Number(row.cnt);

    return {
      totals: {
        all: Number(t?.all_count ?? "0"),
        processed: Number(t?.processed_count ?? "0"),
        pending: Number(t?.pending_count ?? "0"),
        escalated: Number(t?.escalated_count ?? "0"),
        emergencyFlagged: Number(t?.emergency_count ?? "0"),
      },
      byState,
      byCategory,
      byPriority,
      recentAuditEvents: auditRes.rows.map(mapAuditRow),
      policies,
    };
  }
}

export class PostgresAgentRepository {
  constructor(private readonly pool: Pool) {}

  async createExecution(params: {
    requestId: string;
    graphName: string;
    planSteps: string[];
    modelId: string | null;
  }): Promise<string> {
    const res = await this.pool.query<{ id: string }>(
      `INSERT INTO public.agent_executions (
         request_id, graph_name, plan_steps, execution_status, model_id
       )
       VALUES ($1, $2, $3::jsonb, 'running', $4)
       RETURNING id`,
      [
        params.requestId,
        params.graphName,
        JSON.stringify(params.planSteps),
        params.modelId,
      ]
    );
    return res.rows[0]!.id;
  }

  async completeExecution(params: {
    executionId: string;
    status: "completed" | "fallback" | "failed";
    usedFallback: boolean;
    errorSummary: string | null;
  }): Promise<void> {
    await this.pool.query(
      `UPDATE public.agent_executions
       SET execution_status = $2,
           used_fallback = $3,
           error_summary = $4,
           completed_at = NOW()
       WHERE id = $1`,
      [
        params.executionId,
        params.status,
        params.usedFallback,
        params.errorSummary,
      ]
    );
  }

  async appendToolTrace(params: {
    executionId: string;
    requestId: string;
    stepIndex: number;
    toolName: string;
    sanitizedInputSummary: Record<string, unknown>;
    observedResultSummary: Record<string, unknown>;
    status: "success" | "fallback" | "error";
    durationMs: number;
  }): Promise<void> {
    await this.pool.query(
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
       VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7, $8)`,
      [
        params.executionId,
        params.requestId,
        params.stepIndex,
        params.toolName,
        JSON.stringify(params.sanitizedInputSummary),
        JSON.stringify(params.observedResultSummary),
        params.status,
        Math.max(0, Math.round(params.durationMs)),
      ]
    );
  }
}
