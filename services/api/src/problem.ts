import { z } from "zod";

export const ProblemSchema = z
  .object({
    type: z.string(),
    title: z.string(),
    status: z.number().int(),
    detail: z.string().optional(),
    instance: z.string().optional(),
    errors: z.array(z.object({ path: z.string(), message: z.string() })).optional(),
    invoiceId: z.uuid().optional(),
  })
  .meta({ id: "Problem", description: "RFC 9457 problem details" });

export type Problem = z.infer<typeof ProblemSchema>;

export const problemType = (slug: string) => `urn:ap-autopilot:problem:${slug}`;

export class HttpProblem extends Error {
  override name = "HttpProblem";

  constructor(
    readonly status: number,
    readonly slug: string,
    readonly title: string,
    readonly detail?: string,
    readonly extensions: Pick<Problem, "invoiceId"> = {},
  ) {
    super(detail ?? title);
  }

  toProblem(instance?: string): Problem {
    return {
      type: problemType(this.slug),
      title: this.title,
      status: this.status,
      ...(this.detail === undefined ? {} : { detail: this.detail }),
      ...(instance === undefined ? {} : { instance }),
      ...this.extensions,
    };
  }
}

export const badRequest = (detail: string) =>
  new HttpProblem(400, "bad-request", "Bad request", detail);
export const unauthorized = (detail = "Sign in to continue") =>
  new HttpProblem(401, "unauthorized", "Unauthorized", detail);
export const forbidden = (detail: string) => new HttpProblem(403, "forbidden", "Forbidden", detail);
export const notFound = (what: string) =>
  new HttpProblem(404, "not-found", "Not found", `${what} was not found`);
export const conflict = (detail: string) => new HttpProblem(409, "conflict", "Conflict", detail);
export const payloadTooLarge = (detail: string) =>
  new HttpProblem(413, "payload-too-large", "Payload too large", detail);
export const unsupportedMediaType = (detail: string) =>
  new HttpProblem(415, "unsupported-media-type", "Unsupported media type", detail);
export const unprocessable = (detail: string) =>
  new HttpProblem(422, "unprocessable", "Unprocessable content", detail);

/** Shared response map so every route documents the same error shape. */
export const problemResponses = {
  400: ProblemSchema,
  401: ProblemSchema,
  403: ProblemSchema,
  404: ProblemSchema,
  409: ProblemSchema,
  415: ProblemSchema,
  422: ProblemSchema,
} as const;
