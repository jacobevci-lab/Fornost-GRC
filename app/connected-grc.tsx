"use client";

import { useEffect, useMemo, useState } from "react";
import { assessConnectedGrcCoverage, buildConnectedGrcGraph, connectedTitle, type ConnectedGrcRow } from "./connected-grc-model";
import { connectedGrcExport, connectedGrcAssuranceExport } from "./connected-grc-export";
import { connectedGrcNavigation } from "./connected-grc-navigation";
import { buildConnectedGrcEnterpriseRows, connectedGrcEndpoints } from "./connected-grc-sources";
import { assuranceChainReasonLabel, buildContinuousAssuranceChains, summarizeContinuousAssurance } from "./continuous-assurance-chain";
import ContinuousAssuranceWorkQueue from "./continuous-assurance-work-queue";
import ContinuousAssuranceGovernance from "./continuous-assurance-governance";
import ContinuousAssuranceEscalationCenter from "./continuous-assurance-escalation-center";
import { navigateToFornost, FORNOST_FOCUS_EVENT, peekPendingFornostFocus, consumePendingFornostFocus, type FornostNavigationRequest } from "./navigation-focus";
import { assuranceWorkFocus } from "./assurance-work-focus";
import { connectedSourceIssueText } from "./connected-grc-source-status";
import { loadConnectedGrcSources } from "./connected-grc-loader";
import {mapCodes} from './connected-map-identities';
import {contextLinks} from './connected-map-context';
import {mapStats,mergeMapRecords} from './connected-map-model';
import MapAssurance from './connected-map-assurance';
import './connected-map.css';
import TopologyScreen from "./connected-topology/screen";
import {mappedRequirements} from "./connected-topology/engine";
import {usePosture} from "./framework-posture/client";
import type {Overview} from "./framework-posture/types";
import {canReadPosture,type AccessSubject} from "./module-access";
import "./connected-grc-contract.css";
import "./connected-assurance-posture.css";
import "./connected-grc-explorer.css";

type Lang = "tr" | "en";
const ignored = new Set(["Ana Sayfa","Bağlantılı GRC","Raporlar"]);

