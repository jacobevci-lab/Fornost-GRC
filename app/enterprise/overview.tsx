'use client';
import TopologyScreen from '../connected-topology/screen';
import {types} from '../connected-topology/engine';
import {type Access,type Kind,labels,useData} from './client';
import {currencies,money,type Currency} from './fair';
type Node={id:string;recordId:string;kind:Kind;code:string;title:string;status:string;entity:string};
type Projection={counts:Partial<Record<Kind,number>>;nodes:Node[];edges:{from:string;to:string}[];complete:boolean;financial:{totals:Partial<Record<Currency,string>>;total:number;measured:number;complete:boolean}};
export function EnterpriseOverview({tr,access,map=false,onOpen}:{tr:boolean;access:Access;map?:boolean;onOpen:(kind:Kind,id?:string)=>void}){
 const {data,error,reload}=useData<Projection>('enterprise/records?view=overview');
 if(!data)return <section className="ec-panel" role="status">{error?(tr?'Kapsam özeti yüklenemedi.':'Scope summary unavailable.'):(tr?'Yükleniyor…':'Loading…')}{error&&<button onClick={reload}>{tr?'Tekrar dene':'Retry'}</button>}</section>;
 if(map){
  const org=access.scope.selected||'all';
  const rows=data.nodes.map(n=>({id:n.id,code:n.code,module:types[n.kind==='finding'?'finding_capa':n.kind==='ai'?'ai_system':n.kind][3],data:{orgId:n.entity,title:n.title,status:n.status}}));
  const byId=new Map(rows.map(n=>[n.id,n]));
  const links=data.edges.flatMap(({from,to})=>{
    const source=byId.get(from),target=byId.get(to);
    return source&&target?[{source,target,field:'scope',matched:to,relation:'scope'}]:[];
  });
  return <TopologyScreen key={org} tr={tr} org={org} rows={rows} links={links} complete={data.complete} openRecord={row=>{
    const node=data.nodes.find(n=>n.id===row.id);
    if(node)onOpen(node.kind,node.recordId);
  }}/>;
 }
 const financial=data.financial;
 return <section className="ec-panel"><h2>{tr?'Kapsam Genel Bakışı':'Scope Overview'}</h2><div className="ec-kpis">{access.readable.map(k=><button key={k} onClick={()=>onOpen(k)}><b>{data.counts[k]??'—'}</b><span>{labels[k][tr?0:1]}</span></button>)}</div>
 {data.counts.risk!==undefined&&<section className="ec-exposure"><strong>{tr?'Kurumsal finansal risk maruziyeti (ALE)':'Enterprise financial risk exposure (ALE)'}</strong>{financial.complete?(financial.measured?currencies.filter(c=>financial.totals[c]!==undefined).map(c=><b key={c}>{money(BigInt(financial.totals[c]!),c,tr)}</b>):<span>{tr?'Finansal tahmin girilmemiş':'No financial estimates recorded'}</span>):<span>{tr?'Toplam hesaplanamadı; daha dar bir kapsam seçin.':'Total unavailable; select a narrower scope.'}</span>}<small>{financial.measured}/{financial.total} · {tr?'risk nicelleştirildi. Para birimleri ayrı toplanır; eksik tahmin sıfır risk değildir.':'risks quantified. Currencies remain separate; missing estimates are not zero risk.'}</small></section>}
 </section>;
}
