Median of 3 runs (min-max).

| Case                                         |   ops/s |         min-max |
| -------------------------------------------- | ------: | --------------: |
| runtime pipe filter-map-take(10) n=10k       |  2.51 M |   2.48 M-2.52 M |
| compiled pipe filter-map-take(10) n=10k      | 22.17 M | 22.03 M-22.38 M |
| loop filter-map-take(10) n=10k               | 28.22 M | 28.06 M-29.00 M |
| runtime pipe filter-map-take(10) n=10        |  5.89 M |   5.88 M-5.91 M |
| compiled pipe filter-map-take(10) n=10       | 45.35 M | 44.93 M-45.47 M |
| runtime pipe map-filter-map-take(100) n=10k  | 188.3 k | 187.4 k-188.5 k |
| compiled pipe map-filter-map-take(100) n=10k |  1.91 M |   1.91 M-1.92 M |
| runtime pipe filter-find n=10k               | 752.6 k | 743.2 k-757.4 k |
| compiled pipe filter-find n=10k              |  9.17 M |   9.02 M-9.18 M |
| loop filter-find n=10k                       | 11.86 M | 11.83 M-12.11 M |
| runtime pipe filter-map n=10k                |  14.8 k |   14.6 k-15.0 k |
| compiled pipe filter-map n=10k               |  15.0 k |   15.0 k-15.1 k |
| loop filter-map n=10k                        |  94.6 k |   94.3 k-94.7 k |
| runtime pipe filter-sumBy n=10k              |  17.0 k |   16.6 k-17.1 k |
| compiled pipe filter-sumBy n=10k             |  16.8 k |   16.3 k-17.1 k |
| loop filter-sum n=10k                        | 142.8 k | 142.5 k-145.6 k |
