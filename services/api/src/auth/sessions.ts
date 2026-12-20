import { users, refreshTokens, withSystem, withTenant, type Database } from "@ap/db";
import { and, eq, isNull } from "drizzle-orm";
import { DUMMY_HASH, verifyPassword } from "./password.js";
import { hashRefreshToken, newRefreshToken, type Principal, type TokenService } from "./tokens.js";

export interface Session {
  principal: Principal;
  accessToken: string;
  refreshToken: string;
}

export class SessionService {
  constructor(
    private readonly db: Database,
    private readonly tokens: TokenService,
    private readonly refreshTtlSeconds: number,
    private readonly now: () => Date,
  ) {}

  async login(email: string, password: string): Promise<Session | null> {
    const [user] = await withSystem(this.db, (tx) =>
      tx.select().from(users).where(eq(users.email, email.trim().toLowerCase())).limit(1),
    );
    const ok = await verifyPassword(password, user?.passwordHash ?? DUMMY_HASH);
    if (!user || !ok) return null;
    return this.issue({ userId: user.id, tenantId: user.tenantId, role: user.role });
  }

  /**
   * Rotates the refresh token. Presenting a token that was already rotated
   * means it leaked, so every session of that user is revoked.
   */
  async refresh(token: string): Promise<Session | null> {
    const hash = hashRefreshToken(token);
    const now = this.now();
    const found = await withSystem(this.db, async (tx) => {
      const [row] = await tx
        .select({
          id: refreshTokens.id,
          revokedAt: refreshTokens.revokedAt,
          expiresAt: refreshTokens.expiresAt,
          user: users,
        })
        .from(refreshTokens)
        .innerJoin(users, eq(users.id, refreshTokens.userId))
        .where(eq(refreshTokens.tokenHash, hash))
        .limit(1)
        .for("update");
      if (!row) return null;
      if (row.revokedAt) {
        await tx
          .update(refreshTokens)
          .set({ revokedAt: now })
          .where(and(eq(refreshTokens.userId, row.user.id), isNull(refreshTokens.revokedAt)));
        return null;
      }
      if (row.expiresAt <= now) return null;
      await tx.update(refreshTokens).set({ revokedAt: now }).where(eq(refreshTokens.id, row.id));
      return row.user;
    });
    if (!found) return null;
    return this.issue({ userId: found.id, tenantId: found.tenantId, role: found.role });
  }

  async logout(token: string): Promise<void> {
    await withSystem(this.db, (tx) =>
      tx
        .update(refreshTokens)
        .set({ revokedAt: this.now() })
        .where(
          and(
            eq(refreshTokens.tokenHash, hashRefreshToken(token)),
            isNull(refreshTokens.revokedAt),
          ),
        ),
    );
  }

  private async issue(principal: Principal): Promise<Session> {
    const refresh = newRefreshToken();
    await withTenant(this.db, principal.tenantId, (tx) =>
      tx.insert(refreshTokens).values({
        tenantId: principal.tenantId,
        userId: principal.userId,
        tokenHash: refresh.hash,
        expiresAt: new Date(this.now().getTime() + this.refreshTtlSeconds * 1000),
      }),
    );
    return {
      principal,
      accessToken: await this.tokens.sign(principal),
      refreshToken: refresh.token,
    };
  }
}
