import test from 'node:test';
import assert from 'node:assert/strict';
import { buildConnectedGrcGraph, type ConnectedGrcRow as Row } from '../app/connected-grc-model';
import {
  canonicalNodes,
  types,
  graphFor,
  assurance,
  walk,
  topology,
  curve,
  lane,
  structural,
  simulateFailure,
  snapshotDiff,
  pruneEdgesForDeletedCode,
  connectorIssues,
  branchGroups,
  type Entity,
} from '../app/grcGraphLayout';
import { buildExport } from '../app/views/connected-grc/exportGraph';
import type { Studio } from '../app/views/connected-grc/studio';

const row = (k: Entity, i = 1, data: Row['data'] = {}): Row => ({
  id: k + i,
  code: types[k][0] + '-00' + i,
  module: types[k][3],
  data: { title: k, status: 'Active', ...data },
});
const graph = (rows: Row[]) =>
  graphFor(canonicalNodes(rows, 'scope', false), buildConnectedGrcGraph(rows).links);
const chain = [
  row('incident', 1, { incidentRiskRef: 'risk1' }),
  row('risk', 1, { existingControls: 'control1' }),
  row('control', 1, { evidenceCodes: ['EVD-001'], testCodes: ['TST-001'] }),
  row('evidence', 1, { status: 'Approved' }),
  row('test', 1, { status: 'Pass' }),
  row('requirement', 1, { sharedControlCodes: ['CTL-001'] }),
];
test('INC starts in L1, core path stays pinned and barycentric sweeps order side branches independently of input order', () => {
  const rows = [
    ...chain,
    row('risk', 2, { existingControls: 'control3' }),
    row('risk', 3, { existingControls: 'control2' }),
    row('control', 2),
    row('control', 3),
  ];
  for (const input of [rows, [...rows].reverse()]) {
    const g = graph(input),
      t = topology(g, 'risk1', true, true);
    assert.equal(lane(g.byId.get('incident1')!), 0);
    const y = (id: string) => t.boxes.get(id)!.y;
    for (const id of ['incident1', 'risk1', 'control1', 'evidence1']) assert.equal(y(id), 50);
    assert.ok((y('risk2') - y('risk3')) * (y('control3') - y('control2')) > 0);
    for (const b of t.boxes.values()) assert.ok(b.y + b.height <= t.height - 44);
  }
});
test('both-direction BFS crosses shared controls but simulation only follows dependents and affected regulations', () => {
  const g = graph([...chain, row('risk', 2, { existingControls: 'control1' })]);
  assert.equal(walk(g, 'risk1', 'both').size, 7);
  const result = simulateFailure(g, 'risk1');
  assert.deepEqual([...result.keys()].sort(), ['control1', 'evidence1', 'requirement1', 'risk1', 'test1']);
  assert.equal(g.edges.length, 6);
});
test('missing links produce only structural ghost targets and disappear for incomplete sources', () => {
  const g = graph([row('risk'), row('control')]);
  assert.deepEqual(
    g.gaps.filter(structural).map((a) => a.kind),
    ['missing_control', 'missing_evidence', 'untested_control'],
  );
  assert.equal(topology(g, 'risk1', true, false).boxes.size, 2);
  assert.equal(topology(g, 'risk1', true, true).boxes.size, 5);
  assert.equal(
    connectorIssues(
      ['stale', 'collector_required', 'sync_failed', 'success'].map((status, i) => ({
        ...row('test', i, { status }),
        code: 'CON-00' + i,
      })),
    ).length,
    3,
  );
});
test('a complete set of links never certifies a draft, stale, untested or failed control', () => {
  for (const [index, changes, expected] of [
    [2, { status: 'Draft' }, 0],
    [3, { status: 'Pending' }, 0],
    [4, { status: 'Fail' }, 0],
    [4, { automationFreshness: 'stale' }, 0],
    [4, { status: 'Pass' }, 100],
  ] as const) {
    const g = graph(chain.map((a, i) => (i === index ? { ...a, data: { ...a.data, ...changes } } : a)));
    const root = g.byId.get('risk1')!;
    const r = assurance(g, root, true);
    assert.equal(r.coverage, 100);
    assert.equal(r.effectiveness, expected);
    assert.equal(assurance(g, root, false).coverage, null);
    assert.equal(assurance(g, root, false).effectiveness, null);
  }
  const absent = graph(chain.filter((a) => a.id !== 'test1'));
  assert.equal(assurance(absent, absent.nodes[1], true).effectiveness, null);
});
test('orthogonal and cubic reverse and same-column routes stay out of the header', () => {
  for (const x of [20, 336, 652])
    for (const y of [50, 480])
      for (const ortho of [true, false]) {
        const edge = curve({ x, y, height: 92 }, { x: 336, y: 50, height: 92 }, 316, ortho, -21, -21);
        assert.ok(edge.y >= 58);
        if (ortho) assert.match(edge.d, /H.*V.*H/);
        else {
          const coords = edge.d.match(/[0-9.]+/g)!.map(Number);
          assert.ok(coords.every((v, i) => i % 2 === 0 || v >= 48));
        }
      }
});
test('deleted codes are pruned, diff reports live changes and does not fabricate a baseline', () => {
  const a = graph(chain),
    b = graph(
      [...chain.filter((n) => n.id !== 'test1'), row('asset')].map((n) =>
        n.id === 'control1' ? row('control', 1, { ...n.data, status: 'Fail' }) : n,
      ),
    );
  const diff = snapshotDiff(a, b);
  assert.deepEqual(diff.nodes, { added: ['asset1'], removed: ['test1'], changed: ['control1'] });
  assert.equal(diff.edges.removed.length, 1);
  assert.ok(diff.edges.changed.length > 0);
  assert.equal(pruneEdgesForDeletedCode(a.edges, 'CTL-001').length, 1);
  assert.equal(a.edges.length, 5);
});
test('cluster collapse keeps focus visible and exports are restricted to the active chain', () => {
  const g = graph([...chain, row('control', 2), row('control', 3), row('control', 4)]);
  const n = g.byId.get('risk1')!;
  assert.equal(branchGroups(g, n, true, []).hidden.size, 2);
  assert.equal(branchGroups(g, n, true, ['control']).hidden.size, 0);
  const ctx = { g, n, tr: true, complete: true, scope: false } as Studio;
  assert.equal(JSON.parse(buildExport(ctx, 'json')).nodes.length, 6);
  assert.ok(!buildExport(ctx, 'md').includes('CTL-004'));
  n.title = '<script>test</script>';
  assert.ok(!buildExport(ctx, 'svg').includes('<script>'));
});
