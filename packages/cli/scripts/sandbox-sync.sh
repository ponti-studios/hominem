#!/usr/bin/env bash
# Proves bank sync end to end: this checkout's CLI -> your running local API -> your local database,
# with Plaid's sandbox bank and a throwaway Hominem user that's deleted afterwards.
#
# Needs `pnpm dev` running, and PLAID_CLIENT_ID plus the *sandbox* PLAID_SECRET, taken from the
# environment, else ~/.hominem-local/env, else ~/.hominem/env. It never prints them.
set -euo pipefail
umask 077

repo=$(cd "$(dirname "$0")/../../.." && pwd)
for tool in curl jq psql expect node bun; do
  command -v "$tool" >/dev/null || { echo "error: $tool is not installed" >&2; exit 1; }
done

# Not HOMINEM_API_URL: that's often set to something else in a shell. Same override as install-profiles.
export HOMINEM_API_URL="${HOMINEM_LOCAL_API_URL:-$(cd "$repo" && pnpm exec portless get api)}"
if [[ -f "$HOME/.portless/ca.pem" ]]; then
  export CURL_CA_BUNDLE="$HOME/.portless/ca.pem" NODE_EXTRA_CA_CERTS="$HOME/.portless/ca.pem"
fi
# shellcheck source=/dev/null
source "$repo/.agents/skills/hominem-auth-e2e/lib.sh"
hominem_require_local_api
curl -sSf -m 10 -o /dev/null "$HOMINEM_API_URL/api/status" ||
  { echo "error: no API at $HOMINEM_API_URL. Start it with pnpm dev." >&2; exit 1; }

saved() { # KEY file
  [[ -f "$2" ]] && sed -nE "s/^(export )?$1=//p" "$2" | tail -1 | tr -d "\"' \r" || true
}
for key in PLAID_CLIENT_ID PLAID_SECRET; do
  for file in "$HOME/.hominem-local/env" "$HOME/.hominem/env"; do
    [[ -n "${!key:-}" ]] || printf -v "$key" '%s' "$(saved "$key" "$file")"
  done
  [[ -n "${!key:-}" ]] || { echo "error: $key is not set" >&2; exit 1; }
  export "${key?}"
done

work=$(mktemp -d)
email="sync-sandbox-$$@test.hominem.dev"
user_id=
auth_pid=
database=$(hominem_db_url)
query() { psql "$database" -v ON_ERROR_STOP=1 -Atc "$1"; }
cleanup() {
  [[ -z "$auth_pid" ]] || kill "$auth_pid" 2>/dev/null || true
  if [[ -n "$user_id" ]]; then
    for table in oauthAccessToken oauthRefreshToken oauthConsent; do
      query "delete from \"$table\" where \"userId\"='$user_id'" >/dev/null
    done
    hominem_delete_user "$email" && echo "Removed the throwaway user."
  fi
  rm -rf "$work"
}
trap cleanup EXIT
fail() { echo "FAILED: $1" >&2; exit 1; }

# Built apart from your own copy, and without .env autoload, so no folder's settings leak in.
binary="$work/hominem"
(cd "$repo/packages/cli" && bun build --compile --no-compile-autoload-dotenv --loader .py:text \
  src/index.ts --outfile "$binary" >"$work/build.log" 2>&1) ||
  { tail -20 "$work/build.log" >&2; fail "the CLI did not build"; }
# A stand-in for the browser: the CLI's pages are driven below instead.
mkdir -p "$work/bin" "$work/home"
printf '#!/bin/sh\nexit 0\n' >"$work/bin/open"
chmod +x "$work/bin/open"
printf 'PLAID_CLIENT_ID=%s\nPLAID_SECRET=%s\nPLAID_ENV=sandbox\n' \
  "$PLAID_CLIENT_ID" "$PLAID_SECRET" >"$work/home/env"
clean_env=(env -i PATH="$work/bin:$PATH" HOME="$HOME" TERM=xterm HOMINEM_HOME="$work/home"
  HOMINEM_AGENT_DB="$work/home/agent.db" HOMINEM_API_URL="$HOMINEM_API_URL"
  NODE_EXTRA_CA_CERTS="${NODE_EXTRA_CA_CERTS:-}")
cli() { "${clean_env[@]}" "$binary" "$@"; }
wait_for_line() { # pattern file
  local _
  for _ in $(seq 1 40); do
    grep -m1 -o "$1" "$2" && return 0
    sleep 1
  done
  tail -5 "$2" >&2
  return 1
}

