// Static batching adapted from develop212/agent-floor src/world/kit.ts (MIT, see THIRD-PARTY.md).
import * as THREE from 'three';
import { mergeGeometries } from '/vendor/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from '/vendor/addons/geometries/RoundedBoxGeometry.js';

export const clayMat = new THREE.MeshLambertMaterial({ vertexColors: true });

const cache = new Map();
const cached = (k, make) => { let g = cache.get(k); if (!g) { g = make(); cache.set(k, g); } return g; };
// Segment counts scale with G.k: the static office builds at 1.5, figures build a low (1) and a high (2.4) copy for distance LOD.
const n = (v, min = 3) => Math.max(min, Math.round(v * G.k));
export const G = {
  k: 1.2,
  box: (w, h, d) => cached(`b${w},${h},${d}`, () => new THREE.BoxGeometry(w, h, d)),
  rbox: (w, h, d, r = 0.04) => { const s = G.k >= 2 ? 3 : 2; return cached(`r${w},${h},${d},${r},${s}`, () => new RoundedBoxGeometry(w, h, d, s, r)); },
  sph: (r, w = 12, h = 8) => { const a = n(w), b = n(h, 2); return cached(`s${r},${a},${b}`, () => new THREE.SphereGeometry(r, a, b)); },
  hemi: (r) => { const a = n(14), b = n(6, 2); return cached(`h${r},${a},${b}`, () => new THREE.SphereGeometry(r, a, b, 0, Math.PI * 2, 0, Math.PI / 2)); },
  cap: (r, l) => { const a = n(3, 2), b = n(10); return cached(`c${r},${l},${a},${b}`, () => new THREE.CapsuleGeometry(r, l, a, b)); },
  cyl: (rt, rb, h, s = 12) => { const a = n(s); return cached(`y${rt},${rb},${h},${a}`, () => new THREE.CylinderGeometry(rt, rb, h, a)); },
  cone: (r, h, s = 8) => { const a = n(s); return cached(`k${r},${h},${a}`, () => new THREE.ConeGeometry(r, h, a)); },
  ico: (r, d = 1) => { const e = d + (G.k > 1.1 && d > 0 ? 1 : 0); return cached(`i${r},${e}`, () => new THREE.IcosahedronGeometry(r, e)); },
  tor: (r, t, rs = 6, ts = 16, arc = Math.PI * 2) => { const a = n(rs), b = n(ts); return cached(`t${r},${t},${arc},${a},${b}`, () => new THREE.TorusGeometry(r, t, a, b, arc)); },
  plane: (w, h) => cached(`p${w},${h}`, () => new THREE.PlaneGeometry(w, h)),
};

const tb = new THREE.Box3(), tq = new THREE.Quaternion(), te = new THREE.Euler(), ts = new THREE.Vector3(), tp = new THREE.Vector3(), tc = new THREE.Color();
const TINY = 0.09;

export class Kit {
  constructor(opts = {}) { this.pieces = []; this.stack = [new THREE.Matrix4()]; this.uv = !!opts.uv; this.mat = opts.material || clayMat; }
  get top() { return this.stack[this.stack.length - 1]; }
  push(x = 0, y = 0, z = 0, ry = 0) {
    const m = new THREE.Matrix4().compose(tp.set(x, y, z), tq.setFromEuler(te.set(0, ry, 0)), ts.set(1, 1, 1));
    this.stack.push(this.top.clone().multiply(m));
    return this;
  }
  pop() { if (this.stack.length > 1) this.stack.pop(); return this; }
  add(geo, color, x = 0, y = 0, z = 0, o = {}) {
    const local = new THREE.Matrix4().compose(tp.set(x, y, z), tq.setFromEuler(te.set(o.rx || 0, o.ry || 0, o.rz || 0)), ts.set(o.sx ?? 1, o.sy ?? 1, o.sz ?? 1));
    let cast = o.cast ?? true;
    if (o.cast === undefined) {
      if (!geo.boundingSphere) geo.computeBoundingSphere();
      if (geo.boundingSphere.radius * Math.max(o.sx ?? 1, o.sy ?? 1, o.sz ?? 1) < TINY) cast = false;
    }
    const m = this.top.clone().multiply(local);
    this.pieces.push({ geo, color, m, cast, uvRect: o.uv || null });
    if (Kit.rec && !Kit.skip && !o.walk) {
      if (!geo.boundingBox) geo.computeBoundingBox();
      tb.copy(geo.boundingBox).applyMatrix4(m);
      if (tb.max.y > 0.12 && tb.min.y < 1.7) Kit.rec.push([tb.min.x, tb.min.z, tb.max.x, tb.max.z]);
    }
    return this;
  }
  geometry(filter) {
    const list = [];
    for (const p of this.pieces) {
      if (filter && !filter(p)) continue;
      const g = (p.geo.index ? p.geo.toNonIndexed() : p.geo.clone()).applyMatrix4(p.m);
      for (const n of Object.keys(g.attributes)) if (n !== 'position' && n !== 'normal' && !(this.uv && n === 'uv')) g.deleteAttribute(n);
      if (this.uv && p.uvRect) {
        const uv = g.attributes.uv, [u0, v0, u1, v1] = p.uvRect;
        for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + uv.getX(i) * (u1 - u0), v0 + uv.getY(i) * (v1 - v0));
      }
      const n = g.attributes.position.count, c = new Float32Array(n * 3);
      tc.set(p.color);
      for (let i = 0; i < n; i++) { c[i * 3] = tc.r; c[i * 3 + 1] = tc.g; c[i * 3 + 2] = tc.b; }
      g.setAttribute('color', new THREE.BufferAttribute(c, 3));
      list.push(g);
    }
    if (!list.length) return null;
    const merged = mergeGeometries(list, false);
    for (const g of list) g.dispose();
    merged.computeBoundingSphere();
    return merged;
  }
  build(shadows = true) {
    const out = new THREE.Group();
    for (const cast of shadows ? [true, false] : [false]) {
      const geo = this.geometry((p) => !shadows || p.cast === cast);
      if (!geo) continue;
      const m = new THREE.Mesh(geo, this.mat);
      m.castShadow = cast; m.receiveShadow = shadows;
      m.matrixAutoUpdate = false;
      out.add(m);
    }
    this.pieces = [];
    return out;
  }
}

export function hash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

export const damp = (cur, goal, lambda, dt) => cur + (goal - cur) * (1 - Math.exp(-lambda * dt));
