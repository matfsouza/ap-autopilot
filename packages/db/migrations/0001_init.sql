create extension if not exists pgcrypto;

create type user_role as enum ('analyst', 'manager', 'director');

create type invoice_status as enum (
  'received', 'extracted', 'needs_review', 'validated', 'blocked',
  'auto_approved', 'pending_approval', 'approved', 'rejected',
  'scheduled', 'paid', 'reconciled'
);

create type invoice_source as enum ('nfe_xml', 'llm');
create type field_source as enum ('xml', 'llm', 'human');
create type check_severity as enum ('info', 'review', 'block');
create type invoice_decision as enum ('block', 'needs_review', 'auto_approve', 'pending_approval');
create type approval_action as enum ('approve', 'reject');
create type payment_status as enum ('scheduled', 'paid');

create table tenants (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  auto_approve_limit_centavos bigint not null default 0 check (auto_approve_limit_centavos >= 0),
  match_tolerance_bp integer not null default 200 check (match_tolerance_bp between 0 and 10000),
  created_at timestamptz not null default now()
);

create table users (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id) on delete cascade,
  email text not null unique,
  name text not null,
  role user_role not null,
  approval_limit_centavos bigint not null default 0 check (approval_limit_centavos >= 0),
  password_hash text not null,
  slack_user_id text,
  created_at timestamptz not null default now()
);
create index users_tenant_idx on users (tenant_id);

create table refresh_tokens (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id) on delete cascade,
  user_id uuid not null references users (id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);
create index refresh_tokens_user_idx on refresh_tokens (user_id);

create table suppliers (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id) on delete cascade,
  cnpj text not null,
  name text not null,
  email text,
  pix_key text,
  bank_code text,
  bank_agency text,
  bank_account text,
  bank_details_changed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (tenant_id, cnpj)
);

create table purchase_orders (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id) on delete cascade,
  supplier_id uuid not null references suppliers (id),
  number text not null,
  total_centavos bigint not null check (total_centavos >= 0),
  created_by uuid references users (id),
  created_at timestamptz not null default now(),
  unique (tenant_id, number)
);

create table purchase_order_items (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id) on delete cascade,
  purchase_order_id uuid not null references purchase_orders (id) on delete cascade,
  line integer not null check (line > 0),
  description text not null,
  quantity numeric(15, 4) not null check (quantity > 0),
  unit_price_centavos bigint not null check (unit_price_centavos >= 0),
  unique (purchase_order_id, line)
);

create table goods_receipts (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id) on delete cascade,
  purchase_order_id uuid not null references purchase_orders (id) on delete cascade,
  received_at timestamptz not null default now(),
  created_by uuid references users (id)
);

create table goods_receipt_items (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id) on delete cascade,
  goods_receipt_id uuid not null references goods_receipts (id) on delete cascade,
  line integer not null check (line > 0),
  quantity numeric(15, 4) not null check (quantity >= 0),
  unique (goods_receipt_id, line)
);

create table invoices (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id) on delete cascade,
  dedupe_key text not null,
  status invoice_status not null default 'received',
  source invoice_source not null,
  supplier_id uuid references suppliers (id),
  supplier_cnpj text not null default '',
  supplier_name text not null default '',
  number text not null default '',
  series text,
  issue_date date,
  due_date date,
  total_centavos bigint not null default 0 check (total_centavos >= 0),
  chave_acesso text,
  linha_digitavel text,
  pix_key text,
  beneficiary_cnpj text,
  decision invoice_decision,
  purchase_order_id uuid references purchase_orders (id),
  document_key text not null,
  document_sha256 text not null,
  document_mime text not null,
  document_name text not null,
  uploaded_by uuid references users (id),
  workflow_id text not null,
  llm_cost_micro_usd bigint not null default 0 check (llm_cost_micro_usd >= 0),
  received_at timestamptz not null default now(),
  validated_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (tenant_id, dedupe_key)
);
create index invoices_tenant_status_idx on invoices (tenant_id, status);
create index invoices_tenant_received_idx on invoices (tenant_id, received_at desc, id desc);

create table invoice_fields (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id) on delete cascade,
  invoice_id uuid not null references invoices (id) on delete cascade,
  name text not null,
  value jsonb,
  confidence real not null check (confidence between 0 and 1),
  evidence text,
  source field_source not null,
  unique (invoice_id, name)
);

create table invoice_items (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id) on delete cascade,
  invoice_id uuid not null references invoices (id) on delete cascade,
  line integer not null check (line > 0),
  description text not null,
  quantity numeric(15, 4) not null,
  unit_price_centavos bigint not null check (unit_price_centavos >= 0),
  total_centavos bigint not null check (total_centavos >= 0),
  unique (invoice_id, line)
);

create table check_results (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id) on delete cascade,
  invoice_id uuid not null references invoices (id) on delete cascade,
  code text not null,
  passed boolean not null,
  severity check_severity not null,
  reason text not null,
  created_at timestamptz not null default now()
);
create index check_results_invoice_idx on check_results (invoice_id);

create table approvals (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id) on delete cascade,
  invoice_id uuid not null references invoices (id) on delete cascade,
  user_id uuid not null references users (id),
  action approval_action not null,
  comment text,
  created_at timestamptz not null default now(),
  unique (invoice_id, user_id)
);

-- One payment per invoice and one per idempotency key: the database is the
-- last line of defence against paying twice.
create table payments (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id) on delete cascade,
  invoice_id uuid not null unique references invoices (id),
  idempotency_key text not null unique,
  amount_centavos bigint not null check (amount_centavos > 0),
  scheduled_for date not null,
  status payment_status not null default 'scheduled',
  paid_at timestamptz,
  created_at timestamptz not null default now()
);

create table bank_statements (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id) on delete cascade,
  file_name text not null,
  uploaded_by uuid references users (id),
  created_at timestamptz not null default now()
);

create table bank_transactions (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id) on delete cascade,
  bank_statement_id uuid not null references bank_statements (id) on delete cascade,
  fit_id text not null,
  posted_at date not null,
  amount_centavos bigint not null,
  memo text not null default '',
  unique (tenant_id, fit_id)
);

create table reconciliations (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id) on delete cascade,
  payment_id uuid not null unique references payments (id),
  bank_transaction_id uuid not null unique references bank_transactions (id),
  created_at timestamptz not null default now()
);

create table field_corrections (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id) on delete cascade,
  invoice_id uuid not null references invoices (id) on delete cascade,
  field text not null,
  previous_value jsonb,
  corrected_value jsonb,
  previous_confidence real,
  corrected_by uuid not null references users (id),
  created_at timestamptz not null default now()
);
create index field_corrections_tenant_idx on field_corrections (tenant_id, created_at);

create table audit_events (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id) on delete cascade,
  seq bigint not null check (seq > 0),
  invoice_id uuid references invoices (id),
  type text not null,
  actor text not null,
  payload jsonb not null default '{}'::jsonb,
  prev_hash text not null,
  hash text not null,
  occurred_at timestamptz not null,
  unique (tenant_id, seq)
);
create index audit_events_invoice_idx on audit_events (invoice_id, seq);
