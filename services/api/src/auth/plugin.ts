import cookie from "@fastify/cookie";
import type { FastifyInstance, FastifyRequest, preHandlerAsyncHookHandler } from "fastify";
import fp from "fastify-plugin";
import { forbidden, unauthorized } from "../problem.js";
import { SESSION_COOKIE } from "./cookies.js";
import type { Principal, Role, TokenService } from "./tokens.js";

declare module "fastify" {
  interface FastifyRequest {
    principal: Principal | null;
  }
}

function bearer(request: FastifyRequest): string | undefined {
  const header = request.headers.authorization;
  return header?.startsWith("Bearer ") ? header.slice(7) : undefined;
}

export const authPlugin = fp<{ tokens: TokenService }>(
  async (app: FastifyInstance, { tokens }) => {
    await app.register(cookie);
    app.decorateRequest("principal", null);
    app.addHook("onRequest", async (request) => {
      const token = bearer(request) ?? request.cookies[SESSION_COOKIE];
      request.principal = token ? await tokens.verify(token) : null;
    });
  },
  { name: "auth" },
);

export function principalOf(request: FastifyRequest): Principal {
  if (!request.principal) throw unauthorized();
  return request.principal;
}

export const requireAuth: preHandlerAsyncHookHandler = async (request) => {
  principalOf(request);
};

export function requireRole(...roles: Role[]): preHandlerAsyncHookHandler {
  return async (request) => {
    const { role } = principalOf(request);
    if (!roles.includes(role)) throw forbidden(`This action needs one of: ${roles.join(", ")}`);
  };
}
