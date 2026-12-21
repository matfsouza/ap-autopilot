import type { BlobStore } from "@ap/blobs";
import type { Database } from "@ap/db";
import type { ExtractorClient } from "./extractor-client.js";
import type { Notifier } from "../notifier/notifier.js";
import type { PaymentProvider } from "../payments/provider.js";

export interface ActivityDeps {
  db: Database;
  blobs: BlobStore;
  extractor: ExtractorClient;
  notifier: Notifier;
  payments: PaymentProvider;
  now: () => Date;
  /** Link to the dashboard, used in notifications. */
  webOrigin: string;
}

export const SYSTEM_ACTOR = "system:workflow";
