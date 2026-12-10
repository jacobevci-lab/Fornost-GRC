import {chromium,expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {qaPassword} from './qa-credentials.mjs';
const base='http://127.0.0.1:4173',out='record-dialog-qa-artifacts';
await fs.mkdir(out,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.QA_CHROMIUM_PATH||undefined});
const context=await browser.newContext(),page=await context.newPage();page.setDefaultTimeout(15000);
const errors=[];page.on('pageerror',error=>errors.push(error.message));
let writes=0;page.on('request',request=>{if(request.method()==='POST'&&/\/api\/(grc|evidence)$/.test(new URL(request.url()).pathname))writes++;});
try{
 const login=await context.request.post(`${base}/api/auth`,{headers:{origin:base},data:{action:'login',email:'qa-admin@fornost.test',password:qaPassword()}});assert.equal(login.status(),200);
 await page.goto(base);await expect(page.locator('.shell')).toBeVisible();
 for(const locale of ['tr','en']){
  await page.locator('.language-switch:visible').getByRole('button',{name:locale.toUpperCase(),exact:true}).click();
  for(const theme of ['dark','light']){
   if(await page.locator('html').getAttribute('data-theme')!==theme)await page.locator('.theme-toggle:visible').click();
   for(const width of [1440,390]){
    await page.setViewportSize({width,height:900});
    for(const name of locale==='tr'?['Kontrol Kütüphanesi','Kanıt Kütüphanesi']:['Control Library','Evidence Library']){
     await page.locator(`nav button[aria-label="${name}"]`).evaluate(node=>node.click());
     const opener=page.locator('.module-head .actions button.primary').first();
     await expect(opener).toBeVisible();await opener.click();
     const dialog=page.locator('.record-dialog');await expect(dialog).toBeVisible();
     await expect(dialog.locator('input:not([type="hidden"])').first()).toBeFocused();
     const control=name.startsWith('Control')||name.startsWith('Kontrol');
     const picker=dialog.locator(control?'.control-framework':'.ev-standards');
     await expect(picker).toBeVisible();
     if(control){
      await expect(picker.locator('[role=status]')).toHaveCount(0);
      const chooser=picker.getByRole('combobox').first();
      if(await chooser.count()){
       await chooser.focus();await expect(chooser).toHaveAttribute('aria-expanded','true');
       await page.keyboard.press('Escape');await expect(chooser).toHaveAttribute('aria-expanded','false');await expect(dialog).toBeVisible();
      }else await expect(picker).toContainText(locale==='tr'?'aktif çerçeve yok':'No active frameworks');
     }else{
      const checkbox=picker.locator('input[type="checkbox"]:enabled').first();
      const size=await checkbox.boundingBox();assert.ok(size.width>=14&&size.width<=20&&size.height>=14&&size.height<=20,'Compact square checkbox');
      await checkbox.check();await expect(checkbox).toBeChecked();await checkbox.uncheck();
     }
     const geometry=await dialog.evaluate(node=>({overflow:node.scrollWidth-node.clientWidth,width:node.getBoundingClientRect().width,viewport:innerWidth}));
     if(geometry.overflow>2||geometry.width>geometry.viewport){
      await page.screenshot({path:`${out}/overflow-${locale}-${theme}-${width}.png`});
      console.log('DIALOG_OVERFLOW',locale,theme,width,name,geometry,await dialog.evaluate(node=>Array.from(node.querySelectorAll('*')).filter(child=>child.getBoundingClientRect().right>node.getBoundingClientRect().right).map(child=>({tag:child.tagName,class:child.className,width:child.getBoundingClientRect().width})).slice(0,20)));
     }
     assert.ok(geometry.overflow<=2&&geometry.width<=geometry.viewport,'No horizontal dialog overflow');
     const contrast=await new AxeBuilder({page}).include('.record-dialog').withRules(['color-contrast']).analyze();
     assert.deepEqual(contrast.violations,[],`${locale}/${theme}/${width}/${name} contrast`);
     await page.screenshot({path:`${out}/${locale}-${theme}-${width}-${name.startsWith('Control')||name.startsWith('Kontrol')?'control':'evidence'}.png`});
     // Keyboard focus stays in the dialog and Escape closes without submitting.
     const close=dialog.getByRole('button',{name:locale==='tr'?'Pencereyi kapat':'Close dialog',exact:true});
     await close.focus();await page.keyboard.press('Shift+Tab');
     assert.equal(await dialog.evaluate(node=>node.contains(document.activeElement)),true);
     await page.keyboard.press('Escape');await expect(dialog).toHaveCount(0);await expect(opener).toBeFocused();
     await opener.click();await expect(dialog).toBeVisible();
     await dialog.locator(control?'input[name=controlTitle]':'input[type=checkbox]:enabled').first().focus();await page.keyboard.press('Escape');
     await expect(dialog).toHaveCount(0);await expect(opener).toBeFocused();
    }
   }
  }
 }
 assert.equal(writes,0,'Escape and checkbox changes do not submit records');assert.deepEqual(errors,[]);
 console.log('RECORD_DIALOG_QA_PASS: Control/Evidence, TR/EN, dark/light, desktop/mobile, compact checkboxes, contrast, focus containment/return and Escape without writes');
}finally{await browser.close();}
