import type { Overview } from './framework-posture/types';
import type { ConnectedGrcRow as Row, ConnectedGrcLink as Link } from './connected-grc-model';
import { mapTitle, isShortCode } from './connected-map-model';
import { connectionValues } from './connected-grc-workbench-model';

export const types = {
  risk: ['RSK', 'Riskler', 'Risks', 'Risk Assessment', 1],
  control: ['CTL', 'Kontroller', 'Controls', 'Kontroller', 2],
  evidence: ['EVD', 'Kanıtlar', 'Evidence', 'Kanıtlar', 3],
  asset: ['AST', 'Varlıklar', 'Assets', 'Varlık Envanteri', 0],
  requirement: ['REQ', 'Gereksinimler', 'Requirements', 'Uyum', 1],
  test: ['TST', 'Testler', 'Tests', 'Kanıt Otomasyonu', 3],
  finding_capa: ['CAP', 'CAPA', 'CAPA', 'Bulgular ve CAPA', 4],
  vendor: ['VEN', 'Tedarikçiler', 'Vendors', 'Tedarikçiler', 0],
  incident: ['INC', 'Olaylar', 'Incidents', 'Güvenlik Olayları', 0],
  audit: ['AUD', 'Denetimler', 'Audits', 'Denetim Yönetimi', 4],
  policy: ['POL', 'Politikalar', 'Policies', 'Politika Merkezi', 1],
  regulatory_change: ['REG', 'Mevzuat', 'Regulations', 'Regülasyon Merkezi', 0],
  bia: ['BIA', 'BIA', 'BIA', 'BIA', 1],
  bcp: ['BCP', 'Süreklilik', 'Continuity', 'İş Sürekliliği', 2],
  kri: ['KRI', 'KRI', 'KRI', 'Risk İştahı ve KRI', 3],
  ai_system: ['AIG', 'YZ Sistemleri', 'AI systems', 'AI Yönetişimi', 2],
} as const;
export type Entity = keyof typeof types;
export const entities = Object.keys(types) as Entity[];
export const relations = {
  exposes: ['Maruz bırakır', 'Exposes'],
  mitigated_by: ['Azaltan kontrol', 'Mitigated by'],
  requires: ['Gerektirir', 'Requires'],
  evidenced_by: ['Kanıtlanır', 'Evidenced by'],
  tested_by: ['Test edilir', 'Tested by'],
  monitored_by: ['İzlenir', 'Monitored by'],
  recovered_by: ['Kurtarılır', 'Recovered by'],
  raises_capa: ['CAPA açar', 'Raises CAPA'],
  audited_by: ['Denetlenir', 'Audited by'],
  supplied_by: ['Tedarik edilir', 'Supplied by'],
  impacts: ['Etkiler', 'Impacts'],
  governed_by: ['Tabidir', 'Governed by'],
};
export type Relation = keyof typeof relations;
export type Tone = 'positive' | 'danger' | 'warning' | 'info' | 'neutral';
export type CanonicalNode = {
  id: string;
  code: string;
  orgId: string;
  entityType: Entity;
  title: string;
  statusLabel: string;
  tone: Tone;
  owner: string;
  moduleId: string;
  row: Row;
};
export type Edge = { id: string; from: CanonicalNode; to: CanonicalNode; relation: Relation; raw?: Link };
export type Gap = {
  node: CanonicalNode;
  kind: 'missing_control' | 'missing_evidence' | 'untested_control' | 'weakened_chain' | 'orphan_record';
  target?: Entity;
  relation: Relation;
};
export const weak = (n: CanonicalNode) => n.tone === 'danger' || n.tone === 'warning';
export const structural = (g: Gap) => g.kind !== 'weakened_chain' && g.kind !== 'orphan_record';
const categories: Record<string, Entity> = {
  'automation-finding': 'finding_capa',
  'automation-remediation': 'finding_capa',
  'vendor-finding': 'finding_capa',
  'continuity-gap': 'finding_capa',
  'ai-finding': 'finding_capa',
  'continuity-exercise': 'test',
};
const statuses: [string, string, Tone][] = [
  ['Uyumlu', 'Compliant', 'positive'],
  ['Uyumsuz', 'Noncompliant', 'danger'],
  ['Uygulanmıyor', 'Not implemented', 'danger'],
  ['Uygulanamaz', 'Not applicable', 'neutral'],
  ['Etkin', 'Effective', 'positive'],
  ['Etkisiz', 'Ineffective', 'danger'],
  ['Kritik', 'Critical', 'danger'],
  ['Yüksek', 'High', 'warning'],
  ['Orta', 'Medium', 'info'],
  ['Düşük', 'Low', 'neutral'],
  ['Onaylı', 'Approved', 'positive'],
  ['Onay Bekliyor', 'Pending approval', 'warning'],
  ['Aksiyon Bekliyor', 'Awaiting action', 'warning'],
  ['Planlandı', 'Planned', 'info'],
  ['Doğrulandı', 'Verified', 'positive'],
  ['Süresi geçti', 'Overdue', 'danger'],
  ['Aktif', 'Active', 'positive'],
  ['Onaylandı', 'Approved', 'positive'],
  ['Başarılı', 'Pass', 'positive'],
  ['Sağlıklı', 'Healthy', 'positive'],
  ['Tamamlandı', 'Completed', 'positive'],
  ['Kapalı', 'Closed', 'positive'],
  ['Uygulanıyor', 'Implemented', 'positive'],
  ['Açık', 'Open', 'info'],
  ['Taslak', 'Draft', 'neutral'],
  ['Değerlendiriliyor', 'Under assessment', 'info'],
  ['İncelemede', 'In review', 'info'],
  ['Gecikmiş', 'Overdue', 'danger'],
  ['Süresi Doldu', 'Expired', 'danger'],
  ['Reddedildi', 'Rejected', 'danger'],
  ['Başarısız', 'Fail', 'danger'],
  ['İhlal', 'Breach', 'danger'],
  ['Uyarı', 'Warning', 'warning'],
  ['İyileştirme Gerekli', 'Improvement required', 'warning'],
  ['Kısmi', 'Partial', 'warning'],
  ['Bekliyor', 'Pending', 'warning'],
  ['Askıda', 'Suspended', 'warning'],
  ['Yürürlükte', 'Published', 'positive'],
  ['Planlanan', 'Planned', 'info'],
  ['Devam Ediyor', 'In progress', 'info'],
];
export function canonicalNodes(rows: Row[], org: string, tr: boolean) {
  const nodes: CanonicalNode[] = [];
  for (const row of rows) {
    const d = row.data,
      kind = String(d.kind || '');
    const entityType =
      categories[kind] ||
      entities.find((k) => types[k][3] === row.module) ||
      entities.find((k) => row.code?.startsWith(types[k][0] + '-'));
    if (!entityType || kind === 'automation-source') continue;
    const raw = String(
      d.attention || d.automationHealth || d.status || d.implementation || d.reviewStatus || '—',
    );
    const key = raw.toLowerCase().replace(/i\u0307/g, 'i'),
      status = statuses.find(
        (pair) =>
          pair[0].toLowerCase().replace(/i\u0307/g, 'i') === key ||
          pair[1].toLowerCase() === raw.toLowerCase(),
      );
    const tone: Tone = /breach|critical|ineffective|fail|error|overdue|^red$|broken|kritik|uyumlu değil/.test(
      key,
    )
      ? 'danger'
      : /amber|stale|degraded|exception|due|kısmi|riskli/.test(key)
        ? 'warning'
        : status?.[2] || (/effective|passed|green|verified/.test(key) ? 'positive' : 'neutral');
    const code =
      [row.code, d.recordCode, row.id].find(isShortCode) ||
      String(d.controlRef && entityType === 'requirement' ? d.controlRef : types[entityType][0] + '-—');
    nodes.push({
      id: row.id,
      code,
      entityType,
      orgId: String(d.orgId || d.entityId || org),
      moduleId: row.module,
      owner: String(d.owner || d.auditOwner || d.assignedTo || '—'),
      tone,
      statusLabel: status?.[tr ? 0 : 1] || raw,
      title: mapTitle(row, tr),
      row,
    });
  }
  return nodes;
}
export function suggest(a: Entity, b: Entity): Relation {
  if (b === 'finding_capa') return 'raises_capa';
  if (b === 'audit') return 'audited_by';
  if (b === 'vendor') return 'supplied_by';
  if (b === 'bcp') return 'recovered_by';
  if (b === 'kri') return 'monitored_by';
  if (b === 'test') return 'tested_by';
  if (b === 'evidence') return 'evidenced_by';
  if (b === 'policy' || b === 'regulatory_change') return 'governed_by';
  if (b === 'control' && a === 'risk') return 'mitigated_by';
  if (b === 'control' || b === 'requirement') return 'requires';
  if (b === 'risk' && ['asset', 'incident', 'vendor', 'ai_system', 'bia'].includes(a)) return 'exposes';
  return 'impacts';
}
// Direction follows the assurance chain even if the foreign key is stored on the downstream record.
export function reverse(a: Entity, b: Entity) {
  if (a === b) return false;
  if (a === 'incident') return false;
  if (b === 'incident' && a !== 'finding_capa') return a === 'risk';
  if (a === 'finding_capa') return b !== 'audit';
  if (b === 'finding_capa') return false;
  if (a === 'vendor') return ['asset', 'bia', 'control'].includes(b);
  if (a === 'requirement' || a === 'policy') return false;
  if (a === 'control' && b === 'requirement') return true;
  if (a === 'kri' && b === 'risk') return true;
  if (a === 'bcp' && b === 'bia') return true;
  if (a === 'bia' && b === 'asset') return true;
  return types[a][4] > types[b][4] && b !== 'vendor';
}
export function pruneEdgesForDeletedCode(edges: Edge[], code: string) {
  return edges.filter((e) => e.from.code !== code && e.to.code !== code);
}
const gapTargets: Record<Entity, Entity> = {
  asset: 'risk',
  risk: 'control',
  bia: 'bcp',
  bcp: 'bia',
  kri: 'risk',
  requirement: 'control',
  control: 'evidence',
  evidence: 'control',
  policy: 'control',
  regulatory_change: 'policy',
  test: 'control',
  audit: 'control',
  finding_capa: 'risk',
  incident: 'asset',
  vendor: 'risk',
  ai_system: 'control',
};
const aliases: Partial<Record<Entity, Record<string, Entity>>> = {
  risk: { mitigatingControls: 'control', assetRefs: 'asset' },
  requirement: { sharedControlCodes: 'control', controlLink: 'control' },
  control: { evidenceCodes: 'evidence', testCodes: 'test', testRefs: 'test' },
  test: { controlCodes: 'control', capaCodes: 'finding_capa' },
  vendor: { capaCodes: 'finding_capa' },
  bia: { assetRefs: 'asset' },
  bcp: { biaCode: 'bia' },
  kri: { riskCodes: 'risk', riskRefs: 'risk' },
  asset: { riskCodes: 'risk', biaCodes: 'bia' },
  evidence: { controlCodes: 'control' },
};
export function graphFor(nodes: CanonicalNode[], links: Link[]) {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const index = new Map<string, CanonicalNode | null>(),
    distinct = new Map<string, Edge>();
  for (const n of nodes)
    for (const code of [
      n.id,
      n.code,
      ...connectionValues(n.row.data.canonicalRefs),
      ...(n.entityType === 'control' ? connectionValues(n.row.data.controlRef) : []),
    ]) {
      if (!code || code.endsWith('—')) continue;
      const k = n.entityType + ':' + code.toUpperCase();
      index.set(k, index.has(k) && index.get(k) !== n ? null : n);
    }
  function add(a?: CanonicalNode, b?: CanonicalNode, raw?: Link) {
    if (!a || !b || a.id === b.id) return;
    const context = raw?.field === 'mapContext' && raw.relation.startsWith('context-');
    const [from, to] = !context && reverse(a.entityType, b.entityType) ? [b, a] : [a, b];
    const relation =
      context && raw.relation !== 'context-related' ? 'impacts' : suggest(from.entityType, to.entityType);
    const id = JSON.stringify([from.id, relation, to.id]);
    if (
      !distinct.has(id) ||
      (distinct.get(id)?.raw?.field === 'mapContext' && raw && raw.field !== 'mapContext')
    )
      distinct.set(id, { id, from, to, relation, raw });
  }
  for (const l of links) add(byId.get(l.source.id), byId.get(l.target.id), l);
  for (const n of nodes)
    for (const [field, target] of Object.entries(aliases[n.entityType] || {})) {
      for (const ref of connectionValues(n.row.data[field]))
        add(n, index.get(target + ':' + ref.toUpperCase()) || undefined);
    }
  const edges = [...distinct.values()],
    incoming = new Map<string, Edge[]>(),
    outgoing = new Map<string, Edge[]>();
  for (const n of nodes) {
    incoming.set(n.id, []);
    outgoing.set(n.id, []);
  }
  for (const edge of edges) {
    incoming.get(edge.to.id)!.push(edge);
    outgoing.get(edge.from.id)!.push(edge);
  }
  const gaps: Gap[] = [];
  const has = (n: CanonicalNode, r: Relation) => outgoing.get(n.id)?.some((e) => e.relation === r);
  let risks = 0,
    assurable = 0;
  for (const node of nodes) {
    const up = incoming.get(node.id)!,
      down = outgoing.get(node.id)!;
    if (node.entityType === 'risk') {
      risks++;
      const controls = down.filter((e) => e.relation === 'mitigated_by');
      if (!controls.length)
        gaps.push({ node, kind: 'missing_control', target: 'control', relation: 'mitigated_by' });
      if (
        node.tone !== 'danger' &&
        controls.some(
          ({ to: c }) =>
            c.tone !== 'danger' &&
            ['tested_by', 'evidenced_by'].every((r) =>
              outgoing.get(c.id)?.some((e) => e.relation === r && e.to.tone !== 'danger'),
            ),
        )
      )
        assurable++;
    }
    if (node.entityType === 'control') {
      if (!has(node, 'evidenced_by'))
        gaps.push({ node, kind: 'missing_evidence', target: 'evidence', relation: 'evidenced_by' });
      if (!has(node, 'tested_by'))
        gaps.push({ node, kind: 'untested_control', target: 'test', relation: 'tested_by' });
    }
    if (!up.length && !down.length) {
      const target = gapTargets[node.entityType];
      gaps.push({ node, kind: 'orphan_record', target, relation: suggest(node.entityType, target) });
    } else if (weak(node)) {
      const target = down[0]?.to.entityType || gapTargets[node.entityType];
      gaps.push({
        node,
        kind: 'weakened_chain',
        target,
        relation: target ? suggest(node.entityType, target) : 'impacts',
      });
    }
  }
  const priority = {
    missing_control: 0,
    missing_evidence: 1,
    untested_control: 2,
    weakened_chain: 3,
    orphan_record: 4,
  };
  gaps.sort(
    (a, b) =>
      priority[a.kind] - priority[b.kind] ||
      Number(b.node.tone === 'danger') - Number(a.node.tone === 'danger') ||
      a.node.code.localeCompare(b.node.code),
  );
  return { nodes, byId, edges, incoming, outgoing, gaps, risks, assurable };
}
export type Graph = ReturnType<typeof graphFor>;
export function walk(g: Graph, id: string, dir: 'up' | 'down' | 'both') {
  const distance = new Map([[id, 0]]),
    queue = [id];
  for (let i = 0; i < queue.length; i++) {
    const key = queue[i];
    const visit = (other: string) => {
      if (!distance.has(other)) {
        distance.set(other, distance.get(key)! + 1);
        queue.push(other);
      }
    };
    if (dir !== 'up') g.outgoing.get(key)?.forEach((e) => visit(e.to.id));
    if (dir !== 'down') g.incoming.get(key)?.forEach((e) => visit(e.from.id));
  }
  return distance;
}
export function focusChain(g: Graph, id: string) {
  const hops = walk(g, id, 'up');
  for (const [key, d] of walk(g, id, 'down')) hops.set(key, Math.min(d, hops.get(key) ?? Infinity));
  for (const e of g.outgoing.get(id) || [])
    for (const peer of g.incoming.get(e.to.id) || []) {
      if (peer.from.entityType === 'requirement' && !hops.has(peer.from.id)) hops.set(peer.from.id, -1);
    }
  return hops;
}
export function paths(g: Graph, id: string) {
  const paths: CanonicalNode[][] = [],
    missing = new Set(g.gaps.filter(structural).map((g) => g.node.id));
  // Expand both ends iteratively. Bound work even in densely connected cyclic components.
  const stack = [{ path: [g.byId.get(id)!], up: true }];
  let budget = 12000;
  while (stack.length && paths.length < 12 && budget > 0) {
    const { path, up } = stack.pop()!,
      head = up ? path[0] : path[path.length - 1];
    const next = up ? g.incoming.get(head.id)! : g.outgoing.get(head.id)!;
    let children = 0;
    for (const e of next) {
      if (--budget < 0 || children >= 12) break;
      const n = up ? e.from : e.to;
      if (path.includes(n)) continue;
      stack.push({ path: up ? [n, ...path] : [...path, n], up });
      children++;
    }
    if (!children) {
      if (up) stack.push({ path, up: false });
      else paths.push(path);
    }
  }
  return paths.map((path) => ({
    path,
    state:
      path.length === 1 || path.some((n) => missing.has(n.id)) ? 'broken' : path.some(weak) ? 'weak' : 'ok',
  }));
}
export const NODE_WIDTH = 204,
  NODE_HEIGHT = 92,
  GHOST_HEIGHT = 68,
  COLUMN_GAP = 112,
  ROW_GAP = 18;
