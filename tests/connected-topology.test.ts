import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canonicalNodes,
  types,
  entities,
  relations,
  graphFor,
  paths,
  walk,
  focusChain,
  topology,
  fitZoom,
  spread,
  curve,
  pruneEdgesForDeletedCode,
  suggest,
  type Entity,
} from '../app/connected-topology/engine';
import { buildConnectedGrcGraph, type ConnectedGrcRow as Row } from '../app/connected-grc-model';
const row = (k: Entity, data: Row['data'] = {}, i = 1): Row => ({
  id: k + i,
  module: types[k][3],
  code: types[k][0] + '-' + String(i).padStart(3, '0'),
  data: { title: k, status: 'Active', ...data },
});
function graph(rows: Row[]) {
  return graphFor(canonicalNodes(rows, 'org', true), buildConnectedGrcGraph(rows).links);
}
test('16 canonical types, stable native codes, localized statuses and 12 relation recommendations', () => {
  const a = canonicalNodes(
    entities.map((k) => row(k)),
    'a',
    false,
  );
  assert.deepEqual(
    a.map((a) => a.entityType),
    entities,
  );
  assert.ok(a.every((a) => a.statusLabel === 'Active' && a.orgId === 'a'));
  const b = canonicalNodes(
    a.map((n) => n.row),
    'b',
    true,
  );
  assert.ok(b.every((a) => a.statusLabel === 'Aktif' && a.orgId === 'b'));
  assert.equal(new Set(entities.flatMap((a) => entities.map((b) => suggest(a, b)))).size, 12);
  assert.equal(Object.keys(relations).length, 12);
});
test('risk, requirement peers and assurance require both control links and a non-danger control', () => {
  const rows = [
    row('risk', { mitigatingControls: ['CTL-001'], existingControls: 'control1' }),
    row('control', { evidenceCodes: ['EVD-001'], testCodes: ['TST-001'] }),
    row('evidence'),
    row('test'),
    row('requirement', { sharedControlCodes: ['CTL-001'] }),
    row('risk', { mitigatingControls: ['CTL-001'] }, 2),
  ];
  const g = graph(rows);
  assert.equal(g.edges.length, 5);
  assert.equal(g.assurable, 2);
  assert.equal(walk(g, 'risk1', 'both').size, 6);
  assert.equal(focusChain(g, 'risk1').get('requirement1'), -1);
  assert.equal(focusChain(g, 'risk1').has('risk2'), false);
  assert.equal(graph(rows.filter((r) => r.module !== 'Kanıtlar')).assurable, 0);
  rows[1].data.status = 'Fail';
  assert.equal(graph(rows).assurable, 0);
  assert.equal(pruneEdgesForDeletedCode(g.edges, 'CTL-001').length, 0);
  assert.equal(graph(rows.filter((r) => r.id !== 'control1')).edges.length, 0);
});
test('live module relations are oriented along the assurance chain', () => {
  const g = graph([
    row('asset'),
    row('risk', { asset: 'asset1' }),
    row('bia', { asset: 'asset1' }),
    row('bcp', { continuityBiaRef: 'bia1' }),
    row('kri', { appetiteRiskRefs: ['risk1'] }),
    row('control'),
    row('test', { automationControlRefs: ['control1'], capaCodes: ['CAP-001'] }),
    row('vendor', { capaCodes: ['CAP-001'] }),
    row('finding_capa'),
  ]);
  assert.deepEqual(g.edges.map((e) => e.from.id + '>' + e.to.id).sort(), [
    'asset1>bia1',
    'asset1>risk1',
    'bia1>bcp1',
    'control1>test1',
    'risk1>kri1',
    'test1>finding_capa1',
    'vendor1>finding_capa1',
  ]);
});
test('ghost lanes, fixed positions, routing and partial-source suppression', () => {
  const g = graph([row('risk'), row('risk', {}, 2), row('control')]);
  const f = topology(g, 'risk2', false, true);
  assert.deepEqual(f.cols, [1, 2]);
  assert.equal(f.width, 680);
  assert.equal(f.height, 320);
  assert.equal(f.boxes.get('missing_control:risk2')?.height, 68);
  assert.equal(topology(g, 'risk2', false, false).boxes.size, 1);
  const t = topology(g, 'risk2', true, true);
  assert.equal(t.width, 1388);
  assert.equal(t.boxes.size, 7);
  const a = t.boxes.get('risk2')!,
    b = t.boxes.get('control1')!;
  assert.equal(a.y, 50);
  assert.equal(t.boxes.get('risk1')?.y, 150);
  assert.equal(curve(a, b).d, 'M492 91 C545.76 91 550.24 91 604 91');
  assert.equal(curve(b, a).d, 'M694 132 C694 168.9 402 13.100000000000001 402 50');
});
test('bounded cycle-free audit paths and no dangling, duplicate or self edges', () => {
  const nodes = canonicalNodes(
    Array.from({ length: 20 }, (_, i) => row('asset', {}, i)),
    'root',
    true,
  );
  const links = nodes.flatMap((n) =>
    nodes.map((m) => ({
      source: n.row,
      target: m.row,
      matched: '',
      field: 'mapContext',
      relation: 'context-affects',
    })),
  );
  const g = graphFor(nodes, [...links, ...links]);
  assert.equal(g.edges.length, 380);
  assert.equal(walk(g, nodes[0].id, 'both').size, 20);
  const result = paths(g, nodes[0].id);
  assert.equal(result.length, 12);
  for (const { path } of result) assert.equal(new Set(path).size, path.length);
  assert.equal(graphFor(nodes.slice(0, 2), links).edges.length, 2);
});
test('framework decision maps only one authorized clause within the matching program', async () => {
  const { mappedRequirements } = await import('../app/connected-topology/engine');
  const one = row('requirement', { framework: 'ISO', requirementRef: 'A.5.1' }),
    two = row('requirement', { framework: 'Other', requirementRef: 'A.5.1' }, 2),
    ctl = row('control');
  const programs = {
    catalog: ['ISO'],
    enrolled: ['ISO'],
    controlFrameworkCounts: {},
    coverage: {},
    comparison: {},
    controlFrameworks: { control1: [{ name: 'ISO', refs: ['A.5.1'] }] },
  };
  assert.deepEqual(
    mappedRequirements([one, two, ctl], programs).map((l) => l.source.id),
    [one.id],
  );
  assert.equal(mappedRequirements([one, two], programs).length, 0);
  assert.equal(mappedRequirements([one, two, ctl, { ...one, id: 'ambiguous' }], programs).length, 0);
});

