# Stage 3 coverage estimates (23 December 2026)

Predicted by `case-study/scripts/pipe-coverage.mjs`, a static model of
typesugar's `lazy-pipe.ts`. Nothing here was compiled. On remeda's runtime
tests the model's "today" row matches the counts typesugar logged in Stage 2:
568 calls, 23 compiled, 488 blocked on a step, 55 on a callback, 1 on a
spread, 1 with no steps.

| File                              | Input                                                                            |
| --------------------------------- | -------------------------------------------------------------------------------- |
| `coverage-tests.txt`              | remeda's source and runtime tests                                                |
| `coverage-tests-force-fusion.txt` | the same, with the tests' `forceFusion()` helper read as `take(Infinity)`        |
| `coverage-apps.txt`               | 559 distinct public files from 160 repositories, 753 `pipe` calls in 142 of them |

The application files come from `case-study/scripts/sample-apps.sh` (GitHub code
search). Limits of the sample: the search decides which 596 matches it
returns; some repositories copy each other's code, so repository counts are
given beside call counts; and a few of the repositories are remeda-like
libraries' own tests and benchmarks.

"Compiled" counts calls the macro would rewrite. "Early-exit run compiled"
counts calls that would contain a loop, which is where Stage 2 measured a
speed-up.
