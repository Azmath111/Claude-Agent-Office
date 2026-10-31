// The owner's girlfriend in the streamer room: reads or sketches on her bean bag and shares small, wholesome beats
// with him. She cheers his wins, sits with him a while, brings tea or a snack, ruffles his hair when he rages,
// calls "door!" when an agent arrives, hugs him on his way back and boards the bus hand in hand with him.
import { GF, OWNER_IN } from './layout.js';
import { blocked } from './grid.js';

const rnd = (a, b) => a + Math.random() * (b - a);
const angDiff = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
const WALK_K = 0.8, HURRY_K = 1.5, HAND = 0.52, MIN_GAP = 0.46, SPEED = 3.4;
const QUIET = ['pat', 'lean', 'gift', 'hands', 'five'];
const DUR = { pat: 3000, lean: 5600, hands: 5200, five: 1500, ruffle: 1900, give: 1500, cheer: 1900 };
const SAY = { pat: 'With him', lean: 'With him', hands: 'Holding hands', five: 'High five', ruffle: 'Teasing him', gift: 'Bringing him something', give: 'Bringing him something', cheer: 'Cheering him on', hug: 'Hugging him', walk: 'Coming back' };

export class Partner {
  constructor(sim) {
    this.sim = sim;
    const e = sim.makeEnt('gf', { id: 'gf', kind: 'gf', agentType: 'girlfriend', state: 'home', activity: 'Reading', recent: [], files: [] }, 'gf');
    e.pos = { x: GF.home.x, z: GF.home.z }; e.yaw = GF.home.yaw; e.zone = 'owner'; e.placed = true;
    this.e = e; this.goal = { ...GF.home, key: 'gf-home' };
    this.beat = null; this.seq = 0; this.nextBeat = 0; this.nextHeart = 0; this.seenFx = 0; this.seenAlert = 0; this.pointUntil = 0; this.lt = 0;
    this.held = false; this.prop = 'book'; this.propAt = 0; this.hugging = false;
  }
  spot() { return this.goal; }
  go(spot, key, k, then) { this.goal = { ...spot, key, speedK: k }; this.sim.walkTo(this.e, this.goal, then); }
  home(k = WALK_K) { this.beat = null; this.go(GF.home, 'gf-home', k, () => { this.nextBeat = Math.max(this.nextBeat, performance.now() + rnd(14000, 26000)); }); }
  heart(x, z, y = 1.9) { if (!this.sim.reduce && this.sim.hearts.length < 5) { this.sim.hearts.push({ x, z, y, t0: performance.now() }); this.sim.dirty = true; } }
  heartBoth() { const O = this.sim.ents.get('owner'), e = this.e; this.heart((O.pos.x + e.pos.x) / 2, (O.pos.z + e.pos.z) / 2, 2.0); }
  atHome() { return !this.e.path && Math.hypot(this.e.pos.x - GF.home.x, this.e.pos.z - GF.home.z) < 0.3; }

  // The owner asks this when he starts back from the door: she comes to meet him and he stops for a hug on the way.
  hugFrom(fromDoor, t) {
    const sim = this.sim, R = sim.rest;
    if (!fromDoor || this.hugging || R.mode || R.pendingExit) return false;
    this.hugging = true; this.beat = null;
    this.go(GF.hugG, 'gf-hug', HURRY_K);
    return true;
  }

  start(kind, t) {
    this.seq++;
    if (kind === 'cheer') { this.beat = { kind, t0: t, dur: DUR.cheer, at: 'home' }; this.heartBoth(); return; }
    if (kind === 'gift') {
      const what = this.seq % 2 ? 'mug' : 'snack';
      this.beat = { kind, what, stage: 'fetch', t0: t, dur: 0 };
      this.go(GF.shelf, 'gf-shelf', WALK_K, () => { if (this.beat && this.beat.kind === 'gift') { this.e.hold = what; this.beat.stage = 'carry'; this.go(GF.side, 'gf-side', WALK_K, () => { if (this.beat && this.beat.kind === 'gift') this.arrive('give'); }); } });
      return;
    }
    this.beat = { kind, stage: 'walk', t0: t, dur: 0 };
    this.go(GF.side, 'gf-side', kind === 'ruffle' ? 1.1 : WALK_K, () => { if (this.beat && this.beat.kind === kind) this.arrive(kind); });
  }
  arrive(kind) {
    const t = performance.now();
    this.beat = { kind, stage: 'do', t0: t, dur: DUR[kind], what: this.e.hold };
    if (kind === 'five' || kind === 'lean' || kind === 'hands') this.heartBoth();
    this.sim.dirty = true;
  }
  // Pulled down to the seat and out of the beat at once; the door and the limit scenes always win.
  drop() { this.beat = null; if (this.e.hold === 'mug' || this.e.hold === 'snack') this.e.hold = null; }

