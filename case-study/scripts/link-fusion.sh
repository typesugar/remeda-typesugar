#!/usr/bin/env bash
# Stage 2: make @typesugar/fusion (from the case-study package) resolvable from
# packages/remeda/macros.js. A remeda release would declare it as an optional
# peer dependency; the fork links it instead so remeda's root lockfile stays
# unchanged. Run after `npm install --prefix case-study`.
set -euo pipefail
root="$(cd "$(dirname "$0")/../.." && pwd)"
dest="$root/packages/remeda/node_modules/@typesugar"
mkdir -p "$dest"
ln -sfn "$root/case-study/node_modules/@typesugar/fusion" "$dest/fusion"
echo "linked $dest/fusion"
