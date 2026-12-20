-- Whoever last changed where a supplier gets paid may not approve that
-- supplier's invoices (segregation of duties, see packages/domain approval).
alter table suppliers
  add column bank_details_changed_by uuid references users (id);
