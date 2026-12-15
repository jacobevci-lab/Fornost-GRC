import { evaluateEvidenceEligibility } from './evidence/eligibility';
import type { ConnectedGrcRow as Row, ConnectedGrcLink as Link } from './connected-grc-model';
import { assuranceCoverage } from './connected-map-model';

export function ghostGraph(visible: Row[], edges: Link[], allLinks: Link[], tr: boolean) {
  const sources = new Map<string, Row>(),
    rows = visible.slice(),
    links = edges.slice();
  const covered = new Set<string>(),
    approvedRuns = new Set<string>();
  for (const e of allLinks) {
    if (
      e.field === 'mapContext' ||
      e.relation !== 'automation-evidence' ||
      e.source.data.kind !== 'automation-run' ||
      e.source.data.status !== 'pass'
    )
      continue;
    const d = e.target.data;
    if (d.reviewStatus === 'approved' && d.reviewedVersion && evaluateEvidenceEligibility(d, new Date()).current)
      approvedRuns.add(e.source.id);
  }
  for (const e of allLinks) {
    if (e.field === 'mapContext') continue;
    if (e.relation === 'risk-control') {
      if (e.source.module === 'Kontroller') covered.add(e.target.id);
      if (e.target.module === 'Kontroller') covered.add(e.source.id);
    }
    if (e.relation === 'automation-control' && approvedRuns.has(e.source.id)) covered.add(e.target.id);
  }
  for (const { row, approved } of assuranceCoverage(visible, allLinks)) {
    if (
      covered.has(row.id) ||
      approved.length ||
      (row.module === 'Kontroller' && row.data.testReviewStatus === 'approved' && row.data.reviewedTestId)
    )
      continue;
    const risk = row.module === 'Risk Assessment',
      id = 'ghost:' + row.id;
    const target = {
      id,
      module: risk ? 'Kontroller' : 'Kanıtlar',
      data: {
        kind: 'ghost-gap',
        title: risk
          ? tr
            ? 'Kontrol eksik'
            : 'Missing control'
          : tr
            ? 'Onaylı kanıt / test eksik'
            : 'No approved evidence / test',
      },
    };
    sources.set(id, row);
    rows.push(target);
    links.push({
      source: row,
      target,
      matched: '',
      field: 'ghost-gap',
      relation: risk ? 'risk-control' : 'control-evidence',
    });
  }
  return { rows, links, sources };
}
