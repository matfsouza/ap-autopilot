-- Every writer (API, worker, a manual fix in psql) changes status through this
-- table, so the trigger is the one place that cannot miss an update. NOTIFY is
-- delivered on commit, so listeners never see a status that was rolled back.
create function notify_invoice_status() returns trigger
language plpgsql as $$
begin
  perform pg_notify(
    'invoice_status',
    json_build_object(
      'tenantId', new.tenant_id,
      'id', new.id,
      'status', new.status,
      'at', now()
    )::text
  );
  return null;
end;
$$;

create trigger invoices_status_inserted
  after insert on invoices
  for each row execute function notify_invoice_status();

create trigger invoices_status_changed
  after update of status on invoices
  for each row
  when (old.status is distinct from new.status)
  execute function notify_invoice_status();
