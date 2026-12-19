import fs from "node:fs/promises";
import path from "node:path";
import { chromium } from "@playwright/test";
import { probeConnectedGrcSource } from "./connected-grc-source-probe.mjs";

const baseUrl = (process.env.FORNOST_PROD_URL || "https://app.fornostsecurity.com").replace(/\/$/, "");
const baseOrigin = new URL(baseUrl).origin;
const accessClientId = process.env.CF_ACCESS_CLIENT_ID || "";
const accessClientSecret = process.env.CF_ACCESS_CLIENT_SECRET || "";
const smokeEmail = process.env.FORNOST_SMOKE_EMAIL || "";
const smokePassword = process.env.FORNOST_SMOKE_PASSWORD || "";
const outDir = path.resolve("qa-artifacts");

const sourceDefinitions = [
  { key: "audits", path: "/api/audits", module: "Denetim Yönetimi" },
  { key: "aiModels", path: "/api/ai/models", module: "AI Yönetişimi" },
  { key: "aiAlerts", path: "/api/ai/assurance-alerts", module: "AI Yönetişimi" },
  { key: "aiFindings", path: "/api/ai/findings", module: "AI Yönetişimi" },
  { key: "findings", path: "/api/findings?view=graph", module: "Bulgular ve CAPA" },
  { key: "incidents", path: "/api/incidents", module: "Güvenlik Olayları" },
  { key: "continuity", path: "/api/continuity", module: "İş Sürekliliği" },
  { key: "policy", path: "/api/policy-lifecycle", module: "Politika Merkezi" },
  { key: "riskAppetite", path: "/api/risk-appetite", module: "Risk İştahı ve KRI" },
  { key: "regulatory", path: "/api/regulatory-intelligence", module: "Regülasyon Merkezi" },
  { key: "thirdParty", path: "/api/third-party-risk", module: "Tedarikçiler" },
  { key: "evidenceAutomation", path: "/api/evidence-automation", module: "Kanıt Otomasyonu" },
];
const expectedLiveSourceText = `${sourceDefinitions.length + 1}/${sourceDefinitions.length + 1}`;

const accessHeaders = {};
if (accessClientId && accessClientSecret) {
  accessHeaders["CF-Access-Client-Id"] = accessClientId;
  accessHeaders["CF-Access-Client-Secret"] = accessClientSecret;
}

const report = {
  generatedAt: new Date().toISOString(),
  baseUrl,
  endpointChecks: [],
  ui: {},
  language: {},
  consoleErrors: [],
  pageErrors: [],
  firstPartyFailedRequests: [],
  dashboardNavigationCancellations: [],
  failures: [],
};

function fail(name, detail) {
  report.failures.push({ name, detail });
}

function arrayLength(payload, key) {
  return payload && typeof payload === "object" && !Array.isArray(payload) && Array.isArray(payload[key])
    ? payload[key].length
    : 0;
}

function projectableRecordCount(sourceKey, payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return 0;
  switch (sourceKey) {
    case "audits": return arrayLength(payload, "audits");
    case "aiModels": return arrayLength(payload, "models");
    case "aiAlerts": return arrayLength(payload, "alerts");
    case "aiFindings": return arrayLength(payload, "findings");
    case "findings":
      return arrayLength(payload, "findings");
    case "incidents":
      return arrayLength(payload, "incidents");
    case "continuity":
      return arrayLength(payload, "plans") + arrayLength(payload, "exercises") + arrayLength(payload, "gaps");
    case "policy":
      return (arrayLength(payload, "documents") || arrayLength(payload, "policies")) + arrayLength(payload, "versions");
    case "riskAppetite":
      return arrayLength(payload, "appetites") + arrayLength(payload, "measurements") + arrayLength(payload, "breaches") + arrayLength(payload, "scenarios");
    case "regulatory":
      return arrayLength(payload, "sources") + arrayLength(payload, "changes") + arrayLength(payload, "impacts");
    case "thirdParty":
      return arrayLength(payload, "vendors") + arrayLength(payload, "assessments") + arrayLength(payload, "findings");
    case "evidenceAutomation":
      return arrayLength(payload, "sources") + arrayLength(payload, "rules") + arrayLength(payload, "findings") + (Array.isArray(payload.runs) ? payload.runs.filter(run => run && typeof run === "object" && String(run.id ?? "").trim()).length : 0);
    default:
      return 0;
  }
}

function isCloudflareInsights(urlOrText) {
  return /static\.cloudflareinsights\.com|beacon\.min\.js/i.test(String(urlOrText || ""));
}

await fs.mkdir(outDir, { recursive: true });

const browser = await chromium.launch({ headless: true, executablePath: process.env.QA_CHROMIUM_PATH });
const context = await browser.newContext({ viewport: { width: 1536, height: 960 }, colorScheme: "light" });

