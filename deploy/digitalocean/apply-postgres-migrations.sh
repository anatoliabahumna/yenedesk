#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../.." && pwd)"
MIGRATIONS_DIR="${MIGRATIONS_DIR:-${REPO_ROOT}/supabase/migrations}"
BACKEND_ENV_FILE="${BACKEND_ENV_FILE:-${1:-/opt/yenedesk/shared/backend.env}}"
MIGRATION_ENV_FILE="${MIGRATION_ENV_FILE:-/opt/yenedesk/shared/migration.env}"

fail() {
  echo "fail - $*" >&2
  exit 1
}

env_value_from_file() {
  local file="$1"
  local key="$2"
  if [[ ! -f "$file" ]]; then
    return 0
  fi
  awk -F= -v key="$key" '
    $0 !~ /^[[:space:]]*#/ && $1 == key {
      sub(/^[^=]*=/, "")
      gsub(/^[[:space:]]+|[[:space:]]+$/, "")
      gsub(/^"|"$/, "")
      gsub(/^'\''|'\''$/, "")
      print
      exit
    }
  ' "$file"
}

backend_env_value() {
  env_value_from_file "$BACKEND_ENV_FILE" "$1"
}

migration_env_value() {
  env_value_from_file "$MIGRATION_ENV_FILE" "$1"
}

url_username() {
  node -e "try { console.log(decodeURIComponent(new URL(process.argv[1]).username || '')) } catch { process.exit(1) }" "$1"
}

data_backend="$(backend_env_value DATA_BACKEND | tr '[:upper:]' '[:lower:]')"
database_url="$(backend_env_value DATABASE_URL)"

if [[ "$data_backend" != "postgres" && "$data_backend" != "supabase" && -z "$database_url" ]]; then
  echo "Skipping Postgres migrations for non-Postgres data backend."
  exit 0
fi

if [[ ! -d "$MIGRATIONS_DIR" ]]; then
  fail "migrations directory does not exist: ${MIGRATIONS_DIR}"
fi

if ! command -v psql >/dev/null 2>&1; then
  fail "psql is required to apply Postgres migrations"
fi

migration_database_url="${MIGRATION_DATABASE_URL:-}"
if [[ -z "$migration_database_url" && -f "$MIGRATION_ENV_FILE" ]]; then
  migration_database_url="$(migration_env_value MIGRATION_DATABASE_URL)"
fi
if [[ -z "$migration_database_url" ]]; then
  fail "MIGRATION_DATABASE_URL is required for Postgres/Supabase migrations; store it in ${MIGRATION_ENV_FILE} or pass it in the deploy environment"
fi

api_role="$(backend_env_value DATABASE_API_ROLE)"
api_role="${api_role:-yenedesk_api}"
migration_user="$(url_username "$migration_database_url")" || fail "MIGRATION_DATABASE_URL is not a valid database URL"

if [[ -z "$migration_user" ]]; then
  fail "MIGRATION_DATABASE_URL must include a database user"
fi
if [[ "$migration_user" == "$api_role" || "$migration_user" == "${api_role}."* ]]; then
  fail "MIGRATION_DATABASE_URL must not use the application role ${api_role}"
fi
if [[ "$migration_user" == "service_role" || "$migration_user" == "service_role."* ]]; then
  fail "MIGRATION_DATABASE_URL must be a Postgres database URL, not a Supabase service-role API key identity"
fi

psql "$migration_database_url" -v ON_ERROR_STOP=1 -v api_role="$api_role" <<'SQL'
create schema if not exists yenedesk_migrations;
create table if not exists yenedesk_migrations.schema_migrations (
  version text primary key,
  name text not null,
  applied_at timestamptz not null default now()
);
grant usage on schema yenedesk_migrations to :"api_role";
grant select on yenedesk_migrations.schema_migrations to :"api_role";
SQL

shopt -s nullglob
migration_files=("${MIGRATIONS_DIR}"/*.sql)
if [[ ${#migration_files[@]} -eq 0 ]]; then
  fail "no migration SQL files found in ${MIGRATIONS_DIR}"
fi

applied_count=0
skipped_count=0
for migration_file in "${migration_files[@]}"; do
  migration_name="$(basename "$migration_file")"
  migration_version="${migration_name%.sql}"
  already_applied="$(
    psql "$migration_database_url" -AtX -v ON_ERROR_STOP=1 \
      -v migration_version="$migration_version" \
      -c "select 1 from yenedesk_migrations.schema_migrations where version = :'migration_version' limit 1"
  )"

  if [[ "$already_applied" == "1" ]]; then
    echo "ok - migration already applied: ${migration_version}"
    skipped_count=$((skipped_count + 1))
    continue
  fi

  echo "Applying migration: ${migration_version}"
  psql "$migration_database_url" --single-transaction -v ON_ERROR_STOP=1 \
    -v migration_version="$migration_version" \
    -v migration_name="$migration_name" \
    -f "$migration_file" \
    -c "insert into yenedesk_migrations.schema_migrations(version, name) values (:'migration_version', :'migration_name')"
  applied_count=$((applied_count + 1))
done

echo "Postgres migrations complete: ${applied_count} applied, ${skipped_count} already applied."
