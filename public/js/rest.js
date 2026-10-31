// Usage limits. Session limit: the office dims and everyone naps where they are (desk, sofa, bean bag) or on a
// floor mat; on reset they wake and stretch. Weekly limit: a bus stops at the door, everyone boards in a timed
// queue, the bus leaves and the office goes dark; on reset the bus brings everyone back.
import { blocked } from './grid.js';
import { PL, pathOf, BREAKOUT, GAMER, GF, GYM, GYM_MATS } from './layout.js';
import { ACT_SPOTS } from './acts.js';

export const EXIT_IN = { x: -20.5, z: 17.2 };
export const DOOR_OUT = { x: -20.5, z: 18.7 };
export const BUS = { z: 23.3, doorX: -20.5, doorZ: 21.62, door: 2.6, stopX: -20.5 + 2.6, from: 78, arriveMs: 7000, leaveMs: 6000 };
export const FADE_MS = 650;
const LINE_MAX = 9, BOARD_GAP = 1000, STEP_OFF_GAP = 1300, WAKE_MS = 2400;
// Where the gym waits for its boarding slot: one row along the north side of the corridor, clear of the walking lane.
const GYM_HOLD = { x: 26.5, z: 6.85, gap: 0.8 };
const SOFAS = [[-19.6, 15.9], [-15.8, 15.9]].flatMap(([x, z]) => [-0.55, 0.55].map((o) => ({ x: x + o, z: z - 0.1, yaw: Math.PI, zone: 'entrance', kind: 'sofa' })));
const BAGS = [[26.4, 16.7], [25.3, 17.0]].map(([x, z]) => ({ x, z: z - 0.05, yaw: Math.atan2(BREAKOUT.x - x, BREAKOUT.z - z), zone: 'play', kind: 'bag' }));
const SKIP_ZONES = /^(meeting|d:server|owner)$/;

export class Rest {
  constructor(sim) { this.sim = sim; this.mode = null; this.want = null; this.phase = ''; this.spots = new Map(); this.mats = null; this.bus = null; this.wokeAt = 0; this.gen = 0; }

  modeFor() {
    const h = this.sim.limitHit;
    if (!h || !(h.resetAt > this.sim.now())) return null;
    return h.kind === 'weekly' ? 'away' : 'sleep';
  }
  // The limit is over but the bus scene still runs: the top bar and panels say so until it has finished.
  get returning() { return (this.mode === 'away' || !!this.pendingExit) && this.modeFor() !== 'away'; }
  lock(e) { return !!(this.mode === 'away' && (e.away || e.boarding)) || !!e.stepOff || !!(e.wakeAt && performance.now() - e.wakeAt < WAKE_MS); }
  desired(e) {
    if (this.mode !== 'sleep') return undefined;
    const s = this.spots.get(e.id);
    return s ? { ...s, key: 'rest:' + s.key } : undefined;
  }
  restSpot(e) { return this.mode === 'sleep' ? this.spots.get(e.id) || null : null; }

  // Called on every snapshot and every frame; a change of wanted mode runs one transition at a time.
  sync(first, t = performance.now()) {
    const want = this.modeFor();
    if (want === this.mode && !this.pendingExit) {
      if (this.mode === 'sleep') this.assign(first);
      if (this.mode === 'away' && this.phase === 'gone') for (const e of this.sim.ents.values()) if (!e.away && !e.gone) this.hide(e);
      return;
    }
    if (this.busy(t)) return;
    const quick = first || this.sim.reduce;
    if (quick) this.snapDim = true;
    if (this.mode === 'sleep') this.wake(t, quick);
    else if (this.mode === 'away') { if (!this.comeBack(t, quick)) return; }
    this.mode = want; this.gen++;
    if (want === 'sleep') this.sleep(t, quick);
    else if (want === 'away') this.leave(t, quick);
    this.sim.dirty = true;
  }
  busy(t) { return !!(this.bus && this.bus.phase !== 'gone' && (this.bus.phase === 'arrive' || this.bus.phase === 'board' || this.bus.phase === 'unload')); }

  everyone() { return [...this.sim.ents.values()].filter((e) => this.sim.visible(e) || e.away); }

