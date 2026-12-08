import type { NextFunction, Request, RequestHandler, Response } from "express";
import type { AuthUser, UserRole } from "@campusfix/shared";
import { verifyAuthToken } from "../auth/jwt.js";

export interface AuthenticatedRequest extends Request {
  auth?: AuthUser;
}

/**
 * Verifies the Bearer JWT and attaches the server-derived actor identity to req.auth.
 * Browser-supplied role, ownerId, or queueScope fields are never trusted.
 */
export function authenticate(jwtSecret: string): RequestHandler {
  return async (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    const header = req.header("authorization");
    if (!header || !header.startsWith("Bearer ")) {
      res.status(401).json({ error: "Missing or invalid authorization token" });
      return;
    }

    const token = header.slice("Bearer ".length).trim();
    if (!token) {
      res.status(401).json({ error: "Missing authorization token" });
      return;
    }

    try {
      req.auth = await verifyAuthToken(token, jwtSecret);
      next();
    } catch {
      res.status(401).json({ error: "Invalid or expired authorization token" });
    }
  };
}

/**
 * Enforces that req.auth.role (derived from verified JWT) belongs to the allowed role list.
 */
export function requireRoles(...allowedRoles: UserRole[]): RequestHandler {
  return (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): void => {
    if (!req.auth) {
      res.status(401).json({ error: "Authentication required" });
      return;
    }
    if (!allowedRoles.includes(req.auth.role)) {
      res.status(403).json({
        error: "Forbidden: insufficient role permissions",
      });
      return;
    }
    next();
  };
}

/**
 * Parses a user's queueScope claim into "*" (all queues), a non-empty list of queue names, or null.
 */
export function parseQueueScope(
  queueScope: string | null | undefined
): "*" | string[] | null {
  if (!queueScope) {
    return null;
  }
  const trimmed = queueScope.trim();
  if (!trimmed) {
    return null;
  }
  if (trimmed === "*") {
    return "*";
  }
  const scopes = trimmed
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (scopes.includes("*")) {
    return "*";
  }
  return scopes.length > 0 ? scopes : null;
}

/**
 * Deterministic server-side authorization helper for request ownership & queue scope.
 * Never trusts client-supplied role or ownership claims.
 */
export function canAccessRequestResource(
  actor: AuthUser,
  resource: { requesterId: string; assignedQueue: string | null }
): boolean {
  if (actor.role === "admin") {
    return true;
  }
  if (actor.role === "requester") {
    return resource.requesterId === actor.id;
  }
  if (actor.role === "staff") {
    const scope = parseQueueScope(actor.queueScope);
    if (!scope) {
      return false;
    }
    if (scope === "*") {
      return true;
    }
    return Boolean(resource.assignedQueue && scope.includes(resource.assignedQueue));
  }
  return false;
}
