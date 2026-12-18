#!/usr/bin/env bash
set -euo pipefail

cli_dir="$(cd "$(dirname "$0")/.." && pwd)"
bin_dir="$HOME/.local/bin"
binary="$HOME/.local/lib/hominem-profiles/hominem"
local_url="${HOMINEM_LOCAL_API_URL:-$(cd "$cli_dir/../.." && pnpm exec portless get api)}"
prod_url="https://api.ponti.io"

mkdir -p "$bin_dir" "$(dirname "$binary")"
(cd "$cli_dir" && bun build --compile --no-compile-autoload-dotenv --loader .py:text \
  src/index.ts --outfile "$binary")

write_wrapper() {
  cat >"$bin_dir/$1" <<WRAPPER
#!/usr/bin/env bash
export HOMINEM_HOME="\$HOME/$2"
export HOMINEM_API_URL="$3"
unset HOMINEM_AGENT_ENV_FILE HOMINEM_AGENT_WEALTH_DIR
${4:-}
exec "$binary" "\$@"
WRAPPER
  chmod +x "$bin_dir/$1"
  echo "Installed $1 -> $3 (home: ~/$2)"
}

write_wrapper hominem-local .hominem-local "$local_url" \
  'unset STARLING_API_TOKEN PLAID_CLIENT_ID PLAID_SECRET PLAID_ACCESS_TOKEN PLAID_ENV
[ -f "$HOME/.portless/ca.pem" ] && export NODE_EXTRA_CA_CERTS="$HOME/.portless/ca.pem"'
write_wrapper hominem-prod .hominem "$prod_url"
