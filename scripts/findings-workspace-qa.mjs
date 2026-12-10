import {chromium,expect} from '@playwright/test';
import assert from 'node:assert/strict';
import AxeBuilder from '@axe-core/playwright';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {qaPassword} from './qa-credentials.mjs';
const base='http://127.0.0.1:4173';
const browser=await chromium.launch({executablePath:process.env.QA_CHROMIUM_PATH||undefined});
const context=await browser.newContext({viewport:{width:1536,height:960}});
const page=await context.newPage();page.setDefaultTimeout(20000);
let emptyRegister=false,unavailable=true,writes=0,uncertain=false,rejectCreate=false;
let releaseTransition,releaseCreate,heldLanguageRead;
const findings=Array.from({length:65},(_,i)=>({id:`QA-F-${i+1}`,code:`FND-QA-${i+1}`,sourceType:'audit',sourceRef:`AUD-QA-${i+1}`,sourceTitle:'QA audit',findingType:'nonconformity',title:`QA finding ${i+1}`,description:'QA finding description',severity:'high',owner:'qa-admin@fornost.test',reviewer:'reviewer@fornost.test',rootCause:'QA root cause',correctiveAction:'QA corrective action',preventiveAction:'QA preventive action',dueDate:'2026-12-01',status:'open',recurrenceCount:0,attention:'priority',updatedAt:'2026-10-06T09:00:00Z'}));
findings[1].severity='critical';findings[1].status='closed';
findings[2].severity='medium';findings[2].status='verification';
findings[3].status='accepted';
await page.route(/\/api\/findings(?:\?view=(?:register|decision).*)?$/,async route=>{
 if(route.request().method()==='POST'){
  const body=route.request().postDataJSON();
  if(body.action==='transition'){
   assert.equal(body.decisionMode,'reviewed');assert.equal(body.expectedRevision,'a'.repeat(64));assert.equal(body.expectedUpdatedAt,'2026-10-06T09:00:00Z');assert.equal(body.findingId,'QA-F-1');assert.equal(body.finding,undefined);
   if(body.confirmation!=='CAPA AKSİYONUNU BAŞLAT')return route.fulfill({status:400,json:{error:'Confirmation does not match.'}});
   await new Promise(resolve=>{releaseTransition=resolve;});
   return route.fulfill({status:409,json:{error:'Record changed since the displayed version.'}});
  }
  if(rejectCreate)return route.fulfill({status:400,json:{error:'Complete the CAPA plan.'}});
  writes++;assert.equal(route.request().postDataJSON().action,'create');
  if(!uncertain)await new Promise(resolve=>{releaseCreate=resolve;});
  return route.fulfill({status:uncertain?503:200,json:uncertain?{error:'fixture outage'}:{message:'Created'}});
 }
 if(unavailable)return route.fulfill({status:503,json:{error:'fixture outage'}});
 const params=new URL(route.request().url()).searchParams;
 if(params.get('view')==='decision'){const row=findings.find(f=>f.id===params.get('findingId'));assert.ok(row);return route.fulfill({json:{revision:'a'.repeat(64),record:{...row,updated_at:row.updatedAt,source_ref:row.sourceRef,source_title:row.sourceTitle,due_date:row.dueDate,root_cause:row.rootCause,corrective_action:row.correctiveAction,preventive_action:row.preventiveAction}}});}
 if(emptyRegister)return route.fulfill({json:{findings:[],pagination:{page:1,pages:1,total:0,start:0,end:0},events:[],sourceSignals:[],summary:{total:0,open:0,critical:0,overdue:0,verification:0,accepted:0,closed:0,recurring:0}}});
 const query=(params.get('q')||'').toLowerCase(),filter=params.get('filter')||'all';
 if(heldLanguageRead&&params.get('lang')==='en')await heldLanguageRead;
 const ref=params.get('ref'),assignment=params.get('assignment')||'all';
 const matching=findings.filter(row=>(assignment==='all'||assignment==='owned'&&row.owner==='qa-admin@fornost.test'||assignment==='review'&&row.reviewer==='qa-admin@fornost.test')&&(!ref||row.id===ref||row.code===ref)&&(filter==='all'||filter==='active'&&!['closed','accepted'].includes(row.status)||row.status===filter||row.attention===filter)&&[row.code,row.title,row.sourceRef,row.owner].join(' ').toLowerCase().includes(query));
 const total=matching.length,pages=Math.max(1,Math.ceil(total/20)),page=Math.min(Number(params.get('page')||1),pages),start=total?(page-1)*20+1:0,end=Math.min(page*20,total);
 return route.fulfill({json:{findings:matching.slice((page-1)*20,page*20),pagination:{page,pages,total,start,end},events:[],sourceSignals:[{source:'continuous-control',count:0,available:false}],summary:{total:65,open:65,critical:0,overdue:0,verification:0,accepted:0,closed:0,recurring:0}}});
});
await page.route('**/api/findings?view=sources&**',route=>route.fulfill({json:{records:[{id:'AUD-source',code:'AUD-042',title:'Quarterly assurance review',controls:[]}],more:false}}));
let historyUnavailable=true;
await page.route('**/api/findings/history?*',route=>{
 const url=new URL(route.request().url()),id=url.searchParams.get('findingId');
 if(historyUnavailable)return route.fulfill({status:503,json:{error:'fixture outage'}});
 const older=url.searchParams.has('after');
 return route.fulfill({json:{events:[{id:older?'old':'new',findingId:id,action:older?'start':'verify',actor:'reviewer@fornost.test',detail:older?'Original action':'Independently verified',createdAt:'2026-10-07T08:00:00Z',fromStatus:'verification',toStatus:'closed',evidenceReference:'EV-HISTORY',evidenceSha256:'a'.repeat(64)}],next:older?null:{after:'new',stamp:'2026-10-07T08:00:00Z'}}});
});
await page.route('**/api/findings?format=report',route=>route.fulfill({json:{complete:true,total:2,revision:'a'.repeat(32),nextCursor:null,rows:[1,65].map(i=>({id:`capa:QA-F-${i}`,code:`FND-QA-${i}`,module:'Bulgular ve CAPA',data:{title:`QA finding ${i}`,owner:'QA',status:'open',riskRef:'RISK-CSV',evidenceSha256:'b'.repeat(64)}}))}}));
try{
 const login=await context.request.post(`${base}/api/auth`,{headers:{origin:base},data:{action:'login',email:'qa-admin@fornost.test',password:qaPassword()}});assert.equal(login.status(),200);
 await page.goto(base);await expect(page.locator('.shell')).toBeVisible({timeout:25000});
 await page.locator('.language-switch:visible').getByRole('button',{name:'EN',exact:true}).click();
 const group=page.locator('nav button[aria-controls="nav-group-assurance"]');
 if(await group.getAttribute('aria-expanded')!=='true')await group.click();
 const nav=page.locator('nav button[aria-label="Findings & CAPA"]');await nav.scrollIntoViewIfNeeded();await nav.click();
 const panel=page.locator('.finding-page');
 await expect(panel.getByRole('alert')).toContainText('could not be loaded');
 await expect(panel.locator('.finding-kpis strong').first()).toHaveText('—');
 await expect(panel.getByRole('button',{name:'+ New Finding',exact:true})).toBeDisabled();
 await expect(panel.locator('.finding-empty')).toHaveCount(0);
 unavailable=false;await panel.getByRole('button',{name:'Retry',exact:true}).click();
 await expect(panel.locator('.finding-table tbody tr')).toHaveCount(20);
 await expect(panel.getByRole('group',{name:'Source filter'})).toBeVisible();
 assert.ok((await panel.locator('.finding-kpis').boundingBox()).y<(await panel.locator('.finding-toolbar').boundingBox()).y);
 await panel.getByRole('button',{name:/^Continuous control/}).click();
 await expect(panel.getByRole('button',{name:/^Continuous control/})).toHaveAttribute('aria-pressed','true');
 await panel.getByRole('button',{name:'All sources',exact:true}).click();
 emptyRegister=true;await panel.getByRole('button',{name:'Refresh',exact:true}).click();
 await expect(panel.locator('.finding-empty')).toContainText('No CAPA records yet');
 await expect(panel.getByRole('button',{name:'Clear filters',exact:true})).toHaveCount(0);
 emptyRegister=false;await panel.getByRole('button',{name:'Refresh',exact:true}).click();
 const expand=panel.getByRole('button',{name:'Next step · FND-QA-1',exact:true});
 // Rows can render before the refresh settles; disabled buttons cannot receive focus.
 await expect(panel).toHaveAttribute('aria-busy','false');
 await expect(expand).toBeEnabled();await expand.focus();await expect(expand).toBeFocused();await page.keyboard.press('Enter');
 await expect(expand).toHaveAttribute('aria-expanded','true');
 await expect(panel.locator('.capa-next')).toContainText('QA corrective action');
 await page.setViewportSize({width:390,height:900});
 const nextStepBounds=await panel.locator('.capa-next').boundingBox();
 const followingBounds=await panel.locator('.capa-record').nth(1).boundingBox();
 assert.ok(nextStepBounds.y+nextStepBounds.height<=followingBounds.y+1,'Expanded plan fits above the next finding on phones');
 await page.setViewportSize({width:1536,height:960});
 await panel.getByRole('button',{name:'Open action plan',exact:true}).click();
 await expect(panel.getByRole('dialog',{name:'QA finding 1',exact:true})).toBeVisible();
 await page.keyboard.press('Escape');
 await expect(panel.getByRole('button',{name:'Open action plan',exact:true})).toBeFocused();
 await panel.getByRole('button',{name:'In verification',exact:true}).click();
 await expect(panel.locator('.capa-record')).toHaveCount(1);
 await expect(panel.locator('.capa-next')).toHaveCount(0);
 await panel.getByRole('button',{name:'Next step · FND-QA-3',exact:true}).click();
 await expect(panel.locator('.capa-next')).toContainText('independent review');
 await panel.getByRole('button',{name:'Overdue findings',exact:true}).click();
 await expect(panel.locator('.finding-empty')).toContainText('No findings match');
 await expect(panel.locator('.finding-pagination')).toHaveCount(0);
 await panel.getByRole('button',{name:'Clear filters',exact:true}).click();
 await expect(panel.locator('.capa-record')).toHaveCount(20);
 // User-visible severity/status colors must survive language and theme changes.
 for(const theme of ['light','dark']){
  if(await page.locator('html').getAttribute('data-theme')!==theme)await page.locator('.theme-toggle:visible').click();
  let englishColors;
  for(const locale of ['en','tr']){
   await page.locator('.language-switch:visible').getByRole('button',{name:locale.toUpperCase(),exact:true}).click();
   await expect(panel).toHaveAttribute('aria-busy','false');
   await page.setViewportSize({width:390,height:900});
   const narrowRow=panel.locator('.capa-record').first();
   await expect(narrowRow.getByText('qa-admin@fornost.test',{exact:true})).toBeVisible();
   assert.ok(await narrowRow.evaluate(row=>[...row.cells].every(cell=>cell.getBoundingClientRect().right<=document.documentElement.clientWidth)), 'All finding fields fit the phone viewport');
   await page.setViewportSize({width:1536,height:960});
   const badges=panel.locator('.finding-table .finding-badge');
   await expect(badges.nth(1)).toHaveText(locale==='tr'?'Kritik':'Critical');
   const states=panel.locator('.finding-table .finding-state');
   await expect(states.nth(1)).toHaveText(locale==='tr'?'Kapalı':'Closed');
   const colors=await panel.locator('.finding-table').evaluate(table=>{
    const style=node=>({color:getComputedStyle(node).color,background:getComputedStyle(node).backgroundColor});
    return {severity:[...table.querySelectorAll('.finding-badge')].slice(0,3).map(style),status:[...table.querySelectorAll('.finding-state')].slice(0,4).map(style)};
   });
   assert.equal(new Set(colors.severity.map(x=>x.background)).size,3,`High, critical and medium have distinct severity colors (${theme}/${locale}): ${JSON.stringify(colors)}`);
   assert.equal(new Set(colors.status.map(x=>x.background)).size,4,`Open, closed, verification and accepted have distinct status colors (${theme}/${locale}): ${JSON.stringify(colors)}`);
   if(locale==='en')englishColors=colors;else assert.deepEqual(colors,englishColors,'Translations preserve semantic colors');
   const contrast=await new AxeBuilder({page}).include('.finding-table').withRules(['color-contrast']).analyze();
   assert.deepEqual(contrast.violations,[],`CAPA badge contrast ${theme}/${locale}`);
  }
 }
 let releaseLanguageRead;heldLanguageRead=new Promise(resolve=>{releaseLanguageRead=resolve;});
 await page.locator('.language-switch:visible').getByRole('button',{name:'EN',exact:true}).click();
 await expect(panel).toHaveAttribute('aria-busy','true');
 await expect(panel.getByRole('button',{name:'Next',exact:true})).toBeDisabled();
 releaseLanguageRead();heldLanguageRead=null;await expect(panel).toHaveAttribute('aria-busy','false');
 if(await page.locator('html').getAttribute('data-theme')!=='light')await page.locator('.theme-toggle:visible').click();

 for(let i=0;i<3;i++){
  await panel.getByRole('button',{name:'Next',exact:true}).click();
  await expect(panel.locator('.finding-pagination')).toContainText(`Page ${i+2}/4`);
  await expect(panel).toHaveAttribute('aria-busy','false');
 }
 await expect(panel.locator('.finding-table tbody tr')).toHaveCount(5);
 await expect(panel.locator('.finding-pagination')).toContainText('61–65 / 65');
 await panel.getByRole('textbox',{name:'Search findings',exact:true}).fill('AUD-QA-65');
 await expect(panel.locator('.finding-table tbody tr')).toHaveCount(1);
 await panel.getByRole('combobox',{name:'Assignment filter',exact:true}).selectOption('review');
 await expect(panel.locator('.finding-table tbody tr')).toHaveCount(0);

 await panel.getByRole('button',{name:'Open CAPA',exact:true}).click();
 await expect(panel.getByRole('combobox',{name:'Assignment filter',exact:true})).toHaveValue('all');
 await expect(panel.getByRole('textbox',{name:'Search findings',exact:true})).toHaveValue('');
 for(const width of [768,390]){await page.setViewportSize({width,height:900});assert.equal(await panel.locator('.finding-toolbar').evaluate(element=>element.scrollWidth<=element.clientWidth+1),true);}
 await page.setViewportSize({width:1536,height:960});
 await expect(panel.getByRole('combobox',{name:'Status filter',exact:true})).toHaveValue('active');
 await expect(panel.getByRole('button',{name:'Open CAPA',exact:true})).toHaveAttribute('aria-pressed','true');
 await panel.getByRole('button',{name:'Open CAPA',exact:true}).click();
 await expect(panel).toHaveAttribute('aria-busy','false');
 await expect(panel.locator('.finding-table tbody tr')).toHaveCount(20);
 await panel.getByRole('textbox',{name:'Search findings',exact:true}).fill('AUD-QA-65');
 await expect(panel.locator('.finding-table tbody tr')).toHaveCount(1);
 const open=panel.getByRole('button',{name:'QA finding 65',exact:true});await open.focus();await page.keyboard.press('Enter');
 await expect(panel.getByRole('dialog')).toBeVisible();
 await expect(panel.locator('.dossier-properties')).toContainText('Action owner: qa-admin@fornost.test');
 await expect(panel.locator('.dossier-properties')).toContainText('Independent reviewer: reviewer@fornost.test');
 await expect(panel.getByRole('button',{name:'Accept risk',exact:true})).toHaveCount(0);
 await expect(panel.locator('.finding-table .finding-badge')).toHaveText('High');
 await expect(panel.locator('.finding-lineage-lens')).toHaveCount(1);
 await expect(panel.locator('.finding-lineage-lens')).toContainText('AUD-QA-65');
 const history=panel.locator('.finding-record-history');
 await expect(history.getByRole('alert')).toContainText('could not be loaded');
 historyUnavailable=false;await history.getByRole('button',{name:'Retry',exact:true}).click();
 await expect(history.locator('li')).toHaveCount(1);await expect(history.locator('li strong')).toHaveText('Verified and closed');await expect(history.locator('time')).toContainText('UTC');await expect(history).toContainText('EV-HISTORY');await expect(history).toContainText('a'.repeat(64));
 await history.getByRole('button',{name:'Load older events',exact:true}).click();await expect(history.locator('li')).toHaveCount(2);
 await expect(history.getByRole('button',{name:'Load older events',exact:true})).toHaveCount(0);
 await page.keyboard.press('Escape');await expect(panel.getByRole('dialog')).toHaveCount(0);await expect(open).toBeFocused();
 // Exact contextual navigation must not open FND-QA-10 for FND-QA-1.
 await page.evaluate(()=>window.dispatchEvent(new CustomEvent('fornost:focus',{detail:{module:'Bulgular ve CAPA',ref:'FND-QA-1',filter:{findingRef:'FND-QA-1'}}})));
 await expect(panel.getByRole('dialog',{name:'QA finding 1',exact:true})).toBeVisible();
 assert.equal(await panel.getByRole('dialog',{name:'QA finding 1',exact:true}).evaluate(element=>element.contains(document.activeElement)),true);
 await expect(panel.locator('.finding-lineage-lens')).toContainText('AUD-QA-1');
 await expect(panel.locator('.finding-lineage-lens')).not.toContainText('AUD-QA-65');
 await panel.getByRole('button',{name:'Start CAPA',exact:true}).click();
 const decision=panel.locator('.finding-action');await decision.locator('textarea').fill('Start remediation after review');
 await decision.locator('input').fill('wrong confirmation');await decision.getByRole('button',{name:'Apply action',exact:true}).click();
 await expect(decision.getByRole('alert')).toContainText('Decision was not saved.');
 await expect(decision.locator('textarea')).toHaveValue('Start remediation after review');
 await page.keyboard.press('Escape');await expect(decision).toHaveCount(0);await expect(panel.getByRole('button',{name:'Start CAPA',exact:true})).toBeFocused();
 await panel.getByRole('button',{name:'Start CAPA',exact:true}).click();await expect(decision.getByRole('alert')).toHaveCount(0);
 await decision.locator('textarea').fill('Start remediation after review');await decision.locator('input').fill('CAPA AKSİYONUNU BAŞLAT');
 await decision.getByRole('button',{name:'Apply action',exact:true}).click();
 await expect(decision.getByRole('button',{name:'Cancel',exact:true})).toBeDisabled();await expect(decision.locator('textarea')).toBeDisabled();
 await page.keyboard.press('Escape');await expect(decision).toBeVisible();
 await expect.poll(()=>typeof releaseTransition).toBe('function');releaseTransition();
 await expect(decision).toBeVisible();await expect(decision.getByRole('alert')).toContainText('source may have changed');await expect(decision.locator('textarea')).toHaveValue('Start remediation after review');await expect(decision.getByRole('button',{name:'Apply action',exact:true})).toBeDisabled();
 await page.keyboard.press('Escape');await expect(decision).toHaveCount(0);await expect(panel.getByRole('button',{name:'Start CAPA',exact:true})).toBeFocused();
 await expect(panel.locator('.finding-load-status').first()).toContainText('Records are up to date');
 await page.evaluate(()=>window.dispatchEvent(new CustomEvent('fornost:focus',{detail:{module:'Bulgular ve CAPA',ref:'FND-QA-1'}})));
 await expect(panel.getByRole('dialog',{name:'QA finding 1',exact:true})).toBeVisible();

 await panel.getByRole('button',{name:'Close',exact:true}).click();
 await page.evaluate(()=>window.dispatchEvent(new CustomEvent('fornost:focus',{detail:{module:'Bulgular ve CAPA',ref:'missing-finding'}})));
 await expect(panel.locator('.finding-load-status').last()).toContainText('Record missing');
 await expect(panel.getByRole('dialog')).toHaveCount(0);
 await panel.getByRole('button',{name:'Show all records',exact:true}).click();
 await expect(panel.locator('.finding-table tbody tr')).toHaveCount(20);
 await panel.getByRole('textbox',{name:'Search findings',exact:true}).fill('AUD-QA-65');
 await expect(panel.locator('.finding-table tbody tr')).toHaveCount(1);
 const downloadPromise=page.waitForEvent('download');await panel.getByRole('button',{name:'All CAPA · CSV',exact:true}).click();
 const download=await downloadPromise;assert.equal(await download.failure(),null);const csv=await readFile(await download.path(),'utf8');
 assert.match(csv,/QA finding 1/);assert.match(csv,/QA finding 65/);assert.match(csv,/RISK-CSV/);assert.match(csv,/screen search and status filters are not applied/);

 await panel.getByRole('button',{name:'+ New Finding',exact:true}).click();
 const form=panel.locator('form.finding-form');
 const controlPicker=form.getByRole('combobox',{name:'Linked control',exact:true});
 await controlPicker.fill('unselected QA control');
 await expect(controlPicker).toHaveAttribute('aria-expanded','true');
 assert.equal(await controlPicker.evaluate(input=>input.checkValidity()),false);
 await controlPicker.press('Escape');
 await expect(form).toBeVisible();
 await expect(controlPicker).toHaveValue('');
 assert.equal(await controlPicker.evaluate(input=>input.checkValidity()),true);
 const sourceChoice=form.getByRole('combobox',{name:'Source reference',exact:true});
 await sourceChoice.fill('AUD-042');await form.getByRole('option',{name:'AUD-042 · Quarterly assurance review'}).click();
 await expect(form.getByLabel('Source title',{exact:true})).toHaveValue('Quarterly assurance review');
 await expect(form.getByLabel('Source title',{exact:true})).not.toBeEditable();
 await form.getByLabel('Source type',{exact:true}).selectOption('incident');
 await expect(sourceChoice).toHaveValue('');await expect(form.getByLabel('Source title',{exact:true})).toHaveValue('');
 rejectCreate=true;await form.getByLabel('Unregistered source').check();await form.getByLabel('Source title',{exact:true}).fill('Keep this draft');await form.dispatchEvent('submit');
 await expect(form.getByRole('alert')).toHaveText('Complete the CAPA plan.');await expect(form.getByLabel('Source title',{exact:true})).toHaveValue('Keep this draft');
 rejectCreate=false;
 await form.dispatchEvent('submit');await form.dispatchEvent('submit');
 await expect(form.getByRole('button',{name:'Cancel',exact:true})).toBeDisabled();await page.keyboard.press('Escape');await expect(form).toBeVisible();
 await expect.poll(()=>typeof releaseCreate).toBe('function');releaseCreate();
 await expect(form).toHaveCount(0);assert.equal(writes,1);
 uncertain=true;await panel.getByRole('button',{name:'+ New Finding',exact:true}).click();await form.dispatchEvent('submit');
 await expect(form).toHaveCount(0);await expect(panel.locator('.finding-notice')).toContainText('could not be confirmed');assert.equal(writes,2);
 // The uncertainty notice appears before reconciliation finishes. Navigation is
 // deliberately blocked while a write/reload is active; wait for that boundary.
 await expect(panel).toHaveAttribute('aria-busy','false');
 await page.evaluate(()=>{window.__findingLineageNavigation=null;window.addEventListener('fornost:focus',event=>{if(event.detail.source==='finding-lineage')window.__findingLineageNavigation=event.detail;});window.dispatchEvent(new CustomEvent('fornost:focus',{detail:{module:'Bulgular ve CAPA',ref:'FND-QA-1'}}));});
 await expect(panel.getByRole('dialog',{name:'QA finding 1',exact:true})).toBeVisible();
 await panel.locator('.fll-route button').first().click();
 await expect(page.locator('.finding-overlay')).toHaveCount(0);
 await expect.poll(()=>page.evaluate(()=>window.__findingLineageNavigation?.ref)).toBe('AUD-QA-1');
 assert.equal(await page.evaluate(()=>window.__findingLineageNavigation.module),'Denetim Yönetimi');
 console.log('Findings workspace QA passed: outage/retry, honest KPI/source state, 65-record pagination/search, keyboard detail, duplicate-submit guard and ambiguous-write recovery without retry.');
}catch(error){
 await mkdir('findings-workspace-qa-artifacts',{recursive:true});
 await writeFile('findings-workspace-qa-artifacts/failure.json',JSON.stringify({message:error.message,actual:error.actual,expected:error.expected,stack:error.stack},null,2));
 await page.screenshot({path:'findings-workspace-qa-artifacts/failure.png',fullPage:true}).catch(()=>{});
 throw error;
}finally{await browser.close();}