  // Sleep spots: keep a desk or sofa seat, else the nearest free sofa, bean bag or floor mat.
  matSpots() {
    if (this.mats) return this.mats;
    const L = this.sim.L, G = L.grid, out = [];
    if (!G) return [];
    const taken = [];
    for (const list of L.desks.values()) for (const s of list) taken.push(s);
    taken.push(...L.lounge, ...L.meeting, ...SOFAS, ...BAGS, ...Object.values(ACT_SPOTS).flat());
    for (let z = PL.z0 + 1.6; z < PL.z1 - 1.2; z += 2.2) for (let x = PL.x0 + 1.0; x < PL.x1 - 0.8; x += 1.05) {
      const zone = L.zones.find((q) => x >= q.x0 && x <= q.x1 && z >= q.z0 && z <= q.z1);
      if (zone && SKIP_ZONES.test(zone.id)) continue;
      let ok = true;
      for (const [dx, dz] of [[0, 0], [0, 0.95], [0, -0.95], [0.4, 0.9], [-0.4, 0.9], [0.4, -0.9], [-0.4, -0.9], [0.45, 0], [-0.45, 0]]) if (blocked(G, { x: x + dx, z: z + dz })) { ok = false; break; }
      if (!ok) continue;
      if (taken.some((s) => Math.abs(s.x - x) < 0.9 && Math.abs(s.z - z) < 1.6)) continue;
      out.push({ x, z, yaw: 0, zone: zone ? zone.id : null, kind: 'mat' });
    }
    return (this.mats = out);
  }
  assign(first) {
    const sim = this.sim, used = new Set();
    const L = sim.L, list = this.everyone();
    const keep = new Map();
    for (const e of list) {
      const old = this.spots.get(e.id);
      if (old && (old.kind === 'mat' || old.kind === 'gmat' || old.kind === 'bag' || old.kind === 'esofa')) { keep.set(e.id, old); used.add(old.key); }
    }
    for (const e of list) {
      if (keep.has(e.id)) continue;
      if (e.kind === 'owner') { keep.set(e.id, { x: GAMER.bed.x, z: GAMER.bed.z0 + 1.17, yaw: 0, zone: 'owner', kind: 'bed', key: 'owner-bed' }); continue; }
      if (e.kind === 'gf') { keep.set(e.id, { ...GF.home, kind: 'bag', key: 'gf-bag' }); continue; }
      // Anyone caught in the gym rests on the nearest free mat there instead of walking back across the office.
      if (e.pos.x > GYM.x0) {
        let best = -1, bd = Infinity;
        GYM_MATS.forEach((s, i) => { const d = Math.hypot(s.x - e.pos.x, s.z - e.pos.z); if (!used.has('g' + i) && d < bd) { bd = d; best = i; } });
        if (best >= 0) { const s = GYM_MATS[best]; keep.set(e.id, { x: s.x, z: s.z, yaw: s.yaw, zone: 'gym', kind: 'gmat', key: 'g' + best }); used.add('g' + best); continue; }
      }
      if (e.slot && !e.slot.stand) { keep.set(e.id, { x: e.slot.x, z: e.slot.z, yaw: e.slot.yaw, zone: e.slot.zone, kind: 'desk', key: 'd' + e.slot.key }); continue; }
      const s = e.seat != null ? L.lounge[e.seat] : null;
      if (s && s.act === 'sofa' && !used.has('s' + e.seat)) { keep.set(e.id, { x: s.x, z: s.z, yaw: s.yaw, zone: s.zone, kind: 'sofa', key: 's' + e.seat }); used.add('s' + e.seat); continue; }
    }
    for (const p of sim.pets.list) if (p.seat != null) used.add('s' + p.seat);
    const pool = [...L.lounge.map((s, i) => (s.act === 'sofa' ? { x: s.x, z: s.z, yaw: s.yaw, zone: s.zone, kind: 'esofa', key: 's' + i } : null)).filter(Boolean), ...SOFAS.map((s, i) => ({ ...s, kind: 'esofa', key: 'e' + i })), ...BAGS.map((s, i) => ({ ...s, key: 'b' + i })), ...GYM_MATS.map((s, i) => ({ x: s.x, z: s.z, yaw: s.yaw, zone: 'gym', kind: 'gmat', key: 'g' + i })), ...this.matSpots().map((s, i) => ({ ...s, key: 'm' + i }))];
    const rest = list.filter((e) => !keep.has(e.id)).sort((a, b) => (a.kind === 'owner') - (b.kind === 'owner'));
    for (const e of rest) {
      let best = null, bd = Infinity;
      for (const s of pool) {
        if (used.has(s.key)) continue;
        const d = Math.hypot(s.x - e.pos.x, s.z - e.pos.z) + (s.kind === 'mat' ? 1000 : 0);
        if (d < bd) { bd = d; best = s; }
      }
      if (!best) continue;
      used.add(best.key); keep.set(e.id, best);
    }
    this.spots = keep;
    for (const e of list) {
      const g = sim.desired(e);
      if (!g || g.key === e.goalKey) continue;
      if (first || sim.reduce) sim.teleport(e, g); else sim.walkTo(e, g);
    }
  }
  sleep(t, quick) {
    const sim = this.sim;
    for (const e of sim.ents.values()) { sim.abort(e); e.meet = null; e.gesture = null; if (sim.acts) sim.acts.end(e); if (e.skel) e.skel = false; e.wakeAt = 0; }
    this.spots = new Map();
    this.assign(quick);
  }
  wake(t, quick) {
    const sim = this.sim;
    const was = this.spots;
    this.spots = new Map();
    this.mode = null;
    this.wokeAt = t;
    for (const e of sim.ents.values()) {
      if (!was.has(e.id)) continue;
      const s = was.get(e.id);
      if (!quick && !e.path && s.kind !== 'bed' && Math.hypot(e.pos.x - s.x, e.pos.z - s.z) < 0.3) e.wakeAt = t;
      e.goalKey = null;
      if (quick) sim.teleport(e, sim.desired(e));
    }
    if (!quick) for (const e of sim.ents.values()) if (!e.wakeAt && was.has(e.id)) this.walkHome(e);
    this.wakeUntil = t + WAKE_MS;
  }

