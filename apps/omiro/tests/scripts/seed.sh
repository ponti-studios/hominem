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

# Finance insights. The API cannot create accounts or transactions outside MCP, so those rows go in
# directly, and only into the end-to-end database. They are replaced on every run because the
# screens are about this month and the last one.
if [[ "${DATABASE_URL%%\?*}" == *_e2e ]]; then
  psql "$DATABASE_URL" -q -v ON_ERROR_STOP=1 -v owner="${E2E_USER_ID:?}" <<'SQL' || { echo 'seed: could not add finance data' >&2; exit 1; }
begin;
insert into app.user_profiles (user_id, primary_currency) values (:'owner', 'USD') on conflict (user_id) do nothing;
delete from app.tag_assignments using app.tags tag
  where tag.id = tag_id and tag.owner_userid = :'owner' and tag.slug = 'insights-food';
delete from app.finance_accounts where user_id = :'owner' and csv_import_key like 'e2e-insights-%';
insert into app.finance_accounts (user_id, name, account_type, currency_code, csv_import_key) values
  (:'owner', 'Insights Checking', 'checking', 'USD', 'e2e-insights-checking'),
  (:'owner', 'Insights Card', 'credit_card', 'USD', 'e2e-insights-card');
insert into app.finance_categories (user_id, name)
  select :'owner', 'Insights Groceries'
  where not exists (select 1 from app.finance_categories where user_id = :'owner' and name = 'Insights Groceries');
insert into app.tags (owner_userid, name, slug, path) values (:'owner', 'Insights food', 'insights-food', 'insights_food')
  on conflict do nothing;
insert into app.finance_budgets (user_id, category_id, amount_cents, cadence)
  select :'owner', id, 25000, 'monthly' from app.finance_categories where user_id = :'owner' and name = 'Insights Groceries'
  on conflict do nothing;
with months as (
  select (date_trunc('month', current_date) - make_interval(months => back))::date as first from generate_series(0, 5) as back
), rows (day, account, amount, merchant, recurring) as (
  values (0, 'checking', 3200, 'Acme Payroll', false), (0, 'checking', -1450, 'Park Rent', true),
         (3, 'card', -82.4, 'Green Grocer', false), (9, 'card', -46.15, 'Corner Cafe', false),
         (17, 'card', -120, 'City Transit', true), (23, 'card', -64.9, 'Green Grocer', false)
)
insert into app.finance_transactions (user_id, account_id, category_id, amount, transaction_type, merchant_name, posted_on, recurring)
  select :'owner', account.id, category.id, rows.amount, case when rows.amount < 0 then 'debit' else 'credit' end,
         rows.merchant, months.first + rows.day, rows.recurring
  from months cross join rows
  join app.finance_accounts account on account.user_id = :'owner' and account.csv_import_key = 'e2e-insights-' || rows.account
  left join app.finance_categories category on category.user_id = :'owner' and category.name = 'Insights Groceries'
    and rows.merchant = 'Green Grocer'
  where months.first + rows.day <= current_date;
insert into app.tag_assignments (tag_id, entity_id, entity_table)
  select tag.id, entry.id, 'app.finance_transactions'::regclass
  from app.finance_transactions entry
  join app.finance_accounts account on account.id = entry.account_id and account.csv_import_key like 'e2e-insights-%'
  join app.tags tag on tag.owner_userid = :'owner' and tag.slug = 'insights-food'
  where entry.user_id = :'owner' and entry.merchant_name in ('Green Grocer', 'Corner Cafe');
commit;
SQL
  api -X POST "$API_URL/api/finance/runway/settings/currency" -d '{"currencyCode":"USD"}' >/dev/null
  echo 'seed: added finance accounts and six months of transactions'
fi

# Removing a place keeps its visits, so each Places flow leaves one behind; they would bury the seeded ones.
if [[ "${DATABASE_URL%%\?*}" == *_e2e ]]; then
  psql "$DATABASE_URL" -qc "delete from app.place_visits where owner_userid = '${E2E_USER_ID:?}' and place_id is null"
fi

# The collaborator shares a collection too. Removing the e2e user first turns an accepted invite back into one
# that waits for an answer.
E2E_SESSION_COOKIE="$E2E_COLLABORATOR_SESSION_COOKIE"
collection_id="$(api "$API_URL/api/collections" | jq -r '[.collections[] | select(.name == "Rome shelf")][0].id // empty')"
[[ -n "$collection_id" ]] ||
  collection_id="$(api -X POST "$API_URL/api/collections" -d '{"name":"Rome shelf"}' | jq -r '.collection.id')"
member_id="$(api "$API_URL/api/collections/$collection_id" | jq -r --arg email "$invitee" '[.members[] | select(.userEmail == $email)][0].id // empty')"
[[ -z "$member_id" ]] || api -X DELETE "$API_URL/api/collections/$collection_id/members/$member_id" >/dev/null
api -X POST "$API_URL/api/collections/$collection_id/members" -d "{\"email\":\"$invitee\",\"role\":\"viewer\"}" >/dev/null
echo 'seed: shared a collection with the e2e user'
