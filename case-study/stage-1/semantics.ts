// Stage 1 behaviour check: remeda's lazy-evaluation tests, ported to
// @typesugar/fusion, to find where fusion and remeda's pipe disagree.
//
// Each scenario runs remeda's pipe and the same chain written with
// - fused(lazy(xs)...) (compiled to one loop by typesugar),
// - lazy(xs)... (LazyPipeline at runtime), and
// - fused(xs.map(...)...) over Array methods, where it can be written so,
// and compares the result and the log of callback calls (which callback, on
// which value, with which index and `data`). Prints a Markdown table.
//
// Run with case-study/stage-1/run.sh.
import { fused, lazy } from "@typesugar/fusion";
import * as R from "remeda";

type Log = string[];
type Variant =
  { run: (log: Log) => unknown; note?: string } | { notExpressible: string };

interface Scenario {
  readonly id: string;
  /** The remeda test it is ported from, or what it adds. */
  readonly from: string;
  readonly remeda: (log: Log) => unknown;
  readonly fusedLazy: Variant;
  readonly runtimeLazy: Variant;
  readonly fusedArray: Variant;
}

const noTakeOnArrays = {
  notExpressible: "Arrays have no `take`; fused() has no `slice` step",
};
const valueOnly = {
  notExpressible: "LazyPipeline callbacks get the value only, no index or data",
};
const collect = (acc: number[], x: number): number[] => {
  acc.push(x);
  return acc;
};

