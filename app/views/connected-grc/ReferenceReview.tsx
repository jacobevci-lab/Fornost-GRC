import { useState } from 'react';
import { connectedTitle, type UnresolvedGrcReference } from '../../connected-grc-model';
import { filterConnectedGrcGaps, type ConnectedGapType } from '../../connected-grc-gaps';
import { connectedGrcGapExport } from '../../connected-grc-export';
import type { Studio } from './studio';

export type References = { items: UnresolvedGrcReference[]; ready: number; total: number };
export function ReferenceReview({ ctx, refs }: { ctx: Studio; refs: References }) {
  const { g, focus, tr, complete } = ctx;
  const [query, search] = useState(''),
    [module, choose] = useState('all'),
    [type, select] = useState<ConnectedGapType>('all'),
    [limit, show] = useState(30);
  const t = (a: string, b: string) => (tr ? a : b);
  const options = {
    query,
    module,
    type,
    lang: tr ? ('tr' as const) : ('en' as const),
    moduleLabel: (id: string) => id,
  };
  const { unresolved } = filterConnectedGrcGaps([], refs.items, options);
  const modules = Array.from(new Set(refs.items.map((i) => i.source.module)));
  function download() {
    const file = connectedGrcGapExport(
      [],
      unresolved,
      { ready: refs.ready, total: refs.total, loading: false, generatedAt: new Date().toISOString() },
      options,
    );
    if (!file || !complete) return;
    const a = document.createElement('a');
    a.download = file.filename;
    a.href = URL.createObjectURL(new Blob([file.content], { type: 'text/csv;charset=utf-8' }));
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  const target = (id: string, title: string) => {
    const node = g.byId.get(id);
    return node ? (
      <button onClick={() => focus(node)}>
        {node.code} · {title}
      </button>
    ) : (
      <span>{title}</span>
    );
  };
  return (
    <details className="ct-references">
      <summary>
        {t('Çözümlenemeyen referanslar', 'Unresolved references')} ({refs.items.length})
      </summary>
      <div className="ct-ref-filters">
        <input
          type="search"
          aria-label={t('Eksik ara', 'Find issue')}
          placeholder={t('Kod veya başlık ara', 'Find issue')}
          value={query}
          onChange={(e) => {
            search(e.target.value);
            show(30);
          }}
        />
        <select
          aria-label={t('Kaynak modül', 'Source module')}
          value={module}
          onChange={(e) => {
            choose(e.target.value);
            show(30);
          }}
        >
          <option value="all">{t('Tüm modüller', 'All modules')}</option>
          {modules.map((id) => (
            <option value={id} key={id}>
              {g.nodes.find((n) => n.moduleId === id)?.code.split('-')[0] || id}
            </option>
          ))}
        </select>
        <select
          aria-label={t('Eksik türü', 'Issue type')}
          value={type}
          onChange={(e) => {
            select(e.target.value as ConnectedGapType);
            show(30);
          }}
        >
          <option value="all">{t('Tümü', 'All')}</option>
          <option value="missing">{t('Bulunamadı', 'Missing')}</option>
          <option value="ambiguous">{t('Belirsiz', 'Ambiguous')}</option>
        </select>
        <div className="ct-row">
          <button
            onClick={() => {
              search('');
              select('all');
              choose('all');
              show(30);
            }}
          >
            {t('Filtreleri temizle', 'Clear filters')}
          </button>
          {complete && (
            <button onClick={download}>{t('Görünümü dışa aktar · CSV', 'Export view · CSV')}</button>
          )}
        </div>
      </div>
      {!complete && (
        <p>
          {t(
            'Kısmi kaynak. Referanslar yeniden kontrol edilmeli.',
            'Partial source. Recheck these references.',
          )}
        </p>
      )}
      {!unresolved.length && (
        <p className="ct-no-refs">{t('Eşleşen kayıt yok', 'No follow-up topics match')}</p>
      )}
      {unresolved.slice(0, limit).map((r) => (
        <article key={JSON.stringify([r.source.id, r.field, r.value, r.relation])}>
          {target(r.source.id, connectedTitle(r.source))}
          <small>
            {r.field} · {r.value}
          </small>
          {!!r.candidates.length && (
            <div className="ct-candidates">
              {r.candidates.length} {t('olası kayıt', 'possible records')}
              {r.candidates.map((c) => (
                <div key={c.id}>{target(c.id, connectedTitle(c))}</div>
              ))}
            </div>
          )}
        </article>
      ))}
      {unresolved.length > limit && (
        <button onClick={() => show(limit + 30)}>{t('Daha fazla göster', 'Show more')}</button>
      )}
    </details>
  );
}
