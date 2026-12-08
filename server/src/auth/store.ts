import type { AuthUser, UserRole } from "@campusfix/shared";
import type { AppConfig } from "../config/env.js";
import { hashPassword } from "./jwt.js";

export interface StoredUser extends AuthUser {
  passwordHash: string;
  isActive: boolean;
}

export interface AuthStore {
  findByEmail(email: string): Promise<StoredUser | null>;
  findById(id: string): Promise<StoredUser | null>;
  upsertUser(user: StoredUser): Promise<void>;
}

export class InMemoryAuthStore implements AuthStore {
  private readonly byEmail = new Map<string, StoredUser>();
  private readonly byId = new Map<string, StoredUser>();

  async findByEmail(email: string): Promise<StoredUser | null> {
    return this.byEmail.get(email.toLowerCase()) ?? null;
  }

  async findById(id: string): Promise<StoredUser | null> {
    return this.byId.get(id) ?? null;
  }

  async upsertUser(user: StoredUser): Promise<void> {
    const normalized: StoredUser = {
      ...user,
      email: user.email.toLowerCase(),
    };
    this.byEmail.set(normalized.email, normalized);
    this.byId.set(normalized.id, normalized);
  }
}

interface DemoAccountSpec {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  queueScope: string | null;
}

const SYNTHETIC_DEMO_USERS: readonly DemoAccountSpec[] = [
  {
    id: "00000000-0000-4000-8000-000000000101",
    email: "requester@campusfix.demo",
    fullName: "Demo Campus Requester",
    role: "requester",
    queueScope: null,
  },
  {
    id: "00000000-0000-4000-8000-000000000102",
    email: "staff@campusfix.demo",
    fullName: "Demo Campus Technician",
    role: "staff",
    queueScope: "*",
  },
  {
    id: "00000000-0000-4000-8000-000000000106",
    email: "elecstaff@campusfix.demo",
    fullName: "Demo Electrical Technician",
    role: "staff",
    queueScope: "facilities-electrical",
  },
  {
    id: "00000000-0000-4000-8000-000000000103",
    email: "admin@campusfix.demo",
    fullName: "Demo Operations Admin",
    role: "admin",
    queueScope: "*",
  },
];

/**
 * Seeds clearly synthetic local demo users ONLY outside production when DEMO_SEED_PASSWORD is set.
 * Never embeds a hard-coded default password.
 */
export async function seedDemoUsersIfEnabled(
  store: AuthStore,
  config: Pick<AppConfig, "NODE_ENV" | "DEMO_SEED_PASSWORD">
): Promise<number> {
  if (config.NODE_ENV === "production") {
    throw new Error("Demo user seeding is strictly disabled in production");
  }
  if (!config.DEMO_SEED_PASSWORD) {
    return 0;
  }

  const passwordHash = await hashPassword(config.DEMO_SEED_PASSWORD);
  for (const spec of SYNTHETIC_DEMO_USERS) {
    await store.upsertUser({
      ...spec,
      passwordHash,
      isActive: true,
    });
  }
  return SYNTHETIC_DEMO_USERS.length;
}
