import {createHash} from 'node:crypto';
import {prepareQaSupplierExit} from './qa-supplier-exit.mjs';
import {openComplianceRegister} from "./qa-compliance-register.mjs";
import { qaPassword } from "./qa-credentials.mjs";
import { revealAiWorkspace } from "./qa-ai-workspaces.mjs";
import { chromium, expect } from '@playwright/test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
// This runner deliberately has no configurable remote URL: CRUD is isolated only.
const base='http://127.0.0.1:4173', out='runtime-qa-artifacts', password=qaPassword();
const owner='qa-admin@fornost.test', reviewer='qa-reviewer@fornost.test';
const today=new Date().toISOString().slice(0,10), future=n=>new Date(Date.now()+n*86400000).toISOString().slice(0,10);
const evidence={note:'Independent QA evidence and verification completed.',evidenceReference:'QA-EVIDENCE-001',evidenceSha256:'a'.repeat(64)};
let currentPage=null;
const results=[], contexts=[]; await fs.mkdir(out,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.QA_CHROMIUM_PATH||undefined});
async function chooseContinuityRecord(dialog,label,term){
  await dialog.getByRole('combobox',{name:label,exact:true}).fill(term);
  await dialog.getByRole('listbox',{name:label,exact:true}).getByRole('option').filter({hasText:term}).first().click();
}
async function check(name,fn){console.log('START',name);try{await fn();results.push({name,status:'passed'});console.log('PASS',name)}catch(e){results.push({name,status:'failed',error:e.message});console.error('FAIL',name,e.message);if(currentPage){await currentPage.screenshot({path:`${out}/failure-${results.length}.png`}).catch(()=>{});await fs.writeFile(`${out}/failure-${results.length}.json`,JSON.stringify(await currentPage.locator('input,select,textarea').evaluateAll(es=>es.filter(e=>e.offsetWidth).map(e=>({name:e.name,type:e.type,value:e.type==='password'?'[redacted]':e.value,valid:e.validity.valid,message:e.validationMessage}))).catch(()=>[]),null,2))}}}
async function request(ctx,path,method='GET',data,expected=200){const r=await ctx.request.fetch(base+path,{method,headers:{origin:base},data});const body=await r.text();assert.equal(r.status(),expected,`${method} ${path}: ${body.slice(0,700)}`);try{return JSON.parse(body)}catch{return body}}
async function login(email){const ctx=await browser.newContext({viewport:{width:1536,height:960}});contexts.push(ctx);await request(ctx,'/api/auth','POST',{action:'login',email,password});return ctx}
const admin=await login(owner);
for(const [email,role] of [[reviewer,'Admin'],['qa-editor@fornost.test','Editor'],['qa-viewer@fornost.test','Viewer'],['qa-lead@fornost.test','Editor']])await request(admin,'/api/users','POST',{name:`QA ${role}`,email,password,role},201);
const checker=await login(reviewer), editor=await login('qa-editor@fornost.test'),viewer=await login('qa-viewer@fornost.test');
let seedRows=(await request(admin,'/api/grc')).rows;
const modules=[...new Set(seedRows.map(x=>x.module))];
for(const moduleName of modules)await check(`API CRUD and role boundaries: ${moduleName}`,async()=>{
 const seed=seedRows.find(x=>x.module===moduleName),data=JSON.parse(seed.data_json),key=['title','process','evidenceTitle','controlTitle','requirementTitle'].find(k=>data[k]);
 // Create an independent intake fixture even when the latest vendor was offboarded.
 if(moduleName==='Tedarikçiler')data.status='Aktif';
 // Audit register copies must bind live fixture targets, not historical orphan links left by earlier scenarios.
 if(moduleName==='Denetim Yönetimi')Object.assign(data,{biaRef:'',controlRef:seedRows.find(r=>r.module==='Kontroller').id,requirementRef:seedRows.find(r=>r.module==='Uyum').id,riskRef:seedRows.find(r=>r.module==='Risk Assessment').id,evidenceRef:seedRows.find(r=>r.module==='Kanıtlar').id});
 data[key]=`QA ${moduleName} ${Date.now()}`;const created=await request(editor,'/api/grc','POST',{module:moduleName,data},201);
 assert.ok(created.id);assert.ok(created.code);let found=(await request(admin,'/api/grc')).rows.find(x=>x.id===created.id);assert.equal(JSON.parse(found.data_json)[key],data[key]);
 if(moduleName==='Kanıtlar'){
  const current=JSON.parse(found.data_json);assert.notEqual(current.status,'Onaylandı','Intake cannot approve evidence');
  const denied=await request(editor,'/api/grc','PATCH',{id:created.id,data:{...current,status:'Onaylandı'}},403);assert.equal(denied.code,'USE_EVIDENCE_REVIEW');
  Object.assign(data,current);
 }
 const loadedVersion=found.updated_at;data[key]+=' updated';await request(editor,'/api/grc','PATCH',{id:created.id,expectedUpdatedAt:loadedVersion,data});found=(await request(admin,'/api/grc')).rows.find(x=>x.id===created.id);assert.equal(JSON.parse(found.data_json)[key],data[key]);assert.notEqual(found.updated_at,loadedVersion);await request(editor,'/api/grc','PATCH',{id:created.id,expectedUpdatedAt:loadedVersion,data:{...data,[key]:'Stale overwrite'}},409);assert.equal(JSON.parse((await request(admin,'/api/grc')).rows.find(x=>x.id===created.id).data_json)[key],data[key]);
 await request(viewer,'/api/grc','POST',{module:moduleName,data},403);await request(viewer,'/api/grc','PATCH',{id:created.id,data},403);await request(editor,`/api/grc?id=${created.id}`,'DELETE',undefined,403);
 await request(admin,`/api/grc?id=${created.id}&expectedUpdatedAt=${encodeURIComponent(loadedVersion)}`,'DELETE',undefined,409);assert.ok((await request(admin,'/api/grc')).rows.some(x=>x.id===created.id));
 await request(admin,'/api/grc','POST',{module:moduleName,data:{}},400);await request(admin,`/api/grc?id=${created.id}`,'DELETE');assert.ok(!(await request(admin,'/api/grc')).rows.some(x=>x.id===created.id));
});
await check('Connected core references block deletion until reassigned',async()=>{
 const assetData={...JSON.parse(seedRows.find(x=>x.module==='Varlık Envanteri').data_json),title:`QA protected asset ${Date.now()}`};
 const asset=await request(admin,'/api/grc','POST',{module:'Varlık Envanteri',data:assetData},201);
 const riskData={...JSON.parse(seedRows.find(x=>x.module==='Risk Assessment').data_json),title:'QA referencing risk',asset:asset.code};
 const risk=await request(admin,'/api/grc','POST',{module:'Risk Assessment',data:riskData},201);
 const blocked=await request(admin,`/api/grc?id=${asset.id}`,'DELETE',undefined,409);assert.equal(blocked.code,'RECORD_LINKED');
 assert.equal((await request(admin,'/api/grc')).rows.find(x=>x.id===asset.id).record_code,asset.code);
 await request(admin,`/api/grc?id=${risk.id}`,'DELETE');await request(admin,`/api/grc?id=${asset.id}`,'DELETE');
 const before=(await request(admin,'/api/grc')).rows.length;
 const missing=await request(admin,'/api/grc','POST',{module:'Risk Assessment',data:riskData},422);assert.equal(missing.code,'REFERENCE_UNAVAILABLE');
 await request(admin,'/api/grc','POST',{module:'Risk Assessment',rows:[{...riskData,asset:'Legacy imported reference'},riskData]},422);
 assert.equal((await request(admin,'/api/grc')).rows.length,before,'Rejected import must not leave its valid first row');

});
await check('Continuity plan reference protects its core BIA record',async()=>{
 const data={...JSON.parse(seedRows.find(x=>x.module==='BIA').data_json),process:'QA protected continuity process'};
 const bia=await request(admin,'/api/grc','POST',{module:'BIA',data},201);
 await request(admin,'/api/continuity','POST',{action:'create-plan',name:'QA linked BIA retention',process:data.process,biaRef:bia.code,criticality:'critical',owner,reviewer,crisisLead:'qa-crisis-lead@fornost.test',rtoHours:4,rpoHours:1,mtpdHours:12,dependencies:'Identity and database services',recoveryStrategy:'Restore critical services and validate recovery objectives.',communicationPlan:'Notify crisis team and affected service owners.',minimumStaff:4,reviewDate:future(90)},201);
 const blocked=await request(admin,`/api/grc?id=${bia.id}`,'DELETE',undefined,409);assert.equal(blocked.code,'RECORD_LINKED');assert.equal((await request(admin,'/api/grc')).rows.find(x=>x.id===bia.id).record_code,bia.code);
});
const page=await admin.newPage();currentPage=page;page.setDefaultTimeout(10000);const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{if(r.status()>=500&&r.url().startsWith(base))errors.push(`HTTP ${r.status()} ${r.url()}`)});
async function open(label){await page.locator(`nav button[aria-label=${JSON.stringify(label)}]`).evaluate(el=>el.click());await page.waitForTimeout(500);await openComplianceRegister(page,label)}
async function reset(){await page.setViewportSize({width:1536,height:960});await page.goto(base);await page.locator('.shell').waitFor();await page.locator('.language-switch:visible').getByRole('button',{name:'EN',exact:true}).click();}
async function checkPendingRecordForm(dialog,path){
 let release;const gate=new Promise(resolve=>{release=resolve});let requests=0;
 const pattern=`**${path}`;const handler=async route=>{if(route.request().method()!=='POST')return route.continue();requests++;await gate;await route.fulfill({status:400,contentType:'application/json',body:JSON.stringify({error:'QA validation: correct the entry and try again.'})});};
 await page.route(pattern,handler);
 try{
  const response=page.waitForResponse(r=>r.url().endsWith(path)&&r.request().method()==='POST');
  await dialog.locator('.form-actions .primary').click();await expect.poll(()=>requests).toBe(1);
  await expect(dialog.locator('.form-actions .primary')).toBeDisabled();await expect(dialog.getByRole('button',{name:'Close dialog',exact:true})).toBeDisabled();
  await dialog.locator('form').dispatchEvent('submit');await page.keyboard.press('Escape');await expect(dialog).toBeVisible();
  release();assert.equal((await response).status(),400);await expect(dialog.getByRole('alert')).toContainText('QA validation');
  await expect(dialog.locator('.form-actions .primary')).toBeEnabled();assert.equal(requests,1,'Pending form submits once');
 }finally{release();await page.unroute(pattern,handler)}
}
await reset();
for(const [moduleName,label,key] of [['Risk Assessment','Risk Assessment','title'],['BIA','Business Impact Analysis (BIA)','process'],['Varlık Envanteri','Asset Inventory','title'],['Uyum','Compliance Management','controlTitle'],['Kontroller','Control Library','controlTitle']])await check(`UI create/edit/delete: ${label}`,async()=>{
 await reset();await open(label);await page.getByPlaceholder('Search records').fill('QA-no-match-20261001');await expect(page.locator('.register-empty-state')).toHaveAttribute('data-state','filtered');await expect(page.locator('.register-empty-state')).toContainText('No records match this view');await page.getByPlaceholder('Search records').fill('');await page.locator('.actions .primary').click();const dialog=page.locator('.modal[role=dialog]');await dialog.waitFor();await dialog.getByRole('button',{name:/Show advanced/}).click();
 const data=JSON.parse(seedRows.find(x=>x.module===moduleName).data_json);data[key]=`QA UI ${moduleName} ${Date.now()}`;
 // Fixtures may contain legacy names; the UI now selects explicit record codes.
 for(const [field,targetModule,titleField] of [['asset','Varlık Envanteri','title'],['processLink','BIA','process']]){
  if(!data[field])continue;
  data[field]=String(data[field]).split(',').map(value=>{
   const ref=value.trim();const matches=seedRows.filter(row=>row.module===targetModule&&[row.id,row.record_code,row.recordCode,JSON.parse(row.data_json)[titleField]].includes(ref));
   assert.equal(matches.length,1,`Fixture ${field} must identify one record: ${ref}`);
   return matches[0].record_code||matches[0].recordCode||matches[0].id;
  }).join(', ');
 }
 if(moduleName==='Varlık Envanteri'||moduleName==='BIA'||moduleName==='Risk Assessment'){
  const contact=dialog.getByRole('combobox',{name:'Owner · search name or email',exact:true});
  await contact.fill(owner);
  await dialog.getByRole('listbox',{name:'Owner · search name or email'}).getByRole('option',{name:new RegExp(owner)}).click();
 }
 if(moduleName==='Risk Assessment'){
  for(const ref of String(data.asset).split(',').map(v=>v.trim())){await dialog.getByRole('searchbox',{name:'Search asset name or code'}).fill(ref);await dialog.locator('.risk-asset-list button').filter({hasText:ref}).click();}
 }
 if(moduleName==='Kontroller'){
  await dialog.getByRole('combobox',{name:'Owner',exact:true}).fill(owner);
  await dialog.getByRole('listbox',{name:'Owner',exact:true}).getByRole('option').filter({hasText:owner}).first().click();
 }
 const inputs=dialog.locator('input[name]:not([type=hidden]),textarea[name],select[name]');
 for(let i=0;i<await inputs.count();i++){const input=inputs.nth(i),name=await input.getAttribute('name'),tag=await input.evaluate(e=>e.tagName),value=data[name];if(value===undefined||value===null)continue;
 if(tag==='SELECT'){
 // Linked options arrive asynchronously; never silently skip a required selection.
 if(name==='asset')await expect.poll(async()=>input.locator('option').evaluateAll(es=>es.map(e=>e.value))).toEqual(expect.arrayContaining(String(value).split(',').map(v=>v.trim())));
 const options=await input.locator('option').evaluateAll(es=>es.map(e=>e.value));const multi=await input.getAttribute('multiple')!==null;const chosen=multi?String(value).split(',').map(v=>v.trim()).filter(v=>options.includes(v)):String(value);if(multi?chosen.length:options.includes(chosen))await input.selectOption(chosen)}else await input.fill(String(value));}
 if(moduleName==='Kontroller')await checkPendingRecordForm(dialog,'/api/grc');
 const response=page.waitForResponse(r=>r.url().endsWith('/api/grc')&&r.request().method()==='POST').catch(()=>null);await dialog.locator('.form-actions .primary').click();const r=await response;assert.ok(r,'Submitting the valid form must issue a create request');assert.equal(r.status(),201,await r.text());const created=await r.json();await dialog.waitFor({state:'hidden'});
 if(moduleName==='BIA'){const saved=(await request(admin,'/api/grc')).rows.find(x=>x.id===created.id);await request(admin,'/api/grc','PATCH',{id:created.id,data:{...JSON.parse(saved.data_json),rpo:0,asset:"QA archived asset reference"}});await reset();await open(label)}
 const row=page.locator('tr').filter({has:page.locator(`[data-record-id="${created.id}"], .code[title="${created.id}"]`)});await row.getByRole('button',{name:'Edit',exact:true}).click();if(moduleName==='BIA'){assert.equal(await dialog.locator('[name=rpo]').inputValue(),'0','Zero RPO survives edit');assert.equal(await dialog.locator('[name=asset]').inputValue(),'QA archived asset reference','Missing linked assets remain visible');assert.match(await dialog.locator('[name=asset] option:checked').innerText(),/linked record unavailable/)}await dialog.locator(`[name="${key}"]`).fill(data[key]+' edited');const update=page.waitForResponse(r=>r.url().endsWith('/api/grc')&&r.request().method()==='PATCH').catch(()=>null);await dialog.locator('.form-actions .primary').click();assert.equal((await update).status(),200);await dialog.waitFor({state:'hidden'});
 if(moduleName==='Risk Assessment'){
  const temporary=await request(admin,'/api/grc','POST',{module:'Varlık Envanteri',data:{...JSON.parse(seedRows.find(x=>x.module==='Varlık Envanteri').data_json),title:'QA disappearing linked asset'}},201);
  await reset();await open(label);await row.getByRole('button',{name:'Edit',exact:true}).click();await dialog.waitFor();await dialog.getByRole('button',{name:/Show advanced/}).click();
  const assetField=dialog.getByRole('searchbox',{name:'Search asset name or code'});await assetField.fill(temporary.code);const option=dialog.locator('.risk-asset-list button').filter({hasText:temporary.code});await option.click();await expect(option).toHaveAttribute('aria-pressed','true');
  await request(admin,`/api/grc?id=${temporary.id}`,'DELETE');
  const rejected=page.waitForResponse(r=>r.url().endsWith('/api/grc')&&r.request().method()==='PATCH');await dialog.locator('.form-actions .primary').click();assert.equal((await rejected).status(),422);await expect(dialog).toBeVisible();await expect(dialog.locator(`[name="${key}"]`)).toHaveValue(data[key]+' edited');
  await option.click();await expect(option).toHaveAttribute('aria-pressed','false');
  const recovered=page.waitForResponse(r=>r.url().endsWith('/api/grc')&&r.request().method()==='PATCH');await dialog.locator('.form-actions .primary').click();assert.equal((await recovered).status(),200);await dialog.waitFor({state:'hidden'});
 }
 const found=(await request(admin,'/api/grc')).rows.find(x=>x.id===created.id);assert.equal(JSON.parse(found.data_json)[key],data[key]+' edited');if(moduleName==='BIA'){assert.match(await row.innerText(),/RPO 0h/);assert.doesNotMatch(await row.innerText(),/Missing Data/)}
 await row.getByRole('button',{name:'Edit',exact:true}).click();await dialog.waitFor();await dialog.locator(`[name="${key}"]`).fill('Stale form overwrite');
 const concurrentTitle=data[key]+' concurrent';await request(admin,'/api/grc','PATCH',{id:created.id,expectedUpdatedAt:found.updated_at,data:{...JSON.parse(found.data_json),[key]:concurrentTitle}});
 const conflict=page.waitForResponse(r=>r.url().endsWith('/api/grc')&&r.request().method()==='PATCH');await dialog.locator('.form-actions .primary').click();assert.equal((await conflict).status(),409);await dialog.waitFor({state:'hidden'});await expect(row).toContainText(concurrentTitle);assert.equal(JSON.parse((await request(admin,'/api/grc')).rows.find(x=>x.id===created.id).data_json)[key],concurrentTitle);
 const beforeDelete=(await request(admin,'/api/grc')).rows.find(x=>x.id===created.id),latestTitle=concurrentTitle+' delete protected';
 await request(admin,'/api/grc','PATCH',{id:created.id,expectedUpdatedAt:beforeDelete.updated_at,data:{...JSON.parse(beforeDelete.data_json),[key]:latestTitle}});
 page.once('dialog',d=>d.accept());const staleDelete=page.waitForResponse(r=>r.url().includes('/api/grc?id=')&&r.request().method()==='DELETE');await row.getByRole('button',{name:'Delete',exact:true}).click();assert.equal((await staleDelete).status(),409);await expect(row).toContainText(latestTitle);assert.ok((await request(admin,'/api/grc')).rows.some(x=>x.id===created.id));
 await page.screenshot({path:`${out}/ui-${moduleName.replaceAll(' ','-')}.png`});page.once('dialog',d=>d.accept());const del=page.waitForResponse(r=>r.url().includes('/api/grc?id=')&&r.request().method()==='DELETE').catch(()=>null);await row.getByRole('button',{name:'Delete',exact:true}).click();assert.equal((await del).status(),200);assert.ok(!(await request(admin,'/api/grc')).rows.some(x=>x.id===created.id));
});
await check('Dashboard audit deadlines: today remains current, yesterday overdue, closed excluded',async()=>{
 const seed=seedRows.find(x=>x.module==='Denetim Yönetimi');assert.ok(seed);
 const data={...JSON.parse(seed.data_json),auditName:'QA deadline regression',requirementTitle:'QA deadline regression',dueDate:today,status:'Devam Ediyor'};
 Object.assign(data,{biaRef:'',controlRef:seedRows.find(r=>r.module==='Kontroller').id,requirementRef:seedRows.find(r=>r.module==='Uyum').id,riskRef:seedRows.find(r=>r.module==='Risk Assessment').id,evidenceRef:seedRows.find(r=>r.module==='Kanıtlar').id});
 async function count(expected){const loaded=page.waitForResponse(r=>r.url().endsWith('/api/grc')&&r.request().method()==='GET');await reset();await (await loaded).finished();await open('Dashboard');const details=page.locator('.report-details');await details.locator(':scope>summary').click();const metric=details.locator('.executive-attention-band button').filter({hasText:'Overdue audit requirements'}).locator('b,strong').first();await expect(metric).toHaveText(String(expected));return Number(await metric.innerText())}
 // The shell can render before React applies the completed /api/grc response.
 // Derive the baseline from the persisted rows and wait for that value, never capture the transient zero.
 const auditRows=(await request(admin,'/api/grc')).rows.filter(row=>row.module==='Denetim Yönetimi');
 const closed=new Set(['kapalı','kapatıldı','tamamlandı','onaylandı','closed','completed','resolved','accepted','kabul edildi']);
 const baseline=auditRows.filter(row=>{const d=JSON.parse(row.data_json),due=String(d.dueDate||d.targetDate||d.endDate||'').trim();return due&&!closed.has(String(d.status||'').normalize('NFKC').trim().toLocaleLowerCase('tr-TR'))&&(/^\d{4}-\d{2}-\d{2}$/.test(due)?due<today:Date.parse(due)<Date.now())}).length;
 await count(baseline);const created=await request(admin,'/api/grc','POST',{module:'Denetim Yönetimi',data},201);
 try {
  assert.equal(await count(baseline),baseline,'Today is not overdue');
  data.dueDate=future(-1);await request(admin,'/api/grc','PATCH',{id:created.id,data});assert.equal(await count(baseline+1),baseline+1,'Yesterday is overdue');
  data.status='Tamamlandı';await request(admin,'/api/grc','PATCH',{id:created.id,data});assert.equal(await count(baseline),baseline,'Completed requirements are excluded');
 } finally {await request(admin,`/api/grc?id=${created.id}`,'DELETE')}
});
await check('Evidence Library UI upload, file integrity, edit and delete',async()=>{
  const ctlResponse=await admin.request.post(base+'/api/grc',{headers:{origin:base},data:{module:'Kontroller',data:{controlTitle:'QA upload control',owner:'QA',frequency:'Aylık',implementation:'Kısmi',status:'Taslak'}}});
  assert.equal(ctlResponse.status(),201);const uploadControl=await ctlResponse.json();
 await reset();await open('Evidence Library');await page.locator('.actions .primary').click();const dialog=page.locator('.modal[role=dialog]');await dialog.waitFor();
 const bytes=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64');
 await dialog.locator('input[type=file]').setInputFiles({name:'qa-evidence.png',mimeType:'image/png',buffer:bytes});
   for(const [label,query] of [['Owner','qa-admin@fornost.test'],['Related controls',uploadControl.code]]){
    await dialog.getByRole('combobox',{name:label,exact:true}).fill(query);
    await dialog.getByRole('listbox',{name:label,exact:true}).getByRole('option').filter({hasText:query}).first().click();
  }
  await dialog.locator('[name=evidenceTitle]').fill('QA uploaded evidence');
  await dialog.locator('[name=period]').fill('2026-Q4');
 await checkPendingRecordForm(dialog,'/api/evidence');assert.equal(await dialog.locator('input[type=file]').evaluate(input=>input.files.length),1);
 const response=page.waitForResponse(r=>r.url().endsWith('/api/evidence')&&r.request().method()==='POST').catch(()=>null);await dialog.locator('.form-actions .primary').click();const r=await response;assert.equal(r.status(),201,await r.text());const created=await r.json();assert.match(created.contentSha256,/^[a-f0-9]{64}$/);await dialog.waitFor({state:'hidden'});
 const saved=(await request(admin,'/api/grc')).rows.find(x=>x.id===created.id),data=JSON.parse(saved.data_json);const downloaded=await admin.request.get(`${base}/api/evidence?key=${encodeURIComponent(data.fileKey)}`);assert.equal(downloaded.status(),200);assert.deepEqual(await downloaded.body(),bytes);
 const row=page.locator('tr').filter({has:page.getByRole('button',{name:saved.record_code,exact:true})});await row.getByRole('button',{name:'Edit',exact:true}).click();await dialog.locator('[name=evidenceTitle]').fill('QA evidence updated');const update=page.waitForResponse(r=>r.url().endsWith('/api/grc')&&r.request().method()==='PATCH').catch(()=>null);await dialog.locator('.form-actions .primary').click();assert.equal((await update).status(),200);await dialog.waitFor({state:'hidden'});await page.screenshot({path:`${out}/evidence-uploaded.png`});
 page.once('dialog',d=>d.accept());const deletion=page.waitForResponse(r=>r.url().includes('/api/grc?id=')&&r.request().method()==='DELETE').catch(()=>null);await row.getByRole('button',{name:'Delete',exact:true}).click();assert.equal((await deletion).status(),200);assert.ok(!(await request(admin,'/api/grc')).rows.some(x=>x.id===created.id));
});

