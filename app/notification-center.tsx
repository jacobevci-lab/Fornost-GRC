'use client';
import { createPortal } from 'react-dom';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { withBasePath } from './base-path';
import { requestJsonWithDeadline } from './bounded-json-request';
import { enterpriseWorkSources, projectEnterpriseWork } from './enterprise-work';
import { findingWorkRows } from './work-queue';
import { navigateToFornost, isAuditTaskKind } from './navigation-focus';
import { useRecordDialog } from './use-record-dialog';
import { sourceSignals, workSignals, type Signal, type EventRow, type Actor } from './notification-model';
import { connectorNames } from './integrations/connector-register';
type Snapshot = { partial: boolean; incomplete: boolean; signals: Signal[]; items: EventRow[]; now: number };
const Context = createContext<Snapshot>({ partial: true, incomplete: true, signals: [], items: [], now: 0 });
export const usePartialSource = () => useContext(Context).partial;
export function PartialSource({ tr }: { tr: boolean }) {
  const partial = usePartialSource();
  return partial ? (
    <span
      className="partial-source"
      role="status"
      title={
        tr
          ? 'Kaynak hatalı, gecikmiş, yapılandırılmamış veya doğrulanamıyor.'
          : 'A source is failing, stale, unconfigured or unavailable.'
      }
    >
      {tr ? 'Kısmi Kaynak (Partial Source)' : 'Partial Source'}
    </span>
  ) : null;
}
export function NotificationProvider({
  admin,
  scoped,
  children,
}: {
  admin: boolean;
  scoped: boolean;
  children: ReactNode;
}) {
  const [state, set] = useState<Snapshot>(() => ({
    partial: true,
    incomplete: true,
    signals: [],
    items: [],
    now: Date.now(),
  }));
  useEffect(() => {
    const controller = new AbortController();
    async function read(path: string) {
      const { response, body } = await requestJsonWithDeadline(
        withBasePath(path),
        { cache: 'no-store', signal: controller.signal },
        fetch,
        10000,
      );
      if (!response.ok) throw Error('unavailable');
      return body;
    }
    async function load() {
      if (scoped) {
        set({ ...initial, now: Date.now() });
        return;
      }
      const paths = admin
        ? [
            '/api/integrations',
            '/api/integrations/health',
            '/api/evidence-automation',
            '/api/exchange?area=connectors',
          ]
        : [];
      const result = await Promise.allSettled(
        [...paths, '/api/findings', ...enterpriseWorkSources.map((s) => s.path)].map(read),
      );
      if (controller.signal.aborted) return;
      const data = result.map((r) => (r.status === 'fulfilled' ? r.value : null));
      const now = Date.now(),
        sources = admin
          ? sourceSignals(
              data[0],
              data[1],
              data[2],
              data[3] as unknown as Parameters<typeof sourceSignals>[3],
              now,
            )
          : { partial: true, alerts: [] };
      const projections = enterpriseWorkSources.map((s, i) =>
        projectEnterpriseWork(s.key, data[paths.length + 1 + i]),
      );
      set({
        partial: sources.partial,
        signals: sources.alerts,
        now,
        incomplete: result.some((r) => r.status === 'rejected') || projections.some((p) => !p.complete),
        items: [...findingWorkRows(data[paths.length]), ...projections.flatMap((p) => p.rows)],
      });
    }
    const initial = { partial: true, incomplete: false, signals: [], items: [] };
    const refresh = () => {
      if (!document.hidden)
        void load().catch(() => {
          if (!controller.signal.aborted) set({ ...initial, incomplete: true, now: Date.now() });
        });
    };
    refresh();
    const timer = setInterval(refresh, 120000);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, [admin, scoped]);
  return <Context.Provider value={state}>{children}</Context.Provider>;
}
const labels = {
  error: ['Entegrasyon hatası', 'Integration error'],
  stale: ['Geciken telemetri', 'Stale telemetry'],
  review: ['Bekleyen SoD onayı', 'Pending SoD approval'],
  due: ['Yaklaşan SLA', 'Upcoming SLA'],
  overdue: ['Geciken SLA', 'Overdue SLA'],
};
export function NotificationCenter({
  tr,
  user,
  rows,
  go,
}: {
  tr: boolean;
  user: Actor;
  rows: EventRow[];
  go: (module: string) => void;
}) {
  const { signals, items, now, partial, incomplete } = useContext(Context);
  const storage = 'fornost:read:' + user.id;
  const [read, setRead] = useState<string[]>(() => {
    try {
      const value = JSON.parse(localStorage.getItem(storage) || '[]');
      return Array.isArray(value) ? value : [];
    } catch {
      return [];
    }
  });
  const [open, setOpen] = useState(false),
    [critical, setCritical] = useState(false);
  const dialog = useRecordDialog(open, () => setOpen(false));
  const notices = [...signals, ...workSignals([...rows, ...items], user, now)].sort(
    (a, b) => Number(b.critical) - Number(a.critical),
  );
  const seen = new Set(read),
    unread = notices.filter((n) => !seen.has(n.id)),
    shown = critical ? notices.filter((n) => n.critical) : notices;
  function mark(ids: string[]) {
    const next = [...new Set([...read, ...ids])];
    setRead(next);
    try {
      localStorage.setItem(storage, JSON.stringify(next));
    } catch {
      /* session only */
    }
  }
  function follow(n: Signal) {
    setOpen(false);
    const row = n.row;
    if (!row) return go('İş Akışı Entegrasyonları');
    if (row.workKind)
      return navigateToFornost({
        module: row.module,
        ref: row.nativeRef,
        kind: row.workKind,
        source: 'my-work-enterprise',
        ...(isAuditTaskKind(row.workKind) ? { filter: { auditId: String(row.data.auditId || '') } } : {}),
      });
    navigateToFornost({
      module: row.module,
      ref: row.id.replace(/^finding:/, ''),
      kind: row.module === 'Bulgular ve CAPA' ? 'finding' : 'record',
      source: 'my-work',
    });
  }
  return (
    <>
      <button
        type="button"
        className="notification-bell"
        aria-label={(tr ? 'Bildirimler' : 'Notifications') + ' · ' + unread.length}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          width="18"
          height="18"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
        >
          <path d="M5 17h14l-2-3V9a5 5 0 0 0-10 0v5zM10 20h4" />
        </svg>
        <span>{unread.length}</span>
      </button>
      {open &&
        createPortal(
          <div className="overlay" onMouseDown={() => setOpen(false)}>
            <div
              data-escape-layer
              className="modal notification-center"
              role="dialog"
              aria-modal="true"
              aria-label={tr ? 'Bildirim merkezi' : 'Notification center'}
              ref={dialog}
              tabIndex={-1}
              onMouseDown={(e) => e.stopPropagation()}
            >
              <div className="modal-head">
                <h2>{tr ? 'Bildirimler ve Eskalasyon' : 'Notifications and escalation'}</h2>
                <button data-escape-close onClick={() => setOpen(false)} aria-label={tr ? 'Kapat' : 'Close'}>
                  ×
                </button>
              </div>
              <div className="notification-filters">
                <button aria-pressed={!critical} onClick={() => setCritical(false)}>
                  {tr ? 'Tümü' : 'All'}
                </button>
                <button aria-pressed={critical} onClick={() => setCritical(true)}>
                  {tr ? 'Kritik' : 'Critical'}
                </button>
                <button disabled={!unread.length} onClick={() => mark(notices.map((n) => n.id))}>
                  {tr ? 'Tümünü okundu işaretle' : 'Mark all as read'}
                </button>
              </div>
              {(partial || incomplete) && (
                <p role="status">
                  {tr
                    ? 'Yalnızca erişilebilen bildirimler gösteriliyor.'
                    : 'Only available notifications are shown.'}
                </p>
              )}
              <ul>
                {shown.map((n) => (
                  <li key={n.id} data-unread={!seen.has(n.id)}>
                    <button onClick={() => follow(n)}>
                      <strong>{connectorNames[n.label]?.[tr ? 0 : 1] || n.label}</strong> ·{' '}
                      {labels[n.kind][tr ? 0 : 1]} {n.date}
                    </button>
                    <button disabled={seen.has(n.id)} onClick={() => mark([n.id])}>
                      {seen.has(n.id) ? (tr ? 'Okundu' : 'Read') : tr ? 'Okundu işaretle' : 'Mark as read'}
                    </button>
                  </li>
                ))}
              </ul>
              {!shown.length && <p>{tr ? 'Görüntülenebilir bildirim yok.' : 'No notifications available.'}</p>}
              <small>
                {tr ? 'Okundu bilgisi bu tarayıcıda saklanır.' : 'Read receipts are saved in this browser.'}
              </small>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