export type Box = { x: number; y: number; height: number; node?: CanonicalNode; gap?: Gap };
export const lane = (n: CanonicalNode) => types[n.entityType][4];
const byCode = (a: CanonicalNode, b: CanonicalNode) =>
  a.code.localeCompare(b.code) || a.id.localeCompare(b.id);
const primaryTypes = ['asset', 'incident', 'risk', 'control', 'evidence', 'test'];

// Follow real links from the focus. Prefer a continuous assurance chain over a dead end.
// Each step changes lane, so even cyclic input has a maximum search depth of four.
export function primaryChain(g: Graph, id: string, visible: Map<string, number>) {
  const focus = g.byId.get(id)!;
  function trace(up: boolean) {
    const memo = new Map<string, CanonicalNode[]>();
    function best(node: CanonicalNode): CanonicalNode[] {
      const cached = memo.get(node.id);
      if (cached) return cached;
      const next = (up ? g.incoming : g.outgoing)
        .get(node.id)!
        .map((e) => (up ? e.from : e.to))
        .filter(
          (n) =>
            visible.has(n.id) &&
            lane(n) === lane(node) + (up ? -1 : 1) &&
            primaryTypes.includes(n.entityType),
        )
        .sort(
          (a, b) =>
            best(b).length - best(a).length ||
            Number(a.entityType === 'test') - Number(b.entityType === 'test') ||
            byCode(a, b),
        );
      const path = next.length ? [node, ...best(next[0])] : [node];
      memo.set(node.id, path);
      return path;
    }
    return best(focus);
  }
  return new Set([...trace(true), ...trace(false)]);
}

