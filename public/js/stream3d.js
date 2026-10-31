// Owner streamer room. Static parts merge into the office kit; every lit part (both monitors, the LIVE sign,
// the neon sign, RGB strips, ring light and door lamp) maps into one small canvas, so the room adds one draw call.
import * as THREE from 'three';
import { Kit, G } from './kit3d.js';
import { GAMER, OWNER_SPOT, OWNER_DOOR, GF } from './layout.js';
import { PRODUCT } from './brand.js';

const FONT = 'Geist, system-ui, sans-serif';
const W = 512, H = 256;
const R = { main: [0, 0, 320, 180], side: [320, 0, 192, 108], sign: [320, 112, 192, 64], neon: [0, 184, 192, 72], rgb: [452, 196, 24, 24], lamp: [484, 196, 24, 24], ring: [452, 228, 24, 24] };
const uvOf = ([x, y, w, h], inset = 0) => [(x + inset) / W, 1 - (y + h - inset) / H, (x + w - inset) / W, 1 - (y + inset) / H];
const INK = '#1d1f24', DESK = '#24262c', PANEL = ['#3d4250', '#4a3f5c', '#2f3a44'];

export function buildStream(k, scene, pick, labels) {
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.generateMipmaps = false; tex.minFilter = THREE.LinearFilter;
  const lit = new Kit({ uv: true, material: new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }) });
  const sw = (r) => ({ uv: uvOf(r, 6), cast: false });
  const D = GAMER.desk, Wl = GAMER.wall, wx = (Wl.x0 + Wl.x1) / 2, face = Wl.z + 0.065;

  // Stream wall: a dark partition with acoustic tiles, bias glow behind the monitors, a neon sign and an RGB top strip.
  k.add(G.box(Wl.x1 - Wl.x0, 2.1, 0.12), '#2b2d33', wx, 1.05, Wl.z);
  let n = 0;
  for (const y of [1.6, 2.0]) for (let x = Wl.x0 + 0.27; x < Wl.x1 - 0.15; x += 0.42) {
    if (x > D.x - 0.62 && x < D.x + 0.62) continue;
    k.add(G.box(0.36, 0.36, 0.05), PANEL[n++ % 3], x, y, face, { cast: false });
  }
  lit.add(G.plane(1.95, 0.72), '#ffffff', D.x, 1.12, face + 0.005, sw(R.rgb));
  lit.add(G.plane(0.96, 0.36), '#ffffff', D.x, 1.82, face + 0.01, { uv: uvOf(R.neon, 1), cast: false });
  lit.add(G.box(Wl.x1 - Wl.x0, 0.035, 0.035), '#ffffff', wx, 2.1, face, sw(R.rgb));

  // Gaming desk, dual monitors, keyboard, mouse, webcam, ring light, mic on a boom arm and the PC tower.
  k.add(G.rbox(1.9, 0.05, 0.75, 0.02), DESK, D.x, 0.74, D.z);
  for (const s of [-1, 1]) k.add(G.box(0.05, 0.72, 0.62), '#1b1d22', D.x + s * 0.88, 0.36, D.z);
  k.add(G.box(1.25, 0.006, 0.4), '#2f3a44', D.x - 0.05, 0.768, D.z + 0.12, { cast: false });
  k.add(G.box(0.44, 0.025, 0.14), INK, D.x - 0.1, 0.78, D.z + 0.16, { cast: false });
  k.add(G.box(0.06, 0.03, 0.1), INK, D.x + 0.33, 0.78, D.z + 0.17, { cast: false });
  lit.add(G.box(1.86, 0.018, 0.018), '#ffffff', D.x, 0.705, D.z + 0.37, sw(R.rgb));
  k.add(G.box(0.25, 0.02, 0.18), INK, D.x, 0.775, D.z - 0.2, { cast: false });
  k.add(G.box(0.06, 0.3, 0.05), INK, D.x, 0.92, D.z - 0.22);
  k.add(G.rbox(0.86, 0.5, 0.04, 0.015), '#16181c', D.x, 1.18, D.z - 0.2);
  lit.add(G.plane(0.8, 0.45), '#ffffff', D.x, 1.18, D.z - 0.178, { uv: uvOf(R.main, 1), cast: false });
  k.add(G.box(0.11, 0.05, 0.05), '#16181c', D.x, 1.455, D.z - 0.2, { cast: false });
  k.push(D.x + 0.86, 0, D.z - 0.06, -0.62);
  k.add(G.box(0.05, 0.26, 0.05), INK, 0, 0.9, -0.03);
  k.add(G.rbox(0.6, 0.36, 0.035, 0.012), '#16181c', 0, 1.12, 0);
  lit.push(D.x + 0.86, 0, D.z - 0.06, -0.62);
  lit.add(G.plane(0.56, 0.315), '#ffffff', 0, 1.12, 0.02, { uv: uvOf(R.side, 1), cast: false });
  lit.pop(); k.pop();
  const ringX = D.x - 0.8, ringZ = D.z - 0.12, ringYaw = Math.atan2(OWNER_SPOT.x - ringX, OWNER_SPOT.z - ringZ);
  k.add(G.cyl(0.012, 0.012, 0.5, 6), INK, ringX, 1.0, ringZ, { walk: true });
  lit.push(ringX, 0, ringZ, ringYaw); lit.add(G.tor(0.16, 0.022, 6, 24), '#ffffff', 0, 1.36, 0, sw(R.ring)); lit.pop();
  const m0 = new THREE.Vector3(D.x - 0.72, 1.1, D.z - 0.25), m1 = new THREE.Vector3(OWNER_SPOT.x - 0.22, 1.24, OWNER_SPOT.z - 0.38);
  k.add(G.box(0.03, 0.34, 0.03), INK, m0.x, 0.93, m0.z, { walk: true });
  const arm = m1.clone().sub(m0), len = arm.length(), hl = Math.hypot(arm.x, arm.z);
  k.push(m0.x, 0, m0.z, Math.atan2(arm.x, arm.z));
  k.add(G.box(0.025, 0.025, len), INK, 0, m0.y + arm.y / 2, hl / 2, { rx: -Math.asin(arm.y / len), walk: true, cast: false });
  k.add(G.cyl(0.035, 0.035, 0.13, 10), '#2b2d33', 0, m1.y - 0.05, hl, { walk: true, cast: false });
  k.pop();
  k.add(G.box(0.22, 0.5, 0.46), '#16181c', D.x + 1.25, 0.25, D.z + 0.05);
  lit.add(G.plane(0.38, 0.34), '#ffffff', D.x + 1.362, 0.27, D.z + 0.05, { ...sw(R.rgb), ry: Math.PI / 2 });
  pick('gamer', 'Gaming PC', D.x, 1.15, D.z - 0.15, 0.55, { part: 'pc' });
  pick('gamer', 'Ring light', ringX, 1.36, ringZ, 0.22, { part: 'ring' });
  pick('gamer', 'Stream mic', m1.x, m1.y, m1.z, 0.2, { part: 'mic' });
  pick('gamer', 'Neon sign', D.x, 1.82, face, 0.4, { part: 'neon' });
  pick('gamer', 'Acoustic panels', Wl.x1 - 0.7, 1.8, face, 0.5, { part: 'panels' });

  // Racing-style gaming chair (not an obstacle, like desk chairs) on a dark rug.
  k.add(G.cyl(0.95, 0.95, 0.015, 28), '#2a2d35', OWNER_SPOT.x, 0.028, OWNER_SPOT.z + 0.15, { cast: false });
  const was = Kit.skip; Kit.skip = true;
  k.push(OWNER_SPOT.x, 0, OWNER_SPOT.z, OWNER_SPOT.yaw);
  for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; k.add(G.box(0.05, 0.04, 0.3), INK, Math.sin(a) * 0.15, 0.04, Math.cos(a) * 0.15, { ry: a }); }
  k.add(G.cyl(0.035, 0.035, 0.36, 8), '#3a3f47', 0, 0.24, 0);
  k.add(G.rbox(0.54, 0.1, 0.52, 0.04), '#2b2d33', 0, 0.45, 0);
  for (const s of [-1, 1]) { k.add(G.rbox(0.08, 0.12, 0.46, 0.03), '#6d597a', s * 0.25, 0.52, 0); k.add(G.box(0.05, 0.22, 0.05), INK, s * 0.29, 0.6, 0.02); k.add(G.rbox(0.08, 0.04, 0.26, 0.015), INK, s * 0.29, 0.72, 0.02); }
  k.add(G.rbox(0.56, 0.95, 0.1, 0.05), '#2b2d33', 0, 0.98, -0.3, { rx: -0.12 });
  for (const s of [-1, 1]) k.add(G.rbox(0.07, 0.9, 0.105, 0.03), '#6d597a', s * 0.2, 0.98, -0.295, { rx: -0.12 });
  k.add(G.rbox(0.3, 0.13, 0.08, 0.04), '#f4f3f0', 0, 1.3, -0.28, { rx: -0.12 });
  k.pop();
  Kit.skip = was;
  pick('gamer', 'Gaming chair', OWNER_SPOT.x, 0.75, OWNER_SPOT.z + 0.2, 0.42, { part: 'chair' });

  // Figurine shelf along the corridor glass and the LIVE sign over the door (both faces) with the door lamp beside it.
  k.add(G.box(2.3, 0.55, 0.4), '#2b2d33', 15.45, 0.275, 9.28);
  const fig = [
    () => { k.add(G.cone(0.07, 0.2, 6), '#3d5a80', 0, 0.65, 0); k.add(G.sph(0.05, 8, 6), '#f1c7a5', 0, 0.79, 0); k.add(G.box(0.012, 0.18, 0.012), '#c9ccd1', 0.07, 0.68, 0, { rz: 0.3 }); },
    () => { k.add(G.cyl(0.035, 0.04, 0.09, 8), '#f4f3f0', 0, 0.6, 0); k.add(G.hemi(0.09), '#e07a5f', 0, 0.64, 0); },
    () => { k.add(G.cyl(0.05, 0.03, 0.04, 8), '#8c6a4a', 0, 0.57, 0); k.add(G.cyl(0.06, 0.02, 0.1, 8), '#d9b26f', 0, 0.64, 0); },
    () => { k.add(G.sph(0.08, 10, 8), '#7fb0d9', 0, 0.6, 0, { sy: 0.7 }); for (const s of [-1, 1]) k.add(G.sph(0.014, 6, 4), INK, s * 0.03, 0.63, 0.07, { cast: false }); },
    () => { k.add(G.box(0.08, 0.16, 0.06), '#6d597a', 0, 0.63, 0); k.add(G.box(0.05, 0.05, 0.05), '#f2cc8f', 0, 0.74, 0); },
  ];
  fig.forEach((f, i) => { k.push(14.6 + i * 0.42, 0, 9.3); f(); k.pop(); });
  pick('gamer', 'Figurine shelf', 15.45, 0.6, 9.28, 1.0, { part: 'shelf' });

  // Bed against the east glass: dark frame, rumpled duvet, pillow, a controller and a snack bag, RGB underglow and headboard strip.
  const B = GAMER.bed, bz = (B.z0 + B.z1) / 2, bl = B.z1 - B.z0;
  k.add(G.rbox(B.w, 0.3, bl, 0.04), '#2b2d33', B.x, 0.15, bz);
  k.add(G.rbox(B.w + 0.04, 0.75, 0.08, 0.03), '#2b2d33', B.x, 0.45, B.z0 + 0.02);
  k.add(G.rbox(B.w - 0.1, 0.18, bl - 0.1, 0.06), '#e9e6df', B.x, 0.39, bz);
  k.add(G.rbox(0.62, 0.13, 0.38, 0.06), '#f4f3f0', B.x - 0.12, 0.54, B.z0 + 0.36, { ry: 0.12, rz: 0.06 });
  k.add(G.rbox(B.w - 0.04, 0.12, 1.25, 0.06), '#4a3f5c', B.x, 0.53, B.z1 - 0.7, { ry: -0.04 });
  for (const [dx, dz, r, sy] of [[-0.25, -0.25, 0.32, 0.4], [0.2, 0.1, 0.36, 0.35], [-0.1, 0.42, 0.3, 0.38], [0.32, -0.38, 0.24, 0.45]]) k.add(G.sph(r, 10, 8), '#4a3f5c', B.x + dx, 0.56, B.z1 - 0.7 + dz, { sy });
  k.add(G.rbox(0.7, 0.1, 0.5, 0.05), '#5a4d6e', B.x + 0.2, 0.62, B.z0 + 0.95, { ry: 0.5, rz: -0.08 });
  k.add(G.rbox(0.16, 0.035, 0.09, 0.015), INK, B.x - 0.3, 0.7, B.z1 - 0.55, { ry: 0.4, cast: false });
  for (const s of [-1, 1]) k.add(G.sph(0.045, 8, 6), INK, B.x - 0.3 + s * 0.07, 0.69, B.z1 - 0.55 + s * 0.03, { cast: false });
  k.add(G.rbox(0.2, 0.05, 0.26, 0.02), '#e07a5f', B.x + 0.38, 0.69, B.z1 - 0.35, { ry: -0.3, rz: 0.15, cast: false });
  lit.add(G.plane(B.w + 0.25, bl + 0.25), '#ffffff', B.x, 0.012, bz, { ...sw(R.rgb), rx: -Math.PI / 2, walk: true });
  lit.add(G.box(B.w, 0.03, 0.03), '#ffffff', B.x, 0.83, B.z0 + 0.07, sw(R.rgb));
  pick('gamer', 'Bed', B.x, 0.55, bz, 0.95, { part: 'bed' });
  for (const s of [1, -1]) {
    k.add(G.box(0.03, 0.26, 0.68), INK, OWNER_DOOR.x + s * 0.045, 2.15, OWNER_DOOR.z);
    lit.add(G.plane(0.62, 0.2), '#ffffff', OWNER_DOOR.x + s * 0.062, 2.15, OWNER_DOOR.z, { uv: uvOf(R.sign, 1), ry: s * Math.PI / 2, cast: false });
  }
  lit.add(G.sph(0.07, 12, 8), '#ffffff', OWNER_DOOR.x - 0.08, 2.15, OWNER_DOOR.z + 0.5, sw(R.lamp));
  pick('gamer', 'Live sign', OWNER_DOOR.x, 2.15, OWNER_DOOR.z, 0.4, { part: 'sign' });
  labels.push({ text: 'You', h: 0.55, x: 16.6, z: 17.35, align: 'left' });

  // Her corner: a bean bag with a heart cushion, a soft rug, a small side table with a mug and books, and a folded blanket.
  const Bg = GF.bag, Tb = GF.table;
  k.add(G.cyl(0.95, 0.95, 0.015, 26), '#d9c7cf', Bg.x, 0.028, Bg.z - 0.1, { cast: false });
  k.add(G.sph(0.56, 16, 12), '#d98fa8', Bg.x, 0.3, Bg.z + 0.08, { sy: 0.58 });
  k.add(G.sph(0.34, 12, 10), '#d98fa8', Bg.x - 0.14, 0.52, Bg.z + 0.3, { sy: 0.7 });
  for (const s of [-1, 1]) k.add(G.sph(0.1, 10, 8), '#f4f1ea', Bg.x + 0.42 + s * 0.06, 0.34, Bg.z + 0.26, { sy: 0.8, cast: false, walk: true });
  k.add(G.cone(0.135, 0.15, 10), '#f4f1ea', Bg.x + 0.42, 0.24, Bg.z + 0.26, { rx: Math.PI, cast: false, walk: true });
  k.add(G.cyl(0.26, 0.26, 0.03, 16), '#e8dccb', Tb.x, 0.56, Tb.z);
  k.add(G.cyl(0.025, 0.025, 0.54, 6), INK, Tb.x, 0.28, Tb.z);
  k.add(G.cyl(0.14, 0.15, 0.02, 12), INK, Tb.x, 0.012, Tb.z, { cast: false });
  k.add(G.cyl(0.045, 0.04, 0.09, 10), '#f4f1ea', Tb.x + 0.08, 0.62, Tb.z - 0.05, { cast: false });
  k.add(G.box(0.2, 0.03, 0.14), '#b5546a', Tb.x - 0.05, 0.59, Tb.z + 0.08, { ry: 0.3, cast: false });
  k.add(G.box(0.18, 0.025, 0.13), '#6d597a', Tb.x - 0.05, 0.617, Tb.z + 0.08, { ry: -0.1, cast: false });
  k.add(G.rbox(0.46, 0.09, 0.3, 0.03), '#e9b7c6', Bg.x + 0.62, 0.075, Bg.z + 0.34, { ry: 0.2, walk: true, cast: false });
  pick('gamer', 'Her bean bag', Bg.x, 0.45, Bg.z + 0.1, 0.55, { part: 'bag' });
  pick('gamer', 'Side table', Tb.x, 0.6, Tb.z, 0.3, { part: 'table' });

  const mesh = lit.build(false);
  scene.add(mesh);
  const S = { tex, g, key: '', at: 0, chat: 0 };
  return S;
}

