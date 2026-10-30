// Walkable grid baked from furniture and wall footprints (inflated by a body clearance), with A* and
// line-of-sight smoothing. Targets inside furniture (a sofa seat, a desk chair) are reached from the
// nearest free cell, so only the last short sit-down step leaves the grid.
const CELL = 0.25;

export function makeGrid(boxes, bounds, clear = 0.27) {
  const x0 = bounds.x0, z0 = bounds.z0;
  const W = Math.ceil((bounds.x1 - x0) / CELL), H = Math.ceil((bounds.z1 - z0) / CELL);
  const g = new Uint8Array(W * H);
  for (const b of boxes) {
    const i0 = Math.max(0, Math.floor((b[0] - clear - x0) / CELL)), i1 = Math.min(W - 1, Math.floor((b[2] + clear - x0) / CELL));
    const j0 = Math.max(0, Math.floor((b[1] - clear - z0) / CELL)), j1 = Math.min(H - 1, Math.floor((b[3] + clear - z0) / CELL));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const cx = x0 + (i + 0.5) * CELL, cz = z0 + (j + 0.5) * CELL;
      if (cx >= b[0] - clear && cx <= b[2] + clear && cz >= b[1] - clear && cz <= b[3] + clear) g[j * W + i] = 1;
    }
  }
  return { x0, z0, W, H, g, boxes, f: new Float32Array(W * H), from: new Int32Array(W * H), seen: new Uint32Array(W * H), stamp: 0 };
}

const cellOf = (G, p) => {
  const i = Math.min(G.W - 1, Math.max(0, Math.floor((p.x - G.x0) / CELL))), j = Math.min(G.H - 1, Math.max(0, Math.floor((p.z - G.z0) / CELL)));
  return j * G.W + i;
};
const centre = (G, c) => ({ x: G.x0 + ((c % G.W) + 0.5) * CELL, z: G.z0 + (Math.floor(c / G.W) + 0.5) * CELL });
export const blocked = (G, p) => G.g[cellOf(G, p)] === 1;

function nearestFree(G, c) {
  if (!G.g[c]) return c;
  const W = G.W, ci = c % W, cj = Math.floor(c / W);
  for (let r = 1; r < 24; r++) {
    let best = -1, bd = Infinity;
    for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
      if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue;
      const i = ci + di, j = cj + dj;
      if (i < 0 || j < 0 || i >= W || j >= G.H) continue;
      const k = j * W + i;
      if (G.g[k]) continue;
      const d = di * di + dj * dj;
      if (d < bd) { bd = d; best = k; }
    }
    if (best >= 0) return best;
  }
  return c;
}

function lineFree(G, a, b) {
  const dx = b.x - a.x, dz = b.z - a.z, n = Math.ceil(Math.hypot(dx, dz) / (CELL * 0.5));
  for (let s = 1; s < n; s++) if (G.g[cellOf(G, { x: a.x + (dx * s) / n, z: a.z + (dz * s) / n })]) return false;
  return true;
}

// Binary-heap A* over 8 neighbours with an octile heuristic; scratch arrays are reused between calls.
function astar(G, s, t) {
  if (s === t) return [s];
  const W = G.W, f = G.f, from = G.from, seen = G.seen;
  const stamp = ++G.stamp;
  const gs = new Map();
  const heap = [];
  const push = (c, v) => { heap.push([v, c]); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
  const ti = t % W, tj = Math.floor(t / W);
  const h = (c) => { const dx = Math.abs((c % W) - ti), dz = Math.abs(Math.floor(c / W) - tj); return Math.max(dx, dz) + 0.414 * Math.min(dx, dz); };
  gs.set(s, 0); seen[s] = stamp; from[s] = -1; push(s, h(s));
  let n = 0;
  while (heap.length && n++ < 60000) {
    const [, c] = pop();
    if (c === t) break;
    const g0 = gs.get(c), ci = c % W, cj = Math.floor(c / W);
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if (!di && !dj) continue;
      const i = ci + di, j = cj + dj;
      if (i < 0 || j < 0 || i >= W || j >= G.H) continue;
      const k = j * W + i;
      if (G.g[k]) continue;
      if (di && dj && (G.g[cj * W + i] || G.g[j * W + ci])) continue;
      const ng = g0 + (di && dj ? 1.414 : 1);
      if (seen[k] === stamp && ng >= gs.get(k)) continue;
      seen[k] = stamp; gs.set(k, ng); from[k] = c; push(k, ng + h(k));
    }
  }
  if (seen[t] !== stamp) return null;
  const out = [];
  for (let c = t; c !== -1; c = from[c]) out.push(c);
  return out.reverse();
}

export function gridRoute(G, from, to) {
  const s = nearestFree(G, cellOf(G, from)), t = nearestFree(G, cellOf(G, to));
  const cells = astar(G, s, t);
  if (!cells) return null;
  const pts = cells.map((c) => centre(G, c));
  const sm = [pts[0]];
  let i = 0;
  while (i < pts.length - 1) {
    let j = pts.length - 1;
    while (j > i + 1 && !lineFree(G, pts[i], pts[j])) j--;
    sm.push(pts[j]); i = j;
  }
  const out = [{ x: from.x, z: from.z }];
  for (const p of sm) { const l = out[out.length - 1]; if (Math.hypot(p.x - l.x, p.z - l.z) > 0.08) out.push(p); }
  const l = out[out.length - 1];
  if (Math.hypot(to.x - l.x, to.z - l.z) > 0.05) out.push({ x: to.x, z: to.z });
  if (out.length > 2 && lineFree(G, out[0], out[2]) && !blocked(G, out[0])) out.splice(1, 1);
  return out;
}
