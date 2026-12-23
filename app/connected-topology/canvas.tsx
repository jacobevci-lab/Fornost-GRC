import { useEffect, useRef, useId, useState } from 'react';
import { relations, type Edge, type Gap, type CanonicalNode as Node } from './engine';
import { gapKey, gapLabels, W, H, type Mode, type layout } from './layout';
const lanes = [
  ['Varlıklar', 'Assets'],
  ['Risk ve uyum', 'Risk & policy'],
  ['Kontroller', 'Controls'],
  ['Kanıt ve test', 'Evidence'],
  ['Bulgular', 'Findings'],
];
type Camera = { x: number; y: number; z: number };
export function Canvas({
  scene,
  n,
  mode,
  tr,
  active,
  edge,
  gap,
  pick,
  link,
  inspect,
}: {
  scene: ReturnType<typeof layout>;
  n: Node;
  mode: Mode;
  tr: boolean;
  active: boolean;
  edge?: Edge;
  gap?: Gap;
  pick: (node: Node) => void;
  link: (e: Edge) => void;
  inspect: (gap: Gap) => void;
}) {
  const stage = useRef<HTMLDivElement>(null),
    marker = useId().replaceAll(':', '');
  const [size, resize] = useState({ w: 0, h: 0 }),
    [camera, set] = useState<Camera>(),
    [hover, point] = useState('');
  const drag = useRef<{ x: number; y: number } | null>(null);
  const { width, height, tiles, lines, chain } = scene;
  const fit = Math.min((size.w - 8) / width, (size.h - 8) / height, 1.15);
  const { x, y, z } = camera ?? { x: 0, y: 0, z: Math.max(0.1, fit) };
  useEffect(() => {
    const el = stage.current!;
    const observer = new ResizeObserver(() => {
      if (el.clientWidth) resize({ w: el.clientWidth, h: el.clientHeight });
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const el = stage.current!;
    function wheel(event: WheelEvent) {
      event.preventDefault();
      const bounds = el.getBoundingClientRect();
      const next = Math.max(0.35, Math.min(2, z * Math.exp(-event.deltaY * 0.0015)));
      set({
        z: next,
        x: x + (event.clientX - bounds.left - size.w / 2 - x) * (1 - next / z),
        y: y + (event.clientY - bounds.top - size.h / 2 - y) * (1 - next / z),
      });
    }
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, [x, y, z, size]);
  const title = (e: Edge) => e.from.code + ' · ' + relations[e.relation][tr ? 0 : 1] + ' → ' + e.to.code;
  const over = lines.find((l) => l.edge?.id === hover)?.edge;
  const radar = mode === 'radar';
  return (
    <>
      <div className="fw-line fw-zoom">
        <button
          aria-label={tr ? 'Uzaklaştır' : 'Zoom out'}
          disabled={z <= 0.35}
          onClick={() => set({ x, y, z: Math.max(0.35, z - 0.1) })}
        >
          −
        </button>
        <code>{Math.round(z * 100)}%</code>
        <button
          aria-label={tr ? 'Yakınlaştır' : 'Zoom in'}
          disabled={z >= 2}
          onClick={() => set({ x, y, z: Math.min(2, z + 0.1) })}
        >
          +
        </button>
        <button onClick={() => set(undefined)}>{tr ? 'Sığdır' : 'Fit'}</button>
        <button onClick={() => set({ x: 0, y: 0, z: 1 })}>{tr ? 'Sıfırla' : 'Reset'}</button>
        <span role="status">
          {over
            ? title(over)
            : tiles.filter((a) => !a.gap).length + ' / ' + scene.total + (tr ? ' kayıt' : ' records')}
        </span>
      </div>
      <div
        className="fw-stage"
        ref={stage}
        tabIndex={0}
        aria-label={tr ? 'Harita' : 'Map'}
        role="region"
        onKeyDown={(e) => {
          if (e.target !== e.currentTarget) return;
          const delta = (
            { ArrowLeft: [32, 0], ArrowRight: [-32, 0], ArrowDown: [0, -32], ArrowUp: [0, 32] } as Record<
              string,
              number[]
            >
          )[e.key];
          if (delta) {
            e.preventDefault();
            set({ x: x + delta[0], y: y + delta[1], z });
          }
        }}
        onPointerDown={(e) => {
          if (e.button || (e.target as Element).closest('button,[role=button]')) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { x: e.clientX - x, y: e.clientY - y };
        }}
        onPointerMove={(e) => {
          if (drag.current) set({ x: e.clientX - drag.current.x, y: e.clientY - drag.current.y, z });
        }}
        onLostPointerCapture={() => {
          drag.current = null;
        }}
      >
        <div
          className="fw-plane"
          style={{
            width,
            height,
            transform: 'translate(-50%,-50%) translate(' + x + 'px,' + y + 'px) scale(' + z + ')',
          }}
        >
          {!radar &&
            lanes.map((label, i) => (
              <div className="fw-band" key={i} data-mode={mode} style={{ top: i * 113 }}>
                <span className="fw-layer">
                  L{i + 1} {label[tr ? 0 : 1]}
                </span>
              </div>
            ))}
          <svg width={width} height={height}>
            <defs>
              <marker id={marker} markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
                <path d="M0 0L6 3L0 6Z" fill="var(--fw-accent)" />
              </marker>
            </defs>
            {radar &&
              [127, 207].map((r) => (
                <circle
                  key={r}
                  cx={width / 2}
                  cy={height / 2}
                  r={r}
                  fill="none"
                  stroke="var(--fw-line)"
                  strokeDasharray="4 4"
                />
              ))}
            {lines.map(({ edge: e, gap: m, d, active: on }) => {
              const hot = e && (hover === e.id || (active && on) || e === edge);
              return (
                <g key={e?.id ?? gapKey(m!)}>
                  <path
                    d={d}
                    fill="none"
                    stroke={hot ? 'var(--fw-accent)' : active && !on ? 'var(--fw-line)' : 'var(--fw-soft)'}
                    strokeWidth={hot ? 2 : 1.15}
                    strokeDasharray={m ? '4 3' : undefined}
                    markerEnd={hot ? 'url(#' + marker + ')' : undefined}
                  />
                  {e && (
                    <path
                      role="button"
                      tabIndex={0}
                      aria-label={title(e)}
                      aria-pressed={edge === e}
                      className="fw-hit"
                      d={d}
                      stroke="transparent"
                      strokeWidth={13}
                      fill="none"
                      onPointerEnter={() => point(e.id)}
                      onPointerLeave={() => point('')}
                      onFocus={() => point(e.id)}
                      onBlur={() => point('')}
                      onClick={() => link(e)}
                      onKeyDown={(event) => {
                        if (['Enter', ' '].includes(event.key)) {
                          event.preventDefault();
                          link(e);
                        }
                      }}
                    >
                      <title>{title(e)}</title>
                    </path>
                  )}
                </g>
              );
            })}
          </svg>
          {tiles.map(({ id, x: left, y: top, layer, node: a, gap: m }) => {
            const name = m ? gapLabels[m.kind][tr ? 0 : 1] : a.title;
            return (
              <button
                className="fw-tile"
                key={id}
                style={{ left, top, width: W, height: H }}
                data-ghost={!!m}
                data-dim={active && !chain.ids.has(a.id)}
                data-chain={active && chain.ids.has(a.id)}
                aria-pressed={m ? gap === m : !gap && !edge && a === n}
                title={a.code + ' · ' + name + ' · ' + a.statusLabel}
                onClick={() => (m ? inspect(m) : pick(a))}
              >
                <code>
                  L{layer + 1} · {a.code}
                </code>
                <strong>{name}</strong>
                <span className="fw-badge" data-state={m ? 'warning' : a.tone}>
                  {m ? (tr ? 'Hayalet Boşluk' : 'Ghost Gap') : a.statusLabel}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </>
  );
}
