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

# Suggestions. Goals and checks have no API that creates them, so these rows go straight into the
# e2e database, and are replaced so every run starts with unanswered suggestions.
if [[ "${DATABASE_URL%%\?*}" == *_e2e ]]; then
  PGOPTIONS='--client-min-messages=error' psql "$DATABASE_URL" -q -v ON_ERROR_STOP=1 -v user="${E2E_USER_ID:?}" <<'SQL' ||
begin;
delete from app.goals where id in (
  '5eed0000-0000-4000-8000-000000000001',
  '5eed0000-0000-4000-8000-000000000002'
);
delete from app.proactivity_runs where owner_userid = :'user' and trigger_id = 'seed-check';
insert into app.goals (id, owner_userid, title, domains) values
  ('5eed0000-0000-4000-8000-000000000001', :'user', 'Find a better role', '{career}'),
  ('5eed0000-0000-4000-8000-000000000002', :'user', 'Learn to sail', '{career}');
with checked as (
  select to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as at
), evaluation (goal_id, decision) as (values
  ('5eed0000-0000-4000-8000-000000000001', jsonb_build_object(
    'kind', 'propose',
    'summary', 'No applications in two weeks',
    'reason', 'The last one was before the holidays.',
    'nextStep', 'Apply to three roles',
    'evidenceIds', jsonb_build_array('seed'))),
  ('5eed0000-0000-4000-8000-000000000002', jsonb_build_object(
    'kind', 'defer',
    'reason', 'The season has not started.',
    'reevaluateAt', '2099-03-01T09:00:00.000Z',
    'evidenceIds', jsonb_build_array()))
)
insert into app.proactivity_runs (owner_userid, trigger_id, processed_at, run)
select :'user', 'seed-check', now(), jsonb_build_object(
  'ownerId', :'user',
  'triggerId', 'seed-check',
  'processedAt', at,
  'deliveryIntents', jsonb_build_array(),
  'evaluations', (select jsonb_agg(jsonb_build_object(
    'ownerId', :'user', 'triggerId', 'seed-check', 'goalId', goal_id, 'evaluatedAt', at,
    'decision', decision)) from evaluation))
from checked;
commit;
SQL
    { echo 'seed: could not add suggestions for the e2e user' >&2; exit 1; }
  echo 'seed: added 2 suggestions'
fi

# A second person shares a list with the e2e user. Inviting again reopens an answered invite, so every
# run has one waiting.
invitee="${E2E_USER_EMAIL:?}"
eval "$(E2E_ORIGIN="$ORIGIN" E2E_TEST_EMAIL=e2e-collaborator@test.hakumi.io E2E_EXPORT_PREFIX=E2E_COLLABORATOR pnpm --filter @hominem/api --silent e2e:setup 2>/dev/null | grep -E '^[[:space:]]*export ')"
E2E_SESSION_COOKIE="${E2E_COLLABORATOR_SESSION_COOKIE:?seed: could not sign the collaborator in}"
list_id="$(api "$API_URL/api/lists" | jq -r '[.[] | select(.name == "Rome trip")][0].id // empty')"
[[ -n "$list_id" ]] || list_id="$(api -X POST "$API_URL/api/lists" -d '{"name":"Rome trip"}' | jq -r '.id')"
api -X POST "$API_URL/api/lists/$list_id/invites" -d "{\"invitedUserEmail\":\"$invitee\"}" >/dev/null
echo 'seed: shared a list with the e2e user'
