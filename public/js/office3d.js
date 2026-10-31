import * as THREE from 'three';
import { Kit, G, hash } from './kit3d.js';
import { PL, OWNER_DOOR, OWNER_SPOT, CI_TOWER, BOARD, LAB_WALL, KITCHEN, GATE, GYM, PLANTS } from './layout.js';
import { LOGO, PRODUCT } from './brand.js';
import { buildStream } from './stream3d.js';
import { buildGym } from './gym3d.js';

const FONT = 'Geist, system-ui, sans-serif';
export const C = {
  floor: '#e4e7ea', wall: '#f5f6f7', frame: '#3a3f47', wood: '#c9a77f', woodDark: '#8c6a4a', metal: '#9aa3ae', chair: '#465066',
  screen: '#353a44', white: '#f4f3f0', grass: '#b7d29c', road: '#8b9096', walk: '#d9d6cf', felt: '#7d8c86',
};
const ZONE = {
  'd:product': '#cddbea', 'd:platform': '#d3e5d5', 'd:studio': '#e3dbee', 'd:library': '#dcc19a', 'd:server': '#c3c9d0',
  play: '#e3dccf', gym: '#d9dde0', lounge: '#dfc49d', meeting: '#d3d8de', center: '#efe9df', lab: '#d4e2ea', reception: '#ebe5da', owner: '#dcc19a', entrance: '#e6e1d7',
};
const BOOKS = ['#3d5a80', '#e07a5f', '#81b29a', '#f2cc8f', '#6d597a', '#c44536', '#2a9d8f', '#e9c46a'];
const GREENS = ['#7fae6a', '#6c9c5a', '#8fbf78', '#5e8f4f'];
let seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

export function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); if (draw) draw(g, w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.userData.g = g;
  return t;
}

const TILE_W = 256, TILE_H = 160;
export const TILE = { off: 0, saver: 1, codeA: 2, codeB: 3, read: 4, termA: 5, termB: 6, alert: 7 };
function screenAtlas() {
  return canvasTex(TILE_W * 4, TILE_H * 2, (g) => {
    const cell = (i, bg, fn) => { const x = (i % 4) * TILE_W, y = Math.floor(i / 4) * TILE_H; g.save(); g.translate(x, y); g.fillStyle = bg; g.fillRect(0, 0, TILE_W, TILE_H); fn && fn(); g.restore(); };
    const lines = (ink, hl, cur) => { for (let i = 0; i < 7; i++) { const y = 34 + i * 16, w = 40 + ((i * 53) % 130); if (hl === i) { g.fillStyle = 'rgba(217,138,28,0.28)'; g.fillRect(14, y - 6, 228, 14); } g.fillStyle = i % 3 === 1 ? '#7c8ea6' : ink; g.fillRect(28 + (i % 3) * 12, y - 3, w, 6); } if (cur != null) { g.fillStyle = '#2b2d30'; g.fillRect(28 + 24 + 90 + cur, 34 + 5 * 16 - 7, 3, 14); } g.fillStyle = 'rgba(0,0,0,0.08)'; g.fillRect(0, 0, TILE_W, 18); };
    cell(0, '#1b1f27');
    cell(1, '#22324a', () => { const gr = g.createLinearGradient(0, 0, TILE_W, TILE_H); gr.addColorStop(0, '#2d4466'); gr.addColorStop(1, '#1a2333'); g.fillStyle = gr; g.fillRect(0, 0, TILE_W, TILE_H); g.fillStyle = 'rgba(255,255,255,0.55)'; g.font = `600 22px ${FONT}`; g.textAlign = 'center'; g.fillText(PRODUCT, 128, 88, 236); });
    cell(2, '#f3f1ec', () => lines('#b8b4ac', null, 0));
    cell(3, '#f3f1ec', () => lines('#b8b4ac', null, 30));
    cell(4, '#f3f1ec', () => lines('#b8b4ac', 3, null));
    const term = (cur) => () => { g.fillStyle = '#1e2125'; g.fillRect(0, 0, TILE_W, 18); for (let i = 0; i < 5; i++) { g.fillStyle = '#7fd69a'; g.fillRect(16, 34 + i * 20, 8, 6); g.fillStyle = '#9aa3ad'; g.fillRect(32, 34 + i * 20, 50 + ((i * 47) % 120), 6); } if (cur) { g.fillStyle = '#d9dcdf'; g.fillRect(16, 136, 10, 14); } };
    cell(5, '#121417', term(true));
    cell(6, '#121417', term(false));
    cell(7, '#3a1414', () => { g.fillStyle = '#D23F33'; g.fillRect(0, 0, TILE_W, 22); g.beginPath(); g.arc(128, 92, 34, 0, 7); g.fill(); g.fillStyle = '#fff'; g.fillRect(124, 70, 8, 28); g.fillRect(124, 104, 8, 8); });
  });
}
export function tileUV(i) { const u0 = (i % 4) / 4, v1 = 1 - Math.floor(i / 4) / 2; return [u0 + 0.004, v1 - 0.5 + 0.006, u0 + 0.25 - 0.004, v1 - 0.006]; }