function orderLanes(g: Graph, id: string, nodes: CanonicalNode[], hops: Map<string, number>) {
  const pinned = primaryChain(g, id, hops);
  const bands = lanesFromNodes(nodes);
  const priority = (n: CanonicalNode) => (pinned.has(n) ? 0 : primaryTypes.includes(n.entityType) ? 1 : 2);
  // Two barycentric sweeps move branches towards their neighbours. The final forward
  // pass also settles ties for shared controls and keeps the primary row fixed.
  const rank = new Map<string, number>();
  for (const band of bands) band.forEach((n, i) => rank.set(n.id, i));
  for (const forward of [false, true]) {
    for (const band of forward ? bands : [...bands].reverse()) {
      const scores = new Map<string, number>();
      for (const node of band) {
        let total = 0,
          count = 0;
        const add = (n: CanonicalNode) => {
          if (!rank.has(n.id) || (forward ? lane(n) >= lane(node) : lane(n) <= lane(node))) return;
          total += rank.get(n.id)!;
          count++;
        };
        for (const e of g.incoming.get(node.id)!) add(e.from);
        for (const e of g.outgoing.get(node.id)!) add(e.to);
        scores.set(node.id, count ? total / count : nodes.length);
      }
      band.sort((a, b) => priority(a) - priority(b) || scores.get(a.id)! - scores.get(b.id)!);
      band.forEach((n, i) => rank.set(n.id, i));
    }
  }
  return bands;
}

