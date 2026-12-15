# Connected GRC workflows

Risk owners, continuity planners and control reviewers can work from the existing registers and record dossiers. Module permissions, directory selection and independent reviews still apply.

## Annual loss

Enable FAIR in the risk form. Enter annual threat event frequency, vulnerability as a percentage, and ordered nonnegative minimum, most likely and maximum single losses in one currency. The form supports TRY, EUR, USD and GBP. A blank scenario stays outside quantified coverage.

* LEF = TEF × vulnerability / 100.
* PERT SLE = (minimum + 4 × most likely + maximum) / 6.
* FAIR ALE = LEF × SLE.
* Annual VaR is the 95th percentile of total annual losses. The model assumes independent Poisson counts and independent Beta-PERT losses with shape weight 4. It samples a separate loss for every event, aggregates by year and currency, then ranks the totals. A stable record ID seeds each simulation. Equal constant severities with aggregate frequency below 700 use the Poisson CDF directly.

The display separates currencies and counts quantified risks among accessible risks. It performs no currency conversion. The simulation uses 5,000 to 20,000 annual trials. Above 50 million expected sampled events per currency it indicates unavailability. The worker and the time-sliced browser fallback use identical calculations. FAIR-Lite remains separate.

## Operating rules

| Area | Behavior |
| --- | --- |
| Recovery | The BIA form checks RPO ≤ RTO ≤ MTPD for supplied targets. The 24-hour impact carries its currency. Plans flag RTO above the linked BIA target. |
| Telemetry | Missing, disabled, failed, stale or unverifiable sources flag partial coverage. Connector checks older than seven days and overdue scheduled checks need review. Unknown ratios display a dash. |
| Map | Dashed gaps open the relationship editor. Context-only edges cannot certify coverage. Successful deletes prune incoming and outgoing context edges and editable reference sets in the transaction. Required references, approved records, closed workflows and retained history remain protected. |
| Compliance | Select an enrolled framework to export all its SoA clauses in CSV or HTML. Only eligible evidence contributes to the evidence column. |
| Evidence | Paste text or structured data and prepare it as a file. The existing upload path handles the bytes and SHA-256. Missing legacy content cannot be reconstructed from metadata. |
| KRI | Set rising or falling risk direction. Check threshold order, view up to 50 historical points and use the preselected period form. Existing evidence and review requirements apply. |
| Alerts | The bell shows source issues, eligible pending reviews and due items within three days or overdue. Read receipts stay in the current browser per account. |
| Lists | Choose 10, 25 or 50 rows. Editable registers use existing version-checked updates or administrator deletes per row. Confirm the displayed codes and check individual results. Read-only ledgers and domain-specific approval flows retain their own actions. Search for a code with Ctrl+K or Command+K. |

## Verification

Run the production build before the deployment and rendered-HTML tests. Run the TypeScript, lint and design checks. For the browser suite, use a disposable local database and a local server on 127.0.0.1 port 4173. Supply a temporary FORNOST_QA_PASSWORD and run `node scripts/connected-functional-qa.mjs` with Playwright installed. This test creates records, enrolls an ISO framework, changes and restores risk statuses, assigns owners and removes two test records. The two KRI readings are fixture data.
