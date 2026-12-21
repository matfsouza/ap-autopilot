import {
  ConsoleNotifier,
  createActivities,
  FakePaymentProvider,
  type ExtractorClient,
} from "@ap/workflows";
import type { FastifyBaseLogger } from "fastify";
import { ReconciliationService } from "../src/reconciliation/service.js";
import { InProcessLifecycle } from "./in-process.js";
import { decide, submit, type SeedContext } from "./run.js";
import { HISTORY } from "./scenarios.js";
import { bankStatementFor } from "./statement.js";

const noExtractor: ExtractorClient = {
  extract: () =>
    Promise.reject(new Error("seed documents are NF-e XML; the extractor is not used")),
};

/** The last ten days, replayed through the real activities with a moved clock. */
export async function seedHistory(
  ctx: SeedContext,
  log: FastifyBaseLogger,
  webOrigin: string,
): Promise<Map<string, string>> {
  const lifecycle = new InProcessLifecycle(
    createActivities({
      db: ctx.db,
      blobs: ctx.blobs,
      extractor: noExtractor,
      notifier: new ConsoleNotifier(),
      payments: new FakePaymentProvider({ now: ctx.clock.now }),
      now: ctx.clock.now,
      webOrigin,
    }),
  );

  const expected = new Map<string, string>();
  for (const plan of HISTORY) {
    ctx.clock.at(plan.daysAgo, plan.time);
    const { id } = await submit(ctx, lifecycle, plan);
    ctx.clock.later(47);
    await decide(ctx, lifecycle, id, plan);
    expected.set(id, plan.expect);
  }

  ctx.clock.at(1, "07:30");
  const reconciliation = new ReconciliationService(ctx.db, lifecycle, ctx.clock.now, log);
  const imported = await reconciliation.importStatement({
    tenantId: ctx.tenantId,
    userId: ctx.users.analyst,
    fileName: "extrato-itau-semana.ofx",
    text: await bankStatementFor(ctx.db, ctx.tenantId, ctx.clock.today),
  });
  log.info(
    { matched: imported.matched.length, unmatched: imported.unmatched.length },
    "history reconciled against a bank statement",
  );
  return expected;
}
