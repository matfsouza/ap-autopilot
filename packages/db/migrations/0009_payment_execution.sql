-- Payments are now sent to a provider (ADR 0011). A sent payment is
-- processing until the provider confirms it paid or failed; a failed one
-- waits for a person to send it again.
-- New enum values are not used anywhere in this file: migrations run in one
-- transaction and Postgres refuses a value added in the same transaction.
alter type payment_status add value 'processing' after 'scheduled';
alter type payment_status add value 'failed';
alter type invoice_status add value 'payment_failed' after 'scheduled';

create type payment_method as enum ('boleto', 'pix', 'ted');

alter table payments
  add column method payment_method,
  add column provider text,
  add column provider_payment_id text,
  add column attempt integer not null default 1 check (attempt >= 1),
  add column submitted_at timestamptz,
  add column failed_at timestamptz,
  add column failure_reason text;

-- A provider id points at exactly one of our payments, whichever tenant it is.
create unique index payments_provider_payment_idx
  on payments (provider, provider_payment_id)
  where provider_payment_id is not null;

-- One row per webhook event we acted on. The unique key is what makes a
-- replayed or redelivered event a no-op.
create table payment_events (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id) on delete cascade,
  payment_id uuid not null references payments (id),
  provider text not null,
  provider_event_id text not null,
  provider_payment_id text not null,
  status text not null check (status in ('processing', 'paid', 'failed')),
  received_at timestamptz not null default now(),
  unique (provider, provider_event_id)
);

create index payment_events_payment_idx on payment_events (payment_id);

alter table payment_events enable row level security;
alter table payment_events force row level security;
create policy tenant_isolation on payment_events
  using (tenant_id = app_tenant_id())
  with check (tenant_id = app_tenant_id());
grant select, insert on payment_events to ap_app;
