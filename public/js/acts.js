// Off-duty life for idle, done and roster figures: a weighted, non-repeating schedule of activities with
// reserved spots so no two figures stand in the same place. Any real state change ends it at once.
import { pathOf, pointAt, route, GYM, GYM_SPOTS } from './layout.js';

export const FOOS = { x: 21.5, z: 12.15 };
export const PONG = { x: 23.0, z: 15.6 };
const CI_SPOTS = [];
for (const [r, n] of [[2.7, 7], [3.6, 9]]) for (let i = 0; i < n; i++) { const a = -0.95 + (1.9 * i) / (n - 1), x = -20.5 + Math.sin(a) * r, z = 9.75 + Math.cos(a) * r; CI_SPOTS.push({ x, z, yaw: Math.atan2(-Math.sin(a), -Math.cos(a)), zone: 'entrance' }); }
const S = (x, z, yaw, zone) => ({ x, z, yaw, zone });
export const ACT_SPOTS = {
  foos: [S(FOOS.x - 0.3, FOOS.z - 0.68, 0, 'play'), S(FOOS.x + 0.3, FOOS.z + 0.68, Math.PI, 'play'), S(FOOS.x + 0.3, FOOS.z - 0.68, 0, 'play'), S(FOOS.x - 0.3, FOOS.z + 0.68, Math.PI, 'play')],
  pong: [S(PONG.x - 1.75, PONG.z, Math.PI / 2, 'play'), S(PONG.x + 1.75, PONG.z, -Math.PI / 2, 'play')],
  ci: CI_SPOTS,
  coffee: [S(-26.35, 2.6, -Math.PI / 2, 'lounge'), S(-26.35, 3.6, -Math.PI / 2, 'lounge')],
  library: [S(20.2, -16.35, Math.PI, 'd:library'), S(22.0, -16.35, Math.PI, 'd:library'), S(23.7, -16.35, Math.PI, 'd:library'), S(19.85, -14.5, -Math.PI / 2, 'd:library')],
  gym: GYM_SPOTS,
  cooler: [S(GYM.cooler.x + 0.68, GYM.cooler.z - 0.36, -2.04, 'gym'), S(GYM.cooler.x + 0.68, GYM.cooler.z + 0.36, -1.1, 'gym')],
};
const WEIGHT = { roam: 3, foos: 2.5, pong: 2.5, chat: 3, pets: 1.5, eat: 2, coffee: 2, window: 1.5, stretch: 1, library: 1.5, gym: 3 };
const SEAT_ACT = { eat: 'coffee', window: 'window', chat: 'chat' };
const CORRIDOR = [-25, -19, -13.3, -8, -3.2, 3, 9, 15, 21];
const OFF = new Set(['lounge', 'idle']);
const rnd = (a, b) => a + Math.random() * (b - a);
const angDiff = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

export class Acts {
  constructor(sim) { this.sim = sim; this.taken = new Map(); this.spots = new Map(); this.at = 0; }

  eligible(e) {
    const sim = this.sim;
    return e.kind !== 'owner' && !e.skel && !e.wakeAt && !sim.rest.mode && sim.visible(e) && (e.kind === 'roster' || OFF.has(e.data.state)) && !e.session && !e.leaveAt && !(e.data.wf && sim.runZone.has(e.data.wf));
  }

  // A slot stays reserved from the decision until its holder has physically left it (more than 0.35 m away),
  // so a figure that lingers after its activity ends (stretching, a click greeting, a CI glance) is never joined.
  end(e) {
    if (!e.act) return;
    if (e.act.busy && e.hold === 'sheet') e.hold = null;
    e.act = null;
  }
  holds(k, id) {
    const e = this.sim.ents.get(id), r = this.spots.get(k);
    if (!e || e.gone || !this.sim.visible(e)) return false;
    if (e.act && e.act.spotKey === k) return true;
    return !!r && !e.path && Math.hypot(e.pos.x - r.x, e.pos.z - r.z) < 0.35;
  }
  // Nobody else (any figure, moving or not, or a pet) may be within 0.45 m of a slot being handed out.
  clearAt(spot, self) {
    for (const o of this.sim.ents.values()) {
      if (o === self || !this.sim.visible(o)) continue;
      const q = o.path ? o.path.pts[o.path.pts.length - 1] : o.pos, h = o.slot || (o.seat != null ? this.sim.L.lounge[o.seat] : null);
      if (Math.hypot(q.x - spot.x, q.z - spot.z) < 0.45 || Math.hypot(o.pos.x - spot.x, o.pos.z - spot.z) < 0.45 || (h && Math.hypot(h.x - spot.x, h.z - spot.z) < 0.45)) return false;
    }
    for (const p of this.sim.pets.list) if (Math.hypot(p.pos.x - spot.x, p.pos.z - spot.z) < 0.45) return false;
    return true;
  }

