import type { Overview } from '../framework-posture/types';
import type { ConnectedGrcRow as Row, ConnectedGrcLink as Link } from '../connected-grc-model';
import { mapTitle, isShortCode } from '../connected-map-model';
import { connectionValues } from '../connected-grc-workbench-model';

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
    if (!entityType) continue;
    const raw = String(d.attention || d.automationHealth || d.status || d.implementation || d.reviewStatus || '—');
    const key = raw.toLowerCase().replace(/i\u0307/g, 'i'),
      status = statuses.find(
        (pair) =>
          pair[0].toLowerCase().replace(/i\u0307/g, 'i') === key || pair[1].toLowerCase() === raw.toLowerCase(),
      );
    const tone: Tone = /breach|critical|ineffective|fail|error|overdue|^red$|broken|kritik|uyumlu değil/.test(key)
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
  if (b === 'risk' && ['asset', 'vendor', 'ai_system', 'bia'].includes(a)) return 'exposes';
  return 'impacts';
}
// Direction follows the assurance chain even if the foreign key is stored on the downstream record.
export function reverse(a: Entity, b: Entity) {
  if (a === b) return false;
  if (a === 'incident') return false;
  if (b === 'incident' && a !== 'finding_capa') return false;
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
    if (!distinct.has(id) || (distinct.get(id)?.raw?.field === 'mapContext' && raw && raw.field !== 'mapContext'))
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
      if (!controls.length) gaps.push({ node, kind: 'missing_control', target: 'control', relation: 'mitigated_by' });
      if (
        node.tone !== 'danger' &&
        controls.some(({ to: c }) => c.tone !== 'danger' && has(c, 'tested_by') && has(c, 'evidenced_by'))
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
    state: path.length === 1 || path.some((n) => missing.has(n.id)) ? 'broken' : path.some(weak) ? 'weak' : 'ok',
  }));
}
export const NODE_WIDTH = 204,
  NODE_HEIGHT = 92,
  GHOST_HEIGHT = 68,
  COLUMN_GAP = 112,
  ROW_GAP = 18,
  PADDING_BOTTOM = 44;
export type Box = { x: number; y: number; height: number; node?: CanonicalNode; gap?: Gap };
const lane = (n: CanonicalNode) => types[n.entityType][4];
const byCode = (a: CanonicalNode, b: CanonicalNode) => a.code.localeCompare(b.code) || a.id.localeCompare(b.id);
const primaryTypes = ['asset', 'risk', 'control', 'evidence', 'test'];

