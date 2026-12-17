'use client';
import { useContext, useState, useRef } from 'react';
import { ModuleTrailContext } from './module-record-trail-view';
import { DirectoryPersonCombobox } from './directory-person-combobox';
import { withBasePath } from './base-path';
import { bulkLocked, ownerData, bulkStatuses } from './bulk-records';
import type { ConnectedGrcRow as Row } from './connected-grc-model';
import { usePages } from './paginated-table';
import { canWriteModule } from './module-access';
export function useRegisterTable<T extends Row>(
  rows: T[],
  tr: boolean,
  write: boolean,
  remove: boolean,
  refresh?: () => void,
) {
  const context = useContext(ModuleTrailContext),
    moduleName = rows[0]?.module || '';
  const { visible, pager } = usePages(rows, tr);
  const [ids, setIds] = useState(new Set<string>()),
    [messages, setMessages] = useState<string[]>([]);
  const [busy, setBusy] = useState(false),
    [owner, setOwner] = useState(''),
    [ownerName, setOwnerName] = useState(''),
    [status, setStatus] = useState('');
  const pending = useRef(false);
  const enabled = write && !!context?.actor && canWriteModule(context.actor, moduleName);
  const selected = rows.filter((r) => ids.has(r.id)),
    unlocked = selected.filter((r) => !bulkLocked(r));
  const options = bulkStatuses[moduleName] || [];
  const exclude = selected.flatMap((r) =>
    [r.data.reviewer, r.data.approver, r.data.approverEmail, r.data.testOwner, r.data.testOwnerEmail].filter(
      (v): v is string => typeof v === 'string',
    ),
  );
  const conflict = exclude.some((v) => [owner.toLowerCase(), ownerName.toLowerCase()].includes(v.toLowerCase()));
  function choose(items: Row[], checked: boolean) {
    const next = new Set(selected.map((r) => r.id));
    for (const item of items) {
      if (checked) next.add(item.id);
      else next.delete(item.id);
    }
    setIds(next);
    setMessages([]);
  }
  async function apply(action: 'owner' | 'status' | 'delete') {
    if (
      pending.current ||
      !enabled ||
      !unlocked.length ||
      (action === 'delete' && (!remove || context?.actor?.role !== 'Admin'))
    )
      return;
    if (
      (action === 'status' && !options.some((o) => o[0] === status)) ||
      (action === 'owner' && (!owner || conflict))
    )
      return;
    const verb =
      action === 'delete'
        ? tr
          ? 'Sil'
          : 'Delete'
        : action === 'owner'
          ? (tr ? 'Sahip ata · ' : 'Assign owner · ') + owner
          : (tr ? 'Durumu değiştir · ' : 'Change status · ') +
            (tr ? status : options.find((o) => o[0] === status)?.[1]);
    if (!confirm(verb + ' (' + unlocked.length + ')\n' + unlocked.map((r) => r.code || r.id).join(', '))) return;
    pending.current = true;
    setBusy(true);
    const results: string[] = [],
      done = new Set<string>();
    try {
      for (const row of unlocked) {
        const code = row.code || row.id;
        try {
          const response =
            action === 'delete'
              ? await fetch(
                  withBasePath('/api/grc?' + new URLSearchParams({ id: row.id, expectedUpdatedAt: row.updatedAt! })),
                  { method: 'DELETE' },
                )
              : await fetch(withBasePath('/api/grc'), {
                  method: 'PATCH',
                  headers: { 'content-type': 'application/json' },
                  body: JSON.stringify({
                    id: row.id,
                    module: moduleName,
                    expectedUpdatedAt: row.updatedAt,
                    data: action === 'owner' ? ownerData(row, owner, ownerName) : { ...row.data, status },
                  }),
                });
          if (response.ok) {
            done.add(row.id);
            results.push(code + ' · ' + (tr ? 'Tamamlandı' : 'Done'));
          } else {
            const body = await response.json().catch(() => ({}));
            results.push(
              code +
                ' · ' +
                (tr ? 'İşlem reddedildi' : 'Operation rejected') +
                ' (' +
                (body.code ||
                  (response.status === 400 &&
                  moduleName === 'Risk Assessment' &&
                  action === 'status' &&
                  String(body.error).startsWith('Risk değerlendirmesi tamamlanmadan')
                    ? tr
                      ? 'Önce risk değerlendirmesini tamamlayın'
                      : 'Complete the risk assessment first'
                    : response.status)) +
                ')',
            );
            if (response.status === 401 || response.status === 403) break;
          }
        } catch {
          results.push(
            code + ' · ' + (tr ? 'Bağlantı hatası, sonucu kontrol edin.' : 'Connection error, verify the outcome.'),
          );
          break;
        }
      }
      setMessages(results);
      setIds(new Set(selected.filter((r) => !done.has(r.id)).map((r) => r.id)));
      await context?.refreshCore?.();
      refresh?.();
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  const bar = (
    <>
      {enabled && selected.length > 0 && (
        <div
          className="bulk-action-bar"
          role="group"
          aria-label={tr ? 'Toplu işlemler' : 'Bulk actions'}
          aria-busy={busy}
        >
          <b className="bulk-count" aria-live="polite">
            {selected.length} {tr ? 'seçili' : 'selected'}
          </b>
          {unlocked.length < selected.length && (
            <small>
              {selected.length - unlocked.length} {tr ? 'kilitli kayıt atlanacak' : 'locked records will be skipped'}
            </small>
          )}
          <fieldset className="bulk-owner" disabled={busy}>
            <DirectoryPersonCombobox
              inlineName={ownerName}
              exclude={exclude}
              tr={tr}
              label={tr ? 'Sahip' : 'Owner'}
              value={owner}
              choose={setOwner}
              onPerson={setOwnerName}
            />
            <button
              type="button"
              disabled={busy || !owner || conflict || !unlocked.length}
              onClick={() => void apply('owner')}
            >
              {tr ? 'Sahip ata' : 'Assign owner'}
            </button>
          </fieldset>
          {options.length > 0 && (
            <div className="bulk-status">
              <select
                disabled={busy}
                value={status}
                aria-label={tr ? 'Toplu durum' : 'Bulk status'}
                onChange={(e) => setStatus(e.target.value)}
              >
                <option value="">{tr ? 'Durum seç' : 'Choose status'}</option>
                {options.map((o) => (
                  <option key={o[0]} value={o[0]}>
                    {o[tr ? 0 : 1]}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={busy || !status || !unlocked.length}
                onClick={() => void apply('status')}
              >
                {tr ? 'Durumu değiştir' : 'Change status'}
              </button>
            </div>
          )}
          {remove && (
            <button
              type="button"
              className="bulk-delete"
              disabled={busy || !unlocked.length}
              onClick={() => void apply('delete')}
            >
              {tr ? 'Seçilenleri sil' : 'Delete selected'}
            </button>
          )}
          <button
            type="button"
            className="bulk-clear"
            disabled={busy}
            onClick={() => {
              setIds(new Set());
              setOwner('');
              setOwnerName('');
              setStatus('');
            }}
          >
            {tr ? 'Seçimi temizle' : 'Clear selection'}
          </button>
        </div>
      )}
      {messages.length > 0 && (
        <details open>
          <summary>{tr ? 'Toplu işlem sonuçları' : 'Bulk action results'}</summary>
          <ul>
            {messages.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
  const checkedCount = visible.filter((r) => ids.has(r.id)).length;
  const header = enabled && (
    <th scope="col" className="bulk-checkbox">
      <label>
        <input
          type="checkbox"
          disabled={busy || !visible.length}
          checked={!!visible.length && checkedCount === visible.length}
          ref={(el) => {
            if (el) el.indeterminate = checkedCount > 0 && checkedCount < visible.length;
          }}
          aria-label={tr ? 'Bu sayfayı seç' : 'Select this page'}
          onChange={(e) => choose(visible, e.target.checked)}
        />
      </label>
    </th>
  );
  const cell = (r: Row) =>
    enabled && (
      <td className="bulk-checkbox" onDoubleClick={(e) => e.stopPropagation()}>
        <label>
          <input
            type="checkbox"
            disabled={busy}
            aria-label={(tr ? 'Seç · ' : 'Select · ') + (r.code || r.id)}
            checked={ids.has(r.id)}
            onChange={(e) => choose([r], e.target.checked)}
          />
        </label>
      </td>
    );
  return { visible, pager, header, cell, bar, enabled };
}
