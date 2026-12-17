'use client';
import {PaginatedTable} from '../../paginated-table';
import {useEffect,useState} from 'react';
import {withBasePath} from '../../base-path';
import '../grc/grc-ai.css';
import './workspace.css';
type Log={id:string;actor:string;action:string;provider:string;model:string;status:string;latencyMs:number;detail:string;createdAt:string};
export default function AgentAuditTrail({lang}:{lang:'tr'|'en'}){
 const tr=lang==='tr',[logs,setLogs]=useState<Log[]>([]),[error,setError]=useState(false),[busy,setBusy]=useState(true),[tick,setTick]=useState(0);
 useEffect(()=>{const c=new AbortController();fetch(withBasePath('/api/ai/audit?limit=100'),{cache:'no-store',signal:c.signal}).then(async r=>{if(!r.ok)throw new Error('audit');const d=await r.json();if(!c.signal.aborted)setLogs(d.logs);}).catch(()=>{if(!c.signal.aborted)setError(true);}).finally(()=>{if(!c.signal.aborted)setBusy(false);});return()=>c.abort();},[tick]);
 return <section className="settings-card grc-ai"><h3>{tr?'AI Çağrıları ve İnsan Onaylı Aksiyonlar':'AI Calls and Human-Approved Actions'}</h3><p>{tr?'Son 100 olay. Belge metni ve anahtarlar kaydedilmez; çağrı, aktif mod, token/süre özeti ve sonuç izlenir.':'Latest 100 events. Document text and keys are excluded; calls, active mode, token/duration summaries and outcomes are traced.'}</p><button disabled={busy} onClick={()=>{setBusy(true);setError(false);setTick(x=>x+1)}}>{tr?'Yenile':'Refresh'}</button>{busy?<p role="status">{tr?'Yükleniyor…':'Loading…'}</p>:error?<p role="alert">{tr?'Denetim izi okunamadı. Yeniden deneyin.':'Could not load the audit trail. Retry.'}</p>:!logs.length?<p>{tr?'Henüz AI olayı yok.':'No AI events yet.'}</p>:<div className="agent-audit-scroll"><PaginatedTable tr={tr}><caption className="sr-only">{tr?'AI denetim izi':'AI audit trail'}</caption><thead><tr>{(tr?['Zaman / Kullanıcı','İşlem','Sağlayıcı / Model','Süre','Sonuç / Özet']:['Time / Actor','Operation','Provider / Model','Duration','Outcome / Summary']).map(x=><th scope="col" key={x}>{x}</th>)}</tr></thead><tbody>{logs.map(l=><tr key={l.id}><td>{new Date(l.createdAt).toLocaleString(tr?'tr-TR':'en-GB')}<br/>{l.actor}</td><td>{l.action}</td><td>{l.provider}<br/>{l.model}</td><td>{l.latencyMs} ms</td><td>{l.status}<br/>{l.detail}</td></tr>)}</tbody></PaginatedTable></div>}</section>;
}
