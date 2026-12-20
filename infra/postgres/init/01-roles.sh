#!/bin/sh
# Runs once, when the data volume is empty. The superuser stays for
# maintenance only: the app and Temporal get their own roles.
#
# ap owns the app database. BYPASSRLS is for the cross-tenant paths
# (login, migrations); tenant work still runs as ap_app under RLS.
# CREATEROLE lets migration 0002 run its idempotent "create role ap_app".
set -eu

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname postgres \
  -v ap_password="$AP_DB_PASSWORD" \
  -v temporal_password="$TEMPORAL_DB_PASSWORD" <<'SQL'
create role ap login createrole bypassrls password :'ap_password';
create role ap_app nologin;
grant ap_app to ap;
create database ap_autopilot owner ap;
revoke all on database ap_autopilot from public;

create role temporal login createdb password :'temporal_password';
SQL