  walkHome(e) { const g = this.sim.desired(e); if (g && g.key !== e.goalKey && !e.script) this.sim.walkTo(e, g); }
  hide(e) { e.away = true; e.boarding = false; e.path = null; e.turn = null; e.arrive = null; e.script = null; this.sim.dirty = true; }
  leave(t, quick) {
    const sim = this.sim;
    for (const e of sim.ents.values()) { sim.abort(e); e.meet = null; e.gesture = null; if (sim.acts) sim.acts.end(e); }
    if (quick) { for (const e of sim.ents.values()) this.hide(e); this.phase = 'gone'; this.bus = null; return; }
    this.phase = 'board';
    this.bus = { phase: 'arrive', t0: t, x: BUS.from, doors: 0, n: 0 };
    const stopAt = t + BUS.arriveMs;
    const out = Math.hypot(DOOR_OUT.x - EXIT_IN.x, DOOR_OUT.z - EXIT_IN.z) + (BUS.doorZ - DOOR_OUT.z);
    const speed = 3.4 * (sim.braking ? 0.5 : 1);
    // The owner boards last, with his girlfriend at his side; she is not queued on her own.
    const list = [...sim.ents.values()].filter((e) => sim.visible(e) && e.kind !== 'gf').map((e) => ({ e, eta: sim.eta(e, { ...EXIT_IN, zone: 'entrance' }) })).sort((a, b) => (a.e.kind === 'owner') - (b.e.kind === 'owner') || a.eta - b.eta);
    // Soonest out takes the far end of the row, so nobody walks through a figure already waiting.
    const gym = list.filter((it) => this.inGym(it.e));
    gym.forEach((it, i) => {
      const spot = { x: GYM_HOLD.x - GYM_HOLD.gap * (gym.length - 1 - i), z: GYM_HOLD.z, yaw: -Math.PI / 2, zone: null, key: 'rest:hold' + i };
      sim.walkTo(it.e, spot);
      it.fromHold = sim.eta({ pos: spot, zone: null }, { ...EXIT_IN, zone: 'entrance' });
    });
    let prev = -Infinity;
    for (const it of list) {
      const arrive = Math.max(stopAt - (out / speed) * 1000 + 700, prev + BOARD_GAP, t + it.eta);
      prev = arrive;
      it.e.boarding = true;
      it.e.boardAt = arrive - (it.fromHold ?? it.eta);
    }
    this.queue = list.map((x) => x.e);
    this.line = [];
    this.bus.expect = list.length;
  }
  inGym(e) { return e.pos.x > GYM.x0 || !!(e.path && e.path.pts[e.path.pts.length - 1].x > GYM.x0); }
  // Boarders queue in one row along the inside of the front wall, 0.75 m apart, and step out one at a time;
  // when the row is full the rest wait where they are.
  slot(i) { return { x: -20.5 - 0.75 * i, z: 17.2, yaw: Math.PI, zone: 'entrance' }; }
  board(e) {
    (this.line || (this.line = [])).push(e);
    this.toSlot(e);
  }
  toSlot(e) {
    const i = this.line.indexOf(e), was = e.inLine;
    e.inLine = false;
    if (i >= LINE_MAX) return;
    const sp = this.slot(i), done = () => { if (this.mode === 'away' && this.line.indexOf(e) === i) e.inLine = true; };
    if (was) return this.sim.walkTo(e, { ...sp, key: 'rest:q' + i }, done);
    // Joiners come up to their place from the hall side, so they never walk along the row through the queue.
    this.sim.walkTo(e, { x: sp.x, z: 16.25, yaw: 0, zone: 'entrance', key: 'rest:a' + i }, () => { if (this.line.indexOf(e) === i) this.sim.walkTo(e, { ...sp, key: 'rest:q' + i }, done); else this.toSlot(e); });
  }
  outside(e) {
    const sim = this.sim;
    e.inLine = false;
    e.path = pathOf([{ x: e.pos.x, z: e.pos.z }, DOOR_OUT, { x: BUS.doorX, z: BUS.doorZ }]);
    e.pd = 0; e.destZone = 'entrance'; e.goalKey = 'rest:bus';
    e.arrive = () => { e.fadeT0 = performance.now(); e.fadeDir = -1; e.yaw = 0; };
    sim.dirty = true;
  }
  comeBack(t, quick) {
    const sim = this.sim;
    if (quick || !this.bus) {
      if (!quick && this.phase === 'gone') { this.bus = { phase: 'arrive', t0: t, x: BUS.from, doors: 0, back: true }; this.pendingExit = true; return false; }
      for (const e of sim.ents.values()) { e.away = false; e.boarding = false; e.stepOff = false; e.goalKey = null; sim.teleport(e, sim.desired(e)); }
      this.phase = ''; this.pendingExit = false; this.bus = null;
      return true;
    }
    if (this.bus.back && this.bus.phase === 'gone') { this.phase = ''; this.pendingExit = false; this.bus = null; return true; }
    this.pendingExit = true;
    return false;
  }
  stepOff(e) {
    const sim = this.sim;
    e.away = false; e.boarding = false; e.stepOff = true;
    e.pos = { x: BUS.doorX, z: BUS.doorZ }; e.zone = 'entrance'; e.yaw = Math.PI;
    e.path = pathOf([{ x: BUS.doorX, z: BUS.doorZ }, DOOR_OUT, EXIT_IN]); e.pd = 0; e.destZone = 'entrance'; e.goalKey = 'rest:in';
    e.fadeT0 = performance.now(); e.fadeDir = 1; e.pauseUntil = e.fadeT0 + FADE_MS;
    e.arrive = () => { e.stepOff = false; e.goalKey = null; const g = sim.desired(e); if (g) sim.walkTo(e, g); };
    sim.dirty = true;
  }