function labelAtlas(items) {
  const px = 72, rowH = 96, font = `640 ${px}px ${FONT}`;
  const m = document.createElement('canvas').getContext('2d'); m.font = font;
  const ws = items.map((it) => Math.ceil(m.measureText(it.text).width) + 24);
  const W = 1024, H = 2048;
  let x = 0, y = 0;
  const rects = items.map((it, i) => { if (x + ws[i] > W) { x = 0; y += rowH; } const r = { x, y, w: ws[i], h: rowH }; x += ws[i] + 8; return r; });
  const tex = canvasTex(W, H, (g) => { g.font = font; g.fillStyle = '#2C2A27'; g.textBaseline = 'middle'; items.forEach((it, i) => g.fillText(it.text, rects[i].x + 12, rects[i].y + rowH / 2 + 4)); });
  const k = new Kit({ uv: true, material: new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }) });
  items.forEach((it, i) => {
    const r = rects[i], aspect = r.w / r.h;
    let w = aspect * it.h;
    const s = it.maxW && w > it.maxW ? it.maxW / w : 1; w *= s;
    const x0 = it.align === 'left' ? it.x + w / 2 : it.x;
    k.add(new THREE.PlaneGeometry(w, it.h * s), '#ffffff', x0, 0.05, it.z, { rx: -Math.PI / 2, cast: false, uv: [r.x / W, 1 - (r.y + r.h) / H, (r.x + r.w) / W, 1 - r.y / H] });
  });
  const mesh = k.build(false); mesh.children[0].renderOrder = 1;
  return mesh;
}