await check('Continuity UI form, layout, modal, maker-checker, exercise breach and gap closure',async()=>{
 await reset();await open('Business Continuity & Resilience');await page.locator('.continuity-page').waitFor();assert.equal(await page.locator('nav.continuity-tabs').count(),0);assert.ok((await page.locator('.continuity-tabs').boundingBox()).height<100);
 await page.locator('.continuity-hero').getByRole('button',{name:'New Plan'}).click();let dialog=page.locator('dialog.continuity-overlay');await dialog.waitFor();const bounds=await dialog.boundingBox();assert.ok(bounds.x>250&&bounds.y>=20,'Continuity dialog is centered with viewport margins');await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});await page.locator('.continuity-hero').getByRole('button',{name:'New Plan'}).click();await dialog.waitFor();assert.equal(await dialog.locator('fieldset').count(),3);
 await dialog.getByRole('combobox',{name:'BIA reference'}).fill('BIA-999999999');
 await expect(dialog.getByRole('listbox',{name:'BIA reference'}).getByRole('option')).toHaveCount(0);
 await chooseContinuityRecord(dialog,'BIA reference','BIA-001');await chooseContinuityRecord(dialog,'Independent reviewer',reviewer);await chooseContinuityRecord(dialog,'Crisis lead','qa-lead@fornost.test');
 for(const [name,value] of Object.entries({name:'QA Payment recovery plan',process:'Payment processing',rtoHours:'4',rpoHours:'1',mtpdHours:'24',dependencies:'Identity, network and database services',recoveryStrategy:'Recover in the secondary region and validate the restored data.',communicationPlan:'Notify crisis owners and affected customers.'}))await dialog.locator(`[name=${name}]`).fill(value);
 await dialog.locator('[name=rpoHours]').fill('5');await expect(dialog.getByRole('button',{name:'Create draft plan'})).toBeDisabled();await expect(dialog.getByRole('alert')).toContainText('RPO cannot exceed RTO');
 await dialog.locator('[name=rpoHours]').fill('1');
 await page.screenshot({path:`${out}/continuity-form.png`});
 const response=page.waitForResponse(r=>r.url().endsWith('/api/continuity')&&r.request().method()==='POST').catch(()=>null);await dialog.getByRole('button',{name:'Create draft plan'}).click();const r=await response;assert.equal(r.status(),201,await r.text());const {id}=await r.json();await dialog.waitFor({state:'hidden'});
 await request(checker,'/api/continuity','POST',{action:'approve-plan',planId:id,...evidence,confirmation:'PLANI ONAYLA'},409);
 const draftPlan=(await request(admin,'/api/continuity')).plans.find(p=>p.id===id);await request(admin,'/api/continuity','POST',{action:'submit-plan',planId:id,expectedUpdatedAt:draftPlan.updatedAt,note:'Submit the prepared recovery plan for independent review.',confirmation:'PLANI İNCELEMEYE GÖNDER'});
 await request(admin,'/api/continuity','POST',{action:'approve-plan',planId:id,...evidence,confirmation:'PLANI ONAYLA'},403);
 await request(checker,'/api/continuity','POST',{action:'approve-plan',planId:id,...evidence,confirmation:'PLANI ONAYLA'});await request(admin,'/api/continuity','POST',{action:'activate-plan',planId:id,...evidence,confirmation:'PLANI ETKİNLEŞTİR'});
 await request(admin,'/api/continuity','POST',{action:'schedule-exercise',planId:id,type:'tabletop',scheduledDate:today,scenario:'Simulate regional outage and recover the critical payment process.',facilitator:owner},201);
 let state=await request(admin,'/api/continuity'),ex=state.exercises.find(x=>x.planId===id);assert.ok(ex);
 await request(admin,'/api/continuity','POST',{action:'complete-exercise',exerciseId:ex.id,outcome:'partial',actualRecoveryHours:6,actualDataLossHours:2,observations:'Manual recovery exceeded both approved recovery targets.',rootCause:'Secondary automation coverage was incomplete.',...evidence});
 state=await request(admin,'/api/continuity');const gap=state.gaps.find(x=>x.planId===id);assert.ok(gap);assert.equal(state.exercises.find(x=>x.id===ex.id).rtoBreached,true);
 await request(admin,'/api/continuity','POST',{action:'retire-plan',planId:id,...evidence,confirmation:'PLANI YÜRÜRLÜKTEN KALDIR'},409);
 await request(checker,'/api/continuity','POST',{action:'close-gap',gapId:gap.id,...evidence,confirmation:'AÇIĞI KAPAT'},409);
 await reset();await open('Business Continuity & Resilience');await page.locator('.continuity-page').waitFor();
 await page.locator('.cpd-index button').filter({hasText:'QA Payment recovery plan'}).click();const planRow=page.locator('.cpd-file');await planRow.getByRole('button',{name:'Improvements',exact:true}).click();await page.locator('.continuity-context').waitFor();
 const selectGap=()=>page.locator('.cpd-index button').filter({hasText:gap.title}).click();await selectGap();const gapRow=page.locator('.cpd-file');await gapRow.locator('.cpd-exercise button').first().click();await expect(page.locator('.cpd-index button')).toHaveCount(1);await expect(page.locator('.cpd-file>header')).toContainText(ex.code);
 await page.locator('.continuity-tabs').getByRole('button',{name:'Improvement gaps',exact:true}).click();assert.equal(await page.locator('.continuity-context').count(),0);await selectGap();
 await gapRow.getByRole('button',{name:'Schedule verification',exact:true}).click();dialog=page.locator('dialog.continuity-overlay');await dialog.waitFor();await expect(dialog.getByLabel('Facilitator',{exact:true})).toHaveValue(owner);assert.ok((await dialog.locator('[name=scenario]').inputValue()).includes(gap.title));await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});
 await gapRow.getByRole('button',{name:'Schedule verification',exact:true}).click();await dialog.waitFor();await dialog.locator('[name=scheduledDate]').fill(today);
 const scheduled=page.waitForResponse(r=>r.url().endsWith('/api/continuity')&&r.request().method()==='POST');await dialog.getByRole('button',{name:'Schedule',exact:true}).click();assert.equal((await scheduled).status(),201);await dialog.waitFor({state:'hidden'});

 state=await request(admin,'/api/continuity');const retest=state.exercises.find(x=>x.planId===id&&x.status==='planned');assert.ok(retest);
 await request(admin,'/api/continuity','POST',{action:'complete-exercise',exerciseId:retest.id,outcome:'passed',actualRecoveryHours:2,actualDataLossHours:0,observations:'Independent recovery evidence confirms objectives were met.',...evidence});
 await request(admin,'/api/continuity','POST',{action:'close-gap',gapId:gap.id,...evidence,confirmation:'AÇIĞI KAPAT'},403);await request(checker,'/api/continuity','POST',{action:'close-gap',gapId:gap.id,retestExerciseId:retest.id,...evidence,confirmation:'AÇIĞI KAPAT'});state=await request(admin,'/api/continuity');assert.equal(state.gaps.find(x=>x.id===gap.id).retestExerciseId,retest.id);
 await request(admin,'/api/continuity','POST',{action:'schedule-exercise',planId:id,type:'tabletop',scheduledDate:future(30),scenario:'Validate the replacement recovery exercise scheduling workflow.',facilitator:owner},201);
 state=await request(admin,'/api/continuity');const pending=state.exercises.find(x=>x.planId===id&&x.status==='planned');assert.ok(pending);
 await request(admin,'/api/continuity','POST',{action:'retire-plan',planId:id,...evidence,confirmation:'PLANI YÜRÜRLÜKTEN KALDIR'},409);
 await request(admin,'/api/continuity','POST',{action:'reschedule-exercise',exerciseId:pending.id,scheduledDate:future(60),note:'Recovery team availability changed.',confirmation:'TATBİKATI YENİDEN PLANLA'});
 state=await request(admin,'/api/continuity');assert.equal(state.exercises.find(x=>x.id===pending.id).scheduledDate,future(60));
 await request(admin,'/api/continuity','POST',{action:'cancel-exercise',exerciseId:pending.id,note:'Exercise replaced by the next approved program.',confirmation:'TATBİKATI İPTAL ET'});
 await request(admin,'/api/continuity','POST',{action:'cancel-exercise',exerciseId:pending.id,note:'Exercise replaced by the next approved program.',confirmation:'TATBİKATI İPTAL ET'},409);
 state=await request(admin,'/api/continuity');assert.equal(state.exercises.find(x=>x.id===pending.id).status,'cancelled');
 await reset();await open('Business Continuity & Resilience');for(const theme of ['dark','light']){if(await page.locator('html').getAttribute('data-theme')!==theme)await page.locator('.theme-toggle:visible').click();for(const tab of ['Plans','Exercises','Improvement gaps']){await page.locator('.continuity-tabs').getByRole('button',{name:tab,exact:true}).click();await page.screenshot({path:`${out}/continuity-${theme}-${tab.replaceAll(' ','-')}.png`});}}
 await page.setViewportSize({width:390,height:844});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)<=4);await page.screenshot({path:`${out}/continuity-mobile.png`});await page.setViewportSize({width:1536,height:960});
 await request(admin,'/api/continuity','POST',{action:'retire-plan',planId:id,...evidence,confirmation:'PLANI YÜRÜRLÜKTEN KALDIR'});state=await request(admin,'/api/continuity');assert.equal(state.plans.find(x=>x.id===id).status,'retired');assert.equal(state.gaps.find(x=>x.id===gap.id).status,'closed');
});
await check('Risk appetite and KRI: approval, threshold breach, remediation, independent closure, retirement',async()=>{
 const {id}=await request(admin,'/api/risk-appetite','POST',{action:'save-appetite',code:`QA-${Date.now()}`,category:'cyber',statement:'Critical vulnerabilities must remain within approved thresholds.',kriName:'Critical vulnerability count',metricUnit:'count',direction:'upper',appetiteTarget:1,warningThreshold:3,breachThreshold:5,owner,reviewer,frequencyDays:30,validFrom:today,validUntil:future(365)});
 const act=(ctx,operation,confirmation,extra={})=>request(ctx,'/api/risk-appetite','POST',{action:'appetite-action',appetiteId:id,operation,confirmation,...evidence,...extra});
 await act(admin,'submit','RİSK İŞTAHINI İNCELEMEYE GÖNDER');await request(admin,'/api/risk-appetite','POST',{action:'appetite-action',appetiteId:id,operation:'approve',confirmation:'RİSK İŞTAHINI ONAYLA',...evidence},403);await act(checker,'approve','RİSK İŞTAHINI ONAYLA');
 const m=await request(admin,'/api/risk-appetite','POST',{action:'record-measurement',appetiteId:id,periodStart:today,periodEnd:today,value:7,sourceRef:'QA-source',...evidence});assert.equal(m.band,'red');assert.ok(m.breachId);
 await request(admin,'/api/risk-appetite','POST',{action:'plan-breach',breachId:m.breachId,responseOwner:owner,responsePlan:'Remediate critical vulnerabilities and remeasure the production scope.',dueDate:future(7)});
 for(const [ctx,operation,confirmation] of [[admin,'submit-breach','İHLALİ DOĞRULAMAYA GÖNDER'],[checker,'close-breach','İHLALİ KAPAT']])await request(ctx,'/api/risk-appetite','POST',{action:'breach-action',breachId:m.breachId,operation,confirmation,...evidence});await act(checker,'retire','RİSK İŞTAHINI YÜRÜRLÜKTEN KALDIR');
});
await check('Policy lifecycle: draft, version, independent approval, publish and retire',async()=>{
 const {id}=await request(admin,'/api/policy-lifecycle','POST',{action:'save-policy',code:`QA-${Date.now()}`,title:'QA Information Security Policy',category:'security',classification:'internal',owner,reviewer,audience:'All employees',reviewFrequencyDays:365});
 const before=await request(admin,'/api/policy-lifecycle');
 for(const field of ['controlRefs','riskRefs']){const rejected=await request(admin,'/api/policy-lifecycle','POST',{action:'create-version',policyId:id,summary:'QA rejected policy mapping must leave no draft',content:'This policy defines mandatory governance obligations and independent control review for every production system.',effectiveDate:today,[field]:['AST-999999999']},422);assert.equal(rejected.code,'REFERENCE_UNAVAILABLE');}
 const after=await request(admin,'/api/policy-lifecycle');assert.equal(after.versions.length,before.versions.length);assert.equal(after.documents.find(p=>p.id===id).updatedAt,before.documents.find(p=>p.id===id).updatedAt);
 const version=await request(admin,'/api/policy-lifecycle','POST',{action:'create-version',policyId:id,summary:'QA annual policy review and control mapping',content:'This policy defines mandatory information security governance, accountability, monitoring, exceptions and annual review requirements for the organization.',effectiveDate:today,controlRefs:['ISO27001-A.5.1'],regulationRefs:[],riskRefs:['RSK-001']});
 for(const [ctx,operation,confirmation] of [[admin,'submit','İNCELEMEYE GÖNDER'],[checker,'approve','POLİTİKAYI ONAYLA'],[checker,'publish','POLİTİKAYI YAYINLA']])await request(ctx,'/api/policy-lifecycle','POST',{action:'version-action',versionId:version.id,operation,confirmation,...evidence});
 await request(checker,'/api/policy-lifecycle','POST',{action:'retire-policy',policyId:id,confirmation:'POLİTİKAYI YÜRÜRLÜKTEN KALDIR',...evidence});
});
await check('Incident lifecycle: declaration through independent close and reopen',async()=>{
 const intake={action:'create',title:'QA Production identity compromise',category:'account-compromise',severity:'critical',detectedDate:today,description:'Privileged identity showed confirmed anomalous access activity.',businessImpact:'Production services and restricted records may be affected.',owner,commander:'qa-commander@fornost.test',reviewer,assetRefs:'AST-001',riskRef:'RSK-001',biaRef:'BIA-001',dataClassification:'Restricted',personalData:false};
 const before=await request(admin,'/api/incidents');
 for(const field of ['assetRefs','riskRef','biaRef']){const rejected=await request(admin,'/api/incidents','POST',{...intake,[field]:'AST-999999999'},422);assert.equal(rejected.code,'REFERENCE_UNAVAILABLE');}
 const after=await request(admin,'/api/incidents');assert.equal(after.incidents.length,before.incidents.length);assert.equal(after.events.length,before.events.length);
 const {id}=await request(admin,'/api/incidents','POST',intake,201);
 for(const [operation,confirmation] of [['triage','OLAY TRİAJINI BAŞLAT'],['contain','OLAYI KONTROL ALTINA AL'],['eradicate','TEHDİDİ ORTADAN KALDIR'],['recover','HİZMETİ GERİ YÜKLE'],['review','OLAYI İNCELEMEYE GÖNDER'],['close','OLAYI KAPAT'],['reopen','OLAYI YENİDEN AÇ']])await request(operation==='close'?checker:admin,'/api/incidents','POST',{action:'transition',incidentId:id,operation,confirmation,...evidence,rootCause:'Compromised credentials lacked strong authentication.',lessonsLearned:'Require phishing-resistant MFA for every privileged identity.',notificationDecision:'not-required',notificationRationale:'Isolated simulation contains no actual customer or personal data.'});
});
await check('CAPA lifecycle: create, start, submit, independent verify and reopen',async()=>{
 const file=Buffer.from('Synthetic CAPA remediation evidence with independently reviewed scope.');
 const upload=await admin.request.post(base+'/api/evidence',{headers:{origin:base},multipart:{evidenceTitle:'QA CAPA versioned evidence',owner,period:today,controlRef:'A.5.18',file:{name:'capa.txt',mimeType:'text/plain',buffer:file}}});assert.equal(upload.status(),201);
 const evidenceId=(await upload.json()).id,versionId=(await request(admin,'/api/evidence/history?id='+evidenceId)).versions[0].id;
 const decisionEvidence={note:evidence.note,evidenceMode:'library',evidenceSelection:{evidenceId,versionId}},hash=createHash('sha256').update(file).digest('hex');
 const beforeIntake=await request(admin,'/api/findings');
 for(const field of ['riskRef','controlRef']){const rejected=await request(admin,'/api/findings','POST',{action:'create',sourceType:'audit',sourceRef:'AUD-QA-001',sourceTitle:'QA audit',findingType:'nonconformity',title:'QA rejected mapping',description:'Privileged review does not cover every production administrator.',severity:'high',owner,reviewer,rootCause:'Ownership changes were not reconciled.',correctiveAction:'Complete missing review population and remove unjustified access.',preventiveAction:'Automate population reconciliation and require owner attestation.',dueDate:future(7),[field]:'AST-999999999'},422);assert.equal(rejected.code,'REFERENCE_UNAVAILABLE');}
 const after=await request(admin,'/api/findings');assert.equal(after.findings.length,beforeIntake.findings.length);assert.equal(after.events.length,beforeIntake.events.length);
 const {id}=await request(admin,'/api/findings','POST',{action:'create',sourceType:'audit',sourceRef:'AUD-QA-001',sourceTitle:'QA audit',findingType:'nonconformity',title:'QA access review incomplete',description:'Quarterly privileged access evidence does not cover all production administrators.',severity:'high',owner,reviewer,rootCause:'Ownership changes were not reflected in the review workflow.',correctiveAction:'Complete missing review population and remove unjustified access.',preventiveAction:'Automate population reconciliation and require owner attestation.',dueDate:future(7),riskRef:'RSK-001',controlRef:'A.5.18'},201);
 await request(admin,'/api/findings','POST',{action:'transition',findingId:id,operation:'start',confirmation:'CAPA AKSİYONUNU BAŞLAT',expectedUpdatedAt:'2000-01-01T00:00:00.000Z',...evidence},409);
 const before=(await request(admin,`/api/findings/history?findingId=${encodeURIComponent(id)}`)).events;assert.equal(before.length,1,'Stale UI decision must not append an audit event');
 for(const [operation,confirmation] of [['start','CAPA AKSİYONUNU BAŞLAT'],['submit','CAPA DOĞRULAMAYA GÖNDER'],['verify','BULGUYU KAPAT'],['reopen','BULGUYU YENİDEN AÇ']]){
  const ctx=operation==='verify'?checker:admin;
  const context=await request(ctx,'/api/findings?view=decision&findingId='+id);
  await request(ctx,'/api/findings','POST',{action:'transition',findingId:id,operation,confirmation,decisionMode:'reviewed',expectedRevision:context.revision,expectedUpdatedAt:context.record.updated_at,...(['submit','verify'].includes(operation)?decisionEvidence:{note:evidence.note})});
 }
 const history=await request(viewer,`/api/findings/history?findingId=${encodeURIComponent(id)}`);assert.equal(history.events.length,5);assert.equal(history.next,null);assert.ok(history.events.every(event=>event.findingId===id));assert.equal(history.events.find(event=>event.action==='verify').evidenceSha256,hash);
 const searched=await request(viewer,'/api/findings?view=register&q='+encodeURIComponent('QA access review incomplete')+'&page=999&lang=en');assert.ok(searched.findings.some(finding=>finding.id===id));assert.equal(searched.pagination.page,searched.pagination.pages);
 await request(viewer,'/api/findings?view=register&page=0','GET',undefined,400);
 await request(viewer,'/api/findings/history?findingId=missing','GET',undefined,404);
 await request(viewer,`/api/findings/history?findingId=${encodeURIComponent(id)}&after=broken`,'GET',undefined,400);
});
await check('Audit portfolio: template creation, duplicate protection, archive/delete and requirement cleanup',async()=>{
 const body={name:`QA ISO audit ${Date.now()}`,template:'ISO/IEC 27001:2022',auditType:'İç Denetim',auditor:reviewer,auditOwner:owner};
 const created=await request(admin,'/api/audits','POST',body,201);assert.ok(created.insertedRequirements>0);await request(admin,'/api/audits','POST',body,409);await request(viewer,'/api/audits','POST',{...body,name:'QA denied'},403);
 assert.ok((await request(admin,'/api/audits')).audits.some(x=>x.id===created.id));await request(editor,`/api/audits?id=${created.id}`,'DELETE',undefined,403);const removed=await request(admin,`/api/audits?id=${created.id}`,'DELETE');assert.equal(removed.deletedRequirements,created.insertedRequirements);assert.ok(!(await request(admin,'/api/grc')).rows.some(x=>JSON.parse(x.data_json).auditName===body.name));
});
await check('AI governance: model draft CRUD, risk scoring and role boundaries',async()=>{
 const model={systemName:'QA governed assistant',modelName:'QA Model',vendor:'Internal',purpose:'Isolated quality assurance model inventory fixture.',owner,deployment:'Local',region:'EU',dataClassification:'Internal',autonomy:'Human-reviewed',affectedUsers:10,impact:2,likelihood:2,dataSensitivity:2,autonomyRisk:1,controlMaturity:4,controls:'Human review, access controls and audit logging.',reviewDate:future(90)};
 const {id}=await request(admin,'/api/ai/models','POST',model,201);await request(admin,'/api/ai/models','PUT',{...model,id,expectedUpdatedAt:(await request(admin,'/api/ai/models')).models.find(x=>x.id===id).updatedAt,systemName:'QA updated assistant'});assert.equal((await request(admin,'/api/ai/models')).models.find(x=>x.id===id).systemName,'QA updated assistant');await request(editor,'/api/ai/models','POST',model,403);await request(admin,'/api/ai/models','DELETE',{id,confirmation:'incorrect'},400);await request(admin,'/api/ai/models','DELETE',{id,expectedUpdatedAt:(await request(admin,'/api/ai/models')).models.find(x=>x.id===id).updatedAt,confirmation:'SİL'});assert.ok(!(await request(admin,'/api/ai/models')).models.some(x=>x.id===id));
});

