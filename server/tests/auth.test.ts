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
    expect(seeded).toBe(3);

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

    // Staff can access assigned queue only, denied other queues
    const staffLogin = await request(app)
      .post("/api/auth/login")
      .send({ email: "staff@campusfix.demo", password: TEST_DEMO_PASS });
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
});
