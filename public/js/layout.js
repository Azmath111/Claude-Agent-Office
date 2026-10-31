import { gridRoute } from './grid.js';
import { CONF } from './config.js';
export const PL = { x0: -28, x1: 28, z0: -18, z1: 18 };
const ZA = -4.2, ZB = 7.7;
const LINKS = [-13.3, -3.2, 9];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export const OWNER_DOOR = { x: 14, z: 11.6 };
// Owner streamer room: the gaming seat (home) faces the desk on the north side of the booth; OWNER_IN is just inside the door.
export const GAMER = { desk: { x: 17.4, z: 14.45 }, wall: { x0: 15.6, x1: 19.2, z: 14.0 }, bed: { x: 18.4, z0: 9.2, z1: 11.3, w: 1.35 } };
export const OWNER_SPOT = { x: 17.4, z: 15.25, yaw: Math.PI, zone: 'owner' };
export const OWNER_IN = { x: 14.75, z: 11.6, yaw: -Math.PI / 2, zone: 'owner' };
// Her corner of the streamer room: bean bag and side table in the south-west, her spot beside his chair, and the hug spots on his way back.
const BAG_AT = { x: 15.4, z: 16.8 };
export const GF = {
  bag: BAG_AT, table: { x: 14.55, z: 15.95 },
  home: { x: BAG_AT.x + 0.08, z: BAG_AT.z - 0.1, yaw: 2.46, zone: 'owner' },
  shelf: { x: 15.05, z: 15.5, yaw: -0.84, zone: 'owner' },
  side: { x: 16.74, z: 15.52, yaw: 1.95, zone: 'owner' },
  hugO: { x: 15.15, z: 14.75, yaw: 0.82, zone: 'owner' },
  hugG: { x: 15.55, z: 15.12, yaw: -2.31, zone: 'owner' },
};
export const CI_TOWER = { x: -20.5, z: 9.75 };
export const GATE = { x: -20.5, z: 18 };
export const BOARD = { x: 3.2, z: -2.75 };
export const LAB_WALL = { x0: 11.2, x1: 26.6, z: -2.55, y0: 0.9, y1: 2.2 };
export const KITCHEN = { coffee: { x: -27.05, z: 3.1 } };
export const MEET_SCREEN = { x: -12.25, z: 1.8 };
export const BREAKOUT = { x: 24.6, z: 11.7 };
export const HOLD = { x: -12.9, z: 15.0 };
// Gym wing on the east wall, entered from the end of the south corridor; nothing inside the building moved.
export const GYM = { x0: 28, x1: 36.4, z0: 1.4, z1: 14, doorZ: ZB, doorW: 1.6, cooler: { x: 28.5, z: 9.05 } };
export const SITE = { x0: PL.x0, x1: GYM.x1, z0: PL.z0, z1: PL.z1 };
export const GYM_POS = { run: [[34.3, 2.9], [34.3, 4.6]], row: [[33.9, 10.1], [33.9, 11.6]], bench: [[31.0, 5.0]], curl: [[29.6, 3.1], [31.3, 3.1]], squat: [[29.0, 5.2]], rope: [[32.4, 6.1]], yoga: [[29.9, 10.6], [31.0, 10.6], [32.1, 10.6]], pull: [[31.95, 12.9], [32.65, 12.9]], pushup: [[30.0, 12.2], [30.0, 13.2]] };
const GYM_YAW = { curl: Math.PI, yoga: 0, pull: 0 };
export const GYM_SPOTS = Object.entries(GYM_POS).flatMap(([ex, list]) => list.map(([x, z], i) => ({ x, z, yaw: GYM_YAW[ex] ?? Math.PI / 2, zone: 'gym', ex, i })));
export const GYM_MATS = GYM_SPOTS.filter((s) => s.ex === 'yoga' || s.ex === 'pushup');
export const PLANTS = [[-26.8, -2.6, 1], [-14.8, 6.0, 1.1], [-21.3, 5.6, 1.2], [-27.2, 8.6, 1.2], [-19.6, -5.6, 1], [-2.9, -5.9, 1], [10.8, -6.0, 1], [27.0, -17.0, 1.3], [-11.8, 9.9, 1], [1.2, 10.0, 1], [12.8, 16.8, 1.4], [26.7, 10.4, 1.1], [8.0, 5.6, 1.2], [-2.0, 5.8, 1.4], [26.8, 5.4, 1], [-20.7, -16.9, 1.3], [-27.2, -5.6, 1.2], [-0.5, 16.8, 1.2], [-3.4, -16.9, 1], [10.6, -16.9, 1]];

