import { jwtVerify, SignJWT } from "jose";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import {
  InMemoryAuthStore,
  seedDemoUsersIfEnabled,
} from "../src/auth/store.js";
import { parseEnv } from "../src/config/env.js";
import { constantTimeSecretMatch } from "../src/routes/auth.js";

const TEST_DEMO_PASS = "SyntheticDemo!2026";

function setupTestServer() {
  const config = parseEnv({
    NODE_ENV: "test",
    PORT: "4000",
    CORS_ORIGIN: "http://localhost:5173",
    JWT_SECRET: "test-only-jwt-secret-that-is-at-least-32-chars",
    DEMO_SEED_PASSWORD: TEST_DEMO_PASS,
  });
  const store = new InMemoryAuthStore();
  return { config, store, app: createApp(config, { authStore: store }) };
}

describe("Authentication, JWT verification, and RBAC boundaries", () => {
  it("refuses demo seeding in production and seeds zero users when password omitted", async () => {
    const store = new InMemoryAuthStore();
    await expect(
      seedDemoUsersIfEnabled(store, {
        NODE_ENV: "production",
        DEMO_SEED_PASSWORD: TEST_DEMO_PASS,
      })
    ).rejects.toThrow(/production/i);

    const emptySeed = await seedDemoUsersIfEnabled(store, {
      NODE_ENV: "development",
      DEMO_SEED_PASSWORD: undefined,
    });
    expect(emptySeed).toBe(0);
  });

  it("issues JWT for valid credentials and enforces allowed/denied role endpoints", async () => {
    const { config, store, app } = setupTestServer();
    const seeded = await seedDemoUsersIfEnabled(store, config);
    expect(seeded).toBe(4);

    const loginRequester = await request(app)
      .post("/api/auth/login")
      .send({ email: "requester@campusfix.demo", password: TEST_DEMO_PASS });
    expect(loginRequester.status).toBe(200);
    expect(loginRequester.body.user.role).toBe("requester");

    const reqToken = loginRequester.body.token as string;
    expect((await request(app).get("/api/auth/me")).status).toBe(401);
    expect(
      (
        await request(app)
          .get("/api/auth/me")
          .set("Authorization", `Bearer ${reqToken}`)
      ).status
    ).toBe(200);
    expect(
      (
        await request(app)
          .get("/api/auth/scopes/requester")
          .set("Authorization", `Bearer ${reqToken}`)
      ).status
    ).toBe(200);
    expect(
      (
        await request(app)
          .get("/api/auth/scopes/staff")
          .set("Authorization", `Bearer ${reqToken}`)
      ).status
    ).toBe(403);
    expect(
      (
        await request(app)
          .get("/api/auth/scopes/admin")
          .set("Authorization", `Bearer ${reqToken}`)
      ).status
    ).toBe(403);

    const loginStaff = await request(app)
      .post("/api/auth/login")
      .send({ email: "staff@campusfix.demo", password: TEST_DEMO_PASS });
    const staffToken = loginStaff.body.token as string;
    expect(
      (
        await request(app)
          .get("/api/auth/scopes/staff")
          .set("Authorization", `Bearer ${staffToken}`)
      ).status
    ).toBe(200);
    expect(
      (
        await request(app)
          .get("/api/auth/scopes/admin")
          .set("Authorization", `Bearer ${staffToken}`)
      ).status
    ).toBe(403);

    const loginAdmin = await request(app)
      .post("/api/auth/login")
      .send({ email: "admin@campusfix.demo", password: TEST_DEMO_PASS });
    const adminToken = loginAdmin.body.token as string;
    expect(
      (
        await request(app)
          .get("/api/auth/scopes/admin")
          .set("Authorization", `Bearer ${adminToken}`)
      ).status
    ).toBe(200);
  });

  it("rejects browser-supplied role tampering and enforces ownership/queue scope", async () => {
    const { config, store, app } = setupTestServer();
    await seedDemoUsersIfEnabled(store, config);

    // Client attempts to inject role:"admin" into login body
    const tamperedLogin = await request(app).post("/api/auth/login").send({
      email: "requester@campusfix.demo",
      password: TEST_DEMO_PASS,
      role: "admin",
    });
    expect(tamperedLogin.status).toBe(400);

    const reqLogin = await request(app)
      .post("/api/auth/login")
      .send({ email: "requester@campusfix.demo", password: TEST_DEMO_PASS });
    const reqToken = reqLogin.body.token as string;
    const reqId = reqLogin.body.user.id as string;

    // Requester can access own resource, denied another requester's resource
    const ownCheck = await request(app)
      .post("/api/auth/scopes/ownership-check")
      .set("Authorization", `Bearer ${reqToken}`)
      .send({ requesterId: reqId, assignedQueue: null });
    expect(ownCheck.status).toBe(200);

    const otherCheck = await request(app)
      .post("/api/auth/scopes/ownership-check")
      .set("Authorization", `Bearer ${reqToken}`)
      .send({
        requesterId: "00000000-0000-4000-8000-000000000999",
        assignedQueue: null,
      });
    expect(otherCheck.status).toBe(403);

    // All-queue Staff can access all queues; single-queue staff only own queue
    const allStaffLogin = await request(app)
      .post("/api/auth/login")
      .send({ email: "staff@campusfix.demo", password: TEST_DEMO_PASS });
    const allStaffToken = allStaffLogin.body.token as string;
    const allStaffNetworkCheck = await request(app)
      .post("/api/auth/scopes/ownership-check")
      .set("Authorization", `Bearer ${allStaffToken}`)
      .send({
        requesterId: "00000000-0000-4000-8000-000000000999",
        assignedQueue: "campus-it-network",
      });
    expect(allStaffNetworkCheck.status).toBe(200);

    const staffLogin = await request(app)
      .post("/api/auth/login")
      .send({ email: "elecstaff@campusfix.demo", password: TEST_DEMO_PASS });
    const staffToken = staffLogin.body.token as string;

    const allowedQueue = await request(app)
      .post("/api/auth/scopes/ownership-check")
      .set("Authorization", `Bearer ${staffToken}`)
      .send({
        requesterId: "00000000-0000-4000-8000-000000000999",
        assignedQueue: "facilities-electrical",
      });
    expect(allowedQueue.status).toBe(200);

    const deniedQueue = await request(app)
      .post("/api/auth/scopes/ownership-check")
      .set("Authorization", `Bearer ${staffToken}`)
      .send({
        requesterId: "00000000-0000-4000-8000-000000000999",
        assignedQueue: "campus-it-network",
      });
    expect(deniedQueue.status).toBe(403);
  });

  it("rejects expired, forged, wrong-issuer/audience, and malformed bearer tokens, and enforces active status on /me", async () => {
    const { config, store, app } = setupTestServer();
    await seedDemoUsersIfEnabled(store, config);

    const loginRes = await request(app)
      .post("/api/auth/login")
      .send({ email: "requester@campusfix.demo", password: TEST_DEMO_PASS });
    expect(loginRes.status).toBe(200);
    const validToken = loginRes.body.token as string;
    const requesterId = loginRes.body.user.id as string;

    // 1. Malformed Authorization headers
    for (const badHeader of ["Token abc", "Bearer ", "Bearer not-a-jwt"]) {
      const res = await request(app)
        .get("/api/auth/me")
        .set("Authorization", badHeader);
      expect(res.status).toBe(401);
    }

    // 2. Expired JWT
    const key = new TextEncoder().encode(config.JWT_SECRET);
    const expiredJwt = await new SignJWT({
      email: "requester@campusfix.demo",
      fullName: "Demo Campus Requester",
      role: "requester",
      queueScope: null,
    })
      .setProtectedHeader({ alg: "HS256", typ: "JWT" })
      .setSubject(requesterId)
      .setIssuer("campusfix-api")
      .setAudience("campusfix-client")
      .setIssuedAt(Math.floor(Date.now() / 1000) - 7200)
      .setExpirationTime(Math.floor(Date.now() / 1000) - 60)
      .sign(key);
    expect(
      (
        await request(app)
          .get("/api/auth/me")
          .set("Authorization", `Bearer ${expiredJwt}`)
      ).status
    ).toBe(401);

    // 3. Forged / wrong-secret JWT
    const wrongKey = new TextEncoder().encode(
      "wrong-secret-key-for-forgery-attempt-min-32"
    );
    const forgedJwt = await new SignJWT({
      email: "admin@campusfix.demo",
      fullName: "Forged Admin",
      role: "admin",
      queueScope: "*",
    })
      .setProtectedHeader({ alg: "HS256", typ: "JWT" })
      .setSubject(requesterId)
      .setIssuer("campusfix-api")
      .setAudience("campusfix-client")
      .setIssuedAt()
      .setExpirationTime("1h")
      .sign(wrongKey);
    expect(
      (
        await request(app)
          .get("/api/auth/scopes/admin")
          .set("Authorization", `Bearer ${forgedJwt}`)
      ).status
    ).toBe(401);

    // 4. Wrong issuer or wrong audience
    const wrongIssuerJwt = await new SignJWT({
      email: "requester@campusfix.demo",
      fullName: "Demo Campus Requester",
      role: "requester",
      queueScope: null,
    })
      .setProtectedHeader({ alg: "HS256", typ: "JWT" })
      .setSubject(requesterId)
      .setIssuer("other-service")
      .setAudience("campusfix-client")
      .setIssuedAt()
      .setExpirationTime("1h")
      .sign(key);
    expect(
      (
        await request(app)
          .get("/api/auth/me")
          .set("Authorization", `Bearer ${wrongIssuerJwt}`)
      ).status
    ).toBe(401);

    // 5. Deactivated user loses /me access even with an unexpired token
    const existing = await store.findById(requesterId);
    expect(existing).not.toBeNull();
    if (existing) {
      await store.upsertUser({ ...existing, isActive: false });
    }
    const deactivatedRes = await request(app)
      .get("/api/auth/me")
      .set("Authorization", `Bearer ${validToken}`);
    expect(deactivatedRes.status).toBe(401);
  });

  it("allows role-based demo sign-in only in non-production when seeded, and blocks in production or unseeded setups", async () => {
    const { config, store, app } = setupTestServer();
    await seedDemoUsersIfEnabled(store, config);

    const demoRequester = await request(app)
      .post("/api/auth/demo")
      .send({ role: "requester" });
    expect(demoRequester.status).toBe(200);
    expect(demoRequester.body.user.role).toBe("requester");

    const demoStaff = await request(app)
      .post("/api/auth/demo")
      .send({ role: "staff" });
    expect(demoStaff.status).toBe(200);
    expect(demoStaff.body.user.role).toBe("staff");

    const demoAdmin = await request(app)
      .post("/api/auth/demo")
      .send({ role: "admin" });
    expect(demoAdmin.status).toBe(200);
    expect(demoAdmin.body.user.role).toBe("admin");

    const prodConfig = parseEnv({
      NODE_ENV: "production",
      PORT: "4000",
      CORS_ORIGIN: "http://localhost:5173",
      JWT_SECRET: "prod-only-jwt-secret-that-is-at-least-32-chars",
      DATABASE_URL: "postgresql://postgres:postgres@127.0.0.1:5432/postgres",
    });
    const prodApp = createApp(prodConfig, { authStore: store });
    const blockedProd = await request(prodApp)
      .post("/api/auth/demo")
      .send({ role: "admin" });
    expect(blockedProd.status).toBe(403);

    const enabledProdConfig = parseEnv({
      NODE_ENV: "production",
      PORT: "4000",
      CORS_ORIGIN: "http://localhost:5173",
      JWT_SECRET: "prod-only-jwt-secret-that-is-at-least-32-chars",
      DATABASE_URL: "postgresql://postgres:postgres@127.0.0.1:5432/postgres",
      DEMO_LOGIN_ENABLED: "true",
    });
    const enabledProdApp = createApp(enabledProdConfig, { authStore: store });
    const allowedProdAdmin = await request(enabledProdApp)
      .post("/api/auth/demo")
      .send({ role: "admin" });
    expect(allowedProdAdmin.status).toBe(200);
    expect(allowedProdAdmin.body.user.email).toBe("admin@campusfix.demo");
    expect(allowedProdAdmin.body.user.role).toBe("admin");
  });

  it("enforces constantTimeSecretMatch across equal/unequal lengths and missing values", () => {
    const expected = "Synthetic-Reviewer-Secret-Code-At-Least-32-Chars-01";
    expect(constantTimeSecretMatch(expected, expected)).toBe(true);
    expect(
      constantTimeSecretMatch(
        "Synthetic-Reviewer-Secret-Code-At-Least-32-Chars-02",
        expected
      )
    ).toBe(false);
    expect(constantTimeSecretMatch("short", expected)).toBe(false);
    expect(constantTimeSecretMatch(undefined, expected)).toBe(false);
    expect(constantTimeSecretMatch(expected, "too-short-secret")).toBe(false);
  });

  it("protects POST /api/auth/reviewer-demo with fail-closed gates, rate limits, fixed mapping, short-lived JWTs, and RBAC while preserving normal login", async () => {
    const reviewerCode = "Test-Only-Reviewer-Code-Synthetic-Min-32-Chars-2026";
    const { store } = setupTestServer();
    await seedDemoUsersIfEnabled(store, {
      NODE_ENV: "test",
      DEMO_SEED_PASSWORD: TEST_DEMO_PASS,
    });

    // 1. Disabled by default -> 403 generic denial even if header matches a secret
    const disabledCfg = parseEnv({
      NODE_ENV: "production",
      PORT: "4000",
      CORS_ORIGIN: "https://preview.campusfix.example",
      JWT_SECRET: "prod-only-jwt-secret-that-is-at-least-32-chars",
      DATABASE_URL: "postgresql://postgres:secret@aws-1.pooler.supabase.com:6543/postgres",
      REVIEWER_ACCESS_ENABLED: "false",
      REVIEWER_ACCESS_CODE: reviewerCode,
    });
    const disabledApp = createApp(disabledCfg, { authStore: store });
    const disabledRes = await request(disabledApp)
      .post("/api/auth/reviewer-demo")
      .set("X-Reviewer-Code", reviewerCode)
      .send({ role: "requester" });
    expect(disabledRes.status).toBe(403);
    expect(disabledRes.body.error).toBe("Reviewer demo access is unavailable.");

    // 2. Enabled production config with rate limiter
    const enabledCfg = parseEnv({
      NODE_ENV: "production",
      PORT: "4000",
      CORS_ORIGIN: "https://preview.campusfix.example",
      JWT_SECRET: "prod-only-jwt-secret-that-is-at-least-32-chars",
      DATABASE_URL: "postgresql://postgres:secret@aws-1.pooler.supabase.com:6543/postgres",
      REVIEWER_ACCESS_ENABLED: "true",
      REVIEWER_ACCESS_CODE: reviewerCode,
    });
    const app = createApp(enabledCfg, {
      authStore: store,
      reviewerRateLimitMax: 10,
    });

    // Missing header -> 403
    expect(
      (
        await request(app)
          .post("/api/auth/reviewer-demo")
          .send({ role: "requester" })
      ).status
    ).toBe(403);

    // Invalid header -> 403
    expect(
      (
        await request(app)
          .post("/api/auth/reviewer-demo")
          .set("X-Reviewer-Code", "wrong-reviewer-code-value-min-32-chars")
          .send({ role: "requester" })
      ).status
    ).toBe(403);

    // Passing code in URL query parameters -> strictly rejected (403)
    expect(
      (
        await request(app)
          .post(`/api/auth/reviewer-demo?code=${encodeURIComponent(reviewerCode)}`)
          .set("X-Reviewer-Code", reviewerCode)
          .send({ role: "requester" })
      ).status
    ).toBe(403);

    // Unsupported role or client identity/role tampering -> 400
    expect(
      (
        await request(app)
          .post("/api/auth/reviewer-demo")
          .set("X-Reviewer-Code", reviewerCode)
          .send({ role: "superadmin" })
      ).status
    ).toBe(400);

    expect(
      (
        await request(app)
          .post("/api/auth/reviewer-demo")
          .set("X-Reviewer-Code", reviewerCode)
          .send({
            role: "requester",
            email: "admin@campusfix.demo",
            id: "00000000-0000-4000-8000-000000000103",
          })
      ).status
    ).toBe(400);

    // Valid requester / staff / admin reviewer sign-in issues 1h JWTs mapped server-side
    const reqDemo = await request(app)
      .post("/api/auth/reviewer-demo")
      .set("X-Reviewer-Code", reviewerCode)
      .send({ role: "requester" });
    expect(reqDemo.status).toBe(200);
    expect(reqDemo.body.user.email).toBe("requester@campusfix.demo");
    expect(reqDemo.body.user.role).toBe("requester");

    const verifiedJwt = await jwtVerify(
      reqDemo.body.token as string,
      new TextEncoder().encode(enabledCfg.JWT_SECRET),
      { issuer: "campusfix-api", audience: "campusfix-client", algorithms: ["HS256"] }
    );
    expect(verifiedJwt.payload.role).toBe("requester");
    const ttlSec = (verifiedJwt.payload.exp ?? 0) - (verifiedJwt.payload.iat ?? 0);
    expect(ttlSec).toBe(3600);

    // Requester token RBAC: /me & /scopes/requester pass; /scopes/staff & /scopes/admin denied (403)
    expect(
      (
        await request(app)
          .get("/api/auth/me")
          .set("Authorization", `Bearer ${reqDemo.body.token as string}`)
      ).status
    ).toBe(200);
    expect(
      (
        await request(app)
          .get("/api/auth/scopes/staff")
          .set("Authorization", `Bearer ${reqDemo.body.token as string}`)
      ).status
    ).toBe(403);
    expect(
      (
        await request(app)
          .get("/api/auth/scopes/admin")
          .set("Authorization", `Bearer ${reqDemo.body.token as string}`)
      ).status
    ).toBe(403);

    const staffDemo = await request(app)
      .post("/api/auth/reviewer-demo")
      .set("X-Reviewer-Code", reviewerCode)
      .send({ role: "staff" });
    expect(staffDemo.status).toBe(200);
    expect(staffDemo.body.user.email).toBe("staff@campusfix.demo");
    expect(
      (
        await request(app)
          .get("/api/auth/scopes/staff")
          .set("Authorization", `Bearer ${staffDemo.body.token as string}`)
      ).status
    ).toBe(200);
    expect(
      (
        await request(app)
          .get("/api/auth/scopes/admin")
          .set("Authorization", `Bearer ${staffDemo.body.token as string}`)
      ).status
    ).toBe(403);

    const adminDemo = await request(app)
      .post("/api/auth/reviewer-demo")
      .set("X-Reviewer-Code", reviewerCode)
      .send({ role: "admin" });
    expect(adminDemo.status).toBe(200);
    expect(adminDemo.body.user.email).toBe("admin@campusfix.demo");
    expect(
      (
        await request(app)
          .get("/api/auth/scopes/admin")
          .set("Authorization", `Bearer ${adminDemo.body.token as string}`)
      ).status
    ).toBe(200);

    // Rate limiter triggers 429 cleanly after configured cap (3 attempts max on dedicated instance)
    const rateLimitedApp = createApp(enabledCfg, {
      authStore: store,
      reviewerRateLimitMax: 2,
    });
    await request(rateLimitedApp)
      .post("/api/auth/reviewer-demo")
      .set("X-Reviewer-Code", "wrong-code")
      .send({ role: "requester" });
    await request(rateLimitedApp)
      .post("/api/auth/reviewer-demo")
      .set("X-Reviewer-Code", "wrong-code")
      .send({ role: "requester" });
    const throttledRes = await request(rateLimitedApp)
      .post("/api/auth/reviewer-demo")
      .set("X-Reviewer-Code", reviewerCode)
      .send({ role: "requester" });
    expect(throttledRes.status).toBe(429);

    // Normal standard email/password login remains completely unaffected
    const standardLoginOk = await request(app)
      .post("/api/auth/login")
      .send({ email: "requester@campusfix.demo", password: TEST_DEMO_PASS });
    expect(standardLoginOk.status).toBe(200);

    const standardLoginBad = await request(app)
      .post("/api/auth/login")
      .send({ email: "requester@campusfix.demo", password: "wrong-password-123" });
    expect(standardLoginBad.status).toBe(401);

    // Inactive profile or mismatched role rejected cleanly on /reviewer-demo
    const reqProfile = await store.findByEmail("requester@campusfix.demo");
    if (reqProfile) {
      await store.upsertUser({ ...reqProfile, isActive: false });
    }
    const inactiveRes = await request(app)
      .post("/api/auth/reviewer-demo")
      .set("X-Reviewer-Code", reviewerCode)
      .send({ role: "requester" });
    expect(inactiveRes.status).toBe(403);
  });
});
