import { verifyBiaEditor } from "./bia-editor-qa.mjs";
import { verifyAssetInventoryEditor } from "./asset-inventory-editor-qa.mjs";
import { verifyConnectedRiskEditor } from './connected-risk-editor-qa.mjs';
import { chromium, expect } from '@playwright/test';
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { qaPassword } from './qa-credentials.mjs';
import { revealAiWorkspace } from './qa-ai-workspaces.mjs';
import { createQaContext, waitForQaIdle } from './qa-browser-harness.mjs';

// Deliberately fixed to the isolated CI database; no production credentials or writes.
const base='http://127.0.0.1:4173', out='live-product-fixes-qa-artifacts';
const browser=await chromium.launch({executablePath:process.env.QA_CHROMIUM_PATH||undefined});
const context=await createQaContext(browser,base,{}, {viewport:{width:1363,height:936}}),page=await context.newPage();
const checks=[],errors=[];page.setDefaultTimeout(15000);page.on('pageerror',error=>errors.push(error.message));
async function api(path,method='GET',data){const r=await context.request.fetch(base+path,{method,data,headers:{origin:base}});assert.equal(r.status(),200,await r.text());return r.json();}
async function open(name){
  const nav=page.locator('#fornost-navigation');
  const button=nav.getByRole('button',{name,exact:true,includeHidden:true});
  if(!await button.isVisible())for(const group of await nav.locator('.nav-group').all()){
    if(await group.getByRole('button',{name,exact:true,includeHidden:true}).count()){
      await group.locator('.nav-group-trigger').click();break;
    }
  }
  await button.click();
  // Assert the destination and its feature state below; unrelated background
  // assurance reads must not delay an already rendered workspace.
  await expect(page.locator('main>header h1')).toHaveText(name);
}
async function screenshot(name){await page.screenshot({path:`${out}/${name}.png`,fullPage:true,animations:'disabled'});}
async function navigationState(){return page.locator('.shell>aside').evaluate(aside=>{
  const style=getComputedStyle(aside), button=aside.querySelector('.nav-group-items>button.active'), bs=button?getComputedStyle(button):null;
  return {className:aside.parentElement.className,opacity:style.opacity,visibility:style.visibility,background:style.backgroundColor,color:style.color,button:button?{text:button.innerText,opacity:bs.opacity,color:bs.color,background:bs.backgroundColor}:null};
});}
try{
  await mkdir(out,{recursive:true});await api('/api/auth','POST',{action:'login',email:'qa-admin@fornost.test',password:qaPassword()});
  await api('/api/grc'); // Initialize only the isolated installation's existing demo fixture.
  await page.goto(base);await expect(page.locator('.shell')).toBeVisible();
  await page.locator('.language-switch:visible').getByRole('button',{name:'EN',exact:true}).click();
  await expect(page.locator('.evidence-assurance-status')).not.toHaveAttribute('data-state','loading');
  const assurance=await api('/api/executive-assurance');assert.equal(assurance.evidenceVerified,true);
  for(const label of ['Control Assurance','Evidence Freshness'])await expect(page.locator('.executive-dashboard-kpis button').filter({hasText:label})).not.toContainText('—');
  if(assurance.auditPortfolio.orphanRequirements){await expect(page.locator('.evidence-assurance-status')).toContainText('Evidence and control assessment is available');assert.equal(assurance.verified,false);}
  checks.push('F01: independent evidence/control assessment survives orphan audit scope');await screenshot('01-assurance');

  await open('Evidence Library');await expect(page.locator('.eql-health strong')).toHaveText(/%$/);
  const evidence=await api('/api/evidence/assurance');
  const stale=evidence.rows.find(row=>['Süresi Doldu','Expired'].includes(row.data.status));assert.ok(stale,'Demo expired evidence fixture');
  await expect(page.locator('.smart-table tbody tr').filter({hasText:stale.data.evidenceTitle}).locator('.evidence-column-freshness')).toHaveText('Expired');
  checks.push('F02: evidence row and quality source use computed expiry');await screenshot('02-evidence');

  const raw=(await api('/api/grc')).rows, control=raw.find(row=>row.module==='Kontroller');assert.ok(control);
  const code=control.recordCode||control.record_code,controlTitle=JSON.parse(control.data_json).controlTitle;
  await open('Connected GRC Map');
  const graph=page.locator('.fw-map');
  const finder=graph.getByRole('combobox',{name:'Find',exact:true});
  await finder.fill(code);
  await waitForQaIdle(page);
  const target=graph.getByRole('option').filter({hasText:code}).filter({hasText:controlTitle});
  await target.click();
  const selected=graph.locator('.fw-tile[aria-pressed=true]');
  const inspector=graph.locator('.fw-inspector');
  await expect(selected).toContainText(code);
  await expect(inspector.locator('.fw-heading h3')).toHaveText(controlTitle);
  await inspector.getByRole('button',{name:/^Open file/}).click();
  const focus=page.locator('.core-record-focus:not(.record-link-entry)');await expect(focus).toContainText(code);
  await page.reload();await expect(focus).toContainText(code);await expect(page.locator('.smart-table tbody tr')).toHaveCount(1);
  await focus.getByRole('button',{name:'Return to previous view',exact:true}).click();
  await expect(graph).toBeVisible();
  await expect(finder).toHaveValue(code+' · '+controlTitle);
  await expect(selected).toContainText(code);
  await selected.click();
  await expect(inspector.locator('.fw-heading h3')).toHaveText(controlTitle);
  await expect(inspector.getByRole('tab')).toHaveCount(3);
  await graph.getByRole('button',{name:'Exit Focus Chain'}).click();
  await expect(graph.getByRole('button',{name:'Focus Chain',exact:true})).toHaveAttribute('aria-pressed','false');
  checks.push('F03/F04/F07: exact title, reload and return restore map selection and inspector');await screenshot('03-map-return');

  await open('Risk Assessment');await expect(page.locator('.core-record-focus:not(.record-link-entry)')).toHaveCount(0);
  await verifyBiaEditor(page,api,open);checks.push("BIA recovery limits, independent approval, linked dependencies and plan navigation");
  await verifyAssetInventoryEditor(page,api,open);checks.push('Asset create, edit, four sections, directory links, posture, exact risk and BIA drill-downs');
  await open('Risk Assessment');
  await verifyConnectedRiskEditor(page,api);checks.push('Connected risk create, edit, directory and external ownership, residual score and scoped assets');
  for(const label of ['Inherent Risk','Status']){
    const heading=page.locator('.risk-table th').filter({hasText:new RegExp(label,'i')}).first();
    await expect(heading).toBeVisible();
    const box=await heading.boundingBox();
    assert.ok(box&&box.x>=0&&box.x+box.width<=1363,`${label} is visible before horizontal scrolling`);
  }
  await expect(page.locator('.risk-table').getByRole('separator',{name:'Status column width',exact:true})).toBeVisible();
  await expect(page.locator('body')).toContainText(/Admin\s*·\s*Local/);
  await writeFile(`${out}/navigation.json`,JSON.stringify(await navigationState(),null,2));
  await screenshot('04-risk-desktop');checks.push('F05/F06: decision columns and translated accessible resize labels at 1363px');

  await open('Reporting');await page.getByLabel('Report module',{exact:true}).selectOption('Risk Assessment');
  await page.locator('.workspace-export>summary').click();
  const [download]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'CSV',exact:true}).click()]);
  const text=await readFile(await download.path(),'utf8');
  assert.match(text,/Owner: All/);assert.match(text,/Status: All/);assert.doesNotMatch(text,/Owner: All Modules/);
  await page.locator('.report-global-assurance>summary').click();
  if(!assurance.verified)await expect(page.getByRole('button',{name:/Global Assurance Pack/i})).toBeDisabled();
  checks.push('F01/F06: combined export stays gated and CSV describes unfiltered criteria correctly');

  await open('AI Governance');const ai=page.locator('.ag-workspace');
  await expect(ai.locator('.ag-nav button')).toHaveCount(5);await expect(ai.locator('.ag-kpis button')).toHaveCount(5);
  await ai.getByRole('button',{name:'+ Register AI system',exact:true}).click();
  const registration=page.getByRole('dialog',{name:'Register AI system',exact:true});await expect(registration).toBeVisible();
  await expect(registration.getByLabel('System / agent name')).toBeVisible();await page.keyboard.press('Escape');
  await expect(registration).toHaveCount(0);await ai.getByRole('button',{name:'Technical model dossiers →'}).click();
  const specialist=page.locator('#fornost-ai-panel');await revealAiWorkspace(specialist,'Decision Desk');await specialist.getByRole('button',{name:'Decision Desk',exact:true}).click();
  await specialist.locator('.ai-section-picker>summary').click();assert.equal(await specialist.locator('.ai-workspace-group').count(),6);assert.equal(await specialist.locator('.fornost-ai-tabs button').count(),34);
  await screenshot('05-ai-groups');checks.push('F08: five governance tabs and registration work without a provider; technical dossiers retain the specialist workspaces.');
  assert.deepEqual(errors,[]);await writeFile(`${out}/result.json`,JSON.stringify({checks,errors},null,2));
  console.log(checks.join('\n'));
}catch(error){await writeFile(`${out}/failure.txt`,String(error));await screenshot('failure').catch(()=>{});await writeFile(`${out}/diagnostics.json`,JSON.stringify({checks,navigation:await navigationState().catch(()=>null),headings:await page.locator('.risk-table th').allTextContents().catch(()=>[]),snapshot:await page.locator('main').ariaSnapshot().catch(()=>null)},null,2));throw error;}
finally{await context.close();await browser.close();}
