import { dueTimestamp } from './due-date';
import { workRoles } from './work-roles';
import { findingWorkDisposition } from './work-queue';
import type { ConnectedGrcRow } from './connected-grc-model';
import type { ConnectorRegister } from './integrations/connector-register';
export type EventRow = ConnectedGrcRow & { workKind?: string; nativeRef?: string };
export type Signal = {
  id: string;
  kind: 'error' | 'stale' | 'due' | 'overdue' | 'review';
  critical: boolean;
  label: string;
  row?: EventRow;
  date?: string;
};
export type Actor = { id: string | number; email: string; role: string; name?: string };
type Source = {
  kind?: string;
  id?: string;
  name?: string;
  enabled?: boolean;
  configured?: boolean;
  hasSecret?: boolean;
  lastTestStatus?: string;
  lastTestAt?: string;
  provider?: string;
};
type Rule = { id: string; name: string; enabled: boolean; health: string; lastRunAt?: string; nextRunAt?: string };
type Config = { integrations?: Source[] };
type Health = { health?: Record<string, { status?: string; testedAt?: string }>; available?: boolean };
type Automation = { sources?: Source[]; rules?: Rule[] };
const day = 86400000;
export function sourceSignals(
  config: Config | null,
  health: Health | null,
  automation: Automation | null,
  register: ConnectorRegister | null,
  now: number,
) {
  const alerts: Signal[] = [];
  let partial =
    !config?.integrations?.length ||
    !health?.health ||
    health.available === false ||
    !automation?.rules ||
    !automation.sources ||
    !register?.cards?.length ||
    !register.history;
  function check(id: string, label: string, enabled: unknown, status?: string, stamp?: string) {
    if (!enabled) {
      partial = true;
      return;
    }
    const error = ['error', 'failed', 'failing', 'failure', 'unhealthy'].includes(status || '');
    const time = Date.parse(stamp || '');
    const stale = status === 'stale' || (Number.isFinite(time) && time < now - 7 * day);
    if (error || stale) {
      partial = true;
      alerts.push({ id: [id, status, stamp].join(':'), label, critical: error, kind: error ? 'error' : 'stale' });
    } else if (
      !['success', 'healthy', 'passed'].includes(status || '') ||
      !Number.isFinite(time) ||
      time > now + 60000
    )
      partial = true;
  }
  for (const row of config?.integrations || []) {
    const h = health?.health?.[row.kind || ''];
    check(
      'service:' + row.kind,
      String(row.provider || row.kind),
      row.enabled && (row.configured ?? row.hasSecret),
      h?.status,
      h?.testedAt,
    );
  }
  for (const row of automation?.sources || [])
    check('source:' + row.id, String(row.name || row.id), row.enabled, row.lastTestStatus, row.lastTestAt);
  for (const row of automation?.rules || [])
    if (row.enabled)
      check(
        'rule:' + row.id,
        row.name || row.id,
        true,
        row.health === 'healthy' && dueTimestamp(row.nextRunAt) < now ? 'stale' : row.health,
        row.lastRunAt,
      );
  for (const card of register?.cards || []) {
    const latest = register?.history?.find((h) => h.kind === card.kind && h.action !== 'connector-simulated');
    check(
      'exchange:' + card.kind,
      card.kind,
      card.enabled,
      latest?.action === 'connector-configured' ? undefined : latest?.status,
      latest?.created_at,
    );
  }
  return { partial, alerts };
}
export function workSignals(rows: EventRow[], user: Actor, now: number) {
  const alerts: Signal[] = [];
  for (const row of rows) {
    const d = row.data;
    if (
      d.workClosed ||
      [
        'Kapalı',
        'Kapatıldı',
        'Tamamlandı',
        'Arşivlendi',
        'closed',
        'archived',
        'completed',
        'cancelled',
        'retired',
      ].includes(String(d.status))
    )
      continue;
    if (row.module === 'Bulgular ve CAPA' && findingWorkDisposition(d, now) === 'accepted') continue;
    const roles = workRoles(row, user),
      date = String(d.slaDueAt || d.dueDate || d.nextReview || ''),
      at = dueTimestamp(date),
      label = row.code || String(d.title || row.id);
    if ((roles.owner || roles.reviewer || user.role === 'Admin') && at <= now + 3 * day) {
      const late = at < now;
      alerts.push({
        id: 'due:' + row.id + ':' + date + ':' + late,
        label,
        date,
        row,
        critical: late,
        kind: late ? 'overdue' : 'due',
      });
    }
    if (
      roles.awaitingReview &&
      ![d.uploadedBy, d.versionUploadedBy, d.createdBy].some(
        (v) => String(v || '').toLowerCase() === user.email.toLowerCase(),
      )
    )
      alerts.push({ id: 'review:' + row.id + ':' + row.updatedAt, label, row, critical: false, kind: 'review' });
  }
  return alerts;
}
