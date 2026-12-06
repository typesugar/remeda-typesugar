#!/usr/bin/env node
// Point case-study/package.json's dependencies and overrides at the tarballs
// in this directory, by package name (called by pack.sh).
import fs from "node:fs";
import path from "node:path";
const out = path.dirname(new URL(import.meta.url).pathname),
  pkgPath = path.join(out, "../../case-study/package.json");
const tgzs = fs.readdirSync(out).filter((f) => f.endsWith(".tgz"));
const fileFor = (name) => {
  const stem = name.replace(/^@/, "").replace("/", "-");
  const hits = tgzs.filter((f) => new RegExp("^" + stem + "-\\d").test(f));
  if (hits.length !== 1)
    throw new Error(`${name}: ${hits.length} tarballs match`);
  return "file:../vendor/typesugar/" + hits[0];
};
const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
for (const sec of ["dependencies", "overrides"])
  for (const [k, v] of Object.entries(pkg[sec] ?? {}))
    if (String(v).includes("vendor/typesugar/")) pkg[sec][k] = fileFor(k);
fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + "\n");