  // Hand in hand: she keeps pace at his side. If that side is a wall or furniture she falls in just behind him.
  tether(O, t, dt) {
    const sim = this.sim, e = this.e, y = O.yaw, cy = Math.cos(y), sy = Math.sin(y);
    const lx = O.pos.x + cy * HAND, lz = O.pos.z - sy * HAND, rx = O.pos.x - cy * HAND, rz = O.pos.z + sy * HAND;
    const G = sim.L.grid, free = (x, z) => !G || !blocked(G, { x, z });
    let gx = lx, gz = lz; this.handSide = 'L';
    if (!free(lx, lz)) { if (free(rx, rz)) { gx = rx; gz = rz; this.handSide = 'R'; } else { gx = O.pos.x - sy * HAND; gz = O.pos.z - cy * HAND; this.handSide = null; } }
    const dx = gx - e.pos.x, dz = gz - e.pos.z, d = Math.hypot(dx, dz), step = SPEED * 1.6 * dt;
    if (d > 0.02) { const k = Math.min(1, step / d); e.pos.x += dx * k; e.pos.z += dz * k; }
    // She goes around him, never through him, when he turns.
    const ox = e.pos.x - O.pos.x, oz = e.pos.z - O.pos.z, od = Math.hypot(ox, oz) || 1;
    if (od < MIN_GAP) { const a = Math.atan2(ox, oz) + Math.PI / 2 * dt * 8; e.pos.x = O.pos.x + Math.sin(a) * MIN_GAP; e.pos.z = O.pos.z + Math.cos(a) * MIN_GAP; }
    e.yaw += angDiff(e.yaw, d > 0.2 ? Math.atan2(dx, dz) : y) * Math.min(1, dt * 10);
    e.zone = O.zone; e.heldWalk = !!(O.path && !(O.pauseUntil > t)) || d > 0.2;
    if (O.fadeT0 && !e.fadeT0) { e.fadeT0 = O.fadeT0; e.fadeDir = O.fadeDir; }
    sim.dirty = true;
  }

