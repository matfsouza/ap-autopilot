import type { FastifyError, FastifyInstance, FastifyReply } from "fastify";
import { hasZodFastifySchemaValidationErrors } from "fastify-type-provider-zod";
import { HttpProblem, problemType, type Problem } from "../problem.js";

const TITLES: Record<number, string> = {
  400: "Bad request",
  401: "Unauthorized",
  403: "Forbidden",
  404: "Not found",
  405: "Method not allowed",
  406: "Not acceptable",
  413: "Payload too large",
  415: "Unsupported media type",
  429: "Too many requests",
};

function send(reply: FastifyReply, p: Problem) {
  return reply.code(p.status).type("application/problem+json").send(p);
}

export function registerErrorHandling(app: FastifyInstance): void {
  app.setErrorHandler((error: FastifyError, request, reply) => {
    const instance = request.url.split("?")[0];

    if (error instanceof HttpProblem) {
      return send(reply, error.toProblem(instance));
    }

    if (hasZodFastifySchemaValidationErrors(error)) {
      return send(reply, {
        type: problemType("validation"),
        title: "Request is not valid",
        status: 400,
        detail: "One or more fields failed validation",
        instance,
        errors: error.validation.map((v) => ({
          path: `${error.validationContext ?? "body"}${v.instancePath.replaceAll("/", ".")}`,
          message: v.message ?? "invalid",
        })),
      });
    }

    const status = error.statusCode ?? 500;
    if (status >= 400 && status < 500) {
      return send(reply, {
        type: problemType(
          error.code ? error.code.toLowerCase().replaceAll("_", "-") : "client-error",
        ),
        title: TITLES[status] ?? "Request failed",
        status,
        detail: error.message,
        instance,
      });
    }

    request.log.error({ err: error }, "unhandled error");
    return send(reply, {
      type: problemType("internal"),
      title: "Internal server error",
      status: 500,
      detail: "Something went wrong on our side. The request id is in the x-request-id header.",
      instance,
    });
  });

  app.setNotFoundHandler((request, reply) =>
    send(reply, {
      type: problemType("not-found"),
      title: "Not found",
      status: 404,
      detail: `No route for ${request.method} ${request.url.split("?")[0]}`,
    }),
  );
}