try {
  const login = await context.request.post(`${baseUrl}/api/auth`, {
    headers: { ...accessHeaders, origin: baseUrl, "content-type": "application/json" },
    data: { action: "login", email: smokeEmail, password: smokePassword },
  });
  if (login.status() !== 200) {
    fail("Dedicated smoke login", `HTTP ${login.status()}`);
    throw new Error("Connected GRC production QA cannot continue without an authenticated session.");
  }

  if (process.argv.includes("--verify-entra-incident")) {
    const { verifyDeployedIncident } = await import("./entra-qa/deployed-incident.mjs");
    const read = async (path) => {
      const response = await context.request.get(baseUrl + path, {headers: accessHeaders, maxRedirects: 0});
      if (!response.ok()) throw new Error("Entra read check failed: HTTP " + response.status());
      return response.json();
    };
    try {
      console.log(await verifyDeployedIncident(read, smokeEmail));
    } catch (error) {
      const check = typeof error?.qaCheck === "string" && /^[a-zA-Z.-]{1,80}$/.test(error.qaCheck) ? error.qaCheck : "read-failed";
      fail("Entra incident replay", check);
      console.error("Entra incident replay:", check);
    }
  }

  for (const source of sourceDefinitions) {
    const probe = await probeConnectedGrcSource(context.request, `${baseUrl}${source.path}`, {
      ...accessHeaders, accept: "application/json",
    });
    const payload = probe.payload;
    const projectableRecords = projectableRecordCount(source.key, payload);
    report.endpointChecks.push({
      key: source.key,
      path: source.path,
      module: source.module,
      status: probe.status,
      ok: probe.ok,
      reason: probe.reason,
      projectableRecords,
    });
    if (!probe.ok) fail(`Live source ${source.key}`, `${source.path}: ${probe.reason}${probe.status === null ? "" : ` (HTTP ${probe.status})`}`);
  }

  const page = await context.newPage();
  await page.route("**/*", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== baseOrigin || !accessClientId || !accessClientSecret) {
      await route.continue();
      return;
    }
    await route.continue({ headers: { ...request.headers(), ...accessHeaders } });
  });

  page.on("console", (message) => {
    if (message.type() !== "error") return;
    const locationUrl = message.location()?.url || "";
    const text = message.text();
    if (isCloudflareInsights(locationUrl) || isCloudflareInsights(text)) return;
    report.consoleErrors.push({ text, sourceUrl: locationUrl, pageUrl: page.url() });
  });
  page.on("pageerror", (error) => report.pageErrors.push({ message: error.message, pageUrl: page.url() }));
  let leavingDashboard = true;
  page.on("requestfailed", (request) => {
    const url = request.url();
    if (isCloudflareInsights(url)) return;
    if (new URL(url).origin !== baseOrigin) return;
    // Dashboard effects explicitly abort these reads on unmount. Preserve the
    // event as evidence, but do not call intentional navigation cancellation a
    // Connected GRC transport failure. Other endpoints/errors/writes still fail.
    const dashboardReads = ["/api/continuous-assurance/executive", "/api/executive-assurance", "/api/findings", "/api/dashboard-preferences"];
    if (leavingDashboard && request.method() === "GET" && request.failure()?.errorText === "net::ERR_ABORTED"
      && dashboardReads.includes(new URL(url).pathname)) {
      report.dashboardNavigationCancellations.push({ url, method: request.method(), failure: request.failure()?.errorText });
      return;
    }
    report.firstPartyFailedRequests.push({
      url,
      method: request.method(),
      failure: request.failure()?.errorText || "unknown",
    });
  });

  const navigation = await page.goto(baseUrl, { waitUntil: "domcontentloaded", timeout: 60_000 });
  if (!navigation || navigation.status() >= 400) fail("Application navigation", `HTTP ${navigation?.status() ?? "no response"}`);
  await page.waitForLoadState("networkidle", { timeout: 30_000 }).catch(() => {});

  const connectedButton = page.locator('#nav-group-overview button[aria-label="Bağlantılı GRC Haritası"]');
  if (await connectedButton.count() !== 1 || await page.locator('nav button[aria-label="Bağlantılı GRC Haritası"]').count() !== 1) {
    fail("Connected GRC navigation", "Expected one Connected GRC Map entry in Overview.");
  } else {
    leavingDashboard = true;
    const overview = page.locator('nav [aria-controls="nav-group-overview"]');
    if (await overview.getAttribute("aria-expanded") !== "true") await overview.click();
    await connectedButton.click();
    await page.locator(".ct-root .ct-heading").waitFor({ state: "visible", timeout: 10_000 });

    const liveStatus = page.locator(".cg-source-state").first();
    try {
      await liveStatus.waitFor({ state: "visible", timeout: 5_000 });
      await page.waitForFunction((expected) => {
        const status = document.querySelector(".cg-source-state");
        return status?.getAttribute("data-loading") === "false"
          && `${status.getAttribute("data-ready")}/${status.getAttribute("data-total")}` === expected;
      }, expectedLiveSourceText, { timeout: 20_000 });
    } catch {
      fail("Connected GRC live-source readiness", `Expected ${expectedLiveSourceText} live sources, observed: ${(await liveStatus.textContent().catch(() => "")) || "missing status"}`);
    }

    leavingDashboard = false;
    const sourceStatusText = (await liveStatus.textContent().catch(() => ""))?.trim() || "";
    const metrics = page.locator(".ct-kpis button");
    const kpiValues = await metrics.locator("strong").allTextContents();
    if (kpiValues.length !== 4) fail("Connected GRC telemetry", "Expected four topology metrics.");
    const relationshipRows = Number(kpiValues[0]);
    const unresolvedRows = Number(await liveStatus.getAttribute("data-unresolved"));
    await metrics.first().click();
    await page.locator(".ct-tools button[aria-pressed=true]").filter({ hasText: "Tüm Kapsam" }).waitFor();
    const domainButtons = await page.locator(".ct-card[data-module]").evaluateAll(cards =>
      [...new Set(cards.map(card => card.dataset.module))]);
    const loadingVisible = await liveStatus.getAttribute("data-loading") !== "false";
    const ready = `${await liveStatus.getAttribute("data-ready")}/${await liveStatus.getAttribute("data-total")}`;

    report.ui = {
      sourceStatusText,
      liveSourcesReady: ready === expectedLiveSourceText && !loadingVisible,
      relationshipRows,
      unresolvedRows,
      domainButtons: domainButtons.map((value) => value.replace(/\s+/g, " ").trim()),
      kpiValues: kpiValues.map((value) => value.trim()),
    };

    if (!report.ui.liveSourcesReady) fail("Connected GRC UI source status", sourceStatusText || "status text missing");
    if (!Number.isFinite(relationshipRows) || relationshipRows < 1) fail("Connected GRC relationship register", "No connections reported in the explorer summary after live sources completed.");

    for (const endpoint of report.endpointChecks.filter((item) => item.ok && item.projectableRecords > 0)) {
      const represented = domainButtons.some((text) => text.includes(endpoint.module));
      if (!represented) fail("Connected GRC domain projection", `${endpoint.module} returned ${endpoint.projectableRecords} adapter-projectable records but is absent from domain density.`);
    }

    await page.screenshot({ path: path.join(outDir, "connected-grc-live-sources.png"), fullPage: true, animations: "disabled" });
  }

  const languageButton = page.locator(".language-switch button").filter({ hasText: /^EN$/ }).first();
  const languageButtonFound = Boolean(await languageButton.count());
  let languageSwitched = false;
  if (languageButtonFound) {
    try {
      leavingDashboard = true;
      await languageButton.click();
      await page.waitForFunction(() => document.documentElement.lang === "en", undefined, { timeout: 5_000 });
      await page.locator('nav button[aria-label="Dashboard"]').first().waitFor({ state: "attached", timeout: 5_000 });
      languageSwitched = true;
    } catch {}
  }
  report.language = {
    languageButtonFound,
    exactEnglishPass: languageSwitched,
    htmlLang: await page.locator("html").getAttribute("lang"),
    dashboardNavPresent: Boolean(await page.locator('nav button[aria-label="Dashboard"]').count()),
  };
  if (!languageSwitched) fail("English language switch", `button found=${languageButtonFound}; html lang=${report.language.htmlLang}; Dashboard nav=${report.language.dashboardNavPresent}`);

  if (report.consoleErrors.length) fail("First-party/runtime console errors", JSON.stringify(report.consoleErrors.slice(0, 5)));
  if (report.pageErrors.length) fail("Page errors", JSON.stringify(report.pageErrors.slice(0, 5)));
  if (report.firstPartyFailedRequests.length) fail("First-party failed requests", JSON.stringify(report.firstPartyFailedRequests.slice(0, 10)));
} catch {
  // Playwright request errors may embed authentication headers; do not serialize them.
  fail("Connected GRC QA execution", "Execution interrupted; inspect the failed checks and rerun after resolving the issue.");
} finally {
  await browser.close();
}

report.ok = report.failures.length === 0;
await fs.writeFile(path.join(outDir, "connected-grc-live-source-report.json"), JSON.stringify(report, null, 2));
console.log(`CONNECTED_GRC_QA_SUMMARY ${JSON.stringify({
  ok: report.ok,
  liveSources: `${report.endpointChecks.filter((item) => item.ok).length}/${sourceDefinitions.length}`,
  sourceStatusText: report.ui.sourceStatusText || "",
  relationshipRows: report.ui.relationshipRows ?? 0,
  exactEnglishPass: report.language.exactEnglishPass || false,
  consoleErrors: report.consoleErrors.length,
  pageErrors: report.pageErrors.length,
  firstPartyFailedRequests: report.firstPartyFailedRequests.length,
  failures: report.failures.length,
})}`);
if (!report.ok) {
  console.error(`CONNECTED_GRC_QA_FAILURES ${JSON.stringify(report.failures)}`);
  process.exitCode = 1;
}
