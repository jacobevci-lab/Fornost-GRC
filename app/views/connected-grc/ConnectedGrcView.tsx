'use client';
import { withBasePath } from '../../base-path';
import { useMemo, useState, useEffect } from 'react';
import { canWriteModule } from '../../module-access';
import type { ConnectedGrcRow, ConnectedGrcLink } from '../../connected-grc-model';

import {
  canonicalNodes,
  graphFor,
  types,
  connectorIssues,
  simulateFailure,
  entities,
  walk,
  structural,
  type CanonicalNode as Node,
  type Entity,
  type Gap,
} from '../../grcGraphLayout';
import { LinkRecordModal, EntityCombobox, type Actor, type Edit } from './LinkRecordModal';
import { ConnectedInspectorPanel } from './ConnectedInspectorPanel';
import { CausalSpineView } from './CausalSpineView';
import { SmartSwimlanesView } from './SmartSwimlanesView';
import { BlastRadarView } from './BlastRadarView';
import { TraceabilityMatrixView } from './TraceabilityMatrixView';
import { useLinkHistory } from './useLinkHistory';
import { downloadGraph } from './exportGraph';
import { navigateToFornost } from '../../navigation-focus';
import type { Studio } from './studio';
import '../../connected-topology/screen.css';
import './studio.css';
type Props = {
  references?: Studio['references'];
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
export default function ConnectedGrcView({
  rows,
  references,
  links,
  org,
  actor,
  tr,
  complete: loaded,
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
    [zoom, scale] = useState<number | null>(null),
    [lens, setLens] = useState(0),
    [what, simulate] = useState(false),
    [error, fail] = useState(false);
  const history = useLinkHistory(g, links, actor, refresh, tr);
  const issues = connectorIssues(rows),
    complete = loaded && !issues.length;
  useEffect(() => {
    const change = (e: KeyboardEvent) => {
      if (
        edit ||
        e.ctrlKey ||
        e.altKey ||
        e.metaKey ||
        e.shiftKey ||
        e.defaultPrevented ||
        !/^([1-4])$/.test(e.key) ||
        document.querySelector('dialog[open],[role="dialog"][aria-modal="true"]') ||
        (e.target as Element)?.closest?.('input,textarea,select,[contenteditable]')
      )
        return;
      view(Number(e.key) - 1);
      scale(null);
    };
    window.addEventListener('keydown', change);
    return () => window.removeEventListener('keydown', change);
  }, [edit]);
  const requested = focusId ?? local;
  const n =
    g.byId.get(requested) ||
    g.nodes.find((a) => a.code.toUpperCase() === requested.toUpperCase()) ||
    g.nodes.find((n) => n.entityType === 'risk') ||
    g.nodes[0];
  const t = (a: string, b: string) => (tr ? a : b);
  const head = (
    <div className="ct-heading">
      {!actor && <h2>{t('Bağlantılı GRC', 'Connected GRC')}</h2>}
      <p>
        {t(
          'Riskten kanıta güvence zincirini izleyin, zayıf halkaları ve eksik bağlantıları bulun.',
          'Trace assurance from risk to evidence and identify weak or missing links.',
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
    panel(false);
    if (segment && segment !== a.entityType) filter('');
  };
  const open = (a: Node) => openRecord(a.row);
  const can = (a: Node) =>
    !!actor &&
    !!refresh &&
    !history.busy &&
    !what &&
    ['Admin', 'Editor'].includes(actor.role) &&
    canWriteModule(actor, a.moduleId);
  const canLinkRecords = can(n);
  const link = t('+ İlişki Bağla', '+ Link Record');
  const solve = (gap: Gap) => modal({ node: gap.node, gap });
  const edge = g.edges.find((e) => e.id === selected);
  const impact = walk(g, n.id, 'both');
  const affected = g.nodes.filter((a) => a.id !== n.id && impact.has(a.id));
  const reqs = affected.filter((a) => a.entityType === 'requirement' || a.entityType === 'regulatory_change');

  const gaps = complete ? g.gaps : [],
    missing = gaps.filter(structural);
  const kpis = [
    [
      t('Doğrulanmış Bağlar', 'Verified links'),
      g.edges.length,
      g.nodes.length + ' ' + t('kanonik düğüm', 'canonical nodes'),
      () => {
        view(1);
        filter('');
        scale(null);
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
        view(3);
        setScope(true);
        scale(null);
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
      t('Odak Etki Yarıçapı', 'Focus blast radius'),
      affected.length,
      reqs.length + ' ' + t('madde / mevzuat', 'clauses / regulations'),
      () => panel(false),
      'info',
    ],
  ] as const;
  const code = (a: Node) => (
    <button
      className="ct-code"
      title={a.title}
      key={a.id}
      aria-pressed={a.id === n.id}
      onClick={() => focus(a)}
    >
      <span className="ct-id font-mono">{a.code}</span>
    </button>
  );
  const simulation = what ? simulateFailure(g, n.id) : undefined;
  const ctx: Studio = {
    references,
    g,
    n,
    tr,
    scope,
    complete,
    open,
    focus,
    can,
    solve,
    selected: edge,
    select: (e) => {
      select(e.id);
      panel(false);
    },
    simulation,
    lens,
    zoom,
    scale,
  };
  const tabs = tr
    ? ['Nedensellik Hattı', 'Akıllı Kulvarlar', 'Etki Radarı', 'İzlenebilirlik Matrisi']
    : ['Causal spine', 'Smart swimlanes', 'Blast radar', 'Traceability matrix'];
  const diffHint = t('Kayıtlı grafik bazı sunulmuyor.', 'No saved graph baseline is available.');
  return (
    <section className="ct-root ct-studio">
      <div className="ct-row ct-top">
        {head}
        <EntityCombobox
          label={t('Odak Kaydı Seç', 'Select focus record')}
          nodes={filtered}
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
      {(error || history.error) && (
        <p role="alert">{t('Harita güncellenemedi. Yenileyin.', 'Map update failed. Refresh to retry.')}</p>
      )}
      {requested &&
        !g.byId.has(requested) &&
        !g.nodes.some((a) => a.code.toUpperCase() === requested.toUpperCase()) && (
          <p role="status">
            {t(
              'Aranan kayıt bu kapsamda bulunamadı. Varsayılan odak gösteriliyor.',
              'Record unavailable in this scope. Showing the default focus.',
            )}
          </p>
        )}
      <div className="ct-kpis">
        {kpis.map(([key, value, hint, click, tone]) => (
          <button key={key} data-metric={key} data-tone={tone} onClick={click}>
            <b>{key}</b>
            <i aria-hidden="true">↗</i>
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
          {filtered.slice(0, 7).map(code)}
          {!filtered.length && <small>{t('Kayıt yok', 'No records')}</small>}
        </div>
      </div>

      <div className="ct-rule ct-row">
        <span>
          ⓘ{' '}
          {t(
            'Bağlantı yalnızca ilişki kapsamını kanıtlar. İşletim etkinliği için doğrulanmış kanıt ve test sonuçları gerekir.',
            'Links show coverage only. Operating effectiveness requires verified evidence and test results.',
          )}
        </span>
        {issues.map((r) => (
          <button
            key={r.id}
            onClick={() => {
              const source =
                r.data.kind === 'automation-source' ? r.data.canonicalRefs : r.data.automationSourceRef;
              if (Array.isArray(source) && source.length)
                navigateToFornost({ module: 'Kanıt Otomasyonu', filter: { sourceRef: String(source[0]) } });
              else openRecord(r);
            }}
          >
            {t('Kısmi Kaynak', 'Partial source')} · {r.code || String(r.data.title || '—')}
          </button>
        ))}
      </div>
      <div className="ct-grid">
        <div className="ct-panel ct-left">
          <div className="ct-row ct-tabs">
            {tabs.map((label, i) => (
              <button
                key={i}
                aria-pressed={i === tab}
                onClick={() => {
                  view(i);
                  scale(null);
                }}
              >
                {i + 1} · {label}
              </button>
            ))}
          </div>
          <div className="ct-row ct-tools">
            <div className="ct-row">
              <button aria-pressed={!scope} onClick={() => setScope(false)}>
                {t('Odak Zinciri', 'Focus chain')}
              </button>
              <button aria-pressed={scope} onClick={() => setScope(true)}>
                {t('Tüm Kapsam', 'Full scope')}
              </button>
            </div>
            <select
              value={lens}
              onChange={(e) => setLens(Number(e.target.value))}
              aria-label={t('Analiz merceği', 'Lens')}
            >
              {(tr
                ? ['Güvence', 'FAIR ($)', 'Tazelik', 'SoD / Denetim', 'Çerçeve']
                : ['Assurance', 'FAIR ($)', 'Freshness', 'SoD / Audit', 'Framework']
              ).map((name, i) => (
                <option key={name} value={i}>
                  {name}
                </option>
              ))}
            </select>
            <button aria-pressed={what} onClick={() => simulate(!what)}>
              ⚡ What-If
            </button>
            <span className="ct-diff" title={diffHint} tabIndex={0} aria-label={diffHint}>
              <button disabled>Snapshot Diff</button>
              <small>{diffHint}</small>
            </span>
            {canLinkRecords && (
              <div className="ct-row">
                <button
                  aria-label={t('Geri Al', 'Undo')}
                  disabled={!history.undo}
                  onClick={() => void history.apply(true)}
                >
                  ↶
                </button>
                <button
                  aria-label={t('İleri Al', 'Redo')}
                  disabled={!history.redo}
                  onClick={() => void history.apply(false)}
                >
                  ↷
                </button>
              </div>
            )}
            {tab !== 1 && (
              <div className="ct-row">
                <button
                  aria-label={t('Uzaklaştır', 'Zoom out')}
                  onClick={() => scale(Math.max(0.3, (zoom || 1) - 0.1))}
                >
                  −
                </button>
                <span className="ct-id">
                  {zoom ? Math.round(zoom * 100) + '%' : tab === 2 ? 'Auto' : '100%'}
                </span>
                <button
                  aria-label={t('Yakınlaştır', 'Zoom in')}
                  onClick={() => scale(Math.min(1.75, (zoom || 1) + 0.1))}
                >
                  +
                </button>
                <button onClick={() => scale(0)}>{t('Sığdır', 'Fit')}</button>
              </div>
            )}
            <select
              aria-label={t('Dışa Aktar', 'Export')}
              value=""
              onChange={(e) => {
                if (e.target.value) downloadGraph(ctx, e.target.value);
              }}
            >
              <option value="">{t('Dışa Aktar', 'Export')}</option>
              {['svg', 'json', 'md'].map((ext) => (
                <option key={ext} value={ext}>
                  .{ext}
                </option>
              ))}
            </select>
          </div>
          {simulation && (
            <div className="ct-simulation" role="status">
              {t('Simülasyon Modu', 'Simulation mode')} · {n.code} → {simulation.size - 1}{' '}
              {t('etkilenen kayıt', 'affected records')} · {t('Salt okunur', 'Read only')}
            </div>
          )}
          {tab === 0 ? (
            <CausalSpineView {...ctx} />
          ) : tab === 1 ? (
            <SmartSwimlanesView {...ctx} />
          ) : tab === 2 ? (
            <BlastRadarView {...ctx} />
          ) : (
            <TraceabilityMatrixView {...ctx} />
          )}
          <div className="ct-row ct-legend">
            <span>{t('Doğrulanmış Bağlantı', 'Verified link')}</span>
            <span>{t('Zayıflamış / İstisna', 'Weakened / Exception')}</span>
            <span>{t('Yapısal Boşluk', 'Structural gap')}</span>
            {what && <b>What-If</b>}
          </div>
        </div>
        <ConnectedInspectorPanel {...{ ctx, radar, panel, modal, actor, links, view, setScope }} />
      </div>
      {edit && actor && refresh && can(edit.node) && (
        <LinkRecordModal
          {...{ edit, g, actor, links, tr }}
          sources={rows.filter((r) => r.data.kind === 'automation-source')}
          close={() => modal(undefined)}
          saved={async (a, change) => {
            modal(undefined);
            focus(a);
            fail(false);
            panel(false);
            try {
              if (await refresh()) history.record(change);
              else fail(true);
            } catch {
              fail(true);
            }
          }}
        />
      )}
    </section>
  );
}
