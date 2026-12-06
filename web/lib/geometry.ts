/** Linear scale, d3-style, without the dependency. */
export type Scale = ((v: number) => number) & { invert: (p: number) => number };

export function linear([d0, d1]: [number, number], [r0, r1]: [number, number]): Scale {
  const k = (r1 - r0) / (d1 - d0);
  const s = ((v: number) => r0 + (v - d0) * k) as Scale;
  s.invert = (p: number) => d0 + (p - r0) / k;
  return s;
}

/** Sample `fn` over the x-scale's domain and return an SVG polyline path. */
export function linePath(fn: (x: number) => number, x: Scale, y: Scale, [a, b]: [number, number], n = 160): string {
  let d = "";
  for (let i = 0; i <= n; i++) {
    const v = a + ((b - a) * i) / n;
    d += `${i ? "L" : "M"}${x(v).toFixed(2)},${y(fn(v)).toFixed(2)}`;
  }
  return d;
}

/** Same as linePath, closed down to `baseline` so it can be filled. */
export function areaPath(fn: (x: number) => number, x: Scale, y: Scale, domain: [number, number], baseline: number, n = 160): string {
  const line = linePath(fn, x, y, domain, n);
  return `${line}L${x(domain[1]).toFixed(2)},${baseline.toFixed(2)}L${x(domain[0]).toFixed(2)},${baseline.toFixed(2)}Z`;
}

/** "Nice" tick values for an axis: 1, 2, 2.5 or 5 times a power of ten. */
export function niceTicks([a, b]: [number, number], count = 6): number[] {
  const raw = (b - a) / count;
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * p).find((s) => s >= raw) ?? 10 * p;
  const out: number[] = [];
  for (let v = Math.ceil(a / step) * step; v <= b; v += step) out.push(Number(v.toFixed(10)));
  return out;
}