  tick(t) {
    const sim = this.sim;
    if (sim.reduce || sim.rest.mode) { for (const e of sim.ents.values()) if (e.act) { this.end(e); sim.retarget(e); } if (sim.rest.mode) this.taken.clear(); return; }
    for (const [k, id] of this.taken) if (!this.holds(k, id)) { this.taken.delete(k); this.spots.delete(k); }
    for (const e of sim.ents.values()) {
      const a = e.act;
      if (!a || !a.arrived || e.path || a.kind === 'roam') continue;
      for (const o of sim.ents.values()) if (o !== e && !o.path && sim.visible(o) && Math.hypot(o.pos.x - e.pos.x, o.pos.z - e.pos.z) < 0.45 && (!o.act || !o.act.arrivedAt || o.act.arrivedAt < a.arrivedAt)) { a.until = 0; break; }
    }
    for (const e of sim.ents.values()) if (e.act && !this.eligible(e)) this.end(e);
    const watching = sim.ciState === 'running' || t < (sim.celebrateUntil || 0);
    if (!watching) for (const e of sim.ents.values()) if (e.act && e.act.kind === 'ci') { const prev = e.preCi; this.end(e); e.preCi = null; if (!sim.reduce) this.start(e, prev && prev !== 'ci' && prev !== 'stretch' && !(SEAT_ACT[prev] && (e.slot || e.seat == null)) ? prev : 'roam', t); }
    if (sim.ciState === 'running' && t - (this.ciAt || 0) > 700) {
      this.ciAt = t;
      const e = [...sim.ents.values()].find((x) => this.eligible(x) && !x.script && !x.path && !x.patBy && !(x.act && x.act.kind === 'ci'));
      const i = e ? this.free('ci', e) : -1;
      if (e && i >= 0) { e.preCi = e.act ? e.act.kind : null; this.end(e); this.start(e, 'ci', t, i); }
    }
    if (t - this.at < 1500 || !sim.data) return;
    this.at = t;
    let walking = 0;
    for (const e of sim.ents.values()) if (e.path) walking++;
    if (walking >= 4) return;
    const due = [...sim.ents.values()].filter((e) => this.eligible(e) && !e.script && !e.path && !e.gesture && !e.patBy && (!e.act || t > e.act.until));
    if (!due.length) return;
    due.sort((a, b) => (a.act ? a.act.until : 0) - (b.act ? b.act.until : 0));
    this.choose(due[0], t);
    if (due.length > 1 && walking < 3) this.choose(due[1 + Math.floor(Math.random() * (due.length - 1))], t);
  }

  choose(e, t) {
    const hist = e.actHist || (e.actHist = []);
    // A drink at the cooler between sets, when a spot is free.
    if (hist[hist.length - 1] === 'gym' && !(this.sim.alert && t < (this.sim.busyUntil || 0)) && this.free('cooler', e) >= 0) { this.end(e); hist.push('cooler'); while (hist.length > 2) hist.shift(); this.start(e, 'cooler', t); return; }
    if (this.sim.alert && t < (this.sim.busyUntil || 0)) { this.end(e); this.start(e, 'roam', t); if (e.act) { e.act.busy = true; e.hold = 'sheet'; } return; }
    const opts = [];
    const tired = this.sim.tired;
    for (const [k, w0] of Object.entries(WEIGHT)) {
      const w = tired ? (k === 'coffee' ? w0 * 4 : k === 'foos' || k === 'pong' || k === 'gym' ? w0 * 0.4 : w0) : w0;
      if (hist.includes(k)) continue;
      if (SEAT_ACT[k] && (e.slot || e.seat == null)) continue;
      if (ACT_SPOTS[k] && this.free(k, e) < 0) continue;
      if (k === 'pets' && !this.petFree()) continue;
      opts.push([k, w]);
    }
    let r = Math.random() * opts.reduce((s, o) => s + o[1], 0), kind = opts.length ? opts[opts.length - 1][0] : 'stretch';
    for (const [k, w] of opts) { r -= w; if (r <= 0) { kind = k; break; } }
    this.end(e);
    hist.push(kind); while (hist.length > 2) hist.shift();
    this.start(e, kind, t);
  }

  petFree() { return this.sim.pets.list.find((q) => !q.target && !q.path && q.act !== 'sofa' && !this.taken.has('pet' + q.id)) || null; }

  free(kind, self) {
    const list = ACT_SPOTS[kind];
    const order = list.map((_, i) => i).filter((i) => !this.taken.has(kind + i) && this.clearAt(list[i], self));
    if (kind === 'foos' || kind === 'pong') return order.length ? order[0] : -1;
    const free = order;
    return free.length ? free[Math.floor(Math.random() * free.length)] : -1;
  }

