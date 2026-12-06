// Stage 1 bench: the chains from bench/pipe-chains.mjs written four ways, run
// in one process.
//
// - "remeda pipe": remeda's runtime pipe, as in pipe-chains.mjs.
// - "fused lazy": fused(lazy(xs)...), which typesugar compiles into one loop
//   with LazyPipeline semantics.
// - "lazy (runtime)": the same lazy(xs)... chain without fused(), so
//   @typesugar/fusion's LazyPipeline runs it at runtime.
// - "fused array": fused(xs.filter(...)...) over native Array methods, where
//   the chain can be written with them.
// - "loop": the hand-written loop fusion should approach.
//
// Run with case-study/stage-1/run.sh, which compiles this file through
// typesugar (scripts/compile.mjs) and runs it with plain Node.
import { fused, lazy } from "@typesugar/fusion";
import * as R from "remeda";
import { run } from "../bench/harness.mjs";

interface User {
  readonly id: number;
  readonly active: boolean;
  readonly score: number;
  readonly group: string;
  readonly tags: readonly number[];
}

// mulberry32, the same inputs as pipe-chains.mjs.
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeUsers(n: number, seed: number): User[] {
  const r = rng(seed);
  return Array.from({ length: n }, (_, id) => ({
    id,
    active: r() < 0.3,
    score: Math.floor(r() * 1000),
    group: `g${Math.floor(r() * 20)}`,
    tags: Array.from({ length: 1 + Math.floor(r() * 3) }, () =>
      Math.floor(r() * 50),
    ),
  }));
}

const users = makeUsers(10_000, 1);
const small = makeUsers(10, 2);

const isActive = (u: User): boolean => u.active;
const double = (u: User): number => u.score * 2;
const score = (u: User): number => u.score;
const add = (a: number, b: number): number => a + b;

const only = process.argv[2];

run(
  {
    // Early exit.
    "remeda pipe filter-map-take(10) n=10k": () =>
      R.pipe(users, R.filter(isActive), R.map(double), R.take(10)),
    "fused lazy filter-map-take(10) n=10k": () =>
      fused(lazy(users).filter(isActive).map(double).take(10).toArray()),
    "lazy (runtime) filter-map-take(10) n=10k": () =>
      lazy(users).filter(isActive).map(double).take(10).toArray(),
    "fused lazy, inline callbacks, filter-map-take(10) n=10k": () =>
      fused(
        lazy(users)
          .filter((u) => u.active)
          .map((u) => u.score * 2)
          .take(10)
          .toArray(),
      ),
    "loop filter-map-take(10) n=10k": () => {
      const out: number[] = [];
      for (const u of users) {
        if (!u.active) continue;
        out.push(u.score * 2);
        if (out.length === 10) break;
      }
      return out;
    },

    "remeda pipe filter-map-take(10) n=10": () =>
      R.pipe(small, R.filter(isActive), R.map(double), R.take(10)),
    "fused lazy filter-map-take(10) n=10": () =>
      fused(lazy(small).filter(isActive).map(double).take(10).toArray()),
    "lazy (runtime) filter-map-take(10) n=10": () =>
      lazy(small).filter(isActive).map(double).take(10).toArray(),

    "remeda pipe map-filter-map-take(100) n=10k": () =>
      R.pipe(
        users,
        R.map((u) => u.score),
        R.filter((s) => s % 3 === 0),
        R.map((s) => s + 1),
        R.take(100),
      ),
    "fused lazy map-filter-map-take(100) n=10k": () =>
      fused(
        lazy(users)
          .map((u) => u.score)
          .filter((s) => s % 3 === 0)
          .map((s) => s + 1)
          .take(100)
          .toArray(),
      ),

    "remeda pipe filter-find n=10k": () =>
      R.pipe(
        users,
        R.filter(isActive),
        R.find((u) => u.score > 990),
      ),
    "fused lazy filter-find n=10k": () =>
      fused(
        lazy(users)
          .filter(isActive)
          .find((u) => u.score > 990),
      ),
    "fused array filter-find n=10k": () =>
      fused(users.filter(isActive).find((u) => u.score > 990)),
    "loop filter-find n=10k": () => {
      for (const u of users) if (u.active && u.score > 990) return u;
      return undefined;
    },

    // Whole array: nothing can stop early.
    "remeda pipe filter-map n=10k": () =>
      R.pipe(users, R.filter(isActive), R.map(double)),
    "fused lazy filter-map n=10k": () =>
      fused(lazy(users).filter(isActive).map(double).toArray()),
    "native filter-map n=10k": () => users.filter(isActive).map(double),
    "loop filter-map n=10k": () => {
      const out: number[] = [];
      for (const u of users) if (u.active) out.push(u.score * 2);
      return out;
    },

    "remeda pipe filter-sumBy n=10k": () =>
      R.pipe(users, R.filter(isActive), R.sumBy(score)),
    "fused lazy filter-map-sum n=10k": () =>
      fused(lazy(users).filter(isActive).map(score).sum()),
    "fused array filter-map-reduce n=10k": () =>
      fused(users.filter(isActive).map(score).reduce(add, 0)),
    "native filter-map-reduce n=10k": () =>
      users.filter(isActive).map(score).reduce(add, 0),
    "loop filter-sum n=10k": () => {
      let total = 0;
      for (const u of users) if (u.active) total += u.score;
      return total;
    },
  },
  only,
);