  // Returns true while a timed beat runs.
  tick(t) {
    const sim = this.sim, e = this.e, O = sim.ents.get('owner'), R = sim.rest, Gm = sim.gamer;
    const dt = Math.min(0.1, Math.max(0, (t - (this.lt || t)) / 1000)); this.lt = t;
    sim.hearts = sim.hearts.length ? sim.hearts.filter((h) => t - h.t0 < 2000) : sim.hearts;
    if (!O) return false;
    if (t - this.propAt > 45000) { this.propAt = t; this.prop = this.prop === 'book' ? 'sketch' : 'book'; }
    const away = R.mode === 'away' || R.pendingExit || O.away || O.boarding || O.stepOff;
    if (sim.reduce) {
      this.beat = null; this.held = false; this.hugging = false; e.hold = null; e.heldWalk = false;
      if (!R.mode && !R.pendingExit && !e.away && !this.atHome()) sim.teleport(e, this.goal = { ...GF.home, key: 'gf-home' });
      return false;
    }
    if (away) {
      this.drop(); this.hugging = false; e.bubble = null; this.nextBeat = t + 12000;
      e.data.activity = 'Out with him';
      if (O.away) { if (!e.away && !e.fadeT0) R.hide(e); e.heldWalk = false; this.held = false; return false; }
      if (e.away) { e.away = false; e.boarding = false; e.path = null; e.turn = null; e.goalKey = null; e.pos = { x: O.pos.x + 0.5, z: O.pos.z }; e.yaw = O.yaw; e.zone = O.zone; }
      const moving = O.path || O.stepOff || O.fadeT0 || O.inLine;
      if (moving || this.held) { this.held = true; e.path = null; e.turn = null; e.arrive = null; this.tether(O, t, dt); return false; }
      if (!e.path && Math.hypot(e.pos.x - GF.side.x, e.pos.z - GF.side.z) > 0.3) this.go(GF.side, 'gf-side', 1);
      return false;
    }
    if (R.mode === 'sleep') { this.drop(); this.hugging = false; this.held = false; e.bubble = null; e.heldWalk = false; this.nextBeat = t + 12000; e.data.activity = 'Napping'; this.goal = { ...GF.home, key: 'gf-home' }; return false; }
    if (this.held) {
      if (O.path && O.pos.x < OWNER_IN.x - 1.2) { this.tether(O, t, dt); return false; }
      this.held = false; e.heldWalk = false; this.home(1);
      return false;
    }
    if (e.wakeAt) return false;
    if (!this.goal) this.goal = { ...GF.home, key: 'gf-home' };
    if (!e.path && !this.beat && !this.hugging && !this.backAt && !this.atHome() && !e.turn) this.home(1);

    if (Gm.phase === 'notice' && Gm.alertAt !== this.seenAlert) {
      this.seenAlert = Gm.alertAt;
      e.bubble = { text: 'door!', kind: 'say', until: t + 1600 };
      this.pointUntil = t + 1400;
      if (this.beat) { const side = Math.hypot(e.pos.x - GF.side.x, e.pos.z - GF.side.z) < 0.4; this.pressed = side ? t : 0; this.drop(); if (!side) this.home(1.2); else this.backAt = t + 900; }
      this.nextBeat = t + rnd(8000, 14000);
    }
    if (this.backAt && t > this.backAt) { this.backAt = 0; this.home(1); }
    if (this.hugging) {
      e.data.activity = SAY.hug;
      const here = !e.path && Math.hypot(e.pos.x - GF.hugG.x, e.pos.z - GF.hugG.z) < 0.25;
      if (Gm.phase === 'hug' && here) { if (!this.hugT0) { this.hugT0 = t; this.heartBoth(); } }
      else if (Gm.phase !== 'back' && Gm.phase !== 'hug') { this.hugging = false; this.hugT0 = 0; this.home(1); }
      return !!this.hugT0;
    }
    const fx = Gm.fx;
    if (fx && fx.t0 !== this.seenFx && Gm.phase === 'play') {
      this.seenFx = fx.t0;
      if (!this.beat && !e.path) {
        if (fx.kind === 'pump' && this.atHome()) this.start('cheer', t);
        else if (fx.kind === 'shake' && Math.random() < 0.55) this.start('ruffle', t);
      }
    }
    const b = this.beat;
    if (b && b.dur && t - b.t0 > b.dur) {
      if (b.kind === 'cheer') this.beat = null;
      else { const held = b.kind === 'give'; this.drop(); if (held) { Gm.sipUntil = t + 3200; this.heart(O.pos.x, O.pos.z, 1.8); } this.home(); }
    }
    if (!this.beat && !e.path && Gm.phase === 'play' && t > this.nextBeat && this.atHome()) {
      if (!this.nextBeat) this.nextBeat = t + rnd(9000, 16000);
      else { const q = this.queue && this.queue.length ? this.queue : (this.queue = QUIET.slice().sort(() => Math.random() - 0.5)); this.start(q.pop(), t); }
    }
    if (t > this.nextHeart) {
      if (this.nextHeart && this.atHome() && Gm.phase === 'play' && !this.beat) this.heart(e.pos.x + 0.1, e.pos.z, 1.55);
      this.nextHeart = t + rnd(16000, 28000);
    }
    e.data.activity = this.beat ? SAY[this.beat.kind] || 'With him' : e.path ? SAY.walk : this.prop === 'book' ? 'Reading' : 'Sketching';
    return !!(this.beat && this.beat.dur) || t < this.pointUntil;
  }
}