export function buildOffice(scene, L, opts) {
  seed = 7;
  const shadows = opts.shadows;
  const H = { deskSpots: new Map(), screens: null, glow: null, picks: [] };
  // Pick index for merged static geometry: one sphere per clickable object, no extra draw calls.
  const pick = (kind, label, x, y, z, r, extra = {}) => H.picks.push({ id: kind + ':' + H.picks.length, kind, label, x, y, z, r, zone: zoneOf(L, x, z), ...extra });
  const k = new Kit();
  const glass = new Kit({ material: new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide }) });
  const glowMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const glow = new Kit({ material: glowMat });
  const outMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const outdoor = new Kit({ material: outMat });
  const W = PL.x1 - PL.x0, D = PL.z1 - PL.z0, cx = (PL.x0 + PL.x1) / 2, cz = (PL.z0 + PL.z1) / 2;

  k.add(G.box(W + 0.6, 0.3, D + 0.6), C.floor, cx, -0.15, cz, { cast: false });
  outdoor.add(G.box(W + 3, 0.04, 3.2), C.walk, cx, -0.28, PL.z1 + 1.9, { cast: false });
  outdoor.add(G.box(420, 0.04, 6.4), C.road, 0, -0.29, 25, { cast: false });
  for (let x = -200; x < 200; x += 4) outdoor.add(G.box(2, 0.01, 0.16), '#f4f4f0', x, -0.265, 25, { cast: false });
  // Trees that would stand in the gym wing are skipped, with the same rnd draws so the rest of the garden stays as it was.
  const tree = (x, z, s) => {
    const out = x > GYM.x0 - 1 && x < GYM.x1 + 2.2 && z > GYM.z0 - 2.2 && z < GYM.z1 + 2.2 ? null : outdoor;
    if (out) out.add(G.cyl(0.14 * s, 0.2 * s, 1.4 * s, 6), '#8c6a4a', x, -0.3 + 0.7 * s, z);
    const c1 = GREENS[Math.floor(rnd() * 4)];
    if (out) out.add(G.ico(1.15 * s, 1), c1, x, -0.3 + 2.1 * s, z);
    if (rnd() > 0.4) { const c2 = GREENS[Math.floor(rnd() * 4)]; if (out) out.add(G.ico(0.8 * s, 1), c2, x + 0.5 * s, -0.3 + 2.7 * s, z - 0.3 * s); }
  };
  for (let x = PL.x0 - 2; x <= PL.x1 + 2; x += 5.5) { tree(x + rnd() * 2, PL.z0 - 4 - rnd() * 3, 1 + rnd() * 0.5); if (rnd() > 0.5) tree(x + rnd() * 2, PL.z0 - 10 - rnd() * 4, 1.2 + rnd() * 0.5); }
  for (let z = PL.z0; z <= PL.z1; z += 6) { tree(PL.x0 - 4 - rnd() * 2, z + rnd() * 2, 1 + rnd() * 0.4); tree(PL.x1 + 4 + rnd() * 2, z + rnd() * 2, 1 + rnd() * 0.4); }
  for (let x = PL.x0; x <= PL.x1; x += 7) tree(x + rnd() * 3, 31 + rnd() * 3, 1 + rnd() * 0.5);
  for (let x = PL.x0 - 6; x <= PL.x1 + 6; x += 9) { outdoor.add(G.cyl(0.06, 0.08, 3.2, 6), '#3a3f47', x, 1.3, 21.75); outdoor.add(G.box(0.9, 0.08, 0.22), '#3a3f47', x, 2.9, 22.1); }

  for (const z of L.zones) {
    const col = ZONE[z.id];
    if (col) k.add(G.box(z.x1 - z.x0 - 0.2, 0.02, z.z1 - z.z0 - 0.2), col, (z.x0 + z.x1) / 2, 0.01, (z.z0 + z.z1) / 2, { cast: false });
  }
  const rug = (x, z, w, d, col, round) => k.add(round ? G.cyl(w / 2, w / 2, 0.015, 32) : G.box(w, 0.015, d), col, x, 0.028, z, { cast: false });

  const SILL = 0.55, HT = 2.7;
  const outer = (x0, z0, x1, z1, gaps = []) => {
    const len = Math.hypot(x1 - x0, z1 - z0), ang = Math.atan2(z1 - z0, x1 - x0), ux = (x1 - x0) / len, uz = (z1 - z0) / len;
    const segs = []; let a = 0;
    for (const [g0, g1] of gaps) { segs.push([a, g0]); a = g1; }
    segs.push([a, len]);
    for (const [s0, s1] of segs) {
      const l = s1 - s0, m = (s0 + s1) / 2, mx = x0 + ux * m, mz = z0 + uz * m;
      k.add(G.box(l, SILL, 0.22), C.wall, mx, SILL / 2, mz, { ry: -ang });
      glass.add(G.plane(l, HT - SILL), '#cfe6f0', mx, (HT + SILL) / 2, mz, { ry: -ang });
      k.add(G.box(l, 0.09, 0.14), C.frame, mx, HT, mz, { ry: -ang, cast: false });
      const n = Math.max(1, Math.round(l / 3.2));
      for (let i = 0; i <= n; i++) { const f = s0 + (l * i) / n; k.add(G.box(0.1, HT, 0.14), C.frame, x0 + ux * f, HT / 2, z0 + uz * f, { ry: -ang }); }
    }
  };
  outer(PL.x0, PL.z0, PL.x1, PL.z0);
  outer(PL.x1, PL.z0, PL.x1, PL.z1, [[GYM.doorZ - GYM.doorW / 2 - PL.z0, GYM.doorZ + GYM.doorW / 2 - PL.z0]]);
  k.add(G.box(GYM.x1 - GYM.x0 + 0.4, 0.3, GYM.z1 - GYM.z0 + 0.4), C.floor, (GYM.x0 + GYM.x1) / 2, -0.15, (GYM.z0 + GYM.z1) / 2, { cast: false });
  outer(GYM.x0, GYM.z0, GYM.x1, GYM.z0);
  outer(GYM.x1, GYM.z0, GYM.x1, GYM.z1);
  outer(GYM.x0, GYM.z1, GYM.x1, GYM.z1);
  k.add(G.box(0.3, 0.1, GYM.doorW + 0.3), C.frame, GYM.x0, HT + 0.05, GYM.doorZ);
  outer(PL.x0, PL.z1, PL.x1, PL.z1, [[GATE.x - 1.3 - PL.x0, GATE.x + 1.3 - PL.x0]]);
  outer(PL.x0, PL.z0, PL.x0, PL.z1);
  k.add(G.box(3.4, 0.1, 1.6), C.frame, GATE.x, HT + 0.05, PL.z1 + 0.6);
  k.add(G.box(2.4, 0.02, 1.2), '#5b6470', GATE.x, -0.25, PL.z1 + 1.0, { cast: false });

  const IN_H = 2.5;
  const glassWall = (x0, z0, x1, z1, gap) => {
    const len = Math.hypot(x1 - x0, z1 - z0), ang = Math.atan2(z1 - z0, x1 - x0), ux = (x1 - x0) / len, uz = (z1 - z0) / len;
    const segs = gap == null ? [[0, len]] : [[0, Math.max(0, gap - 0.6)], [Math.min(len, gap + 0.6), len]];
    for (const [a, b] of segs) {
      if (b - a < 0.05) continue;
      const m = (a + b) / 2, mx = x0 + ux * m, mz = z0 + uz * m;
      glass.add(G.plane(b - a, IN_H), '#d6ebf3', mx, IN_H / 2, mz, { ry: -ang });
      for (const y of [0.04, IN_H]) k.add(G.box(b - a, 0.07, 0.08), C.frame, mx, y, mz, { ry: -ang, cast: y > 1 });
      const n = Math.max(1, Math.round((b - a) / 2.2));
      for (let i = 0; i <= n; i++) { const f = a + ((b - a) * i) / n; k.add(G.box(0.08, IN_H, 0.08), C.frame, x0 + ux * f, IN_H / 2, z0 + uz * f, { ry: -ang }); }
    }
    if (gap != null) k.add(G.box(1.3, 0.1, 0.1), C.frame, x0 + ux * gap, IN_H, z0 + uz * gap, { ry: -ang });
  };
  glassWall(-20.2, -17.6, -20.2, -6.2);
  glassWall(-27.6, -6.2, -20.2, -6.2, 6.2);
  glassWall(-12.4, -2.6, -4.2, -2.6, 6.2);
  glassWall(-12.4, -2.6, -12.4, 6.2);
  glassWall(-4.2, -2.6, -4.2, 6.2);
  glassWall(-12.4, 6.2, -4.2, 6.2);
  glassWall(10.2, -2.6, 27.6, -2.6, 1.2);
  glassWall(10.2, -2.6, 10.2, 6.2);
  glassWall(10.2, 6.2, 27.6, 6.2);
  glassWall(14, 9.0, 19.2, 9.0);
  glassWall(14, 9.0, 14, 17.75, OWNER_DOOR.z - 9.0);
  glassWall(19.2, 9.0, 19.2, 17.75);
  glassWall(14, 17.75, 19.2, 17.75);
  glass.add(G.box(1.0, 2.3, 0.04), '#cfe6f0', OWNER_DOOR.x - 0.3, 1.17, OWNER_DOOR.z + 0.95, { ry: 0.6 });
  k.add(G.box(0.04, 2.32, 0.06), C.frame, OWNER_DOOR.x - 0.7, 1.17, OWNER_DOOR.z + 1.25, { ry: 0.6 });

  const desks = [];
  for (const [zid, list] of L.desks) if (!L.rooms.has(zid)) list.forEach((s, i) => desks.push({ zid, s, i, key: zid + '#' + i }));
  const scr = new Kit({ uv: true, material: null });
  const atlas = screenAtlas();
  const MON = { w: 0.56, h: 0.33, y: 0.74 + 0.27 };
  desks.forEach((d, di) => {
    const { s } = d;
    const h = hash(d.key);
    k.push(s.desk.x, 0, s.desk.z, s.yaw);
    k.add(G.rbox(1.5, 0.05, 0.72, 0.02), C.wood, 0, 0.715, 0);
    for (const x of [-0.69, 0.69]) k.add(G.box(0.05, 0.69, 0.62), C.metal, x, 0.345, 0);
    k.add(G.box(1.34, 0.3, 0.02), C.metal, 0, 0.52, 0.3);
    if (d.zid.startsWith('d:') && d.zid !== 'd:server') k.add(G.rbox(1.5, 0.4, 0.04, 0.015), C.felt, 0, 0.94, 0.38);
    const mons = [];
    for (const side of [-1, 1]) {
      k.push(side * 0.31, 0.74, 0.14, -side * 0.14);
      k.add(G.box(0.2, 0.015, 0.12), C.screen, 0, 0.008, 0.02);
      k.add(G.box(0.04, 0.18, 0.03), C.screen, 0, 0.1, 0.04);
      k.add(G.rbox(0.6, 0.37, 0.03, 0.012), C.screen, 0, 0.27, 0);
      k.pop();
      const m = new THREE.Matrix4().makeTranslation(s.desk.x, 0, s.desk.z).multiply(new THREE.Matrix4().makeRotationY(s.yaw)).multiply(new THREE.Matrix4().makeTranslation(side * 0.31, 0.74, 0.14)).multiply(new THREE.Matrix4().makeRotationY(-side * 0.14 + Math.PI)).multiply(new THREE.Matrix4().makeTranslation(0, 0.27, 0.0165));
      mons.push(m);
      scr.pieces.push({ geo: G.plane(MON.w, MON.h), color: '#ffffff', m, cast: false, uvRect: tileUV(TILE.saver) });
    }
    k.add(G.rbox(0.44, 0.02, 0.14, 0.008), '#e9ecf1', -0.04, 0.75, -0.14);
    k.add(G.rbox(0.06, 0.025, 0.1, 0.02), '#e9ecf1', 0.34, 0.752, -0.12);
    if (h % 3 === 0) k.add(G.cyl(0.045, 0.04, 0.1, 10), BOOKS[h % 8], -0.6, 0.79, -0.1);
    if (h % 4 === 1) { k.add(G.cyl(0.06, 0.05, 0.1, 8), '#d9d6cf', 0.6, 0.79, 0.15); k.add(G.ico(0.09, 0), GREENS[h % 4], 0.6, 0.9, 0.15); }
    k.pop();
    chair(k, s.x - Math.sin(s.yaw) * 0.05, s.z - Math.cos(s.yaw) * 0.05, s.yaw);
    H.deskSpots.set(d.key, { s, idx: di, mons });
    const mx = s.desk.x + Math.sin(s.yaw) * 0.14, mz = s.desk.z + Math.cos(s.yaw) * 0.14;
    pick('monitor', 'Monitor', mx, 1.0, mz, 0.42, { deskKey: d.key });
    pick('desk', 'Desk', s.desk.x, 0.7, s.desk.z, 0.62, { deskKey: d.key });
    pick('chair', 'Chair', s.x, 0.6, s.z, 0.42, { deskKey: d.key });
  });
  const screenMat = new THREE.MeshBasicMaterial({ map: atlas, toneMapped: false });
  scr.mat = screenMat;
  const screens = scr.build(false).children[0];
  screens.renderOrder = 0;
  const base = new Float32Array(screens.geometry.attributes.uv.count * 2);
  const uv = screens.geometry.attributes.uv;
  const VPD = 12;
  for (let d = 0; d < desks.length; d++) for (let q = 0; q < 2; q++) {
    const [u0, v0, u1, v1] = tileUV(TILE.saver);
    for (let i = 0; i < 6; i++) { const vi = d * VPD + q * 6 + i; base[vi * 2] = (uv.getX(vi) - u0) / (u1 - u0); base[vi * 2 + 1] = (uv.getY(vi) - v0) / (v1 - v0); }
  }
  uv.setUsage(THREE.DynamicDrawUsage);
  const cur = new Int8Array(desks.length * 2).fill(TILE.saver);
  H.screens = {
    mesh: screens, MON,
    set(idx, q, tile) {
      if (cur[idx * 2 + q] === tile) return false;
      cur[idx * 2 + q] = tile;
      const [u0, v0, u1, v1] = tileUV(tile);
      for (let i = 0; i < 6; i++) { const vi = idx * VPD + q * 6 + i; uv.setXY(vi, u0 + base[vi * 2] * (u1 - u0), v0 + base[vi * 2 + 1] * (v1 - v0)); }
      uv.needsUpdate = true;
      return true;
    },
  };

  const plant = (x, z, s = 1) => {
    k.add(G.cyl(0.22 * s, 0.17 * s, 0.4 * s, 10), '#d9d6cf', x, 0.2 * s, z);
    k.add(G.ico(0.34 * s, 1), GREENS[Math.floor(rnd() * 4)], x, 0.62 * s, z);
    k.add(G.ico(0.24 * s, 1), GREENS[Math.floor(rnd() * 4)], x + 0.12 * s, 0.9 * s, z - 0.08 * s);
  };
  for (const [x, z, s] of PLANTS) plant(x, z, s);

  const sofa = (x, z, yaw, len, col) => {
    pick('sofa', 'Sofa', x, 0.45, z, len / 2);
    k.push(x, 0, z, yaw);
    k.add(G.rbox(len, 0.4, 0.82, 0.06), col, 0, 0.22, 0);
    k.add(G.rbox(len, 0.5, 0.2, 0.06), col, 0, 0.55, -0.36);
    for (const sx of [-1, 1]) k.add(G.rbox(0.2, 0.55, 0.82, 0.06), col, sx * (len / 2 - 0.05), 0.3, 0);
    k.pop();
  };
  const armchair = (x, z, yaw, col) => {
    k.push(x, 0, z, yaw);
    k.add(G.rbox(0.8, 0.38, 0.75, 0.06), col, 0, 0.22, 0);
    k.add(G.rbox(0.8, 0.55, 0.18, 0.06), col, 0, 0.55, -0.32);
    for (const sx of [-1, 1]) k.add(G.rbox(0.16, 0.5, 0.75, 0.05), col, sx * 0.38, 0.32, 0);
    k.pop();
  };
  const floorLamp = (x, z) => { k.add(G.cyl(0.18, 0.2, 0.03, 12), C.frame, x, 0.015, z); k.add(G.cyl(0.02, 0.02, 1.5, 6), C.frame, x, 0.77, z); glow.add(G.cyl(0.18, 0.25, 0.3, 12), '#fff1d6', x, 1.6, z, { cast: false }); };
  const table = (x, z, w, d, h = 0.74, col = C.wood) => { pick('table', 'Table', x, h, z, Math.max(w, d) / 2); k.add(G.rbox(w, 0.05, d, 0.02), col, x, h - 0.025, z); for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.add(G.box(0.06, h - 0.05, 0.06), C.metal, x + sx * (w / 2 - 0.1), (h - 0.05) / 2, z + sz * (d / 2 - 0.1)); };

  k.add(G.box(0.62, 0.9, 4.6), C.white, -27.2, 0.45, 3.25);
  k.add(G.box(0.66, 0.05, 4.64), '#cfc9bf', -27.2, 0.925, 3.25);
  k.add(G.box(0.4, 0.04, 0.5), '#9aa3ae', -27.15, 0.94, 3.24, { cast: false });
  k.add(G.box(0.8, 1.9, 0.8), '#e9ecef', -27.4 + 0.1, 0.95, 6.2);
  k.add(G.rbox(0.3, 0.4, 0.3, 0.03), C.chair, -27.3, 1.15, KITCHEN.coffee.z);
  glow.add(G.box(0.05, 0.05, 0.05), '#e07a5f', -27.14, 1.25, KITCHEN.coffee.z, { cast: false });
  k.add(G.box(0.36, 0.28, 0.5), C.chair, -27.3, 1.09, 4.6);
  k.add(G.rbox(0.95, 1.0, 3.5, 0.04), C.white, -24.1, 0.5, 3.4);
  k.add(G.rbox(1.1, 0.05, 3.7, 0.02), C.wood, -24.1, 1.025, 3.4);
  sofa(-18.4, -0.4, 0, 3.0, '#6d8fb3');
  sofa(-18.4, 4.75, Math.PI, 3.0, '#6d8fb3');
  rug(-18.4, 2.2, 4.4, 3.2, '#e8dccb');
  k.add(G.rbox(1.4, 0.38, 0.7, 0.04), C.woodDark, -18.4, 0.19, 2.2);
  armchair(-21.6, 2.2, Math.PI / 2, '#e07a5f');
  floorLamp(-21.4, 0.6);
  for (const [x, z] of [[-15.6, -1.6], [-15.6, 4.9], [-16.2, 1.6]]) { k.add(G.cyl(0.36, 0.36, 0.04, 20), C.wood, x, 1.06, z); k.add(G.cyl(0.035, 0.035, 1.04, 6), C.frame, x, 0.53, z); k.add(G.cyl(0.24, 0.26, 0.03, 16), C.frame, x, 0.015, z); }

  table(-8.3, 1.8, 5.0, 1.5);
  for (const s of L.meeting) chair(k, s.x - Math.sin(s.yaw) * 0.08, s.z - Math.cos(s.yaw) * 0.08, s.yaw, '#e9ecf1');
  k.add(G.box(0.08, 0.9, 1.6), C.screen, -12.3, 1.5, 1.8);
  glow.add(G.plane(1.45, 0.78), '#3d5a80', -12.25, 1.5, 1.8, { ry: Math.PI / 2, cast: false });

  const shelf = (x, z, yaw) => {
    k.push(x, 0, z, yaw);
    k.add(G.box(1.7, 2.0, 0.36), C.woodDark, 0, 1.0, 0);
    for (let r = 0; r < 3; r++) for (let i = 0; i < 9; i++) { const hh = 0.32 + rnd() * 0.12; k.add(G.box(0.14, hh, 0.26), BOOKS[Math.floor(rnd() * 8)], -0.68 + i * 0.17, 0.12 + r * 0.62 + hh / 2, 0.08, { cast: false }); }
    k.pop();
  };
  for (let i = 0; i < 4; i++) shelf(20.2 + i * 1.75, -17.2, 0);
  for (let i = 0; i < 3; i++) shelf(19.0, -15.4 + i * 1.75, Math.PI / 2);
  rug(23.5, -10.6, 4.4, 0, '#e8dccb', true);
  for (const s of L.lounge.filter((q) => q.zone === 'd:library')) armchair(s.x - Math.sin(s.yaw) * 0.1, s.z - Math.cos(s.yaw) * 0.1, s.yaw, '#81b29a');
  floorLamp(25.6, -12.4); floorLamp(21.4, -12.4);

  for (const z of [-16.4, -13.0]) for (let i = 0; i < 9; i++) {
    const x = -27.1 + i * 0.68;
    k.add(G.box(0.64, 2.1, 1.0), '#1c1f24', x, 1.05, z);
    for (let r = 0; r < 6; r++) glow.add(G.box(0.4, 0.03, 0.01), rnd() < 0.7 ? '#7fc8ff' : '#7fd69a', x, 0.4 + r * 0.28, z + 0.505, { cast: false });
  }

  k.add(G.rbox(4.2, 1.06, 0.7, 0.05), C.white, -5.6, 0.53, 12.7);
  k.add(G.rbox(4.4, 0.05, 0.86, 0.02), C.wood, -5.6, 1.08, 12.62);
  k.add(G.rbox(3.8, 0.74, 0.5, 0.04), C.white, -5.6, 0.37, 12.15);
  const fw = { x0: -10.6, x1: -0.6, z: 9.5 };
  k.add(G.box(fw.x1 - fw.x0 + 0.2, 2.8, 0.22), '#5b4636', (fw.x0 + fw.x1) / 2, 1.4, fw.z - 0.08);
  for (let x = fw.x0 + 0.2; x < fw.x1; x += 0.5) k.add(G.box(0.08, 2.7, 0.06), '#7a5f49', x, 1.38, fw.z + 0.06, { cast: false });
  const logoT = canvasTex(1400, 380, (g) => {
    g.save(); g.translate(20, 30); g.scale(320 / 1024, 320 / 1024);
    g.fillStyle = LOGO[0][0]; g.fill(new Path2D(LOGO[0][1]));
    g.translate(159.0144, 88.5374); g.scale(0.720102, 0.720102);
    g.fillStyle = LOGO[1][0]; g.fill(new Path2D(LOGO[1][1])); g.fillStyle = LOGO[2][0]; g.fill(new Path2D(LOGO[2][1]));
    g.restore();
    g.fillStyle = '#F7F4EE'; g.font = `680 190px ${FONT}`; g.textBaseline = 'middle'; g.fillText(PRODUCT, 400, 200, 980);
  });
  const plaque = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 1.52), new THREE.MeshBasicMaterial({ map: logoT, transparent: true, toneMapped: false }));
  plaque.position.set((fw.x0 + fw.x1) / 2, 1.75, fw.z + 0.1); scene.add(plaque);
  // Usage gauge on the feature wall beside the logo: one small canvas, redrawn by scene3d only when a value changes.
  const GX = -1.65, GY = 1.55, GZ = fw.z + 0.13;
  k.add(G.rbox(1.42, 1.08, 0.06, 0.02), '#2b2826', GX, GY, GZ - 0.03);
  const gT = canvasTex(512, 384);
  const gS = new THREE.Mesh(new THREE.PlaneGeometry(1.32, 0.99), new THREE.MeshBasicMaterial({ map: gT, toneMapped: false }));
  gS.position.set(GX, GY, GZ + 0.006); scene.add(gS);
  H.gauge = { tex: gT, x: GX, z: GZ, key: '', drawn: '', shown: [0, 0], from: [0, 0], to: null, t0: 0, at: 0 };
  pick('usage', 'Usage', GX, GY, GZ, 0.8);
  sofa(-19.6, 15.9, Math.PI, 2.4, '#81b29a');
  sofa(-15.8, 15.9, Math.PI, 2.4, '#81b29a');
  k.add(G.rbox(1.2, 0.38, 0.6, 0.04), C.woodDark, -17.7, 0.19, 14.4);
  rug(-17.7, 14.6, 5.6, 2.6, '#d9cfc0');

  const ciG = new THREE.Group(); ciG.position.set(CI_TOWER.x, 0, CI_TOWER.z);
  k.add(G.rbox(5.2, 3.1, 0.3, 0.04), '#2b2826', CI_TOWER.x, 1.55, CI_TOWER.z);
  const ciT = canvasTex(1024, 512);
  const ciS = new THREE.Mesh(new THREE.PlaneGeometry(4.7, 2.35), new THREE.MeshBasicMaterial({ map: ciT, toneMapped: false }));
  ciS.position.set(0, 1.75, 0.16); ciG.add(ciS);
  H.beacon = new THREE.Mesh(G.cyl(0.14, 0.14, 0.22, 16), new THREE.MeshBasicMaterial({ color: '#555b62', toneMapped: false }));
  H.beacon.position.set(2.2, 3.22, 0); ciG.add(H.beacon);
  scene.add(ciG);
  pick('ci', 'CI and deploy board', CI_TOWER.x, 1.75, CI_TOWER.z, 1.4);
  pick('screen', 'Meeting room screen', -12.25, 1.5, 1.8, 0.8);
  pick('board', 'Open subagents board', BOARD.x, 1.85, BOARD.z, 1.3);
  pick('counter', 'Kitchen counter', -24.1, 1.0, 3.4, 1.4);
  pick('coffee', 'Coffee machine', -27.3, 1.15, KITCHEN.coffee.z, 0.4);
  pick('notes', 'Findings wall', (LAB_WALL.x0 + LAB_WALL.x1) / 2, 1.55, LAB_WALL.z, 2.4);
  pick('desk', 'Reception desk', -5.6, 1.0, 12.7, 2.1);
  H.ciScreen = { tex: ciT, key: '' };

  for (const s of [-1, 1]) k.add(G.box(0.06, 1.2, 0.06), C.metal, BOARD.x + s * 0.9, 0.6, BOARD.z);
  k.add(G.rbox(2.7, 1.55, 0.08, 0.02), C.frame, BOARD.x, 1.85, BOARD.z);
  const bT = canvasTex(1024, 576);
  const bS = new THREE.Mesh(new THREE.PlaneGeometry(2.58, 1.45), new THREE.MeshBasicMaterial({ map: bT, toneMapped: false }));
  bS.position.set(BOARD.x, 1.85, BOARD.z + 0.045); scene.add(bS);
  H.board = { tex: bT, key: '' };

  k.add(G.box(LAB_WALL.x1 - 11.95 + 0.2, 1.4, 0.05), '#f1f0ec', (11.95 + LAB_WALL.x1 + 0.2) / 2, 1.55, LAB_WALL.z + 0.06, { cast: false });

  chair(k, 16.9, 12.9, -Math.PI * 0.6, '#3d5a80');
  pick('chair', 'Visitor chair', 16.9, 0.6, 12.9, 0.42);
  rug(24.6, 11.7, 3.4, 0, '#e8dccb', true);
  k.add(G.box(0.08, 0.9, 1.5), C.screen, 27.35, 1.5, 11.7);
  glow.add(G.plane(1.35, 0.78), '#3d5a80', 27.3, 1.5, 11.7, { ry: -Math.PI / 2, cast: false });
  pick('screen', 'Breakout screen', 27.3, 1.5, 11.7, 0.8);
  for (const [x, z, c] of [[26.4, 16.7, '#e07a5f'], [25.3, 17.0, '#81b29a']]) { k.add(G.sph(0.42, 14, 10), c, x, 0.26, z, { sy: 0.6 }); pick('beanbag', 'Bean bag', x, 0.3, z, 0.45); }

  const labels = [];
  H.stream = buildStream(k, scene, pick, labels);
  H.gym = buildGym(k, scene, pick, labels);
  for (const z of L.zones) {
    if (z.id === 'owner' || z.id === 'entrance' || z.id === 'gym') continue;
    const h = z.kind === 'district' ? 0.9 : 0.7, maxW = z.x1 - z.x0 - 1.2;
    labels.push(z.id === 'reception' ? { text: z.label, h, maxW, x: -11.6, z: 17.1, align: 'left' } : { text: z.label, h, maxW, x: z.x0 + 0.5, z: z.z1 - 0.55, align: 'left' });
  }
  scene.add(labelAtlas(labels));

  const stat = k.build(shadows); stat.name = 'static'; scene.add(stat);
  const out = outdoor.build(shadows); scene.add(out);
  for (const m of out.children) m.castShadow = false;
  const gl = glass.build(false); gl.children[0].renderOrder = 2; scene.add(gl);
  const gw = glow.build(false); scene.add(gw);
  scene.add(screens);
  H.glowMat = glowMat; H.outMat = outMat;
  H.night = buildNight(scene, L, fw);
  return H;
}

