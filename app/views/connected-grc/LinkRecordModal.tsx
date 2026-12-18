import { QuickCreate } from './QuickCreate';
import type { Change } from './useLinkHistory';
import { useEffect, useRef, useState, useId } from 'react';
import { withBasePath } from '../../base-path';
import { contextId, storedContextType } from '../../connected-map-context';
import { linkChoices, editableEdge, nativeMapId } from '../../connected-map-links';
import { editableConnections, connectionValues } from '../../connected-grc-workbench-model';
import { canWriteModule, type AccessSubject } from '../../module-access';
import type { ConnectedGrcLink } from '../../connected-grc-model';
import {
  types,
  relations,
  suggest,
  reverse,
  entities,
  type Entity,
  type Relation,
  type CanonicalNode as Node,
  type Graph,
  type Edge,
  type Gap,
} from '../../grcGraphLayout';

export function EntityCombobox({
  nodes,
  value,
  label,
  choose,
  tr,
}: {
  nodes: Node[];
  value?: Node;
  label: string;
  choose: (n: Node) => void;
  tr: boolean;
}) {
  const [text, search] = useState<string | null>(null),
    [i, highlight] = useState(0),
    list = useId();
  const lower = (s: string) => s.toLocaleLowerCase(tr ? 'tr' : 'en');
  const matches = nodes.filter(
    (n) =>
      !text ||
      n.code.toLowerCase().includes(text.trim().toLowerCase()) ||
      lower(n.title).includes(lower(text.trim())),
  );
  const pick = (n: Node) => {
    choose(n);
    search(null);
  };
  return (
    <div className="ct-combo">
      <label>
        {label}
        <input
          role="combobox"
          aria-autocomplete="list"
          aria-controls={list}
          aria-expanded={text !== null}
          aria-activedescendant={text !== null && matches[i] ? list + i : undefined}
          placeholder={tr ? 'Kod veya başlık ara' : 'Search code or title'}
          value={text ?? (value ? value.code + ' · ' + value.title : '')}
          onClick={() => {
            if (text === null) {
              search('');
              highlight(0);
            }
          }}
          onChange={(e) => {
            search(e.target.value);
            highlight(0);
          }}
          onBlur={() => search(null)}
          onKeyDown={(e) => {
            if (e.key === 'Escape' && text !== null) {
              e.preventDefault();
              search(null);
            }
            if (e.key === 'Enter' && text !== null) {
              e.preventDefault();
              if (matches[i]) pick(matches[i]);
            }
            if (['ArrowDown', 'ArrowUp'].includes(e.key)) {
              e.preventDefault();
              if (text === null) {
                search('');
                highlight(0);
                return;
              }
              const j = Math.max(0, Math.min(matches.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)));
              highlight(j);
              document.getElementById(list + j)?.scrollIntoView({ block: 'nearest' });
            }
          }}
        />
      </label>
      {text !== null && (
        <div id={list} role="listbox" aria-label={label} onMouseDown={(e) => e.preventDefault()}>
          {matches.map((n, j) => (
            <button
              key={n.id}
              type="button"
              tabIndex={-1}
              role="option"
              id={list + j}
              aria-selected={i === j}
              onClick={() => pick(n)}
            >
              <span className="ct-id font-mono">{n.code}</span> {n.title}
            </button>
          ))}
          {!matches.length && <p>{tr ? 'Kayıt bulunamadı' : 'No matching records'}</p>}
        </div>
      )}
    </div>
  );
}
export type Actor = AccessSubject & { email: string };
export type Edit = { node: Node; gap?: Gap; edge?: Edge };
function binding(from: Node, to: Node, relation: Relation, actor: Actor) {
  const choices = linkChoices(from.row, actor, [to.moduleId]).filter((c) => c.module === to.moduleId);
  if (relation === suggest(from.entityType, to.entityType)) {
    const native =
      !reverse(from.entityType, to.entityType) &&
      choices.find((c) => {
        const [a, b] = c.reverse ? [to.row, from.row] : [from.row, to.row];
        if (c.plan)
          return (
            a.data.kind === 'continuity-plan' &&
            a.data.status === 'draft' &&
            (actor.role === 'Admin' || a.data.owner === actor.email) &&
            !a.data.continuityBiaRef
          );
        if (a.id.startsWith('enterprise:') || b.id.startsWith('enterprise:')) return false;
        const rule = editableConnections[a.module]?.find((r) => r.field === c.field);
        return rule && (rule.multiple || !connectionValues(a.data[c.field]).length);
      });
    if (native) return native;
    if (relation !== 'impacts') return choices.find((c) => c.field === 'context-related');
  }
  if (relation === 'impacts') return choices.find((c) => c.field === 'context-affects');
}