const SKY = (g) => { const s = g.createLinearGradient(0, 0, 0, 92); s.addColorStop(0, '#1b1640'); s.addColorStop(1, '#5a2a7a'); return s; };
const SUNG = (g) => { const s = g.createLinearGradient(0, 46, 0, 108); s.addColorStop(0, '#ffe08a'); s.addColorStop(1, '#ff5fa2'); return s; };
const CHAT = ['#38d6e8', '#b48cff', '#ffffff', '#ff7ad9', '#7fb0d9'];
export const rgbOf = (t, reduce, mode) => {
  if (mode === 'off') return '#202228';
  const h = reduce ? 265 : 190 + 110 * (0.5 - 0.5 * Math.cos((t / 20000) * Math.PI * 2));
  return `hsl(${h.toFixed(0)},85%,${mode === 'saver' ? 26 : 60}%)`;
};

// Paints the whole canvas: game (or pause, screensaver, off), chat on the side monitor, sign, neon and swatches.
export function drawStream(S, st) {
  const g = S.g, t = st.t, mode = st.mode;
  const [mx, my, mw, mh] = R.main;
  g.save(); g.beginPath(); g.rect(mx, my, mw, mh); g.clip();
  if (mode === 'off') { g.fillStyle = '#0b0c0f'; g.fillRect(mx, my, mw, mh); }
  else if (mode === 'saver') {
    g.fillStyle = '#07080c'; g.fillRect(mx, my, mw, mh);
    const u = st.reduce ? 0.3 : (t / 9000) % 1, v = st.reduce ? 0.4 : (t / 13000) % 1;
    const tri = (q) => 1 - Math.abs(1 - 2 * q);
    g.fillStyle = 'rgba(180,170,230,0.35)'; g.font = `600 18px ${FONT}`; g.textBaseline = 'middle';
    g.fillText(PRODUCT, 20 + tri(u) * 150, 30 + tri(v) * 120, 150);
  } else {
    const frozen = mode === 'paused' || st.reduce, T = (frozen ? (S.frozenT ?? (S.frozenT = t)) : ((S.frozenT = null), t)) / 1000;
    g.fillStyle = S.sky || (S.sky = SKY(g)); g.fillRect(0, 0, mw, 92);
    g.fillStyle = S.sun || (S.sun = SUNG(g)); g.beginPath(); g.arc(160, 82, 34, Math.PI, 0); g.fill();
    g.fillStyle = '#5a2a7a'; for (let i = 0; i < 4; i++) g.fillRect(124, 66 + i * 6, 72, 2 + i * 0.6);
    g.fillStyle = '#2a1f4f'; g.beginPath(); g.moveTo(0, 92); for (const [x, y] of [[0, 70], [40, 56], [70, 74], [110, 48], [150, 80], [200, 60], [240, 76], [280, 52], [320, 72], [320, 92]]) g.lineTo(x, y); g.fill();
    g.fillStyle = '#120d26'; g.fillRect(0, 92, mw, mh - 92);
    g.strokeStyle = 'rgba(56,214,232,0.75)'; g.lineWidth = 1.5;
    const ph = (T * 1.6) % 1;
    for (let i = 0; i < 9; i++) { const z = (i + ph) / 9, y = 92 + 88 * z * z; g.beginPath(); g.moveTo(0, y); g.lineTo(mw, y); g.stroke(); }
    for (let k = -6; k <= 6; k++) { g.beginPath(); g.moveTo(160 + k * 8, 92); g.lineTo(160 + k * 70, mh); g.stroke(); }
    for (let i = 0; i < 3; i++) {
      const z = ((T * 0.45 + i / 3) % 1), y = 92 + 80 * z * z, s = 4 + 22 * z * z, lane = [-1, 0, 1][(i * 7 + Math.floor(T * 0.45 + i / 3)) % 3];
      g.fillStyle = '#ff5fa2'; g.fillRect(160 + lane * 90 * z * z - s / 2, y - s, s, s * 0.7);
    }
    const px = 160 + Math.sin(T * 1.3) * 70 + Math.sin(T * 7.1) * 6;
    g.fillStyle = '#7ff5ff'; g.beginPath(); g.moveTo(px, 150); g.lineTo(px - 16, 172); g.lineTo(px + 16, 172); g.fill();
    g.fillStyle = '#ffffff'; g.font = `700 12px ${FONT}`; g.textBaseline = 'top';
    g.fillText('SCORE ' + String(Math.floor(T * 37) % 1000000).padStart(6, '0'), 10, 8);
    const fx = st.fx, fe = fx ? (t - fx.t0) / 1000 : 9;
    if (fx && fe < 1.2 && !frozen) {
      if (fx.kind === 'pump') { g.fillStyle = '#ffe08a'; g.font = `800 34px ${FONT}`; g.textAlign = 'center'; g.fillText('+100', 160, 40 - fe * 14); g.textAlign = 'left'; }
      else { g.fillStyle = `rgba(255,255,255,${(0.6 * (1 - fe / 1.2)).toFixed(2)})`; g.fillRect(mx, my, mw, mh); g.fillStyle = '#1b1640'; g.font = `800 30px ${FONT}`; g.textAlign = 'center'; g.fillText('MISS', 160, 70); g.textAlign = 'left'; }
    }
    if (mode === 'paused') {
      g.fillStyle = 'rgba(10,8,24,0.62)'; g.fillRect(mx, my, mw, mh);
      g.fillStyle = '#ffffff'; for (const x of [140, 168]) g.fillRect(x, 52, 12, 34);
      g.font = `800 28px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('PAUSED', 160, 116); g.textAlign = 'left';
    }
  }
  g.restore();
  const [sx, sy, sw, sh] = R.side;
  g.fillStyle = mode === 'off' ? '#0b0c0f' : '#15171c'; g.fillRect(sx, sy, sw, sh);
  if (mode === 'play' || mode === 'paused') {
    g.fillStyle = '#23262e'; g.fillRect(sx, sy, sw, 16);
    g.fillStyle = '#d8dbe2'; g.font = `700 11px ${FONT}`; g.textBaseline = 'middle'; g.fillText(mode === 'paused' ? 'Chat  BRB' : 'Chat', sx + 8, sy + 8);
    g.fillStyle = '#b48cff'; g.fillText('1.2k', sx + sw - 32, sy + 8);
    const off = st.reduce ? 0 : Math.floor(t / 700);
    for (let i = 0; i < 6; i++) { const j = off + i, y = sy + 24 + i * 14; g.fillStyle = CHAT[j % 5]; g.fillRect(sx + 8, y, 22 + (j * 13) % 18, 6); g.fillStyle = '#5b606b'; g.fillRect(sx + 40 + (j * 13) % 18, y, 40 + (j * 37) % 90, 6); }
  } else if (mode === 'saver') { g.fillStyle = '#07080c'; g.fillRect(sx, sy, sw, sh); }
  const [gx, gy, gw, gh] = R.sign;
  g.fillStyle = mode === 'play' ? '#2a1033' : INK; g.fillRect(gx, gy, gw, gh);
  g.font = `800 40px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
  if (mode === 'play') { g.shadowColor = '#ff4fd8'; g.shadowBlur = 14; g.fillStyle = '#ff7ae0'; g.fillText('LIVE', gx + gw / 2, gy + gh / 2 + 2); g.shadowBlur = 0; }
  else { g.fillStyle = mode === 'paused' ? '#e8e8ec' : '#3a3d44'; g.fillText(mode === 'paused' ? 'BRB' : 'LIVE', gx + gw / 2, gy + gh / 2 + 2); }
  const rgb = rgbOf(t, st.reduce, mode);
  const [nx, ny, nw, nh] = R.neon;
  g.fillStyle = '#141019'; g.fillRect(nx, ny, nw, nh);
  g.font = `800 50px ${FONT}`;
  if (mode !== 'off') { g.shadowColor = rgb; g.shadowBlur = mode === 'saver' ? 4 : 16; }
  g.strokeStyle = mode === 'off' ? '#2a2d33' : rgb; g.lineWidth = 4; g.strokeText('GG', nx + nw / 2, ny + nh / 2 + 3);
  g.shadowBlur = 0; g.textAlign = 'left';
  const fill = (r, col) => { g.fillStyle = col; g.fillRect(r[0], r[1], r[2], r[3]); };
  fill(R.rgb, rgb); S.rgb = rgb;
  fill(R.lamp, st.waiting ? '#D98A1C' : '#6b6f75');
  fill(R.ring, mode === 'play' || mode === 'paused' ? '#fff6e8' : '#3a3d44');
  S.tex.needsUpdate = true;
}
