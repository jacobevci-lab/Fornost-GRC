'use client';
import { EntityCombobox } from '../entity-combobox';
import { DirectEditor } from './direct-editor';
import { useState, type ReactNode } from 'react';
import { Inspector, type Pane } from '../workspace-inspector';
import { postureRequest } from './client';
import { implementationIndex, requirementState, statusLabel } from './requirements';
import { CreateControl } from './create-control';
import type { Control, Coverage, Matrix, Requirement } from './types';

export type WorkspaceProps = { tr: boolean; write: boolean; createControl: boolean; onControlCreated: () => void };

const statusHelp = {
  planned: [
    'Uygulama planını tamamlayın; doğrudan kanıt veya politika bağlayabilirsiniz.',
    'Complete the implementation plan; you can link evidence or policies directly.',
  ],
  'self-declared': [
    'Uygulama öz-beyana dayanıyor. Güncel, onaylı kanıt veya yayındaki politika bağlayıp bağımsız doğrulama isteyin.',
    'Implementation is self-declared. Link current approved evidence or a published policy and request independent verification.',
  ],
  unmapped: [
    'Maddeyi doğrudan uygulama ve kanıtlarla yönetin veya isteğe bağlı ortak kontrol bağlayın.',
    'Manage implementation and sources directly, or optionally link a shared library control.',
  ],
  implementation: [
    'Kontrol Kütüphanesi’nde uygulama durumunu gözden geçirin. Planlanan veya uygulanmayan kontrol bu maddeyi karşılamaz.',
    'Review the implementation in the Control Library. A planned or unimplemented control does not satisfy the requirement.',
  ],
  partial: [
    'Kontrol uygulamasını ve eşleştirmenin kapsamını kontrol edin. Maddeyi karşılayan bir kontrolü “Destekler” olarak eşleştirin.',
    'Review the control implementation and the extent of its mapping. Map a control that meets the requirement using “Supports”.',
  ],
  evidence: [
    'Kanıt Kütüphanesi’nde destekleyen kontrolün referansına bağlı güncel kanıtı onaylayın.',
    'In the Evidence Library, approve current evidence linked to the supporting control’s reference.',
  ],
  verification: [
    'Yetkili bağımsız doğrulayıcı, doğrudan kaynakların maddeyi karşıladığını veya ortak kontrolün etkinliğini doğrulamalıdır.',
    'An authorized independent reviewer must verify that direct sources substantiate the requirement or that the shared control is effective.',
  ],
  decision: [
    'Doğrulanmış kaynaklar mevcut. SoA Kapsam sütunundan Uygulanabilirlik (SoA) kararını kaydedin.',
    'Verified sources are available. Save the applicability decision in the SoA scope column.',
  ],
  covered: [
    'Kapsamdaki bu madde, doğrudan kaynaklarla veya ortak kontrol üzerinden bağımsız olarak doğrulandı. Maddeyi “Tüm maddeler” listesinde bulabilirsiniz.',
    'This in-scope requirement was independently verified through direct sources or a shared control. Find it under “All requirements”.',
  ],
  excluded: [
    'SoA kararına göre bu madde kapsam dışında. Kapsam değiştiğinde uygulanabilirlik kararını ve gerekçesini güncelleyin.',
    'The SoA decision excludes this requirement. If scope changes, update its applicability and rationale.',
  ],
} as const;

