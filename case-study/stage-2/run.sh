#!/usr/bin/env bash
# Stage 2: remeda's `pipe` compiled by typesugar through remeda's own macros
# entry. Needs a built packages/remeda/dist, `npm install --prefix case-study`
# and scripts/link-fusion.sh.
#
#   case-study/stage-2/run.sh [semantics|bench] [bench filter]
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
cs="$here/.."
out="$cs/.out/stage-2"
what="${1:-all}"
if [ "$what" = all ] || [ "$what" = semantics ]; then
  node "$cs/scripts/compile.mjs" "$here/tsconfig.json" "$here/semantics.ts" "$out/semantics.mjs"
  node "$cs/scripts/compile.mjs" --plain "$here/tsconfig.json" "$here/semantics.ts" "$out/semantics-plain.mjs"
  node "$out/semantics.mjs" > "$out/semantics.json"
  node "$out/semantics-plain.mjs" > "$out/semantics-plain.json"
  node "$cs/scripts/compare-outcomes.mjs" "$out/semantics.json" "$out/semantics-plain.json" \
    "$out/semantics.mjs" "$out/semantics-plain.mjs"
fi
if [ "$what" = all ] || [ "$what" = bench ]; then
  # In .out/ itself, one level below case-study/ like the source, so its
  # "../bench/harness.mjs" import resolves.
  node "$cs/scripts/compile.mjs" "$here/tsconfig.json" "$here/pipe-compiled.ts" "$cs/.out/pipe-compiled.mjs"
  node "$cs/.out/pipe-compiled.mjs" ${2:+"$2"}
fi
