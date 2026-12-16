# Health in Hominem — decision record

Status: decided 2026-12-11 (Charles). Implementation: Omiro first, then web.

## Decision

Fold the standalone Health app (`~/Developer/health`, Expo/SQLCipher/Supabase) into Hominem as a first-class domain, instead of shipping it as its own app:

- **Server-side data in `packages/db`** (Postgres), owned per Hominem user — symptoms, visits, and kitchen stock/meals all move server-side. This replaces the standalone app's on-device SQLCipher model (chosen there for privacy when the data had no home) and the Supabase kitchen (edge function + owner-email gate + publishable-key/JWT bridge).
- **Omiro first**: an Expo Router health section in `apps/omiro/app/(protected)/health/`. Web `/health` domain follows the Finance/Career pattern (`apps/web/app/domains.tsx` registry, `modules/health/`, `routes/health*.tsx`) once the API exists.
- **Standalone app retires after the port.** Its kitchen data (Supabase) and on-device records (SQLCipher) are *not* migrated in v1 — porting existing data is a separate, explicit decision. The pure logic in `features/domain/lib/health-tools.ts` (medication supply, visit-date helpers) ports with tests.

## Why

- One auth (Hominem), one API, one database — the JWT-mint → Supabase-verify → owner-email chain collapses into normal authenticated RPC routes with owner-scoped repositories.
- TestFlight/device story comes free: Omiro already ships via EAS; the standalone app had no ASC record, signing team wiring, or device pass.
- Web gets `/health` for free later via the domain contract — impossible with on-device-only storage.

## Consequences / open points

- Privacy story changes: symptom/visit text now lives in Hominem's Postgres (Charles's own infrastructure, per-user owner scoping) instead of only on-device. The store-listing privacy draft in the retired repo (`docs/store-listing.md`) is superseded.
- Kitchen sharing: v1 is single-owner (`owner_userId` scopes every kitchen query), matching the Supabase model. Household sharing via Hominem scopes/collections is a later decision, not v1.
- Kitchen apply semantics port from the Supabase SQL: idempotent operations keyed by client UUID, advisory lock, meal deduct/undo, whole-units-unless-packs validation.
- MCP: `health:read` scope already exists in `services/api/src/scopes.ts`; new MCP tools are out of scope for v1. The existing workout, daily and sleep tools do see Apple Health data (see below).
- Coexistence: Hominem already has people-linked health tables (`app.health_observations`, `health_activities`, `health_profiles`, `health_supplements`) backing MCP health summaries (daily summary, workouts, sleep). The symptoms/visits/kitchen tables are a separate concern (personal record-keeping); whether symptoms eventually become observations is an open convergence question, not a v1 blocker. Apple Health sync is the first point where the two meet: weight and workouts land in the existing observation and activity tables.

## Slices

1. DB migration + `health.repository.ts` + RPC routes + tests; build `@hominem/api` so `packages/rpc` types see the routes.
2. Omiro health section: dashboard, symptoms, visits, medication, kitchen. Done and redesigned so each screen answers one question; the old learn/tools index and the hospital, health info and Medicare links are gone. Maestro flows are written but not yet run.
3. Apple Health sync (weight, workouts) and the Body screen. Done, see the last section.
4. Web `/health` domain per the registry contract.
5. Retire standalone repo (archive), decide on kitchen/symptom data migration.

## Apple Health sync (weight, workouts)

Omiro reads body weight and workouts from HealthKit (read-only; it never writes to Health) and pushes them to the API.

- **Storage reuses the existing tables**: weight is an `app.health_observations` row (`observation_type = 'weight'`, kg), a workout is an `app.health_activities` row (`metrics`: `duration_s`, `calories`, `distance_m`). `source = 'apple_health'`, so the MCP `health_recent_workouts` tool sees synced workouts with no extra work. A migration adds `external_id` plus a unique partial index on `(owner, source, external_id)`; the HealthKit sample UUID goes there, so re-syncing updates instead of duplicating.
- **Client**: `modules/omiro-health` (Swift) exposes `getAuthorizationStatus`, `requestAccess`, `queryWeights`, `queryWorkouts`. `services/health/healthkit-sync.ts` pages samples oldest-first, 500 at a time, from a week before the newest synced sample (late watch syncs can start before it), and drops readings the server would reject.
- **API**: `GET /api/health/healthkit/cursor`, `POST /api/health/healthkit/sync` (max 500 weights + 500 workouts), `GET .../weights`, `GET .../workouts`.
- **Backfill**: the first sync reads all history, 500 samples per batch, so a long history takes a few requests.
- **Permissions**: HealthKit never reveals whether read access was granted, so "connected" means the permission sheet was shown; a denial looks like an empty history. Needs the `com.apple.developer.healthkit` entitlement (App ID capability) and `NSHealthShareUsageDescription`.
- **Shipping**: the capability must be enabled on the `com.pontistudios.hakumi.dev` App ID, and the dev client rebuilt (`just mobile rebuild`). A device build fails with "doesn't include the HealthKit capability" until the profile regenerates; see the Omiro README.
- **Not in v1**: samples deleted in Health stay on the server; no background delivery (it syncs when Health or Body opens); no write-back.

