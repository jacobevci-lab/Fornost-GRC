'use client';
import { withBasePath } from '../base-path';
import { useMemo, useState, useEffect } from 'react';
import { canWriteModule } from '../module-access';
import type { ConnectedGrcRow, ConnectedGrcLink } from '../connected-grc-model';
import { editableEdge } from '../connected-map-links';
import {
  canonicalNodes,
  graphFor,
  types,
  relations,
  entities,
  walk,
  paths,
  weak,
  structural,
  type CanonicalNode as Node,
  type Entity,
  type Edge,
  type Gap,
} from './engine';
import { Editor, EntityCombobox, type Actor, type Edit } from './editor';
import { Canvas, StatusChip } from './canvas';
import './screen.css';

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
const labels = {
  missing_control: ['Kontrol Eksik', 'Missing control'],
  missing_evidence: ['Kanıt Eksik', 'Missing evidence'],
  untested_control: ['Test Eksik', 'Missing test'],
  weakened_chain: ['Zayıflamış zincir', 'Weakened chain'],
  orphan_record: ['Bağlantısız kayıt', 'Orphan record'],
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
  useEffect(() => {
    const face = new FontFace(
      'IBM Plex Mono',
      'url(' + withBasePath('/fonts/connected-topology/ibm-plex-mono-latin-500-normal.woff2') + ')',
      { weight: '500', display: 'swap' },
    );
    let active = true;
    void face
      .load()
      .then((font) => {
        if (active) document.fonts.add(font);
      })
      .catch(() => {});
    return () => {
      active = false;
      document.fonts.delete(face);
    };
  }, []);
  const g = useMemo(() => graphFor(canonicalNodes(rows, org, tr), links), [rows, links, org, tr]);
  const [local, choose] = useState(''),
    [tab, view] = useState(0),
    [radar, panel] = useState(initialRadar),
    [scope, setScope] = useState(false),
    [segment, filter] = useState<Entity | ''>(''),
    [selected, select] = useState(''),
    [edit, modal] = useState<Edit>(),
    [expanded, expand] = useState<string[]>([]),
    [error, fail] = useState(false);
  const n = g.byId.get(focusId ?? local) || g.nodes.find((n) => n.entityType === 'risk') || g.nodes[0];
  const t = (a: string, b: string) => (tr ? a : b),
    idx = tr ? 0 : 1;
  const head = (
    <div className="ct-heading">
      {!actor && <h2>{t('Bağlantılı GRC', 'Connected GRC')}</h2>}
      <p>
        {t(
          'Varlıklar, riskler, gereksinimler, kontroller, kanıtlar ve CAPA kayıtları arasındaki uçtan uca güvence topolojisi, nedensellik izleme ve kapsam boşluğu analizi.',
          'End-to-end assurance topology, causal tracing and coverage gap analysis across assets, risks, requirements, controls, evidence and CAPA records.',
        )}
      </p>
    </div>
  );
  if (!n || loading)
    return (
      <div className="ct-root">
        {head}
        <p role="status">
          {loading
            ? t('Bağlantılar yükleniyor…', 'Loading connections…')
            : t('Bu kapsamda kayıt yok.', 'No records in this scope.')}
        </p>
      </div>
    );
  const moreTypes = entities.slice(4);
  const filtered = g.nodes.filter((a) => !segment || a.entityType === segment);
  const focus = (a: Node) => {
    (setFocus || choose)(a.id);
    select('');
    expand([]);
    if (segment && segment !== a.entityType) filter('');
  };
  const open = (a: Node) => openRecord(a.row);
  const can = (a: Node) =>
    !!actor &&
    !!refresh &&
    g.nodes.length >= 2 &&
    ['Admin', 'Editor'].includes(actor.role) &&
    canWriteModule(actor, a.moduleId);
  const canLinkRecords = can(n);
  const file = t('Dosyayı aç', 'Open file') + ' ↗',
    link = t('+ İlişki Bağla', '+ Link Record');
  const solve = (gap: Gap) => modal({ node: gap.node, gap });
  const edge = g.edges.find((e) => e.id === selected);
  const impact = walk(g, n.id, 'both'),
    up = walk(g, n.id, 'up'),
    down = walk(g, n.id, 'down');
  const affected = g.nodes.filter((a) => a.id !== n.id && impact.has(a.id));
  const reqs = affected.filter((a) => a.entityType === 'requirement');
  const incoming = g.incoming.get(n.id)!,
    outgoing = g.outgoing.get(n.id)!;
  const gaps = complete ? g.gaps : [],
    missing = gaps.filter(structural);
  const kpis = [
    [
      t('Doğrulanmış Bağlar', 'Verified links'),
      g.edges.length,
      g.nodes.length + ' ' + t('kanonik düğüm', 'canonical nodes'),
      () => {
        view(0);
        setScope(true);
      },
      'info',
    ],
    [
      t('Güvencelenebilir Riskler', 'Assurable risks'),
      complete ? g.assurable + ' / ' + g.risks : '—',
      t('Kontrol, kanıt ve test', 'Control, evidence and test'),
      () => {
        filter('risk');
        panel(true);
      },
      !complete || !g.risks ? 'neutral' : g.assurable === g.risks ? 'positive' : 'warning',
    ],
    [
      t('Kapsam Boşlukları', 'Coverage gaps'),
      complete ? missing.length : '—',
      (complete ? gaps.filter((a) => a.kind === 'weakened_chain').length : '—') +
        ' ' +
        t('operasyonel zayıflama', 'operational weaknesses'),
      () => panel(true),
      missing.length ? 'danger' : 'neutral',
    ],
    [
      t('Odak Etki Çapı', 'Focus blast radius'),
      affected.length,
      reqs.length + ' ' + t('uyumluluk maddesi', 'compliance clauses'),
      () => panel(false),
      'info',
    ],
  ] as const;
  const code = (a: Node, quick = false) => (
    <button
      className="ct-code"
      title={quick ? undefined : a.title}
      aria-label={quick ? a.code + ' · ' + a.title : undefined}
      key={a.id}
      aria-pressed={a.id === n.id}
      onClick={() => focus(a)}
    >
      <span className="ct-id font-mono">{a.code}</span>
    </button>
  );
  const remove = (e: Edge) =>
    actor && ['Admin', 'Editor'].includes(actor.role) && e.raw && editableEdge(e.raw, links, actor) ? (
      <button
        className="ct-trash"
        title={t('Bağlantıyı Kaldır', 'Remove link')}
        aria-label={t('Bağlantıyı Kaldır', 'Remove link') + ' ' + e.from.code + ' → ' + e.to.code}
        onClick={() => modal({ edge: e, node: n })}
      >
        <svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6">
          <path d="M2 5h16M7 5V2h6v3M5 5l1 13h8l1-13M9 8v7m2-7v7" />
        </svg>
      </button>
    ) : null;
  const item = (e: Edge, actions = true) => {
    const inwards = e.to === n,
      a = inwards ? e.from : e.to;
    return (
      <div key={e.id} className="ct-item">
        <button onClick={() => focus(a)}>
          <small>
            {inwards ? '← ' : '→ '}
            {relations[e.relation][idx]}
          </small>
          <span>
            <span className="ct-id font-mono">{a.code}</span> {a.title}
          </span>
        </button>
        {actions && remove(e)}
      </div>
    );
  };
  const group = (es: Edge[], inwards: boolean) => {
    const key = inwards ? 'up' : 'down',
      more = expanded.includes(key);
    return (
      <div>
        <b>{inwards ? t('Gelen İlişkiler', 'Incoming links') : t('Giden İlişkiler', 'Outgoing links')}</b>
        {!es.length && <p>—</p>}
        {es.slice(0, more ? es.length : 2).map((e) => item(e, false))}
        {es.length > 2 && (
          <button onClick={() => expand(more ? expanded.filter((k) => k !== key) : [...expanded, key])}>
            {more ? t('Daralt', 'Show less') : t('Daha fazla göster', 'Show more') + ' (+' + (es.length - 2) + ')'}
          </button>
        )}
      </div>
    );
  };
  const summary = (
    <div className="ct-summary">
      <small>{t('Odak Kayıt', 'Focus record')}</small>
      <div className="ct-row">
        <span className="ct-id font-mono">{n.code}</span>
        <StatusChip n={n} />
      </div>
      <b>{n.title}</b>
      <span>
        <i>{n.owner.slice(0, 1).toUpperCase()}</i> {n.owner}
      </span>
      <button onClick={() => open(n)}>{file}</button>
    </div>
  );
  const visited = new Set([n.id]);
  function tree(node: Node, depth: number): React.ReactNode {
    if (depth === 4) return null;
    return g.outgoing.get(node.id)!.map((e) => {
      if (visited.has(e.to.id)) return null;
      visited.add(e.to.id);
      return (
        <div className="ct-branch" key={e.id}>
          <div className="ct-row">
            <small>{relations[e.relation][idx]}</small>
            {code(e.to)}
            <b>{e.to.title}</b>
            <StatusChip n={e.to} />
            <button onClick={() => open(e.to)}>{file}</button>
            {remove(e)}
          </div>
          {tree(e.to, depth + 1)}
        </div>
      );
    });
  }
  const impactTitle = t('Etki Çapı ve Bağlantılar', 'Blast radius and links'),
    empty = <p>{t('Bağlantı yok.', 'No links.')}</p>;
  return (
    <section className="ct-root">
      <div className="ct-row ct-top">
        {head}
        <EntityCombobox
          label={t('Odak Kaydı Seç', 'Select focus record')}
          nodes={g.nodes}
          value={n}
          tr={tr}
          choose={focus}
        />
        {canLinkRecords && (
          <button className="ct-primary" onClick={() => modal({ node: n })}>
            {link}
          </button>
        )}
      </div>
      {!complete && (
        <p role="status">
          {t(
            'Kısmi kaynak. Eksik bağlantılar ve güvence sonucu doğrulanamadı.',
            'Partial source. Missing links and assurance could not be verified.',
          )}
        </p>
      )}
      {error && <p role="alert">{t('Harita güncellenemedi. Yenileyin.', 'Map update failed. Refresh to retry.')}</p>}
      <div className="ct-kpis">
        {kpis.map(([key, value, hint, click, tone]) => (
          <button key={key} data-metric={key} data-tone={tone} onClick={click}>
            <b>{key}</b>
            <strong data-typography="metric">{value}</strong>
            <small>{hint}</small>
          </button>
        ))}
      </div>
      <div className="ct-row ct-filters">
        <div className="ct-scroll">
          <button aria-pressed={!segment} onClick={() => filter('')}>
            {t('Tümü', 'All')}
          </button>
          {entities.slice(0, 4).map((k) => (
            <button key={k} aria-pressed={segment === k} onClick={() => filter(k)}>
              {types[k][tr ? 1 : 2]}
            </button>
          ))}
          <select
            aria-label={t('Diğer Türler', 'Other types')}
            value={segment && moreTypes.includes(segment) ? segment : ''}
            onChange={(e) => filter(e.target.value as Entity | '')}
          >
            <option value="">
              {t('Diğer Türler', 'Other types')} ({moreTypes.length})
            </option>
            {moreTypes.map((k) => (
              <option key={k} value={k}>
                {types[k][tr ? 1 : 2]}
              </option>
            ))}
          </select>
        </div>
        <div className="ct-scroll">
          {filtered.slice(0, 7).map((a) => code(a, true))}
          {!filtered.length && <small>{t('Kayıt yok', 'No records')}</small>}
        </div>
      </div>
      <p className="ct-rule">
        ⓘ{' '}
        {t(
          'Bağlantı yalnızca ilişki kapsamını kanıtlar; işletim etkinliği için doğrulanmış kanıt ve test sonuçları gerekir.',
          'A link only establishes relationship coverage. Operating effectiveness requires verified evidence and test results.',
        )}
      </p>
      <div className="ct-grid">
        <div className="ct-panel">
          <div className="ct-row ct-tabs">
            {[
              t('Topoloji Haritası', 'Topology Map'),
              t('Denetim Yolları', 'Audit Paths'),
              t('Soy Ağacı', 'Lineage Tree'),
            ].map((name, i) => (
              <button key={name} aria-pressed={i === tab} onClick={() => view(i)}>
                {name}
              </button>
            ))}
            {missing
              .filter((a) => a.node === n)
              .map((a) => (
                <span key={a.kind} className="ct-status" data-tone="warning">
                  {labels[a.kind][idx]}
                </span>
              ))}
          </div>
          {tab === 0 ? (
            <Canvas
              {...{ tr, g, n, complete, scope, setScope, focus, open, solve, can }}
              select={(e) => {
                select(e.id);
                panel(false);
              }}
            />
          ) : tab === 1 ? (
            <div className="ct-content">
              <div className="ct-flow">
                {group(incoming, true)}
                <span>→</span>
                {summary}
                <span>→</span>
                {group(outgoing, false)}
              </div>
              <h3>{t('Uçtan Uca Denetim Yolları', 'End-to-end audit paths')}</h3>
              {paths(g, n.id).map(({ path, state }, i) => (
                <div className="ct-path" key={i}>
                  <div className="ct-row">
                    <span
                      className="ct-status"
                      data-tone={
                        !complete
                          ? 'neutral'
                          : state === 'broken'
                            ? 'danger'
                            : state === 'weak'
                              ? 'warning'
                              : 'positive'
                      }
                    >
                      {!complete
                        ? '—'
                        : state === 'broken'
                          ? t('Kırık Boşluk', 'Broken gap')
                          : state === 'weak'
                            ? t('Zayıflamış / İstisna', 'Weakened / Exception')
                            : t('Doğrulanmış Uçtan Uca', 'Verified end-to-end')}
                    </span>
                    <small>
                      {path.length - 1} {t('adım', 'hops')}
                    </small>
                  </div>
                  <div className="ct-scroll">
                    {path.map((a, j) => (
                      <span key={a.id}>
                        {j > 0 && ' → '}
                        {code(a)}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="ct-content">
              <div className="ct-row">
                {code(n)}
                <b>{n.title}</b>
                <StatusChip n={n} />
                <button onClick={() => open(n)}>{file}</button>
              </div>
              {outgoing.length ? tree(n, 0) : empty}
            </div>
          )}
        </div>
        <aside className="ct-panel ct-aside">
          <div className="ct-row ct-tabs">
            <button aria-pressed={!radar} onClick={() => panel(false)}>
              {impactTitle}
            </button>
            <button aria-pressed={radar} onClick={() => panel(true)}>
              {t('Boşluk Radarı', 'Gap radar')} ({complete ? gaps.length : '—'})
            </button>
          </div>
          <div className="ct-content" key={String(radar) + n.id + selected}>
            {radar ? (
              <>
                {!gaps.length && <p>{!complete ? '—' : t('Boşluk bulunamadı.', 'No gaps found.')}</p>}
                {gaps.map((a) => (
                  <div className="ct-gap" data-kind={a.kind} key={a.kind + a.node.id}>
                    <span className="ct-status" data-tone={structural(a) ? 'danger' : 'warning'}>
                      {labels[a.kind][idx]}
                    </span>
                    <p>
                      <span className="ct-id font-mono">{a.node.code}</span> {a.node.title}
                    </p>
                    <div className="ct-row">
                      <button
                        onClick={() => {
                          focus(a.node);
                          view(0);
                          setScope(false);
                        }}
                      >
                        {t('Grafikte odakla', 'Focus on graph')}
                      </button>
                      {can(a.node) && <button onClick={() => solve(a)}>{t('Boşluğu çöz', 'Resolve gap')}</button>}
                    </div>
                  </div>
                ))}
              </>
            ) : (
              <>
                {edge && (
                  <div className="ct-row ct-selected">
                    <span className="ct-id font-mono">{edge.from.code}</span> → {relations[edge.relation][idx]} →{' '}
                    <span className="ct-id font-mono">{edge.to.code}</span>
                    {remove(edge)}
                  </div>
                )}
                {summary}
                <div className="ct-counts">
                  {[
                    [t('Üst Kaynaklar', 'Upstream'), up.size - 1],
                    [t('Alt Zincir', 'Downstream'), down.size - 1],
                    [t('Zayıf Halka', 'Weak links'), affected.filter(weak).length],
                  ].map(([title, count]) => (
                    <span key={title}>
                      <b>{count}</b>
                      {title}
                    </span>
                  ))}
                </div>
                <h3>{t('Etkilenen Uyumluluk Maddeleri', 'Affected compliance clauses')}</h3>
                <div className="ct-row">{reqs.length ? reqs.map((a) => code(a)) : '—'}</div>
                <div className="ct-row">
                  <h3>{t('Doğrudan İlişkiler', 'Direct links')}</h3>
                  {canLinkRecords && <button onClick={() => modal({ node: n })}>{link}</button>}
                </div>
                {!incoming.length && !outgoing.length && empty}
                {incoming.length > 0 && <small>{t('Gelen', 'Incoming')}</small>}
                {incoming.map((e) => item(e))}
                {outgoing.length > 0 && <small>{t('Giden', 'Outgoing')}</small>}
                {outgoing.map((e) => item(e))}
              </>
            )}
          </div>
        </aside>
      </div>
      {edit && actor && refresh && (
        <Editor
          {...{ edit, g, actor, links, tr }}
          close={() => modal(undefined)}
          saved={async (a) => {
            modal(undefined);
            focus(a);
            fail(false);
            panel(false);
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
