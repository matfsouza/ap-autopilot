import type { DbHandle } from "@ap/db";
import type { BlobStore } from "@ap/blobs";
import type { PaymentProvider } from "@ap/workflows";
import type { Config } from "./config.js";
import type { InvoiceWorkflowGateway } from "./workflows/gateway.js";

export interface ReadinessCheck {
  name: string;
  check: () => Promise<void>;
}

export interface AppDeps {
  config: Config;
  db: DbHandle;
  blobs: BlobStore;
  workflows: InvoiceWorkflowGateway;
  /** Only its webhook parser is used here; the worker sends the payments. */
  payments: PaymentProvider;
  readiness: ReadinessCheck[];
  now: () => Date;
  streams?: { maxStreamMs: number; heartbeatMs: number };
}