test('pin a continuous focus chain in either direction and order reversed branches by their neighbours', () => {
  const records = [
    row('asset', { riskCodes: ['RSK-003'], biaCodes: ['BIA-001'] }, 2),
    row('asset'),
    row('bia'),
    row('risk', { mitigatingControls: ['CTL-003'] }, 1),
    row('risk', { mitigatingControls: ['CTL-002'] }, 2),
    row('risk', { mitigatingControls: ['CTL-001', 'CTL-004'] }, 3),
    row('control'),
    row('control', {}, 2),
    row('control', {}, 3),
    row('control', { evidenceCodes: ['EVD-002'], testCodes: ['TST-001'] }, 4),
    row('evidence'),
    row('evidence', {}, 2),
    row('test', { capaCodes: ['CAP-001'] }),
    row('finding_capa'),
    row('kri', { riskCodes: ['RSK-003'] }),
  ];
  for (const rows of [records, [...records].reverse()]) {
    const g = graph(rows);
    for (const scope of [true, false])
      for (const focus of ['risk3', 'control4', 'asset2', 'evidence2', 'test1']) {
        const t = topology(g, focus, scope, true);
        const y = (id: string) => t.boxes.get(id)!.y;
        for (const id of ['asset2', 'risk3', 'control4', focus === 'test1' ? 'test1' : 'evidence2'])
          assert.equal(y(id), 50);
        for (const id of ['bia1', 'kri1', 'finding_capa1']) if (t.boxes.has(id)) assert.ok(y(id) > 50);
        if (scope) assert.ok((y('risk1') - y('risk2')) * (y('control3') - y('control2')) > 0);
      }
  }
});

test('Fit responds independently to height and width and the canvas distributes spare height without moving row one', () => {
  const t = topology(graph([row('risk'), row('risk', {}, 2), row('risk', {}, 3)]), 'risk1', true, true);
  for (const factor of [0.25, 0.7, 1]) {
    assert.equal(fitZoom(t, { width: t.width * factor, height: t.height }), factor);
    assert.equal(fitZoom(t, { width: t.width, height: t.height * factor }), factor);
  }
  const big = spread(t, { width: 1920, height: 900 }, 1);
  assert.equal(big.boxes.get('risk1')!.y, 50);
  assert.ok(big.boxes.get('risk2')!.y > 150);
  assert.ok(big.boxes.get('risk3')!.y > big.boxes.get('risk2')!.y + 100);
  for (const b of big.boxes.values()) assert.ok(b.y + b.height <= big.height - 24);
  assert.equal(t.boxes.get('risk2')!.y, 150);
});

test('direct labels leave the horizontal stroke visible and skip intermediate cards', () => {
  const a = { x: 20, y: 50, height: 82 };
  const mid = { ...a, x: 312 };
  const b = { ...a, x: 604, y: 150 };
  assert.ok(curve(a, mid).y + 10 < a.y + a.height / 2);
  const long = curve(a, b);
  assert.ok(long.x - 51 > mid.x + 180 && long.x + 51 < b.x);
  assert.ok(long.y > a.y + 41 && long.y < b.y + 41);
});
