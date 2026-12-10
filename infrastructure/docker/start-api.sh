#!/usr/bin/env bash
set -euo pipefail

# Start the local PostgreSQL cluster packaged with this image.
service postgresql start

for _ in $(seq 1 60); do
  if pg_isready -h 127.0.0.1 -p 5432 >/dev/null 2>&1; then
    break
  fi
  sleep 1
done

# Create the application role/database idempotently.
runuser -u postgres -- psql -v ON_ERROR_STOP=1 <<'SQL'
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'nego') THEN
    CREATE ROLE nego LOGIN PASSWORD 'nego' CREATEDB;
  END IF;
END
$$;
SQL

if ! runuser -u postgres -- psql -tAc "SELECT 1 FROM pg_database WHERE datname = 'nego'" | grep -q 1; then
  runuser -u postgres -- createdb -O nego nego
fi

# earthdistance must be created by a superuser.
runuser -u postgres -- psql -d nego -v ON_ERROR_STOP=1 -c \
  "CREATE EXTENSION IF NOT EXISTS cube; CREATE EXTENSION IF NOT EXISTS pgcrypto; CREATE EXTENSION IF NOT EXISTS earthdistance;"

cd /app/services/api
MIGRATIONS_DIR=migrations node dist/scripts/migrate.js
node dist/scripts/seed.js --reset

exec node dist/main.js
