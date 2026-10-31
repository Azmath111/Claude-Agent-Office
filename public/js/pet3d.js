import * as THREE from 'three';
import { Kit, G, damp } from './kit3d.js';

const LOOK = {
  dog: { s: 1, coat: '#c98a4b', dark: '#8a5a2b', light: '#ecd2ae', hip: 0.4, len: 0.62, w: 0.3, h: 0.28, leg: 0.22, tail: 0.22, tailR: 0.035 },
  cat: { s: 0.62, coat: '#8a8d94', dark: '#5d6067', light: '#d9dadd', hip: 0.4, len: 0.66, w: 0.3, h: 0.28, leg: 0.22, tail: 0.42, tailR: 0.04 },
  rabbit: { s: 0.56, coat: '#e6dccb', dark: '#c8b8a2', light: '#fbf7ef', hip: 0.3, len: 0.56, w: 0.36, h: 0.34, leg: 0.12, tail: 0.1, tailR: 0.1 },
};
const DARK = '#1d1f24';
const blobGeo = new THREE.CircleGeometry(0.34, 16).rotateX(-Math.PI / 2);
const blobMat = new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.16, depthWrite: false });
const part = (target, describe) => { G.k = 2.2; const k = new Kit(); describe(k); G.k = 1.2; const g = k.build(false).children[0]; target.add(g); return g; };

export class PetFigure {
  constructor(p) {
    const L = LOOK[p.kind], cat = p.kind === 'cat', bun = p.kind === 'rabbit';
    this.kind = p.kind; this.L = L;
    this.root = new THREE.Group();
    this.scaler = new THREE.Group(); this.scaler.scale.setScalar(L.s); this.root.add(this.scaler);
    this.body = new THREE.Group(); this.body.position.y = L.hip; this.scaler.add(this.body);
    part(this.body, (k) => {
      k.add(G.rbox(L.w, L.h, L.len, bun ? 0.16 : 0.1), L.coat, 0, 0, 0);
      k.add(G.rbox(L.w * 0.8, L.h * 0.5, L.len * 0.5, 0.06), L.light, 0, -L.h * 0.3, 0.06);
      if (bun) for (const x of [-1, 1]) k.add(G.sph(0.11, 10, 8), L.coat, x * 0.17, -0.05, -0.15, { sy: 1.15 });
      if (!cat && !bun) k.add(G.rbox(L.w + 0.03, 0.06, 0.07, 0.02), '#c44536', 0, 0.06, L.len / 2 - 0.03);
    });
    this.head = new THREE.Group(); this.head.position.set(0, 0.16, L.len / 2 + 0.02); this.body.add(this.head);
    if (bun) part(this.head, (k) => {
      k.add(G.rbox(0.26, 0.24, 0.26, 0.1), L.coat, 0, 0.06, 0.04);
      k.add(G.sph(0.075, 10, 8), L.light, 0, 0.0, 0.16, { sy: 0.8 });
      k.add(G.sph(0.022, 8, 6), '#e2a3a8', 0, 0.03, 0.225, { cast: false });
      for (const x of [-1, 1]) {
        k.add(G.sph(0.03, 8, 6), DARK, x * 0.1, 0.1, 0.13, { cast: false });
        k.add(G.cap(0.05, 0.3), L.coat, x * 0.075, 0.36, -0.05, { rz: -x * 0.14, rx: -0.2, sz: 0.6 });
        k.add(G.cap(0.028, 0.24), '#e9bfc0', x * 0.075, 0.36, -0.02, { rz: -x * 0.14, rx: -0.2, sz: 0.5, cast: false });
      }
    });
    else part(this.head, (k) => {
      k.add(G.rbox(0.26, 0.24, 0.25, 0.08), L.coat, 0, 0.06, 0.06);
      k.add(G.rbox(cat ? 0.12 : 0.15, cat ? 0.08 : 0.11, cat ? 0.08 : 0.16, 0.04), L.light, 0, 0.0, cat ? 0.19 : 0.22);
      k.add(G.sph(0.033, 8, 6), DARK, 0, cat ? 0.03 : 0.045, cat ? 0.235 : 0.3, { cast: false });
      for (const x of [-1, 1]) {
        k.add(G.sph(0.026, 8, 6), DARK, x * 0.07, 0.1, 0.185, { cast: false });
        if (cat) k.add(G.cone(0.07, 0.14, 4), L.dark, x * 0.085, 0.22, 0.04, { rz: -x * 0.2 });
        else k.add(G.rbox(0.06, 0.17, 0.11, 0.025), L.dark, x * 0.14, 0.05, 0.02, { rz: x * 0.3 });
      }
    });
    this.tail = new THREE.Group(); this.tail.position.set(0, 0.08, -L.len / 2 + 0.02); this.body.add(this.tail);
    part(this.tail, (k) => { if (bun) k.add(G.sph(0.1, 10, 8), L.light, 0, 0.02, 0); else k.add(G.cap(L.tailR, L.tail), cat ? L.dark : L.coat, 0, L.tail / 2 + 0.02, 0); });
    this.legs = [];
    for (const [x, z] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) {
      const g = new THREE.Group(); g.position.set(x * (L.w / 2 - 0.05), -0.06, z * (L.len / 2 - 0.1)); this.body.add(g);
      part(g, (k) => { k.add(G.cap(0.052, L.leg), L.coat, 0, -L.leg / 2 - 0.04, 0); k.add(G.sph(0.06, 8, 6), L.light, 0, -L.leg - 0.1, 0.02); });
      this.legs.push(g);
    }
    const b = new THREE.Mesh(blobGeo, blobMat); b.position.y = 0.042; b.scale.set(L.s, 1, L.s * 1.5); this.root.add(b); this.blob = b;
    this.phase = cat ? 2.3 : 0.7; this.wp = 0;
    this.nodes = [];
    this.root.traverse((o) => { o.matrixAutoUpdate = false; this.nodes.push(o); });
    this.commit();
  }

