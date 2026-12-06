# Stage 2 test runs (typesugar 86c8baeb, TYPESUGAR_VERBOSE=1, macros.cjs)

## runtime

Test Files 179 passed (179)
Tests 2944 passed | 9 expected fail | 1 todo (2954)
pipe expansions: 568
left as written: 545

## prop

Test Files 16 passed (16)
Tests 30 passed (30)
pipe expansions: 20
left as written: 19

## types

Test Files 156 passed (156)
Tests 2751 passed (2751)
Type Errors no errors
pipe expansions: 504
left as written: 489

## left-as-written reasons (runtime)

488 a step that isn't a call of a declared step function
55 a callback that isn't a function literal or a const-bound one (its runtime `length` decides what remeda passes)
1 no steps
1 a spread argument
