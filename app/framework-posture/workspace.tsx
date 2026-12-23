'use client';
import './workspace.css';
import { TablePagination } from '../paginated-table';
import { downloadSoa } from './soa-export';
import { useEffect, useMemo, useRef, useState } from 'react';
import { displayTitle } from './iso-display';
import { getCatalogStatus } from '../framework-catalog-status';
import { postureRequest, usePosture } from './client';
import { DecisionEditor, type WorkspaceProps } from './decision-editor';
import { ImplementationCell } from './direct-editor';
import { ScopeCell } from './scope-cell';
import { matchesBranch, RequirementIndex } from './requirement-index';
import {
  implementationIndex,
  matchesRequirement,
  reasonLabels,
  requirementState,
  statusLabel,
} from './requirements';
import type { Matrix, Overview, Requirement } from './types';
import { Inspector, type Pane } from '../workspace-inspector';

const preferred: Record<string, string> = {
  'ISO/IEC 27001:2022': 'ISO 27001',
  'SOC 2 Trust Services Criteria': 'SOC 2',
  'KVKK (6698)': 'KVKK',
  'NIST Cybersecurity Framework (CSF) 2.0': 'NIST CSF',
  'PCI DSS 4.0.1': 'PCI DSS',
  'DORA (EU 2022/2554)': 'DORA',
};

const rowId = (ref: string) => 'posture-ref-' + encodeURIComponent(ref);

