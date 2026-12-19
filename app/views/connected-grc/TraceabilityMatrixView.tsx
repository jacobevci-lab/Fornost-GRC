import { useRef, useState, useLayoutEffect } from 'react';
import { assurance, walk, type Gap, type CanonicalNode as Node } from '../../grcGraphLayout';
import { type Studio, lensValue } from './studio';

export function TraceabilityMatrixView(ctx: Studio) {
  const { g, n, tr, scope, can, complete, solve, focus, simulation, lens, zoom } = ctx;
  const table = useRef<HTMLDivElement>(null),
    [fit, measure] = useState(1);
  useLayoutEffect(() => {
    const el = table.current!;
    const observer = new ResizeObserver(() => measure(Math.min(1, el.clientWidth / 610)));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const today = new Date().toISOString().slice(0, 10);
  const ids = walk(g, n.id, 'both');
  const roots = g.nodes.filter(
    (a) => (scope || ids.has(a.id)) && ['risk', 'requirement', 'control'].includes(a.entityType),
  );
  const cell = (a: Node) => (
    <button
      key={a.id}
      className="ct-id"
      data-affected={simulation?.has(a.id)}
      aria-pressed={a === n}
      onClick={() => focus(a)}
      title={a.title}
    >
      {a.code}
      {!!lens && <small> · {lensValue(a, lens, tr)}</small>}
    </button>
  );
  function missing(a: Node, kind: Gap['kind']) {
    const gap =
      g.gaps.find((v) => v.node === a && v.kind === kind) ??
      (a.entityType === 'requirement'
        ? { node: a, kind, target: 'control' as const, relation: 'requires' as const }
        : undefined);
    return complete && gap && can(a) ? (
      <button
        className="ct-missing"
        onClick={() => solve(gap)}
        aria-label={(tr ? 'Bağla' : 'Link') + ' ' + a.code + ' ' + gap.target}
      >
        ＋
      </button>
    ) : (
      '—'
    );
  }
  const percent = (x: number | null) => (x === null ? '—' : x + '%');
  return (
    <div className="ct-matrix" ref={table}>
      <table style={{ zoom: zoom === 0 ? fit : zoom || 1 }}>
        <caption>
          {tr
            ? 'Kapsam, kontrol, kanıt ve test bağlantılarını ölçer. Etkinlik için uygulanan kontrol, onaylı kanıt ve başarılı test gerekir.'
            : 'Coverage counts control, evidence and test links. Effectiveness requires an implemented control, verified evidence and passing tests.'}
        </caption>
        <thead>
          <tr>
            {(tr
              ? ['Risk / Madde', 'Kontrol', 'Kanıt', 'Test', 'Bağlantı Kapsamı %', 'İşletim Etkinliği %']
              : [
                  'Risk / Clause',
                  'Control',
                  'Evidence',
                  'Test',
                  'Link coverage %',
                  'Operating effectiveness %',
                ]
            ).map((s) => (
              <th key={s}>{s}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {roots.map((a) => {
            const { rows, coverage, effectiveness } = assurance(g, a, complete, today);
            return (
              <tr key={a.id}>
                <td>{a.entityType === 'control' ? '—' : cell(a)}</td>
                <td>{rows.length ? rows.map((r) => cell(r.control)) : missing(a, 'missing_control')}</td>
                <td>
                  {rows.length
                    ? rows.map((r) => (
                        <div key={r.control.id}>
                          {r.evidence.length ? r.evidence.map(cell) : missing(r.control, 'missing_evidence')}
                        </div>
                      ))
                    : '—'}
                </td>
                <td>
                  {rows.length
                    ? rows.map((r) => (
                        <div key={r.control.id}>
                          {r.tests.length ? r.tests.map(cell) : missing(r.control, 'untested_control')}
                        </div>
                      ))
                    : '—'}
                </td>
                <td>{percent(coverage)}</td>
                <td data-tone={effectiveness === 100 ? 'positive' : 'neutral'}>{percent(effectiveness)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {!roots.length && (
        <p>
          {tr
            ? 'Bu kapsamda risk, gereksinim veya kontrol yok.'
            : 'No risk, requirement or control in scope.'}
        </p>
      )}
    </div>
  );
}