const TEAMS = [
  { id: 'd:product', label: 'Product floor', match: /^apps?$/i, x0: -18.6, x1: -3.6, z0: -17.6, z1: -5.6, cols: [-17.0, -15.2, -13.4, -9.8, -8.0, -6.2], rows: [-14.3, -8.7], spine: -11.6 },
  { id: 'd:platform', label: 'Platform pod', match: /^(packages?|libs?)$/i, x0: -2.2, x1: 10.2, z0: -17.6, z1: -5.6, cols: [-0.6, 1.2, 3.0, 6.4, 8.2], rows: [-14.3, -8.7], spine: 4.7 },
  { id: 'd:library', label: 'Library', match: /^docs?|documentation$/i, x0: 11.6, x1: 27.6, z0: -17.6, z1: -5.6, cols: [13.6, 15.4, 17.2], rows: [-11.5], spine: 12.3 },
  { id: 'd:server', label: 'Server room', match: /^(infra|deploy|ops|terraform)$/i, x0: -27.6, x1: -20.2, z0: -17.6, z1: -6.2, glass: true, door: { x: -21.4, z: -6.2 }, desks: [[-25.6, -8.2], [-23.6, -8.2]] },
  { id: 'd:studio', label: 'Studio', match: null, x0: 2.4, x1: 11.4, z0: 9.6, z1: 17.4, cols: [3.8, 5.6, 7.4, 9.2], rows: [13.4], spine: 2.4, south: true },
];

const FIXED = [
  { id: 'lounge', label: 'Kitchen and lounge', x0: -27.6, x1: -14.2, z0: -2.8, z1: 6.4, open: true },
  { id: 'meeting', label: 'Meeting room', x0: -12.4, x1: -4.2, z0: -2.6, z1: 6.2, glass: true, door: { x: -6.2, z: -2.6 } },
  { id: 'center', label: 'Orchestrator', x0: -2.2, x1: 8.2, z0: -2.6, z1: 6.2, open: true },
  { id: 'lab', label: 'Test lab', x0: 10.2, x1: 27.6, z0: -2.6, z1: 6.2, glass: true, door: { x: 11.4, z: -2.6 } },
  { id: 'reception', label: 'Reception', x0: -14, x1: 1.6, z0: 9.6, z1: 17.6, open: true },
  { id: 'owner', label: 'Owner corner', x0: 14, x1: 19.2, z0: 9.0, z1: 17.75, glass: true, door: { x: OWNER_DOOR.x, z: OWNER_DOOR.z } },
  { id: 'play', label: 'Breakout and games', x0: 19.4, x1: 27.6, z0: 9.6, z1: 17.6, open: true },
  { id: 'entrance', label: 'Entrance', x0: -27.6, x1: -15, z0: 9.6, z1: 17.6, open: true },
  { id: 'gym', label: 'Gym', x0: GYM.x0 + 0.1, x1: GYM.x1 - 0.1, z0: GYM.z0 + 0.1, z1: GYM.z1 - 0.1 },
];

export function teamOf(folder) {
  if (!folder) return 'd:studio';
  for (const t of TEAMS) { const re = CONF.sections.has(t.id) ? CONF.sections.get(t.id) : t.match; if (re && re.test(folder)) return t.id; }
  return 'd:studio';
}