  // Bus timeline: arrive (ease-out), open doors, board or unload, close, leave (ease-in). Returns true while anything moves.
  tick(t) {
    const sim = this.sim;
    if (this.pendingExit || this.modeFor() !== this.mode) this.sync(false, t);
    if (this.wakeUntil && t > this.wakeUntil) { this.wakeUntil = 0; for (const e of sim.ents.values()) if (e.wakeAt) { e.wakeAt = 0; this.walkHome(e); } }
    for (const e of sim.ents.values()) if (e.fadeT0 && t - e.fadeT0 > FADE_MS) { const dir = e.fadeDir; e.fadeT0 = 0; if (dir < 0) { this.hide(e); if (this.bus) this.bus.n++; } }
    if (this.mode === 'away' && this.line && this.line.length && this.bus && this.bus.phase === 'board' && this.bus.doors >= 1) {
      const busyDoor = [...sim.ents.values()].some((x) => x.goalKey === 'rest:bus' && (x.path || x.fadeT0));
      const head = this.line[0];
      if (!sim.ents.has(head.id)) this.line.shift();
      if (!busyDoor && head.inLine && !head.path) { this.line.shift(); this.outside(head); for (const x of this.line) this.toSlot(x); }
    }
    if (this.mode === 'away' && this.phase === 'board') for (const e of this.queue || []) if (e.boarding && e.boardAt && t >= e.boardAt) { e.boardAt = 0; this.board(e); }
    const B = this.bus;
    if (!B) return !!this.wakeUntil;
    const ease = (k) => 1 - Math.pow(1 - k, 3);
    if (B.phase === 'arrive') {
      const k = Math.min(1, (t - B.t0) / BUS.arriveMs);
      B.x = BUS.stopX + (BUS.from - BUS.stopX) * (1 - ease(k));
      if (k >= 1) { B.phase = B.back ? 'unload' : 'board'; B.t1 = t; }
    } else if (B.phase === 'board' || B.phase === 'unload') {
      B.doors = Math.min(1, (t - B.t1) / 600);
      if (B.phase === 'unload' && B.doors >= 1) {
        const left = [...sim.ents.values()].filter((e) => e.away && e.kind !== 'gf');
        if (left.length && t - (B.lastOff || 0) > STEP_OFF_GAP) { B.lastOff = t; this.stepOff(left.sort((a, b) => (a.kind === 'owner') - (b.kind === 'owner'))[0]); }
        if (!left.length && ![...sim.ents.values()].some((e) => e.stepOff && Math.hypot(e.pos.x - BUS.doorX, e.pos.z - BUS.doorZ) < 1.2)) { B.phase = 'close'; B.t2 = t; }
      }
      if (B.phase === 'board' && this.queue && this.queue.every((e) => e.away || !sim.ents.has(e.id))) { B.phase = 'close'; B.t2 = t; }
    } else if (B.phase === 'close') {
      B.doors = Math.max(0, 1 - (t - B.t2) / 600);
      if (B.doors <= 0) { B.phase = 'leave'; B.t3 = t; }
    } else if (B.phase === 'leave') {
      const k = Math.min(1, (t - B.t3) / BUS.leaveMs);
      B.x = BUS.stopX - k * k * 100;
      if (k >= 1) { B.phase = 'gone'; if (!B.back) this.phase = 'gone'; }
    }
    if (B.phase === 'gone' && !B.back) { this.bus = null; }
    return true;
  }

