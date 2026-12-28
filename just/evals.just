ROOT_DIR := justfile_directory()
ENV_FILE := ROOT_DIR / "services/api/.env"

# Every recipe forwards to `pnpm --filter @hominem/evals eval`; the live ones load the API .env for the OpenRouter key.

# List suites, tiers, case counts and hashes (offline, free).
list:
    pnpm --filter @hominem/evals eval list

# Validate every suite and baseline without calling a model. This is what CI runs.
check:
    pnpm --filter @hominem/evals eval:check

# Run suites live and gate against baselines. Pass flags through, e.g. `just evals run --suite voice-cleanup --trials 3`.
run *args:
    #!/usr/bin/env bash
    set -euo pipefail
    set -a; source '{{ ENV_FILE }}'; set +a
    pnpm --filter @hominem/evals eval run {{ args }}

# Compare reply models on every chat check and write one HTML report, e.g. `just evals models --trials 1`.
models *args:
    #!/usr/bin/env bash
    set -euo pipefail
    set -a; source '{{ ENV_FILE }}'; set +a
    pnpm --filter @hominem/evals eval models {{ args }}

# Open the latest model comparison report in the Vite dev app (port 5178).
models-dev:
    pnpm --filter @hominem/evals models:dev

# Run the live MCP suite end to end with no manual steps: reset a disposable eval account, mint a throwaway
# token, seed, run, then revoke on exit. Needs the local API up (default http://localhost:4040).
live *args: (_live "mcp-user-requests" "seed-test-account" "" args)

# Same, for the merchant categorization tools, then prove their writes over MCP without a model.
live-categorization *args: (_live "mcp-categorization" "seed-categorization" "verify-categorization" args)

_live suite seed verify *args:
    #!/usr/bin/env bash
    set -euo pipefail
    set -a; source '{{ ENV_FILE }}'; set +a
    export HOMINEM_EVAL_API_URL="${HOMINEM_EVAL_API_URL:-http://localhost:4040}"
    export HOMINEM_EVAL_SEED_ACCOUNT=mcp-eval-e2e@test.hominem.dev
    if ! curl -fsS -m 5 -o /dev/null "$HOMINEM_EVAL_API_URL/healthz"; then
      echo "✗ API not reachable at $HOMINEM_EVAL_API_URL. Start it (pnpm dev) or set HOMINEM_EVAL_API_URL." >&2
      exit 1
    fi
    tokenfile="$(mktemp)"; chmod 600 "$tokenfile"
    cleanup() {
      pnpm --filter @hominem/api test-user revoke --email "$HOMINEM_EVAL_SEED_ACCOUNT" || true
      rm -f "$tokenfile"
    }
    trap cleanup EXIT
    # Fresh account every run: reset deletes it (and all its data) and creates it again.
    pnpm --filter @hominem/api test-user reset --email "$HOMINEM_EVAL_SEED_ACCOUNT"
    pnpm --filter @hominem/api test-user token --email "$HOMINEM_EVAL_SEED_ACCOUNT" \
      --env-file "$tokenfile" --var HOMINEM_EVAL_MCP_TOKEN
    set -a; source "$tokenfile"; set +a
    pnpm --filter @hominem/evals exec tsx seed/{{ seed }}.mts
    pnpm --filter @hominem/evals eval run --suite {{ suite }} {{ args }}
    if [ -n '{{ verify }}' ]; then pnpm --filter @hominem/evals exec tsx seed/{{ verify }}.mts; fi

# Promote the latest full run to the committed baselines (review the diff first).
baseline:
    pnpm --filter @hominem/evals eval baseline

# Score the judge model against the human-labeled calibration cases.
calibrate:
    #!/usr/bin/env bash
    set -euo pipefail
    set -a; source '{{ ENV_FILE }}'; set +a
    pnpm --filter @hominem/evals eval calibrate

# Rebuild services/evals/ledger.csv from every run on disk (also done after each run) and show the recent ones.
ledger:
    pnpm --filter @hominem/evals eval ledger

# Open promptfoo's web UI (localhost:15500) on the runs stored in services/evals/runs/.promptfoo.
view:
    PROMPTFOO_CONFIG_DIR="{{ ROOT_DIR }}/services/evals/runs/.promptfoo" PROMPTFOO_DISABLE_TELEMETRY=1 PROMPTFOO_DISABLE_UPDATE=1 pnpm --filter @hominem/evals exec promptfoo view -y

# Typecheck every suite, runner file and test.
typecheck:
    pnpm --filter @hominem/evals typecheck

# Run the offline unit tests for the runner, assertions and suite config.
test:
    pnpm --filter @hominem/evals test