user_id=$(hominem_signup "$email" | tail -1)
jar=$(hominem_cookiejar_for "$email")
cli auth >"$work/auth.log" 2>&1 &
auth_pid=$!
url=$(wait_for_line 'http[^ ]*oauth2/authorize[^ ]*' "$work/auth.log") || fail "sign-in did not start"
curl -sS -b "$jar" -c "$jar" -D "$work/headers" -o /dev/null "$url"
consent=$(sed -n 's/^[Ll]ocation: [^?]*?//p' "$work/headers" | tr -d '\r')
callback=$(curl -sS -b "$jar" -c "$jar" -o /dev/null -w '%{redirect_url}' \
  -H "origin: $HOMINEM_API_URL" --data-urlencode "oauth_query=$consent" -d accept=true \
  "$HOMINEM_API_URL/consent/decision")
[[ "$callback" == http://127.0.0.1:* ]] || fail "consent did not return to the CLI"
curl -sS -o /dev/null "$callback"
wait "$auth_pid" || fail "sign-in did not finish"
auth_pid=
echo "Signed in as a throwaway user."

cli plaid auth >"$work/plaid.log" 2>&1 &
auth_pid=$!
page=$(wait_for_line '^http://127.0.0.1:[0-9]*/' "$work/plaid.log") || fail "Plaid Link did not start"
# The keys go to curl on stdin, so they never show up in the process list.
public_token=$(jq -n '{client_id: env.PLAID_CLIENT_ID, secret: env.PLAID_SECRET,
    institution_id: "ins_109508", initial_products: ["transactions"],
    options: {transactions: {days_requested: 730}}}' |
  curl -sS -H 'content-type: application/json' -d @- \
    https://sandbox.plaid.com/sandbox/public_token/create | jq -r '.public_token // empty')
[[ -n "$public_token" ]] || fail "Plaid refused the sandbox keys"
jq -n --arg token "$public_token" '{publicToken: $token}' |
  curl -sSf -o /dev/null -H 'content-type: application/json' -d @- "${page}exchange" ||
  fail "the bank could not be connected"
wait "$auth_pid" || fail "plaid auth did not finish"
auth_pid=
echo "Connected Plaid's test bank."

# Takes every default: all suggested bank accounts, each as a new Hominem account.
cat >"$work/link.exp" <<'EXPECT'
set timeout 120
spawn -noecho [lindex $argv 0] finance link
expect "Which bank accounts"
sleep 1
send "\r"
while {1} {
  expect {
    "Which Hominem account is" { sleep 0.4; send "\r" }
    -re "Save (this link|these links)\\?" { sleep 0.4; send "y\r"; break }
    timeout { exit 1 }
    eof { exit 1 }
  }
}
expect eof
catch wait result
exit [lindex $result 3]
EXPECT
"${clean_env[@]}" expect "$work/link.exp" "$binary" >"$work/link.log" 2>&1 ||
  { tail -20 "$work/link.log" >&2; fail "finance link did not finish"; }
echo "Linked the bank's accounts."

sync() { # name
  cli finance sync >"$work/$1.json" 2>"$work/$1.err" ||
    { cat "$work/$1.json" "$work/$1.err" >&2; fail "the $1 sync failed"; }
}
# Plaid loads a new bank's history in the background, so the first sync may take a few goes.
added=0
since=
for attempt in $(seq 1 12); do
  sync first
  added=$((added + $(jq .added "$work/first.json")))
  # Only a run before any checkpoint starts at the beginning of the history.
  since=${since:-$(jq -r .windows.plaid_since "$work/first.json")}
  jq -e '.warnings | any(test("still loading"))' "$work/first.json" >/dev/null || break
  [[ "$attempt" -lt 12 ]] || fail "Plaid was still loading history after a minute"
  sleep 5
done
until_date=$(jq -r .windows.until "$work/first.json")
bank=$(cli plaid transactions --since "$since" --until "$until_date" | jq '.data.transactions | length')
stored() { query "select count(*) from app.finance_transactions where user_id='$user_id'"; }
first_stored=$(stored)
echo "First sync: bank has $bank, added $added, stored $first_stored (from $since)."
[[ "$bank" -gt 0 && "$added" == "$bank" && "$first_stored" == "$bank" ]] ||
  fail "the bank, the sync and the database disagree"

sync second
echo "Second sync: added $(jq .added "$work/second.json"), stored $(stored)."
[[ "$(jq .added "$work/second.json")" == 0 && "$(stored)" == "$bank" ]] ||
  fail "a repeat sync changed the ledger"
echo "PASSED"
