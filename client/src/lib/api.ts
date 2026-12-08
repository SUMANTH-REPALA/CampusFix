import {
  AdminDashboardMetricsSchema,
  AuthUserSchema,
  HealthResponseSchema,
  RequestDetailResponseSchema,
  RequestRecordSchema,
  ServicePolicySchema,
  type AdminDashboardMetrics,
  type AuthUser,
  type ClarifyRequestInput,
  type CreateRequestInput,
  type HealthResponse,
  type HumanDecisionInput,
  type LoginRequest,
  type RequestDetailResponse,
  type RequestRecord,
  type RequestState,
  type RequesterActionInput,
  type ServiceCategory,
  type ServicePolicy,
  type StaffStatusUpdateInput,
  type UserRole,
} from "@campusfix/shared";
import { z } from "zod";

const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/+$/, "");

export function buildApiUrl(path: string): string {
  const normalized = path.startsWith("/") ? path : `/${path}`;
  return API_BASE ? `${API_BASE}${normalized}` : normalized;
}

const LoginResponseSchema = z.object({
  token: z.string().min(1),
  user: AuthUserSchema,
});

const MeResponseSchema = z.object({
  user: AuthUserSchema,
});

const RequestListResponseSchema = z.object({
  requests: z.array(RequestRecordSchema),
});

const CreateRequestResponseSchema = RequestDetailResponseSchema.extend({
  duplicate: z.boolean().optional(),
  usedFallback: z.boolean().optional(),
});

const PoliciesResponseSchema = z.object({
  policies: z.array(ServicePolicySchema),
});

export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function parseErrorMessage(res: Response): Promise<string> {
  try {
    const body = (await res.json()) as { error?: string };
    return body.error ?? `Request failed (${res.status})`;
  } catch {
    return `Request failed (${res.status})`;
  }
}

function authHeaders(token: string, hasBody = false): Record<string, string> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
  };
  if (hasBody) {
    headers["Content-Type"] = "application/json";
  }
  return headers;
}

export async function fetchHealth(): Promise<HealthResponse> {
  const res = await fetch(buildApiUrl("/api/health"));
  if (!res.ok) {
    throw new ApiError(await parseErrorMessage(res), res.status);
  }
  return HealthResponseSchema.parse(await res.json());
}

export async function loginWithPassword(
  credentials: LoginRequest
): Promise<{ token: string; user: AuthUser }> {
  const res = await fetch(buildApiUrl("/api/auth/login"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(credentials),
  });
  if (!res.ok) {
    throw new ApiError(await parseErrorMessage(res), res.status);
  }
  return LoginResponseSchema.parse(await res.json());
}

export async function loginWithDemoRole(
  role: UserRole
): Promise<{ token: string; user: AuthUser }> {
  const res = await fetch(buildApiUrl("/api/auth/demo"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ role }),
  });
  if (!res.ok) {
    throw new ApiError(await parseErrorMessage(res), res.status);
  }
  return LoginResponseSchema.parse(await res.json());
}

export async function loginWithReviewerDemo(
  role: UserRole,
  reviewerCode: string
): Promise<{ token: string; user: AuthUser }> {
  const res = await fetch(buildApiUrl("/api/auth/reviewer-demo"), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Reviewer-Code": reviewerCode,
    },
    body: JSON.stringify({ role }),
  });
  if (!res.ok) {
    throw new ApiError(await parseErrorMessage(res), res.status);
  }
  return LoginResponseSchema.parse(await res.json());
}

export async function fetchCurrentUser(token: string): Promise<AuthUser> {
  const res = await fetch(buildApiUrl("/api/auth/me"), {
    headers: authHeaders(token),
  });
  if (!res.ok) {
    throw new ApiError(await parseErrorMessage(res), res.status);
  }
  const data = MeResponseSchema.parse(await res.json());
  return data.user;
}

