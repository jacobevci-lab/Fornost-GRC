'use client';
import { Inspector, type Pane } from '../workspace-inspector';
import { layout, gapLabels, gapKey, type Mode } from './layout';
import { useMemo, useState } from 'react';
import { canWriteModule } from '../module-access';
import type { ConnectedGrcRow, ConnectedGrcLink } from '../connected-grc-model';
import { editableEdge } from '../connected-map-links';
import {
  canonicalNodes,
  graphFor,
  types,
  relations,
  entities,
  type CanonicalNode as Node,
  type Entity,
  type Edge,
  type Gap,
} from './engine';
import { Editor, EntityCombobox, type Actor, type Edit } from './editor';
import { Canvas } from './canvas';

type Props = {
  rows: ConnectedGrcRow[];
  links: ConnectedGrcLink[];
  org: string;
  actor?: Actor;
  complete: boolean;
  loading?: boolean;
  tr: boolean;
  initialRadar?: boolean;
  focusId?: string;
  setFocus?: (id: string) => void;
  openRecord: (r: ConnectedGrcRow) => void;
  refresh?: () => Promise<unknown>;
};
export default function TopologyScreen({
  rows,
  links,
  org,
  actor,
  tr,
  complete,
  loading,
  initialRadar = false,
  focusId,
  setFocus,
  openRecord,
  refresh,
}: Props) {
  const g = useMemo(() => graphFor(canonicalNodes(rows, org, tr), links), [rows, org, tr, links]);
  const [local, choose] = useState(''),
    [tab, view] = useState<Pane>(0),
    [mode, switchMode] = useState<Mode>(initialRadar ? 'radar' : 'spine'),
    [segment, filter] = useState<Entity | ''>(''),
    [selected, select] = useState(''),
    [active, activate] = useState(false),
    [shown, show] = useState(false),
    [edit, modal] = useState<Edit>(),
    [error, fail] = useState(false);
  const [limit, setLimit] = useState(40);
  const t = (a: string, b: string) => (tr ? a : b),
    idx = tr ? 0 : 1;
  const matches = g.nodes.filter((a) => !segment || a.entityType === segment);
  const n =
    matches.find((a) => a.id === (focusId ?? local)) || matches.find((a) => a.entityType === 'risk') || matches[0];
  const gaps = useMemo(() => (complete && !error ? g.gaps : []), [g, complete, error]);
  const gap = gaps.find((m) => gapKey(m) === selected),
    edge = g.edges.find((e) => e.id === selected);
  const scene = useMemo(
    () => n && layout(g, n, mode, segment, gaps, edge, gap),
    [g, n, mode, segment, gaps, edge, gap],
  );
  const can = (a: Node) =>
    !!actor &&
    !!refresh &&
    g.nodes.length >= 2 &&
    ['Admin', 'Editor'].includes(actor.role) &&
    canWriteModule(actor, a.moduleId);
  function focus(a: Node, key = '', pane: Pane = 0) {
    (setFocus || choose)(a.id);
    if (segment && segment !== a.entityType) filter('');
    setLimit(40);
    select(key);
    view(pane);
    show(true);
    activate(true);
    requestAnimationFrame(() => {
      const close = document.querySelector<HTMLButtonElement>('.fw-map .fw-inspector .fw-dismiss');
      if (close?.offsetWidth) close.focus();
    });
  }
  function inspect(m: Gap) {
    focus(m.node, gapKey(m), 2);
  }
  function link(e: Edge) {
    focus(e.from, e.id, 1);
  }
  const warning = (
    <div role="alert" className="fw-line fw-warning">
      {t('Kaynaklar eksik. Boşluk analizi yapılamadı.', 'Incomplete sources. Gap analysis unavailable.')}
      {refresh && (
        <button
          onClick={async () => {
            try {
              fail(!(await refresh()));
            } catch {
              fail(true);
            }
          }}
        >
          {t('Yeniden dene', 'Retry')}
        </button>
      )}
    </div>
  );
  if (!g.nodes.length)
    return (
      <div className="fw-surface fw-empty" role="status">
        {loading
          ? t('Harita yükleniyor…', 'Loading map…')
          : complete
            ? t('Bu kapsamda kayıt yok.', 'No records in this scope.')
            : warning}
      </div>
    );
  const modes = {
    spine: t('Nedensellik Omurgası', 'Causal Spine'),
    lanes: t('Akıllı Kulvarlar', 'Smart Swimlanes'),
    radar: t('Etki Radarı', 'Blast Radar'),
  };
  const tools = (
    <div className="fw-line fw-maptools">
      {Object.entries(modes).map(([key, name]) => (
        <button key={key} aria-pressed={mode === key} onClick={() => switchMode(key as Mode)}>
          {name}
        </button>
      ))}
      <select
        aria-label={t('Kayıt türü', 'Record type')}
        value={segment}
        onChange={(e) => {
          filter(e.target.value as Entity | '');
          select('');
          activate(false);
          show(false);
          view(0);
        }}
      >
        <option value="">{t('Tüm türler', 'All types')}</option>
        {entities.map((k) => (
          <option key={k} value={k}>
            {types[k][idx + 1]}
          </option>
        ))}
      </select>
      <EntityCombobox nodes={matches} value={n} label={t('Bul', 'Find')} choose={(a) => focus(a)} tr={tr} />
    </div>
  );
  if (!scene)
    return (
      <div className="fw-surface">
        {tools}
        <div className="fw-empty" role="status">
          {t('Eşleşen kayıt yok', 'No matching records')}
          <button onClick={() => filter('')}>{t('Filtreyi temizle', 'Clear filter')}</button>
        </div>
      </div>
    );
  const related = [...g.incoming.get(n.id)!, ...g.outgoing.get(n.id)!],
    others = g.nodes.filter((a) => a !== n && scene.chain.ids.has(a.id));
  const proofs = [n, ...others].filter((a) => ['evidence', 'test'].includes(a.entityType));
  const missing = gaps.filter((m) => m.node === n);
  const more = (count: number) =>
    count > limit && (
      <button onClick={() => setLimit(limit + 40)}>
        {t('Daha fazla göster', 'Show more')} · {count - limit}
      </button>
    );
  const jump = (a: Node) => (
    <button key={a.id} className="fw-jump" title={a.title} onClick={() => focus(a)}>
      {a.code} · {a.title}
    </button>
  );
  const name = (e: Edge) => e.from.code + ' → ' + e.to.code;
  const details = (
    <>
      <div className="fw-facts">
        <span>{t('Tür', 'Type')}</span>
        <b>
          L{types[n.entityType][4] + 1} · {types[n.entityType][idx + 1]}
        </b>
        <span>{t('Sorumlu', 'Owner')}</span>
        <b>{n.owner}</b>
        <span>{t('Durum', 'Status')}</span>
        <span className="fw-badge" data-state={n.tone}>
          {n.statusLabel}
        </span>
        <span>{t('Gelen / giden', 'In / out')}</span>
        <b>
          {g.incoming.get(n.id)!.length} / {g.outgoing.get(n.id)!.length}
        </b>
      </div>
      {(edge || gap) && jump(n)}
      <h3>
        {t('Etki zinciri', 'Impact chain')} · {others.length}
      </h3>
      {others.slice(0, limit).map(jump)}
      {more(others.length)}
      {related.length > 0 && (
        <>
          <h3>{t('Doğrudan ilişkiler', 'Direct links')}</h3>
          {related.slice(0, 4).map((e) => (
            <button className="fw-jump" key={e.id} onClick={() => link(e)}>
              {name(e)} · {relations[e.relation][idx]}
            </button>
          ))}
        </>
      )}
    </>
  );
  const mappings = (
    <>
      {edge && (
        <>
          <strong>{relations[edge.relation][idx]}</strong>
          {jump(edge.from)}
          {jump(edge.to)}
          {actor &&
            refresh &&
            ['Admin', 'Editor'].includes(actor.role) &&
            edge.raw &&
            editableEdge(edge.raw, links, actor) && (
              <button onClick={() => modal({ node: edge.from, edge })}>
                {t('Bağlantıyı kaldır', 'Remove link')}
              </button>
            )}
        </>
      )}
      <div className="fw-line">
        <h3>
          {t('Doğrudan ilişkiler', 'Direct links')} · {related.length}
        </h3>
        {can(n) && (
          <button className="fw-primary" onClick={() => modal({ node: n })}>
            {t('+ İlişki bağla', '+ Link record')}
          </button>
        )}
      </div>
      {related.slice(0, limit).map((e) => (
        <button className="fw-jump" key={e.id} aria-pressed={e === edge} onClick={() => link(e)}>
          {name(e)} · {relations[e.relation][idx]}
        </button>
      ))}
      {more(related.length)}
    </>
  );
  const evidence = (
    <>
      {complete && !error && (
        <>
          <h3>
            {t('Güvence boşlukları', 'Assurance gaps')} · {missing.length}
          </h3>
          {missing.map((m) => (
            <div key={gapKey(m)} className="fw-line">
              <button aria-pressed={gap === m} onClick={() => inspect(m)}>
                {gapLabels[m.kind][idx]}
              </button>
              {can(m.node) && (
                <button className="fw-primary" onClick={() => modal({ node: m.node, gap: m })}>
                  {t('Bağlantı ekle', 'Map record')}
                </button>
              )}
            </div>
          ))}
        </>
      )}
      <h3>
        {t('Bağlı kanıt ve testler', 'Linked evidence and tests')} · {proofs.length}
      </h3>
      {proofs.slice(0, limit).map((a) => (
        <div key={a.id} className="fw-line">
          {jump(a)}
          <span className="fw-badge" data-state={a.tone}>
            {a.statusLabel}
          </span>
        </div>
      ))}
      {more(proofs.length)}
    </>
  );
  return (
    <section className="fw-surface fw-map" aria-label={t('Bağlantılı GRC', 'Connected GRC')} aria-busy={!!loading}>
      {tools}
      {loading ? <div role="status">{t('Yükleniyor…', 'Refreshing…')}</div> : (!complete || error) && warning}
      <div className="fw-line fw-stats">
        <button aria-pressed={active} onClick={() => activate(!active)}>
          {active ? t('Odak Zincirinden çık', 'Exit Focus Chain') : t('Odak Zinciri', 'Focus Chain')}
        </button>
        <span>
          {t('Bağlar', 'Links')} · {g.edges.length}
        </span>
        <button
          onClick={() => {
            view(1);
            show(true);
          }}
        >
          {t('Doğrudan', 'Direct')} · {related.length}
        </button>
        {complete && !error && (
          <button disabled={!gaps.length} onClick={() => inspect(gaps[(gaps.indexOf(gap!) + 1) % gaps.length])}>
            {t('Sonraki boşluk', 'Next gap')} · {gaps.length}
          </button>
        )}
        <button onClick={() => show(!shown)} className="fw-dismiss">
          {shown ? t('Harita', 'Map') : n.code + ' ↗'}
        </button>
      </div>
      <div className="fw-split" data-inspect={shown}>
        <div className="fw-board">
          <Canvas {...{ scene, n, mode, tr, active, edge, gap, inspect, link }} pick={(a) => focus(a)} />
        </div>
        <Inspector
          key={n.id + selected}
          tr={tr}
          code={gap ? t('Hayalet Boşluk', 'Ghost Gap') + ' · ' + n.code : edge ? name(edge) : n.code}
          title={gap ? gapLabels[gap.kind][idx] : edge ? relations[edge.relation][idx] : n.title}
          action={<button onClick={() => openRecord(n.row)}>{t('Dosyayı aç', 'Open file')} ↗</button>}
          tab={tab}
          setTab={view}
          close={() => {
            show(false);
            requestAnimationFrame(() =>
              document.querySelector<HTMLButtonElement>('.fw-map .fw-stats .fw-dismiss')?.focus(),
            );
          }}
          panels={[details, mappings, evidence]}
        />
      </div>
      {edit && actor && refresh && (
        <Editor
          {...{ edit, g, actor, links, tr }}
          close={() => modal(undefined)}
          saved={async (a) => {
            modal(undefined);
            focus(a);
            fail(false);
            try {
              if (!(await refresh())) fail(true);
            } catch {
              fail(true);
            }
          }}
        />
      )}
    </section>
  );
}
