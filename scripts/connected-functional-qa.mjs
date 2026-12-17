// Run only against a disposable local database. The KRI series is a read fixture.
import { chromium, expect } from '@playwright/test';
import assert from 'node:assert/strict';
import { checkTableControls } from './table-controls-qa.mjs';
import { qaPassword } from './qa-credentials.mjs';
const origin = 'http://127.0.0.1:4173';
const browser = await chromium.launch({ executablePath: process.env.QA_CHROMIUM_PATH || undefined }),
  ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } }),
  page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message.slice(0, 140)));
async function api(path, data) {
  const response = await ctx.request.fetch(origin + '/api/' + path, {
    headers: { origin },
    method: data ? 'POST' : 'GET',
    data,
    timeout: 90000,
  });
  if (!response.ok()) throw Error(path + ' ' + response.status());
  return response.json();
}
const loc = (s) => page.locator(s),
  btn = (s, re) => loc(s).getByRole('button', { name: re });
async function nav(name) {
  const target = loc('nav button[aria-label="' + name + '"]').first();
  const trigger = loc('nav .nav-group')
    .filter({ has: loc('button[aria-label="' + name + '"]') })
    .locator('.nav-group-trigger');
  if ((await trigger.getAttribute('aria-expanded')) === 'false') await trigger.click();
  await target.click();
  await expect(loc('main>header h1')).toHaveText(name);
}
page.setDefaultTimeout(18000);
const check = async (label, fn) => {
  try {
    await fn();
    console.log('PASS', label);
  } catch (e) {
    errors.push(label);
    console.log('FAIL', label, e.message.slice(0, 850));
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await closeModal();
  }
};
async function closeModal() {
  const close = loc('[role=dialog]:visible .modal-head button,dialog[open] header button').last();
  if (await close.count()) await close.click();
}
const mock = {
  linkedRecords: [],
  riskRefs: [],
  id: 'a',
  code: 'KRI-001',
  status: 'approved',
  category: 'cyber',
  statement: 'Local test',
  kriName: 'API errors',
  direction: 'upper',
  metricUnit: '%',
  appetiteTarget: 1,
  warningThreshold: 2,
  breachThreshold: 3,
  validFrom: '2025-01-01',
  validUntil: '2035-01-01',
  frequencyDays: 30,
  latestValue: 2,
  attention: 'warning',
  latestBand: 'warning',
  owner: 'qa-admin@fornost.test',
  reviewer: 'independent@fornost.test',
};
await page.route('**/api/risk-appetite', (r) =>
  r.fulfill({
    json: {
      appetites: [mock],
      measurements: [1, 2].map((i) => ({
        id: 'm' + i,
        appetiteId: 'a',
        periodEnd: '2026-01-0' + i,
        value: i,
        band: 'green',
      })),
      scenarios: [],
      breaches: [],
      snapshots: [],
      linkedRisks: [],
      summary: {
        total: 1,
        approved: 1,
        breached: 0,
        warning: 1,
        measurementDue: 0,
        openBreaches: 0,
        overdueBreaches: 0,
        scenarioAtRisk: 0,
      },
    },
  }),
);
try {
  const email = 'qa-admin@fornost.test',
    state = await api('auth');
  assert.ok(state.bootstrapRequired, 'Run on a fresh disposable database only');
  await api('auth', {
    action: 'bootstrap',
    name: 'Local QA',
    email,
    password: qaPassword(),
  });
  const create = async (module, data) => (await api('grc', { module, data })).id;
  const records = await api('grc');
  assert.ok(
    records.rows.every(
      (row) => row.module !== 'Risk Assessment' || /^QA Risk [0-9]+$/.test(JSON.parse(row.data_json).title),
    ),
    'Use disposable QA data',
  );
  if (!records.rows.length) {
    const asset = await create('Varlık Envanteri', {
      title: 'QA Asset',
      assetType: 'Yazılım',
      businessUnit: 'Bilgi Teknolojileri',
      owner: email,
      criticality: 'Yüksek',
      status: 'Aktif',
    });
    const bia = await create('BIA', {
      process: 'QA Recovery',
      processCategory: 'Operasyonel Süreç',
      businessUnit: 'Bilgi Teknolojileri',
      owner: email,
      criticality: 'Yüksek',
      asset,
      rto: '4',
      rpo: '1',
      mtpd: '6',
      financialImpact24h: 1200,
      status: 'Taslak',
    });
    await create('Kontroller', {
      controlRef: 'MFA-QA',
      controlTitle: 'QA control',
      owner: email,
      frequency: 'Aylık',
      implementation: 'Uygulanıyor',
      status: 'Aktif',
      processLink: bia,
    });
    for (let i = 0; i < 12; i++)
      await create('Risk Assessment', {
        title: 'QA Risk ' + i,
        category: 'Operasyonel',
        businessUnit: 'Bilgi Teknolojileri',
        inherentLikelihood: 3,
        inherentImpact: 4,
        treatment: 'Azalt',
        owner: email,
        asset,
        status: 'Değerlendiriliyor',
        nextReview: '2026-01-01',
        fair: { currency: 'TRY', tef: 4, vulnerability: 25, minimum: 10, likely: 20, maximum: 60 },
      });
  }
  console.log('fixtures ready');
  await page.goto(origin, { waitUntil: 'domcontentloaded', timeout: 240000 });
  await loc('.shell').waitFor({ timeout: 240000 });
  for (const lang of ['TR', 'EN'])
    for (const theme of ['light', 'dark']) {
      const tr = lang === 'TR';
      await loc('.language-switch:visible').getByRole('button', { name: lang, exact: true }).first().click();
      if ((await loc('html').getAttribute('data-theme')) !== theme)
        await loc('.theme-toggle:visible').first().click();
      await expect(loc('html')).toHaveAttribute('data-theme', theme);
      console.log('mode', lang, theme);
      await check('notifications', async () => {
        if (tr && theme === 'light') await expect(loc('.partial-source')).toBeVisible();
        await loc('.notification-bell').click();
        await btn('.notification-center', tr ? 'Kritik' : 'Critical').click();
        await btn('.notification-center', tr ? 'Tümü' : 'All')
          .first()
          .click();
        if (tr && theme === 'light') {
          await loc('.notification-center li[data-unread=true] button:last-child').first().click();
          await expect(loc('.notification-center li[data-unread=false]').first()).toBeVisible();
          await loc('.notification-filters button').last().click();
          await expect(loc('.notification-center li[data-unread=true]')).toHaveCount(0);
        }
        await loc('.notification-center .modal-head button').click();
      });
      await check('risk/simulation', async () => {
        await nav(tr ? 'Risk Değerlendirmesi' : 'Risk Assessment');
        await expect(loc('.fair-quant').first()).toContainText('≈', { timeout: 20000 });
        await loc('.risk-table .row-actions button').first().click();
        await loc('summary').filter({ hasText: 'FAIR · PERT' }).first().click();
        await expect(loc('[name=fair-tef]')).toHaveValue('4');
        await loc('[name=fair-minimum]').fill('90');
        assert.equal(await loc('[name=fair-maximum]').evaluate((e) => e.checkValidity()), false);
        await loc('.record-dialog .modal-head button').click();
      });
      await check('pagination/bulk', async () => {
        const table = loc('.risk-table');
        await expect(table.locator('tbody tr')).toHaveCount(10);
        for (const n of ['25', '50']) {
          await loc('.record-pagination select').first().selectOption(n);
          await expect(table.locator('tbody tr')).toHaveCount(12);
        }
        await table.locator('tbody input[type=checkbox]').first().check();
        await table.locator('tbody input[type=checkbox]').nth(1).check();
        await expect(loc('.bulk-action-bar')).toBeVisible();
        await loc('.bulk-action-bar select').first().selectOption('Açık');
        await loc('.record-pagination select').first().selectOption('10');
        await btn('.bulk-action-bar', tr ? 'Seçimi temizle' : 'Clear selection').click();
      });
      if (process.env.TABLE_CAPTURE) await check('table controls', () => checkTableControls(page,lang,theme,email));
      await check('record jump', async () => {
        const code = (await loc('.risk-table .record-open').first().textContent()).trim();
        await page.keyboard.press('Control+k');
        await loc('.command-palette header input, .command-palette [role=combobox]').first().fill(code);
        await loc('#record-search-results [role=option]').first().click();
        await expect(loc('.record-inspector')).toContainText(code, { timeout: 20000 });
      });
      await check('BIA', async () => {
        await nav(tr ? 'İş Etki Analizi (BIA)' : 'Business Impact Analysis (BIA)');
        await loc('.bia-table .row-actions button').first().click();
        await expect(loc('[name=financialImpact24h]')).toHaveValue('1200');
        await loc('[name=rpo]').fill('5');
        await expect(loc('.bia-warning').first()).toBeVisible();
        await loc('[name=rpo]').fill('1');
        await loc('[name=mtpd]').fill('2');
        await expect(loc('.bia-warning').first()).toBeVisible();
        await loc('.record-dialog .modal-head button').click();
      });
      await check('BCP', async () => {
        await btn('.bia-table', tr ? /Plan Oluştur/ : /Create plan/)
          .first()
          .click();
        await loc('.continuity-form [name=rtoHours]').fill('5');
        await expect(loc('.continuity-form .bia-warning').first()).toContainText('BIA');
        await page.keyboard.press('Escape');
        await closeModal();
      });
      await check('control/partial', async () => {
        await nav(tr ? 'Kontrol Kütüphanesi' : 'Control Library');
        await expect(loc('.partial-source')).toBeVisible();
      });
      await check('evidence', async () => {
        await nav(tr ? 'Kanıt Kütüphanesi' : 'Evidence Library');
        await loc('.module-head .workspace-create').click();
        await loc('.ev-drop summary').click();
        await loc('.ev-drop select').selectOption('json');
        await loc('.ev-drop textarea').fill('{"a":1}');
        await btn('.ev-drop', tr ? 'Metni kanıt olarak hazırla' : 'Prepare text as evidence').click();
        await expect(loc('.ev-drop code')).toHaveText(
          '015abd7f5cc57a2dd94b7590f04ad8084273905ee33ec5cebeae62276a97f862',
        );
        await loc('.record-dialog .modal-head button').click();
      });
      await check('KRI', async () => {
        await nav(tr ? 'Risk İştahı ve KRI' : 'Risk Appetite & KRI');
        await expect(loc('.partial-source')).toBeVisible();
        await btn('.rap-card', tr ? 'Detay' : 'Details')
          .first()
          .click();
        await expect(loc('.rap-detail svg circle')).toHaveCount(2);
        await btn('.rap-detail', tr ? /Yeni Dönem/ : /Add new period/).click();
        await expect(loc('.rap-form select').first()).toHaveValue('a');
        await page.keyboard.press('Escape');
        await closeModal();
      });
      await check('ghost gap', async () => {
        await nav(tr ? 'Bağlantılı GRC Haritası' : 'Connected GRC Map');
        await loc('.ct-ghost[data-ghost=true]').first().click({ timeout: 30000 });
        await expect(loc('.ct-dialog')).toBeVisible();
        await expect(loc('.ct-dialog select').first().locator('option:checked')).toHaveText(
          tr ? /Kanıtlar|Kontroller/ : /Evidence|Controls/,
        );
        await page.keyboard.press('Escape');
        await closeModal();
      });
      await check('SoA', async () => {
        await nav(tr ? 'Uyum Yönetimi' : 'Compliance Management');
        await loc('.posture-strip-head').waitFor();
        if (!(await loc('.posture-column').count()))
          await btn('.posture-catalog-strip', /ISO 27001/)
            .first()
            .click();
        for (const format of ['CSV', 'HTML']) {
          const [d] = await Promise.all([
            page.waitForEvent('download'),
            btn('.posture-program-heading', new RegExp(format)).first().click(),
          ]);
          assert.ok(d.suggestedFilename().endsWith('.' + format.toLowerCase()));
        }
      });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
    }
  await check('bulk write and reload', async () => {
    await nav('Risk Assessment');
    const table = loc('.risk-table');
    for (const state of ['Açık', 'Değerlendiriliyor']) {
      await table.locator('tbody input[type=checkbox]').first().check();
      await table.locator('tbody input[type=checkbox]').nth(1).check();
      await loc('.bulk-action-bar select').first().selectOption(state);
      page.once('dialog', (d) => d.accept());
      await btn('.bulk-action-bar', 'Change status').click();
      await expect(loc('.bulk-action-bar')).toHaveCount(0, { timeout: 20000 });
      const saved = await api('grc');
      assert.equal(
        saved.rows.filter((r) => r.module === 'Risk Assessment' && JSON.parse(r.data_json).status === 'Açık')
          .length,
        state === 'Açık' ? 2 : 0,
      );
      await expect(table.locator('tbody tr')).toHaveCount(10);
    }
  });
  await check('assign owner and delete disposable records', async () => {
    const table = loc('.risk-table');
    const choosePair = async () => {
      await table.locator('tbody input[type=checkbox]').first().check();
      await table.locator('tbody input[type=checkbox]').nth(1).check();
    };
    await choosePair();
    await loc('.bulk-action-bar input[role=combobox]').first().fill('qa-admin');
    await loc('.bulk-action-bar [role=option]').filter({ hasText: email }).first().click();
    page.once('dialog', (d) => d.accept());
    await btn('.bulk-action-bar', 'Assign owner').click();
    await expect(loc('.bulk-action-bar')).toHaveCount(0, { timeout: 20000 });
    const owned = (await api('grc')).rows.filter(
      (r) => r.module === 'Risk Assessment' && JSON.parse(r.data_json).ownerEmail === email,
    );
    assert.equal(owned.length, 2);
    await expect(table.locator('tbody tr')).toHaveCount(10);
    await choosePair();
    page.once('dialog', (d) => (d.type() === 'confirm' && /RSK-/.test(d.message()) ? d.accept() : d.dismiss()));
    await btn('.bulk-action-bar', 'Delete selected').click();
    await expect(loc('.bulk-action-bar')).toHaveCount(0, { timeout: 20000 });
    assert.equal((await api('grc')).rows.filter((r) => r.module === 'Risk Assessment').length, 10);
  });
  console.log('errors', errors.slice(0, 6));
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
