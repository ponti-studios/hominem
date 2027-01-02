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

# --- Career profile, work, projects, skills and testimonials ---
career_count="$(api "$API_URL/api/career/engagements" | jq '.engagements | length')" ||
  { echo 'seed: could not list the e2e user work history' >&2; exit 1; }
if [[ "$career_count" -gt 0 ]]; then
  echo "seed: the e2e user already has a career"
else
  api -X PATCH "$API_URL/api/career/profile" -d '{"firstName":"Ada","lastName":"Lovelace","headline":"Programmer","location":"London","isPublic":false}' >/dev/null
  work_id="$(api -X POST "$API_URL/api/career/engagements/create" -d '{"title":"Programmer","company":"Analytical Engines","location":"London","startDate":"2024-03-01","isCurrent":true,"description":"Wrote the first program.","salaryLow":12000000,"salaryHigh":15000000,"currency":"GBP","contactName":"Charles","contactPhone":"+44 20 7946 0000"}' | jq -r '.id')"
  api -X POST "$API_URL/api/career/engagements/create" -d '{"title":"Translator","company":"Royal Society","startDate":"2022-01-01","endDate":"2023-12-01","kind":"FREELANCE"}' >/dev/null
  api -X POST "$API_URL/api/career/projects/create" -d "{\"title\":\"Note G\",\"shortDescription\":\"The first published program\",\"status\":\"IN_PROGRESS\",\"technologies\":[\"Cards\",\"Gears\"],\"liveUrl\":\"https://example.com/note-g\",\"engagementIds\":[\"$work_id\"]}" >/dev/null
  api -X POST "$API_URL/api/career/skills/create" -d '{"name":"Mathematics","category":"technical","level":90,"yearsOfExperience":9}' >/dev/null
  api -X POST "$API_URL/api/career/testimonials/create" -d '{"name":"Charles Babbage","title":"Fellow","company":"Royal Society","content":"The enchantress of number."}' >/dev/null
  api -X POST "$API_URL/api/career/education/create" -d '{"school":"De Morgan","degree":"Tutoring","fieldOfStudy":"Mathematics","startDate":"2018-09-01","endDate":"2021-06-01"}' >/dev/null
  echo 'seed: added a career'
fi
# --- end of career ---

# --- Career applications ---
# The API answers with the saved application when a posting link is already tracked, so posting these
# again changes nothing.
seed_application() {
  api -X POST "$API_URL/api/career/applications/create" -d "$1" >/dev/null
}
seed_application '{"company":"Acme","title":"Platform Engineer","status":"SCREENING","appliedAt":"2026-05-14","location":"London","source":"Ashby","salaryExpectation":120000,"salaryCurrency":"GBP","jobPostingUrl":"https://jobs.example.com/e2e-acme","postingText":"Acme is hiring a platform engineer to run its deployment pipeline, mentor two engineers and own reliability for the services its customers depend on."}'
seed_application '{"company":"Globex","title":"Globex","status":"WISHLIST","jobPostingUrl":"https://jobs.example.com/e2e-globex"}'
echo 'seed: saved 2 job applications'
# --- End career applications ---

# A second person shares a list with the e2e user. Inviting again reopens an answered invite, so every
# run has one waiting.
invitee="${E2E_USER_EMAIL:?}"
eval "$(E2E_ORIGIN="$ORIGIN" E2E_TEST_EMAIL=e2e-collaborator@test.hakumi.io E2E_EXPORT_PREFIX=E2E_COLLABORATOR pnpm --filter @hominem/api --silent e2e:setup 2>/dev/null | grep -E '^[[:space:]]*export ')"
E2E_SESSION_COOKIE="${E2E_COLLABORATOR_SESSION_COOKIE:?seed: could not sign the collaborator in}"
list_id="$(api "$API_URL/api/lists" | jq -r '[.[] | select(.name == "Rome trip")][0].id // empty')"
[[ -n "$list_id" ]] || list_id="$(api -X POST "$API_URL/api/lists" -d '{"name":"Rome trip"}' | jq -r '.id')"
api -X POST "$API_URL/api/lists/$list_id/invites" -d "{\"invitedUserEmail\":\"$invitee\"}" >/dev/null
echo 'seed: shared a list with the e2e user'
