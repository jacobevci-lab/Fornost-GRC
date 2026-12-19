// Use a fresh, disposable local database.
import { chromium, expect } from '@playwright/test';
import assert from 'node:assert/strict';
import { qaPassword } from './qa-credentials.mjs';
const origin = 'http://127.0.0.1:4173';
const browser = await chromium.launch({ executablePath: process.env.QA_CHROMIUM_PATH || undefined }),
  ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } }),
  page = await ctx.newPage();
const errors = [];

page.on('console', (message) => {
  if (message.type() === 'error') errors.push(message.text().slice(0, 140));
});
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
  const tr = name === 'Bağlantılı GRC Haritası';
  const group = loc('#nav-group-overview');
  const trigger = loc('nav button[aria-controls="nav-group-overview"]');
  const label = tr ? 'GENEL BAKIŞ' : 'OVERVIEW';
  await expect(trigger).toContainText(label);
  if ((await trigger.getAttribute('aria-expanded')) === 'false') await trigger.click();
  await expect(group.locator('button')).toHaveText(
    tr ? ['Gösterge Paneli', 'Benim İşlerim', name] : ['Dashboard', 'My Work', name],
  );
  const selector = 'button[aria-label="' + name + '"]';
  await expect(loc('nav ' + selector)).toHaveCount(1);
  const target = group.locator(selector);
  await target.click();
  await expect(loc('main>header h1')).toHaveText(name);
  await expect(target).toHaveAttribute('aria-current', 'page');
  await expect(loc('main>header')).toContainText('Fornost / ' + label);
}
page.setDefaultTimeout(12000);
try {
  if (process.env.FORNOST_QA_BOOTSTRAP)
    await ctx.addCookies([
      { name: 'fornost_bootstrap_auth', url: origin, value: process.env.FORNOST_QA_BOOTSTRAP },
    ]);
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
    const ctl = await create('Kontroller', {
      controlRef: 'MFA-QA',
      controlTitle: 'QA control',
      owner: email,
      frequency: 'Aylık',
      implementation: 'Uygulanıyor',
      status: 'Aktif',
      processLink: bia,
    });
    await create('Kanıtlar', {
      evidenceTitle: 'QA evidence',
      owner: email,
      period: '2026',
      controlRef: ctl,
      status: 'Taslak',
    });
    const controls = [];
    for (let i = 0; i < 3; i++)
      controls.push(
        await create('Kontroller', {
          controlRef: 'QA-' + i,
          controlTitle: 'Branch ' + i,
          owner: email,
          frequency: 'Aylık',
          implementation: 'Planlandı',
          status: 'Taslak',
        }),
      );
    for (let i = 0; i < 12; i++)
      await create('Risk Assessment', {
        title: 'QA Risk ' + i,
        existingControls: controls[11 - i],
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
      if (theme === 'light') {
        const dashboard = tr ? 'Gösterge Paneli' : 'Dashboard';
        const overview = loc('nav button[aria-controls="nav-group-overview"]');
        if ((await overview.getAttribute('aria-expanded')) === 'false') await overview.click();
        await loc('#nav-group-overview').getByRole('button', { name: dashboard, exact: true }).click();
        await loc('.executive-kpi')
          .filter({ hasText: tr ? 'Zincir Kapsaması' : 'Chain Coverage' })
          .click();
        await expect(loc('.ct-aside .ct-tabs button').last()).toHaveAttribute('aria-pressed', 'true', {
          timeout: 45000,
        });
        await loc('#nav-group-overview').getByRole('button', { name: dashboard, exact: true }).click();
        await expect(loc('.ct-stage')).toHaveCount(0);
      }
      await nav(tr ? 'Bağlantılı GRC Haritası' : 'Connected GRC Map');
      const ready = async () => loc('.ct-stage').waitFor({ timeout: 45000 });
      await loc('.ct-root .ct-top').waitFor({ timeout: 45000 });
      await page.keyboard.press('1');
      await expect(loc('.ct-spine')).toBeVisible();
      for (const [key, selector] of [
        ['2', '.ct-stage'],
        ['3', '.ct-radar'],
        ['4', '.ct-matrix'],
        ['1', '.ct-spine'],
      ]) {
        await page.keyboard.press(key);
        await expect(loc(selector)).toBeVisible();
      }
      await page.keyboard.press('2');
      await ready();
      const card = loc('.ct-card[data-focused=true]');
      await expect(card.locator('.ct-id')).toHaveText(/^RSK-/);
      await expect(loc('.ct-kpis button')).toHaveCount(4);
      await expect(loc('.ct-filters>div:first-child button')).toHaveCount(5);
      await expect(loc('.ct-heading h2')).toHaveCount(0);
      const screenshot = async (name) => {
        if (process.env.TOPOLOGY_CAPTURE)
          await page.screenshot({ path: process.env.TOPOLOGY_CAPTURE + '/' + lang + theme + name + '.png' });
      };
      await expect(card.locator('.ct-id')).toBeVisible();
      await screenshot('map');
      await loc('.ct-tools button').filter({ hasText: 'What-If' }).click();
      await expect(loc('.ct-simulation')).toBeVisible();
      await expect(loc('.ct-top button.ct-primary')).toHaveCount(0);
      for (let lens = 0; lens < 5; lens++) await loc('.ct-tools select').first().selectOption(String(lens));
      await loc('.ct-tools button').filter({ hasText: 'What-If' }).click();
      await page.setViewportSize({ width: 390, height: 844 });
      for (const key of ['1', '2', '3', '4']) {
        await page.keyboard.press(key);
        await expect(loc('.ct-left>.ct-tabs button').nth(Number(key) - 1)).toHaveAttribute(
          'aria-pressed',
          'true',
        );
        assert.ok(
          await loc('.ct-root')
            .first()
            .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
        );
        await screenshot('mobile-' + key);
      }
      await page.setViewportSize({ width: 1600, height: 1000 });
      await page.keyboard.press('2');
      if (theme === 'dark') {
        await page.setViewportSize({ width: 820, height: 950 });
        await expect(loc('.ct-viewport')).toBeVisible();
        assert.ok(await loc('.ct-grid').evaluate((e) => e.scrollWidth <= e.clientWidth + 1));
        await screenshot('narrow');
        await page.setViewportSize({ width: 1600, height: 1000 });
      }
      await loc('.ct-kpis button').first().click();
      await expect(loc('.ct-lane')).toHaveCount(5);
      await loc('.ct-tools button').first().click();
      await btn('.ct-tools', tr ? 'Yakınlaştır' : 'Zoom in').click();
      await loc('.ct-tools button').last().click();
      await loc('.ct-kpis button').nth(2).click();
      const gap = loc('[data-kind=missing_control]').first();
      await gap.locator('button').last().click();
      const form = loc('.ct-dialog');
      await expect(form.locator('select').first()).toHaveValue('control');
      await expect(form.locator('select').last()).toHaveValue('mitigated_by');
      await expect(form.locator('select').last().locator('option')).toHaveCount(12);
      await form.locator('button[type=button]:visible').last().click();
      await gap.locator('button').first().click();
      const active = await card.locator('.ct-id').textContent();
      await loc('.ct-ghost').filter({ hasText: active }).click();
      await form.locator('input').last().fill('QA control');
      await form.locator('[role=option]').first().click();
      const submit = async () => {
        const response = page.waitForResponse(
          (r) => r.url().endsWith('/api/connected-grc/links') && r.request().method() === 'POST',
        );
        await form.locator('button[type=submit]').click();
        const r = await response;
        assert.ok(r.ok(), 'Link write status ' + r.status());
        await expect(form).toHaveCount(0);
        await ready();
      };
      await submit();
      await btn('.ct-tools', tr ? 'Geri Al' : 'Undo').click();
      await expect(loc('.ct-ghost').filter({ hasText: active })).toHaveCount(1);
      await btn('.ct-tools', tr ? 'İleri Al' : 'Redo').click();
      await ready();
      await expect(loc('.ct-ghost').filter({ hasText: active })).toHaveCount(0);
      await expect(loc('.ct-card .ct-id').filter({ hasText: /CTL-/ }).first()).toBeVisible();
      const viewport = loc('.ct-viewport');
      const tools = loc('.ct-tools button');
      for (const [width, height] of [
        [1440, 900],
        [1920, 1080],
      ]) {
        await page.setViewportSize({ width, height });
        for (const scope of [false, true]) {
          await tools.nth(Number(scope)).click();
          for (const cluster of await loc('.ct-clusters button').all())
            if ((await cluster.getAttribute('aria-expanded')) === 'false') await cluster.click();
          await tools.last().click();
          await page.mouse.move(5, 5);
          await expect(loc('.ct-filters select option')).toHaveCount(13);
          await loc('.ct-filters select').selectOption('bia');
          await expect(loc('.ct-filters>div:last-child button').first()).toContainText('BIA-');
          await loc('.ct-filters button').nth(1).click();
          await expect(loc('.ct-filters>div:last-child button').first()).toContainText('RSK-');
          await expect(loc('.ct-filters select')).toHaveValue('');
          await loc('.ct-filters button').first().click();
          await expect(loc('.ct-stage g[data-direct=true] text')).toHaveCount(2);
          await expect(loc('.ct-stage g[data-direct=false]').first()).toHaveAttribute('opacity', '0.19');
          await expect(loc('.ct-card .ct-main .ct-id').first()).toBeVisible();
          if (scope) await expect(loc('.ct-lane')).toHaveCount(5);
          await expect
            .poll(() =>
              viewport.evaluate((el) => {
                const bounds = (s) => document.querySelector(s).getBoundingClientRect();
                const box = el.getBoundingClientRect();
                const panel = bounds('.ct-panel');
                return (
                  panel.height >= 600 &&
                  Math.abs(panel.bottom - bounds('.ct-aside').bottom) < 1 &&
                  Math.abs(box.bottom - bounds('.ct-legend').top) < 1 &&
                  Math.abs(panel.bottom - bounds('.ct-legend').bottom) <= 1 &&
                  el.scrollWidth <= el.clientWidth + 1 &&
                  el.scrollHeight <= el.clientHeight + 1 &&
                  [...el.querySelectorAll('.ct-lane')].every(
                    (l) => Math.abs(l.getBoundingClientRect().height - box.height) < 1,
                  )
                );
              }),
            )
            .toBe(true);
          const rows = await loc('.ct-card').evaluateAll((cards) =>
            cards.map((el) => ({
              code: el.querySelector('.ct-id').textContent,
              y: el.getBoundingClientRect().top,
              focus: el.dataset.focused === 'true',
            })),
          );
          const top = rows.find((r) => r.focus).y;
          for (const prefix of ['AST-', 'CTL-', 'EVD-'])
            assert.ok(rows.some((r) => r.code.startsWith(prefix) && Math.abs(r.y - top) < 1));
          if (scope) {
            const links = await loc('.ct-stage path[role=button]').evaluateAll((paths) =>
              paths
                .map((p) => p.getAttribute('aria-label').split(' → '))
                .filter(([a, , b]) => a.startsWith('RSK-') && b.startsWith('CTL-')),
            );
            const pos = (code) => rows.find((r) => r.code === code).y;
            const crosses = (compare) =>
              links.reduce(
                (sum, [a, , b], i) =>
                  sum + links.slice(i + 1).filter(([c, , d]) => compare(a, c) * compare(b, d) < 0).length,
                0,
              );
            const before = crosses((a, b) => a.localeCompare(b)),
              after = crosses((a, b) => pos(a) - pos(b));
            assert.ok(after < before, JSON.stringify({ before, after, links }));
            console.log('crossings', before, after);
          }
          await screenshot(width + (scope ? 'scope' : 'focus'));
          for (let i = 0; i < 11 && (await btn('.ct-tools', tr ? 'Yakınlaştır' : 'Zoom in').isEnabled()); i++)
            await btn('.ct-tools', tr ? 'Yakınlaştır' : 'Zoom in').click();
          await viewport.scrollIntoViewIfNeeded();
          await viewport.evaluate((el) => el.scrollTo(0, 0));
          const box = await viewport.boundingBox();
          await page.mouse.move(box.x + 180, box.y + 9);
          await page.mouse.down();
          await expect(viewport).toHaveAttribute('data-panning', 'true');
          await page.mouse.move(box.x + 90, box.y + (scope ? -61 : 9), { steps: 5 });
          await page.mouse.up();
          await expect(viewport).toHaveAttribute('data-panning', 'false');
          assert.ok(
            await viewport.evaluate((el, both) => el.scrollLeft > 40 && (!both || el.scrollTop > 30), scope),
          );
          await tools.last().click();
          console.log('PASS layout', lang, theme, width, scope ? 'scope' : 'focus');
        }
      }
      await tools.first().click();
      await page.setViewportSize({ width: 1600, height: 1000 });
      await screenshot('linked');
      await loc('.ct-top button.ct-primary').click();
      await form.locator('input').last().fill('QA control');
      await form.locator('[role=option]').first().click();
      await expect(form.locator('select').last()).toHaveValue('mitigated_by');
      await expect(form.locator('button[type=submit]')).toBeDisabled();
      await page.keyboard.press('Escape');
      await card.hover();
      await expect(loc('.ct-stage svg text').first()).toBeVisible();

      const path = loc('.ct-stage path[role=button]');
      const edge = loc('.ct-stage path[aria-label^="' + active + '"]').first();
      assert.ok((await path.count()) >= 2);
      const pt = await edge.evaluate((path) => {
        const pos = path.getPointAtLength(path.getTotalLength() / 2).matrixTransform(path.getScreenCTM());
        return { x: pos.x, y: pos.y };
      });
      await page.mouse.click(pt.x, pt.y);
      await expect(loc('.ct-selected')).toContainText('CTL-');
      await page.keyboard.press('3');
      await expect(loc('.ct-dot[aria-pressed=true]')).toContainText(active);
      await page.keyboard.press('4');
      await expect(loc('.ct-matrix')).toContainText('CTL-');
      await loc('.ct-selected .ct-trash').click();
      await btn('.ct-dialog', tr ? 'Bağlantıyı Kaldır' : 'Remove link').click();
      await expect(form).toHaveCount(0);
      await page.keyboard.press('2');
      await ready();
      await expect(loc('.ct-ghost').filter({ hasText: active })).toHaveCount(1);
      await loc('.ct-top input').fill(active);
      await loc('.ct-top [role=option]').first().click();
      await card.locator('.ct-open').click();
      await expect(loc('.record-inspector').first()).toBeVisible({ timeout: 20000 });
      await expect(loc('.record-inspector').first()).toContainText(active);
      console.log('PASS', lang, theme);
    }
  const reviewer = 'map-reviewer@fornost.test';
  await api('users', { email: reviewer, name: 'Map Reviewer', role: 'Editor', password: qaPassword() });
  await api('evidence-automation', {
    action: 'save-source',
    name: 'QA isolated source',
    vendor: 'Custom',
    category: 'Custom',
    driver: 'rest-json',
    baseUrl: 'https://fixture.example/status',
    authType: 'none',
  });
  await nav('Connected GRC Map');
  await loc('.ct-kpis button').nth(2).click();
  for (const [kind, field, title] of [
    ['missing_control', 'frequency', 'QA new control'],
    ['missing_evidence', 'period', 'QA evidence review'],
  ]) {
    const solve = loc('[data-kind=' + kind + ']').first();
    await solve.locator('button').last().click();
    await loc('dialog .ct-tabs button').last().click();
    await loc('dialog input[name=name]').fill(title);
    await loc('dialog input[name=' + field + ']').fill(field === 'period' ? '2026' : 'Monthly');
    const response = page.waitForResponse(
      (r) => r.url().endsWith('/api/grc') && r.request().method() === 'POST',
    );
    await loc('dialog button[type=submit]').click();
    assert.equal((await response).status(), 201);
    await expect(loc('.ct-dialog')).toHaveCount(0);
    await loc('.ct-kpis button').nth(2).click();
  }
  const testGap = loc('[data-kind=untested_control]').first();
  await testGap.locator('button').last().click();
  await loc('dialog .ct-tabs button').last().click();
  await loc('dialog input[name=name]').fill('QA automated test');
  await loc('dialog select[name=source]').selectOption({ index: 1 });
  await loc('dialog input[name=path]').fill('status');
  await loc('dialog input[name=reviewer]').fill(email);
  await loc('dialog button[type=submit]').click();
  await expect(loc('dialog [role=alert]')).toBeVisible();
  await loc('dialog input[name=reviewer]').fill(reviewer);
  const saveTest = page.waitForResponse(
    (r) => r.url().endsWith('/api/evidence-automation') && r.request().method() === 'POST',
  );
  await loc('dialog button[type=submit]').click();
  assert.ok((await saveTest).ok());
  await expect(loc('.ct-dialog')).toHaveCount(0);
  await expect(loc('.ct-aside')).toContainText('QA automated test');
  console.log('PASS quick create and link, independent reviewer');
  await page.keyboard.press('Control+k');
  await loc('.command-palette header input').fill('RSK-001');
  await loc('.command-palette button').filter({ hasText: 'Focus on map' }).click();
  await expect(loc('.ct-summary .ct-id')).toHaveText('RSK-001');
  for (const ext of ['svg', 'json', 'md']) {
    const download = page.waitForEvent('download');
    await loc('.ct-left select').filter({ hasText: 'Export' }).selectOption(ext);
    const file = await download;
    assert.equal(await file.failure(), null);
    assert.ok(file.suggestedFilename().endsWith('.' + ext));
  }
  console.log('PASS focus from command palette, downloads');
  const viewer = 'map-viewer@fornost.test';
  await api('users', { email: viewer, name: 'Map Viewer', role: 'Viewer', password: qaPassword() });
  for (const [account, role] of [
    [viewer, 'Viewer'],
    [reviewer, 'Editor'],
  ]) {
    // 1440x900 at 80% produces a 1800x1125 CSS viewport.
    const session = await browser.newContext({
      viewport: { width: 1800, height: 1125 },
      deviceScaleFactor: 0.8,
    });
    const login = await session.request.post(origin + '/api/auth', {
      headers: { origin },
      data: { action: 'login', email: account, password: qaPassword() },
    });
    assert.ok(login.ok(), 'Local sign-in: ' + role);
    const check = await session.newPage();
    check.on('pageerror', (error) => errors.push(error.message.slice(0, 140)));
    check.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text().slice(0, 140));
    });
    await check.goto(origin, { waitUntil: 'domcontentloaded' });
    const trigger = check.locator('nav button[aria-controls=nav-group-overview]');
    await trigger.waitFor();
    if ((await trigger.getAttribute('aria-expanded')) === 'false') await trigger.click();
    await check
      .locator('#nav-group-overview button')
      .filter({ hasText: /Bağlantılı GRC|Connected GRC/ })
      .click();
    await check.locator('.ct-spine').waitFor();
    await expect(check.locator('.ct-top button.ct-primary')).toHaveCount(role === 'Editor' ? 1 : 0);
    for (const key of ['1', '2', '3', '4']) {
      await check.keyboard.press(key);
      await expect(check.locator('.ct-left>.ct-tabs button').nth(Number(key) - 1)).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      if (role === 'Viewer')
        await expect(check.locator('.ct-trash,.ct-missing,.ct-ghost:enabled')).toHaveCount(0);
    }
    await session.close();
    console.log('PASS 80% viewport permissions', role);
  }
  assert.deepEqual(errors, []);
} catch (e) {
  if (process.env.TOPOLOGY_CAPTURE)
    await page
      .screenshot({ path: process.env.TOPOLOGY_CAPTURE + '/failure.png', timeout: 5000 })
      .catch(() => {});
  console.error(errors, (await loc('main').innerText()).slice(-750));
  throw e;
} finally {
  await browser.close();
}
