-- Read-only views for the Grafana dashboard. Run by the db-ops job as the
-- superuser after migrations, on every start; everything here is idempotent.
--
-- The views are owned by the superuser, so they read across tenants without
-- giving grafana_reader any grant on the base tables. They expose ids,
-- statuses, timestamps and costs only: no supplier names, CNPJs or amounts.

do $$
begin
  create role grafana_reader login;
exception
  when duplicate_object then null;
end
$$;

alter role grafana_reader password :'grafana_password';
alter role grafana_reader connection limit 5;
alter role grafana_reader set default_transaction_read_only = on;
alter role grafana_reader set statement_timeout = '10s';

create schema if not exists ops;
revoke all on schema ops from public;
grant usage on schema ops to grafana_reader;
grant connect on database ap_autopilot to grafana_reader;

create or replace view ops.invoices as
  select id, tenant_id, status::text as status, source::text as source,
         received_at, llm_cost_micro_usd
  from public.invoices;

-- First time each invoice reached each status, as recorded in the audit chain.
create or replace view ops.invoice_milestones as
  select invoice_id, tenant_id, payload->>'to' as status, min(occurred_at) as at
  from public.audit_events
  where type = 'invoice.status_changed' and invoice_id is not null
  group by invoice_id, tenant_id, payload->>'to';

grant select on all tables in schema ops to grafana_reader;