export async function fetchRequests(
  token: string,
  filters?: {
    state?: RequestState;
    category?: ServiceCategory;
    requiresHumanReview?: boolean;
  }
): Promise<RequestRecord[]> {
  const params = new URLSearchParams();
  if (filters?.state) params.set("state", filters.state);
  if (filters?.category) params.set("category", filters.category);
  if (filters?.requiresHumanReview !== undefined) {
    params.set("requiresHumanReview", String(filters.requiresHumanReview));
  }
  const qs = params.toString();
  const path = qs ? `/api/requests?${qs}` : "/api/requests";
  const res = await fetch(buildApiUrl(path), {
    headers: authHeaders(token),
  });
  if (!res.ok) {
    throw new ApiError(await parseErrorMessage(res), res.status);
  }
  return RequestListResponseSchema.parse(await res.json()).requests;
}

export async function fetchRequestDetail(
  token: string,
  requestId: string
): Promise<RequestDetailResponse> {
  const res = await fetch(buildApiUrl(`/api/requests/${requestId}`), {
    headers: authHeaders(token),
  });
  if (!res.ok) {
    throw new ApiError(await parseErrorMessage(res), res.status);
  }
  return RequestDetailResponseSchema.parse(await res.json());
}

export async function submitRequest(
  token: string,
  input: CreateRequestInput
): Promise<z.infer<typeof CreateRequestResponseSchema>> {
  const res = await fetch(buildApiUrl("/api/requests"), {
    method: "POST",
    headers: authHeaders(token, true),
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    throw new ApiError(await parseErrorMessage(res), res.status);
  }
  return CreateRequestResponseSchema.parse(await res.json());
}

export async function submitClarification(
  token: string,
  requestId: string,
  input: ClarifyRequestInput
): Promise<RequestDetailResponse> {
  const res = await fetch(buildApiUrl(`/api/requests/${requestId}/clarify`), {
    method: "POST",
    headers: authHeaders(token, true),
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    throw new ApiError(await parseErrorMessage(res), res.status);
  }
  return RequestDetailResponseSchema.parse(await res.json());
}

export async function submitHumanDecision(
  token: string,
  requestId: string,
  input: HumanDecisionInput
): Promise<RequestDetailResponse> {
  const res = await fetch(buildApiUrl(`/api/requests/${requestId}/decision`), {
    method: "POST",
    headers: authHeaders(token, true),
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    throw new ApiError(await parseErrorMessage(res), res.status);
  }
  return RequestDetailResponseSchema.parse(await res.json());
}

export async function submitStaffStatusUpdate(
  token: string,
  requestId: string,
  input: StaffStatusUpdateInput
): Promise<RequestDetailResponse> {
  const res = await fetch(buildApiUrl(`/api/requests/${requestId}/status`), {
    method: "POST",
    headers: authHeaders(token, true),
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    throw new ApiError(await parseErrorMessage(res), res.status);
  }
  return RequestDetailResponseSchema.parse(await res.json());
}

export async function submitRequesterAction(
  token: string,
  requestId: string,
  input: RequesterActionInput
): Promise<RequestDetailResponse> {
  const res = await fetch(
    buildApiUrl(`/api/requests/${requestId}/requester-action`),
    {
      method: "POST",
      headers: authHeaders(token, true),
      body: JSON.stringify(input),
    }
  );
  if (!res.ok) {
    throw new ApiError(await parseErrorMessage(res), res.status);
  }
  return RequestDetailResponseSchema.parse(await res.json());
}

export async function fetchAdminDashboard(
  token: string
): Promise<AdminDashboardMetrics> {
  const res = await fetch(buildApiUrl("/api/admin/dashboard"), {
    headers: authHeaders(token),
  });
  if (!res.ok) {
    throw new ApiError(await parseErrorMessage(res), res.status);
  }
  return AdminDashboardMetricsSchema.parse(await res.json());
}

export async function fetchPolicies(token: string): Promise<ServicePolicy[]> {
  const res = await fetch(buildApiUrl("/api/admin/policies"), {
    headers: authHeaders(token),
  });
  if (!res.ok) {
    throw new ApiError(await parseErrorMessage(res), res.status);
  }
  return PoliciesResponseSchema.parse(await res.json()).policies;
}
