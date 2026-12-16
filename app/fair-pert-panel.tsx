'use client';
import { useEffect, useState } from 'react';
import { currencies, simulationSteps, readFair, moments, type Scenario, type simulate } from './fair-pert';
import type { ConnectedGrcRow } from './connected-grc-model';

const money = (n: number, currency: string, tr: boolean) =>
  new Intl.NumberFormat(tr ? 'tr-TR' : 'en-GB', { style: 'currency', currency }).format(n);
export function FairSummary({ rows, tr }: { rows: ConnectedGrcRow[]; tr: boolean }) {
  const items = rows.flatMap((row) => {
    const estimate = readFair(row.data.fair);
    return estimate ? [{ estimate, id: row.id }] : [];
  });
  return <Summary tr={tr} items={items} total={rows.length} />;
}
function Summary({ items, tr, total }: { items: Scenario[]; tr: boolean; total?: number }) {
  const signature = JSON.stringify(items);
  const [state, set] = useState<{ signature: string; results: ReturnType<typeof simulate> }>();
  useEffect(() => {
    if (signature === '[]') return;
    let worker: Worker | undefined,
      frame = 0,
      stopped = false;
    // The deployment may restrict workers. Keep identical trials and yield to
    // the browser between short batches instead of blocking the record editor.
    function fallback() {
      worker?.terminate();
      const steps = simulationSteps(JSON.parse(signature));
      function tick() {
        if (stopped) return;
        const start = performance.now();
        do {
          const next = steps.next();
          if (next.done) {
            set({ signature, results: next.value });
            return;
          }
        } while (performance.now() - start < 6);
        frame = requestAnimationFrame(tick);
      }
      tick();
    }
    const timer = setTimeout(() => {
      try {
        worker = new Worker(new URL('./fair-pert.worker.ts', import.meta.url), { type: 'module' });
        worker.onmessage = (e) => {
          set({ signature, results: e.data });
          worker?.terminate();
        };
        worker.onerror = (e) => {
          e.preventDefault();
          fallback();
        };
        worker.postMessage(JSON.parse(signature));
      } catch {
        fallback();
      }
    }, 250);
    return () => {
      stopped = true;
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      worker?.terminate();
    };
  }, [signature]);
  return (
    <section className="fair-quant" aria-label={tr ? 'FAIR PERT özeti' : 'FAIR PERT summary'}>
      {total !== undefined && (
        <strong>
          {tr ? 'Portföy' : 'Portfolio'} · FAIR ALE / P95 VaR · {items.length}/{total}{' '}
          {tr ? 'risk nicelleştirildi' : 'risks quantified'}
        </strong>
      )}
      {!items.length && <span>—</span>}
      {currencies.map((c) => {
        const group = items.filter((i) => i.estimate.currency === c);
        if (!group.length) return null;
        const ready = state?.signature === signature,
          res = ready ? state.results.find((x) => x.currency === c) : null;
        return (
          <div key={c}>
            <b>
              FAIR ALE ·{' '}
              {money(
                group.reduce((s, i) => s + moments(i.estimate).ale, 0),
                c,
                tr,
              )}
            </b>
            <span>P95 VaR · {res?.p95 != null ? '≈ ' + money(res.p95, c, tr) : '—'}</span>
            <small role="status">
              {!ready
                ? tr
                  ? 'Hesaplanıyor…'
                  : 'Calculating…'
                : res?.trials
                  ? res.trials + (tr ? ' yıllık simülasyon' : ' simulated years')
                  : res?.p95 != null
                    ? tr
                      ? 'Poisson · kesin'
                      : 'Exact Poisson'
                    : tr
                      ? 'P95 hesaplanamadı.'
                      : 'P95 unavailable.'}
            </small>
          </div>
        );
      })}
      <small>
        {tr
          ? 'Bağımsız riskler, Poisson olay sayısı ve Beta-PERT kayıp dağılımı (λ=4). Para birimleri ayrı hesaplanır.'
          : 'Independent risks, Poisson event counts and Beta-PERT loss severity (λ=4). Currencies calculated separately.'}
      </small>
    </section>
  );
}
const fields = [
  ['tef', 'Tehdit Olay Sıklığı (TEF / yıl)', 'Threat event frequency (TEF / year)'],
  ['vulnerability', 'Zafiyet olasılığı (%)', 'Vulnerability probability (%)'],
  ['minimum', 'Minimum tekil kayıp', 'Minimum single loss'],
  ['likely', 'En olası tekil kayıp', 'Most likely single loss'],
  ['maximum', 'Maksimum tekil kayıp', 'Maximum single loss'],
] as const;
export function FairDetail({ value, tr, id }: { value: unknown; tr: boolean; id: string }) {
  const estimate = readFair(value);
  if (!estimate) return null;
  const { lef, sle } = moments(estimate);
  return (
    <section className="fair-detail">
      <h4>FAIR · PERT</h4>
      <dl>
        {fields.map(([k, a, b]) => (
          <div key={k}>
            <dt>{tr ? a : b}</dt>
            <dd>{estimate[k].toLocaleString(tr ? 'tr-TR' : 'en-GB')}</dd>
          </div>
        ))}
        <div>
          <dt>{tr ? 'Para birimi' : 'Currency'}</dt>
          <dd>{estimate.currency}</dd>
        </div>
        <div>
          <dt>LEF / {tr ? 'yıl' : 'year'}</dt>
          <dd>{lef.toLocaleString(tr ? 'tr-TR' : 'en-GB')}</dd>
        </div>
        <div>
          <dt>PERT SLE</dt>
          <dd>{money(sle, estimate.currency, tr)}</dd>
        </div>
      </dl>
      <Summary tr={tr} items={[{ id, estimate }]} />
    </section>
  );
}
export function FairInputs({
  value,
  tr,
  update,
  id,
}: {
  value: unknown;
  tr: boolean;
  update: (v: unknown) => void;
  id: string;
}) {
  const d = (value || {}) as Record<string, string>,
    valid = readFair(value);
  const msg = tr
    ? 'TEF ≥ 0, zafiyet %0–100, minimum ≤ en olası ≤ maksimum.'
    : 'TEF ≥ 0, vulnerability 0–100%, minimum ≤ most likely ≤ maximum.';
  return (
    <details className="wide ec-finance">
      <summary>FAIR · PERT / P95 VaR</summary>
      <label>
        <input
          type="checkbox"
          checked={value != null}
          onChange={(e) => update(e.target.checked ? { currency: 'TRY' } : null)}
        />
        {tr ? 'FAIR girdileri ekle' : 'Include FAIR inputs'}
      </label>
      {value != null && (
        <>
          <label>
            {tr ? 'Para birimi' : 'Currency'}
            <select value={d.currency} onChange={(e) => update({ ...d, currency: e.target.value })}>
              {currencies.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          {fields.map(([k, a, b]) => (
            <label key={k}>
              {tr ? a : b}
              <input
                name={'fair-' + k}
                type="number"
                min="0"
                step="any"
                required
                max={k === 'tef' ? 1e6 : k === 'vulnerability' ? 100 : 1e12}
                value={d[k] ?? ''}
                onChange={(e) => update({ ...d, [k]: e.target.value })}
                ref={(el) => el?.setCustomValidity(k === 'maximum' && !valid ? msg : '')}
              />
            </label>
          ))}
          {valid ? <FairDetail tr={tr} id={id} value={valid} /> : <p role="alert">{msg}</p>}
        </>
      )}
    </details>
  );
}
