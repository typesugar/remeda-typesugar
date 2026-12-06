#!/usr/bin/env node
// Stage 2: compare the JSON outcomes printed by the compiled and the plain
// build of stage-2/semantics.ts, and count the `pipe` calls the compiled
// build still contains (calls typesugar left as written).
//
//   node compare-outcomes.mjs <compiled.json> <plain.json> <compiled.mjs> <plain.mjs>
import fs from "node:fs";

const [compiledJson, plainJson, compiledJs, plainJs] = process.argv.slice(2);
const compiled = JSON.parse(fs.readFileSync(compiledJson, "utf8"));
const plain = JSON.parse(fs.readFileSync(plainJson, "utf8"));
const pipeCalls = (file) =>
  (fs.readFileSync(file, "utf8").match(/\bR\.pipe\(/g) ?? []).length;

let differ = 0;
console.log("| Scenario | Compiled vs runtime `pipe` |");
console.log("| --- | --- |");
for (const [id, want] of Object.entries(plain)) {
  const got = compiled[id];
  const diffs = [];
  if (!got) diffs.push("missing");
  else {
    if (got.result !== want.result)
      diffs.push(`returns ${got.result}, runtime ${want.result}`);
    if (got.calls.join("; ") !== want.calls.join("; "))
      diffs.push(
        `calls: ${got.calls.join("; ") || "none"}; runtime: ${want.calls.join("; ") || "none"}`,
      );
  }
  if (diffs.length) differ += 1;
  const cell = (
    diffs.length ? `**differs**: ${diffs.join(". ")}` : "same"
  ).replaceAll("|", "\\|");
  console.log(`| ${id.replaceAll("|", "\\|")} | ${cell} |`);
}
const total = pipeCalls(plainJs);
const left = pipeCalls(compiledJs);
console.log(
  `\n${Object.keys(plain).length} scenarios, ${differ} differ. ` +
    `${total - left} of ${total} \`R.pipe\` calls compiled, ${left} left as written.`,
);
process.exit(differ ? 1 : 0);