await check('Master data: add, duplicate validation, delete and role restrictions',async()=>{
 const {catalogs}=await request(admin,'/api/catalogs'),catalog=Object.keys(catalogs)[0],value='QA isolated catalog';
 await request(admin,'/api/catalogs','POST',{catalog,value},201);await request(admin,'/api/catalogs','POST',{catalog,value},409);assert.ok((await request(viewer,'/api/catalogs')).catalogs[catalog].includes(value));await request(editor,'/api/catalogs','POST',{catalog,value:'QA denied'},403);await request(admin,`/api/catalogs?catalog=${encodeURIComponent(catalog)}&value=${encodeURIComponent(value)}`,'DELETE');assert.ok(!(await request(admin,'/api/catalogs')).catalogs[catalog].includes(value));
});
await check('Vendor governance: onboarding, assessment, independent approval and offboarding',async()=>{
 const controls=Object.fromEntries(['securityProgram','accessControl','encryption','logging','vulnerabilityManagement','incidentNotification','bcdr','subprocessorGovernance','dataDeletion','auditRights','dataPortability','dpa'].map(x=>[x,true]));
 const {vendorId,assessmentId}=await request(admin,'/api/third-party-risk','POST',{action:'save-vendor',name:'QA Cloud Provider',service:'Identity platform',legalEntity:'QA Provider Ltd',category:'SaaS',criticality:'critical',dataClassification:'confidential',dataAccess:'Employee identity metadata',hostingLocation:'EU',businessOwner:'qa-business@fornost.test',riskOwner:owner,reviewer,contact:'qa-contact@fornost.test',contractEnd:future(365),nextReview:future(90),exitPlan:'Export records, verify deletion and migrate to an approved alternative.',impact:4,likelihood:3,controlMaturity:5,treatmentPlan:'Maintain continuous assurance and annual independent review.',...controls},201);
 const receipt=await admin.request.post(base+'/api/evidence',{headers:{origin:base},multipart:{evidenceTitle:'QA supplier data return receipt',owner,period:today,controlRef:'A.5.19',file:{name:'return.txt',mimeType:'text/plain',buffer:Buffer.from('Synthetic QA return certificate')}}});
 assert.equal(receipt.status(),201);const evidenceId=(await receipt.json()).id,versionId=(await request(admin,'/api/evidence/history?id='+evidenceId)).versions[0].id;
 const choice={evidenceMode:'library',evidenceSelection:{evidenceId,versionId}};
 for(const [ctx,operation,confirmation] of [[admin,'submit','İNCELEMEYE GÖNDER'],[checker,'approve','TEDARİKÇİYİ ONAYLA']]){
 const revision=(await request(ctx,'/api/third-party-risk')).assessments.find(a=>a.id===assessmentId).updatedAt;
 await request(ctx,'/api/third-party-risk','POST',{action:'assessment-action',assessmentId,operation,confirmation,expectedRevision:revision,note:evidence.note,...choice});}
 await request(checker,'/api/third-party-risk','POST',{action:'offboard',vendorId,expectedRevision:await prepareQaSupplierExit(request,admin,vendorId,choice),confirmation:'TEDARİKÇİYİ KAPAT'});
});
await check('Regulatory changes: source, intake, impact, action, independent verification and closure',async()=>{
 const source=await request(admin,'/api/regulatory-intelligence','POST',{action:'save-source',name:'QA Official Source',authority:'QA Regulator',jurisdiction:'Türkiye',sourceType:'regulator',owner,reviewFrequencyDays:30,url:'https://example.com/regulations'},201);
 const change=await request(admin,'/api/regulatory-intelligence','POST',{action:'create-change',sourceId:source.id,externalRef:`QA-${Date.now()}`,title:'QA material regulatory amendment',summary:'A detailed summary describing a material control and governance change.',publishedDate:today,effectiveDate:future(30),severity:'high',changeType:'amendment',owner,reviewer},201);
 const beforeImpact=await request(admin,'/api/regulatory-intelligence');
 for(const targetType of ['control','risk','asset','vendor','process','audit','evidence']){const rejected=await request(admin,'/api/regulatory-intelligence','POST',{action:'add-impact',changeId:change.id,targetType,targetRef:'AST-999999999',targetTitle:'Missing target',impactLevel:'high',requiredAction:'Review and correct the affected operating procedure.',actionOwner:owner,dueDate:future(14)},422);assert.equal(rejected.code,'REFERENCE_UNAVAILABLE');}
 const afterImpact=await request(admin,'/api/regulatory-intelligence');assert.equal(afterImpact.impacts.length,beforeImpact.impacts.length);assert.deepEqual(afterImpact.changes.find(c=>c.id===change.id),beforeImpact.changes.find(c=>c.id===change.id));
 const impact=await request(admin,'/api/regulatory-intelligence','POST',{action:'add-impact',changeId:change.id,targetType:'control',targetRef:'A.5.18',targetTitle:'Access review control',impactLevel:'high',requiredAction:'Update control design and operating procedures for the new obligation.',actionOwner:owner,dueDate:future(14)},201);
 for(const [ctx,operation,confirmation] of [[admin,'start','AKSİYONU BAŞLAT'],[admin,'submit','DOĞRULAMAYA GÖNDER'],[checker,'verify','ETKİYİ DOĞRULA']])await request(ctx,'/api/regulatory-intelligence','POST',{action:'impact-action',impactId:impact.id,operation,confirmation,...evidence});
 const closed=await request(checker,'/api/regulatory-intelligence','POST',{action:'change-action',changeId:change.id,operation:'close',confirmation:'DEĞİŞİKLİĞİ KAPAT',...evidence});assert.equal(closed.status,'closed');
 await request(checker,'/api/regulatory-intelligence','POST',{action:'change-action',changeId:change.id,operation:'close',confirmation:'DEĞİŞİKLİĞİ KAPAT',...evidence},409);
 const reopened=await request(checker,'/api/regulatory-intelligence','POST',{action:'change-action',changeId:change.id,operation:'reopen',confirmation:'DEĞİŞİKLİĞİ YENİDEN AÇ',...evidence});assert.equal(reopened.status,'verification');
 await request(checker,'/api/regulatory-intelligence','POST',{action:'change-action',changeId:change.id,operation:'reopen',confirmation:'DEĞİŞİKLİĞİ YENİDEN AÇ',...evidence},409);
 await request(checker,'/api/regulatory-intelligence','POST',{action:'impact-action',impactId:impact.id,operation:'reopen',confirmation:'ETKİYİ YENİDEN AÇ',...evidence});
 await request(checker,'/api/regulatory-intelligence','POST',{action:'change-action',changeId:change.id,operation:'close',confirmation:'DEĞİŞİKLİĞİ KAPAT',...evidence},409);
 for(const [ctx,operation,confirmation] of [[admin,'submit','DOĞRULAMAYA GÖNDER'],[checker,'verify','ETKİYİ DOĞRULA']])await request(ctx,'/api/regulatory-intelligence','POST',{action:'impact-action',impactId:impact.id,operation,confirmation,...evidence});
 await request(checker,'/api/regulatory-intelligence','POST',{action:'change-action',changeId:change.id,operation:'close',confirmation:'DEĞİŞİKLİĞİ KAPAT',...evidence});
});
await check('Evidence automation: source creation, edit, rule creation and disable (no external collection)',async()=>{
 const source={action:'save-source',name:'QA isolated evidence source',vendor:'Generic REST',category:'Security',driver:'rest-json',baseUrl:'https://example.com',path:'/qa',authType:'none'};
 const {sourceId}=await request(admin,'/api/evidence-automation','POST',source);await request(admin,'/api/evidence-automation','POST',{...source,sourceId,name:'QA updated evidence source'});
 const {ruleId}=await request(admin,'/api/evidence-automation','POST',{reviewer,action:'save-rule',name:'QA evidence policy',sourceId,controlRefs:'A.5.18',jsonPath:'status',operator:'exists',expected:'',schedule:'monthly',freshnessHours:24,failureThreshold:1,remediationDueDays:7,autoFinding:false,remediationOwner:owner});assert.ok(ruleId);await request(admin,'/api/evidence-automation','POST',{action:'toggle-rule',ruleId,enabled:false});
});

