-- The domain chain numbers events from 0, like array indexes.
alter table audit_events drop constraint audit_events_seq_check;
alter table audit_events add constraint audit_events_seq_check check (seq >= 0);
