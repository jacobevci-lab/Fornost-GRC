import { useEffect, useMemo, useRef, useState } from 'react';
import { NodeButton, type Studio } from './studio';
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
  branchGroups,
  pinOffset,
} from '../../grcGraphLayout';

const lanes = [
  ['Varlıklar ve Tetikleyiciler', 'Assets and triggers'],
  ['Riskler ve Maddeler', 'Risks and clauses'],
  ['Kontroller ve YZ Kapıları', 'Controls and AI gates'],
  ['Kanıt, Test ve KRI', 'Evidence, tests and KRI'],
  ['Bulgular, CAPA ve Denetimler', 'Findings, CAPA and audits'],
];

export function SmartSwimlanesView(ctx: Studio) {
  const { tr, g, n, complete, scope, solve, can, selected, select, zoom, scale, simulation } = ctx;
  const [expanded, expand] = useState<string[]>([]),
    [orthogonal, route] = useState(false);
  const { groups, hidden } = useMemo(() => branchGroups(g, n, scope, expanded), [g, n, scope, expanded]);
  const layout = useMemo(
    () => topology(g, n.id, scope, complete, hidden, true),
    [g, n.id, scope, complete, hidden],
  );
  const representatives = useMemo(() => {
    const ids = new Map<string, string>();
    for (const list of groups.values()) for (const a of list) if (hidden.has(a.id)) ids.set(a.id, list[0].id);
    return ids;
  }, [groups, hidden]);
  const visibleEdges = useMemo(() => {
    if (!hidden.size) return layout.edges;
    const seen = new Set<string>();
    return g.edges.filter((e) => {
      const from = representatives.get(e.from.id) || e.from.id,
        to = representatives.get(e.to.id) || e.to.id;
      const key = JSON.stringify([from, e.relation, to]);
      if (from === to || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [representatives, hidden, g, layout]);
  const mini = useRef<SVGRectElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const drag = useRef<{ pointer: number; x: number; y: number } | null>(null);
  const [size, measure] = useState({ width: 0, height: 0 }),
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
  const z = zoom === 0 ? fit : (zoom ?? Math.max(0.65, fit));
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
      el.scrollTop = Math.max(0, (box.y + box.height / 2) * z - el.clientHeight / 2);
      el.scrollLeft = Math.max(0, (box.x + NODE_WIDTH / 2) * z - el.clientWidth / 2);
    }
  }, [n.id, t, z]);

  const step = (d: number) => scale(Math.max(0.18, Math.min(1.75, Math.round((z + d) * 100) / 100)));

  useEffect(() => {
    const el = viewport.current!;
    const wheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey || !e.deltaY) return;
      e.preventDefault();
      scale(Math.max(0.18, Math.min(1.75, z * (e.deltaY < 0 ? 1.1 : 1 / 1.1))));
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, [z, scale]);
  return (
    <>
      <div className="ct-row ct-tools">
        <div className="ct-row">
          <button aria-pressed={!orthogonal} onClick={() => route(false)}>
            {tr ? 'Eğri' : 'Bézier'}
          </button>
          <button aria-pressed={orthogonal} onClick={() => route(true)}>
            {tr ? 'Dik' : 'Orthogonal'}
          </button>
        </div>
        <small>
          {t.nodes.length} / {g.nodes.length} {tr ? 'düğüm' : 'nodes'} · {visibleEdges.length}{' '}
          {tr ? 'bağ' : 'links'}
        </small>
        <div className="ct-row">
          <button aria-label={tr ? 'Uzaklaştır' : 'Zoom out'} disabled={z <= 0.18} onClick={() => step(-0.1)}>
            −
          </button>
          <span className="ct-id font-mono">{Math.round(100 * z)}%</span>
          <button aria-label={tr ? 'Yakınlaştır' : 'Zoom in'} disabled={z >= 1.75} onClick={() => step(0.1)}>
            +
          </button>
          <button onClick={() => scale(0)}>{tr ? 'Sığdır' : 'Fit'}</button>
        </div>
      </div>
      {groups.size > 0 && (
        <div className="ct-row ct-clusters">
          {Array.from(groups, ([k, list]) => (
            <button
              key={k}
              aria-expanded={expanded.includes(k)}
              onClick={() =>
                expand(expanded.includes(k) ? expanded.filter((v) => v !== k) : [...expanded, k])
              }
            >
              {expanded.includes(k) ? '−' : '+'} {types[list[0].entityType][tr ? 1 : 2]} · {list.length}
            </button>
          ))}
        </div>
      )}
      <div className="ct-world">
        <div
          onScroll={(ev) => {
            mini.current?.setAttribute('x', String(ev.currentTarget.scrollLeft / z));
            mini.current?.setAttribute('y', String(ev.currentTarget.scrollTop / z));
          }}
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
            <div
              className="ct-stage"
              data-lod={z < 0.6 ? 'far' : z <= 0.85 ? 'mid' : 'near'}
              style={{ width: t.width, height: t.height, transform: 'scale(' + z + ')' }}
            >
              {t.cols.map((c, i) => (
                <div className="ct-lane" key={c} style={{ left: t.left[i] - 10 }}>
                  <span className="ct-id font-mono">L{c + 1}</span> {lanes[c][tr ? 0 : 1]}
                </div>
              ))}
              <svg width={t.width} height={t.height}>
                {Array.from(
                  t.boxes,
                  ([id, b]) =>
                    b.gap &&
                    (!groups.has(b.gap.node.entityType) ||
                      expanded.includes(b.gap.node.entityType) ||
                      groups.get(b.gap.node.entityType)?.[0] !== b.gap.node) && (
                      <path
                        key={id}
                        d={curve(t.boxes.get(b.gap.node.id)!, b, t.step, orthogonal).d}
                        stroke="var(--ws-danger)"
                        strokeDasharray="4 4"
                        opacity={!chain || chain.has(b.gap.node.id) ? 1 : 0.25}
                      />
                    ),
                )}
                {visibleEdges.map((e) => {
                  const { d, x, y } = curve(
                      t.boxes.get(representatives.get(e.from.id) || e.from.id)!,
                      t.boxes.get(representatives.get(e.to.id) || e.to.id)!,
                      t.step,
                      orthogonal,
                      pinOffset(g.outgoing.get(e.from.id)!, e),
                      pinOffset(g.incoming.get(e.to.id)!, e),
                    ),
                    bad = weak(e.from) || weak(e.to),
                    direct = [n.id, hover].some((id) => e.from.id === id || e.to.id === id),
                    active = line === e.id || selected?.id === e.id;
                  const label = relations[e.relation][tr ? 0 : 1];
                  return (
                    <g
                      key={e.id}
                      data-direct={direct}
                      opacity={active || direct ? 1 : 0.19}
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
                        vectorEffect="non-scaling-stroke"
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
                          bad
                            ? 'var(--ws-warning)'
                            : active || direct
                              ? 'var(--ws-primary)'
                              : 'var(--ws-line-strong)'
                        }
                        strokeDasharray={bad ? '6 3' : undefined}
                        strokeWidth={active || direct ? 1.8 : 1}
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
                if (
                  gap &&
                  groups.get(gap.node.entityType)?.[0] === gap.node &&
                  !expanded.includes(gap.node.entityType)
                )
                  return null;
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
                      data-affected={
                        simulation?.has(id) ||
                        (groups.get(a.entityType)?.[0] === a &&
                          !expanded.includes(a.entityType) &&
                          groups.get(a.entityType)?.some((m) => simulation?.has(m.id)))
                      }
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
                      {groups.get(a.entityType)?.[0] === a && !expanded.includes(a.entityType) ? (
                        <button className="ct-main" onClick={() => expand([...expanded, a.entityType])}>
                          <span>
                            {tr ? 'Küme' : 'Cluster'} · {groups.get(a.entityType)!.length}
                          </span>
                          <b>{types[a.entityType][tr ? 1 : 2]}</b>
                          <span>+ {tr ? 'Genişlet' : 'Expand'}</span>
                        </button>
                      ) : (
                        <NodeButton ctx={ctx} a={a} />
                      )}
                    </div>
                  )
                );
              })}
            </div>
          </div>
        </div>
        {(scope || zoom !== null) && (
          <button
            className="ct-mini"
            aria-label={tr ? 'Mini harita' : 'Minimap'}
            onClick={(ev) => {
              const el = viewport.current!,
                rect = ev.currentTarget.getBoundingClientRect();
              el.scrollLeft =
                t.width * z * (ev.detail ? (ev.clientX - rect.left) / rect.width : 0.5) - size.width / 2;
              el.scrollTop =
                t.height * z * (ev.detail ? (ev.clientY - rect.top) / rect.height : 0.5) - size.height / 2;
            }}
          >
            <svg viewBox={'0 0 ' + t.width + ' ' + t.height} preserveAspectRatio="none">
              {Array.from(t.boxes, ([key, b]) => (
                <rect
                  key={key}
                  x={b.x}
                  y={b.y}
                  width={NODE_WIDTH}
                  height={b.height}
                  fill={key === n.id ? 'var(--ws-primary)' : 'var(--ws-line-strong)'}
                />
              ))}
              <rect
                ref={mini}
                width={size.width / z}
                height={size.height / z}
                fillOpacity={0.27}
                fill="var(--ws-primary-soft)"
                stroke="var(--ws-primary)"
                strokeWidth={2}
                vectorEffect="non-scaling-stroke"
              />
            </svg>
          </button>
        )}
      </div>
    </>
  );
}