function lanesFromNodes(nodes: CanonicalNode[]) {
  const bands = Array.from({ length: 5 }, () => [] as CanonicalNode[]);
  for (const n of nodes) bands[lane(n)].push(n);
  for (const band of bands) band.sort(byCode);
  return bands;
}

export function topology(
  g: Graph,
  id: string,
  scope: boolean,
  complete: boolean,
  hide = new Set<string>(),
  allLanes = false,
) {
  const hops = scope ? new Map(g.nodes.map((n) => [n.id, 0])) : focusChain(g, id);
  for (const key of hide) hops.delete(key);
  const nodes = g.nodes.filter((n) => hops.has(n.id)),
    edges = g.edges.filter((e) => hops.has(e.from.id) && hops.has(e.to.id));
  const ghosts = complete ? g.gaps.filter((gap) => structural(gap) && hops.has(gap.node.id)) : [];
  const cols = [0, 1, 2, 3, 4].filter(
    (c) =>
      allLanes ||
      scope ||
      nodes.some((n) => types[n.entityType][4] === c) ||
      ghosts.some((g) => types[g.target!][4] === c),
  );
  const bands = orderLanes(g, id, nodes, hops);
  const boxes = new Map<string, Box & { row: number; column: number }>();
  let contentHeight = 0,
    rowCount = 1;
  cols.forEach((c, i) => {
    const x = 20 + i * (NODE_WIDTH + COLUMN_GAP);
    const list = bands[c];
    const sideBranch =
      list.length &&
      list[0].id !== id &&
      ['bia', 'bcp', 'ai_system', 'kri', 'finding_capa'].includes(list[0].entityType);
    let row = sideBranch ? 1 : 0;
    let y = 50 + row * (NODE_HEIGHT + ROW_GAP);
    for (const node of list) {
      boxes.set(node.id, { x, y, column: i, row: row++, height: NODE_HEIGHT, node });
      y += NODE_HEIGHT + ROW_GAP;
    }
    const gaps = ghosts.filter((g) => types[g.target!][4] === c);
    gaps.sort((a, b) => boxes.get(a.node.id)!.y - boxes.get(b.node.id)!.y);
    for (const gap of gaps) {
      boxes.set(gap.kind + ':' + gap.node.id, { x, y, column: i, row: row++, height: GHOST_HEIGHT, gap });
      y += GHOST_HEIGHT + ROW_GAP;
    }
    contentHeight = Math.max(contentHeight, y - ROW_GAP + 44);
    rowCount = Math.max(rowCount, row);
  });
  return {
    nodes,
    edges,
    boxes,
    cols,
    hops,
    width: Math.max(680, 40 + cols.length * (NODE_WIDTH + COLUMN_GAP) - COLUMN_GAP),
    height: Math.max(320, contentHeight),
    contentHeight,
    rowCount,
  };
}
type Topology = ReturnType<typeof topology>;
type Size = { width: number; height: number };
export function fitZoom(t: Size, viewport: Size) {
  if (!viewport.width || !viewport.height) return 1;
  return Math.min(1, viewport.width / t.width, viewport.height / t.height);
}

