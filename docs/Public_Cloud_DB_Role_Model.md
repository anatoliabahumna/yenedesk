# Public Cloud Database Role Model

YeneDesk production API traffic uses the `yenedesk_api` PostgreSQL role directly
in `DATABASE_URL`.

## Invariant

`yenedesk_api` must be:

- `LOGIN`
- `NOSUPERUSER`
- `NOBYPASSRLS`
- not the owner of tenant tables
- granted only the table, sequence, schema, and private helper permissions in
  the committed Supabase migrations

Production must not use `postgres`, `service_role`, a table-owner role, a
superuser, a `BYPASSRLS` role, or a `NOLOGIN` role as the app DSN user.

## Create Or Rotate

Run password creation/rotation from a privileged SQL console. Do not commit the
password.

```sql
alter role yenedesk_api
  with login
  password '<new-random-password>'
  nosuperuser
  nocreatedb
  nocreaterole
  nobypassrls;
```

Then update `/opt/yenedesk/shared/backend.env`:

```env
DATABASE_API_ROLE=yenedesk_api
DATABASE_URL=postgresql://yenedesk_api:<new-random-password>@db.<project>.supabase.co:5432/postgres?sslmode=verify-full
```

## Verification

The backend startup and `/api/ready` checks fail closed unless the effective
database role is `yenedesk_api`, the role can log in, it is not superuser, it
does not have `BYPASSRLS`, it does not own tenant tables, and the two-owner RLS
readiness probe isolates `owner-a` from `owner-b`. Startup also rejects
`SECURITY DEFINER` helper functions that read `public.user_secrets` or return
secret ciphertext outside the owner RLS context.

Run:

```bash
sudo BACKEND_ENV_FILE=/opt/yenedesk/shared/backend.env \
  bash deploy/digitalocean/validate-cloud-env.sh

curl --fail https://api.yenedesk.com/api/ready
```

CI also has a required `postgres_live_rls` job. Configure these repository
secrets before treating CI as launch-gating:

- `POSTGRES_RLS_TEST_DATABASE_URL` - app-role `yenedesk_api` DSN for the beta
  database, not `postgres`, a table owner, or a service-role credential.
- `POSTGRES_RLS_TEST_OWNER_A` - UUID of an existing test `auth.users` row.
- `POSTGRES_RLS_TEST_OWNER_B` - UUID of a different existing test
  `auth.users` row.

The job runs `backend/tests/postgres-live-rls.test.js` with
`POSTGRES_RLS_TEST_REQUIRED=1`, so missing credentials fail CI instead of
skipping the isolation proof.
