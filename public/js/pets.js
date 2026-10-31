import { route, pathOf, pointAt, PLANTS } from './layout.js';
import { blocked } from './grid.js';

export const BOWL = { x: -25.9, z: 6.0 };
export const SUN = { x: -4.6, z: 16.4, w: 2.4, d: 1.4 };
const WORK = new Set(['reading', 'editing', 'running', 'delegating']);
const SPEC = {
  dog: { speed: 1.9, w: { worker: 3, sniff: 2.5, drink: 1.5, pat: 2.5, sun: 1, sofa: 0 } },
  cat: { speed: 1.35, w: { worker: 1, sniff: 1, drink: 1.5, pat: 1.2, sun: 2.5, sofa: 3 } },
  rabbit: { speed: 1.7, w: { worker: 0.6, sniff: 1.6, drink: 0.8, pat: 1.4, sun: 1.6, sofa: 0, nibble: 3.2, binky: 2.4 } },
};
const rnd = (a, b) => a + Math.random() * (b - a);
const angDiff = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
const yawTo = (f, t) => Math.atan2(t.x - f.x, t.z - f.z);

function mk(id, kind, x, z, zone, anim) {
  return { id, kind, spec: SPEC[kind], pos: { x, z }, yaw: kind === 'dog' ? 0.6 : -2.2, zone, y: 0, act: 'rest', anim, until: performance.now() + rnd(2500, 6000), path: null, pd: 0, then: null, target: null, seat: null, faceTo: null, chain: 0 };
}

export class Pets {
  constructor(sim) {
    this.sim = sim;
    this.list = [mk('pet:dog', 'dog', SUN.x + 0.5, SUN.z, 'reception', 'sleep'), mk('pet:cat', 'cat', -17.6, 2.95, 'lounge', 'sleep'), mk('pet:rabbit', 'rabbit', -0.4, 15.4, 'reception', 'loaf')];
    this.walking = false;
  }

  update(dt, t) {
    const sim = this.sim;
    this.walking = false;
    if (sim.reduce) {
      for (const p of this.list) if (p.path || p.anim !== 'sleep') { p.path = null; p.anim = 'sleep'; p.act = 'rest'; this.release(p); p.until = t + 1e9; sim.dirty = true; }
      return;
    }
    if (!sim.data) return;
    for (const p of this.list) {
      if (sim.rest.mode && !p.path) { if (p.anim !== 'sleep') { if (p.act !== 'sofa') { this.release(p); p.act = 'rest'; } p.anim = 'sleep'; sim.dirty = true; } p.until = t + 4000; continue; }
      if (sim.rest.mode && p.act === 'follow') { p.act = 'rest'; p.path = null; p.target = null; continue; }
      if (p.until > t + 1e8) p.until = t + rnd(1500, 4000);
      if (p.act === 'follow') { this.follow(p, dt, t); continue; }
      if (p.path) {
        this.walking = true;
        p.pd = Math.min(p.path.L, p.pd + p.spec.speed * dt);
        const q = pointAt(p.path, p.pd), ln = Math.hypot(q.dx, q.dz) || 1, fx = q.dx / ln, fz = q.dz / ln;
        let hit = false;
        for (const o of sim.ents.values()) { if (!sim.visible(o)) continue; const dx = o.pos.x - q.x, dz = o.pos.z - q.z, ah = dx * fx + dz * fz; if (ah > -0.1 && ah < 0.7 && Math.abs(dx * -fz + dz * fx) < 0.4) { hit = true; break; } }
        p.side = (p.side || 0) + ((hit && p.pd > 0.4 && p.path.L - p.pd > 0.4 ? -0.45 : 0) - (p.side || 0)) * Math.min(1, dt * 6);
        const ox = q.x - fz * p.side, oz = q.z + fx * p.side;
        if (sim.L.grid && blocked(sim.L.grid, { x: ox, z: oz })) { p.pos.x = q.x; p.pos.z = q.z; } else { p.pos.x = ox; p.pos.z = oz; }
        if (Math.hypot(q.dx, q.dz) > 1e-4) p.yaw += angDiff(p.yaw, Math.atan2(q.dx, q.dz)) * Math.min(1, dt * 10);
        if (p.pd >= p.path.L - 1e-3) { p.path = null; p.zone = p.dest; const f = p.then; p.then = null; if (f) f(); }
        continue;
      }
      if (p.faceTo) p.yaw += angDiff(p.yaw, yawTo(p.pos, p.faceTo)) * Math.min(1, dt * 6);
      if (t > p.until || !this.valid(p)) this.choose(p, t);
    }
  }

  valid(p) {
    const e = p.target && this.sim.ents.get(p.target);
    if (p.act === 'worker') return !!(e && e.slot && !e.path && !e.script && WORK.has(e.data.state));
    if (p.act === 'pat') return !!(e && this.sim.visible(e) && !e.path && !e.script && (e.seat != null || e.act));
    if (p.act === 'sofa') { for (const x of this.sim.ents.values()) if (x.seat === p.seat && this.sim.visible(x)) return false; }
    return true;
  }

