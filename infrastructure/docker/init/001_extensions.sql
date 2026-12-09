-- Runs as the POSTGRES_USER (nego), which is a superuser inside the container,
-- so the untrusted earthdistance extension can be created before migrations.
CREATE EXTENSION IF NOT EXISTS cube;
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS earthdistance;