  commit() {
    for (const o of this.nodes) if (!o.isMesh || o === this.blob) o.updateMatrix();
    this.root.updateMatrixWorld(true);
  }

  // Low-poly life per activity; all goals are damped so switching anims never pops.
  pose(dt, t, p, reduce) {
    const L = this.L, cat = this.kind === 'cat', bun = this.kind === 'rabbit', tt = t + this.phase * 7, sin = Math.sin;
    const lam = reduce ? 1e9 : bun && (p.anim === 'walk' || p.anim === 'binky') ? 30 : 9;
    const walk = p.anim === 'walk' && !reduce;
    this.wp = walk ? this.wp + dt * (bun ? 14 : cat ? 11 : 13) : 0;
    let by = L.hip, bx = 0, bz = 0, hx = 0, hy = 0, hz = 0, tx = cat ? -0.25 : -0.7, ty = 0, sy = 1;
    const legs = [0, 0, 0, 0];
    const live = reduce ? 0 : 1;
    switch (p.anim) {
      case 'walk': {
        if (bun) {
          // Hops: both pairs of legs swing together and the body arcs off the floor.
          const u = (this.wp * 0.5) % Math.PI, h = sin(u);
          by += h * 0.24; bx = -0.25 * Math.cos(u * 2) * 0.6; legs[0] = legs[1] = -0.9 * h + 0.3; legs[2] = legs[3] = 0.9 * h - 0.3; hx = 0.08 * Math.cos(u * 2); tx = 0;
          break;
        }
        const a = sin(this.wp) * 0.55;
        legs[0] = a; legs[3] = a; legs[1] = -a; legs[2] = -a;
        by += Math.abs(sin(this.wp)) * 0.02; hx = sin(this.wp * 2) * 0.04;
        if (cat) { tx = -0.35; ty = sin(tt * 2) * 0.25; } else ty = sin(tt * 12) * 0.5;
        break;
      }
      case 'sit': case 'beg': {
        bx = -0.5; by = L.hip - 0.13; legs[0] = 0.5; legs[1] = 0.5; legs[2] = -0.9; legs[3] = -0.9;
        const beg = p.anim === 'beg';
        hx = beg ? -0.35 : 0.1 + sin(tt * 0.5) * 0.08 * live; hy = beg ? 0 : sin(tt * 0.37) * 0.4 * live;
        hz = (beg ? sin(tt * 1.6) * 0.22 + (p.patted ? 0.3 : 0) : sin(tt * 0.8) * 0.06) * live;
        if (cat) { tx = -1.85; ty = 0.7 + sin(tt * 1.4) * 0.25 * live; } else { tx = -1.85; ty = sin(tt * (beg ? 14 : 5)) * (beg ? 0.55 : 0.3) * live; }
        break;
      }
      case 'binky': {
        // A happy leap with a twist in the air, a few in a row.
        const u = (tt * 1.5) % 1, h = sin(u * Math.PI) * live;
        by += h * 0.55; bz = sin(u * Math.PI * 2) * 0.55 * live; bx = -0.2 * h; hz = -bz * 0.6; hy = sin(u * Math.PI * 2) * 0.5 * live;
        legs[0] = legs[1] = -0.5 * h; legs[2] = legs[3] = 0.9 * h;
        break;
      }
      case 'nibble': {
        hx = 0.85; hz = sin(tt * 21) * 0.05 * live; hy = sin(tt * 0.7) * 0.18 * live; bx = 0.16; by = L.hip - 0.05; tx = 0;
        legs[0] = legs[1] = -0.15;
        break;
      }
      case 'loaf': {
        by = bun ? 0.17 : 0.13; legs[0] = -1.35; legs[1] = -1.35; legs[2] = -1.4; legs[3] = -1.4;
        hx = 0.05 + sin(tt * 0.4) * 0.05 * live; hy = sin(tt * 0.31) * 0.35 * live; tx = -1.5; ty = 1.1 + sin(tt * 0.9) * 0.12 * live; sy = 1 + sin(tt * 1.7) * 0.03 * live;
        break;
      }
      case 'sleep': {
        if (bun) {
          // The flop: over on one side, legs out, ears relaxed.
          by = 0.14; bz = 1.25; legs[0] = legs[1] = -0.7; legs[2] = legs[3] = 0.8; hx = 0.1; hz = 0.3; tx = 0; sy = 1 + sin(tt * 1.5) * 0.04 * live;
          break;
        }
        by = 0.12; bz = 0.25; legs[0] = -1.4; legs[1] = -1.4; legs[2] = -1.45; legs[3] = -1.45;
        hx = 0.3; hy = 0.5; tx = -1.5; ty = 1.2; sy = 1 + sin(tt * 1.5) * 0.04 * live;
        break;
      }
      case 'sniff': {
        hx = 0.55 + sin(tt * 19) * 0.07 * live; hy = sin(tt * 1.3) * 0.35 * live;
        ty = sin(tt * 9) * 0.45 * live; tx = cat ? -0.9 : -0.6;
        legs[0] = sin(tt * 0.9) * 0.08 * live;
        break;
      }
      case 'drink': {
        bx = 0.12; hx = 0.75 + Math.max(0, sin(tt * 11)) * 0.12 * live; ty = sin(tt * 3) * 0.3 * live; tx = cat ? -0.8 : -0.6;
        legs[0] = -0.1; legs[1] = -0.1;
        break;
      }
      default: {
        hy = sin(tt * 0.6) * 0.45 * live; hx = sin(tt * 0.45) * 0.08 * live; ty = sin(tt * 4) * 0.25 * live;
      }
    }
    const b = this.body, h = this.head, tl = this.tail;
    b.position.y = damp(b.position.y, by, lam, dt);
    b.rotation.x = damp(b.rotation.x, bx, lam, dt);
    b.rotation.z = damp(b.rotation.z, bz, lam, dt);
    b.scale.y = sy;
    h.rotation.x = damp(h.rotation.x, hx, lam, dt);
    h.rotation.y = damp(h.rotation.y, hy, lam, dt);
    h.rotation.z = damp(h.rotation.z, hz, lam, dt);
    tl.rotation.x = damp(tl.rotation.x, tx, lam, dt);
    tl.rotation.z = damp(tl.rotation.z, ty, reduce ? 1e9 : 14, dt);
    for (let i = 0; i < 4; i++) this.legs[i].rotation.x = damp(this.legs[i].rotation.x, legs[i], walk ? 1e9 : lam, dt);
    this.commit();
  }
}
