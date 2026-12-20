import { tenants, users, withSystem } from "@ap/db";
import { createTestDatabase, type TestDatabase } from "@ap/db/testing";
import type { FastifyInstance, InjectOptions, LightMyRequestResponse } from "fastify";
import { buildApp } from "../app.js";
import { hashPassword } from "../auth/password.js";
import type { AppDeps } from "../deps.js";
import { RecordingWorkflowGateway } from "../workflows/gateway.js";
import { TEST_ORIGIN, testDeps } from "./deps.js";

export const PASSWORD = "demo-password-123";

export interface TestUser {
  id: string;
  email: string;
  role: "analyst" | "manager" | "director";
}

export interface Harness {
  app: FastifyInstance;
  workflows: RecordingWorkflowGateway;
  database: TestDatabase;
  tenantId: string;
  users: { analyst: TestUser; manager: TestUser; director: TestUser };
  /** Signs in and returns a request function that carries the session cookie and origin. */
  as: (user: TestUser) => Promise<(opts: InjectOptions) => Promise<LightMyRequestResponse>>;
  close: () => Promise<void>;
}

export async function createTenant(database: TestDatabase, label: string) {
  const passwordHash = await hashPassword(PASSWORD);
  return withSystem(database.db, async (tx) => {
    const [tenant] = await tx
      .insert(tenants)
      .values({ name: `${label} Ltda`, autoApproveLimitCentavos: 500_000 })
      .returning();
    if (!tenant) throw new Error("tenant insert failed");
    const make = async (role: TestUser["role"], limit: number) => {
      const email = `${role}.${label.toLowerCase()}.${tenant.id.slice(0, 6)}@test.dev`;
      const [u] = await tx
        .insert(users)
        .values({
          tenantId: tenant.id,
          email,
          name: `${role} ${label}`,
          role,
          approvalLimitCentavos: limit,
          passwordHash,
        })
        .returning();
      if (!u) throw new Error("user insert failed");
      return { id: u.id, email, role };
    };
    return {
      tenantId: tenant.id,
      users: {
        analyst: await make("analyst", 0),
        manager: await make("manager", 5_000_000),
        director: await make("director", 100_000_000),
      },
    };
  });
}

export function cookieHeader(res: LightMyRequestResponse): string {
  return res.cookies.map((c) => `${c.name}=${c.value}`).join("; ");
}

export async function createHarness(overrides: Partial<AppDeps> = {}): Promise<Harness> {
  const database = await createTestDatabase();
  const workflows =
    overrides.workflows instanceof RecordingWorkflowGateway
      ? overrides.workflows
      : new RecordingWorkflowGateway();
  const base = testDeps({ ...overrides, workflows });
  const app = await buildApp({ ...base, db: database, ...overrides });
  const { tenantId, users } = await createTenant(database, "Acme");

  const sessions = new Map<string, string>();
  const as: Harness["as"] = async (user) => {
    const cached = sessions.get(user.id);
    if (cached) {
      return (opts) =>
        app.inject({
          ...opts,
          headers: { origin: TEST_ORIGIN, cookie: cached, ...(opts.headers ?? {}) },
        });
    }
    const login = await app.inject({
      method: "POST",
      url: "/api/v1/auth/login",
      headers: { origin: TEST_ORIGIN },
      payload: { email: user.email, password: PASSWORD },
    });
    if (login.statusCode !== 200) throw new Error(`login failed: ${login.body}`);
    const cookie = cookieHeader(login);
    sessions.set(user.id, cookie);
    return (opts) =>
      app.inject({ ...opts, headers: { origin: TEST_ORIGIN, cookie, ...(opts.headers ?? {}) } });
  };

  return {
    app,
    workflows,
    database,
    tenantId,
    users,
    as,
    close: async () => {
      await app.close();
      await base.db.close();
      await database.drop();
    },
  };
}
