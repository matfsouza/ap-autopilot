import type { Tx } from "@ap/db";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { InvoiceStatusSchema } from "../invoices/schemas.js";
import type { MetricsSummary } from "./schemas.js";

export const TIME_ZONE = "America/Sao_Paulo";

/**
 * Typing an invoice into the ERP and checking it against the PO takes an
 * analyst somewhere between 10 and 15 minutes; the low end keeps the
 * "hours saved" figure honest.
 */
export const MANUAL_MINUTES_PER_INVOICE = 10;

// First time each invoice reached each status, from the audit chain rather
// than the current row, so an invoice that moved on still counts.
const reached = sql`
  select invoice_id, payload->>'to' as status, min(occurred_at) as at
  from audit_events
  where type = 'invoice.status_changed' and invoice_id is not null
  group by invoice_id, payload->>'to'`;

const TotalsRow = z.object({
  decided: z.coerce.number(),
  auto: z.coerce.number(),
  blocked: z.coerce.number(),
  automated: z.coerce.number(),
  median: z.coerce.number().nullable(),
  cost_micro_usd: z.coerce.number(),
});

const DayRow = z.object({
  date: z.string(),
  received: z.coerce.number(),
  approved: z.coerce.number(),
  blocked: z.coerce.number(),
});

const StatusRow = z.object({ status: InvoiceStatusSchema, count: z.coerce.number() });

export async function metricsSummary(tx: Tx, now: Date): Promise<MetricsSummary> {
  const statuses = await tx.execute(
    sql`select status::text as status, count(*)::int as count from invoices group by status`,
  );

  const [totals] = await tx.execute(sql`
    with reached as (${reached}),
    first_approval as (
      select invoice_id, min(at) as at from reached
      where status in ('approved', 'auto_approved') group by invoice_id
    )
    select
      (select count(distinct invoice_id) from reached
        where status in ('auto_approved', 'pending_approval', 'blocked')) as decided,
      (select count(*) from reached where status = 'auto_approved') as auto,
      (select count(*) from reached where status = 'blocked') as blocked,
      (select count(*) from reached where status = 'validated') as automated,
      (select percentile_cont(0.5) within group (
          order by extract(epoch from f.at - i.received_at))
        from first_approval f join invoices i on i.id = f.invoice_id) as median,
      (select coalesce(sum(llm_cost_micro_usd), 0) from invoices) as cost_micro_usd
  `);

  const days = await tx.execute(sql`
    with reached as (${reached}),
    first_approval as (
      select invoice_id, min(at) as at from reached
      where status in ('approved', 'auto_approved') group by invoice_id
    ),
    days as (
      select generate_series(
        (${now.toISOString()}::timestamptz at time zone ${TIME_ZONE})::date - 6,
        (${now.toISOString()}::timestamptz at time zone ${TIME_ZONE})::date,
        interval '1 day'
      )::date as day
    )
    select
      to_char(d.day, 'YYYY-MM-DD') as date,
      (select count(*) from invoices i
        where (i.received_at at time zone ${TIME_ZONE})::date = d.day) as received,
      (select count(*) from first_approval f
        where (f.at at time zone ${TIME_ZONE})::date = d.day) as approved,
      (select count(*) from reached r
        where r.status = 'blocked' and (r.at at time zone ${TIME_ZONE})::date = d.day) as blocked
    from days d
    order by d.day
  `);

  const t = TotalsRow.parse(totals);
  const byStatus: MetricsSummary["byStatus"] = {};
  for (const row of statuses) {
    const { status, count } = StatusRow.parse(row);
    byStatus[status] = count;
  }

  return {
    byStatus,
    autoApprovalRate: t.decided === 0 ? 0 : round(t.auto / t.decided, 4),
    medianProcessingSeconds: Math.round(t.median ?? 0),
    fraudBlocked: t.blocked,
    hoursSaved: round((t.automated * MANUAL_MINUTES_PER_INVOICE) / 60, 1),
    llmCostUsd: round(t.cost_micro_usd / 1_000_000, 4),
    last7Days: days.map((row) => DayRow.parse(row)),
  };
}

function round(value: number, places: number): number {
  const factor = 10 ** places;
  return Math.round(value * factor) / factor;
}
