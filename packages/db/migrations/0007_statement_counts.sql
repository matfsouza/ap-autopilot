-- Kept on the statement so the import history does not have to recompute
-- the match for every file ever uploaded.
alter table bank_statements
  add column matched_count integer not null default 0 check (matched_count >= 0),
  add column unmatched_count integer not null default 0 check (unmatched_count >= 0),
  add column ambiguous_count integer not null default 0 check (ambiguous_count >= 0),
  add column skipped_count integer not null default 0 check (skipped_count >= 0);

create index bank_statements_tenant_created_idx on bank_statements (tenant_id, created_at desc);
