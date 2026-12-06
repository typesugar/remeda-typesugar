Median of 3 runs (min-max).

| Case                                                    |   ops/s |         min-max |
| ------------------------------------------------------- | ------: | --------------: |
| remeda pipe filter-map-take(10) n=10k                   |  2.18 M |   2.05 M-2.30 M |
| fused lazy filter-map-take(10) n=10k                    | 23.23 M | 23.04 M-24.95 M |
| lazy (runtime) filter-map-take(10) n=10k                | 914.1 k | 879.7 k-980.5 k |
| fused lazy, inline callbacks, filter-map-take(10) n=10k | 24.17 M | 24.05 M-24.91 M |
| loop filter-map-take(10) n=10k                          | 27.16 M | 26.60 M-27.34 M |
| remeda pipe filter-map-take(10) n=10                    |  5.29 M |   5.10 M-5.44 M |
| fused lazy filter-map-take(10) n=10                     | 51.83 M | 50.25 M-53.95 M |
| lazy (runtime) filter-map-take(10) n=10                 |  2.37 M |   2.25 M-2.42 M |
| remeda pipe map-filter-map-take(100) n=10k              | 174.4 k | 153.1 k-175.8 k |
| fused lazy map-filter-map-take(100) n=10k               |  2.54 M |   2.25 M-2.55 M |
| remeda pipe filter-find n=10k                           | 718.3 k | 637.5 k-729.5 k |
| fused lazy filter-find n=10k                            | 10.98 M |  9.93 M-11.13 M |
| fused array filter-find n=10k                           | 10.55 M | 10.52 M-10.75 M |
| loop filter-find n=10k                                  | 10.34 M | 10.08 M-11.11 M |
| remeda pipe filter-map n=10k                            |  12.5 k |   11.7 k-13.7 k |
| fused lazy filter-map n=10k                             |  81.6 k |   75.0 k-86.6 k |
| native filter-map n=10k                                 |  58.5 k |   55.6 k-62.8 k |
| loop filter-map n=10k                                   |  79.2 k |   71.7 k-88.4 k |
| remeda pipe filter-sumBy n=10k                          |  14.9 k |   14.7 k-15.2 k |
| fused lazy filter-map-sum n=10k                         | 123.9 k | 114.1 k-133.4 k |
| fused array filter-map-reduce n=10k                     | 130.1 k | 120.7 k-133.8 k |
| native filter-map-reduce n=10k                          |  42.8 k |   38.2 k-43.4 k |
| loop filter-sum n=10k                                   | 129.9 k | 128.7 k-133.0 k |