export function computeLayout() {
  const zones = [...TEAMS.map((t) => ({ ...t, kind: 'district' })), ...FIXED.map((z) => ({ ...z, kind: 'fixed' }))];
  const byId = new Map(zones.map((z) => [z.id, z]));
  const L = { zones, byId, desks: new Map(), key: 'office-v3', zoneFor: teamOf };
  for (const t of TEAMS) L.desks.set(t.id, t.desks ? serverSlots(t) : podSlots(t));
  L.desks.set('lab', labSlots());
  L.desks.set('center', centerSlots());
  L.lounge = loungeSpots();
  L.extra = new Map();
  L.rooms = new Set(['meeting', 'breakout']);
  L.meeting = meetingSeats();
  const ahead = (s, d) => ({ x: s.x + Math.sin(s.yaw) * d, z: s.z + Math.cos(s.yaw) * d });
  L.presenter = { x: -11.45, z: 0.75, yaw: Math.PI / 2, zone: 'meeting', present: true, desk: { x: -11.45, z: 1.8 }, exit: [{ x: -11.45, z: 0.0 }, { x: -6.2, z: -2.0 }, { x: -6.2, z: -2.6 }, { x: -6.2, z: ZA }] };
  L.board = { x: -11.55, z: 3.3, yaw: -Math.PI / 2, zone: 'meeting', exit: [{ x: -10.8, z: 4.2 }, { x: -6.2, z: 3.75 }, { x: -6.2, z: -2.0 }, { x: -6.2, z: -2.6 }, { x: -6.2, z: ZA }] };
  L.desks.set('meeting', [L.presenter, ...L.meeting.map((s) => ({ ...s, desk: ahead(s, 0.7) }))]);
  const ring = (c, n, r, zone, stand) => Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2 + 0.3, x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r; return { x, z, yaw: Math.atan2(c.x - x, c.z - z), zone, stand, desk: { x: c.x, z: c.z }, exit: [{ x, z: ZB }] }; });
  L.desks.set('breakout', ring(BREAKOUT, 6, 1.15, 'breakout', true));
  L.hold = ring(HOLD, 2, 0.75, 'reception', true);
  L.byId.set('breakout', { id: 'breakout', label: 'Breakout table', x0: BREAKOUT.x - 2.2, x1: BREAKOUT.x + 2.2, z0: BREAKOUT.z - 2.2, z1: BREAKOUT.z + 2.2 });
  return L;
}

