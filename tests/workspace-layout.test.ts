import test from 'node:test';
import assert from 'node:assert/strict';
import { canonicalNodes, graphFor, types, type Entity } from '../app/connected-topology/engine';
import { H, W, layout, trace, gapKey } from '../app/connected-topology/layout';

function row(kind: Entity, id: number, data: Record<string, unknown> = {}) {
  const code = types[kind][0] + '-' + String(id).padStart(3, '0');
  return { id: code, code, module: types[kind][3], data: { title: 'Long title '.repeat(20), ...data } };
}
const rows = [
  row('asset', 1, { riskCodes: ['RSK-001'] }),
  row('risk', 1, { mitigatingControls: ['CTL-001'] }),
  row('control', 1, { testCodes: ['TST-001'], evidenceCodes: ['EVD-001'] }),
  row('test', 1, { capaCodes: ['CAP-001'] }),
  row('finding_capa', 1),
  row('evidence', 1),
  row('risk', 2),
  ...Array.from({ length: 2061 }, (_, i) => row('requirement', i + 1, { sharedControlCodes: ['CTL-001'] })),
];
const g = graphFor(canonicalNodes(rows, 'org', false), []);
const n = g.byId.get('RSK-001')!;
test('a directed focus traverses all five layers without following shared siblings', () => {
  const edge = g.outgoing.get(n.id)![0];
  for (const chain of [trace(g, n), trace(g, n, edge)]) {
    assert.ok(chain.ids.has('AST-001') && chain.ids.has('CAP-001'));
    assert.ok(!chain.ids.has('REQ-001'));
    assert.equal(chain.ids.size, 6);
  }
  assert.equal(trace(g, edge.to).up.size, 2064);
});
test('all modes keep the selected edge and respect the catalog budget without tile overlap', () => {
  for (const mode of ['spine', 'lanes', 'radar'] as const) {
    const edge = g.outgoing.get(n.id)![0];
    const s = layout(g, n, mode, '', g.gaps, edge);
    assert.ok(s.lines.some((l) => l.edge === edge));
    assert.ok(s.tiles.length <= (mode === 'radar' ? 9 : 15) && s.lines.length < s.tiles.length);
    assert.equal(s.total, 2068);
    for (const a of s.tiles) {
      if (mode !== 'radar') assert.equal(a.y, 20 + 113 * a.layer);
      for (const b of s.tiles) if (a !== b) assert.ok(Math.abs(a.x - b.x) >= W || Math.abs(a.y - b.y) >= H);
    }
    if (mode === 'radar') assert.equal(s.tiles[0].x + W / 2, s.width / 2);
    assert.deepEqual(s.lines, layout(g, n, mode, '', g.gaps, edge).lines);
  }
});
test('gap availability depends on source completeness and a selected gap stays visible across modes', () => {
  const risk = g.byId.get('RSK-002')!,
    gap = g.gaps.find((m) => m.node === risk && m.kind === 'missing_control')!;
  assert.ok(gap);
  for (const mode of ['spine', 'lanes', 'radar'] as const) {
    assert.ok(!layout(g, risk, mode, 'risk', []).tiles.some((a) => a.gap));
    const s = layout(g, risk, mode, 'risk', g.gaps, undefined, gap);
    assert.equal(s.total, 2);
    assert.ok(s.tiles.some((a) => a.id === gapKey(gap) && a.layer === types.control[4]));
  }
});
