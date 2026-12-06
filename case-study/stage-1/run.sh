#!/usr/bin/env bash
# Stage 1: compile the fusion bench and the behaviour check through typesugar,
# then run them with plain Node. Needs a built packages/remeda/dist and
# `npm install --prefix case-study`.
#
#   case-study/stage-1/run.sh [semantics|bench] [bench filter]
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
cs="$here/.."
out="$cs/.out"
what="${1:-all}"
if [ "$what" = all ] || [ "$what" = semantics ]; then
  node "$cs/scripts/compile.mjs" "$here/tsconfig.json" "$here/semantics.ts" "$out/semantics.mjs"
  node "$out/semantics.mjs"
fi
if [ "$what" = all ] || [ "$what" = bench ]; then
  node "$cs/scripts/compile.mjs" "$here/tsconfig.json" "$here/fusion-chains.ts" "$out/fusion-chains.mjs"
  node "$out/fusion-chains.mjs" ${2:+"$2"}
fi