await check('Native source persistence: validation, credential rotation, redaction and role boundaries',async()=>{
 const guid='11111111-1111-4111-8111-111111111111';
 const source={action:'save-source',name:'QA native Graph',providerId:'microsoft-graph',dataset:'secure-scores',providerConfig:{tenantId:guid,clientId:guid,clientSecret:crypto.randomUUID()},credentials:{clientSecret:'ISOLATED_QA_'+crypto.randomUUID()}};
 await request(viewer,'/api/evidence-automation','POST',source,403);await request(editor,'/api/evidence-automation','POST',source,403);
 await request(admin,'/api/evidence-automation','POST',{...source,providerConfig:{tenantId:'common',clientId:guid}},400);
 await request(admin,'/api/evidence-automation','POST',{...source,credentials:{}},400);
 const {sourceId}=await request(admin,'/api/evidence-automation','POST',source);
 const updated=await request(admin,'/api/evidence-automation','POST',{...source,sourceId,dataset:'score-controls',credentials:{}});assert.equal(updated.sourceId,sourceId);
 await request(admin,'/api/evidence-automation','POST',{...source,sourceId,providerConfig:{tenantId:guid,clientId:'22222222-2222-4222-8222-222222222222'},credentials:{}},400);
 await request(admin,'/api/evidence-automation','POST',{...source,sourceId,credentials:{clientSecret:'ISOLATED_QA_'+crypto.randomUUID()}});
 const state=await request(viewer,'/api/evidence-automation'),saved=state.sources.find(x=>x.id===sourceId);assert.equal(saved.hasSecret,true);assert.equal(saved.driver,'provider-v1');assert.equal(saved.config.baseUrl,'https://graph.microsoft.com/v1.0/security/secureScores');
 assert.ok(!JSON.stringify(state).includes('ISOLATED_QA'));assert.equal(saved.config.clientSecret,undefined);assert.equal(saved.secret_ciphertext,undefined);
});
await check('Product-specific connector forms: fields, permissions, secret reset and responsive themes',async()=>{
 await reset();await open('Evidence Automation');await page.locator('.ea-tabs').getByRole('button',{name:'Connector Catalog',exact:true}).click();
 const dialog=page.locator('.ea-modal[role=dialog]');
 for(const theme of ['light','dark']){
  if(await page.locator('html').getAttribute('data-theme')!==theme)await page.locator('.theme-toggle:visible').click();
  await page.locator('.ea-catalog button').filter({hasText:'Microsoft 365 / Graph'}).click();
  await expect(dialog.getByLabel('Directory (Tenant) ID',{exact:true})).toBeVisible();await expect(dialog.getByLabel('Application (Client) ID',{exact:true})).toBeVisible();await expect(dialog.getByLabel('HTTPS JSON URL',{exact:true})).toHaveCount(0);
  await expect(dialog.locator('.connector-guide code').first()).toHaveText('SecurityEvents.Read.All');
  await dialog.getByLabel('Client secret VALUE',{exact:true}).fill('QA_SECRET_RESET_ONLY');
  for(const width of [1536,390]){await page.setViewportSize({width,height:960});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)<=4);await page.screenshot({path:`${out}/connector-graph-${theme}-${width}.png`});}
  await dialog.getByRole('button',{name:'Cancel',exact:true}).click();await page.setViewportSize({width:1536,height:960});
 }
 await page.locator('.ea-catalog button').filter({hasText:'Microsoft 365 / Graph'}).click();await expect(dialog.getByLabel('Client secret VALUE',{exact:true})).toHaveValue('');
 for(const [id,field,permission] of [['intune','Directory (Tenant) ID','DeviceManagementManagedDevices.Read.All'],['sentinel','Log Analytics workspace','Microsoft Sentinel Reader'],['tenable','Access key','CAN VIEW'],['okta','Okta org URL','Read-only admin'],['sonarqube','Project key','Browse project']]){
  await dialog.getByLabel('Product',{exact:true}).selectOption(id);await expect(dialog.getByLabel(field,{exact:true})).toBeVisible();await expect(dialog.locator('.connector-guide code').first()).toContainText(permission);
 }
 await dialog.getByLabel('Product',{exact:true}).selectOption('tenable');await expect(dialog.locator('input[type=password]')).toHaveCount(2);await page.screenshot({path:`${out}/connector-tenable-dark.png`});
 await dialog.getByRole('button',{name:'Cancel',exact:true}).click();
 await page.getByRole('textbox',{name:'Search connectors',exact:true}).fill('AWS');await page.locator('.ea-catalog button').filter({hasText:'AWS'}).click();await expect(dialog).toContainText('There is no native driver');await dialog.getByRole('button',{name:'Close',exact:true}).click();
 await page.getByRole('textbox',{name:'Search connectors',exact:true}).fill('');
});

