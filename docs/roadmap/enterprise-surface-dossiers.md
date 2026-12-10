# Enterprise surfaces and record dossiers — 2026-12-06

GRC operators need assurance relationships beside ownership, status and deadlines without scanning stretched metadata rows. This delivery preserves Warm Stone / Petrol and Graphite / Teal, 12px body typography, canonical codes, TR/EN, scope permissions and human approval boundaries.

The requested Fornost DESIGN.md and DESIGN-TOKENS.json copies were unavailable during discovery; visible files with those names belong to another product. The explicit user-provided tokens and docs/DESIGN-SYSTEM.md are the baseline. No unrelated brand tokens are imported.

## Acceptance and boundaries

- Canvas, work panels and secondary surfaces use the requested borders and shadows, without duplicate KPI frames.
- KPIs retain 12px padding, 17px values, 11px labels and 10.5px real context. Dots and 2px strips inherit actual domain semantics; unknown data is never asserted as approval.
- Core and native record details place content beside a 290px metadata rail, stacking on narrow containers. All existing actions, relationship navigation, RBAC and SoD remain intact.
- Settings form content is at most 780px; canonical identity badges remain navigable and monospace. Status chips preserve actual states.
- Theme-aware loading skeletons retain accessible announcements and reduced-motion support. Errors and retry actions remain visible.
- Login keeps actual SSO, directory and emergency local flows. Primary teal buttons use dark text in dark mode.

## Verification and release

Completed local validation on 6 December: 2,130/2,130 unit/regression tests; typecheck, lint, production build and design ownership check; 240 real menu visits (30 modules × TR/EN × light/dark × 1440×900 and 390×844) without overflow, unnamed controls, invalid links or page errors. Populated risk, policy, AI and vendor dossiers passed geometry/Escape/contrast checks; CAPA and dashboard source-recovery suites passed. Incident scenarios passed empty/error/retry, linked evidence, crisis and eight locale/theme/viewport checks.

Release validation found remaining portal CSS entry-point loading, login/AI active-state contrast and stale KPI test selectors. Those fixes are included in this revision; the final CI results remain pending. The shared surface CSS is now imported by the root layout so public routes receive the same tokens on a direct load. No data or authentication bypass is introduced.

The existing release security gates detected transitive `ws@8.21.0` (GHSA-37g9-w4hg-h9qr / CVE-2026-140009). The lockfile and override pin the upstream patched `8.23.0`; security gates remain enabled. The report accessibility job now uses the Chromium build matched to its Playwright version after the runner's unrelated system Chrome crashed on the isolated sandbox fixture.

Follow-up validation: Trust Center and vendor portal passed all 16 locale/theme/viewport combinations, including WCAG AA checks; the 16 Control/Evidence form combinations passed contrast, checkbox geometry, focus return and dismissal without writes. Fourteen module forms passed Escape checks. My Work passed nine exact lifecycle transitions and recovery. Ask Fornost passed immediate login, stale identity response recovery and a real rule-based query while provider status was unavailable.

Keyboard validation exposed a shared combobox Escape interception bug. Focused comboboxes now collapse their own list first, preserving the selected record, before a second Escape dismisses the enclosing dialog. Native evidence checkboxes remain 16px squares. Browser fixtures/selectors now follow the current AI workspace, framework mapping, dossier and metric structure without relaxing security assertions. The report job pins Ubuntu 24.04 and Node 24 with matching Chromium.

Follow-up on 9 December: session-restoration locale switching now targets the authenticated workspace header, with a regression reproducing the transient login controls. Navigation drains pending reads before leaving a module. The basic 29-module scan passed with no accessibility violations, page errors or failed requests. Runtime fixtures use current risk owner/asset pickers, preserve pending evidence intake, explicitly assert that direct evidence approval is rejected, and bind CAPA decisions to live revisions and real file versions. Assistant dismissal selectors are language-independent. Final combined CI remains pending.

Additional local release checks passed: the complete 20-case TR/EN connector setup suite, live version-bound CAPA lifecycle, connected evidence selection, Word/PDF policy import and all eight login locale/theme/viewport combinations. The policy test now drains linked-risk reads before loading the next document; the previously abandoned finance request is no longer mistaken for a stalled active page. The container gate separately detected the newly published Debian glibc advisory; the runtime collector now carries the signed security-updated package with payload verification. Final CI is pending.

Follow-up on 10 December: 22 CI checks passed; Docker and Podman exposed slim-image documentation excluded from an otherwise updated glibc payload. Runtime packages are now extracted from exact-version Debian archives verified against signed indexes. The connected-policy test exposed a native dialog Escape listener running before React's combobox handler; the dialog now defers to the explicitly local expanded picker. The typography job completed its surface/sidebar suites but exhausted its 25-minute budget during the full measurement matrix; it retains all checks, logs module progress and has a 40-minute job budget. Final validation remains pending.

The next 10 December checkpoint (`ed649234`) passed 24 of 26 checks, including Docker/Podman payload and vulnerability gates, the full typography matrix and both complete product scanners. The remaining assertions now follow current behavior: wait for the CAPA refresh to settle before keyboard focus, and verify the evidence file guard through upload/clear/no-write behavior rather than a native `required` attribute on the hidden drop-zone input. Both complete targeted browser suites passed locally, including 11 import scenarios, TR/EN × light/dark × desktop/mobile, no-write preview/replay, viewer authorization and verified fixture cleanup.

The `a6f2b2a5` checkpoint passed 12 of 13 workflows, including the complete cross-module/runtime job. The remaining layout job reached reporting exports and found 164 source records against a 122-record fixture: the test mocked core/CAPA sources but still read workflow records left by preceding suites. Reporting export QA now supplies its own workflow fixture, asserts the exact combined count and verifies that core, CAPA and workflow records all appear in the combined CSV. Product reporting and source authorization are unchanged. Final CI and production verification remain pending.

Release tracking: [PR #494](https://github.com/jacobevci-lab/Fornost-GRC/pull/494) carries the current check and merge status; `/api/health` exposes the deployed revision. A merged PR alone is not deployment evidence. No database migration. Rollback: revert the UI change while retaining the dependency and Debian runtime security fixes. No customer UAT or comprehension study has been performed.
