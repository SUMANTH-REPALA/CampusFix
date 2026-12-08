-- CampusFix Initial Schema Migration (Local Only — Do NOT push without review)
-- Target PostgreSQL: 17 (Supabase project ref: pgndlvqofguakgqjvsof)
--
-- SECURITY MODEL NOTICE:
-- 1. Row Level Security (RLS) is ENABLED on every table in public.
-- 2. Table grants to anon/authenticated are explicitly revoked and closed by default.
-- 3. CampusFix Express backend connects directly to PostgreSQL via pg.Pool using a
--    server-only DATABASE_URL (not the Supabase Data REST API). Server-side Postgres
--    roles / pooler connections may bypass RLS depending on role attributes; therefore,
--    Express MUST enforce every actor, role, ownership, queue-scope, and workflow-
--    transition check in server code.
-- 4. Append-only triggers block ordinary UPDATE, DELETE, and TRUNCATE operations on
--    audit/trace tables; database owners/superusers retain DDL privileges to alter or
--    drop triggers, so immutability is enforced at the application/role boundary.
-- 5. No SECURITY DEFINER functions are used in this migration.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ---------------------------------------------------------------------------
-- 1. Trigger helpers (non-SECURITY DEFINER, fixed safe search_path)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at = pg_catalog.now();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.prevent_append_only_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'Append-only audit/trace table (%.%) does not allow %', TG_TABLE_SCHEMA, TG_TABLE_NAME, TG_OP;
END;
$$;

-- ---------------------------------------------------------------------------
-- 2. Application user profiles and roles
-- ---------------------------------------------------------------------------
CREATE TABLE public.user_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE,
  full_name text NOT NULL CHECK (char_length(trim(full_name)) >= 1),
  role text NOT NULL CHECK (role IN ('requester', 'staff', 'admin')),
  queue_scope text NULL,
  password_hash text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT NOW(),
  updated_at timestamptz NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_user_profiles_email_lowercase CHECK (email = pg_catalog.lower(pg_catalog.btrim(email)))
);

CREATE INDEX idx_user_profiles_role ON public.user_profiles (role);

CREATE TRIGGER trg_user_profiles_updated_at
  BEFORE UPDATE ON public.user_profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 3. Service and deterministic routing policies
-- ---------------------------------------------------------------------------
CREATE TABLE public.service_policies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category text NOT NULL UNIQUE CHECK (
    category IN (
      'ELECTRICAL',
      'PLUMBING',
      'HVAC',
      'FACILITIES_GENERAL',
      'IT_NETWORK',
      'IT_HARDWARE',
      'UNKNOWN'
    )
  ),
  queue_name text NOT NULL,
  min_confidence numeric(4, 3) NOT NULL DEFAULT 0.750 CHECK (min_confidence >= 0 AND min_confidence <= 1),
  always_review_high_risk boolean NOT NULL DEFAULT true,
  allow_auto_route boolean NOT NULL DEFAULT true,
  safety_keywords text[] NOT NULL DEFAULT ARRAY[
    'fire',
    'smoke',
    'gas leak',
    'sparking',
    'live wire',
    'electric shock',
    'major flood',
    'burning smell'
  ]::text[],
  sla_target_hours integer NOT NULL DEFAULT 24 CHECK (sla_target_hours > 0),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT NOW(),
  updated_at timestamptz NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_service_policies_updated_at
  BEFORE UPDATE ON public.service_policies
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- Safe synthetic baseline routing policies (demo/MVP defaults)
INSERT INTO public.service_policies (
  category,
  queue_name,
  min_confidence,
  always_review_high_risk,
  allow_auto_route,
  sla_target_hours
)
VALUES
  ('ELECTRICAL', 'facilities-electrical', 0.750, true, true, 12),
  ('PLUMBING', 'facilities-plumbing', 0.750, true, true, 12),
  ('HVAC', 'facilities-hvac', 0.750, true, true, 24),
  ('FACILITIES_GENERAL', 'facilities-general', 0.750, true, true, 24),
  ('IT_NETWORK', 'campus-it-network', 0.750, true, true, 8),
  ('IT_HARDWARE', 'campus-it-hardware', 0.750, true, true, 24),
  ('UNKNOWN', 'triage-human-review', 1.000, true, false, 8)
