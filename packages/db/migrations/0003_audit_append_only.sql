-- Revoking privileges is not enough for a superuser connection, so the
-- audit log also refuses updates and deletes at the trigger level.
create function audit_events_immutable() returns trigger
  language plpgsql
  as $$
begin
  raise exception 'audit_events is append-only' using errcode = 'insufficient_privilege';
end
$$;

create trigger audit_events_no_update
  before update or delete on audit_events
  for each row execute function audit_events_immutable();