// Size the logical canvas in unscaled pixels. Only the fixed layout feeds Fit,
// so extra space cannot cause a resize/zoom feedback loop.
export function spread(t: Topology, viewport: Size, z: number) {
  const width = Math.max(t.width, viewport.width / z);
  const height = Math.max(t.height, viewport.height / z);
  const pitch = NODE_WIDTH + COLUMN_GAP;
  const step = Math.min(pitch * 1.5, (width - NODE_WIDTH - 40) / Math.max(1, t.cols.length - 1));
  const first = (width - NODE_WIDTH - (t.cols.length - 1) * step) / 2;
  const left = t.cols.map((_, i) => first + i * step);
  const boxes = new Map<string, Box>();
  for (const [id, b] of t.boxes) {
    const x = left[b.column];
    const y = b.y + (b.row * (height - t.contentHeight)) / t.rowCount;
    boxes.set(id, { ...b, x, y });
  }
  return { ...t, width, height, left, step, boxes };
}
export function curve(
  a: Box,
  b: Box,
  step = NODE_WIDTH + COLUMN_GAP,
  orthogonal = false,
  port = 0,
  endPort = 0,
) {
  const ay = a.y + a.height / 2 + port,
    by = b.y + b.height / 2 + endPort;
  // Reverse and intra-lane routes leave via side ports. Their entire convex hull
  // stays below the title strip, even with the target in the first row.
  if (a.x >= b.x) {
    const same = a.x === b.x,
      start = a.x + (same ? NODE_WIDTH : 0),
      end = b.x + NODE_WIDTH;
    const bend = same ? start + 16 : (start + end) / 2;
    const d = orthogonal
      ? 'M' + start + ' ' + ay + ' H' + bend + ' V' + by + ' H' + end
      : 'M' + start + ' ' + ay + ' C' + bend + ' ' + ay + ' ' + bend + ' ' + by + ' ' + end + ' ' + by;
    return {
      d,
      x: same ? start - 48 : bend,
      y: Math.max(59, (ay + by) / 2 - (Math.abs(ay - by) < 24 ? 15 : 0)),
    };
  }
  const x = a.x + NODE_WIDTH,
    y = ay,
    u = b.x,
    v = by;
  const dx = (u - x) * 0.48;
  if (orthogonal) {
    const bend = u - (step - NODE_WIDTH) / 2 + port / 3;
    return {
      d: 'M' + x + ' ' + y + ' H' + bend + ' V' + v + ' H' + u,
      x: bend,
      y: (y + v) / 2 - (Math.abs(y - v) < 24 ? 15 : 0),
    };
  }
  // On a multi-lane link the midpoint can be under an intervening card.
  // Place its label in the last gutter, following the Bézier back from the target.
  let labelX = (x + u) / 2,
    labelY = (y + v) / 2;
  if (b.x - a.x > step + 1) {
    const inset = (step - NODE_WIDTH) / 2;
    labelX = u - inset;
    let lo = 0,
      hi = 0.5;
    for (let i = 0; i < 12; i++) {
      const t = (lo + hi) / 2;
      const distance = 3 * t * (1 - t) * (1 - 2 * t) * dx + t * t * (3 - 2 * t) * (u - x);
      if (distance < inset) lo = t;
      else hi = t;
    }
    labelY = v + (y - v) * hi * hi * (3 - 2 * hi);
  }
  return {
    d: 'M' + x + ' ' + y + ' C' + (x + dx) + ' ' + y + ' ' + (u - dx) + ' ' + v + ' ' + u + ' ' + v,
    x: labelX,
    y: labelY - (Math.abs(y - v) < 24 ? 15 : 0),
  };
}