  // Pose override while resting: nap at the desk, doze on a sofa or bean bag, lie on a mat; stretch on waking.
  pose(e, t) {
    if (this.mode === 'sleep') {
      const s = this.spots.get(e.id);
      if (!s || e.path || Math.hypot(e.pos.x - s.x, e.pos.z - s.z) > 0.35) return null;
      if (s.kind === 'desk') return { pose: 'deskNap', sit: true, zzz: true };
      if (s.kind === 'mat' || s.kind === 'gmat') return { pose: 'lie', sit: false, zzz: true, lie: true };
      if (s.kind === 'bed') return { pose: 'lie', sit: false, zzz: true, lie: true, bed: true };
      return { pose: 'doze', sit: true, zzz: true, low: s.kind === 'bag', blanket: e.kind === 'gf' };
    }
    if (this.mode === 'away' && e.boarding && e.kind !== 'owner' && !e.path) {
      const h = e.slot || (e.seat != null ? this.sim.L.lounge[e.seat] : null);
      if (!h || Math.hypot(e.pos.x - h.x, e.pos.z - h.z) > 0.35) return { pose: 'stand', sit: false };
    }
    if (e.wakeAt && t - e.wakeAt < WAKE_MS && !e.path) return { pose: 'stretch', sit: !!(e.slot && !e.slot.stand) || (e.seat != null && (this.sim.L.lounge[e.seat] || {}).act === 'sofa') };
    return null;
  }
  // Dim goal: 0 normal, 1 dusk with lights low, 2 dark and empty.
  dim() {
    if (this.pendingExit) return 0;
    if (this.mode === 'sleep') return 1;
    if (this.mode === 'away') return this.phase === 'gone' ? 2 : 1;
    if (this.pendingExit) return this.bus && this.bus.phase !== 'arrive' ? 0 : 1;
    return 0;
  }
}

