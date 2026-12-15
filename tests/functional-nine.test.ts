import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sourceSignals, workSignals } from '../app/notification-model';
import { bulkLocked, bulkStatuses } from '../app/bulk-records';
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
