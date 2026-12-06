| Scenario                                                           | Compiled vs runtime `pipe` |
| ------------------------------------------------------------------ | -------------------------- |
| S1 map, filter, take(2): calls                                     | same                       |
| S2 map, take(4), map, take(2): calls                               | same                       |
| S3 each step's index and data, in a lazy sequence                  | same                       |
| S4 filter's data argument, in a lazy sequence                      | same                       |
| S5 find after map, nothing found                                   | same                       |
| S6 first after a filter that removes everything                    | same                       |
| S7 take(2.5)                                                       | same                       |
| S8 take(0), take(-1), take(NaN)                                    | same                       |
| S9 order of calls when nothing can stop early                      | same                       |
| S10 a Set as the input                                             | same                       |
| S11 a sparse array, nothing can stop early                         | same                       |
| S12 the input grows while the first step runs                      | same                       |
| S13 filter then sum                                                | same                       |
| S14 a generator typed as an array, map then take                   | same                       |
| S15 a lone filter on an iterator                                   | same                       |
| S16 filter, map, find: indexes per step                            | same                       |
| S17 a plain function between lazy runs                             | same                       |
| S18 a callback that reads a third argument it gets as the sentinel | same                       |

18 scenarios, 0 differ. 16 of 18 `R.pipe` calls compiled, 2 left as written.
