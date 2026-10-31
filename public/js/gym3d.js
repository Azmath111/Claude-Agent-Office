// Gym wing. Static machines merge into the office kit; only the moving parts (two belts, two rower seats and
// handles, the barbell, the rope) are their own meshes, and they stay still until someone uses them.
import * as THREE from 'three';
import { Kit, G } from './kit3d.js';
import { GYM, GYM_POS } from './layout.js';
import { rowK, rowSlide, benchK, barY, ropeU, working } from './workout.js';

const INK = '#23262c', STEEL = '#9aa3ae', RUB = '#2f3338', FRAME = '#3a3f47', MAT = ['#6fa3a0', '#b48cae', '#d9a766'], ACC = '#3d7ea6';
const BAR_REST = 1.02;
const flat = (w, d) => new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2);

function beltTex() {
  const c = document.createElement('canvas'); c.width = 16; c.height = 128;
  const g = c.getContext('2d'); g.fillStyle = '#23262b'; g.fillRect(0, 0, 16, 128); g.fillStyle = '#3c4148'; for (let y = 0; y < 128; y += 32) g.fillRect(0, y, 16, 6);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.repeat.set(1, 2);
  return t;
}

export function buildGym(k, scene, pick, labels) {
  const add = (m) => { m.matrixAutoUpdate = false; scene.add(m); return m; };
  const D = { belts: [], seats: [], handles: [], bar: null, rope: null };

  // Mirror wall along the east side, facing the machines.
  const wx = GYM.x1 - 0.2, wz0 = GYM.z0 + 0.3, wz1 = GYM.z1 - 0.3, wzc = (wz0 + wz1) / 2;
  k.add(G.box(0.05, 2.3, wz1 - wz0), '#d5e3e9', wx, 1.2, wzc, { cast: false });
  for (let z = wz0 + 0.8; z < wz1 - 0.4; z += 2.4) { k.add(G.box(0.012, 2.28, 0.05), '#f2f8fa', wx - 0.03, 1.2, z, { cast: false, walk: true }); k.add(G.box(0.012, 2.28, 0.12), '#eaf3f6', wx - 0.03, 1.2, z + 0.16, { cast: false, walk: true }); }
  for (const z of [wz0, wz1]) k.add(G.box(0.1, 2.36, 0.06), FRAME, wx - 0.02, 1.2, z, { walk: true });
  k.add(G.box(0.08, 0.06, wz1 - wz0), FRAME, wx - 0.02, 2.38, wzc, { walk: true, cast: false });
  pick('gym', 'Mirror wall', wx, 1.2, 7.7, 1.2, { ex: null });

  GYM_POS.run.forEach(([x, z], i) => {
    k.add(G.box(1.9, 0.11, 0.84), INK, x, 0.075, z, { walk: true });
    for (const s of [-1, 1]) { k.add(G.box(1.9, 0.03, 0.08), STEEL, x, 0.145, z + s * 0.4, { walk: true, cast: false }); k.add(G.box(0.05, 0.95, 0.05), STEEL, x + 0.78, 0.6, z + s * 0.38); k.add(G.box(0.72, 0.035, 0.035), RUB, x + 0.44, 1.02, z + s * 0.38, { walk: true, cast: false }); }
    k.add(G.rbox(0.13, 0.36, 0.78, 0.04), INK, x + 0.84, 1.14, z, { rz: 0.25 });
    k.add(G.box(0.012, 0.22, 0.5), '#7fc8ff', x + 0.77, 1.16, z, { rz: 0.25, cast: false, walk: true });
    const tex = i ? D.belts[0].tex.clone() : beltTex(); tex.needsUpdate = true;
    const m = add(new THREE.Mesh(flat(0.7, 1.8).rotateY(Math.PI / 2), new THREE.MeshLambertMaterial({ map: tex })));
    m.position.set(x, 0.136, z); m.updateMatrix(); m.receiveShadow = true;
    D.belts.push({ m, tex });
    pick('gym', 'Treadmill', x, 0.8, z, 0.9, { ex: 'run', i });
  });

  GYM_POS.row.forEach(([x, z], i) => {
    k.add(G.box(2.4, 0.05, 0.12), STEEL, x + 0.3, 0.17, z, { walk: true });
    for (const dx of [-0.85, 1.4]) k.add(G.box(0.1, 0.14, 0.5), INK, x + dx, 0.075, z, { walk: true });
    k.add(G.cyl(0.3, 0.3, 0.14, 20), INK, x + 1.32, 0.42, z, { rx: Math.PI / 2 });
    k.add(G.cyl(0.2, 0.2, 0.15, 16), ACC, x + 1.32, 0.42, z, { rx: Math.PI / 2, cast: false });
    k.add(G.box(0.07, 0.28, 0.3), RUB, x + 0.92, 0.24, z, { rz: -0.35, walk: true, cast: false });
    const sk = new Kit(); sk.add(G.rbox(0.3, 0.06, 0.26, 0.02), RUB, 0, 0, 0);
    const seat = add(sk.build(false).children[0]); seat.position.set(x - 0.2, 0.26, z); seat.updateMatrix();
    const hk = new Kit(); hk.add(G.cyl(0.015, 0.015, 0.44, 8), INK, 0, 0, 0, { rx: Math.PI / 2, cast: false });
    const handle = add(hk.build(false).children[0]); handle.position.set(x + 0.9, 0.5, z); handle.updateMatrix();
    D.seats.push(seat); D.handles.push(handle);
    pick('gym', 'Rowing machine', x + 0.3, 0.45, z, 0.9, { ex: 'row', i });
  });

  const [bx, bz] = GYM_POS.bench[0];
  k.add(G.rbox(1.25, 0.09, 0.34, 0.03), RUB, bx - 0.28, 0.4, bz);
  for (const dx of [-0.75, 0.2]) k.add(G.box(0.07, 0.36, 0.3), INK, bx + dx, 0.18, bz);
  for (const s of [-1, 1]) { k.add(G.box(0.06, 1.05, 0.06), STEEL, bx - 0.62, 0.52, bz + s * 0.62); k.add(G.box(0.14, 0.04, 0.08), INK, bx - 0.56, 0.98, bz + s * 0.62, { walk: true, cast: false }); }
  {
    const bk = new Kit();
    bk.add(G.cyl(0.018, 0.018, 1.7, 8), STEEL, 0, 0, 0, { rx: Math.PI / 2, cast: false });
    for (const s of [-1, 1]) { bk.add(G.cyl(0.17, 0.17, 0.04, 16), INK, 0, 0, s * 0.72, { rx: Math.PI / 2, cast: false }); bk.add(G.cyl(0.13, 0.13, 0.03, 14), ACC, 0, 0, s * 0.76, { rx: Math.PI / 2, cast: false }); }
    D.bar = add(bk.build(false).children[0]);
    D.bar.position.set(bx - 0.44, BAR_REST, bz); D.bar.updateMatrix();
  }
  pick('gym', 'Bench press', bx - 0.3, 0.55, bz, 0.8, { ex: 'bench', i: 0 });

  for (const y of [0.34, 0.74]) k.add(G.box(3.5, 0.06, 0.36), INK, 30.5, y, 1.86);
  for (const x of [28.8, 32.2]) k.add(G.box(0.07, 0.9, 0.36), STEEL, x, 0.45, 1.86);
  for (let i = 0; i < 7; i++) for (const y of [0.42, 0.82]) { const x = 29.1 + i * 0.47, sz = 0.05 + (i % 3) * 0.012; k.add(G.cyl(0.018, 0.018, 0.2, 6), STEEL, x, y, 1.86, { rz: Math.PI / 2, cast: false, walk: true }); for (const s of [-1, 1]) k.add(G.cyl(sz, sz, 0.05, 10), RUB, x + s * 0.11, y, 1.86, { rz: Math.PI / 2, cast: false, walk: true }); }
  pick('gym', 'Weights rack', 30.5, 0.7, 1.9, 1.3, { ex: 'curl' });

  GYM_POS.yoga.forEach(([x, z], i) => k.add(G.box(0.76, 0.012, 1.9), MAT[i], x, 0.034, z, { cast: false, walk: true }));
  GYM_POS.pushup.forEach(([x, z], i) => k.add(G.box(1.9, 0.012, 0.76), MAT[(i + 1) % 3], x, 0.034, z, { cast: false, walk: true }));
  pick('gym', 'Yoga mats', 31, 0.2, 10.6, 1.3, { ex: 'yoga' });
  pick('gym', 'Exercise mats', 30, 0.2, 12.7, 1.0, { ex: 'pushup' });

  const [px0] = GYM_POS.pull[0], [px1, pz] = GYM_POS.pull[1], pu0 = px0 - 0.55, pu1 = px1 + 0.5;
  for (const x of [pu0, pu1]) k.add(G.box(0.08, 2.34, 0.08), STEEL, x, 1.17, pz);
  k.add(G.cyl(0.02, 0.02, pu1 - pu0, 8), INK, (pu0 + pu1) / 2, 2.3, pz, { rz: Math.PI / 2, walk: true, cast: false });
  pick('gym', 'Pull-up bar', (pu0 + pu1) / 2, 2.2, pz, 0.8, { ex: 'pull' });

  const [rx, rz] = GYM_POS.rope[0];
  D.rope = new THREE.Group(); D.rope.position.set(rx, 0.84, rz); D.rope.rotation.order = 'YXZ'; D.rope.rotation.y = Math.PI / 2; D.rope.visible = false;
  {
    const m = new THREE.Mesh(new THREE.TorusGeometry(0.76, 0.012, 6, 28, Math.PI), new THREE.MeshBasicMaterial({ color: '#c44536' }));
    D.rope.add(m); scene.add(D.rope);
  }
  pick('gym', 'Skipping rope', rx, 0.9, rz, 0.6, { ex: 'rope' });

  const C = GYM.cooler;
  k.add(G.rbox(0.36, 0.95, 0.36, 0.04), '#e9ecf1', C.x, 0.48, C.z);
  k.add(G.cyl(0.14, 0.15, 0.42, 14), '#a8d4ea', C.x, 1.17, C.z);
  k.add(G.box(0.03, 0.06, 0.1), ACC, C.x + 0.19, 0.74, C.z, { cast: false });
  pick('gym', 'Water cooler', C.x, 1.0, C.z, 0.45, { ex: 'cooler' });

  labels.push({ text: 'Gym', h: 0.7, x: 29.4, z: 7.95, align: 'left' });
  return D;
}