type EditorProps = WorkspaceProps & {
  metadata: ReactNode;
  sharing: ReactNode;
  tab: Pane;
  setTab: (tab: Pane) => void;
  row: Requirement;
  matrix: Matrix;
  onSave: () => void;
  onReload: () => void;
  onClose: () => void;
};
export function DecisionEditor({
  metadata,
  sharing,
  tab,
  setTab,
  row,
  matrix,
  tr,
  write,
  createControl,
  onControlCreated,
  onSave,
  onReload,
  onClose,
}: EditorProps) {
  const [links, setLinks] = useState(row.links);
  const [pending, setPending] = useState(false),
    [error, setError] = useState(''),
    [choice, setChoice] = useState('');
  const [created, setCreated] = useState<Control[]>([]);
  const controls = [...matrix.controls, ...created];
  const available = controls.filter((c) => !links.some((l) => l.id === c.id));
  const target = available.find((c) => c.id === choice);
  const dirty = JSON.stringify(links) !== JSON.stringify(row.links);
  const mappings = target ? [...links, { id: target.id, coverage: 'supports' as const }] : links;
  const state = requirementState({ ...row, links: mappings }, matrix.pins, implementationIndex(controls));
  // The matrix includes evidence only for controls already mapped in this framework.
  const mappedInProgram = (id: string) => matrix.requirements.some((r) => r.links.some((l) => l.id === id));
  const pendingEvidenceCheck =
    state === 'evidence' && mappings.some((l) => l.coverage === 'supports' && !mappedInProgram(l.id));
  async function save() {
    setPending(true);
    setError('');
    try {
      await postureRequest({}, undefined, {
        action: 'save',
        name: matrix.name,
        ref: row.ref,
        revision: row.revision,
        applicability: row.applicability,
        reason: row.reason,
        links: mappings,
      });
      onSave();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPending(false);
    }
  }
  const evidence = (
    <>
      <p className="posture-state-help">
        {pendingEvidenceCheck ? (
          <>
            <strong>{tr ? 'Kaydedildiğinde' : 'After saving'}</strong>{' '}
            {tr
              ? 'Seçilen kontrolün güncel, onaylı kanıtı kontrol edilir ve madde durumu yeniden hesaplanır.'
              : 'The selected control is checked for current approved evidence and the requirement status is recalculated.'}
          </>
        ) : (
          <>
            <strong>
              {target || dirty
                ? tr
                  ? 'Kaydedildiğinde'
                  : 'After saving'
                : tr
                  ? 'Hesaplanan durum'
                  : 'Calculated status'}{' '}
              · {statusLabel(state, tr)}
            </strong>{' '}
            {statusHelp[state][tr ? 0 : 1]}
          </>
        )}
      </p>
      <DirectEditor
        key={row.direct?.revision || 'empty'}
        name={matrix.name}
        row={row}
        tr={tr}
        write={write}
        onSave={onSave}
        onReload={onReload}
      />

      {row.links.map((link) => {
        const c = controls.find((item) => item.id === link.id);
        if (!c) return null;
        return (
          <div key={c.id}>
            <h4>
              {c.code} · {c.title}
            </h4>
            {!matrix.pins[c.id]?.length && <p>{tr ? 'Bağlı kanıt yok' : 'No linked evidence'}</p>}
            {!!matrix.pins[c.id]?.length && (
              <ul>
                {matrix.pins[c.id].map((p) => (
                  <li key={p.id}>
                    {p.code} · {p.title} · v{p.version} · {p.period}
                    {p.verified ? (
                      <small>
                        {' '}
                        · {tr ? 'Etkin / Doğrulandı' : 'Effective / Verified'} · {p.verifiedBy}
                      </small>
                    ) : (
                      write && (
                        <ControlVerification
                          tr={tr}
                          name={matrix.name}
                          controlId={c.id}
                          evidenceVersion={p.id}
                          onSaved={onSave}
                        />
                      )
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      })}
    </>
  );
  const mappingsPanel = (
    <>
      {sharing}
      <h4>{tr ? 'İsteğe Bağlı Ortak Kontroller' : 'Optional shared controls'}</h4>
      <fieldset disabled={!write || pending}>
        {write && (
          <EntityCombobox
            label={tr ? 'Kütüphaneden kontrol bağla' : 'Link a library control'}
            options={available}
            value={choice}
            onChange={setChoice}
            tr={tr}
          />
        )}
        {write && !available.length && (
          <p>{tr ? 'Seçilebilecek kontrol bulunamadı.' : 'No matching controls available.'}</p>
        )}
        {links.length > 0 && write && <h5>{tr ? 'Bağlı kontroller' : 'Linked controls'}</h5>}
        {!links.length && !write && (
          <p>{tr ? 'Bu maddeye bağlı kontrol yok.' : 'No control is linked to this requirement.'}</p>
        )}
        {links.map((link) => {
          const c = controls.find((item) => item.id === link.id);
          if (!c) return null;
          return (
            <div key={c.id} className="posture-linked">
              <strong>
                {c.code} · {c.title}
              </strong>
              <span>{c.implementation}</span>
              <label>
                {tr ? 'Katkı' : 'Coverage'}
                <select
                  value={link.coverage}
                  onChange={(e) =>
                    setLinks(links.map((l) => (l.id === c.id ? { ...l, coverage: e.target.value as Coverage } : l)))
                  }
                >
                  <option value="supports">{tr ? 'Destekler' : 'Supports'}</option>
                  <option value="partial">{tr ? 'Kısmen destekler' : 'Partially supports'}</option>
                </select>
              </label>
              {write && (
                <button type="button" onClick={() => setLinks(links.filter((l) => l.id !== c.id))}>
                  {tr ? 'Bağı kaldır' : 'Unlink'}
                </button>
              )}
            </div>
          );
        })}
        <div className="posture-editor-actions">
          {write && createControl && (
            <CreateControl
              tr={tr}
              initialTitle={row.title}
              initialRef={row.ref}
              onCreated={(c) => {
                onControlCreated();
                setCreated((previous) => [...previous, c]);
                setChoice('');
                setLinks((previous) => [...previous, { id: c.id, coverage: 'supports' }]);
              }}
            />
          )}
          {write && (
            <button type="button" className="primary" disabled={!target && !dirty} onClick={save}>
              {target ? (tr ? 'Bağla ve kaydet' : 'Link and save') : tr ? 'Eşleştirmeyi kaydet' : 'Save mapping'}
            </button>
          )}
        </div>
        {created.length > 0 && (
          <p role="status">
            {tr
              ? 'Taslak kütüphaneye eklendi. Maddeye bağlamak için eşleştirmeyi kaydedin.'
              : 'Draft added to the library. Save the mapping to link it to this requirement.'}
          </p>
        )}
      </fieldset>
      {error && (
        <p role="alert">
          {error === '409'
            ? tr
              ? 'Kayıt değişti. Güncel sürümü yükleyip tekrar düzenleyin.'
              : 'The record changed. Load the current version and edit again.'
            : tr
              ? 'Kaydedilemedi. Tekrar deneyin.'
              : 'Could not save. Please retry.'}{' '}
          {error === '409' && (
            <button type="button" onClick={onReload}>
              {tr ? 'Yenile' : 'Reload'}
            </button>
          )}
        </p>
      )}
    </>
  );
  return (
    <Inspector
      tr={tr}
      code={row.ref}
      title={row.title}
      tab={tab}
      setTab={setTab}
      pending={pending}
      close={onClose}
      panels={[metadata, mappingsPanel, evidence]}
    />
  );
}

function ControlVerification({
  tr,
  name,
  controlId,
  evidenceVersion,
  onSaved,
}: {
  tr: boolean;
  name: string;
  controlId: string;
  evidenceVersion: string;
  onSaved: () => void;
}) {
  const [note, setNote] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  return (
    <details className="ec-finance">
      <summary>{tr ? 'Bağımsız etkinlik doğrulaması' : 'Independent effectiveness verification'}</summary>
      <label>
        {tr ? 'Test ve doğrulama gerekçesi' : 'Test and verification rationale'}
        <textarea value={note} minLength={10} maxLength={2000} onChange={(e) => setNote(e.target.value)} />
      </label>
      <button
        type="button"
        disabled={busy || note.trim().length < 10}
        onClick={async () => {
          setBusy(true);
          setError('');
          try {
            await postureRequest({}, undefined, {
              action: 'verify-control',
              name,
              controlId,
              evidenceVersion,
              note,
            });
            onSaved();
          } catch (e) {
            setError(
              (e as Error).message === '403'
                ? tr
                  ? 'Kontrol/kanıt sahibi kendi kaydını doğrulayamaz; yetkili bağımsız doğrulayıcı gerekir.'
                  : 'Owners cannot verify their own control/evidence; an authorized independent reviewer is required.'
                : tr
                  ? 'Doğrulanamadı. Güncel kontrol ve onaylı kanıtı yeniden yükleyin.'
                  : 'Verification failed. Reload the current control and approved evidence.',
            );
          } finally {
            setBusy(false);
          }
        }}
      >
        {tr ? 'Etkin / Doğrulandı olarak kaydet' : 'Record as Effective / Verified'}
      </button>
      {error && <p role="alert">{error}</p>}
    </details>
  );
}
