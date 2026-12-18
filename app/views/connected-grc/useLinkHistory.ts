import { useRef, useState } from 'react';
import { withBasePath } from '../../base-path';
import { contextId, storedContextType } from '../../connected-map-context';
import { editableEdge } from '../../connected-map-links';
import { canWriteModule } from '../../module-access';
import type { ConnectedGrcLink } from '../../connected-grc-model';
import type { Graph } from '../../grcGraphLayout';
import type { Actor } from './LinkRecordModal';

export type Change = {
  action: string;
  kind: string;
  sourceId: string;
  targetId: string;
  field: string;
  relation: string;
  expectedUpdatedAt?: string;
  note: string;
  edgeId?: string;
};
export function useLinkHistory(
  g: Graph,
  links: ConnectedGrcLink[],
  actor: Actor | undefined,
  refresh: (() => Promise<unknown>) | undefined,
  tr: boolean,
) {
  const [past, undoStack] = useState<Change[]>([]),
    [future, redoStack] = useState<Change[]>([]),
    [busy, wait] = useState(false),
    [error, fail] = useState(false);
  const pending = useRef(false);
  const record = (change?: Change) => {
    redoStack([]);
    if (change?.kind === 'continuity-plan') {
      undoStack([]);
      return;
    }
    if (change) undoStack([...past.slice(-49), change]);
  };
  function inverse(change?: Change) {
    if (!actor || !change || !refresh || change.kind === 'continuity-plan') return;
    const context = change.kind === 'context';
    const node = (id: string) => (context ? g.nodes.find((n) => contextId(n.row) === id) : g.byId.get(id));
    const source = node(change.sourceId),
      target = node(change.targetId);
    if (!source || !target || !canWriteModule(actor, source.moduleId)) return;
    const raw = links.find(
      (l) =>
        l.source.id === source.id &&
        l.target.id === target.id &&
        (context
          ? l.field === 'mapContext' && storedContextType(l.relation) === change.relation
          : l.field === change.field || (change.field === 'controlRefs' && l.field === 'controlRef')),
    );
    const remove = change.action === 'link';
    if (remove ? !raw || !editableEdge(raw, links, actor) : !!raw) return;
    return {
      ...change,
      action: remove ? 'unlink' : 'link',
      expectedUpdatedAt: source.row.updatedAt,
      edgeId: raw?.matched,
      note: (tr ? 'Ters işlem' : 'Reverse change') + ' · ' + source.code + ' → ' + target.code,
    };
  }
  const undo = inverse(past.at(-1)),
    redo = inverse(future.at(-1));
  async function apply(back: boolean) {
    const body = back ? undo : redo;
    if (!body || pending.current || !refresh) return;
    pending.current = true;
    wait(true);
    fail(false);
    try {
      const response = await fetch(withBasePath('/api/connected-grc/links'), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(20000),
      });
      if (!response.ok || !(await response.json()).ok || !(await refresh())) throw Error();
      if (back) {
        undoStack(past.slice(0, -1));
        redoStack([...future, body]);
      } else {
        redoStack(future.slice(0, -1));
        undoStack([...past, body]);
      }
    } catch {
      fail(true);
      undoStack([]);
      redoStack([]);
    } finally {
      pending.current = false;
      wait(false);
    }
  }
  return { record, busy, error, undo, redo, apply };
}