// One clock per station, shared by the figure's pose and the machine it uses.
export const clockOf = (s, ts) => ts + s.i * 1.37 + s.x * 0.31;

export function syncGym(D, ents, ts, dt, inView) {
  let bar = null, rope = null, on = false;
  const used = D.used || (D.used = { run: [null, null], row: [null, null] });
  used.run[0] = used.run[1] = used.row[0] = used.row[1] = null;
  const now = performance.now();
  for (const e of ents) {
    const a = e.act;
    if (!a || a.kind !== 'gym' || !a.arrived || e.path || e.turn || e.pauseUntil > now) continue;
    const s = a.spot, T = clockOf(s, ts);
    on = true;
    if (s.ex === 'run') used.run[s.i] = T;
    else if (s.ex === 'row') used.row[s.i] = T;
    else if (s.ex === 'bench') bar = T;
    else if (s.ex === 'rope' && working(T)) rope = T;
  }
  const wasOn = D.on;
  D.on = on;
  D.belts.forEach((b, i) => { const r = used.run[i]; if (r != null && inView(b.m.position.x, b.m.position.z)) b.tex.offset.y = (b.tex.offset.y - dt * (working(r) ? 1.3 : 0.5)) % 1; });
  if (!on && !wasOn) return false;
  D.seats.forEach((m, i) => {
    const r = used.row[i], [x, z] = GYM_POS.row[i], k = r != null ? (working(r) ? rowK(r) : 0.6) : 0.6, sl = rowSlide(k);
    m.position.set(x - sl, 0.26, z); m.updateMatrix();
    const h = D.handles[i]; h.position.set(r != null ? x + 0.78 - 0.5 * k - sl * 0.5 : x + 0.9, r != null ? 0.72 - 0.05 * k : 0.5, z); h.updateMatrix();
  });
  D.bar.position.y = bar != null ? barY(benchK(bar)) : BAR_REST; D.bar.updateMatrix();
  D.rope.visible = rope != null;
  if (rope != null) { D.rope.rotation.x = ropeU(rope) * Math.PI * 2 - Math.PI / 2; D.rope.updateMatrix(); D.rope.updateMatrixWorld(true); }
  return on;
}
