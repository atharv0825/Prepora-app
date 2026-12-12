#!/usr/bin/env bash
# M12-B4: monthly restore test. Proves a production backup can actually be restored.
#
# Downloads the newest nightly backup from the private R2 bucket prepora-backups, decrypts it with
# your age PRIVATE key (kept on your machine, never in GitHub), restores it into a throwaway
# Postgres 17 container, and prints row counts of the tables that matter. Nothing touches
# production. The container is removed at the end.
#
# Needs: docker, age, aws CLI. Credentials typed into the shell, never saved:
#   R2_ACCOUNT_ID=… AWS_ACCESS_KEY_ID=… AWS_SECRET_ACCESS_KEY=… \
#   AGE_IDENTITY=~/.config/prepora/backup-key.txt bash scripts/restore-backup.sh [nightly/2026-12-11.dump.age]
#
# Supabase-only objects (extensions such as pg_cron and vault, its own roles) don't exist in plain
# Postgres, so pg_restore reports errors for them; the test passes when the data tables load.
set -euo pipefail

: "${R2_ACCOUNT_ID:?set R2_ACCOUNT_ID}" "${AWS_ACCESS_KEY_ID:?set AWS_ACCESS_KEY_ID}" "${AWS_SECRET_ACCESS_KEY:?set AWS_SECRET_ACCESS_KEY}" "${AGE_IDENTITY:?set AGE_IDENTITY (your age private key file)}"
export AWS_DEFAULT_REGION=auto
endpoint="https://$R2_ACCOUNT_ID.r2.cloudflarestorage.com"
bucket=prepora-backups
key=${1:-$(aws s3api list-objects-v2 --bucket "$bucket" --prefix nightly/ --endpoint-url "$endpoint" --query 'Contents[].Key' --output text | tr '\t' '\n' | sort | tail -1)}
[ -n "$key" ] && [ "$key" != "None" ] || { echo "No backups found."; exit 1; }

work=$(mktemp -d)
container=prepora-restore-test-$$
cleanup() { docker rm -f "$container" >/dev/null 2>&1 || true; rm -rf "$work"; }
trap cleanup EXIT

echo "Backup: $key"
aws s3 cp "s3://$bucket/$key" "$work/backup.dump.age" --endpoint-url "$endpoint" --only-show-errors
age -d -i "$AGE_IDENTITY" -o "$work/backup.dump" "$work/backup.dump.age"

docker run -d --name "$container" -e POSTGRES_PASSWORD=restore-test postgres:17 >/dev/null
until docker exec "$container" pg_isready -U postgres >/dev/null 2>&1; do sleep 1; done
# Roles the dump's policies and grants mention, so more of it restores cleanly.
docker exec "$container" psql -U postgres -qc "create role anon; create role authenticated; create role service_role; create role supabase_admin; create role supabase_auth_admin; create role supabase_storage_admin;" >/dev/null
docker cp "$work/backup.dump" "$container:/backup.dump"
docker exec "$container" pg_restore -U postgres -d postgres --no-owner --no-privileges /backup.dump 2>"$work/restore.log" || true
echo "pg_restore reported $(grep -c 'error:' "$work/restore.log" || true) errors (Supabase-only objects are expected); full log kept until exit."

counts=$(docker exec "$container" psql -U postgres -At -F ' ' -c "
  select 'auth.users', count(*) from auth.users union all
  select 'profiles', count(*) from public.profiles union all
  select 'orders', count(*) from public.billing_checkouts union all
  select 'credit_ledger', count(*) from public.credit_ledger union all
  select 'writing_submissions', count(*) from public.writing_submissions union all
  select 'reading_tests', count(*) from public.reading_tests union all
  select 'listening_tests', count(*) from public.listening_tests")
echo "$counts"
users=$(echo "$counts" | awk '$1=="auth.users"{print $2}')
profiles=$(echo "$counts" | awk '$1=="profiles"{print $2}')
if [ "${users:-0}" -gt 0 ] && [ "${profiles:-0}" -gt 0 ]; then
  echo "Restore test passed: $key restores with its users and data."
else
  echo "Restore test FAILED: no users or profiles came back. See the errors above."; exit 1
fi