export default function ConnectedGrc({rows,lang,go,includeAi=false,actor,refreshRows,coreState="ready"}:{rows:ConnectedGrcRow[];lang:Lang;go:(module:string)=>void;includeAi?:boolean;actor:AccessSubject & {email:string;orgScope?:{selected?:string|null}};refreshRows:()=>Promise<unknown>;coreState?:string}){
  const tr=lang==="tr",org=actor.orgScope?.selected||"all";
  const [view,setView]=useState<"explore"|"impact"|"gaps"|"assurance">("explore");
  const [workItemId,setWorkItemId]=useState<string|null>(null);
  useEffect(()=>{
    const apply=(request:FornostNavigationRequest|null)=>{const id=assuranceWorkFocus(request);if(!id)return;setWorkItemId(id);setView("assurance");consumePendingFornostFocus("Bağlantılı GRC");};
    const receive=(event:Event)=>apply((event as CustomEvent<FornostNavigationRequest>).detail);
    window.addEventListener(FORNOST_FOCUS_EVENT,receive);apply(peekPendingFornostFocus());
    return()=>window.removeEventListener(FORNOST_FOCUS_EVENT,receive);
  },[]);

  const [selectedId,setSelectedId]=useState("");
  const [chainLimit,setChainLimit]=useState(12);
  useEffect(() => {
    const restore = (request: FornostNavigationRequest | null) => {
      if (request?.module !== "Bağlantılı GRC" || request.kind !== "connected-view") return;
      const f = request.filter || {};
      setWorkItemId(null);
      setView(f.view === "gaps" || f.view === "assurance" || f.view === "impact" ? f.view : "explore");
      setSelectedId(f.selectedId || "");
      consumePendingFornostFocus("Bağlantılı GRC");
    };
    const receive = (event: Event) => restore((event as CustomEvent<FornostNavigationRequest>).detail);
    window.addEventListener(FORNOST_FOCUS_EVENT, receive); restore(peekPendingFornostFocus());
    return () => window.removeEventListener(FORNOST_FOCUS_EVENT, receive);
  }, []);
  const [sourceReload,setSourceReload]=useState(0);
  const [sourceSnapshot,setSourceSnapshot]=useState<{
    includeAi:boolean; reload:number; rows:ConnectedGrcRow[]; loadedAt:string;
    result:Awaited<ReturnType<typeof loadConnectedGrcSources>>;
  }|null>(null);
  const activeSnapshot=sourceSnapshot?.includeAi===includeAi&&sourceSnapshot.reload===sourceReload?sourceSnapshot:null;
  const enterpriseRows=useMemo(()=>activeSnapshot?.rows||[],[activeSnapshot]);
  const sourceState={ready:(activeSnapshot?.result.ready||0)+(coreState==="ready"?1:0),total:connectedGrcEndpoints(includeAi).length+1,loading:!activeSnapshot||coreState==="loading"};

  useEffect(()=>{
    const controller=new AbortController();
    let current=true;
    void loadConnectedGrcSources({includeAi,signal:controller.signal}).then(result=>{
      if(!current)return;
      setSourceSnapshot({includeAi,reload:sourceReload,loadedAt:new Date().toISOString(),rows:buildConnectedGrcEnterpriseRows(result.payloads),result});
    });
    return()=>{current=false;controller.abort();};
  },[includeAi,sourceReload]);

  const readMappings=canReadPosture(actor)&&rows.some(row=>row.module==="Uyum");
  const programs=usePosture<Overview>(readMappings?{overview:"1"}:null,sourceReload);
  const sourceReadsComplete=coreState==="ready"&&!sourceState.loading&&sourceState.ready===sourceState.total;
  async function refreshAll(){const result=await refreshRows();setSourceReload(value=>value+1);return !!result;}
  const coverageNotice=sourceState.loading?(tr?"Kaynaklar yükleniyor; tamlık ve güvence değerlendirmesi bekleniyor.":"Sources are loading; completeness and assurance assessment is pending."):(tr?"Kaynaklar eksik: bağlantı eksikleri ön değerlendirmedir; toplam tamlık ve güvence sonucu hesaplanmadı.":"Sources are incomplete: connection gaps are provisional; overall completeness and assurance were not assessed.");

  const rawRecords=useMemo(()=>{
    return mergeMapRecords(rows,enterpriseRows).filter(row=>!ignored.has(row.module)&&(includeAi||row.module!=="AI Yönetişimi"));
  },[rows,enterpriseRows,includeAi]);
  const [catalog,setCatalog]=useState<{input:typeof rawRecords;value:Awaited<ReturnType<typeof mapCodes>>|null}|null>(null);
  useEffect(()=>{if(!activeSnapshot)return;const abort=new AbortController();
    void mapCodes(rawRecords,abort.signal).then(value=>{if(!abort.signal.aborted)setCatalog({input:rawRecords,value})}).catch(()=>{if(!abort.signal.aborted)setCatalog({input:rawRecords,value:null})});
    return()=>abort.abort();
  },[rawRecords,activeSnapshot]);
  const currentCatalog=catalog?.input===rawRecords?catalog:undefined;
  const mapLoading=sourceState.loading||!currentCatalog||(readMappings&&!programs.data&&!programs.error);
  const records=currentCatalog?.value?.rows||rawRecords;
  const graph=useMemo(()=>buildConnectedGrcGraph(records),[records]),unresolved=graph.unresolved;
  const links=useMemo(()=>[...graph.links,...contextLinks(records,currentCatalog?.value?.edges||[])],[graph,records,currentCatalog]);
  const topologyLinks=useMemo(()=>[...links,...mappedRequirements(records,programs.data)],[records,links,programs.data]);
  const sourcesComplete=sourceReadsComplete&&!!currentCatalog?.value;
  const coverage=useMemo(()=>assessConnectedGrcCoverage(records,links),[records,links]);
  const assuranceChains=useMemo(()=>buildContinuousAssuranceChains(records,links,undefined,unresolved),[records,links,unresolved]);
  const attentionChains=assuranceChains.filter(chain=>chain.chainState!=="complete").sort((a,b)=>Number(b.chainState==="broken")-Number(a.chainState==="broken")||b.overdueRemediations-a.overdueRemediations||a.rule.id.localeCompare(b.rule.id));
  const assuranceSummary=useMemo(()=>summarizeContinuousAssurance(assuranceChains),[assuranceChains]);
  const health=useMemo(()=>mapStats(records,links),[records,links]);
  function openRecord(row:ConnectedGrcRow){
    const returnTo={module:"Bağlantılı GRC",kind:"connected-view",filter:{view,selectedId}};
    if(!row.id.startsWith("enterprise:")){
      navigateToFornost({module:row.module,ref:row.id,kind:row.module==="Tedarikçiler"?"vendor-review":"record",source:"relationship-chain",returnTo});
      return;
    }
    const target=connectedGrcNavigation(row);
    if(target){
      navigateToFornost({module:target.module,ref:target.ref,kind:target.kind,source:"connected-grc-register",filter:{[target.filterKey]:target.ref},returnTo});
      return;
    }
    const kind=String(row.data.kind||""),ref=Array.isArray(row.data.canonicalRefs)?String(row.data.canonicalRefs[0]||""):"";
    if(!ref){go(row.module);return;}
    navigateToFornost({module:row.module,ref,kind:kind==="vendor"?"vendor-review":kind==="policy"?"policy-review":kind,source:"my-work-enterprise",returnTo});
  }
  function download(assurance=false){
    const scope={...sourceState,catalogComplete:!!currentCatalog?.value,loading:mapLoading,generatedAt:new Date().toISOString()};
    const result=assurance?connectedGrcAssuranceExport(assuranceChains,scope,lang):connectedGrcExport(links,scope);
    if(!result)return;
    const blob=new Blob([result.content],{type:"text/csv;charset=utf-8"});
    const url=URL.createObjectURL(blob),anchor=document.createElement("a");anchor.href=url;anchor.download=result.filename;anchor.click();URL.revokeObjectURL(url);
  }
  if(workItemId!==null)return <section className="cm-work-page"><button type="button" onClick={()=>setWorkItemId(null)}>{tr?"← Güvence ve Kanıt Kapsamı":"← Assurance and evidence coverage"}</button>
    <ContinuousAssuranceWorkQueue key={workItemId?`work:${workItemId}`:"queue"} workItemId={workItemId} onClearFocus={()=>setWorkItemId("")} lang={lang} onOpenAutomation={()=>go("Kanıt Otomasyonu")}/></section>;
  return <section aria-label={tr?"BAĞLANTILI GRC":"CONNECTED GRC"}>
    {view!=="assurance"&&<TopologyScreen references={{items:unresolved,ready:sourceState.ready,total:sourceState.total}} key={org+":"+view} initialRadar={view==="gaps"} org={org} rows={records} links={topologyLinks} tr={tr} actor={actor} complete={sourcesComplete&&(!readMappings||!!programs.data)} loading={mapLoading} focusId={selectedId} setFocus={setSelectedId} openRecord={openRecord} refresh={refreshAll}/>}
    <div className="ct-root ct-footer"><div className="ct-row">
      <button onClick={()=>setView(view==="assurance"?"explore":"assurance")}>{view==="assurance"?(tr?"← Bağlantılı GRC":"← Connected GRC"):(tr?"Sürekli Güvence":"Continuous assurance")}</button>
      <button disabled={mapLoading} onClick={()=>void refreshAll()}>{tr?"Yenile":"Refresh"}</button>
      <button disabled={mapLoading} onClick={()=>download()}>{tr?"Bağlantıları dışa aktar":"Export links"}</button>
      <small className="cg-source-state" data-ready={sourceState.ready} data-total={sourceState.total} data-unresolved={unresolved.length} data-loading={mapLoading}>{sourceState.ready}/{sourceState.total} {tr?"kaynak":"sources"}</small>
    </div></div>
    {!!activeSnapshot?.result.issues.length&&<details className="cg-source-issues"><summary>{tr?"Kaynak durumu":"Source status"} · {sourceState.ready}/{sourceState.total}</summary><ul>{activeSnapshot.result.issues.map(issue=><li key={issue.key}>{connectedSourceIssueText(issue,lang)}</li>)}</ul><p>{tr?"Eksik kaynaklar bağlantı ve güvence sonuçlarını etkileyebilir. Yeniden deneyebilir veya ilgili modüldeki erişiminizi kontrol edebilirsiniz.":"Missing sources can affect connections and assurance results. Retry or check your access in the affected module."}</p></details>}
    {currentCatalog&&currentCatalog.value===null&&<p role="alert">{tr?'Kayıt kodları ve harita ilişkileri yüklenemedi.':'Record codes and map relationships could not be loaded.'} <button onClick={()=>void refreshAll()}>{tr?'Tekrar dene':'Retry'}</button></p>}
    {view==="assurance"&&<><section className="connected-assurance cg-operations">
      <div className="ct-row">{[[tr?'Bağlantı kapsamı':'Relationship coverage',sourcesComplete&&health.coverage!==null?health.coverage+'%':'—'],[tr?'Bağlantı eksiği':'Coverage gaps',sourcesComplete?coverage.gaps.length:'—']].map(([key,value])=><span data-metric={key} key={key}>{key} · {value}</span>)}</div>
      {!sourcesComplete&&<p className="cg-assessment-pending" role="status">{coverageNotice}</p>}
      <MapAssurance openWork={()=>setWorkItemId("")} exportReport={()=>download(true)} rows={records} links={links} tr={tr} complete={sourcesComplete} openRecord={openRecord} go={go}/>
      {sourcesComplete&&assuranceSummary.rules>0&&<details className="module-analysis-disclosure"><summary>{tr?'Sürekli güvence göstergeleri':'Continuous assurance indicators'}</summary><div className="connected-lifecycle-posture" aria-label={tr?"Sürekli güvence operasyonel duruşu":"Continuous assurance operational posture"}>
        <article className={assuranceSummary.averageAssuranceScore<70?"attention":"healthy"}><small>{tr?"Ortalama güvence":"Average assurance"}</small><strong>{assuranceSummary.averageAssuranceScore}%</strong><span>{assuranceSummary.rules} {tr?"sürekli kontrol":"continuous controls"}</span></article>
        <article className="healthy"><small>{tr?"Etkin":"Effective"}</small><strong>{assuranceSummary.effective}</strong><span>{tr?"doğrulanmış kontrol":"validated controls"}</span></article>
        <article className={assuranceSummary.degraded+assuranceSummary.ineffective?"attention":"healthy"}><small>{tr?"Bozulmuş / Etkisiz":"Degraded / Ineffective"}</small><strong>{assuranceSummary.degraded} / {assuranceSummary.ineffective}</strong><span>{tr?"aksiyon gerektiren":"requiring action"}</span></article>
        <article className={assuranceSummary.brokenChains?"critical":"healthy"}><small>{tr?"Kırık zincir":"Broken chains"}</small><strong>{assuranceSummary.brokenChains}</strong><span>{tr?"eksik yaşam döngüsü":"incomplete lifecycle"}</span></article>
        <article className={assuranceSummary.overdueRemediations?"critical":"healthy"}><small>{tr?"Geciken düzeltmeler":"Overdue remediation"}</small><strong>{assuranceSummary.overdueRemediations}</strong><span>{tr?"termin aşımı":"past due"}</span></article>
        <article className={assuranceSummary.riskLinked<assuranceSummary.rules?"attention":"healthy"}><small>{tr?"Riske bağlı":"Risk linked"}</small><strong>{assuranceSummary.riskLinked}/{assuranceSummary.rules}</strong><span>{tr?"güvence zinciri":"assurance chains"}</span></article>
      </div></details>}
      {sourcesComplete&&attentionChains.length>0&&<details className="module-analysis-disclosure cg-chain-review">
        <summary><span><b>{tr?"Takip gerektiren güvence zincirleri":"Assurance chains needing follow-up"} · {attentionChains.length}</b><small>{tr?"Eksik bağlantıyı veya açık işi inceleyin":"Review missing links or outstanding work"}</small></span></summary>
        <div className="cg-chain-list">{attentionChains.slice(0,chainLimit).map(chain=><article key={chain.rule.id}>
          <div><b>{connectedTitle(chain.rule)}</b><small>{chain.chainState==="broken"?(tr?"Eksik bağlantı":"Broken link"):(tr?"Takip gerekiyor":"Follow-up needed")}</small><p>{chain.escalationReasons.length?chain.escalationReasons.map(reason=>assuranceChainReasonLabel(reason,lang)).join(" · "):(tr?"Kontrol sonucu henüz etkin değil; bulgu ve düzeltmeleri izleyin.":"Control is not yet effective; follow up findings and remediation.")}</p></div>
          <button type="button" onClick={()=>openRecord(chain.rule)}>{tr?"Kontrolü incele":"Review control"} →</button>
        </article>)}</div>
        {attentionChains.length>chainLimit&&<button type="button" className="cg-more" onClick={()=>setChainLimit(chainLimit+12)}>{tr?"Daha fazla göster":"Show more"} ({attentionChains.length-chainLimit})</button>}
      </details>}

      <details className="module-analysis-disclosure">
        <summary><span><b>{tr?"Güvence yönetişimi ve eskalasyonlar":"Assurance governance and escalations"}</b><small>{tr?"Onaylar, yeniden test ve bildirim ayrıntıları":"Approvals, retests and notification details"}</small></span></summary>
        <ContinuousAssuranceGovernance lang={lang}/>
        <ContinuousAssuranceEscalationCenter lang={lang}/>
      </details>

    </section></>}
  </section>;
}
