#!/usr/bin/env bash
# Fails when migrations are pending and no fresh, matching backup is on record. BACKUP_RECORD is
# what scripts/backup-production.sh leaves behind after verifying a dump.
set -euo pipefail

max_age_seconds=7200
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"

[[ -n "${DATABASE_URL:-}" ]] || { echo 'error: DATABASE_URL must be set' >&2; exit 1; }

status="$(just --justfile "$root/justfile" db status 2>&1)" || { printf '%s\n' "$status" >&2; exit 1; }
if ! grep -qE 'Pending +-- ' <<<"$status"; then
    echo 'No pending migrations, so no backup is needed.'
    exit 0
fi

refuse() {
    echo "error: $1" >&2
    echo 'Run scripts/backup-production.sh, then re-run this deploy.' >&2
    exit 1
}

field() {
    jq -er ".$1 | select(type == \"number\") | floor" <<<"${BACKUP_RECORD:-}" 2>/dev/null
}

taken_at="$(field takenAt)" || refuse 'migrations are pending and there is no backup on record'
backed_up="$(field schemaVersion)" || refuse 'the backup record has no schema version'
current="$(psql "$DATABASE_URL" -X -Atc 'select max(version_id) from goose_db_version where is_applied')"

[[ "$backed_up" == "$current" ]] ||
    refuse "the backup is of schema $backed_up, but the database is at $current"
age=$(($(date +%s) - taken_at))
((age >= 0 && age <= max_age_seconds)) ||
    refuse "the backup is $((age / 60)) minutes old; the limit is $((max_age_seconds / 60))"

echo "Backup from $((age / 60)) minutes ago covers schema $current."
