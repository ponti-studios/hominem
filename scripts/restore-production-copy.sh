#!/usr/bin/env bash
# Puts a copy of your production data in a LOCAL database, so you can run the dev stack on real data.
#
#   scripts/restore-production-copy.sh            restore the newest backup in ~/.hominem/backups/prod
#   scripts/restore-production-copy.sh --fresh    take a new verified production backup first
#   scripts/restore-production-copy.sh --backup F restore this dump file
#
# The copy is the database `hominem_prod_copy` next to your dev database. Your dev database is not
# touched. Production is only read, and only when you pass --fresh.
#
# The dump holds real data, so the copy is scrubbed: every sign-in secret is deleted (sessions, signing
# keys, provider and OAuth tokens, passwords, passkeys, MCP tokens, API key hashes) and every email and
# name is replaced, so nothing in the copy can sign in as you anywhere. The data owner becomes
# prodcopy@test.hominem.dev, which the local sign-in helpers accept.
#
# Run the stack on it by putting DATABASE_URL in front of the command (a shell value wins over .env):
#   DATABASE_URL=<printed URL> pnpm dev
set -euo pipefail
umask 077

repo="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# shellcheck source=/dev/null
source "$repo/.agents/skills/hominem-auth-e2e/lib.sh"

fresh=0
dump=""
while [[ $# -gt 0 ]]; do
    case "$1" in
    --fresh) fresh=1 ;;
    --backup) dump="${2:?--backup needs a file}"; shift ;;
    *) echo "unknown option: $1" >&2; exit 1 ;;
    esac
    shift
done

admin_url="$(hominem_db_url)"
case "$admin_url" in
*@localhost:* | *@127.0.0.1:*) ;;
*) echo 'refusing: the database URL is not local' >&2; exit 1 ;;
esac
name=hominem_prod_copy
copy_url="${admin_url%/*}/$name"
owner_email=prodcopy@test.hominem.dev

quiet() { grep -v 'collation\|HINT\|DETAIL' || true; }
sql() { psql "$copy_url" -v ON_ERROR_STOP=1 -Atq "$@" 2> >(quiet >&2); }

if [[ "$fresh" == 1 ]]; then
    "$repo/scripts/backup-production.sh"
fi
if [[ -z "$dump" ]]; then
    # The names are our own timestamped dumps, so plain ls is safe here.
    # shellcheck disable=SC2012
    dump="$(ls -t "${HOMINEM_BACKUP_DIR:-$HOME/.hominem/backups/prod}"/*.dump 2>/dev/null | head -1 || true)"
fi
[[ -f "$dump" ]] || { echo 'no production backup found: run with --fresh' >&2; exit 1; }
echo "Restoring $(basename "$dump") into $name..."

psql "$admin_url" -Atqc "drop database if exists $name" 2> >(quiet >&2)
# template0, because template1's collation can differ from the one the dump was made with.
psql "$admin_url" -Atqc "create database $name template template0" 2> >(quiet >&2)
pg_restore --no-owner --no-privileges -d "$copy_url" "$dump" 2> >(quiet >&2) || true

# The user who owns the most transactions is you. Everyone else is anonymised the same way.
sql <<SQL
begin;

-- Secrets first, so a failure later never leaves a usable one behind.
do \$\$
declare t text;
begin
  foreach t in array array[
    'public."session"', 'public."account"', 'public."jwks"', 'public."passkey"', 'public."verification"',
    'public."oauthAccessToken"', 'public."oauthRefreshToken"', 'public."oauthConsent"',
    'public."oauthAccessToken_legacy_20260817"', 'public."oauthApplication_legacy_20260817"',
    'app.mcp_tokens', 'app.provider_credentials', 'app.messaging_link_codes'
  ] loop
    if to_regclass(t) is not null then execute 'truncate ' || t || ' cascade'; end if;
  end loop;
end \$\$;

-- Client secrets stay out too; clients can register again.
do \$\$
begin
  if to_regclass('public."oauthClient"') is not null then
    execute 'delete from public."oauthClient"';
  end if;
end \$\$;

with owner as (
  select u.id from public."user" u
  order by (select count(*) from app.finance_transactions t where t.user_id = u.id) desc, u."createdAt" asc
  limit 1
), ranked as (
  select u.id, row_number() over (order by u."createdAt") n, (u.id in (select id from owner)) is_owner
  from public."user" u
)
update public."user" u
set email = case when r.is_owner then '$owner_email' else 'user-' || r.n || '@test.hominem.dev' end,
    name = case when r.is_owner then 'Prod copy' else 'User ' || r.n end,
    "emailVerified" = true
from ranked r where r.id = u.id;

commit;
SQL

echo 'Applying any migrations newer than the backup...'
(cd "$repo" && DATABASE_URL="$copy_url" just db migrate 2>&1 | tail -3) || true

users="$(sql -c 'select count(*) from public."user"')"
secrets="$(sql -c "select (select count(*) from public.\"session\") + (select count(*) from public.\"account\") + (select count(*) from public.\"jwks\")")"
rows="$(sql -c "select count(*) from app.finance_transactions t join public.\"user\" u on u.id = t.user_id where u.email = '$owner_email'")"
echo
echo "Done. $users users, $rows transactions for $owner_email, $secrets sign-in secrets left (must be 0)."
[[ "$secrets" == 0 ]] || { echo 'error: secrets are still in the copy' >&2; exit 1; }
echo
echo 'Run the dev stack on it:'
echo "  DATABASE_URL='$copy_url' pnpm dev"
echo "Sign in as $owner_email with the local helpers (hominem-auth-e2e)."
echo 'Back to normal: run pnpm dev without DATABASE_URL.'