// Use the program's active decisions to supplement visible requirement records.
// An identical clause identifier under a different framework is a different record.
export function mappedRequirements(rows: Row[], overview?: Overview): Link[] {
  const result: Link[] = [];
  if (!overview) return result;
  const key = (name: unknown, ref: unknown) =>
    JSON.stringify([
      String(name)
        .trim()
        .replace(/^SOC 2 Type II?$/, 'SOC 2 Trust Services Criteria'),
      String(ref).trim().toUpperCase(),
    ]);
  const byClause = new Map<string, Row | null>(),
    byId = new Map(rows.map((r) => [r.id, r]));
  const enrolled = new Set(overview.enrolled);
  for (const r of rows)
    if (r.module === 'Uyum') {
      const k = key(r.data.framework, r.data.requirementRef || r.data.controlRef);
      byClause.set(k, byClause.has(k) ? null : r);
    }
  for (const [id, programs] of Object.entries(overview.controlFrameworks)) {
    const target = byId.get(id);
    if (target?.module !== 'Kontroller') continue;
    for (const { name, refs } of programs)
      if (enrolled.has(name))
        for (const ref of refs) {
          const source = byClause.get(key(name, ref));
          if (source)
            result.push({
              source,
              target,
              matched: id,
              field: 'sharedControlCodes',
              relation: 'control-framework',
            });
        }
  }
  return result;
}

