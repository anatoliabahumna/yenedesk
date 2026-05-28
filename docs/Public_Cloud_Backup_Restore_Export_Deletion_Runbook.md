# Public Cloud Backup, Restore, Export, and Deletion Runbook

## Scope

This runbook covers the public-cloud beta app data stored in Supabase Postgres
and accessed by the Express backend with the `yenedesk_api` role. It does not
cover legacy local SQLite backups except as pre-migration archive material.

The backend runtime must not use Supabase service-role credentials. Authenticated
user export and app-data deletion are handled by owner-scoped API routes. App-data
deletion writes a `deleted_accounts` tombstone so existing Supabase access tokens
for that user ID are rejected by the app immediately. Deleting or suspending the
Supabase Auth user remains an operator action.

## Backup Tier and Recovery Targets

- Required beta database tier: Supabase Pro with daily backups enabled before
  inviting external beta users.
- Backup retention: the active Supabase project retention shown in the Supabase
  dashboard for the project. Record the exact retention window in the incident or
  drill ticket before starting a restore.
- RPO target: 24 hours with daily backups. If the product needs lower data-loss
  tolerance, enable Supabase PITR and update this runbook before launch.
- RTO target: 4 hours for beta after the restore owner starts the procedure,
  excluding DNS/provider incidents and app-level data validation time.
- Restore owner: the Supabase organization Owner or designated production
  database operator. The app server operator can validate readiness but must not
  restore production data without the restore owner.
- Escalation path: restore owner, Supabase project owner, DigitalOcean operator,
  then Cloudflare operator if ingress changes are needed after restore.

Supabase Free may be used only for disposable development or staging projects
where backup download and production recovery limits are explicitly accepted.

## Logical User Export

The authenticated export endpoint is:

```bash
curl -fsS \
  -H "Authorization: Bearer ${SUPABASE_ACCESS_TOKEN}" \
  "https://api.yenedesk.com/api/export" \
  -o "yenedesk-export-$(date -u +%Y%m%dT%H%M%SZ).json"
```

The export is owner-scoped by authenticated Supabase user ID and includes notes,
tasks, settings, finance, fitness, meals, Telegram binding metadata, AI history,
message ingestions, and derived note embedding metadata. `user_secrets` are
exported as namespace/timestamp metadata only; plaintext BYOK values and encrypted
ciphertext are not exported.

Verification:

```bash
jq -r '.owner_id, .format, (.data.user_secrets[]?.namespace // empty)' yenedesk-export-*.json
jq '.data.notes | length' yenedesk-export-*.json
```

Do not create logical exports with service-role credentials for routine user
requests. Use a confirmed user access token for the requesting account.

## Account App-Data Deletion

The authenticated app-data deletion endpoint is:

```bash
curl -fsS -X DELETE \
  -H "Authorization: Bearer ${SUPABASE_ACCESS_TOKEN}" \
  -H "Content-Type: application/json" \
  --data '{"confirm":"DELETE"}' \
  "https://api.yenedesk.com/api/account"
```

The route deletes owner-scoped app rows, including encrypted `user_secrets`,
Telegram bindings and bind codes, AI calls/conversations/messages, message
ingestions, notes, note revisions, note tag rows, note embedding metadata, tasks,
finance data, fitness workouts, meal data, settings, and profile rows.

After app-data deletion, the app rejects subsequent API requests for that
Supabase user ID with `410 Gone`. The restore owner or Supabase project owner
must still delete or suspend the Supabase Auth user in the Supabase dashboard or
with an operator tool that is not part of the app runtime.

Legal retention exceptions: none are currently represented in the app schema.
Deleted data may remain in database backups until the configured backup retention
window expires. If billing, audit, abuse, or legal-hold data is added later, update
this section before enabling account deletion for those rows.

## Staging Restore Drill

Run this drill before public-cloud beta and after any backup/restore process
change.

1. Create a staging Supabase project or select the documented staging project.
2. Restore the latest production-like backup into staging using the Supabase
   dashboard restore flow or PITR flow approved for the active backup tier.
3. Apply pending migrations from this repo to staging:

```bash
cd deploy/digitalocean
bash apply-postgres-migrations.sh /private/tmp/yenedesk-staging-backend.env
```

4. Point a staging backend at the restored database with `DATABASE_API_ROLE`
   set to `yenedesk_api`.
5. Verify readiness and RLS:

```bash
curl -fsS https://staging-api.yenedesk.com/api/ready | jq .
```

6. Use two confirmed staging users to verify:
   - user A can export their data;
   - user B cannot see user A rows;
   - app-data deletion for a disposable user removes `user_secrets` and related
     rows;
   - the backend never requires a service-role key.
7. Record drill date, backup source, restore target, RPO/RTO observed, validation
   output, and any corrective actions in the launch tracking issue.

## Production Restore Procedure

1. Declare an incident and assign the restore owner.
2. Freeze deploys and capture current project facts: Supabase project ID,
   migration version, backend image/commit, and Cloudflare/DigitalOcean ingress
   state.
3. Decide restore target:
   - Prefer restore to a new Supabase project for destructive or uncertain
     incidents.
   - Restore in place only when the restore owner explicitly accepts downtime and
     rollback risk.
4. Restore through the Supabase dashboard or approved Supabase PITR flow.
5. Reapply repo migrations if the restored snapshot predates the current schema.
6. Rotate any credentials that may have been exposed during the incident.
7. Start backend against the restored database and require `/api/ready` to pass.
8. Run user-scoped smoke checks with confirmed test accounts.
9. Reopen traffic only after RLS/readiness and app smoke checks pass.

## Logical Operator Export

For investigation or migration work that needs a database-level logical export,
use a least-privileged operational DSN outside the app runtime. Store dumps only
under operator-controlled encrypted storage, not in this repository.

```bash
pg_dump "$DATABASE_URL" \
  --format=custom \
  --no-owner \
  --no-acl \
  --file="/private/tmp/yenedesk-logical-$(date -u +%Y%m%dT%H%M%SZ).dump"
```

Never include service-role keys, database passwords, BYOK plaintext, or dump file
paths containing secrets in commits, runbooks, or final reports.
