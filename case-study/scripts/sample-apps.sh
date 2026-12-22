#!/usr/bin/env bash
# Collect public TypeScript files that import remeda and mention `pipe`, for
# pipe-coverage.mjs. Reads GitHub's code search (first 400 matches each for
# .ts and .tsx) with the `gh` CLI's login; the files are only parsed, never run.
#
#   case-study/scripts/sample-apps.sh <empty-dir>
#   node case-study/scripts/pipe-coverage.mjs <empty-dir>/files
#
# The sample changes as GitHub's index does, so a rerun won't match exactly.
set -euo pipefail
mkdir -p "$1/files"
cd "$1"
for ext in ts tsx; do
  for page in 1 2 3 4; do
    # Code search allows 10 requests a minute.
    gh api -X GET search/code -f q="\"from 'remeda'\" pipe extension:$ext" -f per_page=100 -f page=$page \
      --jq '.items[] | [.repository.full_name, .path, .url] | @tsv' >> found.tsv
    sleep 7
  done
done
sort -u found.tsv | grep -vE '^(remeda|typesugar)/|node_modules|\.d\.ts' > files.tsv
fetch() {
  local dir="files/${1//\//__}" out
  mkdir -p "$dir"
  out="$dir/$(printf %s "$2" | shasum | cut -c1-12).${2##*.}"
  gh api "$3" -H "Accept: application/vnd.github.raw" > "$out" || rm -f "$out"
}
export -f fetch
tr '\t\n' '\0\0' < files.tsv | xargs -0 -n3 -P8 bash -c 'fetch "$@"' _
# Keep one copy of identical files (forks and copied repositories).
find files -type f -exec shasum {} + | sort | awk '{h=$1; sub(/^[^ ]+ +/, ""); if (h==p) print; p=h}' \
  | while IFS= read -r copy; do rm -f "$copy"; done
echo "$(find files -type f | wc -l) files"
