#!/usr/bin/env node
// Checks the Stage 3 design's semantics against remeda's runtime `pipe`,
// before any emitter exists.
//
//   node case-study/experiments/stage-3-semantics.mjs [chains] [seed]
//
// `loop` below does what the designed code would do for one run of lazy steps,
// with each step written as CASE-STUDY.md's Stage 3 table gives it. Random
// chains over arrays, generators and Sets run both ways, and the results and
// the logs of callback calls (value, index, items so far) must be the same.
//   A. a run that `pipe` fuses: `loop` against `pipe`;
//   B. a whole call split at its run boundaries: loops for the early-exit runs,
//      `pipe(value, ...segment)` for everything between them, against one `pipe`;
//   C. `take(Infinity)` against the tests' `forceFusion()`: both make an array
//      run item by item.
import * as R from "../../packages/remeda/dist/index.js";

const chains = Number(process.argv[2] ?? 60_000);
let seed = Number(process.argv[3] ?? 1);
const rand = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const int = (n) => Math.floor(rand() * n);
const pick = (xs) => xs[int(xs.length)];

// A callback that logs what it was given, declaring 1 to 3 parameters.
const logged = (id, arity, body) => (log) =>
  [
    (x) => (log.push([id, x]), body(x)),
    (x, i) => (log.push([id, x, i]), body(x)),
    (x, i, d) => (log.push([id, x, i, [...d]]), body(x)),
  ][arity];
const num = (x) => (Array.isArray(x) ? x.length : Number(x) || 0);
const bodies = {
  map: () => pick([(x) => num(x) + 1, (x) => [x, num(x)], (x) => x]),
  test: () => {
    const m = 2 + int(3),
      k = int(m);
    return (x) => num(x) % m !== k;
  },
  many: () =>
    pick([(x) => [x, x], (x) => (num(x) % 2 ? [] : [x, [x]]), (x) => x]),
};
const counts = [0, 1, 2, 3, 5, 1.5, 2.7, -1, 0.5, Number.NaN, Infinity];
const kinds = [
  "map",
  "filter",
  "take",
  "find",
  "first",
  "drop",
  "dropWhile",
  "takeWhile",
  "forEach",
  "unique",
  "uniqueBy",
  "flat",
  "flatMap",
];
const STOPPABLE = new Set(["take", "find", "first", "takeWhile"]);
const REDUCING = new Set(["find", "first"]);
let ids = 0;
const step = (kind) => {
  const cb = (body) => logged(`${kind}${ids++}`, int(3), body);
  switch (kind) {
    case "map":
      return { kind, cb: cb(bodies.map()) };
    case "filter":
    case "find":
    case "dropWhile":
    case "takeWhile":
      return { kind, cb: cb(bodies.test()) };
    case "forEach":
      return { kind, cb: cb(() => undefined) };
    case "uniqueBy":
      return { kind, cb: cb((x) => num(x) % 3) };
    case "flatMap":
      return { kind, cb: cb(bodies.many()) };
    case "take":
    case "drop":
      return { kind, n: pick(counts) };
    case "flat":
      return { kind, n: pick([undefined, 1, 2, 0, 1.5]) };
    default:
      return { kind };
  }
};
const toRemeda = (s, log) =>
  s.kind === "eager"
    ? s.make()
    : s.cb
      ? R[s.kind](s.cb(log))
      : s.n === undefined
        ? R[s.kind]()
        : R[s.kind](s.n);

/** One run as the designed code evaluates it. */
function loop(input, run, log) {
  const st = run.map((s) => ({
    kind: s.kind,
    fn: s.cb?.(log),
    n: s.n,
    i: 0,
    data: [],
    dropping: true,
    seen: new Set(),
  }));
  const out = [];
  let result;
  // Returns true to leave the whole loop (`break loop`). `done` belongs to one
  // nesting level: a take that finished before a fan-out lets the rest of the
  // fanned-out items through; one after it stops them.
  const body = (item, from) => {
    let done = false;
    let v = item;
    for (let k = from; k < st.length; k++) {
      const s = st[k];
      const call = () => {
        s.data.push(v);
        return s.fn(v, s.i++, s.data);
      };
      let many;
      switch (s.kind) {
        case "map":
          v = call();
          break;
        case "filter":
          if (!call()) return done;
          break;
        case "find":
          if (!call()) return done;
          result = { v };
          return true;
        case "first":
          result = { v };
          return true;
        case "take":
          if (!(s.n >= 1)) return true;
          s.n -= 1;
          if (s.n < 1) done = true;
          break;
        case "drop":
          if (s.n >= 1) {
            s.n -= 1;
            return done;
          }
          break;
        case "dropWhile":
          if (s.dropping && call()) return done;
          s.dropping = false;
          break;
        case "takeWhile":
          if (!call()) return true;
          break;
        case "forEach":
          call();
          break;
        case "unique":
          if (s.seen.has(v)) return done;
          s.seen.add(v);
          break;
        case "uniqueBy": {
          const key = call();
          if (s.seen.has(key)) return done;
          s.seen.add(key);
          break;
        }
        case "flat":
          if (Array.isArray(v) && (s.n === undefined || s.n >= 1))
            many = s.n === undefined || s.n === 1 ? v : v.flat(s.n - 1);
          break;
        case "flatMap":
          v = call();
          if (Array.isArray(v)) many = v;
          break;
      }
      if (many) {
        for (const sub of many) if (body(sub, k + 1)) return true;
        return done;
      }
    }
    out.push(v);
    return done;
  };
  for (const item of input) if (body(item, 0)) break;
  return REDUCING.has(run.at(-1).kind) ? result?.v : out;
}

