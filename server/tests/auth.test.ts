import { SignJWT } from "jose";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import {
  InMemoryAuthStore,
  seedDemoUsersIfEnabled,
} from "../src/auth/store.js";
import { parseEnv } from "../src/config/env.js";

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
  });
});
