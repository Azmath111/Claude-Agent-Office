// The owner as a streamer: plays at the gaming PC; when an agent reaches the door he notices, pauses the game,
// rushes over, handles it, then hurries back and resumes. Any change of the queue retargets from where he is now.
import { OWNER_SPOT, OWNER_IN, ownerStand, GF } from './layout.js';

const NOTICE_MS = 450, PAUSE_MS = 450, RISE_MS = 350, BEAT_MS = 300, SIT_MS = 450;
export const HUG_MS = 1500;
export const RUSH_K = 1.8, BACK_K = 1.4;
const NEAR_DOOR = 3;
const SEATED = new Set(['play', 'notice', 'pause', 'sit']);
const LINES = ['One sec!', 'Mid-match!'];

export class Gamer {
  constructor(sim) { this.sim = sim; this.phase = 'play'; this.t0 = 0; this.fx = null; this.nextFx = 0; this.said = 0; this.alertAt = 0; }

  owner() { return this.sim.ents.get('owner'); }
  seated() { return SEATED.has(this.phase) || (this.phase === 'rest' && this.atSeat()); }
  atSeat() { const O = this.owner(); return !!O && !O.path && Math.hypot(O.pos.x - OWNER_SPOT.x, O.pos.z - OWNER_SPOT.z) < 0.3; }
  // Screen mode for the PC and the sign: play, paused, saver (session limit) or off (weekly limit, away).
  screen() {
    const R = this.sim.rest;
    if (R.mode === 'away' || (R.pendingExit && R.phase === 'gone')) return 'off';
    if (R.mode === 'sleep') return 'saver';
    return this.phase === 'play' || this.phase === 'notice' || this.phase === 'rest' ? 'play' : 'paused';
  }
  spot() {
    const door = this.phase === 'rise' || this.phase === 'rush' || this.phase === 'door' || this.phase === 'leave';
    if (this.hugNext) return { ...GF.hugO, key: 'owner-hug' };
    return door ? { ...OWNER_IN, key: 'owner-door' } : { ...OWNER_SPOT, key: 'owner-spot' };
  }
  // An agent waiting on the owner that is at the door or close to it.
  knock() {
    for (const e of this.sim.ents.values()) {
      if (e.kind !== 'live' || e.data.state !== 'owner' || e.ownerIdx < 0 || !this.sim.visible(e)) continue;
      const g = ownerStand(e.ownerIdx);
      if (Math.hypot(e.pos.x - g.x, e.pos.z - g.z) < NEAR_DOOR) return true;
    }
    return false;
  }
  set(p, t) { this.phase = p; this.t0 = t; this.sim.dirty = true; }
  go(O, door, t) {
    const sim = this.sim;
    if (door) {
      this.set('rush', t);
      if (!sim.reduce) { O.bubble = { text: LINES[this.said++ % LINES.length], kind: 'say', until: t + 1800 }; }
    } else {
      this.set('back', t);
      this.hugNext = !sim.reduce && sim.partner.hugFrom(this.wasDoor, t);
    }
    this.wasDoor = door;
    if (door) this.hugNext = false;
    sim.walkTo(O, { ...this.spot(), speedK: door ? RUSH_K : BACK_K });
    if (sim.reduce) this.set(door ? 'door' : 'play', t);
  }

  // Returns true while a timed beat runs, so the frame loop keeps rendering.
  tick(t) {
    const sim = this.sim, O = this.owner();
    if (!O) return false;
    const R = sim.rest;
    if (R.mode || R.pendingExit || O.away || O.boarding || O.stepOff || O.fadeT0 || O.wakeAt) {
      if (this.phase !== 'rest') { this.set('rest', t); O.speedK = 1; this.fx = null; this.hugNext = false; }
      return false;
    }
    if (this.phase === 'rest') {
      if (O.path) return false;
      this.wasDoor = false;
      if (this.atSeat()) { this.set('play', t); this.nextFx = t + 4000; }
      else this.go(O, false, t);
      return false;
    }
    const want = this.knock();
    const el = t - this.t0;
    switch (this.phase) {
      case 'play':
        if (want) {
          this.fx = null;
          if (sim.reduce) { this.go(O, true, t); break; }
          this.set('notice', t); this.alertAt = t;
          break;
        }
        if (sim.reduce) { this.fx = null; break; }
        if (!this.nextFx) this.nextFx = t + 5000 + Math.random() * 5000;
        if (this.fx && t - this.fx.t0 > 1400) this.fx = null;
        if (t > this.nextFx) { this.fx = { kind: Math.random() < 0.6 ? 'pump' : 'shake', t0: t }; this.nextFx = t + 7000 + Math.random() * 6000; }
        break;
      case 'notice': if (!want) this.set('play', t); else if (el > NOTICE_MS) this.set('pause', t); break;
      case 'pause': if (!want) this.set('play', t); else if (el > PAUSE_MS) this.set('rise', t); break;
      case 'rise': if (!want) this.set('sit', t); else if (el > RISE_MS) this.go(O, true, t); break;
      case 'rush': if (!want) this.go(O, false, t); else if (!O.path && !O.turn) this.set('door', t); break;
      case 'door': if (!want) this.set('leave', t); break;
      case 'leave': if (want) this.set('door', t); else if (el > BEAT_MS) this.go(O, false, t); break;
      case 'back': if (want) this.go(O, true, t); else if (!O.path && !O.turn) { if (this.hugNext) { this.hugNext = false; this.set('hug', t); } else this.set('sit', t); } break;
      case 'hug': if (want) this.go(O, true, t); else if (el > HUG_MS) this.go(O, false, t); break;
      case 'sit':
        if (want) { if (this.atSeat()) { this.set('notice', t); this.alertAt = t; } else this.go(O, true, t); }
        else if (el > SIT_MS) { this.set('play', t); this.nextFx = t + 3000; }
        break;
    }
    if (this.phase === 'door' || this.phase === 'leave' || this.phase === 'play') return false;
    return true;
  }
}
