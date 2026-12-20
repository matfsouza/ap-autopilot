import path from "node:path";
import { LocalBlobStore } from "@ap/blobs";
import { createDb } from "@ap/db";
import { z } from "zod";
import { exportCorrections } from "../evals/export.js";

const env = z
  .object({
    DATABASE_URL: z.url(),
    BLOB_DIR: z.string().default(".data/blobs"),
    EVALS_DIR: z.string().default("evals/corrections"),
  })
  .parse(process.env);

const handle = createDb(env.DATABASE_URL, { applicationName: "ap-export-evals", max: 2 });
try {
  const results = await exportCorrections(
    handle.db,
    new LocalBlobStore(env.BLOB_DIR),
    path.resolve(env.EVALS_DIR),
  );
  if (results.length === 0) console.log("No corrections on extracted documents yet.");
  for (const r of results)
    console.log(
      `${r.scenarios} scenario(s) for ${r.tenant} (suite ${r.suite}) -> ${path.relative(process.cwd(), r.file)}`,
    );
} finally {
  await handle.close();
}
