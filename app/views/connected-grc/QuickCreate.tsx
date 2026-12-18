import { useState, useRef } from 'react';
import { withBasePath } from '../../base-path';
import { canWriteModule } from '../../module-access';
import { types, type CanonicalNode as Node, type Entity } from '../../grcGraphLayout';
import type { Actor } from './LinkRecordModal';
import type { ConnectedGrcRow } from '../../connected-grc-model';

export function QuickCreate({
  from,
  filter,
  actor,
  tr,
  sources,
  saved,
  busy,
  wait,
  close,
}: {
  from: Node;
  filter: Entity | '';
  actor: Actor;
  tr: boolean;
  sources: ConnectedGrcRow[];
  saved: (n: Node) => Promise<void>;
  busy: boolean;
  wait: (busy: boolean) => void;
  close: () => void;
}) {
  const [choice, choose] = useState<Entity>('evidence'),
    [error, fail] = useState(''),
    [locked, lock] = useState(false);
  const target = filter || (from.entityType === 'risk' ? 'control' : choice);
  const test = target === 'test',
    control = target === 'control';
  const allowed =
    (from.entityType === 'risk' && control && canWriteModule(actor, 'Kontroller')) ||
    (from.entityType === 'control' &&
      ((target === 'evidence' && canWriteModule(actor, 'Kanıtlar')) ||
        (test && actor.role === 'Admin' && /^CTL-\d+$/i.test(from.code) && !!sources.length)));
  const pending = useRef(false),
    request = useRef('');
  const t = (a: string, b: string) => (tr ? a : b);
  async function create(form: HTMLFormElement) {
    if (pending.current || !allowed || locked) return;
    const values = new FormData(form),
      v = (key: string) => String(values.get(key) || '').trim();
    const owner = v('owner'),
      name = v('name');
    if (
      !owner ||
      !name ||
      (test &&
        (!v('path') ||
          [owner, actor.email, String(from.row.data.ownerEmail || ''), from.owner].some(
            (s) => s.toLowerCase() === v('reviewer').toLowerCase(),
          )))
    ) {
      fail(t('Alanları ve bağımsız inceleyeni kontrol edin.', 'Check the fields and independent reviewer.'));
      return;
    }
    request.current ||= crypto.randomUUID();
    // Native creation accepts the relationship in the same write. Never create
    // a loose record and attempt to repair its links in a second POST.
    const payload = test
      ? {
          action: 'save-rule',
          requestId: request.current,
          name,
          sourceId: v('source'),
          controlRefs: from.code,
          mappedControls: [from.code],
          jsonPath: v('path'),
          operator: 'exists',
          expected: '',
          schedule: 'daily',
          freshnessHours: 24,
          failureThreshold: 2,
          remediationOwner: owner,
          reviewer: v('reviewer'),
          remediationDueDays: 7,
          autoFinding: false,
        }
      : control
        ? {
            module: 'Kontroller',
            data: {
              controlTitle: name,
              owner,
              status: 'Taslak',
              implementation: 'Uygulama Hazırlığında',
              frequency: v('frequency'),
              controlRiskRefs: [from.id],
            },
          }
        : {
            module: 'Kanıtlar',
            data: {
              evidenceTitle: name,
              owner,
              period: v('period'),
              status: 'Taslak',
              controlRef: from.id,
              controlRefs: [from.id],
            },
          };
    pending.current = true;
    wait(true);
    fail('');
    try {
      const r = await fetch(withBasePath(test ? '/api/evidence-automation' : '/api/grc'), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(20000),
      });
      if (!r.ok && r.status < 500) {
        fail(
          t(
            'Kayıt reddedildi. Yetki, zorunlu alanlar ve inceleyeni kontrol edin.',
            'Creation rejected. Check permissions, required fields and reviewer.',
          ),
        );
        return;
      }
      if (!r.ok || !(await r.json()).ok) throw Error();
      await saved(from);
    } catch {
      lock(true);
      fail(
        t(
          'Sonuç doğrulanamadı. Tekrar oluşturmadan önce yenileyin.',
          'Unconfirmed result. Refresh before creating again.',
        ),
      );
    } finally {
      pending.current = false;
      wait(false);
    }
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void create(e.currentTarget);
      }}
    >
      <b>
        {from.code} → {types[target][tr ? 1 : 2]}
      </b>
      {!filter && from.entityType === 'control' && (
        <select
          aria-label={t('Hedef türü', 'Target type')}
          value={choice}
          onChange={(e) => choose(e.target.value as Entity)}
        >
          <option value="evidence">{tr ? 'Kanıt' : 'Evidence'}</option>
          <option value="test">{tr ? 'Test' : 'Test'}</option>
        </select>
      )}
      {!allowed ? (
        <p role="status">
          {test
            ? t(
                'Test için yönetici, kayıtlı kontrol kodu ve otomasyon kaynağı gerekir.',
                'Tests require admin access, a registered control code and an automation source.',
              )
            : t(
                'Bu çift için yetkili bir hızlı oluşturma akışı yok. Mevcut kaydı bağlayın.',
                'No authorized quick creation for this pair. Link an existing record.',
              )}
        </p>
      ) : (
        <>
          <label>
            {t('Başlık', 'Title')} *<input name="name" required maxLength={150} />
          </label>
          <label>
            {test ? t('Düzeltme sorumlusu', 'Remediation owner') : t('Sahip', 'Owner')} *
            <input name="owner" type="email" defaultValue={actor.email} required />
          </label>
          {test ? (
            <>
              <label>
                {t('Otomasyon kaynağı', 'Automation source')} *
                <select name="source" required>
                  <option value="">—</option>
                  {sources.map((r) => (
                    <option key={r.id} value={r.id.replace(/^enterprise:automation-source:/, '')}>
                      {String(r.data.title || r.code)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                JSON path *<input name="path" required maxLength={300} />
              </label>
              <label>
                {t('Bağımsız inceleyen', 'Independent reviewer')} *
                <input name="reviewer" type="email" required />
              </label>
              <small>
                {t(
                  'Günlük alan varlığı testi · 24 saat tazelik · otomatik bulgu kapalı',
                  'Daily existence check · 24h freshness · automatic findings off',
                )}
              </small>
            </>
          ) : control ? (
            <label>
              {t('Sıklık', 'Frequency')} *<input name="frequency" required />
            </label>
          ) : (
            <label>
              {t('Dönem', 'Period')} *<input name="period" required />
            </label>
          )}
        </>
      )}
      {error && <p role="alert">{error}</p>}
      <div className="ct-row">
        <button type="button" disabled={busy} onClick={close}>
          {t('İptal', 'Cancel')}
        </button>
        <button type="submit" className="ct-primary" disabled={!allowed || locked || busy}>
          {t('Oluştur ve bağla', 'Create and link')}
        </button>
      </div>
    </form>
  );
}
