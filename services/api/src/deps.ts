import type { DbHandle } from "@ap/db";
import type { Config } from "./config.js";

export interface ReadinessCheck {
  name: string;
  check: () => Promise<void>;
}

export interface AppDeps {
  config: Config;
  db: DbHandle;
  readiness: ReadinessCheck[];
  now: () => Date;
}
