import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sourceSignals, workSignals } from '../app/notification-model';
import { bulkLocked, bulkStatuses, ownerData } from '../app/bulk-records';
import { ghostGraph } from '../app/connected-ghost-gaps';
import { soaRows, soaHtml, soaCsv } from '../app/framework-posture/soa-export';
import type { Matrix } from '../app/framework-posture/types';
const stamp = '2026-10-10T12:00:00Z',
  now = Date.parse(stamp);
const risk = { id: 'r', module: 'Risk Assessment', data: {}, updatedAt: stamp };
test('telemetry cannot turn missing, stale or failing connectors into a complete source', () => {
  const config = { integrations: [{ kind: 'ticketing', enabled: true, configured: true }] };
  const health = { health: { ticketing: { testedAt: stamp, status: 'success' } } };
  const automation = { sources: [], rules: [] };
  const register = {
    cards: [{ kind: 'chat', enabled: 1 }],
    history: [
      {
        kind: 'chat',
        id: 'a',
        created_at: stamp,
        actor: '',
        action: 'connector-test',
        status: 'success',
        detail: '',
      },
    ],
  };
  assert.equal(sourceSignals(config, health, automation, register, now).partial, false);
  assert.equal(sourceSignals(null, health, automation, register, now).partial, true);
  assert.equal(sourceSignals(config, health, automation, register, now + 8 * 86400000).alerts.length, 2);
  health.health.ticketing.status = 'error';
  assert.equal(sourceSignals(config, health, automation, register, now).alerts[0].critical, true);
});
test('SLA dates include the due day and maker cannot receive a reviewer action', () => {
  const user = { id: 'u', email: 'a@example.org', role: 'Admin' };
  const row = {
    ...risk,
    data: { status: 'İncelemede', dueDate: '2026-10-10', owner: user.email, reviewer: user.email },
  };
  assert.deepEqual(
    workSignals([row], user, now).map((x) => x.kind),
    ['due'],
  );
  row.data.owner = 'b@example.org';
  assert.deepEqual(
    workSignals([row], user, now + 86400000).map((x) => x.kind),
    ['overdue', 'review'],
  );
  assert.ok(bulkLocked(row));
  assert.ok(!bulkLocked(risk));
  assert.ok(
    !Object.values(bulkStatuses)
      .flat()
      .some(([state]) => ['Kapalı', 'Kabul Edildi', 'Onaylandı'].includes(state)),
  );
});
test('real relationships close risk gaps but contextual edges and unapproved files cannot satisfy assurance', () => {
  const control = { ...risk, id: 'c', module: 'Kontroller' },
    evidence = { ...risk, id: 'e', module: 'Kanıtlar' };
  const edge = {
    source: risk,
    target: control,
    relation: 'risk-control',
    field: 'existingControls',
    matched: 'c',
  };
  const support = {
    source: control,
    target: evidence,
    relation: 'control-evidence',
    field: 'supportingEvidenceRefs',
    matched: 'e',
  };
  assert.equal(ghostGraph([risk, control], [], [{ ...edge, field: 'mapContext' }], true).sources.size, 2);
  assert.deepEqual([...ghostGraph([risk, control], [], [edge, support], false).sources.keys()], ['ghost:c']);
});
test('SoA exports all requirements in both languages without active formulas, HTML or unapproved evidence', () => {
  const matrix = {
    name: 'ISO 27001',
    controls: [{ id: 'c', code: 'CTL-001' }],
    pins: { c: [{ code: 'EVD-003' }] },
    requirements: [
      {
        ref: 'A.5',
        title: '=1+1<script>',
        reason: 'untrusted & text',
        applicability: 'excluded',
        links: [{ id: 'c' }],
        direct: { sources: [{ kind: 'evidence', eligible: false, code: 'EVD-X' }] },
      },
    ],
  } as unknown as Matrix;
  for (const tr of [true, false]) {
    assert.deepEqual(soaRows(matrix, tr)[1].slice(4), ['CTL-001', 'EVD-003']);
    assert.ok(!soaHtml(matrix, tr).includes('<script>'));
    assert.ok(soaCsv(matrix, tr).includes("'=1+1"));
  }
});

