#!/usr/bin/env bash
# Backs up the production database to this machine, verifies it, and tells the deploy that a
# restore point exists. Run it before merging a migration: deploy-db-migrations refuses to
# migrate without a fresh one (packages/db/scripts/require-backup.sh).
#
# Needs `fly` and `gh` logins, plus pg_restore at least as new as the server. The dump stays here;
# GitHub only gets its time, schema version and checksum. Keep dumps for at least 30 days.
set -euo pipefail
umask 077

backup_dir="${HOMINEM_BACKUP_DIR:-$HOME/.hominem/backups/prod}"
app="${FLY_DB_APP_NAME:-$(gh variable get FLY_DB_APP_NAME --env Production)}"

# Runs on the database machine, so the password never leaves it.
on_database() {
    fly ssh console -a "$app" -q -C "sh -c '$1'"
}

# These variables expand on the database machine.
# shellcheck disable=SC2016
version="$(on_database 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Atc "select max(version_id) from goose_db_version where is_applied"' | tr -d '[:space:]')"
[[ "$version" =~ ^[0-9]+$ ]] || { echo 'error: could not read the production schema version' >&2; exit 1; }

mkdir -p "$backup_dir"
chmod 700 "$backup_dir"
taken_at="$(date +%s)"
name="hominem-prod-$(date -u +%Y%m%dT%H%M%SZ)-at-$version.dump"
partial="$backup_dir/$name.partial"
trap 'rm -f "$partial"' EXIT

echo "Dumping production at schema $version..."
# These variables expand on the database machine.
# shellcheck disable=SC2016
on_database 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --format=custom --no-owner --no-privileges' >"$partial"

echo 'Verifying the dump...'
pg_restore --list "$partial" >"$backup_dir/$name.list"
grep -q 'TABLE DATA' "$backup_dir/$name.list" || { echo 'error: the dump holds no table data' >&2; exit 1; }
# Reading the whole archive catches a truncated one, which --list alone can miss.
pg_restore -f /dev/null "$partial"

mv "$partial" "$backup_dir/$name"
(cd "$backup_dir" && shasum -a 256 "$name" >"$name.sha256")
checksum="$(cut -d' ' -f1 "$backup_dir/$name.sha256")"

echo 'Taking a volume snapshot...'
volume="$(fly volumes list -a "$app" --json |
    jq -er '[.[] | select(.attached_machine_id)] | if length == 1 then .[0].id else empty end')"
fly volumes snapshots create "$volume" -a "$app"

gh variable set PRODUCTION_BACKUP --env Production --body "$(jq -cn \
    --argjson takenAt "$taken_at" --argjson schemaVersion "$version" --arg sha256 "$checksum" \
    '{takenAt: $takenAt, schemaVersion: $schemaVersion, sha256: $sha256}')"

echo "Backup verified: $backup_dir/$name"
echo 'The next migration deploy accepts it for 2 hours.'