const scenarios: Scenario[] = [
  {
    id: "S1 map, filter, take(2): calls",
    from: 'pipe.test.ts "lazy map + filter + take"',
    remeda: (log) =>
      R.pipe(
        [1, 2, 3, 4, 5],
        R.map((x) => {
          log.push(`map ${x}`);
          return x;
        }),
        R.filter((x) => x % 2 === 1),
        R.take(2),
      ),
    fusedLazy: {
      run: (log) =>
        fused(
          lazy([1, 2, 3, 4, 5])
            .map((x) => {
              log.push(`map ${x}`);
              return x;
            })
            .filter((x) => x % 2 === 1)
            .take(2)
            .toArray(),
        ),
    },
    runtimeLazy: {
      run: (log) =>
        lazy([1, 2, 3, 4, 5])
          .map((x) => {
            log.push(`map ${x}`);
            return x;
          })
          .filter((x) => x % 2 === 1)
          .take(2)
          .toArray(),
    },
    fusedArray: noTakeOnArrays,
  },
  {
    id: "S2 map, take(4), map, take(2): calls",
    from: 'pipe.test.ts "multiple lazy" (without its identity() step)',
    remeda: (log) =>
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
    fusedLazy: {
      run: (log) =>
        fused(
          lazy([1, 2, 3, 4, 5, 6, 7])
            .map((x) => {
              log.push(`map1 ${x}`);
              return x;
            })
            .take(4)
            .map((x) => {
              log.push(`map2 ${x}`);
              return x;
            })
            .take(2)
            .toArray(),
        ),
    },
    runtimeLazy: {
      run: (log) =>
        lazy([1, 2, 3, 4, 5, 6, 7])
          .map((x) => {
            log.push(`map1 ${x}`);
            return x;
          })
          .take(4)
          .map((x) => {
            log.push(`map2 ${x}`);
            return x;
          })
          .take(2)
          .toArray(),
    },
    fusedArray: noTakeOnArrays,
  },
  {
    id: "S3 each step's index and data, in a lazy sequence",
    from: 'map.test.ts "indexed: check index and items" (take(5) in place of forceFusion())',
    remeda: (log) =>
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
    fusedLazy: valueOnly,
    runtimeLazy: valueOnly,
    fusedArray: {
      note: "fused() leaves this chain as written (a later step reads `data`), so native Array methods run",
      run: (log) =>
        fused(
          [1, 2, 3, 4, 5]
            .map((x, i, items) => {
              log.push(`map1 ${x} i=${i} data=[${items.join()}]`);
              return x;
            })
            .filter((x) => x % 2 === 1)
            .map((x, i, items) => {
              log.push(`map2 ${x} i=${i} data=[${items.join()}]`);
              return x;
            })
            .reduce(collect, []),
        ),
    },
  },
  {
    id: "S4 filter's data argument, in a lazy sequence",
    from: 'filter.test.ts "provides the items processed so far to the predicate"',
    remeda: (log) =>
      R.pipe(
        [1, 2, 3],
        R.filter((x, _i, data) => {
          log.push(`filter ${x} data=[${data.join()}]`);
          return true;
        }),
        R.take(3),
      ),
    fusedLazy: valueOnly,
    runtimeLazy: valueOnly,
    fusedArray: {
      run: (log) =>
        fused(
          [1, 2, 3]
            .filter((x, _i, data) => {
              log.push(`filter ${x} data=[${data.join()}]`);
              return true;
            })
            .reduce(collect, []),
        ),
    },
  },
  {
    id: "S5 find after map, nothing found",
    from: 'find.test.ts "not found after a lazy step"',
    remeda: () =>
      R.pipe(
        [1, 2, 3],
        R.map((x) => x * 2),
        R.find((x) => x > 6),
      ),
    fusedLazy: {
      run: () =>
        fused(
          lazy([1, 2, 3])
            .map((x) => x * 2)
            .find((x) => x > 6),
        ),
    },
    runtimeLazy: {
      run: () =>
        lazy([1, 2, 3])
          .map((x) => x * 2)
          .find((x) => x > 6),
    },
    fusedArray: {
      run: () => fused([1, 2, 3].map((x) => x * 2).find((x) => x > 6)),
    },
  },
  {
    id: "S6 first after a filter that removes everything",
    from: 'pipe.test.ts "unwraps to `undefined` when nothing was emitted"',
    remeda: () =>
      R.pipe(
        [1, 2, 3],
        R.map((x) => x * 10),
        R.filter(() => false),
        R.first(),
      ),
    fusedLazy: {
      run: () =>
        fused(
          lazy([1, 2, 3])
            .map((x) => x * 10)
            .filter(() => false)
            .first(),
        ),
    },
    runtimeLazy: {
      run: () =>
        lazy([1, 2, 3])
          .map((x) => x * 10)
          .filter(() => false)
          .first(),
    },
    fusedArray: { notExpressible: "Arrays have no `first`" },
  },
  {
    id: "S7 take(2.5)",
    from: 'take.test.ts "lazy implementation with a fractional count"',
    remeda: (log) =>
      R.pipe(
        [1, 2, 3, 4, 5],
        R.map((x) => {
          log.push(`map ${x}`);
          return x;
        }),
        R.take(2.5),
      ),
    fusedLazy: {
      run: (log) =>
        fused(
          lazy([1, 2, 3, 4, 5])
            .map((x) => {
              log.push(`map ${x}`);
              return x;
            })
            .take(2.5)
            .toArray(),
        ),
    },
    runtimeLazy: {
      run: (log) =>
        lazy([1, 2, 3, 4, 5])
          .map((x) => {
            log.push(`map ${x}`);
            return x;
          })
          .take(2.5)
          .toArray(),
    },
    fusedArray: noTakeOnArrays,
  },
  {
    id: "S8 take(0), take(-1), take(NaN)",
    from: "take.test.ts edge counts, in a lazy sequence",
    remeda: (log) =>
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
    fusedLazy: {
      run: (log) =>
        [0, -1, Number.NaN].map((n) =>
          fused(
            lazy([1, 2, 3])
              .map((x) => {
                log.push(`map ${x} (n=${n})`);
                return x;
              })
              .take(n)
              .toArray(),
          ),
        ),
    },
    runtimeLazy: {
      run: (log) =>
        [0, -1, Number.NaN].map((n) =>
          lazy([1, 2, 3])
            .map((x) => {
              log.push(`map ${x} (n=${n})`);
              return x;
            })
            .take(n)
            .toArray(),
        ),
    },
    fusedArray: noTakeOnArrays,
  },
  {
    id: "S9 order of calls when nothing can stop early",
    from: "new: pipe runs such a chain one whole step at a time",
    remeda: (log) =>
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
    fusedLazy: {
      run: (log) =>
        fused(
          lazy([1, 2, 3])
            .map((x) => {
              log.push(`map ${x}`);
              return x;
            })
            .filter((x) => {
              log.push(`filter ${x}`);
              return true;
            })
            .toArray(),
        ),
    },
    runtimeLazy: {
      run: (log) =>
        lazy([1, 2, 3])
          .map((x) => {
            log.push(`map ${x}`);
            return x;
          })
          .filter((x) => {
            log.push(`filter ${x}`);
            return true;
          })
          .toArray(),
    },
    fusedArray: {
      run: (log) =>
        fused(
          [1, 2, 3]
            .map((x) => {
              log.push(`map ${x}`);
              return x;
            })
            .filter((x) => {
              log.push(`filter ${x}`);
              return true;
            })
            .reduce(collect, []),
        ),
    },
  },
  {
    id: "S10 a Set as the input",
    from: 'pipe.test.ts "at the start of a sequence on another iterable"',
    remeda: (log) =>
      R.pipe(
        // remeda types only arrays; its pipe iterates any iterable.
        new Set([1, 2, 3, 4]) as unknown as number[],
        R.map((x) => {
          log.push(`map ${x}`);
          return x;
        }),
        R.take(2),
      ),
    fusedLazy: {
      run: (log) =>
        fused(
          lazy(new Set([1, 2, 3, 4]))
            .map((x) => {
              log.push(`map ${x}`);
              return x;
            })
            .take(2)
            .toArray(),
        ),
    },
    runtimeLazy: {
      run: (log) =>
        lazy(new Set([1, 2, 3, 4]))
          .map((x) => {
            log.push(`map ${x}`);
            return x;
          })
          .take(2)
          .toArray(),
    },
    fusedArray: { notExpressible: "A Set is not an array" },
  },
  {
    id: "S11 a sparse array, nothing can stop early",
    from: "new: Array methods skip holes; for...of does not",
    remeda: (log) =>
      R.pipe(
        // eslint-disable-next-line no-sparse-arrays -- the point of the test
        [1, , 3] as number[],
        R.map((x) => {
          log.push(`map ${x}`);
          return x;
        }),
        R.filter(() => true),
      ),
    fusedLazy: {
      run: (log) =>
        fused(
          // eslint-disable-next-line no-sparse-arrays -- the point of the test
          lazy([1, , 3] as unknown as number[])
            .map((x) => {
              log.push(`map ${x}`);
              return x;
            })
            .filter(() => true)
            .toArray(),
        ),
    },
    runtimeLazy: {
      run: (log) =>
        // eslint-disable-next-line no-sparse-arrays -- the point of the test
        lazy([1, , 3] as unknown as number[])
          .map((x) => {
            log.push(`map ${x}`);
            return x;
          })
          .filter(() => true)
          .toArray(),
    },
    fusedArray: {
      run: (log) =>
        fused(
          // eslint-disable-next-line no-sparse-arrays -- the point of the test
          ([1, , 3] as unknown as number[])
            .map((x) => {
              log.push(`map ${x}`);
              return x;
            })
            .filter(() => true)
            .reduce(collect, []),
        ),
    },
  },
  {
    id: "S12 the input grows while the first step runs",
    from: "new: Array methods stop at the starting length; for...of does not",
    remeda: (log) => {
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
    fusedLazy: valueOnly,
    runtimeLazy: valueOnly,
    fusedArray: {
      run: (log) => {
        const xs = [1, 2, 3];
        return fused(
          xs
            .filter((x, _i, data) => {
              log.push(`filter ${x}`);
              if (x === 1) (data as unknown as number[]).push(4);
              return true;
            })
            .map((x) => x)
            .reduce(collect, []),
        );
      },
    },
  },
  {
    id: "S13 filter then sum",
    from: "new: the bench's reduction",
    remeda: () =>
      R.pipe(
        [1, 2, 3, 4],
        R.filter((x) => x % 2 === 0),
        R.sumBy((x) => x),
      ),
    fusedLazy: {
      run: () =>
        fused(
          lazy([1, 2, 3, 4])
            .filter((x) => x % 2 === 0)
            .sum(),
        ),
    },
    runtimeLazy: {
      run: () =>
        lazy([1, 2, 3, 4])
          .filter((x) => x % 2 === 0)
          .sum(),
    },
    fusedArray: {
      run: () =>
        fused(
          [1, 2, 3, 4].filter((x) => x % 2 === 0).reduce((a, b) => a + b, 0),
        ),
    },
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

function outcome(run: (log: Log) => unknown): {
  result: string;
  calls: Log;
} {
  const calls: Log = [];
  try {
    return { result: show(run(calls)), calls };
  } catch (error) {
    return { result: `throws ${String(error)}`, calls };
  }
}

function compare(
  expected: ReturnType<typeof outcome>,
  variant: Variant,
): string {
  if ("notExpressible" in variant)
    return `can't be written: ${variant.notExpressible}`;
  const got = outcome(variant.run);
  const diffs: string[] = [];
  if (got.result !== expected.result)
    diffs.push(`returns ${got.result}, remeda ${expected.result}`);
  if (got.calls.join("; ") !== expected.calls.join("; "))
    diffs.push(
      `calls: ${got.calls.join("; ") || "none"}; remeda: ${expected.calls.join("; ") || "none"}`,
    );
  const verdict =
    diffs.length === 0 ? "same" : `**differs**: ${diffs.join(". ")}`;
  return variant.note ? `${verdict} (${variant.note})` : verdict;
}

console.log(
  "| Scenario | Ported from | fused(lazy(...)) | lazy(...) at runtime | fused(array chain) |",
);
console.log("| --- | --- | --- | --- | --- |");
for (const s of scenarios) {
  const expected = outcome(s.remeda);
  const cell = (t: string) => t.replaceAll("|", "\\|");
  console.log(
    `| ${cell(s.id)} | ${cell(s.from)} | ${cell(compare(expected, s.fusedLazy))} | ${cell(compare(expected, s.runtimeLazy))} | ${cell(compare(expected, s.fusedArray))} |`,
  );
}