test('only a passing run tied to current approved evidence clears a control gap', () => {
  const control = { ...risk, id: 'c', module: 'Kontroller' };
  const run = { ...risk, id: 'run', module: 'Kanıt Otomasyonu', data: { kind: 'automation-run', status: 'pass' } };
  const proof = {
    ...risk,
    id: 'proof',
    module: 'Kanıtlar',
    data: { status: 'Onaylandı', reviewStatus: 'approved', reviewedVersion: 1, expiresAt: '2099-12-31' },
  };
  const links = [
    { source: run, target: control, field: 'automationControlRefs', relation: 'automation-control', matched: 'c' },
    {
      source: run,
      target: proof,
      field: 'automationEvidenceRef',
      relation: 'automation-evidence',
      matched: 'proof',
    },
  ];
  const count = () => ghostGraph([control], [], links, false).sources.size;
  assert.equal(count(), 0);
  run.data.status = 'fail';
  assert.equal(count(), 1);
  run.data.status = 'pass';
  proof.data.expiresAt = '2000-01-01';
  assert.equal(count(), 1);
});

test('pending reviews and vendor exit cannot be bypassed by a bulk update', () => {
  for (const data of [
    { reviewStatus: 'pending-review' },
    { approvalStatus: 'pending' },
    { status: 'Sonlandırıldı' },
    { status: 'offboarding' },
  ])
    assert.ok(bulkLocked({ ...risk, data }));
});

test('client page sizes preserve every regulatory row across 20-row API windows', async (t) => {
  const { readRegisterPage, readDetailPage } = await import('../app/regulatory-intelligence/register-page');
  const original = Object.getOwnPropertyDescriptor(globalThis, 'location');
  Object.defineProperty(globalThis, 'location', { value: { origin: 'http://localhost' }, configurable: true });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'location', original);
    else Reflect.deleteProperty(globalThis, 'location');
  });
  const rows = Array.from({ length: 107 }, (_, i) => ({ id: String(i) }));
  t.mock.method(globalThis, 'fetch', async (url: URL) => {
    assert.equal(url.hash, '');
    assert.equal(url.searchParams.get('filter'), 'mine');
    const page = Number(url.searchParams.get('page'));
    return Response.json({
      pagination: { page, pages: 6, total: 107, pageSize: 20 },
      sources: [],
      impacts: rows.slice((page - 1) * 20, page * 20),
      changes: rows.slice((page - 1) * 20, page * 20),
    });
  });
  for (const size of [10, 25, 50]) {
    const ids: string[] = [];
    for (let i = 1; i <= Math.ceil(rows.length / size); i++) {
      const data = await readRegisterPage(
        '/api/regulatory-intelligence?filter=mine&page=' + i + '#' + size,
        new AbortController().signal,
      );
      const detail = await readDetailPage(
        '/api/regulatory-intelligence?detail=qa&filter=mine&page=' + i + '#' + size,
        new AbortController().signal,
      );
      assert.deepEqual(detail.impacts, data.changes);
      ids.push(...data.changes.map((r) => r.id));
    }
    assert.deepEqual(
      ids,
      rows.map((r) => r.id),
    );
  }
});

test('dossier paging keeps every open action across zero-based windows without a total',async (t)=>{
  const { readDossier } = await import('../app/continuity/dossier-page');
  const original = Object.getOwnPropertyDescriptor(globalThis, 'location');
  Object.defineProperty(globalThis, 'location', { value: { origin: 'http://localhost' }, configurable: true });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'location', original);
    else Reflect.deleteProperty(globalThis, 'location');
  });
  const rows = Array.from({ length: 107 }, (_, i) => ({ id: String(i) }));
  t.mock.method(globalThis, 'fetch', async (url: URL) => {
    assert.equal(url.hash, '');
    assert.equal(url.searchParams.get('planId'), 'qa');
    const page = Number(url.searchParams.get('page'));
    return Response.json({
      latest: null, gaps: rows.slice(page*20,(page+1)*20), hasMore:(page+1)*20<rows.length,
    });
  });
  for (const size of [10, 25, 50]) {
    const ids: string[] = [];
    for (let i = 0; i < Math.ceil(rows.length / size); i++) {
      const data = await readDossier(
        '/api/continuity?view=dossier&planId=qa&page=' + i + '#' + size,
        new AbortController().signal,
      );
      ids.push(...data.gaps.map((r) => r.id));
      assert.equal(data.hasMore,ids.length<rows.length);
    }
    assert.deepEqual(
      ids,
      rows.map((r) => r.id),
    );
  }
});

test('bulk assignment keeps the canonical directory name and email pair', () => {
  for (const moduleName of ['Risk Assessment', 'Kontroller', 'BIA', 'Varlık Envanteri']) {
    assert.deepEqual(ownerData({ ...risk, module:moduleName }, 'qa@example.test', 'Test Owner'), {
      owner: 'Test Owner',
      ownerEmail: 'qa@example.test',
      ownerSource: 'directory',
    });
  }
  assert.deepEqual(ownerData({ ...risk, module: 'Kanıtlar' }, 'qa@example.test', 'Test Owner'), {
    owner: 'qa@example.test',
  });
});
