# remeda × typesugar: a case study

This fork of [remeda](https://github.com/remeda/remeda) (MIT, v2.60.0) is a
proof point for [typesugar](https://typesugar.org), the second after
[Turf](https://github.com/typesugar/turf-typesugar). We bring typesugar into a
real, widely used TypeScript library in stages and measure what holds. It is a
one-off study, not a maintained fork; all credit for remeda itself goes to its
authors.

Branch: `typesugar-case-study`, from tag `v2.60.0` (`c362e7c`, 2026-11-12).
`packages/remeda/package.json` says `2.0.0`; that is a placeholder that
semantic-release replaces at publish time, and the published version of this
commit is 2.60.0.

## Why remeda

remeda's `pipe(data, filter(f), map(g), take(10))` avoids intermediate arrays
at run time: functions built with `withLazyImplementation` /
`lazyDataLastImplementation` carry a `LazyEvaluator`, and when a sequence of
them can stop early, `pipe` runs it item by item (`buildFusedSequence`,
`runFusedSequence`). typesugar's `fused()` / `lazy()` (`@typesugar/fusion`)
claim to do the same at compile time, as one loop with no protocol objects.
remeda's tests pin the lazy semantics down closely (they count callback
invocations, `test/lazyInvocationCounter.ts`, and force the lazy path,
`test/forceFusion.ts`), so they are a demanding spec for fusion. remeda's
functions are also data-first and data-last at once (`purry`), which makes
them a natural test of typesugar's extension methods. Turf covered neither
fusion nor extension methods.

## Questions we want answered

1. With typesugar in the build and no source changes, is the output identical,
   and do remeda's tests behave the same?
2. Can typesugar compile remeda-style pipe chains into one loop while keeping
   remeda's semantics, as its runtime and type tests define them (invocation
   counts, early exit, callback arguments, non-lazy steps in a chain)? What
   does it gain at run time?
3. Can remeda's functions be called as extension methods
   (`users.groupBy(...)`), and what happens where their names are also native
   methods (`map`, `filter`, `sort`, `isArray`)?
4. What does adopting it cost: build, test and type-check time, lines
   changed, friction, typesugar bugs found, features that didn't fit?

## Ground rules

- **remeda's public API and its tests are the spec.** Runtime tests
  (`*.test.ts`), type tests (`*.test-d.ts`) and property tests
  (`*.test-prop.ts`) are not changed to make a stage pass. A stage that needs a
  test change says why, in the stage log. The published `.d.ts` must not change
  unless a stage says why.
- **Every stage is measured against the stage before it and against v2.60.0.**
- **typesugar bugs found here are fixed in typesugar** (failing test first) on
  the typesugar branch `remeda-case-study-fixes`, and logged below. Design
  questions are logged for a decision and not settled here. The fork never
  patches around a typesugar bug silently.
- **typesugar is consumed as packed tarballs** (`vendor/typesugar/*.tgz`) built
  from a recorded typesugar commit, installed into a separate `case-study`
  package, so remeda's own lockfile is unchanged
  ([`vendor/typesugar/README.md`](vendor/typesugar/README.md)).
- **Benchmarks are local**: interleaved A/B runs on one stated machine
  (`case-study/bench.mjs`). Readers re-run them rather than compare against our
  numbers.
- **Heavy runs are sized first and pinned**: vitest runs use
  `--maxWorkers=4`; the whole suite is light (each project under 10 s on the
  machine below).

## Measurements (per stage)

| Metric                  | How                                                                                                                                                                                                                                                                                                                                             |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tests                   | `npx vitest run --project runtime\|types\|prop --maxWorkers=4` in `packages/remeda`                                                                                                                                                                                                                                                             |
| Runtime                 | `case-study/bench.mjs`: A and B built in separate worktrees, `case-study/bench/pipe-chains.mjs` run against each side's `dist` interleaved A/B/A/B one process at a time, median ops/sec of N rounds (default 5) with spread (min–max and IQR) and delta %. Native-array and hand-written-loop cases don't use remeda and act as noise controls |
| Emitted code            | `diff -r` of `packages/remeda/dist` (JS, CJS, `.d.ts`) against the previous stage; every residual typesugar runtime reference is listed and explained                                                                                                                                                                                           |
| Bundle size             | Byte-identical at Stage 0; raw, gzip and brotli per `dist` file from the first stage that changes output                                                                                                                                                                                                                                        |
| Build / type-check time | `npm run build` and `npm run check` in `packages/remeda`, median of 3 warm runs                                                                                                                                                                                                                                                                 |
| What typesugar touched  | `case-study/scripts/expand.mjs`: runs the vendored pipeline over files and prints which ones it changes, and how                                                                                                                                                                                                                                |
| Adoption cost           | Lines changed in source, new imports, friction notes                                                                                                                                                                                                                                                                                            |

Machine for every number below unless stated: Apple M5 Pro, 18 cores, 64 GB,
macOS (Darwin 25.6), Node 22.23.2, shared with other work.

## Stages (proposed; each is one PR on this fork)

The shortlist proposed a first stage of `fused()` over array loops inside
remeda's own functions. There are none to fuse: remeda's source has no chained
array-method calls (14 non-test files call a single `filter`/`map`/`reduce`
and the like; none chain them), because its hot paths are hand-written loops.
So the fusion work moves to where chains are written, the call sites of
`pipe`.

0. **Integration, no source changes.** unplugin-typesugar in tsdown (Rolldown)
   and vitest. Expected: `dist/` byte-identical, tests unchanged, benches
   unchanged.
1. **What fusion does today, measured, no remeda changes.** The bench's chains
   written with `lazy()`/`fused()`, compiled by typesugar, against remeda's
   `pipe` and the hand-written loop. Port a sample of remeda's lazy-semantics
   tests (invocation counts, early exit, callback `(value, index, data)`
   arguments) to the `lazy()` form to find where the two disagree.
2. **remeda's `pipe` compiled by fusion.** Teach typesugar to recognise
   `pipe(data, ...steps)` where the steps are remeda's lazy functions and
   compile it into one loop, falling back to the runtime `pipe` for anything
   it can't prove equivalent. remeda's own `pipe`/`piped` tests and every lazy
   function's tests are call sites, so the runtime suite run through the
   transformer is the spec. This is mostly typesugar work.
3. **Extension-method syntax for data-last functions.** `purry`-style
   functions called as methods (`users.groupBy(...)`, `xs.chunk(2)`) where the
   name is not a native method. Names that are native methods depend on the
   decision in F2.
4. **`@tailrec` / `comptime`** where they apply (recursive helpers such as
   `isDeepEqual` and `mergeDeep`, constant tables). Likely small.

Stages may be reordered or cut based on what each one teaches; the log
records why.

## Stage log

### Stage 0: integration, no source changes

**Result: `dist/` is byte-identical and every test passes as at v2.60.0.**
With typesugar in the build, all 364 files in `packages/remeda/dist` (181 ESM
`.js`, 181 `.cjs`, `index.d.ts`, `index.d.cts`) are byte-identical to v2.60.0,
in repeated builds, and attw and publint pass. The runtime, type and property
tests give the same results as at v2.60.0. Until the F9 fix,
`src/isArray.test.ts` "should work as type guard in filter" failed, because
typesugar rewrote `Array.isArray(c)` in the test file into a call of remeda's
own one-parameter `isArray` (F2, F9). Vitest's on-disk module cache is turned
off in `vitest.config.ts` (F12).

typesugar: branch `remeda-case-study-fixes`, then `main` at `86bcf8c7` plus
the fix for F3 (`211929e5`). Since the syntax demo the branch is rebased on
`main` at `ba29e82c` and also carries the fixes for F6-F8 (`8e43be90`, which
is what `vendor/typesugar/` now holds); with it the Stage 0 results above are
unchanged (`dist` byte-identical to v2.60.0, the same one runtime failure,
2,751 type tests passing; rerun 2026-11-14). The branch is now rebased on
`main` at `10bb2b79` with the F3 copy dropped (main has it) and carries the
fixes for F6-F9 (`810c4d85`, which `vendor/typesugar/` held until Stage 1; typesugar PR
#106). With it the runtime tests pass as at v2.60.0 (rerun 2026-11-14, with
the module cache off, F12).
Stage 1 re-vendored typesugar `main` at `cb4f75c4` (release 0.2.0, which
includes #103, #104 and #106). With it the Stage 0 results hold (rerun
2026-12-06): `dist` byte-identical to v2.60.0, the same test results, and no
file changed by typesugar.

What changed in the fork (no file under `packages/remeda/src` or
`packages/remeda/test` changed):

- `packages/remeda/tsdown.config.ts`: unplugin-typesugar's Rolldown plugin in
  the second (runtime JS) build step. There is no `unplugin-typesugar/rolldown`
  entry point, so the config takes the `rolldown` factory from the package's
  `unplugin` export (F1). The first step, which emits only declarations, runs
  without it (F4).
- `packages/remeda/vitest.config.ts`: the Vite plugin, ahead of
  `vite-tsconfig-paths`, so test files and the source they import are
  expanded before vitest runs them. `TYPESUGAR_VERBOSE=1` turns on its log in
  both configs. Vitest's on-disk module cache (`fsModuleCache`) is off (F12).
- `case-study/`: the separate package holding the typesugar dependencies (own
  lockfile; remeda's root `package-lock.json` is unchanged), the bench
  (`bench.mjs`, `bench/pipe-chains.mjs`), `scripts/expand.mjs` and
  `experiments/`.
- `vendor/typesugar/`: tarballs, `pack.sh`, `COMMIT`.

Unlike Turf, nothing here runs TypeScript straight from source under Node:
vitest runs tests through Vite's plugins, so typesugar's Node loader (Turf F1)
is not needed.

Numbers (warm runs; `npm run build` median of 3; timings are from the first
Stage 0 run, before F9, and were not remeasured):

|                                                                                                                                              | v2.60.0                                    | Stage 0                                              |
| -------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ | ---------------------------------------------------- |
| `npm run build`                                                                                                                              | 1.75 s                                     | 3.0 s                                                |
| `dist/` (364 files)                                                                                                                          |                                            | byte-identical                                       |
| Runtime tests (`--project runtime`)                                                                                                          | 2,944 pass, 9 expected fail, 1 todo; 3.2 s | 2,944 pass, 9 expected fail, 1 todo; 3.3 s (with F9) |
| Type tests (`--project types`)                                                                                                               | 2,751 pass, no type errors; 1.1 s          | same; 7.1 s                                          |
| Property tests (`--project prop`)                                                                                                            | 30 pass; 0.5 s                             | 30 pass; 1.9 s                                       |
| Files typesugar changes (435 `.ts` files under `src/` and `test/`: 240 source, 179 runtime tests, 16 property tests; `*.test-d.ts` excluded) |                                            | none (F13)                                           |

- Before the F3 fix, with the plugin in both build steps, the build took 72 s
  (median of 3: 71.6, 73.6, 85.0 s) and the runtime tests 57 s. The F3 fix
  brought the build to 40 s; leaving the declarations step without the plugin
  (F4) brought it to 3.0 s. The remaining 1.25 s is mostly building one
  TypeScript Program of 248 files.
- The type tests are slower because vitest still loads every `*.test-d.ts`
  through Vite to collect the tests, so the plugin builds a Program and visits
  each file; tsc then checks the original source, not the expanded one (F5).
- The three files typesugar changes are `src/isArray.test.ts`,
  `src/dropFirstBy.test.ts` and `src/sortBy.test.ts`. In all three a native
  method call became a call of an imported remeda function of the same name:
  `Array.isArray(c)` → `isArray(Array, c)`, `data.filter(f)` →
  `filter(data, f)`, `sortBy(...).map(f)` → `map(sortBy(...), f)`. The last
  two happen to give the same result in those tests; the first does not.
- Benches: see "Stage 0 benches" below.

#### Stage 0 benches

v2.60.0 (A, a fresh worktree) against Stage 0 (B, this checkout's build), 5
rounds, load average 4.3 to 5.8 (`case-study/results/stage-0-sanity/`): all 18
deltas are smaller than their spread, the largest +4.0% (a native control
case). The five control cases that don't use remeda moved −0.2% to +4.0%, so
that is this machine's noise for this suite. As expected for byte-identical
`dist` trees. (The run recorded both sides as `c362e7c` because Stage 0 was
not yet committed; B was the working tree described above.)

#### Baseline for the fusion stages

One run of `case-study/bench/pipe-chains.mjs` on v2.60.0's `dist` (not an A/B;
for orientation only):

| Case (n = 10,000 users unless stated)                |   ops/s |
| ---------------------------------------------------- | ------: |
| remeda `pipe(filter, map, take(10))` (lazy)          |  2.49 M |
| native `filter().map().slice(0, 10)`                 |  0.06 M |
| hand-written loop, same work                         |  29.5 M |
| remeda `pipe(filter, map, take(10))`, n = 10         |   5.9 M |
| native, n = 10                                       |  34.2 M |
| remeda `pipe(filter, map)` (no early exit, not lazy) |  14.2 k |
| native `filter().map()`                              |  66.4 k |
| hand-written loop, same work                         |  92.0 k |
| remeda data-first `map(users, f)`                    | 105.5 k |

Where a chain can stop early, remeda's lazy `pipe` is about 45 times faster
than the native chain and about 12 times slower than the loop that fusion would
emit. Where it can't, `pipe(filter, map)` was 4.7 times slower than native
`filter().map()`, although remeda's data-first `map` alone is faster than
native; why is not yet looked into.

### Syntax demo (before Stage 1)

`case-study/experiments/syntax-remeda.ts` and `syntax-typesugar.ts` do the
same four computations; `syntax-run.ts` runs both on the same 200 users and
prints "same results" (`typesugar run syntax-run.ts -p tsconfig.demo.json`).

| Computation   | remeda today                                                                      | with typesugar                                                | compiles to                             |
| ------------- | --------------------------------------------------------------------------------- | ------------------------------------------------------------- | --------------------------------------- |
| utility chain | `R.pipe(users, R.filter(isActive), R.sortBy(rule), R.groupBy(g), R.mapValues(f))` | `users.filter(isActive).sortBy(rule).groupBy(g).mapValues(f)` | `mapValues(groupBy(sortBy(...), g), f)` |
| one utility   | `R.chunk(users, 25)`                                                              | `users.chunk(25)`                                             | `chunk(users, 25)`                      |
| reduction     | `R.pipe(users, R.filter(p), R.sumBy(f))`                                          | `fused(users.filter(p).map(f).reduce(add, 0))`                | one `for` loop                          |
| early exit    | `R.pipe(users, R.filter(p), R.map(f), R.take(10))`                                | `fused(lazy(users).filter(p).map(f).take(10).toArray())`      | one `for` loop with a counter           |

What it shows:

- Extension methods turn remeda's data-first calls into method calls with no
  runtime cost; the output is the nested data-first call.
- `fused()` fuses native array methods and `lazy()` pipelines, not remeda's
  functions. It replaces remeda's `pipe` for map/filter/take chains instead of
  compiling it; compiling remeda's `pipe` is still Stage 2.
- With the typesugar used first (`211929e5`), method chains through a remeda
  function with a generic return type were not rewritten and threw at runtime
  (F6), and `typesugar check` reported false errors on them (F7, F8). With
  those fixed (`8e43be90`) the chain above is rewritten, runs with the same
  results, and `typesugar check` is clean on every demo and probe file.
- Editors and plain `tsc` still don't know the methods exist (F5).
- Through a generic remeda function, the chain knows the result's shape (an
  array, an object) but not its element type, so an extension that needs a
  specific element type after it (`nums.sortBy(f).sum()`) is a compile
  error that says to call it as a function or annotate a variable.

### Stage 1: what fusion does today, no remeda changes

**Result: compiled by typesugar, `fused()` chains run 6.5 to 15 times faster
than remeda's `pipe` and within 15% of a hand-written loop, but in 9 of 13
behaviour checks at least one fusion form behaves differently from `pipe`**
(F15-F19). Without the
transformer, `lazy()` is about 2.3 times slower than `pipe` (F16).

What was added (no file under `packages/remeda` changed):

- `case-study/stage-1/fusion-chains.ts`: the bench's chains written with
  `fused(lazy(xs)...)`, with `lazy(xs)...` alone (`LazyPipeline` at
  runtime), with `fused(xs.filter(...)...)` over Array methods where they can
  be, and as a hand-written loop.
- `case-study/stage-1/semantics.ts`: 13 behaviour checks. Most are ported
  from remeda's lazy-evaluation tests (`pipe.test.ts`, `map.test.ts`,
  `filter.test.ts`, `take.test.ts`, `find.test.ts`); the rest add what
  remeda's tests don't cover. Each runs remeda's `pipe` and the fusion
  versions, and compares the result and the log of callback calls.