function Program({
  name,
  enrolled,
  initialRef,
  counts,
  frameworks,
  onSaved,
  ...props
}: WorkspaceProps & {
  name: string;
  enrolled: boolean;
  initialRef: string;
  counts: Overview['controlFrameworkCounts'];
  frameworks: Overview['controlFrameworks'];
  onSaved: () => void;
}) {
  const { tr } = props;
  const [pageSize, setPageSize] = useState(25);
  const [revision, refresh] = useState(0),
    [query, setQuery] = useState(''),
    [openOnly, setOpenOnly] = useState(false);
  const [page, setPage] = useState<number | null>(null),
    [selected, select] = useState(initialRef),
    [message, setMessage] = useState('');
  const [branch, setBranch] = useState(''),
    [shared, setShared] = useState(false);
  const [tab, setTab] = useState<Pane>(0);
  const [outline, setOutline] = useState(false);
  const [gapFilter, setGapFilter] = useState('all');
  const { data: matrix, error } = usePosture<Matrix>(enrolled ? { name } : { name, preview: '1' }, revision);
  const pendingFocus = useRef(initialRef);
  const loaded = !!matrix;
  useEffect(() => {
    if (loaded && pendingFocus.current) {
      document.getElementById(rowId(pendingFocus.current))?.focus();
      pendingFocus.current = '';
    }
  }, [loaded]);
  const data = useMemo(
    () =>
      matrix && {
        ...matrix,
        requirements: matrix.requirements.map((row) => ({
          ...row,
          title: displayTitle(name, row.ref, row.title, tr),
        })),
      },
    [matrix, name, tr],
  );
  if (!data)
    return (
      <p role="status">
        {error
          ? tr
            ? 'Maddeler yüklenemedi.'
            : 'Could not load requirements.'
          : tr
            ? 'Maddeler yükleniyor…'
            : 'Loading requirements…'}{' '}
        {error && <button onClick={() => refresh((v) => v + 1)}>{tr ? 'Tekrar dene' : 'Retry'}</button>}
      </p>
    );

  const implementation = implementationIndex(data.controls);
  const controls = new Map(data.controls.map((c) => [c.id, c]));
  const rows = data.requirements.map((row) => ({ row, state: requirementState(row, data.pins, implementation) }));
  const states = new Map(rows.map(({ row, state }) => [row.ref, state]));
  function saved() {
    refresh((v) => v + 1);
    onSaved();
    setMessage(tr ? 'Madde güncellendi.' : 'Requirement updated.');
  }
  const openRows = rows.filter(({ state }) => state !== 'excluded' && state !== 'covered');
  const filtered = (openOnly ? openRows : rows).filter(({ row, state }) => {
    if (!matchesBranch(row, branch)) return false;
    if (shared && (state === 'excluded' || !row.links.some((link) => counts[link.id] > 1))) return false;
    if (!matchesRequirement(row, query, tr)) return false;
    if (gapFilter === 'all') return true;
    if (row.applicability === 'excluded') return gapFilter === 'excluded';
    return state === gapFilter;
  });
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const selectedPage = initialRef
    ? Math.max(0, Math.floor(filtered.findIndex(({ row }) => row.ref === initialRef) / pageSize))
    : 0;
  const current = Math.min(page ?? selectedPage, pages - 1);
  const notice = getCatalogStatus(name);
  function pick(row: Requirement) {
    setQuery('');
    setGapFilter('all');
    setOpenOnly(false);
    setBranch(row.group);
    setShared(false);
    setOutline(false);
    setPage(
      Math.floor(rows.filter((r) => r.row.group === row.group).findIndex((r) => r.row.ref === row.ref) / pageSize),
    );
    select(row.ref);
    setMessage('');
    requestAnimationFrame(() => {
      const trigger = document.getElementById(rowId(row.ref));
      trigger?.focus({ preventScroll: true });
      trigger?.scrollIntoView({ block: 'start' });
    });
  }
  function changeView(open: boolean) {
    setOpenOnly(open);
    setShared(false);
    setPage(0);
    setGapFilter('all');
    select('');
    setMessage('');
  }
  function chooseBranch(next: string) {
    setBranch(next);
    setQuery('');
    setShared(false);
    changeView(false);
  }
  function close(ref: string) {
    select('');
    requestAnimationFrame(() => document.getElementById(rowId(ref))?.focus());
  }
  const visible = filtered.slice(current * pageSize, (current + 1) * pageSize);
  const entry = visible.find(({ row }) => row.ref === selected) ?? visible[0];
  const row = entry?.row;
  const paneOpen = !!selected && selected === row?.ref;
  const t = (en: string, turkish: string) => (tr ? turkish : en);
  const sharedLinks =
    entry?.state === 'covered'
      ? row.links.filter(
          (link) =>
            counts[link.id] > 1 &&
            link.coverage === 'supports' &&
            ['uygulanıyor', 'implemented'].includes(implementation.get(link.id) ?? '') &&
            data.pins[link.id]?.some((p) => p.verified),
        )
      : [];
  const actions = row && {
    name,
    row,
    tr,
    write: props.write,
    onSave: saved,
    onReload: () => refresh((v) => v + 1),
  };
  const metadata = row && (
    <>
      <div className="fw-facts">
        <span>{t('Framework', 'Çerçeve')}</span>
        <b>{name}</b>
        <span>{t('Group', 'Grup')}</span>
        <b>{row.group || row.ref}</b>
        {enrolled && (
          <>
            <span>{t('Compliance', 'Uyum')}</span>
            <b>{statusLabel(entry.state, tr)}</b>
          </>
        )}
      </div>
      {enrolled && (
        <>
          <p>{reasonLabels[entry.state][tr ? 0 : 1]}</p>
          <h4>{t('Implementation status', 'Uygulama durumu')}</h4>
          <ImplementationCell {...actions} />
          <h4>{t('Statement of applicability', 'Uygulanabilirlik bildirgesi')}</h4>
          <ScopeCell {...actions} onEdit={() => setMessage('')} />
        </>
      )}
    </>
  );
  const sharing = sharedLinks.map((link) => (
    <details key={link.id}>
      <summary>
        {t('Satisfied through shared control', 'Ortak Kontrol ile Karşılandı')} · {controls.get(link.id)?.code} (
        {counts[link.id]})
      </summary>
      <ul>
        {frameworks[link.id]?.map((f) => (
          <li key={f.name}>
            {f.name} · {f.refs.join(', ')}
          </li>
        ))}
      </ul>
    </details>
  ));
  const preview = (
    <p>
      {t(
        'Add this framework to scope to manage mappings and evidence.',
        'Eşleştirmeleri ve kanıtları yönetmek için çerçeveyi kapsama ekleyin.',
      )}
    </p>
  );
  return (
    <>
      <div className="fw-line fw-actions">
        <button aria-expanded={outline} onClick={() => setOutline(!outline)}>
          {t('Outline', 'Madde ağacı')}
        </button>
        <details>
          <summary>{t('Catalog scope', 'Katalog kapsamı')}</summary>
          <p>{tr ? notice.tr : notice.en}</p>
        </details>
        {enrolled &&
          (['html', 'csv'] as const).map((format) => (
            <button key={format} onClick={() => downloadSoa(data, tr, format)}>
              {t('Export SoA', 'SoA dışa aktar')} · {format.toUpperCase()}
            </button>
          ))}
      </div>
      {outline && (
        <RequirementIndex
          states={states}
          branch={branch}
          onBranch={chooseBranch}
          tr={tr}
          rows={data.requirements}
          selected={selected}
          onPick={pick}
        />
      )}
      {message && <p role="status">{message}</p>}
      <div className="fw-split" data-inspect={paneOpen}>
        <section className="fw-list" aria-label={name}>
          <div className="fw-filters">
            <input
              type="search"
              aria-label={t('Search requirements', 'Madde ara')}
              placeholder={t('Search title or ID', 'Başlık veya kod ara')}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(0);
                select('');
              }}
            />
            <select aria-label={t('Group', 'Grup')} value={branch} onChange={(e) => chooseBranch(e.target.value)}>
              <option value="">{t('All groups', 'Tüm gruplar')}</option>
              {rows.some((r) => r.row.annex) && <option value="@iso-annex">{t('Annex A', 'Ek A')}</option>}
              {[...new Set(rows.map((r) => r.row.group).filter(Boolean))].map((group) => (
                <option key={group}>{group}</option>
              ))}
            </select>
            {enrolled && (
              <select
                value={gapFilter}
                aria-label={t('Filter by status', 'Duruma göre filtrele')}
                onChange={(e) => {
                  setGapFilter(e.target.value);
                  setOpenOnly(false);
                  select('');
                  setPage(0);
                }}
              >
                <option value="all">{t('All statuses', 'Tüm durumlar')}</option>
                {Object.entries(reasonLabels).map(([key, labels]) => (
                  <option value={key} key={key}>
                    {labels[tr ? 0 : 1]}
                  </option>
                ))}
              </select>
            )}
          </div>
          <div className="fw-line fw-counts">
            <button aria-pressed={!openOnly && !shared && gapFilter === 'all'} onClick={() => changeView(false)}>
              {t('All', 'Tümü')} · {rows.length}
            </button>
            {enrolled && (
              <>
                <button aria-pressed={openOnly} onClick={() => changeView(true)}>
                  {t('Open', 'Açık')} · {openRows.length}
                </button>
                <button
                  aria-pressed={shared}
                  onClick={() => {
                    changeView(false);
                    setShared(!shared);
                  }}
                >
                  {t('Shared', 'Ortak')}
                </button>
              </>
            )}
            <span>
              {filtered.length} {t('results', 'sonuç')}
            </span>
          </div>
          <div className="fw-scroll" key={current + query + branch + gapFilter + openOnly + shared}>
            <div className="fw-columns">
              <span>{t('Reference', 'Madde')}</span>
              <span>{t('Requirement', 'Gereksinim')}</span>
              <span>{t('Status', 'Durum')}</span>
            </div>
            {visible.map(({ row: r, state }) => (
              <button
                key={r.ref}
                type="button"
                className="fw-record"
                id={rowId(r.ref)}
                title={r.ref + ' · ' + r.title}
                aria-pressed={row === r}
                onClick={() => {
                  select(r.ref);
                  setMessage('');
                  if (window.matchMedia('(max-width: 900px)').matches)
                    requestAnimationFrame(() =>
                      document.querySelector<HTMLButtonElement>('.fw-inspector [aria-selected=true]')?.focus(),
                    );
                }}
              >
                <code>{r.ref}</code>
                <span>{r.title}</span>
                <span className="fw-badge" title={reasonLabels[state][tr ? 0 : 1]} data-state={state}>
                  {enrolled ? statusLabel(state, tr) : t('Preview', 'Önizleme')}
                </span>
              </button>
            ))}
            {!visible.length && (
              <div className="fw-empty" role="status">
                {rows.length
                  ? t('No matching requirements', 'Eşleşen madde yok')
                  : t('No requirements in this catalog', 'Katalogda madde yok')}
                {!!rows.length && (
                  <button onClick={() => chooseBranch('')}>{t('Clear filters', 'Filtreleri temizle')}</button>
                )}
              </div>
            )}
          </div>
          <TablePagination
            tr={tr}
            total={filtered.length}
            page={current + 1}
            size={pageSize}
            onSize={(n) => {
              setPageSize(n);
              setPage(0);
              select('');
            }}
            onPage={(n) => {
              setPage(n - 1);
              select('');
            }}
          />
        </section>
        {row ? (
          enrolled ? (
            <DecisionEditor
              key={row.ref + row.revision + (row.direct?.revision || '')}
              row={row}
              matrix={data}
              {...props}
              metadata={metadata}
              sharing={sharing}
              tab={tab}
              setTab={setTab}
              onClose={() => close(row.ref)}
              onReload={() => refresh((v) => v + 1)}
              onSave={saved}
            />
          ) : (
            <Inspector
              tr={tr}
              title={row.title}
              code={row.ref}
              tab={tab}
              setTab={setTab}
              panels={[metadata, preview, preview]}
              close={() => close(row.ref)}
            />
          )
        ) : (
          <div className="fw-empty">{t('Choose a requirement to inspect', 'İncelemek için bir madde seçin')}</div>
        )}
      </div>
    </>
  );
}

