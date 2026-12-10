import type { ReactNode } from "react";
import {EntityLabel} from "./enterprise/entity-label";
import type {Kind} from "./enterprise/client";

/** Content precedes metadata in DOM order; narrow containers stack the rail below it. */
export function RecordDossier({ children, properties, tr, entity }: { children: ReactNode; properties: ReactNode; tr: boolean; entity?: {kind:Kind;id:string} }) {
  return <div className="record-dossier-container"><div className="record-dossier">
    <div className="dossier-main">{children}</div>
    <aside className="dossier-properties" aria-label={tr ? "Kayıt özellikleri" : "Record properties"}>
      <h4>{tr ? "Özellikler" : "Properties"}</h4>{entity&&<dl><div><dt>{tr?"İştirak":"Entity"}</dt><dd><EntityLabel {...entity} tr={tr}/></dd></div></dl>}{properties}
    </aside>
  </div></div>;
}

/** Context must come from real data; missing metrics never imply assurance. */
export function MetricValue({ value, context }: { value: ReactNode; context?: ReactNode }) {
  return <span className="metric-reading"><strong data-typography="metric">{value}</strong>{context && <small className="metric-context">{context}</small>}</span>;
}

export function LoadingSkeleton({ label }: { label: string }) {
  return <div className="loading-skeleton" role="status" aria-label={label} aria-busy="true">
    <span className="sr-only">{label}</span><span aria-hidden="true"/><span aria-hidden="true"/><span aria-hidden="true"/>
  </div>;
}
