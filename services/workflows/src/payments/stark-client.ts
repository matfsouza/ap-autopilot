import { createPrivateKey, createPublicKey, sign, verify, type KeyObject } from "node:crypto";
import { z } from "zod";

export type StarkEnvironment = "sandbox" | "production";

export const STARK_BASE_URL: Record<StarkEnvironment, string> = {
  sandbox: "https://sandbox.api.starkbank.com",
  production: "https://api.starkbank.com",
};

export interface StarkClientOptions {
  environment: StarkEnvironment;
  /** Needed to call the API; verifying a webhook works without it. */
  credentials?: {
    projectId: string;
    /** PEM of the project's secp256k1 private key. */
    privateKey: string;
  };
  fetch?: typeof fetch;
  now?: () => Date;
  timeoutMs?: number;
}

const ErrorBody = z.object({
  errors: z.array(z.object({ code: z.string(), message: z.string() })),
});

const PublicKeys = z.object({ publicKeys: z.array(z.object({ content: z.string() })) });

/** A 4xx other than 429: the request itself was refused. Anything else is worth retrying. */
export class StarkInputError extends Error {
  override name = "StarkInputError";
  constructor(
    readonly status: number,
    readonly errors: { code: string; message: string }[],
  ) {
    super(
      errors.map((e) => `${e.code}: ${e.message}`).join("; ") || `Stark Bank answered ${status}`,
    );
  }
}

export class StarkUnavailableError extends Error {
  override name = "StarkUnavailableError";
}

type Query = Record<string, string | number | undefined>;

/**
 * Requests are signed with ECDSA (secp256k1, SHA-256) over `accessId:accessTime:body`, as the
 * Stark Bank API reference describes. Webhooks are verified against Stark Bank's public key,
 * fetched once and fetched again a single time when a signature does not match, in case the key
 * was rotated.
 */
export class StarkBankClient {
  readonly baseUrl: string;
  readonly #credentials: { accessId: string; key: KeyObject } | null;
  readonly #fetch: typeof fetch;
  readonly #now: () => Date;
  readonly #timeoutMs: number;
  #publicKeys: KeyObject[] | null = null;

  constructor(options: StarkClientOptions) {
    this.baseUrl = STARK_BASE_URL[options.environment];
    this.#credentials = options.credentials
      ? {
          accessId: `project/${options.credentials.projectId}`,
          key: createPrivateKey(options.credentials.privateKey),
        }
      : null;
    this.#fetch = options.fetch ?? fetch;
    this.#now = options.now ?? (() => new Date());
    this.#timeoutMs = options.timeoutMs ?? 20_000;
  }

  get<T>(path: string, schema: z.ZodType<T>, query: Query = {}): Promise<T> {
    return this.#send("GET", path, schema, query, "");
  }

  post<T>(path: string, schema: z.ZodType<T>, body: unknown): Promise<T> {
    return this.#send("POST", path, schema, {}, JSON.stringify(body));
  }

  async verify(content: string, signature: string): Promise<boolean> {
    let der: Buffer;
    try {
      der = Buffer.from(signature, "base64");
    } catch {
      return false;
    }
    if (der.length === 0) return false;
    const check = (keys: KeyObject[]) =>
      keys.some((key) => verify("sha256", Buffer.from(content), key, der));
    if (this.#publicKeys && check(this.#publicKeys)) return true;
    this.#publicKeys = await this.#fetchPublicKeys();
    return check(this.#publicKeys);
  }

  async #fetchPublicKeys(): Promise<KeyObject[]> {
    const res = await this.#fetch(new URL("/v2/public-key", this.baseUrl), {
      signal: AbortSignal.timeout(this.#timeoutMs),
    });
    if (!res.ok) throw new StarkUnavailableError(`public key lookup answered ${res.status}`);
    const body = PublicKeys.parse(await res.json());
    return body.publicKeys.map((k) => createPublicKey(k.content));
  }

  async #send<T>(
    method: "GET" | "POST",
    path: string,
    schema: z.ZodType<T>,
    query: Query,
    body: string,
  ): Promise<T> {
    const url = new URL(path, this.baseUrl);
    for (const [name, value] of Object.entries(query)) {
      if (value !== undefined) url.searchParams.set(name, String(value));
    }
    if (!this.#credentials) {
      throw new Error("Stark Bank calls need STARKBANK_PROJECT_ID and STARKBANK_PRIVATE_KEY");
    }
    const { accessId, key } = this.#credentials;
    const accessTime = String(Math.floor(this.#now().getTime() / 1000));
    const signature = sign(
      "sha256",
      Buffer.from(`${accessId}:${accessTime}:${body}`),
      key,
    ).toString("base64");

    let res: Response;
    try {
      res = await this.#fetch(url, {
        method,
        headers: {
          "Access-Id": accessId,
          "Access-Time": accessTime,
          "Access-Signature": signature,
          "Content-Type": "application/json",
          "User-Agent": "ap-autopilot",
        },
        ...(method === "POST" ? { body } : {}),
        signal: AbortSignal.timeout(this.#timeoutMs),
      });
    } catch (error) {
      throw new StarkUnavailableError(`Stark Bank did not answer: ${String(error)}`);
    }
    const json: unknown = await res.json().catch(() => null);
    if (res.status >= 400 && res.status < 500 && res.status !== 429) {
      const parsed = ErrorBody.safeParse(json);
      throw new StarkInputError(res.status, parsed.success ? parsed.data.errors : []);
    }
    if (!res.ok) throw new StarkUnavailableError(`Stark Bank answered ${res.status}`);
    return schema.parse(json);
  }
}