export function simulateFailure(g: Graph, id: string) {
  const affected = walk(g, id, 'down');
  // Requirements often point into a control, rather than out of it.
  for (const [key, hops] of [...affected]) {
    for (const { from } of g.incoming.get(key) || []) {
      if (['requirement', 'regulatory_change', 'policy'].includes(from.entityType) && !affected.has(from.id))
        affected.set(from.id, hops + 1);
    }
  }
  return affected;
}
export function snapshotDiff(before: Graph, live: Graph) {
  function diff(a: Map<string, string>, b: Map<string, string>) {
    return {
      added: [...b.keys()].filter((id) => !a.has(id)),
      removed: [...a.keys()].filter((id) => !b.has(id)),
      changed: [...b.keys()].filter((id) => a.has(id) && a.get(id) !== b.get(id)),
    };
  }
  const state = (n: CanonicalNode) =>
    JSON.stringify([n.tone, n.row.data.status ?? n.statusLabel, n.row.data.automationHealth]);
  const nodes = (g: Graph) => new Map(g.nodes.map((n) => [n.id, state(n)]));
  const edges = (g: Graph) => new Map(g.edges.map((e) => [e.id, [state(e.from), state(e.to)].join('|')]));
  return { nodes: diff(nodes(before), nodes(live)), edges: diff(edges(before), edges(live)) };
}
export const adjacent = (g: Graph, n: CanonicalNode) => [
  ...g.outgoing.get(n.id)!.map((e) => e.to),
  ...g.incoming.get(n.id)!.map((e) => e.from),
];
export function assurance(g: Graph, root: CanonicalNode, complete: boolean, today?: string) {
  const targets = (n: CanonicalNode, rel: Relation) =>
    g.outgoing
      .get(n.id)!
      .filter((e) => e.relation === rel)
      .map((e) => e.to);
  const controls =
    root.entityType === 'control'
      ? [root]
      : targets(root, root.entityType === 'risk' ? 'mitigated_by' : 'requires').filter(
          (c) => c.entityType === 'control',
        );
  const rows = controls.map((control) => {
    const evidence = targets(control, 'evidenced_by'),
      tests = targets(control, 'tested_by');
    const coverage = (Number(!!evidence.length) + Number(!!tests.length) + 1) / 3;
    const verified = evidence.some(
      (e) =>
        !weak(e) &&
        (!today || !e.row.data.expiresAt || String(e.row.data.expiresAt).slice(0, 10) >= today) &&
        !/draft|taslak|reject|reddedildi|expired|süresi doldu/i.test(String(e.row.data.status)) &&
        /^(verified|approved|doğrulandı|onaylandı|onaylı)$/iu.test(
          String(e.row.data.reviewStatus || e.row.data.status),
        ),
    );
    const passed =
      tests.length > 0 &&
      tests.every(
        (t) =>
          !weak(t) &&
          /^(passed|pass|success|başarılı|effective|etkin|healthy|sağlıklı)$/iu.test(
            String(t.row.data.automationHealth || t.row.data.status),
          ) &&
          !/stale|expired|missing|unknown/i.test(String(t.row.data.automationFreshness)),
      );
    const effective =
      verified &&
      passed &&
      control.tone === 'positive' &&
      (!control.row.data.implementation ||
        /^(uygulanıyor|implemented|effective|etkin)$/i.test(String(control.row.data.implementation))) &&
      !/taslak|draft|uygulanmıyor|kısmi|devre dışı|hazırlığında|inactive/i.test(
        String(control.row.data.status) + ' ' + String(control.row.data.implementation),
      );
    return { control, evidence, tests, coverage, effective };
  });
  return {
    rows,
    coverage: complete
      ? Math.round((100 * rows.reduce((sum, r) => sum + r.coverage, 0)) / (rows.length || 1))
      : null,
    effectiveness:
      complete &&
      rows.length &&
      rows.every(
        (r) =>
          r.tests.length &&
          r.evidence.length &&
          r.control.statusLabel !== '—' &&
          r.tests.every((t) => !/^(—|unknown|missing|pending|planned|not.run)$/i.test(t.statusLabel)) &&
          r.evidence.every((e) => e.statusLabel !== '—'),
      )
        ? Math.round((100 * rows.filter((r) => r.effective).length) / rows.length)
        : null,
  };
}
export function branchGroups(g: Graph, n: CanonicalNode, scope: boolean, expanded: string[]) {
  const hidden = new Set<string>(),
    groups = new Map<string, CanonicalNode[]>();
  if (scope) {
    const pinned = primaryChain(g, n.id, new Map(g.nodes.map((a) => [a.id, 0])));
    for (const a of g.nodes) {
      if (pinned.has(a)) continue;
      const list = groups.get(a.entityType) || [];
      list.push(a);
      groups.set(a.entityType, list);
    }
    for (const [k, list] of groups) {
      if (list.length < 3) groups.delete(k);
      else if (!expanded.includes(k)) for (const a of list.slice(1)) hidden.add(a.id);
    }
  }
  return { hidden, groups };
}
export function pinOffset(list: Edge[], edge: Edge) {
  return list.length <= 1 ? 0 : 42 * (list.indexOf(edge) / (list.length - 1) - 0.5);
}
export function connectorIssues(rows: Row[]) {
  return rows.filter(
    (r) =>
      (r.data.kind === 'automation-source' ||
        r.data.kind === 'automation-rule' ||
        /^CON-/i.test(String(r.code || r.data.recordCode))) &&
      [
        r.data.automationFreshness,
        r.data.automationHealth,
        r.data.status,
        r.data.syncStatus,
        r.data.health,
        r.data.connectorState,
      ].some((v) => /^(stale|sync_failed|collector_required|error)$/i.test(String(v))),
  );
}
