#!/usr/bin/env node
// Which `pipe` calls would `defineLazyPipe` compile, and what blocks the rest?
//
//   node case-study/scripts/pipe-coverage.mjs [--json <out.json>] [--force-fusion] <file-or-dir>...
//
// --force-fusion reads the tests' `forceFusion()` helper as `take(Infinity)`,
// which has the same effect: it can stop, but never does.
//
// A static model of typesugar's `lazy-pipe.ts` (readStep, readCallback): it
// parses each file and decides what each `pipe` argument is from the file's
// imports, without a type checker, and reports which change unlocks which
// call. It compiles nothing, so the predicted counts are estimates. The
// "today" row is checked against the counts typesugar logged in Stage 2
// (results/stage-2/tests.md).
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";

const require = createRequire(new URL("../package.json", import.meta.url));
const ts = require("typescript");

// ---------------------------------------------------------------------------
// remeda 2.60's exports, read from its source: a lazy one builds its data-last
// form with purryWithLazyN or withLazyImplementation; a stoppable or reducing
// one is marked with makeStoppable or makeReducing.
const src = path.resolve(import.meta.dirname, "../../packages/remeda/src");
const LAZY = new Map();
const EAGER = new Set();
for (const f of fs.readdirSync(src)) {
  if (
    !f.endsWith(".ts") ||
    /\.test(-d|-prop)?\.ts$/.test(f) ||
    f === "index.ts"
  )
    continue;
  const name = f.slice(0, -3);
  const text = fs.readFileSync(path.join(src, f), "utf8");
  if (/\b(purryWithLazy\d|withLazyImplementation)\(/.test(text)) {
    LAZY.set(name, {
      stoppable: /= (makeReducing\()?\s*makeStoppable\(/.test(text),
      reducing: /= makeReducing\(/.test(text),
      // Where the callback is, and which of its parameters is `data`.
      callback:
        { mapWithFeedback: [0, 3], zipWith: [1, 3] }[name] ??
        (/requireDataByArity\(|canReadData\(/.test(text) ? [0, 2] : undefined),
    });
  } else EAGER.add(name);
}
const TODAY = new Set(["map", "filter", "take", "find", "first"]);

// ---------------------------------------------------------------------------
const files = [];
const groupOf = new Map(); // file -> the directory under the argument it is in
let jsonOut;
let forceFusion = false;
const argv = process.argv.slice(2);
while (argv[0]?.startsWith("--")) {
  const flag = argv.shift();
  if (flag === "--json") jsonOut = argv.shift();
  else if (flag === "--force-fusion") forceFusion = true;
  else throw new Error(`unknown flag ${flag}`);
}
const walk = (p) => {
  if (fs.statSync(p).isDirectory()) {
    for (const e of fs.readdirSync(p))
      if (e !== "node_modules") walk(path.join(p, e));
  } else if (
    /\.[cm]?[jt]sx?$/.test(p) &&
    !/(\.d|\.test-d|\.test-prop)\.[cm]?ts$/.test(p)
  )
    files.push(p);
};
for (const a of argv) {
  const from = files.length;
  walk(a);
  for (const f of files.slice(from))
    groupOf.set(f, path.relative(a, f).split(path.sep)[0]);
}

const calls = [];
for (const file of files) {
  const sf = ts.createSourceFile(
    file,
    fs.readFileSync(file, "utf8"),
    ts.ScriptTarget.Latest,
    true,
  );
  const named = new Map(); // local name -> remeda export
  const spaces = new Set(); // local namespace names
  const inSource = path.resolve(file).startsWith(src + path.sep);
  for (const s of sf.statements) {
    if (!ts.isImportDeclaration(s) || !s.importClause) continue;
    const spec = s.moduleSpecifier.text;
    const own = inSource && /^\.\/[A-Za-z]+$/.test(spec);
    if (spec !== "remeda" && !own) continue;
    if (s.importClause.name) spaces.add(s.importClause.name.text);
    const b = s.importClause.namedBindings;
    if (b && ts.isNamespaceImport(b)) spaces.add(b.name.text);
    else if (b)
      for (const e of b.elements)
        named.set(e.name.text, (e.propertyName ?? e.name).text);
  }
  if (named.size === 0 && spaces.size === 0) continue;

  // Function bindings by name: const literals and function declarations, only
  // when the name is declared once in the file.
  const decls = new Map();
  const collect = (n) => {
    const add = (name, fn) => decls.set(name, [...(decls.get(name) ?? []), fn]);
    if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name)) {
      const init = n.initializer && unwrap(n.initializer);
      const isConst = n.parent.flags & ts.NodeFlags.Const;
      add(n.name.text, isConst && init && isLiteral(init) ? init : undefined);
    } else if (ts.isFunctionDeclaration(n) && n.name)
      add(n.name.text, n.body ? n : undefined);
    else if (ts.isParameter(n) && ts.isIdentifier(n.name))
      add(n.name.text, undefined);
    ts.forEachChild(n, collect);
  };
  collect(sf);

  const exportOf = (e) => {
    if (ts.isIdentifier(e))
      return decls.has(e.text) ? undefined : named.get(e.text);
    if (
      ts.isPropertyAccessExpression(e) &&
      ts.isIdentifier(e.expression) &&
      spaces.has(e.expression.text)
    )
      return e.name.text;
    return undefined;
  };
  const functionOf = (e) => {
    e = unwrap(e);
    if (isLiteral(e)) return e;
    if (!ts.isIdentifier(e)) return undefined;
    const d = decls.get(e.text);
    return d?.length === 1 ? d[0] : undefined;
  };

  const visit = (n) => {
    if (ts.isCallExpression(n) && exportOf(n.expression) === "pipe") {
      calls.push(readCall(n, { sf, file, exportOf, functionOf }));
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
}

function unwrap(e) {
  while (ts.isParenthesizedExpression(e)) e = e.expression;
  return e;
}
function isLiteral(e) {
  return ts.isArrowFunction(e) || ts.isFunctionExpression(e);
}

/**
 * Is the callback made only of property reads, literals and operators on its
 * own parameters and outer names? Then running it item by item instead of step
 * by step can't be seen, short of getters, proxies, conversions (`valueOf`)
 * and a different callback throwing first.
 */
function isPlainRead(fn) {
  if (!fn || !ts.isArrowFunction(fn) || ts.isBlock(fn.body) || fn.modifiers)
    return false;
  const K = ts.SyntaxKind;
  let ok = true;
  const look = (n) => {
    if (!ok) return;
    if (
      ts.isCallExpression(n) ||
      ts.isNewExpression(n) ||
      ts.isTaggedTemplateExpression(n) ||
      ts.isDeleteExpression(n) ||
      ts.isAwaitExpression(n) ||
      ts.isYieldExpression(n) ||
      ts.isSpreadElement(n) ||
      ts.isJsxElement(n) ||
      ts.isJsxSelfClosingElement(n) ||
      ts.isJsxFragment(n) ||
      ((ts.isPrefixUnaryExpression(n) || ts.isPostfixUnaryExpression(n)) &&
        (n.operator === K.PlusPlusToken || n.operator === K.MinusMinusToken)) ||
      (ts.isBinaryExpression(n) &&
        n.operatorToken.kind >= K.FirstAssignment &&
        n.operatorToken.kind <= K.LastAssignment)
    ) {
      ok = false;
      return;
    }
    ts.forEachChild(n, look);
  };
  look(fn.body);
  return ok;
}

/** Why the emitted loop can't call this callback; undefined when it can. */
function callbackProblem(fn, dataIndex) {
  if (!fn) return "unreadable callback";
  let args = false;
  const look = (n) => {
    if (ts.isIdentifier(n) && n.text === "arguments") args = true;
    if (n !== fn && ts.isFunctionLike(n) && !ts.isArrowFunction(n)) return;
    ts.forEachChild(n, look);
  };
  ts.forEachChild(fn, look);
  if (args) return "callback reads arguments";
  const ps = fn.parameters.filter(
    (p) => !(ts.isIdentifier(p.name) && p.name.text === "this"),
  );
  let length = 0;
  for (const p of ps) {
    if (p.dotDotDotToken || p.initializer || p.questionToken) break;
    length++;
  }
  const observes = ps.some((p) => p.dotDotDotToken) ? Infinity : ps.length;
  if (length !== 0 && length <= dataIndex && observes > dataIndex)
    return "callback could see the sentinel";
  return undefined;
}

function readCall(call, { sf, file, exportOf, functionOf }) {
  const out = {
    file: path.basename(file),
    line: sf.getLineAndCharacterOfPosition(call.getStart(sf)).line + 1,
    group: groupOf.get(file),
    steps: [],
    hard: undefined,
  };
  const args = [...call.arguments];
  let suspends = false;
  const look = (n) => {
    if (ts.isAwaitExpression(n) || ts.isYieldExpression(n)) suspends = true;
    if (!ts.isFunctionLike(n)) ts.forEachChild(n, look);
  };
  args.forEach(look);
  if (args.length < 2) out.hard = "no steps";
  else if (args.some(ts.isSpreadElement)) out.hard = "spread argument";
  else if (suspends) out.hard = "await or yield";
  if (out.hard) return out;
  for (const a of args.slice(1)) {
    const e = unwrap(a);
    if (isLiteral(e)) {
      out.steps.push({ what: "function" });
      continue;
    }
    if (!ts.isCallExpression(e)) {
      const id = exportOf(e);
      if (id && (LAZY.has(id) || EAGER.has(id)))
        out.steps.push({ what: "bare export", name: id });
      else if (functionOf(e)) out.steps.push({ what: "bare function" });
      else out.steps.push({ what: "opaque", text: e.getText(sf).slice(0, 40) });
      continue;
    }
    if (
      forceFusion &&
      ts.isIdentifier(e.expression) &&
      e.expression.text === "forceFusion"
    ) {
      out.steps.push({ what: "lazy", name: "take" });
      continue;
    }
    const id = exportOf(e.expression);
    if (id && LAZY.has(id)) {
      const meta = LAZY.get(id);
      const step = { what: "lazy", name: id };
      if (e.arguments.some(ts.isSpreadElement))
        step.problem = "spread in a step";
      else if (e.typeArguments) step.problem = "type arguments";
      else if (meta.callback) {
        const [at, dataIndex] = meta.callback;
        const cb = e.arguments[at];
        step.plainRead = cb !== undefined && isPlainRead(functionOf(cb));
        step.problem = cb
          ? callbackProblem(functionOf(cb), dataIndex)
          : "no callback";
      }
      out.steps.push(step);
    } else if (id && EAGER.has(id)) out.steps.push({ what: "eager", name: id });
    else
      out.steps.push({
        what: "opaque",
        text: e.expression.getText(sf).slice(0, 40),
      });
  }
  return out;
}

// ---------------------------------------------------------------------------
// The model. `f` is a set of features: "eager", "bare", "delegate" and lazy
// step kinds. Returns undefined when the call compiles, else the first reason.
//
// With "delegate", a maximal run of lazy steps that has no early exit is never
// inlined: on an array it runs whole, step by step, and any other input goes
// to `pipe(value, ...run)`. So its callbacks needn't be readable and its kinds
// need no emitter. A run that can stop early is inlined only if every step in
// it (through the first reducing one) has an emitter and a readable callback;
// otherwise it too goes to `pipe(value, ...run)`.
function runsOf(steps) {
  const runs = [];
  for (let i = 0; i < steps.length; i++) {
    if (steps[i].what !== "lazy") continue;
    const run = [];
    for (; i < steps.length && steps[i].what === "lazy"; i++) {
      run.push(steps[i]);
      if (LAZY.get(steps[i].name).reducing) break;
    }
    if (i < steps.length && steps[i].what !== "lazy") i--;
    // pipe fuses on an array only when a step can stop, and never a run of one.
    run.earlyExit =
      run.length > 1 && run.some((s) => LAZY.get(s.name).stoppable);
    runs.push(run);
  }
  return runs;
}
const inlinable = (run, f) =>
  run.every((s) => (TODAY.has(s.name) || f.has(s.name)) && !s.problem);

function blocker(c, f) {
  if (c.hard) return c.hard;
  for (const s of c.steps) {
    if (s.what === "opaque") return "opaque step";
    if (s.what === "eager" && !f.has("eager")) return "eager export";
    if (s.what === "bare export" && !f.has("bare")) return "bare reference";
    if (s.what === "bare function" && !f.has("bare")) return "bare reference";
    if (s.what === "lazy" && !f.has("delegate")) {
      if (!TODAY.has(s.name) && !f.has(s.name)) return "lazy export";
      if (s.problem) return s.problem;
    }
  }
  return undefined;
}
/** Early-exit runs in the call, and how many of them become a loop. */
function gains(c, f) {
  if (c.hard) return { exits: 0, inlined: 0 };
  const exits = runsOf(c.steps).filter((r) => r.earlyExit);
  const ok = blocker(c, f) === undefined;
  return {
    exits: exits.length,
    inlined: ok ? exits.filter((r) => inlinable(r, f)).length : 0,
  };
}

const kinds = [...LAZY.keys()].filter((k) => !TODAY.has(k));
const count = (f) => {
  const s = new Set(f);
  return {
    compiled: calls.filter((c) => !blocker(c, s)).length,
    faster: calls.filter((c) => gains(c, s).inlined > 0).length,
  };
};
const tally = (xs) => {
  const m = new Map();
  for (const x of xs) m.set(x, (m.get(x) ?? 0) + 1);
  return [...m].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
};
const say = (title, rows) => {
  console.log(`\n## ${title}\n`);
  for (const r of rows) console.log(r.join("\t"));
};

console.log(
  `files ${files.length}, pipe calls ${calls.length}, remeda exports ${LAZY.size} lazy + ${EAGER.size} eager`,
);
const none = new Set();
say(
  "Today, by first reason",
  tally(calls.map((c) => blocker(c, none) ?? "compiles")),
);

const stepBlocked = calls.filter((c) =>
  ["eager export", "lazy export", "bare reference", "opaque step"].includes(
    blocker(c, none),
  ),
);
const names = (c, f) =>
  new Set(
    c.steps
      .filter(
        (s) =>
          s.what === "eager" ||
          s.what === "bare export" ||
          (s.what === "lazy" && !TODAY.has(s.name)),
      )
      .map((s) =>
        s.what === "bare export"
          ? `${s.name} (uncalled)`
          : `${s.name}${s.what === "lazy" ? " (lazy)" : ""}`,
      ),
  );
const isStepBlocker = (s) =>
  s.what === "opaque" ||
  s.what === "eager" ||
  s.what.startsWith("bare") ||
  (s.what === "lazy" && !TODAY.has(s.name));
say(
  "Blocked on a step: which sorts of step, per call",
  tally(
    stepBlocked.map((c) =>
      [
        ...new Set(
          c.steps
            .filter(isStepBlocker)
            .map((s) => (s.what === "lazy" ? "lazy export" : s.what)),
        ),
      ]
        .sort()
        .join(" + "),
    ),
  ),
);
say(
  "Blocking remeda functions: calls it appears in, calls where it is the only blocker",
  tally(stepBlocked.flatMap((c) => [...names(c)])).map(([n, k]) => [
    n,
    k,
    stepBlocked.filter((c) => {
      const b = c.steps.filter(isStepBlocker);
      return (
        names(c).size === 1 &&
        names(c).has(n) &&
        b.every((s) => s.name) &&
        !c.steps.some((s) => s.problem)
      );
    }).length,
  ]),
);
say(
  "Opaque steps",
  tally(
    stepBlocked.flatMap((c) => [
      ...new Set(c.steps.filter((s) => s.what === "opaque").map((s) => s.text)),
    ]),
  ).slice(0, 25),
);

const row = (label, f) => {
  const c = count(f);
  return [label, c.compiled, c.faster];
};
say(
  "Feature sets: label, calls compiled, calls with an early-exit run compiled to a loop",
  [
    row("today", []),
    row("eager", ["eager"]),
    row("bare", ["bare"]),
    row("eager+bare", ["eager", "bare"]),
    row("all kinds", kinds),
    row("eager+bare+all kinds", ["eager", "bare", ...kinds]),
    row("eager+bare+delegate", ["eager", "bare", "delegate"]),
    row("eager+bare+delegate+all kinds", [
      "eager",
      "bare",
      "delegate",
      ...kinds,
    ]),
  ],
);
const early = calls.filter((c) => gains(c, none).exits > 0);
console.log(`\ncalls with an early-exit run: ${early.length}`);
const groups = (xs) => new Set(xs.map((c) => c.group)).size;
console.log(
  `in ${groups(early)} of ${groups(calls)} groups (files or repositories)`,
);

// The order proposed for Stage 3 (CASE-STUDY.md).
const perItem = [
  "drop",
  "dropWhile",
  "takeWhile",
  "forEach",
  "unique",
  "uniqueBy",
];
const fanOut = ["flat", "flatMap"];

// Lazy runs of two or more steps with no early exit: remeda runs an array
// through them one whole step at a time, so compiling them as written gains
// nothing. They'd gain only as one loop, which changes the callback order.
const wholeRuns = calls.filter(
  (c) => !c.hard && runsOf(c.steps).some((r) => r.length > 1 && !r.earlyExit),
);
const readable = (r) =>
  r.every((s) => !LAZY.get(s.name).callback || !s.problem);
const plain = (r) =>
  r.every((s) => !LAZY.get(s.name).callback || (s.plainRead && !s.problem));
const wholeWith = (test) =>
  wholeRuns.filter((c) =>
    runsOf(c.steps).some((r) => r.length > 1 && !r.earlyExit && test(r)),
  );
say("Calls with a lazy run of 2+ steps and no early exit: calls, groups", [
  ["all", wholeRuns.length, groups(wholeRuns)],
  [
    "every callback readable",
    wholeWith(readable).length,
    groups(wholeWith(readable)),
  ],
  [
    "every callback only reads properties and applies operators",
    wholeWith(plain).length,
    groups(wholeWith(plain)),
  ],
  ...[
    ["today's kinds", []],
    ["3b's kinds", perItem],
    ["3c's kinds", [...perItem, ...fanOut]],
  ].map(([l, f]) => {
    const has = new Set(f);
    const xs = wholeWith((r) => plain(r) && inlinable(r, has));
    return [`  of those, with ${l}`, xs.length, groups(xs)];
  }),
]);

const base = ["eager", "bare", "delegate"];
say(
  "Proposed order: label, calls that can compile, calls with an early-exit run compiled, groups with one",
  [
    ["today", []],
    ["3a eager, uncalled, delegate", base],
    ["3b per-item kinds", [...base, ...perItem]],
    ["3c flat, flatMap", [...base, ...perItem, ...fanOut]],
    ["the other kinds", [...base, ...kinds]],
  ].map(([l, f]) => {
    const s = new Set(f);
    return [...row(l, f), groups(calls.filter((c) => gains(c, s).inlined > 0))];
  }),
);

say(
  "One kind added: kind, alone over today (compiled, faster), over eager+bare, over eager+bare+delegate",
  kinds
    .map((k) => {
      const d = (base) => {
        const a = count(base),
          b = count([...base, k]);
        return `+${b.compiled - a.compiled}/+${b.faster - a.faster}`;
      };
      return [k, d([]), d(["eager", "bare"]), d(["eager", "bare", "delegate"])];
    })
    .sort((a, b) => parseInt(b[2].slice(1)) - parseInt(a[2].slice(1))),
);

// Greedy orders after eager+bare+delegate, by early-exit calls unlocked.
const greedy = (base, metric) => {
  const f = [...base],
    rows = [];
  const left = new Set(kinds);
  while (left.size) {
    const at = count(f)[metric];
    let best,
      gain = 0;
    for (const k of left) {
      const g = count([...f, k])[metric] - at;
      if (g > gain) [best, gain] = [k, g];
    }
    if (!best) break;
    f.push(best);
    left.delete(best);
    rows.push([best, `+${gain}`, at + gain]);
  }
  rows.push(["(no single gain)", [...left].join(" ")]);
  return rows;
};
say(
  "Greedy order by calls compiled, over eager+bare",
  greedy(["eager", "bare"], "compiled"),
);
say(
  "Greedy order by early-exit calls, over eager+bare+delegate",
  greedy(["eager", "bare", "delegate"], "faster"),
);
const full = new Set(["eager", "bare", "delegate", ...kinds]);
say(
  "Still blocked with everything",
  tally(calls.map((c) => blocker(c, full) ?? "compiles")),
);
say(
  "Early-exit calls not inlined with everything: why",
  tally(
    early
      .filter((c) => gains(c, full).inlined === 0)
      .map(
        (c) =>
          blocker(c, full) ??
          [...new Set(c.steps.map((s) => s.problem).filter(Boolean))].join(
            " + ",
          ),
      ),
  ),
);
say(
  "Lazy steps used in early-exit runs",
  tally(
    early.flatMap((c) => [
      ...new Set(
        runsOf(c.steps)
          .filter((r) => r.earlyExit)
          .flat()
          .map((s) => s.name),
      ),
    ]),
  ),
);

if (jsonOut) {
  fs.mkdirSync(path.dirname(jsonOut), { recursive: true });
  fs.writeFileSync(jsonOut, JSON.stringify(calls));
}
