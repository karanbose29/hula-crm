#!/bin/sh
# Database roles for the CRM. Runs once when the Postgres volume is first created, and is safe to
# run again later (hula/deploy/crm/dc exec -T postgres sh /docker-entrypoint-initdb.d/10-roles.sh).
#
#   hula_owner  owns every table and runs migrations. Superuser, so row-level security does not
#               apply to it. Never used by the running app.
#   hula_app    the app, WS server and workers. Not superuser, no BYPASSRLS, owns no tables, so
#               every row-level security policy applies. CREATE on the database is only so
#               pg-boss can create and own its own "pgboss" schema.
#   evolution   the WhatsApp gateway, confined to its own "evolution" database.
#
# Passwords come from the container environment through psql's \getenv, so they never appear
# on a command line or in this file.
set -eu

psql -v ON_ERROR_STOP=1 --username hula_owner --dbname hula_crm <<'SQL'
\getenv app_pw APP_DB_PASSWORD
\getenv evo_pw EVOLUTION_DB_PASSWORD

SELECT 'CREATE ROLE hula_app LOGIN'
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'hula_app') \gexec
ALTER ROLE hula_app LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOREPLICATION;
SELECT format('ALTER ROLE hula_app PASSWORD %L', :'app_pw') \gexec

SELECT 'CREATE ROLE evolution LOGIN'
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'evolution') \gexec
ALTER ROLE evolution LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOREPLICATION;
SELECT format('ALTER ROLE evolution PASSWORD %L', :'evo_pw') \gexec

SELECT 'CREATE DATABASE evolution OWNER evolution'
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'evolution') \gexec

REVOKE ALL ON DATABASE hula_crm FROM PUBLIC;
REVOKE ALL ON DATABASE evolution FROM PUBLIC;
GRANT CONNECT, TEMPORARY, CREATE ON DATABASE hula_crm TO hula_app;
GRANT CONNECT ON DATABASE evolution TO evolution;

GRANT USAGE ON SCHEMA public TO hula_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO hula_app;
GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA public TO hula_app;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO hula_app;
ALTER DEFAULT PRIVILEGES FOR ROLE hula_owner IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO hula_app;
ALTER DEFAULT PRIVILEGES FOR ROLE hula_owner IN SCHEMA public
  GRANT USAGE, SELECT, UPDATE ON SEQUENCES TO hula_app;
ALTER DEFAULT PRIVILEGES FOR ROLE hula_owner IN SCHEMA public
  GRANT EXECUTE ON FUNCTIONS TO hula_app;

SELECT rolname, rolsuper, rolbypassrls FROM pg_roles WHERE rolname IN ('hula_app', 'evolution') ORDER BY 1;
SQL
