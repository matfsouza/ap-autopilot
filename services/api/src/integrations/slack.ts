import { users, withSystem, type Database } from "@ap/db";
import { eq } from "drizzle-orm";
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { HttpProblem, unauthorized } from "../problem.js";
import type { ApprovalService } from "../approvals/service.js";
import { verifySlackSignature } from "./slack-signature.js";

const Interaction = z.object({
  type: z.literal("block_actions"),
  user: z.object({ id: z.string().min(1).max(32) }),
  actions: z
    .array(z.object({ action_id: z.enum(["approve", "reject"]), value: z.uuid() }))
    .min(1)
    .max(1),
});

interface Options {
  db: Database;
  approvals: ApprovalService;
  signingSecret: string | undefined;
  now: () => Date;
}

/** Buttons on the approval message post here. Slack expects a reply within 3 seconds. */
export const slackRoutes: FastifyPluginAsync<Options> = async (
  app,
  { db, approvals, signingSecret, now },
) => {
  app.addContentTypeParser(
    "application/x-www-form-urlencoded",
    { parseAs: "string", bodyLimit: 64 * 1024 },
    (_req, body, done) => done(null, body),
  );

  app.post(
    "/integrations/slack/interactions",
    {
      config: { skipOriginCheck: true },
      schema: {
        tags: ["integrations"],
        summary: "Slack interactive message callback (signed by Slack)",
        hide: false,
      },
    },
    async (request, reply) => {
      const rawBody = typeof request.body === "string" ? request.body : "";
      const ok =
        signingSecret !== undefined &&
        verifySlackSignature({
          secret: signingSecret,
          timestamp: request.headers["x-slack-request-timestamp"] as string | undefined,
          signature: request.headers["x-slack-signature"] as string | undefined,
          rawBody,
          now: now(),
        });
      if (!ok) throw unauthorized("Slack signature is missing or invalid");

      const payload = Interaction.safeParse(
        JSON.parse(new URLSearchParams(rawBody).get("payload") ?? "null"),
      );
      if (!payload.success) return reply.send({ text: "Nothing to do for this action." });
      const action = payload.data.actions[0];
      if (!action) return reply.send({ text: "Nothing to do for this action." });

      const [user] = await withSystem(db, (tx) =>
        tx
          .select({ id: users.id, tenantId: users.tenantId })
          .from(users)
          .where(eq(users.slackUserId, payload.data.user.id)),
      );
      if (!user)
        return reply.send({
          response_type: "ephemeral",
          text: "Your Slack account is not linked to AP Autopilot.",
        });

      try {
        const result = await approvals.decide({
          tenantId: user.tenantId,
          userId: user.id,
          invoiceId: action.value,
          action: action.action_id,
          comment: "via Slack",
        });
        return reply.send({
          response_type: "ephemeral",
          text: `Done: invoice is now ${result.status.replaceAll("_", " ")}.`,
        });
      } catch (error) {
        if (error instanceof HttpProblem)
          return reply.send({ response_type: "ephemeral", text: error.detail ?? error.title });
        throw error;
      }
    },
  );
};