export function LinkRecordModal({
  edit,
  g,
  actor,
  links,
  tr,
  close,
  saved,
  sources,
}: {
  edit: Edit;
  g: Graph;
  actor: Actor;
  links: ConnectedGrcLink[];
  tr: boolean;
  close: () => void;
  sources: Node['row'][];
  saved: (node: Node, change?: Change) => Promise<void>;
}) {
  const { node, gap, edge } = edit,
    dialog = useRef<HTMLDialogElement>(null),
    pending = useRef(false);
  useEffect(() => {
    const el = dialog.current;
    el?.showModal();
    return () => el?.close();
  }, []);
  const [create, tab] = useState(false);
  const [from, source] = useState(node),
    [to, target] = useState<Node>(),
    [filter, narrow] = useState<Entity | ''>(gap?.target || ''),
    [selected, select] = useState<Relation>(),
    [message, error] = useState(''),
    [locked, lock] = useState(false),
    [busy, wait] = useState(false);
  const preferred = to
    ? suggest(from.entityType, to.entityType)
    : filter
      ? suggest(from.entityType, filter)
      : gap?.relation || 'impacts';
  const relation = selected || preferred,
    choice = to && binding(from, to, relation, actor);
  const duplicate = to && g.outgoing.get(from.id)?.some((e) => e.to.id === to.id && e.relation === relation);
  const raw = edge?.raw,
    field = raw && editableEdge(raw, links, actor);
  const available = g.nodes.filter((n) => n.id !== from.id && (!filter || n.entityType === filter));
  const compatible = new Set(available.map((n) => suggest(from.entityType, n.entityType)));
  const targets =
    selected && selected !== 'impacts'
      ? available.filter((n) => suggest(from.entityType, n.entityType) === selected)
      : available;
  const label = edge ? (tr ? 'Bağlantıyı Kaldır' : 'Remove link') : tr ? 'İlişki Bağla' : 'Link Record';
  async function commit() {
    if (pending.current) return;
    let body;
    if (raw && field) {
      const context = raw.field === 'mapContext';
      body = {
        action: 'unlink',
        kind: context ? 'context' : 'core',
        edgeId: raw.matched,
        relation: storedContextType(raw.relation),
        sourceId: context ? contextId(raw.source) : raw.source.id,
        targetId: context ? contextId(raw.target) : raw.target.id,
        field,
        expectedUpdatedAt: raw.source.updatedAt,
        note: tr ? 'Bağlantılı GRC üzerinden kaldırıldı.' : 'Removed from Connected GRC.',
      };
    } else if (to && choice && !duplicate && !edge) {
      const [a, b] = choice.reverse ? [to.row, from.row] : [from.row, to.row],
        context = choice.field.startsWith('context-');
      const id = choice.plan ? nativeMapId : context ? contextId : (r: Node['row']) => r.id;
      body = {
        action: 'link',
        sourceId: id(a),
        targetId: id(b),
        field: choice.field,
        kind: context ? 'context' : choice.plan ? 'continuity-plan' : 'core',
        relation: choice.field.replace(/^context-/, ''),
        expectedUpdatedAt: a.updatedAt,
        note: [from.code, relation, to.code].join(' → '),
      };
    } else return;
    pending.current = true;
    wait(true);
    error('');
    try {
      const r = await fetch(withBasePath('/api/connected-grc/links'), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(20000),
      });
      if (r.ok && (await r.json()).ok) {
        await saved(from, body);
        return;
      }
      error(
        r.status === 409
          ? tr
            ? 'Kayıt değişti veya bağlantı zaten var. Haritayı yenileyin.'
            : 'Record changed or link already exists. Refresh the map.'
          : tr
            ? 'İşlem reddedildi. Kaynak kaydı ve yetkileri kontrol edin.'
            : 'Request rejected. Check source record and permissions.',
      );
      if (r.status < 409 || r.status === 422) pending.current = false;
    } catch {
      error(tr ? 'Sonuç doğrulanamadı. Haritayı yenileyin.' : 'Result unconfirmed. Refresh the map.');
    }
    lock(pending.current);
    wait(false);
  }
  return (
    <dialog
      ref={dialog}
      className="ct-dialog"
      aria-label={label}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      {!edge && (
        <div className="ct-row ct-tabs">
          <button disabled={busy} aria-pressed={!create} onClick={() => tab(false)}>
            {tr ? 'Mevcut Kayıt Bağla' : 'Link existing record'}
          </button>
          <button disabled={busy} aria-pressed={create} onClick={() => tab(true)}>
            {tr ? 'Yeni Kayıt Oluştur ve Bağla' : 'Create and link new record'}
          </button>
        </div>
      )}
      {create ? (
        <QuickCreate {...{ from, filter, actor, tr, sources, saved, busy, wait, close }} />
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void commit();
          }}
        >
          <strong>{label}</strong>
          {edge ? (
            <p>
              {edge.from.code} → {relations[edge.relation][tr ? 0 : 1]} → {edge.to.code}
            </p>
          ) : (
            <>
              <EntityCombobox
                tr={tr}
                label={tr ? 'Kaynak Kayıt *' : 'Source record *'}
                value={from}
                nodes={g.nodes.filter(
                  (n) => (!gap || n.entityType === node.entityType) && canWriteModule(actor, n.moduleId),
                )}
                choose={(n) => {
                  source(n);
                  select(undefined);
                  target(undefined);
                }}
              />
              <label>
                {tr ? 'Hedef türü' : 'Target type'}
                <select
                  value={filter}
                  disabled={
                    gap?.kind === 'missing_control' ||
                    gap?.kind === 'missing_evidence' ||
                    gap?.kind === 'untested_control'
                  }
                  onChange={(e) => {
                    narrow(e.target.value as Entity | '');
                    target(undefined);
                    select(undefined);
                  }}
                >
                  <option value="">{tr ? 'Tümü' : 'All'}</option>
                  {entities.map((k) => (
                    <option key={k} value={k}>
                      {types[k][tr ? 1 : 2]}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {tr ? 'İlişki Türü' : 'Relationship type'}
                <select value={relation} onChange={(e) => select(e.target.value as Relation)}>
                  {[preferred, ...(Object.keys(relations) as Relation[]).filter((k) => k !== preferred)].map(
                    (k) => (
                      <option
                        key={k}
                        value={k}
                        disabled={k !== preferred && k !== 'impacts' && (!!to || !compatible.has(k))}
                      >
                        {relations[k][tr ? 0 : 1]}
                        {k === preferred ? (tr ? ' · Önerilen' : ' · Suggested') : ''}
                      </option>
                    ),
                  )}
                </select>
              </label>
              <EntityCombobox
                tr={tr}
                label={tr ? 'Hedef Kanonik Kayıt *' : 'Target canonical record *'}
                value={to}
                nodes={targets}
                choose={(n) => {
                  target(n);
                  if (!selected || selected !== 'impacts') select(undefined);
                }}
              />
              {!targets.length && (
                <p role="status">
                  {tr ? 'Bu türde erişilebilir hedef yok.' : 'There are no accessible targets of this type.'}
                </p>
              )}
              {duplicate && <p role="alert">{tr ? 'Bu ilişki zaten var.' : 'This link already exists.'}</p>}
              {choice?.field.startsWith('context-') && (
                <small>{tr ? 'Harita ilişkisi olarak kaydedilir.' : 'Saved as a map relationship.'}</small>
              )}
            </>
          )}
          {message && <p role="alert">{message}</p>}
          <div className="ct-row">
            <button type="button" disabled={busy} onClick={close}>
              {tr ? 'İptal' : 'Cancel'}
            </button>
            <button
              type="submit"
              className="ct-primary"
              disabled={busy || locked || (edge ? !field : !choice || duplicate)}
            >
              {edge ? label : tr ? 'Kaydet' : 'Save'}
            </button>
          </div>
        </form>
      )}
    </dialog>
  );
}
