import type { DbHandle } from "@ap/db";
import type { BlobStore } from "./blobs/blob-store.js";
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
  readiness: ReadinessCheck[];
  now: () => Date;
}