  release(p) {
    const e = p.target && this.sim.ents.get(p.target);
    if (e && e.patBy === p.id) e.patBy = null;
    p.target = null; p.seat = null; p.faceTo = null; p.y = 0;
  }

  go(p, spot, then) {
    const L = this.sim.L;
    const pts = route(L, p.pos, p.zone, spot, spot.zone);
    p.path = pathOf(pts.length > 1 ? pts : [{ x: p.pos.x, z: p.pos.z }, spot]);
    p.pd = 0; p.dest = spot.zone; p.anim = 'walk'; p.then = then; p.y = 0; p.faceTo = null;
    this.sim.dirty = true;
  }

  settle(p, anim, ms, face) {
    p.anim = anim; p.until = performance.now() + ms; p.faceTo = face || null;
  }

  choose(p, t) {
    this.release(p);
    const sim = this.sim;
    if (p.kind !== 'cat') {
      for (const e of sim.ents.values()) {
        if (e.path && sim.visible(e) && Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z) < 4 && Math.random() < (p.kind === 'dog' ? 0.6 : 0.3)) {
          p.act = 'follow'; p.target = e.id; p.anim = 'walk'; p.until = t + 16000; p.y = 0; return;
        }
      }
    }
    if (p.act === 'sniff' && p.chain > 0 && Math.random() < 0.5) { p.chain--; if (this.sniff(p)) return; }
    if (p.act !== 'rest' && Math.random() < 0.7) { p.act = 'rest'; this.settle(p, p.kind === 'cat' ? 'loaf' : Math.random() < 0.5 ? (p.kind === 'rabbit' ? 'loaf' : 'sit') : 'sleep', rnd(14000, 30000)); return; }
    const opts = [];
    const add = (name, w, fn) => { if (w > 0) opts.push([name, w, fn]); };
    const W = p.spec.w;
    const workers = [], loungers = [];
    for (const e of sim.ents.values()) {
      if (!sim.visible(e) || e.path || e.script) continue;
      if (e.kind === 'live' && e.slot && WORK.has(e.data.state) && sim.atDesk(e) && !this.list.some((o) => o !== p && o.target === e.id)) workers.push(e);
      if (!e.slot && e.seat != null && sim.L.lounge[e.seat] && sim.L.lounge[e.seat].zone === 'lounge' && !e.patBy) loungers.push(e);
    }
    const seats = this.freeSofas();
    if (workers.length) { const e = this.nearest(p, workers); add('worker', W.worker * this.reach(p, e.pos), () => this.worker(p, e)); }
    if (loungers.length) { const e = this.nearest(p, loungers); add('pat', W.pat * this.reach(p, e.pos), () => this.pat(p, e)); }
    if (seats.length) add('sofa', W.sofa, () => this.sofa(p, seats[Math.floor(Math.random() * seats.length)]));
    add('sniff', W.sniff, () => { p.chain = 2; this.sniff(p); });
    add('drink', W.drink * this.reach(p, BOWL), () => this.drink(p));
    add('sun', W.sun * this.reach(p, SUN), () => this.sun(p));
    if (W.nibble) { const q = this.plant(p); add('nibble', W.nibble * this.reach(p, q), () => this.nibble(p, q)); }
    if (W.binky) add('binky', W.binky, () => { p.act = 'binky'; this.settle(p, 'binky', rnd(1700, 3200)); });
    let r = Math.random() * opts.reduce((s, o) => s + o[1], 0);
    for (const [, w, fn] of opts) { r -= w; if (r <= 0) { fn(); return; } }
    if (opts.length) opts[opts.length - 1][2]();
  }

  reach(p, q) { return 1 / (1 + Math.hypot(q.x - p.pos.x, q.z - p.pos.z) / 10); }
  nearest(p, list) {
    let best = list[0], bd = Infinity;
    for (const e of list) { const d = Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z) + Math.random() * 6; if (d < bd) { bd = d; best = e; } }
    return best;
  }

  freeSofas() {
    const L = this.sim.L, used = new Set();
    for (const e of this.sim.ents.values()) if (e.seat != null && this.sim.visible(e)) used.add(e.seat);
    for (const o of this.list) if (o.seat != null) used.add(o.seat);
    const out = [];
    L.lounge.forEach((s, i) => { if (s.act === 'sofa' && s.zone === 'lounge' && !used.has(i)) out.push(i); });
    return out;
  }

  worker(p, e) {
    p.act = 'worker'; p.target = e.id;
    const s = e.slot, rx = Math.cos(s.yaw), rz = -Math.sin(s.yaw), fx = Math.sin(s.yaw), fz = Math.cos(s.yaw);
    const side = p.kind === 'cat' ? -1 : 1;
    const spot = { x: s.x + rx * 0.8 * side - fx * 0.15, z: s.z + rz * 0.8 * side - fz * 0.15, zone: s.zone };
    this.go(p, spot, () => this.settle(p, p.kind === 'cat' ? 'loaf' : 'sit', rnd(25000, 45000), e.pos));
  }

  pat(p, e) {
    p.act = 'pat'; p.target = e.id; e.patBy = p.id;
    const fx = Math.sin(e.yaw), fz = Math.cos(e.yaw);
    const spot = { x: e.pos.x + fx * 0.72, z: e.pos.z + fz * 0.72, zone: e.zone || 'lounge' };
    this.go(p, spot, () => { if (e.patBy === p.id) e.patAt = performance.now(); this.settle(p, 'beg', rnd(8000, 13000), e.pos); });
  }

  sofa(p, i) {
    p.act = 'sofa'; p.seat = i;
    const s = this.sim.L.lounge[i];
    this.go(p, { x: s.x, z: s.z, zone: 'lounge' }, () => { p.y = 0.42; p.yaw = s.yaw + 0.9; this.settle(p, 'sleep', rnd(40000, 80000)); });
  }

  sniff(p) {
    const L = this.sim.L, zones = [...L.desks.keys()].filter((z) => !L.rooms.has(z));
    const near = p.zone && !L.rooms.has(p.zone) && L.desks.get(p.zone) && Math.random() < 0.85 ? p.zone : zones[Math.floor(Math.random() * zones.length)];
    const list = L.desks.get(near) || [];
    if (!list.length) return false;
    const s = list[Math.floor(Math.random() * list.length)];
    const rx = Math.cos(s.yaw), rz = -Math.sin(s.yaw);
    p.act = 'sniff';
    const spot = { x: s.x + rx * 0.62, z: s.z + rz * 0.62, zone: s.zone };
    this.go(p, spot, () => this.settle(p, 'sniff', rnd(4500, 8000), s.desk));
    return true;
  }

  drink(p) {
    p.act = 'drink';
    this.go(p, { x: BOWL.x + 0.42, z: BOWL.z - 0.1, zone: 'lounge' }, () => this.settle(p, 'drink', rnd(4000, 7000), BOWL));
  }

  sun(p) {
    p.act = 'sun';
    const spot = { x: SUN.x + rnd(-0.7, 0.7), z: SUN.z + rnd(-0.3, 0.3), zone: 'reception' };
    this.go(p, spot, () => { p.yaw = rnd(-3, 3); this.settle(p, 'sleep', rnd(35000, 70000)); });
  }

  plant(p) {
    let best = null, bd = Infinity;
    for (const [x, z, s] of PLANTS) { const d = Math.hypot(x - p.pos.x, z - p.pos.z) + Math.random() * 8; if (d < bd) { bd = d; best = { x, z, s }; } }
    return best;
  }
  nibble(p, q) {
    p.act = 'nibble';
    const a = yawTo(q, p.pos), d = 0.27 * q.s + 0.3, spot = { x: q.x + Math.sin(a) * d, z: q.z + Math.cos(a) * d, zone: p.zone };
    this.go(p, spot, () => this.settle(p, 'nibble', rnd(5000, 9000), q));
  }

  // Follow re-paths on the walk grid whenever the person's trailing point moves a cell or more.
  follow(p, dt, t) {
    const e = this.sim.ents.get(p.target);
    if (!e || t > p.until || !this.sim.visible(e)) { p.act = 'rest'; p.anim = 'stand'; p.until = t + 1500; p.target = null; p.path = null; return; }
    if (e.path) {
      const g = pointAt(e.path, Math.max(0, e.pd - 1.3));
      if (!p.goal || Math.hypot(g.x - p.goal.x, g.z - p.goal.z) > 0.6) { p.goal = { x: g.x, z: g.z }; const pts = route(this.sim.L, p.pos, p.zone, p.goal, e.zone); p.path = pathOf(pts.length > 1 ? pts : [{ x: p.pos.x, z: p.pos.z }, p.goal]); p.pd = 0; }
      if (p.path && p.pd < p.path.L - 0.05) {
        this.walking = true; p.anim = 'walk';
        p.pd = Math.min(p.path.L, p.pd + Math.max(p.spec.speed, 3.0) * dt);
        const q = pointAt(p.path, p.pd);
        p.pos.x = q.x; p.pos.z = q.z;
        if (Math.hypot(q.dx, q.dz) > 1e-4) p.yaw += angDiff(p.yaw, Math.atan2(q.dx, q.dz)) * Math.min(1, dt * 10);
      } else p.anim = 'stand';
      p.zone = e.destZone || e.zone;
      return;
    }
    p.path = null; p.goal = null;
    if (!e.path) {
      if (p.anim === 'walk') { p.anim = 'sit'; p.until = t + 4000; p.faceTo = e.pos; p.zone = e.zone; }
      if (p.faceTo) p.yaw += angDiff(p.yaw, yawTo(p.pos, p.faceTo)) * Math.min(1, dt * 6);
      if (t > p.until) { p.act = 'rest'; p.target = null; }
      return;
    }
  }
}