function slot(x, z, yaw, zone, exit, extra = {}) {
  const fx = Math.sin(yaw), fz = Math.cos(yaw);
  return { x, z, yaw, zone, desk: { x: x + fx * 0.86, z: z + fz * 0.86 }, exit, ...extra };
}
function podSlots(t) {
  const out = [];
  const corridor = t.south ? ZB : ZA;
  for (const zc of t.rows) for (const side of [-1, 1]) for (const x of t.cols) {
    const z = zc + side * 1.26, yaw = side < 0 ? 0 : Math.PI;
    const az = z + side * 0.95;
    out.push(slot(x, z, yaw, t.id, [{ x, z: az }, { x: t.spine, z: az }, { x: t.spine, z: corridor }]));
  }
  const mid = (t.x0 + t.x1) / 2;
  return out.sort((a, b) => Math.abs(a.x - t.spine) - Math.abs(b.x - t.spine) || Math.abs(a.x - mid) - Math.abs(b.x - mid));
}
function serverSlots(t) {
  return t.desks.map(([x, z]) => slot(x, z, Math.PI, t.id, [{ x, z: z + 0.95 }, { x: t.door.x, z: z + 0.95 }, { x: t.door.x, z: t.door.z }, { x: t.door.x, z: ZA }]));
}
function labSlots() {
  const out = [];
  for (const z of [1.7, 4.9]) for (const x of [13.6, 16.6, 19.6, 22.6]) {
    const az = z + 0.95;
    out.push(slot(x, z, Math.PI, 'lab', [{ x, z: az }, { x: 11.4, z: az }, { x: 11.4, z: -2.6 }, { x: 11.4, z: ZA }]));
  }
  return out;
}
function centerSlots() {
  const out = [];
  for (const [x, z] of [[3.0, 2.2], [0.2, 1.4], [5.8, 0.6], [0.8, 4.6], [6.0, 3.6]]) {
    const yaw = Math.atan2(OWNER_DOOR.x - x, OWNER_DOOR.z - z);
    const bx = x - Math.sin(yaw) * 0.95, bz = z - Math.cos(yaw) * 0.95;
    out.push(slot(x, z, yaw, 'center', [{ x: bx, z: bz }, { x: bx, z: ZA }], { main: true }));
  }
  return out;
}
function loungeSpots() {
  const hub = { x: -13.3, z: 2.2 };
  const S = (x, z, yaw, act, via) => ({ x, z, yaw, act, zone: 'lounge', exit: [...via, hub] });
  const out = [];
  for (const [i, x] of [-19.2, -18.4, -17.6].entries()) out.push(S(x, 0.05, 0, 'sofa', [{ x, z: 0.95 + i * 0.01 }]));
  for (const x of [-19.2, -18.4, -17.6]) out.push(S(x, 4.25, Math.PI, 'sofa', [{ x, z: 3.45 }]));
  out.push(S(-21.3, 2.2, Math.PI / 2, 'sofa', [{ x: -20.35, z: 2.2 }, { x: -20.35, z: 0.9 }]));
  for (const z of [2.3, 3.4, 4.5]) out.push(S(-23.0, z, -Math.PI / 2, 'coffee', [{ x: -22.4, z }]));
  for (const z of [2.3, 3.4, 4.5]) out.push(S(-25.25, z, Math.PI / 2, 'coffee', [{ x: -25.25, z: 1.2 }, { x: -22.2, z: 1.2 }]));
  for (const z of [-2.0, -0.9, 0.2]) out.push(S(-26.7, z, -Math.PI / 2, 'window', [{ x: -25.6, z }]));
  for (const x of [-25.6, -24.3]) out.push(S(x, -2.0, Math.PI, 'window', [{ x, z: -1.0 }]));
  const pairs = [[-15.6, -1.6], [-15.6, 4.9], [-16.2, 1.6]];
  for (const [x, z] of pairs) {
    out.push(S(x - 0.5, z, Math.PI / 2, 'chat', [{ x: x - 0.5, z }]));
    out.push(S(x + 0.5, z, -Math.PI / 2, 'chat', [{ x: x + 0.5, z }]));
  }
  for (const [x, z, yaw] of [[22.4, -9.8, Math.PI * 0.75], [24.6, -9.8, -Math.PI * 0.75], [23.5, -12.2, Math.PI]]) out.push({ x, z, yaw, act: 'sofa', zone: 'd:library', exit: [{ x, z: z + 1.2 }, { x: 23.5, z: ZA }] });
  for (let r = 0; r < 4; r++) for (let c = 0; c < 6; c++) { const x = -26.6 + c * 0.9 + (r % 2) * 0.45, z = 10.6 + r * 0.95; out.push({ x, z, yaw: Math.PI, act: 'chat', zone: 'entrance', exit: [{ x, z: ZB }] }); }
  for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++) { const x = -13.4 + c * 0.9 + (r % 2) * 0.45, z = 10.4 + r * 0.95; out.push({ x, z, yaw: Math.PI, act: 'chat', zone: 'reception', exit: [{ x, z: ZB }] }); }
  return out;
}
function meetingSeats() {
  const out = [];
  const cx = -8.3, cz = 1.8;
  const via = (x, z) => [{ x, z }, { x: -6.2, z: z < cz ? cz - 1.95 : cz + 1.95 }, { x: -6.2, z: -2.0 }, { x: -6.2, z: -2.6 }, { x: -6.2, z: ZA }];
  for (let i = 0; i < 4; i++) { const x = cx - 2.1 + i * 1.4; out.push({ x, z: cz - 1.25, yaw: 0, zone: 'meeting', exit: via(x, cz - 1.95) }); }
  for (let i = 0; i < 4; i++) { const x = cx - 2.1 + i * 1.4; out.push({ x, z: cz + 1.25, yaw: Math.PI, zone: 'meeting', exit: via(x, cz + 1.95) }); }
  return out;
}

