import {chromium,expect} from '@playwright/test';
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {qaPassword} from './qa-credentials.mjs';
// Isolated CI only. Inject read-only source scenarios; never mutate live records.
const base='http://127.0.0.1:4173',out='assurance-chain-review-qa-artifacts';
// Core records plus the twelve enterprise/AI sources, including audit parents.
const expectedSources='13';
await mkdir(out,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.QA_CHROMIUM_PATH||undefined});
const context=await browser.newContext({viewport:{width:1440,height:1000}}),page=await context.newPage();
const errors=[];page.on('pageerror',error=>errors.push(error.message));
try{
 assert.equal((await context.request.post(`${base}/api/auth`,{headers:{origin:base},data:{action:'login',email:'qa-admin@fornost.test',password:qaPassword()}})).status(),200);
 const records=await (await context.request.get(`${base}/api/grc`)).json();
 const control=records.rows.find(row=>row.module==='Kontroller');assert.ok(control);
 const risk=records.rows.find(row=>row.module==='Risk Assessment');assert.ok(risk);
 let unavailable=false,repairedRisk=false;
 await page.route('**/api/evidence-automation',async route=>{
  if(route.request().method()!=='GET')return route.continue();
  if(unavailable)return route.fulfill({status:503,json:{error:'QA source unavailable'}});
  return route.fulfill({json:{sources:[],runs:[],rules:[
   {id:'QA-CHAIN-HEALTHY',name:'QA Healthy With Outstanding Work',controlRefs:control.code||control.id,health:'healthy',freshness:'fresh'},
   {id:'QA-CHAIN-PARTIAL',name:'QA Partially Resolved Controls',controlRefs:`${control.code||control.id};QA-MISSING-SECOND-CONTROL`,health:'healthy',freshness:'fresh'},
   {id:'QA-CHAIN-RISK',name:'QA Partially Resolved Risks',controlRefs:control.id,health:'healthy',freshness:'fresh'},
   {id:'QA-CHAIN-ORPHAN',name:'QA Missing Library Control',controlRefs:'QA-NONEXISTENT-CONTROL',health:'healthy',freshness:'fresh'},
  ],findings:[{id:'QA-CHAIN-FINDING',ruleId:'QA-CHAIN-HEALTHY',title:'Unresolved remediation',status:'open',severity:'high',dueDate:'2000-01-01'},
   {id:'QA-PARTIAL-RISK-FINDING',ruleId:'QA-CHAIN-RISK',title:'Partial risk reference',status:'open',riskId:repairedRisk?risk.id:`${risk.id};QA-NONEXISTENT-RISK`},
  ]}});
 });
 await page.goto(base);await expect(page.locator('.shell')).toBeVisible({timeout:30000});
 await page.locator('.language-switch:visible').getByRole('button',{name:'EN',exact:true}).click();
 await page.locator('nav button[aria-label="Connected GRC Map"]').evaluate(node=>node.click());
 await expect(page.locator('.cg-source-state')).toHaveAttribute('data-total',expectedSources);
 await expect(page.locator('.cg-source-state')).toHaveAttribute('data-ready',expectedSources,{timeout:30000});
 await page.locator('.ct-footer').getByRole('button',{name:'Continuous assurance',exact:true}).click();
 const review=page.locator('.cg-chain-review');await expect(review).toBeVisible();await review.locator('summary').click();
 await expect(review.locator('article')).toHaveCount(4);
 const exportButton=page.locator('.cg-assurance-export');
 await expect(exportButton).toBeEnabled();
 const downloadPromise=page.waitForEvent('download');await exportButton.click();
 const download=await downloadPromise;
 assert.equal(download.suggestedFilename(),'fornost-connected-grc-assurance.csv');
 const stream=await download.createReadStream();assert.ok(stream);
 const chunks=[];for await(const chunk of stream)chunks.push(chunk);
 const csv=Buffer.concat(chunks).toString('utf8');
 assert.equal(csv.split('\n').length,5);
 assert.ok(csv.includes('QA Partially Resolved Risks'));
 assert.ok(csv.includes('risk-reference-unresolved'));
 assert.ok(csv.includes(`"loaded";"${expectedSources}";"${expectedSources}";"4"`));
 await expect(review).toContainText('Control healthy; open findings still need follow-up');
 await expect(review).toContainText('Control library link missing');
 await expect(review.locator('article').filter({hasText:'QA Partially Resolved Controls'})).toContainText('Control reference is missing or ambiguous');
 await expect(review).toContainText('Open remediation has no risk link');
 await expect(review).toContainText('Remediation is overdue');
 const riskReview=review.locator('article').filter({hasText:'QA Partially Resolved Risks'});
 await expect(riskReview).toContainText('Open remediation has an unresolved risk reference');
 await expect(riskReview.locator('small')).toHaveText('Broken link');
 await expect(review.getByRole('button',{name:'Review control'})).toHaveCount(4);
 for(const theme of ['dark','light'])for(const width of [1440,390]){
  await page.evaluate(theme=>{document.documentElement.dataset.theme=theme;},theme);await page.setViewportSize({width,height:1000});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)<=4,'No horizontal overflow');
 }
 await page.locator('.language-switch:visible').getByRole('button',{name:'TR',exact:true}).click();
 await expect(review).toContainText('Kontrol kütüphanesi bağlantısı eksik');
 await expect(review).toContainText('Kontrol referansı bulunamadı veya birden fazla kayıtla eşleşiyor');
 await expect(riskReview).toContainText('Açık düzeltmenin risk referansı çözümlenemedi');
 repairedRisk=true;await page.locator('.ct-footer').getByRole('button',{name:'Yenile',exact:true}).click();
 await expect(page.locator('.cg-source-state')).toHaveAttribute('data-loading','false');
 await expect(riskReview.locator('small')).toHaveText('Takip gerekiyor');
 await expect(riskReview).not.toContainText('Açık düzeltmenin risk referansı çözümlenemedi');
 unavailable=true;await page.locator('.ct-footer').getByRole('button',{name:'Yenile',exact:true}).click();
 await expect(page.locator('.cg-source-state')).toHaveAttribute('data-loading','false');
 await expect(exportButton).toBeDisabled();
 await expect(review).toHaveCount(0);await expect(page.locator('.cg-assessment-pending')).toBeVisible();
 unavailable=false;await page.locator('.ct-footer').getByRole('button',{name:'Yenile',exact:true}).click();await expect(review).toBeVisible({timeout:30000});
 assert.deepEqual(errors,[]);console.log('ASSURANCE_CHAIN_REVIEW_QA_PASS: healthy open work, orphan control, risk gap, overdue work, TR/EN, both themes/mobile and source recovery');
}catch(error){
 await writeFile(`${out}/failure.json`,JSON.stringify({message:error.message,stack:error.stack,pageErrors:errors},null,2));
 await page.screenshot({path:`${out}/failure.png`,fullPage:true}).catch(()=>{});throw error;
}finally{await browser.close();}