function zoneOf(L, x, z) { for (const q of L.zones) if (x >= q.x0 && x <= q.x1 && z >= q.z0 && z <= q.z1) return q; return null; }

export function chair(k, x, z, yaw, col = C.chair) {
  const was = Kit.skip; Kit.skip = true;
  k.push(x, 0, z, yaw);
  k.add(G.cyl(0.26, 0.26, 0.04, 10), C.frame, 0, 0.03, 0);
  k.add(G.cyl(0.03, 0.03, 0.36, 6), C.frame, 0, 0.23, 0);
  k.add(G.rbox(0.5, 0.08, 0.48, 0.03), col, 0, 0.45, 0);
  k.add(G.rbox(0.48, 0.5, 0.07, 0.03), col, 0, 0.76, -0.27);
  k.pop();
  Kit.skip = was;
}

function poolTex() {
  return canvasTex(128, 128, (g) => {
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    for (let i = 0; i <= 8; i++) { const u = i / 8, a = Math.pow(1 - u, 2.2) * (0.9 + 0.1 * Math.cos(u * Math.PI)); gr.addColorStop(u, `rgba(255,255,255,${a.toFixed(3)})`); }
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  });
}

// Night-only lighting: emissive fixtures plus additive light pools, two draw calls and hidden by day.
function buildNight(scene, L, fw) {
  const fix = new Kit({ material: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }) });
  const poolMat = new THREE.MeshBasicMaterial({ map: poolTex(), vertexColors: true, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const pools = new Kit({ uv: true, material: poolMat });
  const WARM = '#ffd9a0', COOL = '#fff1d8';
  const pool = (x, z, r, col = WARM, y = 0.05, sx = 1) => pools.add(G.plane(r * 2, r * 2), col, x, y, z, { rx: -Math.PI / 2, sx, cast: false });
  const seen = new Set();
  for (const [zid, list] of L.desks) if (!L.rooms.has(zid)) for (const s of list) {
    pool(s.desk.x, s.desk.z, 1.7);
    const k = Math.round(s.desk.x * 2) + ':' + Math.round(s.desk.z);
    seen.add(k);
  }
  for (const [x, z, r] of [[-24.1, 3.4, 2.2], [-27.0, 3.2, 1.6], [-18.4, 2.2, 2.6], [-15.8, 1.6, 1.8], [-8.3, 1.8, 3.0], [-5.6, 12.6, 2.6], [-17.7, 14.6, 2.6], [23.5, -10.6, 2.4], [24.6, 11.7, 2.4], [22.5, 15.8, 2.6], [3.0, 2.4, 3.2], [33.6, 3.8, 2.6], [31, 11, 3], [33.8, 11, 2.2], [30.4, 4.2, 2.4]]) pool(x, z, r * 1.3, COOL);
  pool((fw.x0 + fw.x1) / 2, fw.z + 0.9, 2.6, COOL);
  fix.add(G.box(fw.x1 - fw.x0 - 1, 0.06, 0.1), '#fff3d6', (fw.x0 + fw.x1) / 2, 2.62, fw.z + 0.2, { cast: false });
  for (let x = PL.x0 - 6; x <= PL.x1 + 6; x += 9) { fix.add(G.box(0.7, 0.03, 0.16), '#ffe2a8', x, 2.85, 22.1, { cast: false }); pool(x, 22.6, 3.2, WARM, -0.255); }
  for (let x = PL.x0 + 1.5; x < PL.x1; x += 3) pool(x, PL.z1 + 1.2, 1.7, COOL, -0.255, 1.4);
  const g = new THREE.Group();
  g.add(fix.build(false), pools.build(false));
  g.children[1].renderOrder = 1;
  g.visible = false;
  scene.add(g);
  return { group: g, poolMat };
}
