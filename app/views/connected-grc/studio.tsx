import { moments, readFair } from '../../fair-pert';
import { types, type CanonicalNode as Node, type Graph, type Edge, type Gap } from '../../grcGraphLayout';
import NavIcon from '../../nav-icon';

export type Studio = {
  references?: import('./ReferenceReview').References;
  tr: boolean;
  g: Graph;
  n: Node;
  complete: boolean;
  scope: boolean;
  focus: (n: Node) => void;
  open: (n: Node) => void;
  solve: (gap: Gap) => void;
  can: (n: Node) => boolean;
  selected?: Edge;
  select: (e: Edge) => void;
  simulation?: Map<string, number>;
  lens: number;
  zoom: number | null;
  scale: (z: number | null) => void;
};
export function lensValue(a: Node, lens: number, tr: boolean) {
  const d = a.row.data;
  if (lens === 1) {
    const estimate = readFair(d.fair);
    return estimate
      ? 'ALE ' +
          new Intl.NumberFormat(tr ? 'tr' : 'en', {
            style: 'currency',
            currency: estimate.currency,
            maximumFractionDigits: 0,
          }).format(moments(estimate).ale)
      : '—';
  }
  if (lens === 2)
    return String(
      d.automationFreshness ||
        d.expiresAt ||
        d.expiryDate ||
        d.validUntil ||
        d.lastTestDate ||
        d.lastEvidenceAt ||
        d.nextReview ||
        '—',
    );
  if (lens === 3) {
    const reviewer = String(d.reviewer || d.testOwner || '').trim();
    if (!reviewer || a.owner === '—') return '—';
    return reviewer.toLowerCase() === a.owner.trim().toLowerCase()
      ? tr
        ? 'Görev çakışması'
        : 'SoD conflict'
      : reviewer;
  }
  if (lens === 4) return String(d.framework || d.frameworks || d.requirementRef || '—');
  return a.statusLabel;
}
export function StatusChip({ n, lens = 0, tr = true }: { n: Node; lens?: number; tr?: boolean }) {
  const value = lensValue(n, lens, tr);
  return (
    <span className="ct-status" data-tone={lens ? 'neutral' : n.tone} title={value}>
      {value}
    </span>
  );
}
export function NodeButton({ a, ctx }: { a: Node; ctx: Studio }) {
  const { tr, focus, open, lens } = ctx,
    file = tr ? 'Dosyayı aç' : 'Open file';
  return (
    <>
      <button className="ct-main" onClick={() => focus(a)} title={a.title}>
        <span>
          <NavIcon module={types[a.entityType][3]} />
          <span className="ct-id font-mono">{a.code}</span>
          <small>{types[a.entityType][tr ? 1 : 2]}</small>
        </span>
        <b>{a.title}</b>
        <StatusChip n={a} lens={lens} tr={tr} />
      </button>
      <button className="ct-open" aria-label={file + ' ' + a.code} title={file} onClick={() => open(a)}>
        ↗
      </button>
    </>
  );
}
export function GapButton({ gap, ctx }: { gap: Gap; ctx: Studio }) {
  return (
    <button
      className="ct-ghost"
      data-ghost="true"
      disabled={!ctx.can(gap.node)}
      onClick={() => ctx.solve(gap)}
    >
      <span className="ct-id">{gap.node.code}</span>+ {types[gap.target!][ctx.tr ? 1 : 2]}
    </button>
  );
}
