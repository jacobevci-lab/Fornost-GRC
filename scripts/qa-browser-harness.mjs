// Shared by the production scanners. Never put Access credentials on a whole
// browser context: that also sends them to analytics and other external hosts.
const pageStates = new WeakMap();

function observeReads(page, baseUrl) {
  const origin = new URL(baseUrl).origin;
  const state = { pending: new Set(), changedAt: Date.now() };
  pageStates.set(page, state);
  page.on('request', request => {
    const url = new URL(request.url());
    if (request.method() === 'GET' && url.origin === origin && url.pathname.startsWith('/api/')) {
      state.pending.add(request);
      state.changedAt = Date.now();
    }
  });
  const finish = request => {
    if (state.pending.delete(request)) state.changedAt = Date.now();
  };
  page.on('requestfinished', finish);
  page.on('requestfailed', finish);
}

export async function createQaContext(browser, baseUrl, accessHeaders, options = {}) {
  if (options.extraHTTPHeaders) throw new Error('Use per-request headers, not context-wide QA credentials');
  const origin = new URL(baseUrl).origin;
  const context = await browser.newContext(options);
  if (Object.keys(accessHeaders).length) {
    await context.route(url => url.origin === origin, route => route.continue({
      headers: { ...route.request().headers(), ...accessHeaders },
    }));
  }
  context.on('page', page => observeReads(page, baseUrl));
  return context;
}

export async function waitForQaIdle(page, { timeout = 20000 } = {}) {
  const state = pageStates.get(page);
  if (!state) throw new Error('QA page must be created by createQaContext before navigation');
  const startedAt = Date.now();
  // Workspaces debounce their initial fetch for up to 300ms. An empty request
  // set immediately after navigation is not evidence of a loaded destination.
  await page.waitForTimeout(350);
  let busy = 0;
  while (Date.now() - startedAt < timeout) {
    busy = await page.locator('main [aria-busy="true"]:visible, #fornost-ai-panel[aria-busy="true"]:visible').count();
    if (!state.pending.size && !busy && Date.now() - state.changedAt >= 200) {
      await page.evaluate(() => document.fonts.ready);
      // Allow the final response-driven React commit, then re-check both signals.
      await page.waitForTimeout(120);
      if (!state.pending.size && !(await page.locator('main [aria-busy="true"]:visible').count())) return;
    }
    await page.waitForTimeout(50);
  }
  const pending = [...state.pending].map(request => new URL(request.url()).pathname);
  throw new Error(`Workspace did not finish loading: busy=${busy}, pending=${JSON.stringify(pending)}`);
}

// Screenshots and accessibility scans take place after the preceding idle
// check. A periodic session probe can begin during that work. Drain it before
// teardown so the scanner does not cancel a valid in-flight application read.
// Keep observers attached: real failures remain reportable, and a stalled page
// rejects instead of being closed and silently treated as successfully scanned.
export async function closeQaContext(context, options = {}) {
  for (const page of context.pages()) {
    if (!page.isClosed()) await waitForQaIdle(page, options);
  }
  await context.close();
}

export async function switchQaLocale(page, locale) {
  // Session restoration briefly renders the login switch. Wait for the
  // authenticated header before changing the workspace locale.
  await page.locator("main > header h1").waitFor({ state: "visible" });
  await waitForQaIdle(page);
  if ((await page.locator('html').getAttribute('lang')) !== locale) {
    await page.locator('main > header .language-switch:visible').getByRole('button', { name: locale.toUpperCase(), exact: true }).click();
    await page.waitForFunction(expected => document.documentElement.lang === expected, locale, { timeout: 5000 });
  }
  await waitForQaIdle(page);
}

export async function openQaModule(page, label) {
  // A restored mobile page may still be showing the sign-in gate when reload resolves.
  await page.locator("main > header h1").waitFor({state:"visible"});
  // Drain reads started by an in-module return before navigating away.
  await waitForQaIdle(page);
  const closeAssistant = page.locator('#fornost-ai-panel .fornost-ai-head button[data-escape-close]');
  if (await closeAssistant.isVisible()) await closeAssistant.click();
  const mobile = page.locator('.mobile-nav-toggle');
  if (await mobile.isVisible() && await mobile.getAttribute('aria-expanded') !== 'true') await mobile.click();
  const group = page.locator('#fornost-navigation .nav-group').filter({
    has: page.getByRole('button', { name: label, exact: true, includeHidden: true }),
  });
  const item = group.locator('.nav-group-items').getByRole('button', { name: label, exact: true, includeHidden: true });
  // Icons mode displays every item and hides group headings. Only expand a
  // group when its destination is actually hidden, as in the full menu.
  if (!(await item.isVisible())) {
    const trigger = group.locator('.nav-group-trigger');
    if (await trigger.getAttribute('aria-expanded') !== 'true') await trigger.click();
  }
  await item.click();
  if (label === 'Ask Fornost') await page.locator('#fornost-ai-panel').waitFor({ state: 'visible' });
  else await page.waitForFunction(expected => document.querySelector('main>header h1')?.textContent?.trim() === expected, label);
  await waitForQaIdle(page);
}

export async function openRegisterViews(page) {
  const toggle = page.locator(".compact-register-toolbar:visible").getByRole("button", { name: /^(Views|Görünümler)$/ });
  if (await toggle.count() && await toggle.getAttribute("aria-expanded") === "false") await toggle.click();
}

export async function openOverallAuditReadiness(page) {
  const disclosure = page.locator('.apw-global');
  const summary = disclosure.locator(':scope > summary');
  await summary.waitFor({ state: 'visible' });
  if (!(await disclosure.evaluate(element => element.open))) await summary.click();
  await disclosure.locator('.audit-readiness-gate').waitFor({ state: 'visible' });
}
