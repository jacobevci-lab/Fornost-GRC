import { useEffect, useMemo, useRef, useState } from 'react';
import NavIcon from '../nav-icon';
import {
  types,
  relations,
  topology,
  walk,
  curve,
  weak,
  fitZoom,
  spread,
  NODE_WIDTH,
  type Graph,
  type CanonicalNode as Node,
  type Edge,
  type Gap,
} from './engine';

const lanes = [
  ['Varlıklar ve Sistemler', 'Assets and systems'],
  ['Riskler ve Maddeler', 'Risks and clauses'],
  ['Kontroller ve YZ Kapıları', 'Controls and AI gates'],
  ['Kanıt ve Testler', 'Evidence and tests'],
  ['Bulgular ve CAPA', 'Findings and CAPA'],
];
export function StatusChip({ n }: { n: Node }) {
  return (
    <span className="ct-status" data-tone={n.tone} title={n.statusLabel}>
      {n.statusLabel}
    </span>
  );
}
type Props = {
  tr: boolean;
  g: Graph;
  n: Node;
  complete: boolean;
  scope: boolean;
  setScope: (scope: boolean) => void;
  focus: (node: Node) => void;
  open: (node: Node) => void;
  solve: (gap: Gap) => void;
  can: (node: Node) => boolean;
  selected?: Edge;
  select: (e: Edge) => void;
};
export function Canvas({ tr, g, n, complete, scope, setScope, focus, open, solve, can, selected, select }: Props) {
  const layout = useMemo(() => topology(g, n.id, scope, complete), [g, n.id, scope, complete]);
  const viewport = useRef<HTMLDivElement>(null);
  const drag = useRef<{ pointer: number; x: number; y: number } | null>(null);
  const [size, measure] = useState({ width: 0, height: 0 }),
    [zoom, scale] = useState<number | 'fit'>(),
    [panning, pan] = useState(false),
    [hover, over] = useState(''),
    [line, highlight] = useState('');
  useEffect(() => {
    const el = viewport.current!;
    const observer = new ResizeObserver(() => {
      const width = el.clientWidth,
        height = el.clientHeight;
      measure((prev) => (prev.width === width && prev.height === height ? prev : { width, height }));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  // Start at a readable scale for large portfolios. Explicit Fit can show the entire dataset.
  const fit = fitZoom(layout, size);
  const z = zoom === 'fit' ? fit : (zoom ?? Math.max(0.55, fit));
  const t = useMemo(() => spread(layout, size, z), [layout, size, z]);
  const stopDrag = () => {
    drag.current = null;
    pan(false);
  };
  const chain = useMemo(
    () => (hover ? new Set([...walk(g, hover, 'up').keys(), ...walk(g, hover, 'down').keys()]) : null),
    [g, hover],
  );
  useEffect(() => {
    const el = viewport.current,
      box = t.boxes.get(n.id);
    if (el && box) {
      el.scrollTop = 0;
      el.scrollLeft = Math.max(0, (box.x + 90) * z - el.clientWidth / 2);
    }
  }, [n.id, t, z]);
  const file = tr ? 'Dosyayı aç' : 'Open file';
  const step = (d: number) => scale(Math.max(0.55, Math.min(1.25, Math.round((z + d) * 100) / 100)));
  return (
    <>
      <div className="ct-row ct-tools">
        <div className="ct-row">
          <button aria-pressed={!scope} onClick={() => setScope(false)}>
            {tr ? 'Odak Zinciri' : 'Focus chain'}
          </button>
          <button aria-pressed={scope} onClick={() => setScope(true)}>
            {tr ? 'Tam Kapsam' : 'Full scope'}
          </button>
        </div>
        <small>
          {t.nodes.length} {tr ? 'düğüm' : 'nodes'} · {t.edges.length} {tr ? 'bağ' : 'links'}
        </small>
        <div className="ct-row">
          <button aria-label={tr ? 'Uzaklaştır' : 'Zoom out'} disabled={z <= 0.55} onClick={() => step(-0.1)}>
            −
          </button>
          <span className="ct-id font-mono">{Math.round(100 * z)}%</span>
          <button aria-label={tr ? 'Yakınlaştır' : 'Zoom in'} disabled={z >= 1.25} onClick={() => step(0.1)}>
            +
          </button>
          <button onClick={() => scale('fit')}>{tr ? 'Sığdır' : 'Fit'}</button>
        </div>
      </div>
      <div
        className="ct-viewport"
        ref={viewport}
        data-panning={panning}
        onPointerDown={(event) => {
          if (
            event.pointerType !== 'mouse' ||
            event.button !== 0 ||
            !event.isPrimary ||
            (event.target as Element).closest('button, [role="button"], .ct-card, .ct-label')
          )
            return;
          const el = event.currentTarget;
          event.preventDefault();
          el.setPointerCapture(event.pointerId);
          drag.current = {
            pointer: event.pointerId,
            x: el.scrollLeft + event.clientX,
            y: el.scrollTop + event.clientY,
          };
          pan(true);
        }}
        onPointerMove={(event) => {
          if (drag.current?.pointer !== event.pointerId) return;
          event.currentTarget.scrollLeft = drag.current.x - event.clientX;
          event.currentTarget.scrollTop = drag.current.y - event.clientY;
        }}
        onPointerUp={stopDrag}
        onPointerCancel={stopDrag}
        onLostPointerCapture={stopDrag}
      >
        <div style={{ width: t.width * z, height: t.height * z, overflow: 'hidden' }}>
          <div className="ct-stage" style={{ width: t.width, height: t.height, transform: 'scale(' + z + ')' }}>
            {t.cols.map((c, i) => (
              <div className="ct-lane" key={c} style={{ left: t.left[i] - 10 }}>
                <span className="ct-id font-mono">L{c + 1}</span> {lanes[c][tr ? 0 : 1]}
              </div>
            ))}
            <svg width={t.width} height={t.height}>
              {Array.from(
                t.boxes,
                ([id, b]) =>
                  b.gap && (
                    <path
                      key={id}
                      d={curve(t.boxes.get(b.gap.node.id)!, b).d}
                      stroke="var(--ws-danger)"
                      strokeDasharray="4 4"
                      opacity={!chain || chain.has(b.gap.node.id) ? 1 : 0.25}
                    />
                  ),
              )}
              {t.edges.map((e) => {
                const { d, x, y } = curve(t.boxes.get(e.from.id)!, t.boxes.get(e.to.id)!, t.step),
                  bad = weak(e.from) || weak(e.to),
                  direct = e.from.id === n.id || e.to.id === n.id,
                  active = (chain?.has(e.from.id) && chain.has(e.to.id)) || line === e.id || selected?.id === e.id;
                const label = relations[e.relation][tr ? 0 : 1];
                return (
                  <g
                    key={e.id}
                    data-direct={direct}
                    opacity={active || direct ? 1 : chain ? 0.25 : 0.42}
                    onMouseEnter={() => highlight(e.id)}
                    onMouseLeave={() => highlight('')}
                    onFocus={() => highlight(e.id)}
                    onBlur={() => highlight('')}
                  >
                    <path
                      role="button"
                      tabIndex={0}
                      aria-label={e.from.code + ' → ' + label + ' → ' + e.to.code}
                      d={d}
                      stroke="transparent"
                      strokeWidth={14}
                      onClick={() => select(e)}
                      onKeyDown={(ev) => {
                        if (['Enter', ' '].includes(ev.key)) {
                          ev.preventDefault();
                          select(e);
                        }
                      }}
                    />
                    <path
                      d={d}
                      stroke={
                        bad ? 'var(--ws-warning)' : active || direct ? 'var(--ws-primary)' : 'var(--ws-line-strong)'
                      }
                      strokeDasharray={bad ? '6 3' : undefined}
                      strokeWidth={direct ? 2 : active ? 2.5 : 1.5}
                      vectorEffect="non-scaling-stroke"
                      pointerEvents="none"
                    />
                    {(active || direct) && (
                      <g className="ct-label" onClick={() => select(e)}>
                        <rect
                          x={x - 51}
                          y={y - 10}
                          width={102}
                          height={20}
                          rx={5}
                          fill="var(--ws-surface)"
                          stroke="var(--ws-line)"
                        />
                        <text x={x} y={y + 4} textAnchor="middle" fill="var(--ws-ink)">
                          {label}
                        </text>
                      </g>
                    )}
                  </g>
                );
              })}
            </svg>
            {Array.from(t.boxes, ([id, b]) => {
              const pos = {
                left: b.x,
                top: b.y,
                height: b.height,
                width: NODE_WIDTH,
                opacity: chain && !chain.has(b.gap?.node.id || id) ? 0.36 : 1,
              };
              const a = b.node,
                gap = b.gap;
              if (gap)
                return (
                  <button
                    key={id}
                    data-ghost="true"
                    className="ct-ghost"
                    style={pos}
                    disabled={!can(gap.node)}
                    onClick={() => solve(gap)}
                  >
                    <span className="ct-id font-mono">{gap.node.code}</span>
                    {gap.kind === 'missing_control'
                      ? tr
                        ? 'Eksik Kontrol Bağla'
                        : 'Link missing control'
                      : gap.kind === 'missing_evidence'
                        ? tr
                          ? 'Eksik Kanıt Bağla'
                          : 'Link missing evidence'
                        : tr
                          ? 'Test Eksikliği'
                          : 'Missing test'}
                  </button>
                );
              return (
                a && (
                  <div
                    key={id}
                    className="ct-card"
                    data-tone={a.tone}
                    data-focused={id === n.id}
                    data-module={a.moduleId}
                    data-entity={a.entityType}
                    data-layer={types[a.entityType][4] + 1}
                    data-hop={t.hops.get(id)}
                    style={pos}
                    onMouseEnter={() => over(id)}
                    onMouseLeave={() => over('')}
                    onFocus={() => over(id)}
                    onBlur={() => over('')}
                  >
                    <button className="ct-main" onClick={() => focus(a)} title={a.title}>
                      <span>
                        <NavIcon module={types[a.entityType][3]} />
                        <span className="ct-id font-mono">{a.code}</span>
                        <small>{types[a.entityType][tr ? 1 : 2]}</small>
                      </span>
                      <b>{a.title}</b>
                      <StatusChip n={a} />
                    </button>
                    <button className="ct-open" aria-label={file + ' ' + a.code} title={file} onClick={() => open(a)}>
                      ↗
                    </button>
                  </div>
                )
              );
            })}
          </div>
        </div>
      </div>
      <div className="ct-row ct-legend">
        <span>{tr ? 'Doğrulanmış Bağlantı' : 'Verified link'}</span>
        <span>{tr ? 'Zayıflamış / İstisna' : 'Weakened / Exception'}</span>
        <span>{tr ? 'Yapısal Boşluk' : 'Structural gap'}</span>
      </div>
    </>
  );
}