const value = () =>
  pick([int(6), int(6), int(6), [int(4), int(4)], [[int(3)], int(3)]]);
const source = () => {
  const xs = Array.from({ length: int(9) }, value);
  const shape = pick(["array", "array", "generator", "set"]);
  const make = {
    array: () => xs,
    generator: () =>
      (function* () {
        yield* xs;
      })(),
    set: () => new Set(xs),
  }[shape];
  return { shape, xs, make };
};
const run = (f) => {
  const log = [];
  let r;
  try {
    r = { value: f(log) };
  } catch (e) {
    r = { error: String(e) };
  }
  return JSON.stringify([r, log], (_, v) =>
    v === undefined ? "<undefined>" : v,
  );
};
const seen = {},
  failures = [];
const check = (group, chain, src, actual, expected) => {
  seen[group] = (seen[group] ?? 0) + 1;
  if (actual !== expected && failures.length < 5)
    failures.push({
      group,
      chain: chain.map((s) => [s.kind, s.n]),
      input: [src.shape, src.xs],
      actual,
      expected,
    });
};

const lazyRun = (length) => {
  const steps = [];
  while (steps.length < length) {
    const s = step(pick(kinds));
    steps.push(s);
    if (REDUCING.has(s.kind)) break;
  }
  return steps;
};
const used = {};
for (let c = 0; c < chains; c++) {
  // A: one run that `pipe` evaluates item by item.
  const steps = lazyRun(1 + int(5));
  const src = source();
  const early = steps.length > 1 && steps.some((s) => STOPPABLE.has(s.kind));
  if (early || src.shape !== "array") {
    for (const s of steps) used[s.kind] = (used[s.kind] ?? 0) + 1;
    check(
      "A loop = pipe",
      steps,
      src,
      run((log) => loop(src.make(), steps, log)),
      run((log) => R.pipe(src.make(), ...steps.map((s) => toRemeda(s, log)))),
    );
  }

  // B: runs separated by eager steps, split into segments.
  const eager = () => ({
    kind: "eager",
    make: pick([
      () => R.reverse(),
      () => R.sortBy(num),
      () => R.concat([1, 2]),
      () => (xs) => [...xs],
      () => R.identity(),
    ]),
  });
  const parts = [];
  for (let p = 1 + int(3); p > 0; p--) {
    const r = lazyRun(1 + int(4)).filter((s) => !REDUCING.has(s.kind));
    if (r.length) parts.push(r);
  }
  if (parts.length === 0) continue;
  if (int(2)) parts.at(-1).push(step(pick(["find", "first"])));
  const call = parts.flatMap((p, k) => (k ? [eager(), ...p] : p));
  const arraySrc = { shape: "array", xs: src.xs, make: () => src.xs };
  check(
    "B split call = pipe",
    call,
    arraySrc,
    run((log) => {
      let v = arraySrc.make();
      let segment = [];
      const flush = () => {
        if (segment.length)
          v = R.pipe(v, ...segment.map((s) => toRemeda(s, log)));
        segment = [];
      };
      parts.forEach((p, k) => {
        if (k) segment.push(call[parts.slice(0, k).flat().length + k - 1]);
        if (p.length > 1 && p.some((s) => STOPPABLE.has(s.kind))) {
          flush();
          v = loop(v, p, log);
        } else segment.push(...p);
      });
      flush();
      return v;
    }),
    run((log) => R.pipe(arraySrc.make(), ...call.map((s) => toRemeda(s, log)))),
  );

  // C: take(Infinity) forces item-by-item evaluation, as forceFusion() does.
  // forceFusion lives in remeda's test helpers; this is its definition.
  const force = Object.assign(
    () => {
      throw new Error("not fused");
    },
    {
      lazy: Object.assign(() => (v) => v, { isStoppable: true }),
      lazyArgument: undefined,
    },
  );
  check(
    "C take(Infinity) = forceFusion()",
    steps,
    arraySrc,
    run((log) =>
      R.pipe(
        arraySrc.make(),
        R.take(Infinity),
        ...steps.map((s) => toRemeda(s, log)),
      ),
    ),
    run((log) =>
      R.pipe(arraySrc.make(), force, ...steps.map((s) => toRemeda(s, log))),
    ),
  );
}
for (const [g, n] of Object.entries(seen)) console.log(`${g}: ${n} chains`);
console.log(
  "steps used in A:",
  Object.entries(used)
    .map(([k, n]) => `${k} ${n}`)
    .join(", "),
);
console.log(
  failures.length
    ? `FAILED\n${JSON.stringify(failures, null, 1)}`
    : "all the same",
);
process.exitCode = failures.length ? 1 : 0;
