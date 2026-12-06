// Timing loop shared by the case-study benches: warm up, calibrate to about
// 100 ms per sample, take 10 samples, print mean ops/sec and the 95% margin.

let sink = 0;
function consume(v) {
  if (Array.isArray(v)) sink += v.length;
  else if (typeof v === "number") sink += v;
  else if (v && typeof v === "object") sink += 1;
}

/** Iterations that take about `ms` milliseconds. */
function calibrate(fn, ms) {
  let n = 1;
  for (;;) {
    const t0 = performance.now();
    for (let i = 0; i < n; i++) consume(fn());
    const dt = performance.now() - t0;
    if (dt >= ms / 4) return Math.max(1, Math.round((n * ms) / dt));
    n *= 2;
  }
}

const SAMPLES = 10;
const SAMPLE_MS = 100;

/** Runs each case and prints one line per case in benchmark.js's format. */
export function run(cases, only) {
  for (const [name, fn] of Object.entries(cases)) {
    if (only && !name.includes(only)) continue;
    // Warm up, so the samples measure optimised code.
    const warm = performance.now();
    while (performance.now() - warm < 200) consume(fn());
    const n = calibrate(fn, SAMPLE_MS);
    const hz = [];
    for (let s = 0; s < SAMPLES; s++) {
      const t0 = performance.now();
      for (let i = 0; i < n; i++) consume(fn());
      hz.push((n * 1000) / (performance.now() - t0));
    }
    const mean = hz.reduce((a, b) => a + b, 0) / hz.length;
    const sd = Math.sqrt(
      hz.reduce((a, b) => a + (b - mean) ** 2, 0) / (hz.length - 1),
    );
    // 95% margin of error, t-distribution with 9 degrees of freedom.
    const rme = ((2.262 * sd) / Math.sqrt(hz.length) / mean) * 100;
    console.log(
      `${name} x ${Math.round(mean).toLocaleString("en-US")} ops/sec ±${rme.toFixed(2)}% (${hz.length} runs sampled)`,
    );
  }
  if (sink === 0.5) console.log("unreachable");
}
