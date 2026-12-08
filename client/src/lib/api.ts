import {
  AuthUserSchema,
  HealthResponseSchema,
  type AuthUser,
  type HealthResponse,
  type LoginRequest,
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

export async function fetchCurrentUser(token: string): Promise<AuthUser> {
  const res = await fetch(buildApiUrl("/api/auth/me"), {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    throw new ApiError(await parseErrorMessage(res), res.status);
  }
  const data = MeResponseSchema.parse(await res.json());
  return data.user;
}
