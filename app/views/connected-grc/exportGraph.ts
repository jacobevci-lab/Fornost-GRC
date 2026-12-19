import { topology, curve, relations, assurance, NODE_WIDTH, types, weak } from '../../grcGraphLayout';
import type { Studio } from './studio';

export function buildExport(ctx: Studio, format: string) {
  const { g, n, tr, scope, complete, simulation } = ctx,
    t = topology(g, n.id, scope, complete);
  const date = new Date().toISOString();
  const nodes = t.nodes.map((a) => ({
    code: a.code,
    id: a.id,
    title: a.title,
    status: a.statusLabel,
    type: a.entityType,
    affected: simulation?.has(a.id),
  }));
  const edges = t.edges.map((e) => ({ source: e.from.id, relation: e.relation, target: e.to.id }));
  const gaps = complete
    ? g.gaps.filter((gap) => t.hops.has(gap.node.id)).map((gap) => ({ id: gap.node.id, kind: gap.kind }))
    : null;
  if (format === 'json')
    return JSON.stringify(
      {
        date,
        focus: n.code,
        complete,
        scope: scope ? 'all' : 'focus',
        simulation: !!simulation,
        nodes,
        edges,
        gaps,
      },
      null,
      2,
    );
  const heading =
    'Fornost GRC · ' +
    n.code +
    (complete ? '' : tr ? ' · Kısmi kaynak' : ' · Partial source') +
    (simulation ? ' · What-If' : '');
  if (format === 'md') {
    const clean = (s: string) => s.replace(/[\r\n]+/g, ' ').replace(/[|<>*_[\]\\`]/g, '\\$&');
    const pct = (x: number | null) => (x === null ? '—' : x + '%');
    const body = [...t.nodes]
      .filter((a) => ['control', 'risk', 'requirement'].includes(a.entityType))
      .map((a) => {
        const r = assurance(g, a, complete, date.slice(0, 10));
        return (
          '| ' +
          clean(a.code) +
          ' | ' +
          clean(a.title) +
          ' | ' +
          pct(r.coverage) +
          ' | ' +
          pct(r.effectiveness) +
          ' |'
        );
      });
    return [
      '# ' + clean(heading),
      '',
      date,
      '',
      tr ? '| Kod | Başlık | Kapsam | Etkinlik |' : '| Code | Title | Coverage | Effectiveness |',
      '|---|---|---:|---:|',
      ...body,
      '',
      tr ? '## İlişkiler' : '## Links',
      '',
      ...t.edges.map(
        (e) =>
          '- ' + clean(e.from.code) + ' → ' + relations[e.relation][tr ? 0 : 1] + ' → ' + clean(e.to.code),
      ),
      '',
      tr ? '## Boşluklar' : '## Gaps',
      '',
      ...(gaps?.map((a) => '- ' + clean(g.byId.get(a.id)!.code) + ' · ' + a.kind) || ['—']),
    ].join('\n');
  }
  const escape = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  const lines = t.edges.map(
    (e) =>
      '<path d="' +
      curve(t.boxes.get(e.from.id)!, t.boxes.get(e.to.id)!).d +
      '" fill="none" stroke="#087169" ' +
      (weak(e.from) || weak(e.to) ? 'stroke-dasharray="6 3"' : '') +
      '/>',
  );
  const cards = Array.from(t.boxes, ([id, b]) => {
    const label = b.node?.code || b.gap!.node.code + ' → ' + types[b.gap!.target!][0];
    const text = b.node?.title || b.gap!.kind;
    const path = b.gap
      ? '<path d="' +
        curve(t.boxes.get(b.gap.node.id)!, b).d +
        '" stroke="#087169" stroke-dasharray="3 4" fill="none"/>'
      : '';
    return (
      path +
      '<g transform="translate(' +
      b.x +
      ' ' +
      b.y +
      ')"><rect width="' +
      NODE_WIDTH +
      '" height="' +
      b.height +
      '" rx="7" fill="' +
      (simulation?.has(id) ? '#ebe7df' : '#f4f1eb') +
      '" stroke="#087169" ' +
      (b.gap ? 'stroke-dasharray="4 4"' : '') +
      '/><text x="10" y="20">' +
      escape(label) +
      '</text><text x="10" y="41">' +
      escape(text.slice(0, 26)) +
      '</text><text x="10" y="60">' +
      escape(text.slice(26, 52)) +
      '</text><text x="10" y="80">' +
      escape(b.node?.statusLabel || '') +
      '</text></g>'
    );
  });
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' +
    t.width +
    ' ' +
    t.height +
    '" font-family="sans-serif" font-size="12" fill="#172021"><rect width="100%" height="100%" fill="#eeeae3"/><text x="20" y="25">' +
    escape(heading) +
    '</text>' +
    lines.join('') +
    cards.join('') +
    '</svg>'
  );
}
export function downloadGraph(ctx: Studio, format: string) {
  const type = format === 'svg' ? 'image/svg+xml' : format === 'md' ? 'text/markdown' : 'application/json';
  const href = URL.createObjectURL(new Blob([buildExport(ctx, format)], { type: type + ';charset=utf-8' }));
  const a = document.createElement('a');
  a.download = 'Fornost-GRC-' + ctx.n.code + '.' + format;
  a.href = href;
  a.click();
  setTimeout(() => URL.revokeObjectURL(href), 2000);
}
