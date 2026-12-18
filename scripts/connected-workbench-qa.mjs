import { chromium, expect } from '@playwright/test';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { qaPassword } from './qa-credentials.mjs';
import { createQaContext, waitForQaIdle } from './qa-browser-harness.mjs';
const base = 'http://127.0.0.1:4173',
  out = 'connected-workbench-qa-artifacts';
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.QA_CHROMIUM_PATH || undefined });
const context = await createQaContext(browser, base, {}, { viewport: { width: 1640, height: 1050 } }),
  page = await context.newPage();
page.setDefaultTimeout(20000);
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
let phase = 'bootstrap';
const account = {
  action: 'bootstrap',
  email: 'qa-admin@fornost.test',
  name: 'Connected QA',
  password: qaPassword(),
};
async function api(method, path, data, status = 200) {
  const r = await context.request.fetch(base + path, { method, headers: { origin: base }, data });
  assert.equal(r.status(), status, await r.text());
  return r.json();
}
const create = async (module, data) => (await api('POST', '/api/grc', { module, data }, 201)).id;
const loc = (s) => page.locator(s);
const work = loc('.ct-studio');
const ready = async () => {
  await expect(loc('.cg-source-state')).toHaveAttribute('data-loading', 'false');
  await waitForQaIdle(page);
};
const focus = async (title) => {
  await loc('.ct-top input').fill(title);
  await loc('.ct-top [role=option]').first().click();
  await expect(loc('.ct-summary')).toContainText(title);
};
const start = async (text) => {
  await loc('.ct-top button.ct-primary').click();
  await loc('dialog input').last().fill(text);
  await loc('dialog [role=option]').first().click();
};
const screens = [];
async function capture(name) {
  await work.screenshot({ path: out + '/' + name + '.png' });
  screens.push(name);
}
try {
  const auth = await api('GET', '/api/auth');
  await api('POST', '/api/auth', { ...account, action: auth.bootstrapRequired ? 'bootstrap' : 'login' });
  phase = 'empty workspace';
  await page.goto(base);
  await loc('.shell').waitFor();
  await loc('nav button[aria-label="Bağlantılı GRC Haritası"]').evaluate((b) => b.click());
  await ready();
  await expect(loc('.ct-root').first()).toContainText('Bu kapsamda kayıt yok');
  await page.screenshot({ path: out + '/empty.png' });
  phase = 'seed owned examples';
  const asset = await create('Varlık Envanteri', {
    title: 'Cortex XDR',
    assetType: 'Yazılım',
    businessUnit: 'Bilgi Teknolojileri',
    owner: account.email,
    criticality: 'Yüksek',
    status: 'Aktif',
  });
  const bia = await create('BIA', {
    process: 'Kimlik ve erişim yönetimi',
    processCategory: 'Operasyonel Süreç',
    businessUnit: 'Bilgi Teknolojileri',
    owner: account.email,
    criticality: 'Yüksek',
    asset,
    rto: '4',
    rpo: '1',
    mtpd: '6',
    financialImpact24h: 1200,
    status: 'Aktif',
  });
  const control = await create('Kontroller', {
    controlRef: 'MFA-QA',
    controlTitle: 'Ayrıcalıklı erişim MFA',
    owner: account.email,
    frequency: 'Aylık',
    implementation: 'Uygulanıyor',
    status: 'Aktif',
    processLink: bia,
  });
  const risk = await create('Risk Assessment', {
    title: 'Ayrıcalıklı hesaplarda MFA eksikliği',
    owner: account.email,
    asset,
    existingControls: control,
    category: 'Operasyonel',
    businessUnit: 'Bilgi Teknolojileri',
    inherentLikelihood: 3,
    inherentImpact: 4,
    treatment: 'Azalt',
    nextReview: '2027-06-01',
    status: 'Değerlendiriliyor',
  });
  await create('Kanıtlar', {
    evidenceTitle: 'MFA yapılandırma kanıtı',
    owner: account.email,
    controlRef: control,
    period: '2026',
    status: 'Süresi Doldu',
    expiresAt: '2026-11-10',
  });

  const refresh = async () => {
    await loc('.ct-footer button').nth(1).click();
    await ready();
  };
  await refresh();
  await expect(loc('.ct-kpis button')).toHaveCount(4);
  await expect(loc('.ct-spine')).toBeVisible();
  await expect(loc('.ct-spine')).toContainText('Cortex XDR');
  await expect(loc('.ct-spine')).toContainText('MFA yapılandırma kanıtı');
  await loc('.ct-kpis button').first().click();
  await expect(loc('.ct-lane')).toHaveCount(5);
  await expect(loc('.ct-stage path[role=button]')).toHaveCount(5);
  await expect(loc('.ct-stage g[data-direct=false] text')).toHaveCount(0);
  await expect(loc('.cm-drawer')).toHaveCount(0);
  await focus('Ayrıcalıklı erişim MFA');
  await expect(loc('.ct-aside')).toContainText('MFA yapılandırma kanıtı');
  await loc('.ct-card[data-entity=evidence]').hover();
  await expect(loc('.ct-stage g[data-direct=true] text').first()).toBeVisible();
  await capture('diagram-TR-light-1640');
  await loc('.ct-top input').blur();
  await page.keyboard.press('3');
  await expect(loc('.ct-radar')).toContainText('EVD-');
  await focus('Kimlik ve erişim yönetimi');
  await expect(loc('.ct-dot[aria-pressed=true]')).toContainText('BIA-');
  await capture('bia-impact-TR-light-1640');
  phase = 'UI link, persistence and audit';
  await focus('Ayrıcalıklı hesaplarda MFA eksikliği');
  await start('Kimlik ve erişim yönetimi');
  await loc('dialog button[type=submit]').click();
  await expect(loc('.ct-dialog')).toHaveCount(0);
  await ready();
  const readRisk = async () =>
    JSON.parse((await api('GET', '/api/grc')).rows.find((r) => r.id === risk).data_json);
  assert.equal((await readRisk()).processLink, bia);
  await loc('.ct-aside .ct-item')
    .filter({ hasText: 'Kimlik ve erişim yönetimi' })
    .locator('.ct-trash')
    .click();
  await loc('dialog button[type=submit]').click();
  await expect(loc('.ct-dialog')).toHaveCount(0);
  await ready();
  assert.equal((await readRisk()).processLink, '');
  assert.equal((await readRisk()).existingControls, control);
  assert.deepEqual(
    (await api('GET', '/api/connected-grc/links?sourceId=' + risk)).events.slice(0, 2).map((e) => e.action),
    ['unlink', 'link'],
  );
  phase = 'failed write requires inspection without retry';
  await start('Kimlik ve erişim yönetimi');
  let writes = 0;
  await page.route('**/api/connected-grc/links', (r) => {
    writes++;
    return r.abort();
  });
  await loc('dialog button[type=submit]').click();
  await expect(loc('dialog [role=alert]')).toContainText('doğrulanamadı');
  await expect(loc('dialog button[type=submit]')).toBeDisabled();
  assert.equal(writes, 1);
  await page.unroute('**/api/connected-grc/links');
  await page.keyboard.press('Escape');
  phase = 'gap resolution and history';
  await create('Uyum', {
    framework: 'QA framework',
    controlTitle: 'QA framework clause',
    controlRef: 'QA-CLAUSE',
    status: 'Kısmi Uyumlu',
    owner: account.email,
  });
  await refresh();
  await focus('Ayrıcalıklı erişim MFA');
  await loc('.ct-kpis button').nth(2).click();
  await expect(loc('[data-kind=untested_control]')).toHaveCount(1);
  await loc('[data-kind=untested_control] button').last().click();
  await expect(loc('dialog select').first()).toHaveValue('test');
  await page.keyboard.press('Escape');
  await start('QA framework clause');
  await loc('dialog button[type=submit]').click();
  await expect(loc('.ct-dialog')).toHaveCount(0);
  await ready();
  const history = (await api('GET', '/api/connected-grc/links?sourceId=' + control)).events;
  assert.ok(history[0].field.startsWith('mapContext:'));
  await expect(loc('.ct-aside')).toContainText('CMP-');
  phase = 'assurance coverage';
  await loc('.ct-footer button').first().click();
  await expect(loc('.cm-assurance tbody tr')).toHaveCount(2);
  await expect(loc('.assurance-work-queue')).toHaveCount(0);
  await page.getByRole('button', { name: 'Güvence işlerini aç', exact: true }).click();
  await expect(loc('.assurance-work-queue').getByRole('searchbox')).toBeVisible();
  await page.getByRole('button', { name: '← Güvence ve Kanıt Kapsamı', exact: true }).click();
  await loc('.cm-assurance select').first().selectOption('approved');
  await expect(loc('.cm-assurance tbody tr')).toHaveCount(0);
  await loc('.cm-assurance select').first().selectOption('missing');
  await expect(loc('.cm-assurance tbody tr')).toHaveCount(2);
  await loc('.ct-footer button').first().click();
  await ready();
  phase = 'partial source state';
  await page.route('**/api/continuity', (r) => r.fulfill({ status: 503, json: { error: 'QA unavailable' } }));
  await refresh();
  await expect(work).toContainText('Kısmi kaynak');
  await expect(loc('.ct-kpis strong').nth(2)).toHaveText('—');
  await page.unroute('**/api/continuity');
  await refresh();
  await expect(work).not.toContainText('Kısmi kaynak');
  phase = 'bilingual responsive and theme layouts';
  for (const lang of ['TR', 'EN']) {
    await loc('.language-switch:visible').getByRole('button', { name: lang, exact: true }).first().click();
    for (const theme of ['light', 'dark']) {
      if ((await loc('html').getAttribute('data-theme')) !== theme)
        await loc('.theme-toggle:visible').first().click();
      for (const width of [1640, 1440, 390]) {
        await page.setViewportSize({ width, height: width === 390 ? 844 : 1050 });
        for (const key of ['1', '2', '3', '4']) {
          await page.keyboard.press(key);
          await expect(loc('.ct-left>.ct-tabs button').nth(Number(key) - 1)).toHaveAttribute(
            'aria-pressed',
            'true',
          );
          assert.ok(await work.evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
          if (width === 1640) await capture(lang + '-' + theme + '-' + key);
        }
        await loc('.ct-kpis button').nth(2).click();
        await expect(loc('.ct-aside [data-kind=untested_control]')).toBeVisible();
        if (width >= 1280)
          assert.ok(
            await work.evaluate(
              (el) =>
                Math.abs(
                  el.querySelector('.ct-left').getBoundingClientRect().bottom -
                    el.querySelector('.ct-aside').getBoundingClientRect().bottom,
                ) < 1,
            ),
          );
      }
      await page.setViewportSize({ width: 1640, height: 1050 });
    }
  }
  assert.deepEqual(errors, []);
  await writeFile(out + '/report.json', JSON.stringify({ screens, errors, phase: 'passed' }));
} catch (error) {
  await page.screenshot({ path: out + '/failure.png' }).catch(() => {});
  await writeFile(out + '/failure.json', JSON.stringify({ phase, errors, message: error.message }));
  throw error;
} finally {
  await browser.close();
}
