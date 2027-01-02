#!/usr/bin/env bash
set -euo pipefail

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../../.." && pwd)"
API_URL="${EXPO_PUBLIC_API_BASE_URL:-http://localhost:4040}"
ORIGIN="$API_URL"

cd "$REPO_DIR"
selected_api_url="$API_URL"
set -a; source services/api/.env.scripted; set +a
API_URL="$selected_api_url"; export API_URL
eval "$(E2E_ORIGIN="$ORIGIN" pnpm --filter @hominem/api --silent e2e:setup 2>/dev/null | grep -E '^[[:space:]]*export ')"
[[ -n "${E2E_SESSION_COOKIE:-}" ]] || { echo 'seed: could not sign the e2e user in' >&2; exit 1; }

if [[ "${DATABASE_URL%%\?*}" == *_e2e ]]; then
  psql "$DATABASE_URL" -qc "delete from app.billing_usage_events where user_id::text = '${E2E_USER_ID:-}'" ||
    { echo 'seed: could not reset the e2e user usage' >&2; exit 1; }
fi

api() { curl -fsS -H "Origin: $ORIGIN" -H "Content-Type: application/json" -H "Cookie: $E2E_SESSION_COOKIE" "$@"; }
note_count="$(PGOPTIONS='--client-min-messages=error' psql "$DATABASE_URL" -Atc "select count(*) from app.notes where owner_userid = '${E2E_USER_ID:-}'")" ||
  { echo 'seed: could not count the e2e user notes' >&2; exit 1; }
chat_count="$(api "$API_URL/api/chats" | jq '.items | length')" ||
  { echo 'seed: could not list the e2e user chats' >&2; exit 1; }

if [[ "$note_count" -gt 0 ]]; then
  echo "seed: the e2e user already has notes"
else
  for title in 'Welcome to Omiro' 'Shopping list' 'Meeting notes'; do
    api -X POST "$API_URL/api/notes" -d "{\"title\":\"$title\",\"content\":\"Seeded for end-to-end tests: $title.\"}" >/dev/null
  done
  echo 'seed: added 3 notes'
fi

if [[ "$chat_count" -gt 0 ]]; then
  echo "seed: the e2e user already has chats"
else
  for title in 'Planning the week' 'Trip ideas'; do
    api -X POST "$API_URL/api/chats" -d "{\"title\":\"$title\"}" >/dev/null
  done
  echo 'seed: added 2 chats'
fi

place_count="$(api "$API_URL/api/places" | jq 'length')" ||
  { echo 'seed: could not list the e2e user places' >&2; exit 1; }
if [[ "$place_count" -gt 0 ]]; then
  echo "seed: the e2e user already has places"
else
  list_id="$(api -X POST "$API_URL/api/lists" -d '{"name":"Bankside"}' | jq -r '.id')"
  api -X POST "$API_URL/api/places" -d '{"name":"Park bench","googleMapsId":"manual-park-bench"}' >/dev/null
  api -X POST "$API_URL/api/places" -d '{"name":"Tate Modern","googleMapsId":"manual-tate-modern","address":"Bankside, London SE1 9TG, UK","latitude":51.5076,"longitude":-0.0994,"types":["museum"]}' >/dev/null
  place_id="$(api -X POST "$API_URL/api/places" -d "{\"name\":\"Borough Market\",\"googleMapsId\":\"manual-borough-market\",\"address\":\"8 Southwark St, London SE1 1TL, UK\",\"latitude\":51.5055,\"longitude\":-0.091,\"types\":[\"food_market\"],\"rating\":4.6,\"websiteUri\":\"https://boroughmarket.org.uk/\",\"phoneNumber\":\"+44 20 7407 1002\",\"openingHours\":\"Tue to Sun, 10:00 to 17:00\",\"listIds\":[\"$list_id\"]}" | jq -r '.id')"
  api -X POST "$API_URL/api/places/$place_id/visits" -d '{"title":"Saturday lunch","date":"2026-05-14","visitRating":5,"visitNotes":"Go before noon.","people":["Ana"]}' >/dev/null
  echo 'seed: added 3 places'
fi

# A second person shares a list with the e2e user. Inviting again reopens an answered invite, so every
# run has one waiting.
invitee="${E2E_USER_EMAIL:?}"
e2e_user_cookie="$E2E_SESSION_COOKIE"
eval "$(E2E_ORIGIN="$ORIGIN" E2E_TEST_EMAIL=e2e-collaborator@test.hakumi.io E2E_EXPORT_PREFIX=E2E_COLLABORATOR pnpm --filter @hominem/api --silent e2e:setup 2>/dev/null | grep -E '^[[:space:]]*export ')"
E2E_SESSION_COOKIE="${E2E_COLLABORATOR_SESSION_COOKIE:?seed: could not sign the collaborator in}"
list_id="$(api "$API_URL/api/lists" | jq -r '[.[] | select(.name == "Rome trip")][0].id // empty')"
[[ -n "$list_id" ]] || list_id="$(api -X POST "$API_URL/api/lists" -d '{"name":"Rome trip"}' | jq -r '.id')"
api -X POST "$API_URL/api/lists/$list_id/invites" -d "{\"invitedUserEmail\":\"$invitee\"}" >/dev/null
echo 'seed: shared a list with the e2e user'

# Finance ledger: two accounts, a week of transactions and one transfer waiting to be linked. The
# collaborator is signed in above, so this uses the e2e user's own cookie.
E2E_SESSION_COOKIE="$e2e_user_cookie"
if [[ -n "$(api "$API_URL/api/finance/accounts/all" | jq -r '.accounts[] | select(.name == "Everyday") | .id')" ]]; then
  echo 'seed: the e2e user already has a finance ledger'
else
  days_ago() { jq -nr --argjson days "$1" 'now - $days * 86400 | strftime("%Y-%m-%d")'; }
  finance() { api -X POST "$API_URL/api/finance/$1" -d "$2"; }
  everyday="$(finance accounts/create '{"name":"Everyday","accountType":"checking","currencyCode":"USD"}' | jq -r '.id')"
  rainy_day="$(finance accounts/create '{"name":"Rainy day","accountType":"savings","currencyCode":"USD"}' | jq -r '.id')"
  groceries="$(api "$API_URL/api/finance/categories/list" | jq -r '[.categories[] | select(.name == "Groceries")][0].id // empty')"
  [[ -n "$groceries" ]] || groceries="$(finance categories/create '{"name":"Groceries"}' | jq -r '.id')"
  transaction() {
    finance transactions/create "{\"accountId\":\"$1\",\"amount\":$2,\"date\":\"$(days_ago "$3")\",\"description\":\"$4\",\"categoryId\":${5:-null}}" >/dev/null
  }
  transaction "$everyday" 2400 6 'Acme payroll'
  transaction "$everyday" -38.2 5 'Market Hall' "\"$groceries\""
  transaction "$everyday" -200 3 'To rainy day'
  transaction "$rainy_day" 200 3 'From everyday'
  transaction "$everyday" -4.5 1 'Corner coffee'
  echo 'seed: added 2 finance accounts'
fi