await check('Guided connector setup uses the same provider fields and resets credentials',async()=>{
 await reset();await open('Evidence Automation');const openSetup=async()=>{const add=page.getByRole('button',{name:'+ Add source',exact:true});await expect(page.locator('.ew-panes')).toBeVisible();if(await add.isVisible())await add.click();await page.getByRole('button',{name:/Configure connection/}).click();};await openSetup();const wizard=page.locator('.cow-shell');
 await expect(wizard.getByLabel('Directory (Tenant) ID',{exact:true})).toBeVisible();await expect(wizard.getByLabel('HTTPS JSON URL',{exact:true})).toHaveCount(0);
 await wizard.getByLabel('Client secret VALUE',{exact:true}).fill('QA_WIZARD_RESET_ONLY');await wizard.getByRole('button',{name:'Close / Back to sources',exact:true}).click();await openSetup();await expect(wizard.getByLabel('Client secret VALUE',{exact:true})).toHaveValue('');
 await wizard.getByLabel('Connector template',{exact:true}).selectOption({label:'Microsoft Sentinel'});await expect(wizard.getByLabel('Log Analytics workspace',{exact:true})).toBeVisible();await expect(wizard).toContainText('Azure RBAC');
 await page.setViewportSize({width:390,height:960});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)<=4);await page.screenshot({path:`${out}/connector-wizard-sentinel-mobile.png`});await wizard.getByRole('button',{name:'Close / Back to sources',exact:true}).click();await page.setViewportSize({width:1536,height:960});
});