export function FrameworkWorkspace(props: WorkspaceProps & { initialProgram?: string }) {
  const { tr, write } = props;
  const [revision, refresh] = useState(0),
    [selected, select] = useState(props.initialProgram || ''),
    [choice, setChoice] = useState('');
  const [adding, setAdding] = useState(false),
    [busy, setBusy] = useState(false),
    [failed, setFailed] = useState(false);
  const [target, setTarget] = useState({ ref: '', revision: 0 });
  const addTrigger = useRef<HTMLButtonElement>(null);
  const { data, error } = usePosture<Overview>({ overview: '1' }, revision, true);
  const retry = () => refresh((v) => v + 1);
  if (!data)
    return (
      <section className="fw-surface fw-catalog" role="status">
        {error
          ? tr
            ? 'Çerçeveler yüklenemedi.'
            : 'Could not load frameworks.'
          : tr
            ? 'Çerçeveler yükleniyor…'
            : 'Loading frameworks…'}{' '}
        {error && <button onClick={retry}>{tr ? 'Tekrar dene' : 'Retry'}</button>}
      </section>
    );
  const names = data.enrolled;
  const active = data.catalog.includes(selected) ? selected : names[0];
  const available = data.catalog.filter((n) => !data.enrolled.includes(n));
  const candidate = available.includes(choice) ? choice : available[0];
  async function add(name: string) {
    if (!write || !available.includes(name) || busy) return;
    setBusy(true);
    setFailed(false);
    try {
      await postureRequest({}, undefined, { action: 'enroll', name });
      select(name);
      setTarget({ ref: '', revision: target.revision + 1 });
      setAdding(false);
      retry();
      addTrigger.current?.focus();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }
  const coverage = data.coverage[active];
  return (
    <section className="fw-surface fw-catalog">
      <div className="fw-line fw-program">
        <h2>
          {tr ? 'Uyum programları' : 'Compliance programs'} · {names.length}
        </h2>
        <select
          aria-label={tr ? 'Çerçeve' : 'Framework'}
          value={active || ''}
          title={active}
          onChange={(e) => {
            select(e.target.value);
            setTarget({ ref: '', revision: target.revision + 1 });
            setAdding(false);
          }}
        >
          {!active && <option value="">{tr ? 'Seçin' : 'Select'}</option>}
          {data.catalog.map((n) => (
            <option key={n} value={n}>
              {n}
              {names.includes(n) ? '' : tr ? ' · Önizleme' : ' · Preview'}
            </option>
          ))}
        </select>
        {coverage && (
          <span>
            {coverage.assessed
              ? coverage.compliant + '/' + coverage.scope + ' ' + (tr ? 'uyumlu' : 'compliant')
              : tr
                ? 'Değerlendirme bekliyor'
                : 'Awaiting assessment'}
          </span>
        )}
        {write && available.length > 0 && (
          <button
            className="fw-primary"
            ref={addTrigger}
            type="button"
            aria-expanded={adding}
            onClick={() => {
              setChoice(available.includes(active) ? active : available[0]);
              setFailed(false);
              setAdding(!adding);
            }}
          >
            {tr ? 'Çerçeve ekle' : 'Add framework'}
          </button>
        )}
      </div>
      <details className="fw-comparison">
        <summary>{tr ? 'Çerçeveleri karşılaştır' : 'Compare frameworks'}</summary>
        {names.map((name) => (
          <div className="fw-line" key={name}>
            <button
              onClick={() => {
                select(name);
                setTarget({ ref: '', revision: target.revision + 1 });
              }}
            >
              {preferred[name] || name}
            </button>
            <span>
              {data.coverage[name]?.compliant}/{data.coverage[name]?.scope} · {data.comparison?.[name]?.openCount}{' '}
              {tr ? 'açık' : 'open'}
            </span>
            {data.comparison?.[name]?.items.map((item) => (
              <button
                key={item.ref}
                title={displayTitle(name, item.ref, item.title, tr)}
                onClick={() => {
                  select(name);
                  setTarget({ ref: item.ref, revision: target.revision + 1 });
                }}
              >
                {item.ref} · {statusLabel(item.state, tr)}
              </button>
            ))}
          </div>
        ))}
      </details>
      <div>
        {failed && (
          <p role="alert">
            {tr ? 'Çerçeve eklenemedi. Tekrar deneyin.' : 'Could not add framework. Please retry.'}
          </p>
        )}
        {adding && (
          <div className="fw-line">
            <label>
              {tr ? 'Katalogdan seç' : 'Choose from catalog'}
              <select autoFocus disabled={busy} value={candidate} onChange={(e) => setChoice(e.target.value)}>
                {available.map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </select>
            </label>
            <button type="button" className="fw-primary" disabled={busy} onClick={() => add(candidate)}>
              {tr ? 'Kapsama ekle' : 'Add to scope'}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setAdding(false);
                addTrigger.current?.focus();
              }}
            >
              {tr ? 'Vazgeç' : 'Cancel'}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                select(candidate);
                setTarget({ ref: '', revision: target.revision + 1 });
                setAdding(false);
              }}
            >
              {tr ? 'Maddeleri önizle' : 'Preview requirements'}
            </button>
          </div>
        )}
      </div>
      {active && (
        <Program
          key={active + data.enrolled.includes(active) + target.revision}
          initialRef={target.ref}
          counts={data.controlFrameworkCounts}
          frameworks={data.controlFrameworks}
          name={active}
          enrolled={data.enrolled.includes(active)}
          onSaved={retry}
          {...props}
        />
      )}
    </section>
  );
}