- `case-study/scripts/compile.mjs` compiles a file through typesugar's
  pipeline and TypeScript into an ES module, pointing `remeda` at the built
  `dist`, so both run under plain Node; `case-study/stage-1/run.sh` runs
  both. `case-study/bench/harness.mjs` is the timing loop, now shared with
  `pipe-chains.mjs`.
- `vendor/typesugar/pack.sh` now points `case-study/package.json` at the
  tarballs by package name; its version pattern broke when typesugar's
  packages moved to 0.2.0.

Bench (`case-study/results/stage-1/`, median of 3 runs in one process each;
load average 6 to 9 from other sessions, so only the ratios within a run
matter):

| Chain (n = 10,000 users unless stated) | remeda `pipe` | `fused(lazy(...))` | `lazy(...)` at runtime | `fused(array chain)` |   loop |
| -------------------------------------- | ------------: | -----------------: | ---------------------: | -------------------: | -----: |
| filter, map, take(10)                  |        2.18 M |             23.2 M |                 0.91 M |                      | 27.2 M |
| filter, map, take(10), n = 10          |        5.29 M |             51.8 M |                 2.37 M |                      |        |
| map, filter, map, take(100)            |         174 k |             2.54 M |                        |                      |        |
| filter, find                           |         718 k |             11.0 M |                        |               10.6 M | 10.3 M |
| filter, map (whole array)              |        12.5 k |             81.6 k |                        |                      | 79.2 k |
| filter, sum (whole array)              |        14.9 k |              124 k |                        |                130 k |  130 k |

