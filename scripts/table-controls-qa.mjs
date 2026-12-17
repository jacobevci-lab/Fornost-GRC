import assert from 'node:assert/strict';
import { expect } from '@playwright/test';

// Invoked on the seeded register of the disposable functional QA environment.
export async function checkTableControls(page, lang, theme, email) {
  const tr = lang === 'TR';
  const table = page.locator('.risk-table');
  const bar = page.locator('.bulk-action-bar');
  const pager = page.locator('.record-pagination').first();
  const header = table.locator('th.bulk-checkbox input');
  const boxes = table.locator('tbody .bulk-checkbox input');
  const owner = bar.getByRole('combobox', { name: tr ? 'Sahip' : 'Owner', exact: true });
  const status = bar.locator('select');
  const clear = bar.locator('.bulk-clear');
  const capture = process.env.TABLE_CAPTURE;
  const original = page.viewportSize();
  try {
    await expect(boxes).toHaveCount(10);
    await expect(table.locator('.record-open').first()).toHaveText(/^RSK-/, { useInnerText: true });
    for (const [width, height] of [
      [1440, 900],
      [390, 844],
    ]) {
      await page.setViewportSize({ width, height });
      await pager.locator('select').selectOption('10');
      await header.check();
      await expect(boxes.nth(9)).toBeChecked();
      await header.uncheck();
      await expect(bar).toHaveCount(0);
      for (let i = 0; i < 5; i++) await boxes.nth(i).check();
      await expect(bar.locator('.bulk-count')).toHaveText(tr ? '5 seçili' : '5 selected');
      await expect(header).toHaveJSProperty('indeterminate', true);
      await expect(owner).toHaveAttribute('placeholder', tr ? 'Sahip adı...' : 'Owner name...');
      for (const filled of [false, true]) {
        if (filled) {
          await owner.fill('qa-admin');
          await bar.getByRole('option').filter({ hasText: email }).first().click();
          await status.selectOption('Açık');
        }
        await expect(bar.locator('.bulk-owner>button')).toBeEnabled({ enabled: filled });
        await expect(bar.locator('.bulk-status>button')).toBeEnabled({ enabled: filled });
        await page.evaluate(() => document.fonts.ready);
        const id = [lang, theme, width, filled ? 'filled' : 'empty'].join('-');
        await bar.evaluate((el) => {
          el.parentElement.scrollLeft = 0;
          el.scrollIntoView({ block: 'center' });
        });
        if (capture) await page.screenshot({ path: capture + '/' + id + '.png', animations: 'disabled' });
        const measurements = await page.evaluate(() => {
          const el = (s) => document.querySelector(s);
          const bounds = (e) => e.getBoundingClientRect();
          const controls = [
            ...document.querySelectorAll(
              '.bulk-action-bar :is(button, input, select), .record-pagination :is(button,select)',
            ),
          ].filter((e) => e.getClientRects().length);
          const checks = [...document.querySelectorAll('input:is([type=checkbox],[type=radio])')].filter(
            (e) => e.getClientRects().length,
          );
          const select = el('th.bulk-checkbox'),
            checkbox = select.querySelector('input');
          const box = bounds(checkbox),
            cell = bounds(select);
          const dimensions = (e) => [
            e.tagName,
            e.className,
            ...['x', 'y', 'width', 'height'].map((k) => Math.round(bounds(e)[k])),
          ];
          const lum = (rgb) =>
            rgb
              .match(/[\d.]+/g)
              .slice(0, 3)
              .map((n) => n / (rgb.startsWith('color(') ? 1 : 255))
              .map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4))
              .reduce((v, x, i) => v + x * [0.2126, 0.7152, 0.0722][i], 0);
          const contrast = (e) => {
            let a = lum(getComputedStyle(e).color),
              b = lum(getComputedStyle(e).backgroundColor);
            return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
          };
          return {
            controls: controls.map(dimensions),
            bars: [el('.bulk-action-bar'), el('.record-pagination')].map(dimensions),
            invalid: checks.filter((e) => bounds(e).height !== 15 || bounds(e).width !== 15).map(dimensions),
            center: [
              cell.width,
              box.left + box.width / 2 - cell.left - cell.width / 2,
              box.top + box.height / 2 - cell.top - cell.height / 2,
            ],
            disabled: controls.filter((e) => e.disabled).map((e) => [getComputedStyle(e).opacity, contrast(e)]),
            overflow: document.documentElement.scrollWidth - innerWidth,
            ownerFrame: getComputedStyle(el('.bulk-owner')).borderTopWidth,
            inputFrame: getComputedStyle(el('.bulk-owner input')).borderTopWidth,
            bad: controls
              .filter((e) => {
                const b = bounds(e);
                return b.left < 0 || b.right > innerWidth + 1 || b.height !== 28 || e.scrollWidth > e.clientWidth + 1;
              })
              .map(dimensions),
          };
        });
        console.log(id, 'disabled contrast', measurements.disabled[0][1].toFixed(2));
        assert.deepEqual(measurements.invalid, []);
        assert.deepEqual(measurements.bad, []);
        assert.equal(measurements.ownerFrame, '0px');
        assert.equal(measurements.inputFrame, '1px');
        assert.ok(measurements.disabled.every(([opacity, c]) => opacity === '1' && c >= 4.5));
        const [w, dx, dy] = measurements.center;
        assert.ok(w >= 36 && w <= 40 && Math.abs(dx) <= 1 && Math.abs(dy) <= 1);
        assert.ok(measurements.overflow <= 1);
        if (width === 1440) assert.ok(measurements.bars[0][5] <= 42);
      }
      await pager.evaluate((el) => el.scrollIntoView({ block: 'center' }));
      if (capture)
        await page.screenshot({
          path: capture + '/' + [lang, theme, width, 'pagination'].join('-') + '.png',
          animations: 'disabled',
        });
      await pager.locator('button').last().click();
      await expect(header).toHaveJSProperty('indeterminate', false);
      await expect(pager.locator('[role=status]')).toHaveText(tr ? '11–12 / 12 kayıt' : '11–12 of 12');
      await pager.locator('button').first().click();
      await expect(header).toHaveJSProperty('indeterminate', true);
      await clear.click();
    }
  } finally {
    await page.setViewportSize(original);
  }
}
