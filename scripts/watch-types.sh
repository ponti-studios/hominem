#!/usr/bin/env bash
# Keeps the monorepo's declaration graph fresh for development.
#
# Consumers WITH a `references` entry to a composite package (packages/db,
# packages/rpc, apps/web, apps/omiro, ...) get the language server's live
# project-reference source redirect for free, with zero dependency on that
# package's build/*.d.ts being fresh — verified empirically, including from
# a completely fresh clone with no prior build output anywhere (see
# scripts/check-live-types.mjs and scripts/bench-language-server.mjs).
#
# services/api is the one consumer that can't do that: it's the Hono
# `typeof rpcApp` RPC type-inference boundary, and AGENTS.md documents that
# such a package must resolve ALL its dependencies via plain paths straight
# to build/*.d.ts, never a `references` entry — even to packages/chat alone,
# which an earlier version of this PR argued was safe (empirically true
# today: full `tsrs --noEmit` clean). AGENTS.md's invariant is meant to hold
# as the AppType contract evolves, not just for today's shape, so
# services/api keeps zero `references` entries and depends entirely on this
# watcher for every composite package it consumes, packages/chat included.
#
# `pnpm build` still does a real composite `tsrs -b` for CI/deployment;
# that's unrelated to this script.
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
tsrs_bin="$root/node_modules/.bin/tsrs"
[[ -x "$tsrs_bin" ]] || { echo "tsrs not found at $tsrs_bin" >&2; exit 1; }
trap 'kill 0' EXIT INT TERM

echo "[watch-types] composite packages: tsrs -b (db, env, utils, ...)"
(cd "$root" && "$tsrs_bin" -b --watch --preserveWatchOutput) &

echo "[watch-types] services/api declarations: tsconfig.emit.json"
(cd "$root/services/api" && "$tsrs_bin" -p tsconfig.emit.json --watch --preserveWatchOutput) &

echo "[watch-types] packages/rpc declarations: tsconfig.emit.json"
(cd "$root/packages/rpc" && "$tsrs_bin" -p tsconfig.emit.json --watch --preserveWatchOutput) &

wait