With the callbacks written inline, filter-map-take(10) ran at 24.2 M, about
the same as with named ones. Native `filter().map()` ran at 58.5 k and native
`filter().map().reduce()` at 42.8 k.

Behaviour (`case-study/results/stage-1/semantics.md`):

| Check                                     | `fused(lazy(...))`                           | `lazy(...)` at runtime       | `fused(array chain)`                     |
| ----------------------------------------- | -------------------------------------------- | ---------------------------- | ---------------------------------------- |
| S1 map, filter, take(2): call count       | same                                         | same                         | can't be written                         |
| S2 two takes: call counts                 | same                                         | same                         | can't be written                         |
| S3 each step's index and `data`           | can't be written                             | can't be written             | differs (not fused, so native semantics) |
| S4 filter's `data` (items so far)         | can't be written                             | can't be written             | differs: gets the whole array            |
| S5 find after map, nothing found          | `null`, not `undefined`                      | `null`                       | same                                     |
| S6 first, nothing left                    | `null`, not `undefined`                      | `null`                       | can't be written                         |
| S7 take(2.5)                              | 3 items, not 2                               | 3 items                      | can't be written                         |
| S8 take(0), take(-1), take(NaN)           | same results; the map before it isn't called | take(NaN) returns every item | can't be written                         |
| S9 call order, nothing can stop early     | item by item, not one step at a time         | item by item                 | item by item                             |
| S10 a Set as input                        | same                                         | same                         | can't be written                         |
| S11 a sparse array                        | holes visited as `undefined`                 | same as fused                | holes visited, unlike native             |
| S12 the input grows during the first step | can't be written                             | can't be written             | appended items visited, unlike native    |
| S13 filter, sum                           | same                                         | same                         | same                                     |

What it shows:

- The speed is there: a fused chain is the hand-written loop, and the loop is
  where the 6.5-15x comes from (F15). Stage 2 can aim at that.
- `lazy()` is not a drop-in for remeda's `pipe`. LazyPipeline's callbacks get
  the value only, `find`/`first` return `null`, `take` rounds a fractional
  count up, and a chain that can't stop early runs item by item where `pipe`
  runs one whole step at a time (F17, F19). So rewriting remeda call sites to
  `lazy()` would change what they do; Stage 2 compiles `pipe` itself, with
  remeda's semantics.
- `fused()` over Array methods is not always equivalent to the native chain
  it replaces (F18).
- Two typesugar problems block Stage 2 as planned: typesugar identifies the
  package a file belongs to from its path (F20), and `fused()` recognises
  `lazy()` by name (F21).

### Stage 2: remeda's `pipe` compiled by typesugar

**Result: with `pipe` compiled, all of remeda's runtime, property and type
tests pass as at v2.60.0, the compiled calls behave like the runtime `pipe`
in all 18 behaviour checks, and chains that can stop early run 7.7 to 12
times faster, at 77-79% of a hand-written loop's speed** (F23). Coverage is
the limit: 23 of the 568 `pipe` calls in remeda's runtime tests compile,
because most use a remeda function other than the five step kinds typesugar
compiles (F24).

