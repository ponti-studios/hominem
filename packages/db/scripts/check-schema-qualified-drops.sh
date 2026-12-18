#!/usr/bin/env bash

set -euo pipefail

migrations_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")/../migrations" && pwd)"

files=()
case "${1:-}" in
  --all)
    while IFS= read -r -d '' f; do files+=("$f"); done < <(find "$migrations_dir" -maxdepth 1 -name '*.sql' -print0)
    ;;
  --since)
    base="${2:?--since requires a ref}"
    while IFS= read -r f; do
      [ -n "$f" ] && files+=("$migrations_dir/$(basename "$f")")
    done < <(git -C "$migrations_dir" diff --name-only --diff-filter=ACM "$base"...HEAD -- '*.sql' | xargs -I{} basename {} 2>/dev/null || true)
    ;;
  "")
    while IFS= read -r f; do
      [ -n "$f" ] && files+=("$migrations_dir/$(basename "$f")")
    done < <(git -C "$migrations_dir" diff --name-only --diff-filter=ACM origin/main...HEAD -- '*.sql' | xargs -I{} basename {} 2>/dev/null || true)
    ;;
  *)
    files=("$@")
    ;;
esac

if [ "${#files[@]}" -eq 0 ]; then
  echo "No migration files to check."
  exit 0
fi

failures=0

for file in "${files[@]}"; do
  [ -f "$file" ] || continue
  grep -qE '\b(app|auth)\.' "$file" || continue

  while IFS=: read -r line_no line; do
    [ -z "${line_no:-}" ] && continue
    echo "::error file=${file},line=${line_no}::Unqualified DROP (no schema prefix)" >&2
    echo "  ${file}:${line_no}:${line}" >&2
    failures=1
  done < <(
    grep -nE '^[[:space:]]*DROP[[:space:]]+(INDEX|FUNCTION|TYPE|SEQUENCE|TABLE|VIEW)[[:space:]]+IF[[:space:]]+EXISTS[[:space:]]+[A-Za-z_][A-Za-z0-9_]*[[:space:]]*[(;]' "$file" \
      | grep -vE 'IF[[:space:]]+EXISTS[[:space:]]+[A-Za-z_][A-Za-z0-9_]*\.' \
      || true
  )
done

if [ "$failures" -ne 0 ]; then
  echo "" >&2
  echo "Found DROP statements above without a schema prefix (e.g. 'app.foo' instead of 'foo')." >&2
  echo "These resolve against search_path, not the schema the migration operates on, and silently" >&2
  echo "no-op under IF EXISTS if the object isn't found there. Schema-qualify them." >&2
  exit 1
fi

echo "All checked migration files have schema-qualified DROP statements."