// Follow real links from the focus. Prefer a continuous assurance chain over a dead end.
// Each step changes lane, so even cyclic input has a maximum search depth of four.
function primaryChain(g: Graph, id: string, visible: Map<string, number>) {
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
          (n) => visible.has(n.id) && lane(n) === lane(node) + (up ? -1 : 1) && primaryTypes.includes(n.entityType),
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

export function topology(g: Graph, id: string, scope: boolean, complete: boolean) {
  const hops = scope ? new Map(g.nodes.map((n) => [n.id, 0])) : focusChain(g, id);
  const nodes = g.nodes.filter((n) => hops.has(n.id)),
    edges = g.edges.filter((e) => hops.has(e.from.id) && hops.has(e.to.id));
  const ghosts = complete ? g.gaps.filter((gap) => structural(gap) && hops.has(gap.node.id)) : [];
  const cols = [0, 1, 2, 3, 4].filter(
    (c) => scope || nodes.some((n) => types[n.entityType][4] === c) || ghosts.some((g) => types[g.target!][4] === c),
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
    contentHeight = Math.max(contentHeight, y - ROW_GAP + PADDING_BOTTOM);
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
// The gaps between columns are reserved for bends and labels. Keep the centre
// of each label there even on links that pass behind several intervening lanes.
type Route = { d: string; x: number; y: number };
export function curve(a: Box, b: Box, step = NODE_WIDTH + COLUMN_GAP, width = Infinity, under?: number): Route {
  const y = Math.max(48, a.y + a.height / 2);
  const v = Math.max(48, b.y + b.height / 2);
  const gap = (step - NODE_WIDTH) / 2;
  if (a.x === b.x) {
    // Use the inside gutter for the rightmost column, including upward links.
    const side = a.x + NODE_WIDTH + gap + 52 <= width ? 1 : -1;
    const x = a.x + (side === 1 ? NODE_WIDTH : 0);
    const turn = x + side * gap;
    const bend = Math.sign(v - y) * Math.min(28, Math.abs(v - y) / 2);
    return {
      d: `M${x} ${y} Q${turn} ${y} ${turn} ${y + bend} V${v - bend} Q${turn} ${v} ${x} ${v}`,
      x: turn,
      y: (y + v) / 2,
    };
  }
  const dir = a.x < b.x ? 1 : -1;
  const x = a.x + (dir > 0 ? NODE_WIDTH : 0);
  const u = b.x + (dir < 0 ? NODE_WIDTH : 0);
  const span = Math.round(Math.abs(b.x - a.x) / step);
  if (span <= 1) {
    const dx = (u - x) * 0.48;
    return {
      d: `M${x} ${y} C${x + dx} ${y} ${u - dx} ${v} ${u} ${v}`,
      x: (x + u) / 2,
      y: (y + v) / 2 - (Math.abs(y - v) < 24 ? 15 : 0),
    };
  }
  // Drop into a clear horizontal channel below both endpoints. Rounded turns
  // stay inside the two gutters, never crossing cards in the skipped lanes.
  const bottom = under ?? Math.max(a.y + a.height, b.y + b.height) + ROW_GAP / 2;
  const start = x + dir * gap,
    end = u - dir * gap;
  const r = Math.min(26, (bottom - y) / 2, (bottom - v) / 2);
  return {
    d: `M${x} ${y} Q${start} ${y} ${start} ${y + r} V${bottom - r} Q${start} ${bottom} ${start + dir * r} ${bottom} H${end - dir * r} Q${end} ${bottom} ${end} ${bottom - r} V${v + r} Q${end} ${v} ${u} ${v}`,
    x: start + dir * step * Math.floor(span / 2),
    y: bottom,
  };
}

export function routeEdges(t: ReturnType<typeof spread>) {
  // Index occupied rows once per pair of lanes. A ghost may be shorter than
  // a record, so do not assume that row boundaries match across the graph.
  const blocked = new Map<string, number[][]>();
  return t.edges.map((edge) => {
    const a = t.boxes.get(edge.from.id)!,
      b = t.boxes.get(edge.to.id)!;
    let under: number | undefined;
    if (Math.abs(a.x - b.x) > t.step + 1) {
      const left = Math.min(a.x, b.x),
        right = Math.max(a.x, b.x);
      const key = left + ':' + right;
      let bands = blocked.get(key);
      if (!bands) {
        bands = [];
        const boxes = [...t.boxes.values()].filter((c) => c.x > left && c.x < right).sort((a, b) => a.y - b.y);
        for (const c of boxes) {
          const prev = bands.at(-1);
          if (prev && c.y - 6 <= prev[1]) prev[1] = Math.max(prev[1], c.y + c.height + 6);
          else bands.push([c.y - 6, c.y + c.height + 6]);
        }
        blocked.set(key, bands);
      }
      under = Math.max(a.y + a.height, b.y + b.height) + ROW_GAP / 2;
      let lo = 0,
        hi = bands.length;
      while (lo < hi) {
        const m = (lo + hi) >>> 1;
        if (bands[m][1] < under) lo = m + 1;
        else hi = m;
      }
      if (bands[lo] && bands[lo][0] < under) under = bands[lo][1];
    }
    return { edge, ...curve(a, b, t.step, t.width, under) };
  });
}

// Stack only visible labels, leaving a clear header and a small separation.
// When a dense gutter fills up, reserve a slot for the pointed edge.
export function edgeLabels(routes: ReturnType<typeof routeEdges>, focus: string, pointed: string, height: number) {
  const columns = new Map<number, typeof routes>();
  const ys = new Map<string, number>();
  const top = 60,
    pitch = 24,
    limit = height - 12;
  for (const route of routes) {
    const { edge, x } = route;
    if (edge.from.id !== focus && edge.to.id !== focus && edge.id !== pointed) continue;
    const key = Math.round(x);
    const group = columns.get(key) ?? [];
    group.push(route);
    columns.set(key, group);
  }
  for (const group of columns.values()) {
    const slots = 1 + Math.floor((limit - top) / pitch);
    if (group.length > slots) {
      group.sort((a, b) => Number(b.edge.id === pointed) - Number(a.edge.id === pointed));
      group.length = slots;
    }
    group.sort((a, b) => a.y - b.y);
    let next = top;
    group.forEach(({ edge, y }, i) => {
      const center = Math.min(limit - (group.length - i - 1) * pitch, Math.max(y, next));
      ys.set(edge.id, center);
      next = center + pitch;
    });
  }
  return ys;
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
            result.push({ source, target, matched: id, field: 'sharedControlCodes', relation: 'control-framework' });
        }
  }
  return result;
}
