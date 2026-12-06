// Stage 2 behaviour check: the remeda `pipe` chains from the Stage 1 check
// (stage-1/semantics.ts, S1-S13) plus a few more inputs, run as written.
//
// run.sh compiles this file twice: through typesugar, where remeda's macros
// entry (packages/remeda/macros.js) compiles each `R.pipe` call, and plain
// (types stripped only), where remeda's runtime `pipe` runs them. Each build
// prints its outcomes as JSON; compare.mjs diffs them.
import * as R from "remeda";

type Log = string[];

interface Scenario {
  readonly id: string;
  readonly run: (log: Log) => unknown;
}

function* gen(xs: readonly number[]): Generator<number> {
  for (const x of xs) yield x;
}

const scenarios: Scenario[] = [
  {
    id: "S1 map, filter, take(2): calls",
    run: (log) =>
      R.pipe(
        [1, 2, 3, 4, 5],
        R.map((x) => {
          log.push(`map ${x}`);
          return x;
        }),
        R.filter((x) => x % 2 === 1),
        R.take(2),
      ),
  },
  {
    id: "S2 map, take(4), map, take(2): calls",
    run: (log) =>
      R.pipe(
        [1, 2, 3, 4, 5, 6, 7],
        R.map((x) => {
          log.push(`map1 ${x}`);
          return x;
        }),
        R.take(4),
        R.map((x) => {
          log.push(`map2 ${x}`);
          return x;
        }),
        R.take(2),
      ),
  },
  {
    id: "S3 each step's index and data, in a lazy sequence",
    run: (log) =>
      R.pipe(
        [1, 2, 3, 4, 5],
        R.map((x, i, items) => {
          log.push(`map1 ${x} i=${i} data=[${items.join()}]`);
          return x;
        }),
        R.filter((x) => x % 2 === 1),
        R.map((x, i, items) => {
          log.push(`map2 ${x} i=${i} data=[${items.join()}]`);
          return x;
        }),
        R.take(5),
      ),
  },
  {
    id: "S4 filter's data argument, in a lazy sequence",
    run: (log) =>
      R.pipe(
        [1, 2, 3],
        R.filter((x, _i, data) => {
          log.push(`filter ${x} data=[${data.join()}]`);
          return true;
        }),
        R.take(3),
      ),
  },
  {
    id: "S5 find after map, nothing found",
    run: () =>
      R.pipe(
        [1, 2, 3],
        R.map((x) => x * 2),
        R.find((x) => x > 6),
      ),
  },
  {
    id: "S6 first after a filter that removes everything",
    run: () =>
      R.pipe(
        [1, 2, 3],
        R.map((x) => x * 10),
        R.filter(() => false),
        R.first(),
      ),
  },
  {
    id: "S7 take(2.5)",
    run: (log) =>
      R.pipe(
        [1, 2, 3, 4, 5],
        R.map((x) => {
          log.push(`map ${x}`);
          return x;
        }),
        R.take(2.5),
      ),
  },
  {
    id: "S8 take(0), take(-1), take(NaN)",
    run: (log) =>
      [0, -1, Number.NaN].map((n) =>
        R.pipe(
          [1, 2, 3],
          R.map((x) => {
            log.push(`map ${x} (n=${n})`);
            return x;
          }),
          R.take(n),
        ),
      ),
  },
  {
    id: "S9 order of calls when nothing can stop early",
    run: (log) =>
      R.pipe(
        [1, 2, 3],
        R.map((x) => {
          log.push(`map ${x}`);
          return x;
        }),
        R.filter((x) => {
          log.push(`filter ${x}`);
          return true;
        }),
      ),
  },
  {
    id: "S10 a Set as the input",
    run: (log) =>
      R.pipe(
        // remeda types only arrays; its pipe iterates any iterable.
        new Set([1, 2, 3, 4]) as unknown as number[],
        R.map((x) => {
          log.push(`map ${x}`);
          return x;
        }),
        R.take(2),
      ),
  },
  {
    id: "S11 a sparse array, nothing can stop early",
    run: (log) =>
      R.pipe(
        // eslint-disable-next-line no-sparse-arrays -- the point of the test
        [1, , 3] as number[],
        R.map((x) => {
          log.push(`map ${x}`);
          return x;
        }),
        R.filter(() => true),
      ),
  },
  {
    id: "S12 the input grows while the first step runs",
    run: (log) => {
      const xs = [1, 2, 3];
      return R.pipe(
        xs,
        R.filter((x, _i, data) => {
          log.push(`filter ${x}`);
          if (x === 1) (data as unknown as number[]).push(4);
          return true;
        }),
        R.map((x) => x),
      );
    },
  },
  {
    id: "S13 filter then sum",
    run: () =>
      R.pipe(
        [1, 2, 3, 4],
        R.filter((x) => x % 2 === 0),
        R.sumBy((x) => x),
      ),
  },
  {
    id: "S14 a generator typed as an array, map then take",
    run: (log) =>
      R.pipe(
        gen([1, 2, 3, 4]) as unknown as number[],
        R.map((x, i) => {
          log.push(`map ${x} i=${i}`);
          return x * 2;
        }),
        R.take(3),
      ),
  },
  {
    id: "S15 a lone filter on an iterator",
    run: (log) =>
      R.pipe(
        new Set([5, 6, 7]) as unknown as number[],
        R.filter((x, i) => {
          log.push(`filter ${x} i=${i}`);
          return x !== 6;
        }),
      ),
  },
  {
    id: "S16 filter, map, find: indexes per step",
    run: (log) =>
      R.pipe(
        [10, 11, 12, 13, 14],
        R.filter((x, i) => {
          log.push(`filter ${x} i=${i}`);
          return x % 2 === 0;
        }),
        R.map((x, i) => {
          log.push(`map ${x} i=${i}`);
          return x + i;
        }),
        R.find((x, i) => {
          log.push(`find ${x} i=${i}`);
          return x > 13;
        }),
      ),
  },
  {
    id: "S17 a plain function between lazy runs",
    run: (log) =>
      R.pipe(
        [1, 2, 3, 4, 5, 6],
        R.filter((x) => {
          log.push(`filter ${x}`);
          return x > 1;
        }),
        R.take(4),
        (xs) => {
          log.push(`plain [${xs.join()}]`);
          return xs.toReversed();
        },
        R.map((x) => x * 10),
        R.first(),
      ),
  },
  {
    id: "S18 a callback that reads a third argument it gets as the sentinel",
    run: (log) =>
      R.pipe(
        [1, 2, 3],
        R.map((x, _i, ...rest: unknown[]) => {
          log.push(`map ${x} rest=${rest.length}`);
          return x;
        }),
        R.take(2),
      ),
  },
];

/** Like JSON, but shows `undefined`, `null` and holes. */
function show(v: unknown): string {
  if (v === undefined) return "undefined";
  if (Array.isArray(v)) {
    const parts: string[] = [];
    for (let i = 0; i < v.length; i++)
      parts.push(i in v ? show(v[i]) : "<hole>");
    return `[${parts.join(", ")}]`;
  }
  return JSON.stringify(v);
}

const outcomes: Record<string, { result: string; calls: Log }> = {};
for (const s of scenarios) {
  const calls: Log = [];
  let result: string;
  try {
    result = show(s.run(calls));
  } catch (error) {
    result = `throws ${String(error)}`;
  }
  outcomes[s.id] = { result, calls };
}
console.log(JSON.stringify(outcomes, null, 2));
