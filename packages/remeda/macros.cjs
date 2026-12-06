// typesugar (case study, Stage 2; PEP-068): remeda's macros entry. It tells
// typesugar which of remeda's exports are lazy pipeline steps, so a
// `pipe(data, filter(f), map(g), take(n))` call compiles to one loop that
// behaves exactly like the runtime `pipe` (the call is left as written when
// that can't be shown). Loaded by typesugar at compile time only; nothing at
// runtime imports it. CommonJS because typesugar loads macros entries with
// `require`.
//
// `semantics: "remeda"` is the behaviour of remeda's `pipe` as of 2.60
// (`pipe.ts`, `internal/fusedSequence.ts`): a release that changes how `pipe`
// runs lazy steps must update or drop this file.
"use strict";

const { defineLazyPipe } = require("@typesugar/fusion/macros");

defineLazyPipe({
  module: "remeda",
  pipe: "pipe",
  steps: {
    map: "map",
    filter: "filter",
    take: "take",
    find: "find",
    first: "first",
  },
  semantics: "remeda",
});
