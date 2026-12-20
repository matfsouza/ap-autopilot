-- business_key is the semantic dedupe key (NF-e chave or cnpj:number:series:amount).
-- For PDFs it is only known after extraction, so it cannot be the unique
-- upload key; the duplicate check looks it up instead.
alter table invoices add column business_key text;
create index invoices_business_key_idx on invoices (tenant_id, business_key) where business_key is not null;

alter table purchase_order_items add column code text not null default '';
alter table invoice_items add column code text not null default '';

alter table tenants
  add column manager_limit_centavos bigint not null default 5000000 check (manager_limit_centavos >= 0),
  add column director_limit_centavos bigint check (director_limit_centavos >= 0),
  add column dual_approval_above_centavos bigint check (dual_approval_above_centavos >= 0);
