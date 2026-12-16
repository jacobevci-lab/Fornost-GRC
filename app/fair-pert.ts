export const currencies = ['TRY', 'USD', 'EUR', 'GBP'] as const;
export type Estimate = {
  currency: (typeof currencies)[number];
  tef: number;
  vulnerability: number;
  minimum: number;
  likely: number;
  maximum: number;
};
export type Scenario = { id: string; estimate: Estimate };
export function readFair(input: unknown): Estimate | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const d = input as Record<string, unknown>,
    keys = ['tef', 'vulnerability', 'minimum', 'likely', 'maximum'];
  if (
    !currencies.some((c) => c === d.currency) ||
    keys.some(
      (k) =>
        !['number', 'string'].includes(typeof d[k]) ||
        !String(d[k]).trim() ||
        !Number.isFinite(Number(d[k])) ||
        Number(d[k]) < 0,
    )
  )
    return null;
  const [tef, vulnerability, minimum, likely, maximum] = keys.map((k) => Number(d[k]));
  if (vulnerability > 100 || tef > 1e6 || maximum > 1e12 || minimum > likely || likely > maximum) return null;
  return { currency: d.currency as Estimate['currency'], tef, vulnerability, minimum, likely, maximum };
}
export function moments(e: Estimate) {
  const lef = (e.tef * e.vulnerability) / 100,
    sle = (e.minimum + 4 * e.likely + e.maximum) / 6;
  return { lef, sle, ale: lef * sle };
}
// Stable independent streams by record. Midpoints avoid log(0).
function random(seed: string) {
  let n = 2166136261;
  for (const c of seed) n = Math.imul(n ^ c.charCodeAt(0), 16777619);
  return () => {
    n = (n + 0x6d2b79f5) | 0;
    let t = n;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (((t ^ (t >>> 14)) >>> 0) + 0.5) / 4294967296;
  };
}
function normal(r: () => number) {
  return Math.sqrt(-2 * Math.log(r())) * Math.cos(2 * Math.PI * r());
}
// Marsaglia-Tsang, both beta-PERT shapes are at least 1.
function gamma(shape: number, r: () => number) {
  const d = shape - 1 / 3,
    c = 1 / Math.sqrt(9 * d);
  for (;;) {
    const x = normal(r),
      v = 1 + c * x;
    if (v <= 0) continue;
    const cube = v * v * v,
      u = r();
    if (u < 1 - 0.0331 * x * x * x * x || Math.log(u) < 0.5 * x * x + d * (1 - cube + Math.log(cube)))
      return d * cube;
  }
}
function poisson(lambda: number, r: () => number) {
  let count = 0;
  while (lambda > 0) {
    const part = Math.min(lambda, 20),
      limit = Math.exp(-part);
    let p = 1,
      k = 0;
    do {
      k++;
      p *= r();
    } while (p > limit);
    count += k - 1;
    lambda -= part;
  }
  return count;
}
type Result = { currency: Estimate['currency']; p95: number | null; trials: number };
export function simulate(items: Scenario[]) {
  const steps = simulationSteps(items);
  for (;;) {
    const next = steps.next();
    if (next.done) return next.value;
  }
}
export function* simulationSteps(items: Scenario[]): Generator<void, Result[]> {
  const results: Result[] = [];
  for (const currency of currencies) {
    const group = items.filter((s) => s.estimate.currency === currency).sort((a, b) => a.id.localeCompare(b.id));
    if (!group.length) continue;
    const rate = group.reduce((sum, x) => sum + moments(x.estimate).lef, 0);
    const unit = group[0].estimate.minimum;
    // For equal deterministic losses the sum is exactly Poisson. Invert its
    // CDF while exp(-rate) is representable without underflow.
    if (rate < 700 && group.every(({ estimate: e }) => e.minimum === unit && e.maximum === unit)) {
      let probability = Math.exp(-rate),
        cdf = probability,
        k = 0;
      while (cdf < 0.95) {
        probability *= rate / ++k;
        cdf += probability;
      }
      results.push({ currency, p95: unit * k, trials: 0 });
      continue;
    }
    const trials = Math.max(5000, Math.min(20000, Math.floor(5e6 / Math.max(1, rate))));
    if (rate * trials > 5e7) {
      results.push({ currency, p95: null, trials: 0 });
      continue;
    }
    const loss = new Float64Array(trials);
    let batch = 0;
    for (const { id, estimate: e } of group) {
      const lef = moments(e).lef;
      if (!lef || !e.maximum) continue;
      const r = random('fair-pert-v1:' + id),
        span = e.maximum - e.minimum;
      const alpha = span ? 1 + (4 * (e.likely - e.minimum)) / span : 1,
        beta = span ? 1 + (4 * (e.maximum - e.likely)) / span : 1;
      for (let i = 0; i < trials; i++) {
        const count = poisson(lef, r);
        batch += 1 + count;
        if (batch >= 20000) {
          batch = 0;
          yield;
        }
        if (!span) {
          loss[i] += count * e.minimum;
          continue;
        }
        for (let j = 0; j < count; j++) {
          const a = gamma(alpha, r),
            b = gamma(beta, r);
          loss[i] += e.minimum + (span * a) / (a + b);
        }
      }
    }
    loss.sort();
    results.push({ currency, p95: loss[Math.ceil(0.95 * trials) - 1], trials });
  }
  return results;
}
