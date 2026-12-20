import { users, withTenant, type Database } from "@ap/db";
import { eq } from "drizzle-orm";
import type { FastifyReply } from "fastify";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import { REFRESH_COOKIE, SESSION_COOKIE } from "../auth/cookies.js";
import { principalOf, requireAuth } from "../auth/plugin.js";
import type { Session, SessionService } from "../auth/sessions.js";
import { RoleSchema } from "../auth/tokens.js";
import type { Config } from "../config.js";
import { notFound, problemResponses, unauthorized } from "../problem.js";

export const Me = z
  .object({
    id: z.uuid(),
    name: z.string(),
    email: z.string(),
    role: RoleSchema,
    approvalLimitCentavos: z.number().int().nonnegative(),
  })
  .meta({ id: "Me" });

const Credentials = z.object({
  email: z.email().max(254),
  password: z.string().min(1).max(1024),
});

const Ok = z.object({ ok: z.literal(true) });

interface Options {
  db: Database;
  sessions: SessionService;
  config: Config;
}

export const authRoutes: FastifyPluginAsyncZod<Options> = async (app, { db, sessions, config }) => {
  const base = { httpOnly: true, sameSite: "strict", secure: config.auth.cookieSecure } as const;

  const setCookies = (reply: FastifyReply, session: Session) => {
    reply.setCookie(SESSION_COOKIE, session.accessToken, {
      ...base,
      path: "/",
      maxAge: config.auth.accessTokenTtlSeconds,
    });
    reply.setCookie(REFRESH_COOKIE, session.refreshToken, {
      ...base,
      path: "/api/v1/auth",
      maxAge: config.auth.refreshTokenTtlSeconds,
    });
  };

  const loadMe = async (userId: string, tenantId: string) => {
    const [user] = await withTenant(db, tenantId, (tx) =>
      tx.select().from(users).where(eq(users.id, userId)).limit(1),
    );
    if (!user) throw notFound("User");
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      approvalLimitCentavos: user.approvalLimitCentavos,
    };
  };

  app.post(
    "/auth/login",
    {
      config: { rateLimit: { max: config.rateLimit.loginPerMinute, timeWindow: "1 minute" } },
      schema: {
        tags: ["auth"],
        summary: "Sign in with e-mail and password; sets the session cookies",
        body: Credentials,
        response: { 200: Me, ...problemResponses },
      },
    },
    async (request, reply) => {
      const session = await sessions.login(request.body.email, request.body.password);
      if (!session) throw unauthorized("E-mail or password is wrong");
      setCookies(reply, session);
      return loadMe(session.principal.userId, session.principal.tenantId);
    },
  );

  app.post(
    "/auth/refresh",
    {
      config: { rateLimit: { max: config.rateLimit.loginPerMinute * 6, timeWindow: "1 minute" } },
      schema: {
        tags: ["auth"],
        summary: "Rotate the refresh token and issue a new access token",
        response: { 200: Me, ...problemResponses },
      },
    },
    async (request, reply) => {
      const token = request.cookies[REFRESH_COOKIE];
      const session = token ? await sessions.refresh(token) : null;
      if (!session) throw unauthorized("Session expired, sign in again");
      setCookies(reply, session);
      return loadMe(session.principal.userId, session.principal.tenantId);
    },
  );

  app.post(
    "/auth/logout",
    {
      schema: {
        tags: ["auth"],
        summary: "Revoke the refresh token and clear cookies",
        response: { 200: Ok },
      },
    },
    async (request, reply) => {
      const token = request.cookies[REFRESH_COOKIE];
      if (token) await sessions.logout(token);
      reply.clearCookie(SESSION_COOKIE, { ...base, path: "/" });
      reply.clearCookie(REFRESH_COOKIE, { ...base, path: "/api/v1/auth" });
      return { ok: true as const };
    },
  );

  app.get(
    "/auth/me",
    {
      preHandler: requireAuth,
      schema: {
        tags: ["auth"],
        summary: "Who is signed in",
        security: [{ session: [] }],
        response: { 200: Me, ...problemResponses },
      },
    },
    async (request) => {
      const principal = principalOf(request);
      return loadMe(principal.userId, principal.tenantId);
    },
  );
};