  start(e, kind, t, at) {
    const sim = this.sim, until = kind === 'ci' ? t + 600000 : kind === 'cooler' ? t + rnd(7000, 11000) : kind === 'gym' ? t + rnd(32000, 64000) : t + rnd(20000, 90000);
    if (SEAT_ACT[kind]) {
      const L = sim.L, used = new Set();
      for (const x of sim.ents.values()) if (x.seat != null && !x.gone) used.add(x.seat);
      for (const p of sim.pets.list) if (p.seat != null) used.add(p.seat);
      const free = [];
      L.lounge.forEach((s, i) => { if (s.act === SEAT_ACT[kind] && s.zone === 'lounge' && !used.has(i) && this.clearAt(s, e)) free.push(i); });
      if (!free.length) return this.start(e, 'stretch', t);
      let j = free[Math.floor(Math.random() * free.length)];
      if (kind === 'chat') { const busy = free.find((i) => used.has(i % 2 ? i - 1 : i + 1)); if (busy != null) j = busy; }
      e.act = { kind, until, arrived: false };
      this.walkSeat(e, j);
      return;
    }
    if (ACT_SPOTS[kind]) {
      const i = at != null ? at : this.free(kind, e);
      if (i < 0 || this.taken.has(kind + i)) return this.start(e, 'stretch', t);
      const spot = ACT_SPOTS[kind][i];
      e.act = { kind, until, spot, spotKey: kind + i, arrived: false };
      this.taken.set(kind + i, e.id); this.spots.set(kind + i, spot);
      sim.walkTo(e, { ...spot, key: 'act:' + kind + i }, () => { if (e.act && e.act.spotKey === kind + i) { e.act.arrived = true; e.act.arrivedAt = performance.now(); } });
      return;
    }
    if (kind === 'pets') {
      const p = this.petFree();
      if (!p) return this.start(e, 'stretch', t);
      const yaw = Math.atan2(p.pos.x - e.pos.x, p.pos.z - e.pos.z);
      const spot = { x: p.pos.x - Math.sin(yaw) * 1.1, z: p.pos.z - Math.cos(yaw) * 1.1, yaw, zone: p.zone };
      if (!this.clearAt(spot, e)) return this.start(e, 'stretch', t);
      e.act = { kind, until: t + rnd(15000, 30000), spot, spotKey: 'pet' + p.id, arrived: false };
      this.taken.set('pet' + p.id, e.id); this.spots.set('pet' + p.id, spot);
      sim.walkTo(e, { ...spot, key: 'act:pet' + p.id }, () => { if (e.act && e.act.kind === 'pets') { e.act.arrived = true; e.act.arrivedAt = performance.now(); sim.pets.pat(p, e); } });
      return;
    }
    if (kind === 'roam') {
      e.act = { kind, until: t + 60000, legs: 2 + Math.floor(Math.random() * 2), arrived: false };
      this.leg(e);
      return;
    }
    if (!this.clearAt(e.pos, e)) return this.start(e, 'roam', t);
    e.act = { kind: 'stretch', until: t + rnd(9000, 16000), arrived: true, arrivedAt: performance.now() };
  }

  leg(e) {
    const a = e.act;
    if (!a || a.kind !== 'roam') return;
    if (a.legs-- <= 0) { a.until = 0; a.spot = null; this.sim.retarget(e); return; }
    let x = 0, z = 0;
    for (let i = 0; i < 8; i++) {
      x = CORRIDOR[Math.floor(Math.random() * CORRIDOR.length)] + rnd(-1, 1); z = (Math.random() < 0.5 ? -4.2 : 7.7) + rnd(-0.3, 0.3);
      let clear = true;
      for (const o of this.sim.ents.values()) { if (o === e) continue; const q = o.path ? o.path.pts[o.path.pts.length - 1] : o.pos; if (Math.hypot(o.pos.x - x, o.pos.z - z) < 0.8 || Math.hypot(q.x - x, q.z - z) < 0.8) { clear = false; break; } }
      if (clear) break;
    }
    a.spot = { x, z, yaw: e.yaw, zone: null };
    this.sim.walkTo(e, { ...a.spot, key: 'roam' + Math.random() }, () => { if (e.act === a) setTimeout(() => this.leg(e), 1500 + Math.random() * 2500); });
  }

  walkSeat(e, j) {
    const sim = this.sim, L = sim.L, a = e.seat != null ? L.lounge[e.seat] : null, b = L.lounge[j];
    e.seat = j;
    const pts = route(L, e.pos, e.zone, b, 'lounge');
    e.path = pathOf(pts); e.pd = 0; e.destZone = 'lounge'; e.goalYaw = b.yaw; e.arrive = () => { if (e.act) e.act.arrived = true; };
    e.goalKey = 'seat' + j + ':' + sim.layoutGen;
    const p0 = pointAt(e.path, 0.01);
    const y = Math.hypot(p0.dx, p0.dz) > 1e-4 ? Math.atan2(p0.dx, p0.dz) : e.yaw;
    e.turn = { from: e.yaw, to: e.yaw + angDiff(e.yaw, y), t0: performance.now() };
    sim.dirty = true;
  }

  desired(e) {
    const a = e.act;
    if (!a || !a.spot || !this.eligible(e)) return null;
    return { ...a.spot, key: a.spotKey ? 'act:' + a.spotKey : e.goalKey };
  }
}
