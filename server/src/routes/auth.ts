import { Router } from "express";
import { z } from "zod";
import {
  DemoLoginRequestSchema,
  LoginRequestSchema,
  type UserRole,
} from "@campusfix/shared";
import type { AppConfig } from "../config/env.js";
import type { AuthStore } from "../auth/store.js";
import { signAuthToken, verifyPassword } from "../auth/jwt.js";
import {
  authenticate,
  canAccessRequestResource,
  requireRoles,
  type AuthenticatedRequest,
} from "../middleware/auth.js";

const OwnershipProbeSchema = z
  .object({
    requesterId: z.string().min(1).max(100),
    assignedQueue: z.string().min(1).max(100).nullable(),
  })
  .strict();

const DEMO_EMAIL_BY_ROLE: Readonly<Record<UserRole, string>> = {
  requester: "requester@campusfix.demo",
  staff: "staff@campusfix.demo",
  admin: "admin@campusfix.demo",
};

export function createAuthRouter(config: AppConfig, store: AuthStore): Router {
  const router = Router();

  router.post("/demo", async (req, res, next) => {
    try {
      if (config.NODE_ENV === "production" || !config.DEMO_SEED_PASSWORD) {
        res.status(403).json({
          error: "Direct demo sign-in is disabled in this environment.",
        });
        return;
      }

      const parsed = DemoLoginRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: "Invalid demo role selection" });
        return;
      }

      const user = await store.findByEmail(DEMO_EMAIL_BY_ROLE[parsed.data.role]);
      if (!user || !user.isActive) {
        res.status(401).json({ error: "Demo account is unavailable" });
        return;
      }

      const validPassword = await verifyPassword(
        config.DEMO_SEED_PASSWORD,
        user.passwordHash
      );
      if (!validPassword) {
        res.status(401).json({ error: "Demo credentials do not match" });
        return;
      }

      const actor = {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        role: user.role,
        queueScope: user.queueScope,
      };
      const token = await signAuthToken(actor, config.JWT_SECRET);

      res.status(200).json({ token, user: actor });
    } catch (err) {
      next(err);
    }
  });

  router.post("/login", async (req, res, next) => {
    try {
      // Strict schema rejects client-supplied role/ownerId/queue tampering fields
      const parsed = LoginRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: "Invalid login payload",
          issues: parsed.error.issues.map((i) => ({
            path: i.path.join("."),
            message: i.message,
          })),
        });
        return;
      }

      const user = await store.findByEmail(parsed.data.email);
      if (!user || !user.isActive) {
        res.status(401).json({ error: "Invalid email or password" });
        return;
      }

      const validPassword = await verifyPassword(
        parsed.data.password,
        user.passwordHash
      );
      if (!validPassword) {
        res.status(401).json({ error: "Invalid email or password" });
        return;
      }

      const actor = {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        role: user.role,
        queueScope: user.queueScope,
      };
      const token = await signAuthToken(actor, config.JWT_SECRET);

      res.status(200).json({ token, user: actor });
    } catch (err) {
      next(err);
    }
  });

  router.get(
    "/me",
    authenticate(config.JWT_SECRET),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        if (!req.auth) {
          res.status(401).json({ error: "Authentication required" });
          return;
        }
        const currentUser = await store.findById(req.auth.id);
        if (!currentUser || !currentUser.isActive) {
          res
            .status(401)
            .json({ error: "Account is inactive or no longer exists" });
          return;
        }
        res.status(200).json({
          user: {
            id: currentUser.id,
            email: currentUser.email,
            fullName: currentUser.fullName,
            role: currentUser.role,
            queueScope: currentUser.queueScope,
          },
        });
      } catch (err) {
        next(err);
      }
    }
  );

  // Batch 1 authorization boundary probes for automated allow/deny verification
  router.get(
    "/scopes/requester",
    authenticate(config.JWT_SECRET),
    requireRoles("requester", "staff", "admin"),
    (req: AuthenticatedRequest, res) => {
      res.status(200).json({ scope: "requester", actorId: req.auth?.id });
    }
  );

  router.get(
    "/scopes/staff",
    authenticate(config.JWT_SECRET),
    requireRoles("staff", "admin"),
    (req: AuthenticatedRequest, res) => {
      res.status(200).json({ scope: "staff", actorId: req.auth?.id });
    }
  );

  router.get(
    "/scopes/admin",
    authenticate(config.JWT_SECRET),
    requireRoles("admin"),
    (req: AuthenticatedRequest, res) => {
      res.status(200).json({ scope: "admin", actorId: req.auth?.id });
    }
  );

  router.post(
    "/scopes/ownership-check",
    authenticate(config.JWT_SECRET),
    (req: AuthenticatedRequest, res) => {
      const parsed = OwnershipProbeSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: "Invalid resource scope payload" });
        return;
      }
      if (!req.auth) {
        res.status(401).json({ error: "Authentication required" });
        return;
      }
      const allowed = canAccessRequestResource(req.auth, parsed.data);
      if (!allowed) {
        res.status(403).json({ error: "Forbidden: resource outside actor scope" });
        return;
      }
      res.status(200).json({ allowed: true, actorRole: req.auth.role });
    }
  );

  return router;
}
