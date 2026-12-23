import { types, walk, type Graph, type CanonicalNode as Node, type Gap, type Edge, type Entity } from './engine';
export type Mode = 'spine' | 'lanes' | 'radar';
export const W = 166,
  H = 78;
export const gapKey = (gap: Gap) => gap.node.id + '/' + gap.kind;
export type Tile = { id: string; node: Node; gap?: Gap; layer: number; x: number; y: number };
export const gapLabels = {
  missing_control: ['Kontrol eksik', 'Missing control'],
  missing_evidence: ['Kanıt eksik', 'Missing evidence'],
  untested_control: ['Test eksik', 'Missing test'],
  weakened_chain: ['Zayıflamış zincir', 'Weakened chain'],
  orphan_record: ['Bağlantı eksik', 'Missing link'],
};
// Use the full directed graph for reachability, independently of the render budget.
export function trace(g: Graph, n: Node, edge?: Edge) {
  const up = walk(g, edge?.from.id ?? n.id, 'up'),
    down = walk(g, edge?.to.id ?? n.id, 'down');
  const ids = new Set([...up.keys(), ...down.keys()]);
  const onPath = (e: Edge) => e === edge || [up, down].some((side) => side.has(e.from.id) && side.has(e.to.id));
  return { ids, onPath, up, down };
}
export function layout(g: Graph, n: Node, mode: Mode, segment: Entity | '', gaps: Gap[], edge?: Edge, gap?: Gap) {
  const radar = mode === 'radar',
    lanes = mode === 'lanes',
    width = lanes ? 706 : 628,
    height = radar ? 514 : 570;
  const chain = trace(g, n, edge),
    dist = walk(g, n.id, 'both');
  const rank = (a: Node) => (chain.ids.has(a.id) ? 0 : dist.has(a.id) ? 1 : 2);
  const candidates = g.nodes
    .filter((a) => !segment || a.entityType === segment)
    .sort(
      (a, b) =>
        rank(a) - rank(b) ||
        (dist.get(a.id) ?? Infinity) - (dist.get(b.id) ?? Infinity) ||
        a.code.localeCompare(b.code),
    );
  const tiles = new Map<string, Tile>(),
    counts = [0, 0, 0, 0, 0];
  const add = (node: Node, missing?: Gap) => {
    const id = missing ? gapKey(missing) : node.id,
      layer = types[missing?.target ?? node.entityType][4];
    if (tiles.has(id) || (radar ? tiles.size >= 9 : counts[layer] >= 3)) return;
    const col = counts[layer]++;
    let x = (lanes ? 112 : 24) + (lanes ? col : [1, 0, 2][col]) * 202,
      y = 20 + layer * 113;
    if (radar) {
      const [dx, dy] = [
        [0, 0],
        [0, -188],
        [211, 0],
        [0, 188],
        [-211, 0],
        [190, -126],
        [190, 126],
        [-190, 126],
        [-190, -126],
      ][tiles.size];
      x = width / 2 - W / 2 + dx;
      y = height / 2 - H / 2 + dy;
    }
    tiles.set(id, { id, node, gap: missing, layer, x, y });
  };
  add(n);
  if (edge) {
    add(edge.from);
    add(edge.to);
  }
  if (gap && gap.kind !== 'weakened_chain') add(gap.node, gap);
  const ghosts = new Map<string, Gap[]>();
  for (const m of gaps)
    if (m.kind !== 'weakened_chain') {
      const list = ghosts.get(m.node.id) ?? [];
      list.push(m);
      ghosts.set(m.node.id, list);
    }
  for (const a of candidates) if (chain.ids.has(a.id)) add(a);
  for (const a of [...tiles.values()]) if (!a.gap) ghosts.get(a.id)?.forEach((m) => add(a.node, m));
  for (const a of candidates) {
    add(a);
    if (tiles.has(a.id)) for (const m of ghosts.get(a.id) ?? []) add(a, m);
  }
  // Align missing targets under their owners, avoiding crossed sibling branches.
  if (!radar)
    for (let layer = 0; layer < 5; layer++) {
      const group = [...tiles.values()].filter((t) => t.layer === layer && t.gap);
      const slots = group.map((t) => t.x).sort((a, b) => a - b);
      group
        .sort((a, b) => tiles.get(a.node.id)!.x - tiles.get(b.node.id)!.x)
        .forEach((t, i) => {
          t.x = slots[i];
        });
    }
  const lines: { d: string; edge?: Edge; gap?: Gap; active: boolean }[] = [];
  // One spanning forest avoids parallel bundles. Non-tree mappings remain in the inspector.
  const parent = new Map<string, string>();
  function root(key: string): string {
    return parent.has(key) ? root(parent.get(key)!) : key;
  }
  function join(a: Tile, b: Tile, e?: Edge, m?: Gap) {
    if (root(a.id) === root(b.id)) return;
    parent.set(root(a.id), root(b.id));
    const active = e ? chain.onPath(e) : chain.ids.has(a.node.id);
    lines.push({ d: route(a, b, radar, lines.length), edge: e, gap: m, active });
  }
  const visible = g.edges.filter((e) => tiles.has(e.from.id) && tiles.has(e.to.id));
  for (const e of visible.sort(
    (a, b) =>
      Number(b === edge) - Number(a === edge) ||
      Number(chain.onPath(b)) - Number(chain.onPath(a)) ||
      Number(b.from === n || b.to === n) - Number(a.from === n || a.to === n) ||
      a.id.localeCompare(b.id),
  ))
    join(tiles.get(e.from.id)!, tiles.get(e.to.id)!, e);
  for (const b of tiles.values()) if (b.gap) join(tiles.get(b.node.id)!, b, undefined, b.gap);
  return { tiles: [...tiles.values()], lines, width, height, chain, total: candidates.length };
}
// Ports terminate at tile boundaries. Long jumps travel in inter-column gutters.
function route(a: Tile, b: Tile, radar: boolean, index: number) {
  const x = a.x + W / 2,
    y = a.y + H / 2,
    u = b.x + W / 2,
    v = b.y + H / 2,
    dy = Math.sign(v - y),
    dx = Math.sign(u - x);
  if (radar) {
    const port = (p: number, q: number, r: number, s: number) => {
      const t = Math.min(W / 2 / Math.abs(r - p), H / 2 / Math.abs(s - q));
      return [p + t * (r - p), q + t * (s - q)].join(' ');
    };
    if ((x === 314 && y === 257) || (u === 314 && v === 257))
      return 'M' + port(x, y, u, v) + 'L' + port(u, v, x, y);
    // Side channels keep chord links outside the central tile.
    const left = (p: number) => (p < 314 ? 219 : 409);
    const rail = (p: number) => (p < 257 ? 198 : 316);
    const end = (p: number, q: number) => (p === 314 ? [p, rail(q)] : [left(p), q]);
    const [sx, sy] = end(x, y),
      [tx, ty] = end(u, v);
    return 'M' + x + ' ' + y + 'L' + sx + ' ' + sy + 'V' + rail(y) + 'H' + tx + 'V' + ty + 'L' + u + ' ' + v;
  }
  const shift = ((index % 5) - 2) * 3;
  if (!dy && Math.abs(x - u) < 210) return 'M' + (x + (dx * W) / 2) + ' ' + y + 'H' + (u - (dx * W) / 2);
  if (!dy) return 'M' + x + ' ' + a.y + 'V' + (a.y - 14) + 'H' + u + 'V' + b.y;
  const sy = y + (dy * H) / 2,
    ty = v - (dy * H) / 2,
    mid = (sy + ty) / 2 + shift;
  if (Math.abs(y - v) < 114)
    return 'M' + x + ' ' + sy + 'C' + x + ' ' + mid + ' ' + u + ' ' + mid + ' ' + u + ' ' + ty;
  const gutter = x + (dx || (x > 400 ? -1 : 1)) * 101 + shift;
  return 'M' + x + ' ' + sy + 'v' + dy * 14 + 'H' + gutter + 'V' + (ty - dy * 14) + 'H' + u + 'V' + ty;
}
