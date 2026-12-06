// Stage 2 bench: the Stage 1 chains (stage-1/fusion-chains.ts) as remeda
// `pipe` calls, compiled by typesugar through remeda's macros entry, against
// the same calls run by remeda's runtime `pipe` and the hand-written loop.
//
// `runtimePipe` is remeda's `pipe` through a local alias. The macro matches
// only calls whose callee resolves to remeda's export `pipe` itself, so the
// "runtime pipe" cases stay as written and run remeda's dist, in the same
// process as the compiled ones.
//
// Run with case-study/stage-2/run.sh bench.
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

const runtimePipe: typeof R.pipe = R.pipe;
const only = process.argv[2];

run(
  {
    // Early exit.
    "runtime pipe filter-map-take(10) n=10k": () =>
      runtimePipe(users, R.filter(isActive), R.map(double), R.take(10)),
    "compiled pipe filter-map-take(10) n=10k": () =>
      R.pipe(users, R.filter(isActive), R.map(double), R.take(10)),
    "loop filter-map-take(10) n=10k": () => {
      const out: number[] = [];
      for (const u of users) {
        if (!u.active) continue;
        out.push(u.score * 2);
        if (out.length === 10) break;
      }
      return out;
    },

    "runtime pipe filter-map-take(10) n=10": () =>
      runtimePipe(small, R.filter(isActive), R.map(double), R.take(10)),
    "compiled pipe filter-map-take(10) n=10": () =>
      R.pipe(small, R.filter(isActive), R.map(double), R.take(10)),

    "runtime pipe map-filter-map-take(100) n=10k": () =>
      runtimePipe(
        users,
        R.map((u) => u.score),
        R.filter((s) => s % 3 === 0),
        R.map((s) => s + 1),
        R.take(100),
      ),
    "compiled pipe map-filter-map-take(100) n=10k": () =>
      R.pipe(
        users,
        R.map((u) => u.score),
        R.filter((s) => s % 3 === 0),
        R.map((s) => s + 1),
        R.take(100),
      ),

    "runtime pipe filter-find n=10k": () =>
      runtimePipe(
        users,
        R.filter(isActive),
        R.find((u) => u.score > 990),
      ),
    "compiled pipe filter-find n=10k": () =>
      R.pipe(
        users,
        R.filter(isActive),
        R.find((u) => u.score > 990),
      ),
    "loop filter-find n=10k": () => {
      for (const u of users) if (u.active && u.score > 990) return u;
      return undefined;
    },

    // Whole array: nothing can stop early, so remeda's pipe (and the compiled
    // code) runs each step data-last over the whole array.
    "runtime pipe filter-map n=10k": () =>
      runtimePipe(users, R.filter(isActive), R.map(double)),
    "compiled pipe filter-map n=10k": () =>
      R.pipe(users, R.filter(isActive), R.map(double)),
    "loop filter-map n=10k": () => {
      const out: number[] = [];
      for (const u of users) if (u.active) out.push(u.score * 2);
      return out;
    },

    "runtime pipe filter-sumBy n=10k": () =>
      runtimePipe(users, R.filter(isActive), R.sumBy(score)),
    "compiled pipe filter-sumBy n=10k": () =>
      R.pipe(users, R.filter(isActive), R.sumBy(score)),
    "loop filter-sum n=10k": () => {
      let total = 0;
      for (const u of users) if (u.active) total += u.score;
      return total;
    },
  },
  only,
);
