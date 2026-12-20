import type { ServerResponse } from "node:http";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { principalOf, requireAuth } from "../auth/plugin.js";
import { problemResponses } from "../problem.js";
import type { InvoiceEventHub, InvoiceUpdated } from "./hub.js";

interface Options {
  hub: InvoiceEventHub;
  /** Streams end after this long so a revoked or expired session stops listening. */
  maxStreamMs: number;
  heartbeatMs: number;
}

const MAX_BUFFERED_BYTES = 256 * 1024;

export const eventRoutes: FastifyPluginAsyncZod<Options> = async (
  app,
  { hub, maxStreamMs, heartbeatMs },
) => {
  const open = new Set<ServerResponse>();
  app.addHook("onClose", async () => {
    for (const res of open) res.end();
    await hub.close();
  });

  app.get(
    "/events",
    {
      preHandler: requireAuth,
      schema: {
        security: [{ session: [] }],
        tags: ["events"],
        summary: "Server-sent events: `invoice.updated` with { id, status, at }",
        description:
          "The stream closes after the access token lifetime; EventSource reconnects with the refreshed cookie.",
        produces: ["text/event-stream"],
        response: problemResponses,
      },
    },
    async (request, reply) => {
      const { tenantId } = principalOf(request);
      const res = reply.raw;
      let started = false;

      const send = (event: InvoiceUpdated) => {
        if (!started || res.writableEnded) return;
        if (res.writableLength > MAX_BUFFERED_BYTES) {
          request.log.warn("dropping a slow event stream client");
          res.destroy();
          return;
        }
        res.write(`event: invoice.updated\ndata: ${JSON.stringify(event)}\n\n`);
      };

      const unsubscribe = await hub.subscribe(tenantId, send);
      reply.hijack();
      for (const [name, value] of Object.entries(reply.getHeaders())) {
        if (value !== undefined) res.setHeader(name, value);
      }
      res.writeHead(200, {
        "content-type": "text/event-stream; charset=utf-8",
        "cache-control": "no-store",
        connection: "keep-alive",
        "x-accel-buffering": "no",
      });
      res.write("retry: 3000\n\n");
      started = true;
      open.add(res);

      const heartbeat = setInterval(() => res.write(": ping\n\n"), heartbeatMs);
      const expiry = setTimeout(() => res.end(), maxStreamMs);
      res.on("close", () => {
        clearInterval(heartbeat);
        clearTimeout(expiry);
        unsubscribe();
        open.delete(res);
      });
    },
  );
};