await check('Read routes, invalid writes, exports and Viewer write boundaries',async()=>{
 for(const route of ['continuity','risk-appetite','policy-lifecycle','incidents','findings']){await request(viewer,`/api/${route}`);await request(viewer,`/api/${route}`,'POST',{action:'invalid'},403);await request(admin,`/api/${route}`,'POST',{action:'invalid'},400);const csv=await request(admin,`/api/${route}?format=csv`);assert.equal(typeof csv,'string');}
});
await check('Connected GRC opens exact core records and clears contextual filters',async()=>{
 for(const moduleName of ['Risk Assessment','BIA','Varlık Envanteri','Uyum','Kontroller','Kanıtlar','Denetim Yönetimi']){
  const seed=seedRows.find(x=>x.module===moduleName),code=seed.record_code;
  await reset();await open('Connected GRC Map');await page.locator('#connected-grc-workbench').getByRole('combobox',{name:'Module',exact:true}).selectOption(moduleName);await page.locator('#connected-grc-workbench').getByRole('textbox',{name:'Find record',exact:true}).fill(code);
  const entry=page.locator('#connected-grc-workbench .cgw-records>button').filter({hasText:code});await expect(entry).toHaveCount(1);await entry.click();
  await page.locator('#connected-grc-workbench').getByRole('button',{name:'Open source record',exact:true}).click();
  await expect(page.locator('.core-record-focus')).toContainText(code);
  if(moduleName==='Denetim Yönetimi'){const name=JSON.parse(seed.data_json).auditName,total=seedRows.filter(x=>x.module===moduleName&&JSON.parse(x.data_json).auditName===name).length;const requirementsTab=page.getByRole('tab',{name:'Workspace',exact:true});await expect(requirementsTab).toHaveAttribute('aria-selected','true');await expect(page.locator('.audit-work-queues button strong').first()).toHaveText(String(total));const linked=(await request(admin,'/api/audits')).audits.some(a=>a.name===name);if(!linked){await expect(page.locator('.fw-orphan-notice')).toContainText('Active audit link missing');await expect(page.locator('.audit-plan-panel,.audit-request-panel')).toHaveCount(0);await expect(page.getByRole('button',{name:'Open unassigned requirements',exact:true})).toBeVisible();}}
  await expect(page.locator('.table-card .table-wrap tbody tr')).toHaveCount(1);
  await page.locator('.table-card .table-wrap tbody tr').getByRole('button',{name:'Edit',exact:true}).click();
  await expect(page.locator('.modal[role=dialog]')).toBeVisible();await page.locator('.modal[role=dialog]').getByRole('button',{name:'Cancel',exact:true}).click();
  await page.locator('.core-record-focus').getByRole('button',{name:'Show all records',exact:true}).click();await expect(page.locator('.core-record-focus')).toHaveCount(0);
 }
});
await check('My Work: exact ownership, Today, pagination after 80, mobile due dates and CAPA navigation',async()=>{
 const seed=JSON.parse(seedRows.find(x=>x.module==='Kontroller').data_json),prefix=`QA Inbox ${Date.now()}`;
 await reset();
 const fixtures=Array.from({length:83},(_,i)=>({...seed,controlTitle:`${prefix} ${String(i).padStart(3,'0')}`,owner:i===82?`not-${owner}`:owner,status:'Aktif',dueDate:today}));
 await request(admin,'/api/grc','POST',{module:'Kontroller',rows:fixtures},201);
 try {
  await open('My Work');await page.locator('.my-work-v2').getByRole('button',{name:'Refresh',exact:true}).waitFor();await expect(page.locator('.my-work-v2').getByRole('button',{name:'Refresh',exact:true})).toBeEnabled();
  await page.getByRole('textbox',{name:'Search work',exact:true}).fill(prefix);await page.locator('.mw2-metrics').getByRole('button',{name:/^Needs attention/}).click();
  await expect(page.locator('.mw2-pagination')).toContainText('1–10 of 82');
  for(let i=0;i<8;i++)await page.locator('.mw2-pagination').getByRole('button',{name:'Next',exact:true}).click();
  await expect(page.locator('.mw2-pagination')).toContainText('81–82 of 82');await expect(page.locator('.mw2-item')).toHaveCount(2);
  await expect(page.locator('.mw2-list')).not.toContainText(`${prefix} 082`);
  await page.setViewportSize({width:390,height:844});await expect(page.locator('.mw2-item time').first()).toBeVisible();await page.screenshot({path:`${out}/my-work-mobile-due.png`});await page.setViewportSize({width:1536,height:960});
  await page.locator('.mw2-item').filter({hasText:`${prefix} 081`}).click();await expect(page.locator('.core-record-focus')).toBeVisible();await expect(page.locator('.table-card .table-wrap tbody tr')).toHaveCount(1);await expect(page.locator('.table-card .table-wrap')).toContainText(`${prefix} 081`);
  await open('My Work');await expect(page.locator('.my-work-v2').getByRole('button',{name:'Refresh',exact:true})).toBeEnabled();await page.getByRole('textbox',{name:'Search work',exact:true}).fill('QA access review incomplete');await page.locator('.mw2-filters').getByRole('button',{name:/^All/}).click();
  await expect(page.locator('.mw2-item')).toHaveCount(1);await page.locator('.mw2-item').click();await expect(page.locator('.finding-page')).toBeVisible();await expect(page.locator('.finding-table tbody tr')).toHaveCount(1);
 } finally {
  const rows=(await request(admin,'/api/grc')).rows.filter(x=>JSON.parse(x.data_json).controlTitle?.startsWith(prefix));
  for(const row of rows)await request(admin,`/api/grc?id=${row.id}`,'DELETE');
 }
});
await reset();await open('AI Governance');
await expect(page.locator('.ag-workspace .ag-nav button')).toHaveCount(5);await page.locator('.ag-links').getByRole('button',{name:'Technical model dossiers →'}).click();
const aiTabs=page.locator('.fornost-ai-tabs button'),aiNames=(await aiTabs.allTextContents()).map(n=>n.trim()),aiCount=aiNames.length;
await check('AI governance exposes its complete navigation',()=>assert.ok(aiCount>=30));
for(const theme of ['light','dark']){
 if(await page.locator('html').getAttribute('data-theme')!==theme)await page.locator('.theme-toggle:visible').click();
 for(let i=0;i<aiCount;i++)await check(`AI workspace render: ${theme} / ${i+1}`,async()=>{
  if(await page.locator('.agent-chat-nav').count())await page.locator('.agent-chat-nav').getByRole('button',{name:'More AI Workspaces',exact:true}).click();
  await revealAiWorkspace(page,aiNames[i]);await aiTabs.getByText(aiNames[i],{exact:true}).click();await page.waitForTimeout(450);const panel=page.locator('.fornost-ai-panel');
  if(await panel.getAttribute('data-ai-view')==='chat'){await expect(panel.locator('.agent-chat')).toBeVisible();await expect(panel.locator('.ai-section-picker')).toHaveCount(0);}
  else{await expect(aiTabs.getByText(aiNames[i],{exact:true})).toHaveClass('active');assert.equal(await page.locator('.ai-section-picker').getAttribute('open'),null,'AI chooser closes after selection');}
  assert.ok(await panel.getAttribute('data-ai-view'));assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)<=4);await page.screenshot({path:`${out}/ai-${theme}-${i+1}.jpg`,type:'jpeg',quality:65});
 });
}
await open('Risk Assessment');await expect(page.locator('#fornost-ai-panel')).toHaveCount(0);

await check('No unhandled UI errors',()=>assert.deepEqual(errors,[]));
await fs.writeFile(`${out}/results.json`,JSON.stringify({environment:base,results,limitations:['External SMTP, SSO, webhook delivery and third-party credentials are not configured in this isolated environment.','Lifecycle modules retain audit history and use retirement/closure rather than unsupported hard deletion.']},null,2));
for(const ctx of contexts)await ctx.close();await browser.close();if(results.some(x=>x.status==='failed'))process.exitCode=1;