// Overflow seating for a full zone: a hot-desk bench along the widest free margin, built on demand.
export function extraSlots(L, zid) {
  if (L.extra.has(zid)) return L.extra.get(zid);
  const z = L.byId.get(zid), list = L.desks.get(zid) || [];
  const out = [];
  L.extra.set(zid, out);
  if (!z || !list.length) return out;
  let bx0 = Infinity, bx1 = -Infinity, bz0 = Infinity, bz1 = -Infinity;
  for (const s of list) for (const p of [s, s.desk]) { bx0 = Math.min(bx0, p.x - 0.9); bx1 = Math.max(bx1, p.x + 0.9); bz0 = Math.min(bz0, p.z - 0.9); bz1 = Math.max(bz1, p.z + 0.9); }
  const m = { W: bx0 - z.x0, E: z.x1 - bx1, N: bz0 - z.z0, S: z.z1 - bz1 };
  const side = Object.keys(m).reduce((a, b) => (m[b] > m[a] ? b : a));
  if (m[side] < 1.7) return out;
  const near = (p) => list.reduce((a, b) => (Math.hypot(b.x - p.x, b.z - p.z) < Math.hypot(a.x - p.x, a.z - p.z) ? b : a));
  const along = side === 'W' || side === 'E' ? [z.z0 + 0.9, z.z1 - 0.9] : [z.x0 + 0.9, z.x1 - 0.9];
  for (let u = along[0]; u <= along[1] + 1e-6; u += 0.85) {
    let x, zz, yaw;
    if (side === 'E') { x = z.x1 - 1.35; zz = u; yaw = Math.PI / 2; }
    else if (side === 'W') { x = z.x0 + 1.35; zz = u; yaw = -Math.PI / 2; }
    else if (side === 'N') { x = u; zz = z.z0 + 1.35; yaw = Math.PI; }
    else { x = u; zz = z.z1 - 1.35; yaw = 0; }
    const back = { x: x - Math.sin(yaw) * 0.8, z: zz - Math.cos(yaw) * 0.8 };
    out.push(slot(x, zz, yaw, zid, [back, ...near(back).exit.slice(1)], { extra: true }));
  }
  return out;
}
// Last resort when no desk is free anywhere: stand at the zone edge nearest its corridor, never hidden.
export function standSlot(L, zid, n) {
  const z = L.byId.get(zid) || L.byId.get('center');
  const cz = (z.z0 + z.z1) / 2, toB = Math.abs(cz - ZB) < Math.abs(cz - ZA), edge = toB ? z.z0 + 0.45 : z.z1 - 0.45;
  const per = Math.max(1, Math.floor((z.x1 - z.x0 - 1.2) / 0.8)), row = Math.floor(n / per);
  const x = z.x0 + 0.6 + (n % per) * 0.8, zz = edge + (toB ? 1 : -1) * row * 0.8, yaw = toB ? 0 : Math.PI;
  return { x, z: zz, yaw, zone: zid, stand: true, desk: { x: x + Math.sin(yaw) * 0.86, z: zz + Math.cos(yaw) * 0.86 }, exit: [{ x, z: toB ? ZB : ZA }] };
}

export function ownerStand(n) {
  return { x: OWNER_DOOR.x - 1.4 - Math.floor(n / 4) * 1.0, z: OWNER_DOOR.z - 1.2 + (n % 4) * 0.9, yaw: Math.PI / 2, zone: 'owner-q', exit: [{ x: 12.2, z: ZB }] };
}
export function ciStand() { return { x: CI_TOWER.x + 1.4, z: CI_TOWER.z + 2.2, yaw: Math.PI, zone: 'entrance', exit: [{ x: CI_TOWER.x + 1.4, z: ZB }] }; }

