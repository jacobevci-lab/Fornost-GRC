'use client';
import { useId } from 'react';
type Point = { id: string; periodEnd: string; value: number };
export function TrendSparkline({ points, tr, unit }: { points: Point[]; tr: boolean; unit: string }) {
  const title = useId(),
    values = points.filter((p) => Number.isFinite(p.value));
  if (!values.length) return <p>{tr ? 'Dönem okuması yok.' : 'No period readings.'}</p>;
  const min = Math.min(...values.map((p) => p.value)),
    range = Math.max(...values.map((p) => p.value)) - min;
  const xy = values.map((p, i) => ({
    p,
    x: 8 + (values.length === 1 ? 144 : (i * 288) / (values.length - 1)),
    y: range ? 64 - ((p.value - min) / range) * 56 : 36,
  }));
  return (
    <svg
      viewBox="0 0 304 76"
      width="304"
      height="76"
      style={{ maxWidth: '100%', color: 'var(--ws-brand)' }}
      role="img"
      aria-labelledby={title}
    >
      <title id={title}>
        {tr ? 'Dönem trendi' : 'Period trend'} ·{' '}
        {values.map((p) => p.periodEnd + ' ' + p.value + ' ' + unit).join(', ')}
      </title>
      <polyline
        points={xy.map((p) => p.x + ',' + p.y).join(' ')}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
      />
      {xy.map(({ p, x, y }) => (
        <circle key={p.id} cx={x} cy={y} r="3" fill="currentColor">
          <title>
            {p.periodEnd} · {p.value} {unit}
          </title>
        </circle>
      ))}
    </svg>
  );
}