ON CONFLICT (category) DO NOTHING;

-- ---------------------------------------------------------------------------
-- 4. Maintenance & IT requests (8 canonical states)
-- ---------------------------------------------------------------------------
CREATE TABLE public.requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_code text NOT NULL UNIQUE,
  requester_id uuid NOT NULL REFERENCES public.user_profiles(id) ON DELETE RESTRICT,
  title text NOT NULL CHECK (char_length(trim(title)) BETWEEN 3 AND 160),
  description text NOT NULL CHECK (char_length(trim(description)) BETWEEN 5 AND 4000),
  category_hint text NULL,
  normalized_category text NOT NULL DEFAULT 'UNKNOWN' CHECK (
    normalized_category IN (
      'ELECTRICAL',
      'PLUMBING',
      'HVAC',
      'FACILITIES_GENERAL',
      'IT_NETWORK',
      'IT_HARDWARE',
      'UNKNOWN'
    )
  ),
  building text NOT NULL CHECK (char_length(trim(building)) BETWEEN 1 AND 120),
  location_detail text NULL,
  urgency_hint text NULL CHECK (urgency_hint IS NULL OR urgency_hint IN ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL')),
  priority text NOT NULL DEFAULT 'MEDIUM' CHECK (priority IN ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL')),
  state text NOT NULL DEFAULT 'submitted' CHECK (
    state IN (
      'submitted',
      'needs_clarification',
      'needs_human_review',
      'assigned',
      'in_progress',
      'resolved',
      'closed',
      'reopened'
    )
  ),
  assigned_queue text NULL,
  assigned_staff_id uuid NULL REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  ai_summary text NULL,
  ai_confidence numeric(4, 3) NULL CHECK (ai_confidence IS NULL OR (ai_confidence >= 0 AND ai_confidence <= 1)),
  ai_rationale text NULL,
  missing_info jsonb NOT NULL DEFAULT '[]'::jsonb,
  requires_human_review boolean NOT NULL DEFAULT false,
  emergency_flagged boolean NOT NULL DEFAULT false,
  resolution_notes text NULL,
  created_at timestamptz NOT NULL DEFAULT NOW(),
  updated_at timestamptz NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_requests_requester_id ON public.requests (requester_id);
CREATE INDEX idx_requests_state ON public.requests (state);
CREATE INDEX idx_requests_assigned_queue ON public.requests (assigned_queue);
CREATE INDEX idx_requests_assigned_staff_id ON public.requests (assigned_staff_id);
CREATE INDEX idx_requests_created_at ON public.requests (created_at DESC);

CREATE TRIGGER trg_requests_updated_at
  BEFORE UPDATE ON public.requests
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 5. Append-only request state & audit events
-- ---------------------------------------------------------------------------
CREATE TABLE public.request_audit_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES public.requests(id) ON DELETE RESTRICT,
  actor_id uuid NULL REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  actor_role text NOT NULL CHECK (actor_role IN ('requester', 'staff', 'admin', 'system')),
  from_state text NULL CHECK (
    from_state IS NULL OR from_state IN (
      'submitted',
      'needs_clarification',
      'needs_human_review',
      'assigned',
      'in_progress',
      'resolved',
      'closed',
      'reopened'
    )
  ),
  to_state text NOT NULL CHECK (
    to_state IN (
      'submitted',
      'needs_clarification',
      'needs_human_review',
      'assigned',
      'in_progress',
      'resolved',
      'closed',
      'reopened'
    )
  ),
  reason text NOT NULL CHECK (char_length(trim(reason)) >= 1),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_audit_events_request_created ON public.request_audit_events (request_id, created_at ASC);

CREATE TRIGGER trg_request_audit_events_append_only
  BEFORE UPDATE OR DELETE ON public.request_audit_events
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_append_only_mutation();

CREATE TRIGGER trg_request_audit_events_no_truncate
  BEFORE TRUNCATE ON public.request_audit_events
  FOR EACH STATEMENT
  EXECUTE FUNCTION public.prevent_append_only_mutation();

-- ---------------------------------------------------------------------------
-- 6. Agent execution records
-- ---------------------------------------------------------------------------
CREATE TABLE public.agent_executions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES public.requests(id) ON DELETE RESTRICT,
  graph_name text NOT NULL DEFAULT 'campusfix_workflow',
  plan_steps jsonb NOT NULL DEFAULT '[]'::jsonb,
  execution_status text NOT NULL CHECK (execution_status IN ('running', 'completed', 'fallback', 'failed')),
  model_id text NULL,
  used_fallback boolean NOT NULL DEFAULT false,
  error_summary text NULL,
  started_at timestamptz NOT NULL DEFAULT NOW(),
  completed_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_agent_executions_request_id ON public.agent_executions (request_id, created_at DESC);

-- ---------------------------------------------------------------------------
-- 7. Sanitized, append-only agent tool-call trace records
-- ---------------------------------------------------------------------------
CREATE TABLE public.agent_tool_traces (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  execution_id uuid NOT NULL REFERENCES public.agent_executions(id) ON DELETE RESTRICT,
  request_id uuid NOT NULL REFERENCES public.requests(id) ON DELETE RESTRICT,
  step_index integer NOT NULL CHECK (step_index >= 0),
  tool_name text NOT NULL,
  sanitized_input_summary jsonb NOT NULL DEFAULT '{}'::jsonb,
  observed_result_summary jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL CHECK (status IN ('success', 'fallback', 'error')),
  duration_ms integer NOT NULL CHECK (duration_ms >= 0),
  created_at timestamptz NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_agent_tool_traces_request_step ON public.agent_tool_traces (request_id, created_at ASC, step_index ASC);

CREATE TRIGGER trg_agent_tool_traces_append_only
  BEFORE UPDATE OR DELETE ON public.agent_tool_traces
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_append_only_mutation();

CREATE TRIGGER trg_agent_tool_traces_no_truncate
  BEFORE TRUNCATE ON public.agent_tool_traces
  FOR EACH STATEMENT
  EXECUTE FUNCTION public.prevent_append_only_mutation();

-- ---------------------------------------------------------------------------
-- 8. Row Level Security (enabled on all exposed public tables; default closed)
-- ---------------------------------------------------------------------------
ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_policies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.request_audit_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agent_executions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agent_tool_traces ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.user_profiles FROM anon, authenticated;
REVOKE ALL ON TABLE public.service_policies FROM anon, authenticated;
REVOKE ALL ON TABLE public.requests FROM anon, authenticated;
REVOKE ALL ON TABLE public.request_audit_events FROM anon, authenticated;
REVOKE ALL ON TABLE public.agent_executions FROM anon, authenticated;
REVOKE ALL ON TABLE public.agent_tool_traces FROM anon, authenticated;

-- Revoke default PUBLIC EXECUTE on trigger-only functions (triggers execute under
-- privileges checked at CREATE TRIGGER time; owner retains CREATE TRIGGER authority)
REVOKE ALL ON FUNCTION public.set_updated_at() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.prevent_append_only_mutation() FROM PUBLIC, anon, authenticated;

-- Explicit deny-all Data API policies for anon/authenticated until a direct client path is explicitly designed
CREATE POLICY deny_all_user_profiles ON public.user_profiles FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
CREATE POLICY deny_all_service_policies ON public.service_policies FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
CREATE POLICY deny_all_requests ON public.requests FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
CREATE POLICY deny_all_request_audit_events ON public.request_audit_events FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
CREATE POLICY deny_all_agent_executions ON public.agent_executions FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
CREATE POLICY deny_all_agent_tool_traces ON public.agent_tool_traces FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
