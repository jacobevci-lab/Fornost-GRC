import { useState, useRef, useLayoutEffect } from 'react';
import { walk, type CanonicalNode as Node } from '../../grcGraphLayout';
import { lensValue, type Studio } from './studio';

export function BlastRadarView(ctx: Studio) {
  const { g, n, tr, focus, simulation, zoom, lens } = ctx;
  const [anchor, hold] = useState({ id: n.id, selection: n.id });
  const centerId = anchor.selection === n.id ? anchor.id : n.id;
  const centerOn = (id: string) => hold({ id, selection: id });
  const area = useRef<HTMLDivElement>(null);
  const [fit, measure] = useState(1);
  const center = g.byId.get(centerId) || n,
    up = walk(g, center.id, 'up'),
    down = walk(g, center.id, 'down'),
    both = walk(g, center.id, 'both');
  const groups = [1, 2, 3].flatMap((hop) =>
    [-1, 1].map((side) => ({
      hop,
      side,
      list: g.nodes.filter(
        (a) =>
          both.get(a.id) === hop &&
          ((up.get(a.id) ?? Infinity) < (down.get(a.id) ?? Infinity) ? -1 : 1) === side,
      ),
    })),
  );
  const pitch = Math.max(104, ...groups.map(({ hop, list }) => Math.ceil((98 * list.length) / (2.75 * hop))));
  const mid = pitch * 3 + 54,
    size = mid * 2;
  useLayoutEffect(() => {
    const el = area.current!;
    const observer = new ResizeObserver(() =>
      measure(Math.min(1, el.clientWidth / size, el.clientHeight / size)),
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [size]);
  const factor = zoom || fit;
  useLayoutEffect(() => {
    const el = area.current!;
    el.scrollLeft = (size * factor - el.clientWidth) / 2;
    el.scrollTop = (size * factor - el.clientHeight) / 2;
  }, [size, factor, centerId]);
  function point(a: Node, x: number, y: number) {
    return (
      <button
        className="ct-dot ct-id"
        key={a.id}
        style={{ left: x, top: y }}
        title={a.title + ' · ' + lensValue(a, lens, tr)}
        data-affected={simulation?.has(a.id)}
        aria-pressed={a.id === n.id}
        onClick={() => {
          hold({ id: center.id, selection: a.id });
          focus(a);
        }}
        onDoubleClick={() => centerOn(a.id)}
      >
        {a.code}
        <small>{lensValue(a, lens, tr)}</small>
      </button>
    );
  }
  return (
    <>
      <div className="ct-row ct-tools">
        <small>← {tr ? 'Gelen / Üst Kaynaklar' : 'Upstream'}</small>
        <button onClick={() => centerOn(n.id)}>{tr ? 'Odağı merkezle' : 'Center on focus'}</button>
        <small>{tr ? 'Giden / Alt Etki' : 'Downstream'} →</small>
      </div>
      <div className="ct-radar" ref={area}>
        <div style={{ width: size, height: size, zoom: factor }} className="ct-orbits">
          {[1, 2, 3].map((hop) => (
            <div
              key={hop}
              className="ct-orbit"
              data-affected={groups.some(
                (group) => group.hop === hop && group.list.some((a) => simulation?.has(a.id)),
              )}
              style={{ inset: mid - hop * pitch }}
            >
              <small>{hop}-hop</small>
            </div>
          ))}
          {point(center, mid, mid)}
          {groups.flatMap(({ hop, side, list }) =>
            list.map((a, i) => {
              const angle = 2.78 * ((i + 0.5) / list.length - 0.5);
              return point(
                a,
                mid + side * Math.cos(angle) * pitch * hop,
                mid + Math.sin(angle) * pitch * hop,
              );
            }),
          )}
        </div>
      </div>
    </>
  );
}
