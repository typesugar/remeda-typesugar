#!/usr/bin/env node
// Median ops/sec per case over several runs of a bench that prints
// benchmark.js-style lines ("<name> x <ops/sec> ops/sec ±<rme>% ...").
//
//   node case-study/scripts/median-runs.mjs run1.txt run2.txt ... > summary.md
import fs from "node:fs";

const files = process.argv.slice(2);
const byCase = new Map();
for (const f of files) {
  for (const line of fs.readFileSync(f, "utf8").split("\n")) {
    const m = /^(.*) x ([\d,]+) ops\/sec/.exec(line);
    if (!m) continue;
    const list = byCase.get(m[1]) ?? [];
    list.push(Number(m[2].replaceAll(",", "")));
    byCase.set(m[1], list);
  }
}
const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  const h = s.length >> 1;
  return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2;
};
const fmt = (x) =>
  x >= 1e6 ? `${(x / 1e6).toFixed(2)} M` : `${(x / 1e3).toFixed(1)} k`;
console.log(`Median of ${files.length} runs (min-max).\n`);
console.log("| Case | ops/s | min-max |");
console.log("| --- | ---: | ---: |");
for (const [name, xs] of byCase)
  console.log(
    `| ${name} | ${fmt(median(xs))} | ${fmt(Math.min(...xs))}-${fmt(Math.max(...xs))} |`,
  );
