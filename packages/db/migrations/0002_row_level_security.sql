-- The API runs tenant work as ap_app inside a transaction that sets
-- app.tenant_id. RLS is forced so even the table owner cannot skip it
-- once it assumes that role.
-- Roles are cluster-wide, so several databases migrating at once (tests)
-- can race to create it.
do $$
begin
  create role ap_app nologin;
exception
  when duplicate_object or unique_violation then null;
end
$$;

create function app_tenant_id() returns uuid
  language sql stable
  as $$ select nullif(current_setting('app.tenant_id', true), '')::uuid $$;

grant usage on schema public to ap_app;
grant execute on function app_tenant_id() to ap_app;

alter table tenants enable row level security;
alter table tenants force row level security;
create policy tenant_isolation on tenants
  using (id = app_tenant_id())
  with check (id = app_tenant_id());
grant select, update on tenants to ap_app;

do $$
declare
  t text;
begin
  foreach t in array array[
    'users', 'refresh_tokens', 'suppliers', 'purchase_orders', 'purchase_order_items',
    'goods_receipts', 'goods_receipt_items', 'invoices', 'invoice_fields', 'invoice_items',
    'check_results', 'approvals', 'payments', 'bank_statements', 'bank_transactions',
    'reconciliations', 'field_corrections', 'audit_events'
  ]
  loop
    execute format('alter table %I enable row level security', t);
    execute format('alter table %I force row level security', t);
    execute format(
      'create policy tenant_isolation on %I using (tenant_id = app_tenant_id()) with check (tenant_id = app_tenant_id())',
      t
    );
    execute format('grant select, insert, update, delete on %I to ap_app', t);
  end loop;
end
$$;

revoke update, delete on audit_events from ap_app;
