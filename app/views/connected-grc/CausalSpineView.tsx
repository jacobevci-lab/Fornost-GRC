import { useLayoutEffect, useRef, useState } from 'react';
import {
  adjacent,
  focusChain,
  primaryChain,
  relations,
  structural,
  lane,
  type CanonicalNode as Node,
} from '../../grcGraphLayout';
import { NodeButton, GapButton, type Studio } from './studio';

export function CausalSpineView(ctx: Studio) {
  const { g, n, tr, scope, focus, select, simulation, complete, zoom } = ctx;
  const track = useRef<HTMLDivElement>(null),
    [fit, measure] = useState(1);
  useLayoutEffect(() => {
    const el = track.current!,
      inner = el.firstElementChild as HTMLElement;
    const observer = new ResizeObserver(() =>
      measure(Math.min(1, (el.clientWidth - 22) / inner.offsetWidth)),
    );
    observer.observe(el);
    observer.observe(inner);
    return () => observer.disconnect();
  }, []);
  useLayoutEffect(() => {
    const el = track.current!,
      card = el.querySelector('[data-focused=true]');
    if (card)
      el.scrollLeft +=
        card.getBoundingClientRect().left +
        card.getBoundingClientRect().width / 2 -
        el.getBoundingClientRect().left -
        el.clientWidth / 2;
  }, [n.id, zoom, fit]);
  const hops = focusChain(g, n.id);
  const visible = scope ? g.nodes : g.nodes.filter((a) => hops.has(a.id));
  const primary = ['asset', 'incident', 'risk', 'control', 'evidence', 'test'];
  const anchor = primary.includes(n.entityType)
    ? n
    : adjacent(g, n).find((a) => primary.includes(a.entityType)) || n;
  const path = Array.from(primaryChain(g, anchor.id, hops)).sort((a, b) => lane(a) - lane(b));
  const gaps = complete ? g.gaps.filter((gap) => structural(gap) && path.includes(gap.node)) : [];
  const related = visible.filter((a) => !path.includes(a));
  const chips = (items: Node[]) =>
    items.map((a) => (
      <button
        key={a.id}
        className="ct-code ct-id"
        data-affected={simulation?.has(a.id)}
        title={a.title}
        onClick={() => focus(a)}
      >
        {a.code}
      </button>
    ));
  const groups = [
    [tr ? 'Süreklilik' : 'Continuity', ['bia', 'bcp']],
    [tr ? 'Yapay Zeka ve Risk İzleme' : 'AI and risk monitoring', ['ai_system', 'kri', 'vendor']],
    [tr ? 'Güvence ve Bulgular' : 'Assurance and findings', ['finding_capa', 'audit']],
    [tr ? 'Diğer dallar' : 'Other branches', primary],
  ] as const;
  return (
    <div className="ct-spine">
      <div className="ct-row ct-satellites">
        <small>{tr ? 'Mevzuat ve politika' : 'Regulations and policy'}</small>
        {chips(visible.filter((a) => ['policy', 'requirement', 'regulatory_change'].includes(a.entityType)))}
      </div>
      <div className="ct-track" ref={track}>
        <div className="ct-axis" style={{ zoom: zoom === 0 ? fit : zoom || undefined }}>
          {path.map((a, i) => {
            const prev = path[i - 1],
              edge = prev && g.outgoing.get(prev.id)?.find((e) => e.to.id === a.id);
            return (
              <div className="ct-step" key={a.id}>
                {edge && (
                  <button
                    className="ct-arrow"
                    aria-label={relations[edge.relation][tr ? 0 : 1]}
                    onClick={() => select(edge)}
                    data-show={a === n || prev === n || ctx.selected === edge}
                  >
                    <small>{relations[edge.relation][tr ? 0 : 1]}</small>⟶
                  </button>
                )}
                <div
                  className="ct-card"
                  data-layer={lane(a) + 1}
                  data-focused={n === a}
                  data-affected={simulation?.has(a.id)}
                  data-tone={a.tone}
                >
                  <NodeButton ctx={ctx} a={a} />
                </div>
              </div>
            );
          })}
          {gaps.length > 0 && gaps.some((gap) => gap.node === path.at(-1)) && (
            <div className="ct-step">
              <span className="ct-dots">···</span>
              <div className="ct-stack">
                {gaps.map((gap) => (
                  <GapButton key={gap.kind} gap={gap} ctx={ctx} />
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
      {gaps.some((gap) => gap.node !== path.at(-1)) && (
        <div className="ct-row ct-extra">
          {gaps
            .filter((gap) => gap.node !== path.at(-1))
            .map((gap) => (
              <GapButton key={gap.kind} ctx={ctx} gap={gap} />
            ))}
        </div>
      )}
      <div className="ct-trays">
        {groups.map(([label, kinds]) => {
          const list = related.filter((a) => (kinds as readonly string[]).includes(a.entityType));
          return (
            <details key={label}>
              <summary>
                {label} · {list.length}
              </summary>
              <div className="ct-row">{list.length ? chips(list) : '—'}</div>
            </details>
          );
        })}
      </div>
    </div>
  );
}
