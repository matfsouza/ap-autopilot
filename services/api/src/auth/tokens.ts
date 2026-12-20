import { createHash, randomBytes } from "node:crypto";
import { jwtVerify, SignJWT } from "jose";
import { z } from "zod";

const ISSUER = "ap-autopilot";
const AUDIENCE = "ap-autopilot-web";

export const RoleSchema = z.enum(["analyst", "manager", "director"]);
export type Role = z.infer<typeof RoleSchema>;

const ClaimsSchema = z.object({
  sub: z.uuid(),
  tid: z.uuid(),
  role: RoleSchema,
});

export interface Principal {
  userId: string;
  tenantId: string;
  role: Role;
}

export class TokenService {
  readonly #key: Uint8Array;

  constructor(
    secret: string,
    private readonly ttlSeconds: number,
    private readonly now: () => Date,
  ) {
    this.#key = new TextEncoder().encode(secret);
  }

  async sign(principal: Principal): Promise<string> {
    const iat = Math.floor(this.now().getTime() / 1000);
    return new SignJWT({ tid: principal.tenantId, role: principal.role })
      .setProtectedHeader({ alg: "HS256", typ: "JWT" })
      .setSubject(principal.userId)
      .setIssuer(ISSUER)
      .setAudience(AUDIENCE)
      .setIssuedAt(iat)
      .setExpirationTime(iat + this.ttlSeconds)
      .sign(this.#key);
  }

  /** Returns null for anything that is not a valid, unexpired token of ours. */
  async verify(token: string): Promise<Principal | null> {
    try {
      const { payload } = await jwtVerify(token, this.#key, {
        issuer: ISSUER,
        audience: AUDIENCE,
        algorithms: ["HS256"],
        currentDate: this.now(),
      });
      const claims = ClaimsSchema.parse(payload);
      return { userId: claims.sub, tenantId: claims.tid, role: claims.role };
    } catch {
      return null;
    }
  }
}

export function newRefreshToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString("base64url");
  return { token, hash: hashRefreshToken(token) };
}

export function hashRefreshToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
