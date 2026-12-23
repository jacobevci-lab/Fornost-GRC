'use client';
import { useId, useRef, type ReactNode } from 'react';

export type Pane = 0 | 1 | 2;
export function Inspector({
  tr,
  title,
  code,
  tab,
  setTab,
  panels,
  close,
  pending = false,
  action,
}: {
  tr: boolean;
  title: string;
  code: string;
  tab: Pane;
  setTab: (next: Pane) => void;
  panels: [ReactNode, ReactNode, ReactNode];
  close: () => void;
  pending?: boolean;
  action?: ReactNode;
}) {
  const id = useId(),
    tabs = useRef<HTMLDivElement>(null);
  const labels = tr
    ? ['Özellikler', 'Bağlantılar', 'Kanıt ve güvence']
    : ['Details', 'Mappings', 'Evidence & assurance'];
  return (
    <section
      className="fw-inspector"
      aria-label={tr ? 'Kayıt ayrıntıları' : 'Record details'}
      onKeyDown={(event) => {
        if (!pending && event.key === 'Escape' && !event.defaultPrevented) {
          event.stopPropagation();
          close();
        }
      }}
    >
      <div className="fw-heading">
        <div className="fw-line">
          <code>{code}</code>
          {action}
          <button
            type="button"
            className="fw-dismiss"
            disabled={pending}
            onClick={close}
            aria-label={tr ? 'Kapat' : 'Close'}
          >
            ×
          </button>
        </div>
        <h3>{title}</h3>
      </div>
      <div className="fw-tabs" role="tablist" aria-label={tr ? 'Kayıt bölümleri' : 'Inspector sections'} ref={tabs}>
        {labels.map((label, i) => (
          <button
            key={i}
            type="button"
            role="tab"
            id={id + 't' + i}
            aria-selected={tab === i}
            tabIndex={tab === i ? 0 : -1}
            aria-controls={id + 'p' + i}
            onClick={() => setTab(i as Pane)}
            onKeyDown={(e) => {
              const next = (
                { ArrowLeft: (i + 2) % 3, ArrowRight: (i + 1) % 3, Home: 0, End: 2 } as Record<string, number>
              )[e.key];
              if (next === undefined) return;
              e.preventDefault();
              setTab(next as Pane);
              tabs.current?.querySelectorAll('button')[next]?.focus();
            }}
          >
            {label}
          </button>
        ))}
      </div>
      {panels.map((content, i) => (
        <div
          key={i}
          role="tabpanel"
          id={id + 'p' + i}
          aria-labelledby={id + 't' + i}
          hidden={tab !== i}
          tabIndex={0}
        >
          {content}
        </div>
      ))}
    </section>
  );
}