function zoneAt(L, p) {
  for (const z of L.zones) if (p.x >= z.x0 && p.x <= z.x1 && p.z >= z.z0 && p.z <= z.z1) return z;
  return null;
}
const near = (a, b, d = 0.25) => Math.hypot(a.x - b.x, a.z - b.z) < d;
function allSpots(L) {
  if (L._spots) return L._spots;
  const s = [];
  for (const list of L.desks.values()) s.push(...list);
  s.push(...L.lounge, ...L.meeting);
  return (L._spots = s);
}
function chainFor(L, p, zoneId, exit) {
  if (exit) return [p, ...exit];
  const spots = allSpots(L);
  const hit = spots.find((s) => near(s, p));
  if (hit) return [p, ...hit.exit];
  let best = null, bd = 2.6;
  for (const s of spots) { const d = Math.hypot(s.x - p.x, s.z - p.z); if (d < bd) { bd = d; best = s; } }
  if (best) return [p, ...best.exit];
  const z = (zoneId && L.byId.get(zoneId)) || zoneAt(L, p);
  if (z && z.door) return [p, { x: z.door.x, z: z.door.z }, { x: z.door.x, z: Math.abs(z.door.z - ZA) < Math.abs(z.door.z - ZB) ? ZA : ZB }];
  return [p, { x: p.x, z: Math.abs(p.z - ZA) < Math.abs(p.z - ZB) ? ZA : ZB }];
}
const lineOf = (p) => (Math.abs(p.z - ZA) < 0.05 ? 'A' : Math.abs(p.z - ZB) < 0.05 ? 'B' : LINKS.some((x) => Math.abs(p.x - x) < 0.05) ? 'L' : 'A');

export function route(L, from, fromZone, to, toZone) {
  if (L.grid) { const r = gridRoute(L.grid, from, to); if (r) return r; }
  const a = chainFor(L, from, fromZone, from.exit), b = chainFor(L, to, toZone, to.exit);
  const sameZone = fromZone && toZone && fromZone === toZone && !fromZone.startsWith('d:') && fromZone !== 'lab' && fromZone !== 'center';
  if (sameZone || Math.hypot(from.x - to.x, from.z - to.z) < 1.3) return [from, to];
  for (let i = 0; i < a.length; i++) for (let j = 0; j < b.length; j++) if (i && j && near(a[i], b[j], 0.05)) return dedupe([...a.slice(0, i + 1), ...b.slice(0, j).reverse()]);
  const pa = a[a.length - 1], pb = b[b.length - 1];
  const la = lineOf(pa), lb = lineOf(pb);
  let mid = [];
  const zOf = (l) => (l === 'B' ? ZB : ZA);
  if (la === 'L' && lb === 'L') mid = Math.abs(pa.x - pb.x) < 0.05 ? [] : [{ x: pa.x, z: ZA }, { x: pb.x, z: ZA }];
  else if (la === 'L') mid = [{ x: pa.x, z: zOf(lb) }];
  else if (lb === 'L') mid = [{ x: pb.x, z: zOf(la) }];
  else if (la !== lb) {
    const c = LINKS.reduce((m, x) => (Math.abs(pa.x - x) + Math.abs(pb.x - x) < Math.abs(pa.x - m) + Math.abs(pb.x - m) ? x : m), LINKS[0]);
    mid = [{ x: c, z: zOf(la) }, { x: c, z: zOf(lb) }];
  }
  return dedupe([...a, ...mid, ...b.slice().reverse()]);
}
function dedupe(pts) {
  const out = [];
  for (const p of pts) {
    const l = out[out.length - 1];
    if (!l || Math.hypot(p.x - l.x, p.z - l.z) > 0.05) out.push({ x: p.x, z: p.z });
  }
  return out;
}

export function pathOf(pts) {
  const lens = [0];
  for (let i = 1; i < pts.length; i++) lens.push(lens[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
  return { pts, lens, L: lens[lens.length - 1] };
}
export function pointAt(p, d) {
  for (let i = 1; i < p.pts.length; i++) {
    if (d <= p.lens[i] || i === p.pts.length - 1) {
      const seg = p.lens[i] - p.lens[i - 1] || 1, f = clamp((d - p.lens[i - 1]) / seg, 0, 1);
      const a = p.pts[i - 1], b = p.pts[i];
      return { x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f, dx: b.x - a.x, dz: b.z - a.z };
    }
  }
  const l = p.pts[p.pts.length - 1];
  return { x: l.x, z: l.z, dx: 0, dz: 1 };
}