typesugar: PEP-068 on branch `pep-068-wave-1-package-identity` (typesugar
PR #122), vendored at `86c8baeb`. It fixes F17, F20 and F21 and adds
`defineLazyPipe`, which compiles a library's `pipe` with that library's
semantics (F19) and leaves a call as written when it can't show the result is
the same. Running remeda's tests through it found F22, fixed on the same
branch.

What changed in the fork:

- `packages/remeda/macros.cjs`: remeda's macros entry. It declares remeda's
  `pipe` and its `map`, `filter`, `take`, `find` and `first` steps with
  `defineLazyPipe(... semantics: "remeda")`. `package.json` exports it as
  `./macros` and names it in `typesugar.macros`; `macros.d.cts` and
  `macros/package.json` keep `attw` passing (F25). `eslint.config.ts` lints
  `macros.cjs` as CommonJS, without type information (it is outside
  `tsconfig.json`, which checks JavaScript as ES modules). Three files, 1.2 kB, are
  added to the published package; `dist/` is unchanged.
- `case-study/scripts/link-fusion.sh`: links the case-study package's
  `@typesugar/fusion` into `packages/remeda/node_modules`, where the macros
  entry resolves it. A remeda release would declare `@typesugar/fusion` as an
  optional peer dependency instead; the fork links it so remeda's root
  lockfile stays unchanged.
- `case-study/stage-2/`: the bench (`pipe-compiled.ts`), the behaviour check
  (`semantics.ts`, Stage 1's S1-S13 plus S14-S18), `run.sh`, and
  `typesugar.config.ts`, written by `typesugar approve-macros`, which approves
  remeda's macros for these files as a consumer would. Stage 1's files
  (`case-study/stage-1/`) don't approve remeda's macros, so they no longer
  compile on this branch; Stage 1 reruns from the `stage-1` branch.
- `case-study/scripts/compile.mjs --plain` strips types without typesugar,
  so one source runs both compiled and with the runtime `pipe`;
  `compare-outcomes.mjs` diffs the two runs.

Tests, with `pipe` compiled (`TYPESUGAR_VERBOSE=1` logs each call left as
written):

| Suite                           | Result                                             | `pipe` calls compiled                                                               |
| ------------------------------- | -------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Runtime (`--project runtime`)   | 2,944 pass, 9 expected fail, 1 todo, as at v2.60.0 | 23 of 568                                                                           |
| Property (`--project prop`)     | 30 pass, as at v2.60.0                             | 1 of 20                                                                             |
| Types (`--project types`)       | 2,751 pass, no type errors, as at v2.60.0          | 15 of 504 (vitest collects the files through the plugin; tsc checks the source, F5) |
| Build (`tsdown`, attw, publint) | passes; `dist/` byte-identical to v2.60.0          | none in remeda's source                                                             |

The compiled calls are mostly in `take.test.ts`, `pipe.test.ts` and
`find.test.ts`, the lazy-evaluation tests that pin `pipe`'s call counts,
indexes and early exit. Why the other 545 were left as written:

| Reason                                                                                   | Calls |
| ---------------------------------------------------------------------------------------- | ----: |
| A step calls a remeda function outside the five kinds (`sortBy`, `chunk`, `add(1)`, ...) |   488 |
| A callback is a parameter, a mock or a call result, so its runtime `length` is unknown   |    55 |
| A spread argument                                                                        |     1 |
| No steps                                                                                 |     1 |

Behaviour (`case-study/results/stage-2/semantics.md`): each check runs the
same source compiled and with the runtime `pipe`, and compares the result and
the log of callback calls. All 18 are the same, including a generator and a
Set typed as arrays (S10, S14, S15), a sparse array (S11), the input growing
during the first step (S12), and per-step indexes and items-so-far (S3, S4,
S16). 16 of the 18 calls compiled; S13 (`sumBy`, not a step kind) and S18 (a
callback with a rest parameter, which could read remeda's sentinel) were left
as written.

Bench (`case-study/results/stage-2/`, median of 3 runs in one process each;
load average 2 to 3):

| Chain (n = 10,000 users unless stated) | runtime `pipe` | compiled `pipe` |               speed-up |    loop |
| -------------------------------------- | -------------: | --------------: | ---------------------: | ------: |
| filter, map, take(10)                  |         2.51 M |          22.2 M |                   8.8× |  28.2 M |
| filter, map, take(10), n = 10          |         5.89 M |          45.4 M |                   7.7× |         |
| map, filter, map, take(100)            |          188 k |          1.91 M |                  10.1× |         |
| filter, find                           |          753 k |          9.17 M |                  12.2× |  11.9 M |
| filter, map (whole array)              |         14.8 k |          15.0 k |                   1.0× |  94.6 k |
| filter, sumBy (whole array)            |         17.0 k |          16.8 k | 1.0× (left as written) | 142.8 k |

A chain that can't stop early is no faster: remeda's `pipe` runs it one whole
step at a time, and callbacks can observe that order (F19, Stage 1's S9), so
the compiled code calls remeda's data-last functions in the same order.

Code size: each compiled call adds 94-143 bytes minified, 34-38 bytes after
gzip (the bench file's 7 compiled calls and the check's 16, against the same
files compiled `--plain`, minified with esbuild). The data-last functions
stay imported for the array branches, so compiling doesn't remove anything
from a bundle.

What it shows:

- Compiling a library's `pipe` with its exact semantics works, and the
  library's own tests are a usable spec: they caught nothing in the emitted
  code, but they did catch F22 in the loader.
- The speed-up is where Stage 1 put it, on chains that stop early; it is
  smaller than `fused(lazy(...))`'s because the compiled code keeps remeda's
  per-step indexes and runtime `Array.isArray` checks.
- Coverage decides the value for real code. F24 lists what would widen it.

### Stage 3 (plan): widen what `pipe` compiles

**Status: designed and measured, not built.** Every count below is an estimate
from a static model until typesugar compiles the calls
([`case-study/results/stage-3/`](case-study/results/stage-3/README.md)).
The flow, step by step, with today beside the proposal:
[`case-study/stage-3/plan.html`](case-study/stage-3/plan.html) (open it in a
browser; click a box).

**Recommendation: aim for calls that get faster, not calls that compile.**
Declaring remeda's eager functions would take remeda's tests from 23 to 366
compiled calls out of 568, and none of the extra ones would run faster. Stage 2
measured a gain only for a run of lazy steps that can stop early (`take`,
`find`, `first`, `takeWhile`, ...). So build three small steps, 3a to 3c, and
decide separately on whole-array chains (3d), which are far more common.

#### What blocks the 488 calls

| Steps typesugar doesn't know, per call                        | Calls |
| ------------------------------------------------------------- | ----: |
| Only eager remeda functions (`splice`, `nthBy`, `chunk`, ...) |   350 |
| Only lazy ones outside the five kinds (`flat`, `drop`, ...)   |    62 |
| A lazy one and a test helper (nearly all `forceFusion()`)     |    58 |
| Only test helpers or other unknown values                     |    18 |

The eager functions that block most calls are `splice` (21), `nthBy` (16),
`firstBy` (14), `chunk` (10) and `pullObject` (9); the lazy ones are
`dropFirstBy` (20), `flat` (17), `dropWhile` (14) and `takeWhile` (9). These
follow the number of test cases each function has, not its use. The full list
is in `coverage-tests.txt`.

Whole calls unlocked, out of 568 test calls and 753 application calls:

| Change                                    | Tests: compiled | Tests: faster | Apps: compiled | Apps: faster |
| ----------------------------------------- | --------------: | ------------: | -------------: | -----------: |
| Today                                     |              23 |             4 |            157 |            8 |
| (a) Eager functions declared              |             366 |             4 |            382 |            8 |
| (b) All 18 other lazy kinds               |              81 |             8 |            220 |           15 |
| (a) and (b), and functions passed by name |             424 |             8 |            497 |           17 |

"Faster" means the call contains an early-exit run that becomes a loop. Each
kind on its own, added to (a) and functions passed by name, in calls compiled:

| Kind                                                      |   Tests |    Apps |
| --------------------------------------------------------- | ------: | ------: |
| `flat`                                                    |     +12 |      +5 |
| `dropFirstBy`                                             |     +11 |       0 |
| `drop`                                                    |      +7 |      +1 |
| `dropWhile`                                               |      +6 |      +1 |
| `zip` / `zipWith`                                         | +6 / +5 |  +1 / 0 |
| `dropLast` / `uniqueWith`                                 | +2 / +2 |   0 / 0 |
| `flatMap`                                                 |      +1 |     +30 |
| `uniqueBy`                                                |      +1 |     +14 |
| `forEach`                                                 |      +1 |      +7 |
| `takeWhile`                                               |      +1 |      +3 |
| `unique`                                                  |       0 |     +17 |
| `difference` / `intersection`                             |   0 / 0 | +1 / +1 |
| `differenceWith` / `intersectionWith` / `mapWithFeedback` | +1 each |  0 each |

#### How the skewed sample changes the order

remeda's tests cover each function about equally, so they rank kinds by how
many cases each has: `flat`, `dropFirstBy`, `drop`. The application files rank
them `flatMap`, `unique`, `uniqueBy`, `forEach`. The order follows the
applications; the tests are used for correctness only.

The applications also show how rare the gain is. 23 of the 753 calls (3%) have
an early-exit run; 207 (27%), in 59 repositories, have two or more lazy steps
in a row that go through the whole array, which 3a to 3c don't speed up.

#### Order

| Step        | What                                                                   | Tests: faster | Apps: faster |
| ----------- | ---------------------------------------------------------------------- | ------------: | -----------: |
| 3a          | Eager functions, functions passed by name, runtime `pipe` for the rest |             4 |           11 |
| 3b          | `drop`, `dropWhile`, `takeWhile`, `forEach`, `unique`, `uniqueBy`      |             5 |           16 |
| 3c          | `flat`, `flatMap`                                                      |             6 |           18 |
| (not built) | The other ten kinds                                                    |             8 |           19 |

- **3a first**, because the later steps depend on it: a run's end is known only
  when the step after it is known to be eager.
- **3b next**: six kinds that each take one item and pass on at most one, so
  they fit the loop as it is.
- **3c after that**: one item can become many, which needs a nested loop.
- **Not the other ten** (`zip`, `zipWith`, `intersection`, `intersectionWith`,
  `difference`, `differenceWith`, `uniqueWith`, `dropLast`, `dropFirstBy`,
  `mapWithFeedback`): together they add one application call. After 3a, a call
  that uses one can still have its other runs compiled.

#### 3a: `defineLazyPipe` and the emitted code

Two optional fields are added. An existing declaration keeps working.

```js
defineLazyPipe({
  module: "remeda",
  pipe: "pipe",
  steps: { map: "map", /* ... */ drop: "drop", flatMap: "flatMap" },
  // New: exports whose data-last form is never lazy, so they end a run.
  eager: ["sortBy", "groupBy", "chunk" /* ... */],
  // New: lazy exports with no emitter. A run that has one goes to `pipe`.
  lazy: ["zip", "difference" /* ... */],
  semantics: "remeda",
});
```

The macro splits the call where remeda's `pipe` does. A run with an early exit
becomes a loop when every step has an emitter and every callback can be read.
Everything between those loops is passed to the runtime `pipe`:

```ts
pipe(users, filter(isAdult), map(name), take(10), sortBy(identity()), join(", "));
// becomes, in outline
const s4 = sortBy(identity()), s5 = join(", ");
const v = /* one loop: filter, map, take */;
return pipe(v, s4, s5);
```

- **A call with no loop is left as written.** It would gain nothing and cost
  34-38 bytes gzipped. Today 19 of the 23 compiled test calls and 149 of the
  157 compiled application calls are like this.
- **Every step argument is still evaluated once, in order, before anything
  runs.** Steps handed to `pipe` are bound to consts, typed from the call.
- **An eager name is trusted only when the overload that was called returns a
  function.** `identity(map(f))` returns the lazy step itself, so a step like
  that leaves the call as written. 110 of the 140 eager exports have a
  data-last overload that qualifies; most of the others are predicates, passed
  by name. The counts above don't apply this check, so they are slightly high.
- **A function passed by name** (`isNullish`, a `const` arrow in the same file)
  has no `lazy` property, so it ends a run too.
- **A step that is still unknown** leaves the call as written, as now, because
  it may be lazy and join its neighbours.

#### 3b and 3c: how each step keeps remeda's semantics

State is created when the run starts, as remeda does, not when the step is
written. Each step counts the items that reach it, and a callback with a third
parameter gets the items so far (F19).

| Step        | In the loop                                                                                                      |
| ----------- | ---------------------------------------------------------------------------------------------------------------- |
| `drop(n)`   | `if (left >= 1) { left -= 1; skip }`. `NaN` and `n < 1` drop nothing; 1.5 drops one                              |
| `dropWhile` | Skip while the predicate holds; after the first failure it isn't called again                                    |
| `takeWhile` | The first failure leaves the loop, without that item. Counts as an early exit                                    |
| `forEach`   | Call, ignore the result, pass the item on                                                                        |
| `unique`    | Skip an item already in a `Set`                                                                                  |
| `uniqueBy`  | The same, on the callback's result                                                                               |
| `flat(d)`   | An array item becomes a nested loop, over the item (`d` 1 or absent) or `item.flat(d - 1)`; `d < 1` passes it on |
| `flatMap`   | The same nested loop over the callback's result, when that is an array                                           |

The nested loop changes how `take` finishes. A `take` before `flatMap` lets
every item that came from its last one through; a `take` after it stops at
once. So each nesting level has its own `done` flag.

These rules, the split at run boundaries, and `take(Infinity)` as a stand-in
for `forceFusion()` were checked against remeda's built `pipe` on random
chains: 43,069 single runs over arrays, generators and Sets, and 56,420 whole
calls, with the same results and callback logs every time. Three deliberate
mistakes (a shared `done` flag, a `dropWhile` that restarts, a `take` that
stops before its last item) each made the check fail. This tests the rules,
not the emitter, which doesn't exist yet
(`case-study/experiments/stage-3-semantics.mjs`).

#### Tests that would show it

1. remeda's runtime, property and type suites, unchanged, as in Stage 2.
2. **A generated copy of the runtime tests with `forceFusion()` replaced by
   `take(Infinity)`.** `forceFusion()` is a test helper typesugar can't read, so
   the 59 calls that use it, remeda's own checks of these kinds, would never
   reach the new code. The copy raises compiled loops in the suite from 6 to 27
   (estimate). The originals stay as they are.
3. The random chains above, run through typesugar instead of the model.
4. The declaration checked against remeda's source: a test that every export is
   listed exactly once, as a step, lazy or eager, and that calling each
   lazy one data-last gives a function with a `lazy` property.
5. In typesugar: one failing test first per rule in the table, plus "left as
   written" tests for `identity(map(f))`, an unknown step and a call with no
   loop.
6. The Stage 2 bench plus a chain for each new kind, on an idle machine.

#### 3d: whole-array chains (needs a decision)

`filter, map` over a whole array is where most application calls are, and the
Stage 2 bench has a hand-written loop at 6.3 times `pipe`'s speed there (94.6 k
against 15.0 k ops/s, n = 10,000). Compiled code can't use one loop today,
because remeda finishes `filter` before it starts `map`, and callbacks can see
that order (F19).

For a callback that only reads properties and applies operators
(`(u) => u.age > 18`), the order shows only through a getter, a proxy, an
object that converts itself to a number or string, or which callback throws
first. 36 application calls in 18 repositories have a whole-array run made only
of such callbacks, 28 of them with 3b's kinds. That is twice as many calls as
all early-exit runs after 3c. It also has to keep Array holes and the input
length fixed at the start, as Array methods do.

#### Decisions for Dean

- **S3-D1. May the compiled code fuse whole-array runs whose callbacks only
  read and compute?** It is the bigger gain, but it stops being exactly
  remeda's behaviour in the cases above. Recommended: yes, as an opt-in field
  the library sets, off by default, after 3a.
- **S3-D2. Leave calls with no loop as written?** `defineLazyPipe`'s types
  don't change, but calls that compile today would stop compiling.
  Recommended: yes.
- **S3-D3. A new step kind stops older typesugar versions.** `defineLazyPipe`
  in the published `@typesugar/fusion` 0.3.0 throws on a kind it doesn't know,
  so a library that declares `drop` breaks builds on 0.3.0; the two new fields
  are ignored there. Recommended: the library raises its optional peer range,
  and later versions treat an unknown kind as `lazy` instead of throwing.

`LazyStepKind` is an exported type, so new kinds also widen it; code that
switches over every kind would need the new cases.

## Findings

_typesugar bugs, gaps and design lessons, each with its status and evidence.
Strength: measured (tested against data) | unverified (plausible, not
checked)._

- **F1 (gap, being merged by the dinero.js study, see F11; measured): unplugin-typesugar has no `./rolldown` entry
  point.** It exports `./vite`, `./webpack`, `./esbuild`, `./rollup` and
  `./tsup`; tsdown, which remeda (and dinero.js and valibot) build with, takes
  Rolldown plugins. The package's root export, `unplugin`, does have a
  `rolldown` factory (unplugin 2), and it works: `unplugin.rolldown(options)`
  in tsdown's `plugins` is what Stage 0 uses. The dinero.js case study, running
  in parallel, found the same gap and added the entry point with docs on its
  typesugar branch `dinero-case-study-fixes` (`02479fc3`, `56e16666`; not
  pushed as of 2026-11-13). Stage 0 keeps the `unplugin.rolldown` form until
  that lands.
- **F2 (design issue, decided 2026-11-14 in F9; measured): importing a function
  named like a native method replaces the native call.** In a file that imports
  remeda's `sort`, typesugar rewrites `xs.sort(cmp)` into `sort(xs, cmp)`;
  likewise `reverse`, `map`, `join` and `Array.isArray(x)` → `isArray(Array,
x)`. The file needs no typesugar import and no macro: having the plugin in
  the build is enough. `case-study/experiments/stage-0-native-shadowing.ts`
  shows the effect, run against the built `dist`:

  |                | `xs.sort(cmp)` then `xs`             | `ys.reverse()` then `ys` | `[1, [2]].filter(x => Array.isArray(x))` |
  | -------------- | ------------------------------------ | ------------------------ | ---------------------------------------- |
  | as written     | `[1, 2, 3]`                          | `[3, 2, 1]`              | `[[2]]`                                  |
  | with typesugar | `[3, 1, 2]` (remeda's `sort` copies) | `[1, 2, 3]`              | `[]`                                     |

  Two rules combine. In `@typesugar/macros` `extension-imports.ts`, "Only a
  bare imported function named after the method (the explicit-override form)
  may shadow a native method", and transformer-core's
  `tryRewriteExtensionMethod` sets `forceRewrite` whenever such an import
  matches. The guide (`docs/guides/extension-methods.md`, "Resolution Order")
  says the opposite: "1. Native property: If `value` has a property `method`,
  use it", with forced rewrites only for `declare global` augmentations. And
  remeda's functions are generic (`sort<T extends IterableContainer>(data: T,
...)`, `isArray<T>(data: ArrayLike<unknown> | T)`), so with type parameters
  erased to their constraints (`core/src/extension-receiver.ts`) they accept
  any receiver, even `ArrayConstructor`. That second part is the open
  generic-extension-receiver decision in typesugar PR #86. For remeda's users
  the effect is that every file importing `map`, `filter`, `sort`, `reverse`,
  `join`, `concat`, `find`, `isArray`, ... has its native calls of those names
  rerouted, some with different results. Options: (a) a native method always
  wins, as the guide says, and an override must be written as a plain call;
  (b) only modules that opt in (`"use extension"`, `@extension`) supply
  extensions through a bare named import, which also answers PR #86's
  question; (c) both. Stage 3 depends on the answer.

- **F3 (bug, fixed; measured): the bundler plugin rebuilt the TypeScript
  Program for every file.** The first transform of each file called
  `pipeline.invalidate(file)` even when the bundler's code was the file on
  disk, and each rebuild re-read every file in the Program from disk (lib and
  `@types` declarations included; `VirtualCompilerHost.getSourceFile` reads a
  file twice when it isn't HKT-preprocessed). remeda's build went from 1.75 s
  to 72 s, the runtime tests from 3.2 s to 57 s; a profile put 54 of 66 s of
  plugin time in `ensureProgram`, mostly file opens, stats and package.json
  parsing. Fix: invalidate only when the code differs from what the Program
  read, as the ESLint processor already does. Commit `58855dfa` on
  `remeda-case-study-fixes` (`211929e5` before the rebase), failing test first, with a changeset. The dinero.js
  study fixed the same bug independently the same day (`56f43c89` on
  `dinero-case-study-fixes`, same approach); only one of the two should land. Not fixed:
  each Program rebuild still re-reads every file from disk; worth a look when
  a rebuild is needed (watch mode).
- **F4 (bug, fixed 2026-11-14, see F10; measured): one plugin instance serving builds that see
  different code for the same file thrashes.** tsdown runs its ESM and CJS
  builds through the same plugin instance. In remeda's declarations step
  (`emitDtsOnly`), one of them hands the plugin each source file's real text
  and the other `rolldown-plugin-dts`'s stub `export {}`, alternately. The
  plugin keeps one "latest code" per file, so every switch invalidates the
  file and rebuilds the Program (40 s of the 72 s), and between switches the
  Program holds `export {}` for that file, so a macro that reads types from
  another file would see an empty module. Workaround here: no plugin in the
  declarations step, which emits only `.d.ts` built by tsc from the files on
  disk. Fix needs per-build state in the plugin (or skipping code that isn't
  the file's TypeScript source); not done. The dinero.js study's
  declaration-file skip (`56e16666`) does not cover this case: here the stub
  arrives under the source file's own `.ts` id. Whether Vite's SSR and client
  builds hit the same thing: unverified.
- **F5 (limit; measured): type tests and `.d.ts` see the unexpanded source.**
  vitest's typecheck mode runs tsc on the original files, and the published
  declarations come from tsc too (Turf F5). Stage 0 is unaffected. It matters
  for Stage 3: a type test that calls a remeda function as a method only
  type-checks if the method is declared somewhere tsc can see.
- **F6 (bug, fixed; measured): a method chain through a generic remeda return type is
  not rewritten, and `typesugar check` passes it.** `users.sortBy(f).groupBy(g)`
  expands to `sortBy(users, f).groupBy(g)`, which throws `TypeError:
sortBy(...).groupBy is not a function` at runtime; the same happens after
  `.chunk(n)` and through a variable (`const s = users.sortBy(f); s.groupBy(g)`).
  `users.groupBy(g).mapValues(f)` and `sortBy(users, f).groupBy(g)` are
  rewritten correctly. Cause, from the code: `inferExtensionCallType` in
  `transformer-core/src/rewriting.ts` takes the return type of an
  uninstantiated generic signature, and remeda's `ReorderedArray<T>` and
  `Chunk<T, N>` are conditional types over `T` that then match no array
  receiver; a variable initialised from an extension call has the checker's
  `any` and is not inferred at all. `typesugar check` reported no error for
  any of these calls. Evidence: `case-study/experiments/syntax-chain-probe.ts`,
  `syntax-chain-probe2.ts`. Fixed in `ba503b37` on `remeda-case-study-fixes`
  (failing tests first, changeset): the return type of a generic signature is
  erased to its type parameters' constraints (a mapped type's apparent type,
  a conditional type's base constraint), only overloads taking the rewritten
  call's argument count are considered (remeda's purried data-last overloads
  come first, and `add(addend)` accepts a number receiver too), and a chained
  call that still can't be rewritten is a compile error instead of a runtime
  TypeError. Limit: the element type is lost (see the syntax demo). All
  probe calls are now rewritten.
- **F7 (bug, fixed; measured): `typesugar check` reports imports used only through
  extension methods as unused.** With remeda's `noUnusedLocals`,
  `import { chunk, groupBy, mapValues } from "remeda"` used only as
  `users.chunk(25)` etc. gives TS6133 (TS6192 when all are unused), in
  `check` and `check --strict`. So a project with `noUnusedLocals` cannot use
  extension methods and keep `check` as its CI gate. Evidence:
  `typesugar check -p case-study/experiments/tsconfig.demo.json`. Fixed in
  `ba503b37` and `8e43be90`: after the expansion, `check`, `build` and `watch`
  drop an unused-import diagnostic for a binding the expansion references
  (a TS6192 with some such bindings becomes TS6133 for the others). The
  editor (language service) path was not checked.
- **F8 (bug, fixed; measured): a method whose name is close to a native one is
  reported as missing.** `users.filter(p).sortBy([f, "desc"])` is rewritten,
  but `typesugar check` reports TS2551 "Property 'sortBy' does not exist ...
  Did you mean 'sort'?", plus TS7006 on the callback parameter: it appears to
  suppress TS2339 for extension calls but not TS2551, which tsc uses when a
  similar name exists. Consistent with that: `users.sortBy(f)` on a
  `ReadonlyArray` (no `sort` member) passes, the same call on `User[]` fails.
  Evidence: `case-study/experiments/syntax-similar-name-probe.ts`. Cause
  confirmed: the ExtensionMethodCall suppression rule handled TS2339 only,
  and its TS7006 case only a callback passed directly as an argument, not one
  inside remeda's tuple rule `[(u) => u.score, "desc"]`. Fixed in `ba503b37`.
- **F9 (design decision and bug, fixed 2026-11-14; measured; rule part superseded by F14 on 2026-12-06): F2 is decided: imports
  decide which name wins, so only the `Array.isArray` rewrite is wrong.**
  Dean's rule (2026-11-14): imports decide symbol scope and which one wins,
  with no hidden exceptions. Under it, a function imported under the local
  name `sort` replaces `xs.sort(...)` in that file by design. Of the three
  remeda files typesugar changes (`case-study/scripts/expand.mjs` over all
  386 files), two follow the rule and their tests pass:
  `dropFirstBy.test.ts` (`data.filter(f)` → `filter(data, f)`) and
  `sortBy.test.ts` (`.map(prop(...))` → `map(..., prop(...))`). The third,
  `isArray.test.ts`, breaks it: `Array.isArray(c)` → `isArray(Array, c)`
  calls remeda's one-parameter `isArray` with two arguments. The cause is
  that `checkImportedSymbolForExtension` (`@typesugar/macros`
  `extension-imports.ts`) checks only that the first parameter accepts the
  receiver, not that the import accepts the rewritten call's argument count.
  An import that can't take the call is not a candidate, so the native
  method is called. The guide's "Resolution Order" says a native method
  always wins, which contradicts the rule and the code. Supersedes the
  options in F2. Fixed in typesugar `810c4d85` (PR #106): an import must take
  the rewritten call's argument count (the receiver plus the call's
  arguments; any count with a spread) to be a candidate, in the rewrite, the
  `typesugar check` suppression rule and the unused-import check alike, and
  the guide's resolution order now states the rule. With it typesugar
  changes only `dropFirstBy.test.ts` and `sortBy.test.ts` (both by design)
  and the `isArray` test passes. The rule part is overtaken by F13.
- **F10 (bug fix and correction to F4; measured): the plugin keeps one
  Program per build, and the Program rebuilds were mostly something else.**
  Fix: typesugar `5566a2a1` on branch `unplugin-shared-instance-builds`. A
  file whose text differs from what a Program already transformed goes to a
  second Program, where it is new, so switching between builds never
  rebuilds, and each build's files are expanded against that build's own
  code. Failing tests first, with a changeset and a docs note that a
  declarations-only step should leave typesugar out. Measured on remeda's
  declarations step with the plugin added
  (`case-study/experiments/f4-declarations-step.config.ts`):
  - on typesugar main, 634 Program builds;
  - with the dinero.js study's `.d.ts` skip, 212, with or without this fix;
  - declarations are identical in all three runs.

  tsdown sends one build's files, then the other's, so each file switches
  once. Most of F4's rebuilds were the plugin-dts virtual `.d.ts` files, not
  switching. What remains is one rebuild the first time the stub build sends
  each file, about 80 ms each in remeda. That is the ordinary cost of a
  changed file. Run times were not comparable: the machine's load average
  was 38-67 during the runs. The F4 workaround (no plugin in the
  declarations step) stays: that step's JavaScript is discarded.

- **F11 (process, 2026-11-14): F1 and F3 have one owner.** On Dean's
  instruction, the dinero.js study merges the shared unplugin fixes.
  - F3: typesugar main already has the same fix (`932d6e55`, from the
    neverthrow study, PR #87), so this study's `58855dfa` is dropped from
    `remeda-case-study-fixes`.
  - F1: the rolldown entry point, the `.d.ts` skip and the node10 types are
    on the dinero.js study's local branch `unplugin-rolldown-dts-node10`,
    based on main `325b018f`.
  - The F4 fix (F10) is stacked on that branch.
  - PRs (2026-11-14): the dinero.js study's branch is typesugar #103; the F4
    fix is #104, stacked on it; this study's F6-F9 fixes are #106, from main.

- **F12 (bug, open; measured): Vitest 5's on-disk module cache serves stale
  typesugar expansions.** Vitest 5 caches transformed modules in
  `node_modules/.vitest-cache` by default (`fsModuleCache`), keyed by the
  file's content and the config, and clears it only when the root's
  dependencies are reinstalled. typesugar's output for a file also depends on
  the files it imports (their types decide what is rewritten) and on the
  typesugar version, neither of which is in the key. After re-vendoring
  typesugar with the F9 fix, `isArray.test.ts` still failed: vitest ran the
  old expansion (`isArray(Array, c)`) from its cache. It passed with
  `--experimental.fsModuleCache=false`, and with any config change (a new
  key). The same goes stale when an imported file's types change and the
  importing file doesn't. Workaround here: `experimental: { fsModuleCache:
false }` in `vitest.config.ts`. Fix in typesugar: unplugin-typesugar's
  Vite plugin can register a cache-key generator under Vitest
  (`configureVitest` → `defineCacheKeyGenerator`) that returns `false` for
  the files it transforms, keeping them out of the cache; not done.

- **F13 (design decision, open for Dean; measured): typesugar main now lets
  a receiver's own method win over every import, the opposite of F9's
  rule.** typesugar PR #102 (neverthrow case study F12) merged on
  2026-11-14 at 12:56 UTC: a callable own member wins over every import, so
  with `import { match }` in scope neverthrow's `result.match(...)` stays its
  method. F9 recorded Dean's rule that imports decide which name wins. PR
  #106 was rebased onto #102 and keeps main's behaviour: the F9 fix is now
  the argument-count check alone, which matters for methods the receiver
  lacks (it picks `R.take(xs, 2)` over a one-parameter `take` import instead
  of reporting an ambiguity), and its guide text no longer says an import
  replaces a native method. Effect here, with `810c4d85` vendored:
  typesugar changes none of the 386 files (F2's `data.filter(f)` and
  `.map(...)` rewrites in `dropFirstBy.test.ts` and `sortBy.test.ts` stay
  native), `dist` is byte-identical to v2.60.0, all three test projects
  pass as at v2.60.0, and the syntax demo still prints "same results" with
  `typesugar check` clean. F2's table
  (`case-study/experiments/stage-0-native-shadowing.ts`) no longer
  reproduces. Which rule holds is Dean's decision.
- **F14 (design decision, decided 2026-12-06; measured): a receiver's own
  method wins over every import, as on typesugar main; F9's rule is
  superseded.** Dean accepted main's rule (F13). It matches Scala 3, Kotlin,
  C# and Rust, where a member always beats an extension or trait method of
  the same name (Kotlin warns that the extension is shadowed). To use the
  import instead, call it as a function (`filter(data, f)`), or import it
  under a name the receiver doesn't have and call that as a method:
  `import { clamp as clip }` then `(42).clip(0, 10)` compiles to
  `clip(42, 0, 10)` (checked on typesugar main 10bb2b79, 2026-12-06). F9's
  argument-count check stays. typesugar #106 merges as it is.
- **F15 (result; measured): fused chains run at hand-written-loop speed.**
  On the Stage 1 bench, `fused(lazy(xs)...)` and `fused(xs.filter(...)...)`
  ran 10.6x (filter, map, take(10)), 15x (filter, find), 6.5x (filter, map
  over the whole array) and 8.3x (filter, sum) faster than remeda's `pipe`,
  and at 85-107% of the hand-written loop's speed (median of 3 runs; min-max in
  `case-study/results/stage-1/bench-summary.md`).
- **F16 (gap; measured): `lazy()` without the transformer is slower than
  remeda's `pipe`.** `LazyPipeline` at runtime ran filter, map, take(10) at
  0.91 M ops/s against `pipe`'s 2.18 M (n = 10,000) and 2.37 M against
  5.29 M (n = 10). The fusion README says `lazy()` gives "runtime fusion"
  without the transformer but doesn't say it is slower than the libraries it
  stands in for. Worth saying in the guide, or making the runtime pipeline
  faster.
- **F17 (bug; measured): `lazy(xs).take(NaN)` returns every item at runtime and
  none when fused.** `fused()` emits `if (count > 0)` before its loop, which
  NaN fails; `LazyPipeline.take` counts down and NaN never reaches zero
  (`semantics.md` S8). The two forms of the same chain must agree. Both also
  take 3 items for `take(2.5)` where remeda and `Array.prototype.slice` take
  2 (S7).
- **F18 (bug; measured): `fused()` over Array methods can change what the
  chain does.** The fused loop runs each item through every step before the
  next item, iterates with `for...of`, and passes the source array to the
  first step's callback. Native methods run one step over the whole array
  at a time, skip holes, and stop at the length they started with. So a
  chain whose callbacks have side effects calls them in a different order
  (S9), a sparse array's holes reach the callbacks as `undefined` (S11), and
  items the first callback appends to the array are visited (S12). The
  fusion guide says a chain that can't be fused without changing its meaning
  is left as written; these three cases are not. The order (S9) matters
  most, because logging or counting callbacks are common; the fix is either
  to fuse only callbacks it can show have no side effects, or to say in the
  guide that `fused()` asks for item-by-item order.
- **F19 (spec for Stage 2; measured): what compiling remeda's `pipe` must
  keep.** From remeda's source and the Stage 1 checks: `pipe` evaluates
  item by item only when a step in the sequence can stop early (`take`,
  `find`, `first`, ...); otherwise it runs one data-first call per step, so
  callbacks run one whole step at a time and Array methods skip holes. In an
  item-by-item sequence, each step counts its own index, a callback that
  declares a third parameter gets the items that reached that step so far
  (not the input), and one that doesn't gets a sentinel that throws when
  read; the decision is made at runtime from the callback's `length`.
  `find` and `first` return `undefined` when nothing is found. `take(n)`
  with `n < 1` or `NaN` returns `[]` but the step before it still runs on
  the first item, and a fractional count rounds down. Any iterable is
  accepted as input. A step that isn't one of remeda's lazy functions ends
  the sequence and is called on the whole value.
- **F20 (bug; measured): typesugar decides which package a file belongs to
  from its path.** `resolveModuleSpecifier` in
  `transformer-core/src/import-resolution.ts` maps any path containing
  `/packages/<name>/` to `@typesugar/<name>`, so remeda's own
  `packages/remeda/src/pipe.ts` is taken to be module `@typesugar/remeda`.
  A macro or step declared for module `remeda` can then never match
  remeda's own source and tests, and any monorepo with a package named like
  a typesugar one (`packages/core`, `packages/std`) is mistaken for
  typesugar. The package should come from the nearest `package.json`'s
  `name`. Stage 2 needs this fixed.
- **F21 (bug; measured): `fused()` recognises a `lazy()` root by name.** It
  checks that the callee is an identifier spelled `lazy` and that the
  result type's symbol is named `LazyPipeline`, so `import { lazy as l }`
  isn't fused and an unrelated `lazy` returning a `LazyPipeline` of its own
  would be. CLAUDE.md asks for identity through the checker. Fix with
  Stage 2.
- **F22 (bug, fixed in typesugar PR #122; measured): a package's own files
  importing it by name hit the approval gate.** remeda's tests import
  `"remeda"` (a tsconfig `paths` entry onto `./src`, for copy-pasteable
  reference implementations). Once remeda declared macros, the loader treated
  that bare import as a dependency, so all 179 runtime test files failed with
  `UnapprovedMacroPackagesError`. A file importing its own package is the
  package's own code, as Node's self-reference is; the loader now treats it
  as project code (`macro-loader.ts`, `ownProjectPackage`). Another package
  importing the name is still gated (`macro-trust.test.ts`).
- **F23 (result; measured): compiled `pipe` behaves like remeda's and runs 7.7
  to 12 times faster where it can stop early.** remeda's runtime (2,944),
  property (30) and type (2,751) tests pass with `pipe` compiled, and 18
  behaviour checks match the runtime `pipe` result for result and call for
  call. On early-exit chains the compiled code ran 7.7-12.2x faster than the
  runtime `pipe` and at 77-79% of the hand-written loop; whole-array chains
  run at the same speed, by design (F19). Each compiled call costs 34-38
  bytes gzipped. Evidence: Stage 2 log, `case-study/results/stage-2/`.
- **F24 (gap; measured): 23 of 568 `pipe` calls in remeda's tests compile.**
  488 of the rest use a remeda function outside the five step kinds, which
  may be lazy at runtime, so the whole call is left as written. Two changes
  would widen it: let the step table declare remeda's eager exports
  (`sortBy`, `chunk`, `add`, ... no `lazy` property) as plain steps, called on
  the current value as `pipe` does; and add more lazy kinds (`drop`,
  `takeWhile`, `flatMap`, `unique`, ...), each with its own emitter and
  checks. The 55 calls with callbacks passed in from elsewhere stay as
  written by design. The remeda test suite is a skewed sample (it tests one
  function per file); application code would need its own count.
  **Proposal superseded by F27 (2026-12-23):** application code was counted,
  and most of the extra calls would not run faster.
- **F25 (gap, documented in typesugar PR #122; measured): a macros entry has to suit the library's packaging
  checks.** typesugar loads a macros entry with `require`, and remeda's build
  runs attw, which rejected an ESM `./macros` export ("untyped", "CJS
  resolves to ESM", "no resolution" under node10). What passes: the entry as
  CommonJS (`macros.cjs`), a `macros.d.cts` stub, and `macros/package.json`
  for node10. typesugar's "Authoring libraries" guide now gives this shape, with
  `@typesugar/fusion` as an optional peer dependency (`04d123b9`).
- **F26 (status; measured): F17, F20 and F21 are fixed in typesugar PR #122**
  (PEP-068 Wave 1), with the tests named there. Stage 2 depends on all three.
- **F27 (result; estimate, supersedes F24's proposal on 2026-12-23): more
  compiled calls would mostly not be faster calls.** Declaring remeda's eager
  functions takes the tests from 23 to 366 compiled calls and the calls
  containing a compiled loop stay at 4. In 753 `pipe` calls from public
  application code, 23 (3%) have a run that can stop early, the only kind
  Stage 2 made faster; 8 of those compile today and 18 would after Stage 3's 3a
  to 3c. F24's counts stand. Evidence: Stage 3 plan,
  `case-study/results/stage-3/`.
- **F28 (gap; estimate): most application chains go through the whole array.**
  207 of the 753 calls (27%), in 59 repositories, have two or more lazy steps
  in a row with no early exit. 36 of them, in 18 repositories, use only
  callbacks that read properties and apply operators, where running item by
  item would be visible only through getters, proxies, conversions or which
  callback throws first. Compiling those is S3-D1.
- **F29 (gap; measured): 59 of remeda's test calls can't reach a new emitter.**
  They use the `forceFusion()` test helper, which typesugar can't read.
  `take(Infinity)` has the same effect (56,420 random chains, no difference),
  so a generated copy of the tests can use it instead.
