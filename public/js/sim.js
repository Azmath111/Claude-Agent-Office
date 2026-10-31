import { blocked } from './grid.js';
import { computeLayout, route, pathOf, pointAt, ownerStand, extraSlots, standSlot, OWNER_SPOT } from './layout.js';
const WRAP_MS = 3500;
import { nameOf } from './personas.js';
import { CONF } from './config.js';
import { Pets } from './pets.js';
import { Acts } from './acts.js';
import { Rest } from './rest.js';
import { Gamer } from './gamer.js';
import { Partner } from './partner.js';

export const TONE = { amber: '#D98A1C', red: '#D23F33', green: '#2E9A55', blue: '#4A7DB0' };
export function toneOf(s) {
  if (s === 'permission' || s === 'owner') return 'amber';
  if (s === 'blocked' || s === 'error') return 'red';
  if (s === 'editing' || s === 'running') return 'green';
  if (s === 'delegating') return 'blue';
  return null;
}
const BLOCK_RULES = [
  ['database', /(^|[^a-z])(migrat\w*|prisma|db|database|rls|schema)([^a-z]|$)/i],
  ['calc', /(^|[^a-z])(calc[\w-]*|golden)([^a-z]|$)/i],
  ['server', /(^|[^a-z])(docker\w*|images?|deploy\w*|oci|terraform|upkeep|prune|backups?|restore|security|audit|codeql|dependabot|infra|vm)([^a-z]|$)/i],
  ['library', /(^|[^a-z])(docs?|documentation|dash-lint|links?|markdown)([^a-z]|$)/i],
  ['frontend', /(^|[^a-z])(web|next|e2e|playwright|a11y|frontend)([^a-z]|$)/i],
  ['backend', /(^|[^a-z])(api|backend)([^a-z]|$)/i],
];
export const blockOf = (text) => { for (const [b, re] of BLOCK_RULES) if (re.test(text || '')) return b; return ''; };
export const BLOCK_ZONE = { backend: 'd:product', frontend: 'd:product', database: 'd:platform', calc: 'd:platform', server: 'd:server', library: 'd:library', lab: 'lab' };
export const BLOCK_LABEL = { backend: 'Backend', frontend: 'Frontend', database: 'Database', calc: 'Calc', server: 'Server room', library: 'Library', lab: 'Test lab' };
export const WORKING = new Set(['reading', 'editing', 'running']);
export const STATE_LABEL = {
  lounge: 'Done', idle: 'Idle', reading: 'Reading', editing: 'Editing', running: 'Running a command',
  permission: 'Waiting for permission', owner: 'Waiting on you', present: 'At your desk', home: 'At home', delegating: 'Waiting on an agent', blocked: 'Blocked by a hook', error: 'Error',
};
const SPEED = 3.4, TURN_MS = 150;
const LEAVE_MS = 30_000, SUB_LEAVE_MS = 4000, EXIT_GAP_MS = 900, PRIMARY_SWITCH_MS = 120_000;
export const EXIT = { x: -20.5, z: 17.2, yaw: Math.PI, zone: 'entrance' };
const DISCOVER_MS = 5000, LATE_MS = 6000, HURRY_MS = 2500, SLACK_MS = 3000;
const angDiff = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
const yawTo = (from, to) => Math.atan2(to.x - from.x, to.z - from.z);

export class Sim {
  constructor() {
    this.ents = new Map();
    this.L = computeLayout([]);
    this.layoutAt = 0;
    this.data = null;
    this.reduce = false;
    this.braking = false;
    this.notes = [];
    this.deskItems = new Map();
    this.chairs = new Map();
    this.threads = [];
    this.fx = [];
    this.waitBrief = new Map();
    this.meets = new Set();
    this.meetings = 0;
    this.workflowAt = new Map();
    this.layoutGen = 0;
    this.dirty = true;
    this.skew = 0;
    this.primary = null;
    this.runs = new Map(); this.runZone = new Map();
    this.pets = new Pets(this);
    this.acts = new Acts(this);
    this.rest = new Rest(this);
    this.gamer = new Gamer(this);
    this.hearts = [];
    const o = this.makeEnt('owner', { id: 'owner', kind: 'owner', agentType: 'owner', state: 'present', recent: [], files: [] }, 'owner');
    o.pos = { x: OWNER_SPOT.x, z: OWNER_SPOT.z }; o.yaw = OWNER_SPOT.yaw; o.zone = 'owner'; o.placed = true;
    this.partner = new Partner(this);
  }
  now() { return Date.now() + this.skew; }
  // Office mood: either usage window at 90% or more (and no limit scene yet) makes the figures tired.
  usagePeak() { const u = this.usage, n = this.now(); if (!u || !u.s || !u.w) return 0; return Math.max(u.s.resetAt > n ? u.s.pct : 0, u.w.resetAt > n ? u.w.pct : 0); }
  get tired() { return this.usagePeak() >= 90 && !this.rest.mode && !(this.limitHit && this.limitHit.resetAt > this.now()); }

  relayout(dl, force) {
    const t = performance.now();
    const next = computeLayout(dl || []);
    if (next.key === this.L.key && !force) return false;
    if (!force && t - this.layoutAt < 120_000 && this.layoutAt) {
      const cur = new Set(this.L.zones.filter((z) => z.folder).map((z) => z.folder));
      const need = (this.data ? this.data.agents : []).some((a) => a.folder && WORKING.has(a.state) && !cur.has(a.folder) && dl.slice(0, 4).some((d) => d.id === a.folder));
      if (!need) return false;
    }
    next.grid = this.L.grid;
    this.L = next;
    this.layoutAt = t;
    this.layoutGen++;
    for (const e of this.ents.values()) { e.slot = null; e.seat = null; }
    return true;
  }

  onSnapshot(s, first) {
    this.skew = s.now - Date.now();
    this.data = s;
    this.braking = !!s.braking;
    this.limitHit = s.limits ? s.limits.hit || null : null;
    this.usage = s.limits ? s.limits.usage || null : null;
    const moved = this.relayout(s.districts, first);
    this.trackRuns(s.workflows || [], first);
    this.pendingCi = s.ci || null;
    const live = new Map(s.agents.map((a) => [a.id, a]));
    const types = new Set(s.agents.map((a) => (a.kind === 'main' ? 'main' : a.agentType)));
    for (const a of s.agents) {
      let e = this.ents.get(a.id);
      if (!e) {
        e = this.makeEnt(a.id, a, 'live');
        const pawn = this.ents.get('roster:' + a.agentType);
        if (pawn && !first && this.now() - (a.lastActivity || 0) < 60_000) { e.pos = { ...pawn.pos }; e.yaw = pawn.yaw; e.zone = pawn.zone; e.placed = true; }
      }
      const prev = e.data && e.data.state;
      e.data = a;
      if (prev && prev !== a.state) this.onState(e, prev, a.state);
      if (e.data.lastActivity && this.deskItems.size) this.clearSheets(e);
    }
    this.sessions(s.agents, first);
    this.skeletons(first);
    for (const [id, e] of this.ents) {
      if (e.kind === 'live' && !live.has(id)) this.ents.delete(id);
      if (e.kind === 'roster' && types.has(e.type)) this.ents.delete(id);
    }
    for (const r of s.roster || []) {
      if (types.has(r.name) || this.ents.has('roster:' + r.name)) continue;
      this.makeEnt('roster:' + r.name, { id: 'roster:' + r.name, kind: 'sub', agentType: r.name, state: 'lounge', roster: true, recent: [], files: [] }, 'roster');
    }
    this.trackCi(this.pendingCi, first);
    this.assign();
    this.rest.sync(first);
    for (const e of this.ents.values()) {
      const w = e.kind === 'live' && !this.rest.mode && !this.rest.pendingExit && this.waitBrief.get(e.data.spawnUid);
      if (w) { this.waitBrief.delete(e.data.spawnUid); if (!e.placed) this.teleport(e, this.desired(e)); this.childBrief(e, w); continue; }
      if (!e.placed || first || moved && this.reduce) this.teleport(e, this.desired(e));
      else this.retarget(e);
    }
    this.dirty = true;
  }

  // The orchestrator is the most recently active main session (sticky); every other main session is
  // a separate Claude session, labelled as one. A finished session or subagent leaves through the exit and walks back in if it resumes.
  sessions(agents, first) {
    const mains = agents.filter((a) => a.kind === 'main');
    const cur = mains.find((a) => a.id === this.primary);
    let best = null;
    for (const a of mains) if (!best || (a.state !== 'lounge') > (best.state !== 'lounge') || (a.state !== 'lounge') === (best.state !== 'lounge') && (a.lastActivity || 0) > (best.lastActivity || 0)) best = a;
    if (!cur || best && best !== cur && ((cur.state === 'lounge' && best.state !== 'lounge') || (best.lastActivity || 0) - (cur.lastActivity || 0) > PRIMARY_SWITCH_MS)) this.primary = best ? best.id : null;
    for (const a of agents) {
      const e = this.ents.get(a.id);
      if (!e || e.kind !== 'live') continue;
      if (a.kind === 'main') e.session = a.id !== this.primary;
      if (!this.leaver(e)) {
        if (e.gone) { e.gone = false; e.placed = true; }
        e.leaveAt = 0;
        continue;
      }
      if (e.gone || e.leaveAt) continue;
      if (first) { e.gone = true; e.pos = { x: EXIT.x, z: EXIT.z }; e.zone = EXIT.zone; e.placed = true; }
      else this.queueLeave(e, a.kind === 'sub' ? SUB_LEAVE_MS : LEAVE_MS);
    }
  }
  leaver(e) { return e.data.state === 'lounge' && (e.data.kind === 'sub' || e.session); }
  // Door arrivals are booked at least EXIT_GAP_MS apart, so a burst of leavers never meets at the exit.
  queueLeave(e, beat) {
    const now = performance.now(), eta = this.reduce ? 0 : this.eta(e, EXIT);
    const arrive = Math.max(now + beat + eta, (this.exitAt || 0) + EXIT_GAP_MS);
    this.exitAt = arrive;
    e.leaveAt = arrive - eta;
  }

  // A running workflow books the meeting room; a second concurrent run gets the breakout table. Briefs then meet at the hold table.
  trackRuns(list, first) {
    const now = performance.now();
    this.runs = this.runs || new Map();
    const seen = new Set();
    for (const r of list) {
      seen.add(r.id);
      const old = this.runs.get(r.id);
      const rec = old || { id: r.id, wrapUntil: 0, notes: 0 };
      const was = old && old.data.status;
      rec.data = r;
      if (was === 'running' && r.status !== 'running' && !first) { rec.wrapUntil = now + (this.reduce ? 0 : WRAP_MS); rec.wrapping = true; }
      this.runs.set(r.id, rec);
    }
    for (const id of this.runs.keys()) if (!seen.has(id)) this.runs.delete(id);
    this.layoutRuns();
  }
  layoutRuns() {
    const now = performance.now();
    const active = [...this.runs.values()].filter((r) => r.data.status === 'running' || now < r.wrapUntil).sort((a, b) => a.data.startedAt - b.data.startedAt);
    this.runZone = new Map();
    this.roomRun = null; this.breakoutRun = null;
    active.forEach((r, i) => { const z = i === 0 ? 'meeting' : 'breakout'; this.runZone.set(r.id, z); r.zone = z; if (i === 0) this.roomRun = r; else if (i === 1) this.breakoutRun = r; });
  }
  // Wrap-up: members stand and gather papers, then the presenter carries the summary to the orchestrator and everyone disperses.
  wrap(r, t) {
    const members = [...this.ents.values()].filter((e) => e.kind === 'live' && e.data.wf === r.id && this.visible(e));
    if (!r.wrapStarted) { r.wrapStarted = true; for (const e of members) if (!e.script && !e.path) e.gesture = { name: 'reshuffle', t0: t, dur: 1600 }; this.dirty = true; }
    if (t < r.wrapUntil) return;
    r.wrapping = false;
    this.layoutRuns();
    const presenter = members.find((e) => e.slot && e.slot.present) || members[0];
    this.assign();
    for (const e of this.ents.values()) this.retarget(e);
    const O = this.ents.get(r.data.from);
    if (presenter && O && O !== presenter) {
      this.run(presenter, [{ do: (e) => { e.hold = 'sheet'; } }, ...this.visit(presenter, O, (q) => this.visitSpot(q, 1), { gesture: 'place', bubble: r.data.summary || 'Workflow ' + r.data.name + ' finished', kind: 'report', ms: 1800 }, () => { this.addDesk(O, 'sheet'); this.thread(presenter, O, 'handback'); })]);
    }
    this.dirty = true;
  }
  // CI reactions. Running: idle figures gather at the CI board. Green: a short celebration. Red: an alert until the
  // next green, idle figures look busy, and only agents whose real work is about the failure become the fix team.
  trackCi(ci, first) {
    const st = ci ? ci.state : null, prev = this.ciState, now = performance.now();
    this.ciState = st; this.ci = ci;
    if (st === 'red') {
      this.alert = true;
      if (prev !== 'red' || String(ci.blocks) !== String(this.fireBlocks)) { if (prev !== 'red') this.fireAt = now; this.fireBlocks = (ci.blocks || []).slice(); this.fireZone = BLOCK_ZONE[this.fireBlocks[0]] || 'd:server'; }
      if (prev !== 'red' && !first) this.busyUntil = now + 20000;
      this.formFixTeam(first || prev === 'red');
    } else if (st === 'green') {
      if (prev && prev !== 'green' && !first) this.celebrateUntil = now + (this.reduce ? 0 : 10000);
      if (this.alert) this.clearFix();
      this.alert = false;
    } else if (st !== 'running' && this.alert) { this.clearFix(); this.alert = false; }
  }
  fixZoneFor(text) { return BLOCK_ZONE[blockOf(text)] || this.fireZone || 'd:server'; }
  formFixTeam(quiet) {
    const ci = this.ci || {}, job = [ci.failJob, ci.failStep, ci.name].filter(Boolean).join(' ');
    const GENERIC = /^(build|test|tests|check|checks|workflow|ubuntu|latest|apps?|workspace|npm|pnpm|yarn|node|src|run|step|job|main|development)$/;
    const words = String(ci.failJob || '').toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 3 && !GENERIC.test(w));
    const re = new RegExp('(^|[^a-z0-9])(ci|tests?|lint[a-z]*|failing|failure' + (words.length ? '|' + words.join('|') : '') + ')([^a-z0-9]|$)', 'i');
    const fixRe = /\b(fix\w*|build)\b/i, ctxRe = /\b(ci|tests?|lint|fail\w*|pipeline|build)\b/i;
    const zone = this.fireZone || this.fixZoneFor(job);
    let n = 0;
    for (const e of this.ents.values()) {
      if (e.kind !== 'live' || e.fixZone || !(WORKING.has(e.data.state) || e.data.state === 'delegating') || e.data.kind === 'main') continue;
      const d = e.data, text = [d.description, d.activity, d.wfName].join(' ');
      if (!re.test(text) && !(fixRe.test(text) && ctxRe.test(text.replace(fixRe, '')))) continue;
      e.fixZone = BLOCK_ZONE[blockOf(text)] || zone;
      if (quiet || this.reduce) continue;
      const seat = this.roomRun ? this.L.hold[n % 2] : this.L.meeting[(n * 3) % 8];
      n++;
      this.run(e, [{ go: () => seat }, { gesture: 'huddle', bubble: 'Looking into ' + (ci.failJob || ci.name || 'the CI failure'), kind: 'help', ms: 3200 }, { do: (x) => { x.hold = 'toolbox'; x.afterArrive = () => { if (x.hold === 'toolbox') x.hold = null; }; } }]);
    }
    this.fixTeam = [...this.ents.values()].filter((e) => e.fixZone).map((e) => e.id);
  }
  clearFix() {
    for (const e of this.ents.values()) if (e.fixZone) { e.fixZone = null; if (e.hold === 'toolbox') e.hold = null; }
    this.fixTeam = [];
  }
  // Long idle (session still live, no tool activity) turns a figure into a slumped skeleton; any real work revives it.
  skeletons(first) {
    const q = Number(new URLSearchParams(location.search).get('skeleton'));
    const limit = (q > 0 ? q : 20) * 60_000, now = this.now();
    for (const e of this.ents.values()) {
      if (e.kind !== 'live') continue;
      const d = e.data, idle = (d.state === 'idle' || d.state === 'lounge') && !d.handback && !e.session && !e.leaveAt && !e.gone && d.kind !== 'sub';
      const want = idle && !this.rest.mode && now - Math.max(d.lastActivity || now, this.rest.wokeAt ? this.now() - (performance.now() - this.rest.wokeAt) : 0) > limit;
      if (want && !e.skel) { e.skel = true; e.skelAt = performance.now(); if (this.acts) this.acts.end(e); }
      else if (!want && e.skel) { e.skel = false; e.reviveAt = performance.now(); if (!first && !this.reduce) this.pause(e, 2600); }
    }
  }
  meetSeats() { return this.roomRun ? [this.L.hold[0], this.L.hold[1]] : [this.L.meeting[0], this.L.meeting[4]]; }
  runOf(e) { return e && e.data.wf && this.runs && this.runs.get(e.data.wf); }

  makeEnt(id, a, kind) {
    const e = { id, kind, type: a.kind === 'main' ? 'main' : a.agentType, data: a, pos: { x: 0, z: 0 }, yaw: 0, zone: 'lounge', path: null, pd: 0, turn: null, script: null, si: 0, gesture: null, hold: null, bubble: null, placed: false, slot: null, seat: null, born: performance.now() };
    this.ents.set(id, e);
    return e;
  }

  assign() {
    const L = this.L;
    const usedSeat = new Set(), used = new Map();
    const all = [...this.ents.values()];
    const deskZone = (e) => {
      const st = e.data.state;
      const run = e.data.wf && this.runZone.get(e.data.wf);
      if (run && e.kind === 'live') return run;
      if (e.fixZone && this.alert && e.kind === 'live' && st !== 'lounge') return e.fixZone;
      if (e.kind === 'roster' || st === 'lounge') return null;
      if (e.type === 'main') return 'center';
      if (CONF.lab.test(e.type)) return 'lab';
      const f = e.data.folder;
      return L.zoneFor(f);
    };
    const fixed = (e) => e.kind === 'owner' || e.kind === 'gf';
    for (const e of all) { e.wantZone = e.gone || fixed(e) ? null : deskZone(e); if (e.gone || fixed(e)) e.seat = null; }
    for (const e of all) if (e.slot && !e.slot.stand && e.wantZone === (e.slot.home || e.slot.zone)) { const k = e.slot.key; if (!used.has(k)) used.set(k, e); else e.slot = null; } else e.slot = null;
    const order = all.filter((e) => e.wantZone && !e.slot).sort((a, b) => (b.data.lastActivity || 0) - (a.data.lastActivity || 0));
    // Overflow stays in the agent's own section: a free desk, then a pulled-up chair with a side table at the section edge, then standing at the edge. Never the lounge, never hidden.
    const free = (zid, kind) => {
      const list = kind === 'x' ? extraSlots(L, zid) : L.desks.get(zid) || [];
      for (let j = 0; j < list.length; j++) if (!used.has(zid + kind + j)) return j;
      return -1;
    };
    const take = (e, zid, kind, j) => {
      const list = kind === 'x' ? extraSlots(L, zid) : L.desks.get(zid);
      e.slot = { zone: zid, i: j, ...list[j], key: zid + kind + j, home: e.wantZone }; used.set(e.slot.key, e);
    };
    const stands = new Map();
    this.overflow = new Map();
    for (const e of order) {
      const w = e.wantZone;
      let j = free(w, '#');
      if (j >= 0) { take(e, w, '#', j); continue; }
      j = free(w, 'x');
      if (j >= 0) { take(e, w, 'x', j); continue; }
      const n = stands.get(w) || 0; stands.set(w, n + 1);
      e.slot = { ...standSlot(L, w, n), i: n, key: w + 's' + n, home: w };
    }
    for (const e of all) if (e.slot && (e.slot.extra || e.slot.stand)) this.overflow.set(e.slot.zone, (this.overflow.get(e.slot.zone) || 0) + 1);
    for (const e of all) if (e.seat != null && !e.slot) usedSeat.add(e.seat);
    const lounge = all.filter((e) => !e.slot && !e.gone && !fixed(e)).sort((a, b) => (a.kind === 'roster') - (b.kind === 'roster') || (b.data.lastActivity || 0) - (a.data.lastActivity || 0));
    for (const e of lounge) {
      if (e.seat != null && e.seat < L.lounge.length) continue;
      let i = 0;
      while (usedSeat.has(i) && i < L.lounge.length) i++;
      if (i >= L.lounge.length) { const k = i - 70; L.lounge.push({ x: -26.8 + (k % 30) * 0.75, z: 8.6 + Math.floor(k / 30) * 0.7, yaw: Math.PI, act: 'chat', zone: 'entrance', exit: [{ x: -26.8 + (k % 30) * 0.75, z: 7.7 }] }); L._spots = null; }
      e.seat = i;
      usedSeat.add(i);
    }
    for (const e of all) if (e.slot) e.seat = null;
    let k = 0;
    for (const e of all) e.ownerIdx = e.data.state === 'owner' ? k++ : -1;
  }

  desired(e) {
    if (e.gone || e.away) return null;
    const rd = this.rest.desired(e);
    if (rd !== undefined) return rd;
    if (e.kind === 'owner') return this.gamer.spot();
    if (e.kind === 'gf') return this.partner.spot();
    const ad = this.acts.desired(e);
    if (ad) return ad;
    const st = e.data.state;
    if (st === 'owner') return { ...ownerStand(e.ownerIdx), key: 'owner' + e.ownerIdx };
    if (e.slot) return { x: e.slot.x, z: e.slot.z, yaw: e.slot.yaw, zone: e.slot.zone, key: e.slot.key + ':' + this.layoutGen };
    if (e.seat != null) { const s = this.L.lounge[e.seat]; return { ...s, key: 'seat' + e.seat + ':' + this.layoutGen }; }
    return null;
  }
  visible(e) { return !e.gone && !e.away && !!(e.kind === 'owner' || e.kind === 'gf' || e.slot || e.seat != null || e.data.state === 'owner' || e.script || e.path); }

  teleport(e, spot) {
    if (!spot) { e.placed = true; return; }
    e.pos = { x: spot.x, z: spot.z }; e.yaw = spot.yaw || 0; e.zone = spot.zone; e.goalKey = spot.key; e.path = null; e.turn = null; e.placed = true; e.speedK = 1;
  }
  fresh(e) { return e.kind === 'live' && this.now() - (e.data.lastActivity || 0) < 60_000; }
  retarget(e) {
    if (e.script || e.meetWait || this.rest.lock(e) || e.kind === 'owner' || e.kind === 'gf') return;
    const g = this.desired(e);
    if (!g || g.key === e.goalKey) return;
    if (this.fresh(e) || e.path) this.walkTo(e, g); else { this.teleport(e, g); this.dirty = true; }
  }
  walkTo(e, spot, then) {
    e.goalKey = spot.key || ('x' + spot.x + spot.z);
    e.arrive = then || null;
    e.goalYaw = spot.yaw;
    e.speedK = spot.speedK || 1;
    if (this.reduce) { e.pos = { x: spot.x, z: spot.z }; e.zone = spot.zone; e.yaw = spot.yaw ?? e.yaw; e.path = null; e.turn = null; this.dirty = true; if (then) then(); return; }
    const pts = route(this.L, e.pos, e.zone, spot, spot.zone);
    e.path = pathOf(pts.length > 1 ? pts : [e.pos, spot]);
    e.pd = 0;
    e.destZone = spot.zone;
    const p0 = pointAt(e.path, 0.01);
    const y = Math.hypot(p0.dx, p0.dz) > 1e-4 ? Math.atan2(p0.dx, p0.dz) : e.yaw;
    e.turn = { from: e.yaw, to: e.yaw + angDiff(e.yaw, y), t0: performance.now() };
    this.dirty = true;
  }

  onState(e, prev, next) {
    const t = toneOf(next);
    if (t === 'amber' || t === 'red') {
      if (e.meet && e.meet.phase === 'go') { e.meet.hurry = e.meet.hurry || performance.now() + HURRY_MS; return; }
      if (e.script) this.abort(e);
      e.gesture = null;
    }
    if (next === 'lounge' && e.hold === 'folder' && !e.meet) e.hold = null;
  }
  abort(e) { e.script = null; e.queue = null; e.hold = null; e.bubble = null; e.wait = null; if (e.chair) { this.chairs.delete(e.chair); e.chair = null; } }
  stop(e) {
    if (e.meet && e.meet.phase === 'go') this.cancelMeet(e.meet);
    else if (e.script) this.abort(e);
  }

  clearSheets(e) {
    if (!e.slot) return;
    const items = this.deskItems.get(e.slot.key);
    if (!items) return;
    const keep = items.filter((it) => !(it.kind === 'sheet' && e.data.lastActivity > it.at + 1500 && performance.now() - it.t > 2000));
    if (keep.length !== items.length) { this.deskItems.set(e.slot.key, keep); this.dirty = true; }
  }

  run(e, steps) {
    if (!e || this.rest.mode || this.rest.lock(e) || toneOf(e.data.state) === 'amber' || toneOf(e.data.state) === 'red') return false;
    if (e.script) e.queue = steps; else { e.script = steps; e.si = -1; this.next(e); }
    return true;
  }
  next(e) {
    e.si++;
    e.wait = null;
    const s = e.script && e.script[e.si];
    if (!s) {
      e.script = null; e.bubble = null;
      if (e.queue) { const q = e.queue; e.queue = null; return this.run(e, q); }
      const g = this.desired(e);
      if (g) this.walkTo(e, g);
      return;
    }
    if (s.when && !s.when()) return this.next(e);
    const script = e.script;
    if (s.do) s.do(e);
    if (e.script !== script) return;
    if (s.go) { const spot = typeof s.go === 'function' ? s.go() : s.go; if (!spot) return this.next(e); this.walkTo(e, { ...spot, key: 'script' + Math.random() }, () => { if (e.script === script) this.next(e); }); return; }
    if (s.face) { const f = typeof s.face === 'function' ? s.face() : s.face; if (f) e.goalYaw = yawTo(e.pos, f); e.turn = { from: e.yaw, to: e.yaw + angDiff(e.yaw, e.goalYaw), t0: performance.now() }; }
    const t = performance.now();
    const ms = (typeof s.ms === 'function' ? s.ms() : s.ms) || 0;
    const max = typeof s.max === 'function' ? s.max() : s.max || 20000;
    if (s.gesture) e.gesture = { name: s.gesture, t0: t, dur: ms || 1000 };
    if (s.bubble) e.bubble = { text: s.bubble, kind: s.kind || 'say', until: t + (ms || 2000) };
    e.wait = { until: t + ms, cond: s.until || null, max: t + Math.max(ms, max), end: s.end || null };
    this.dirty = true;
  }

  visitSpot(r, side = 1, dist = 0.95) {
    const ry = r.goalYaw ?? r.yaw;
    const rx = Math.cos(ry) * side, rz = -Math.sin(ry) * side;
    const fx = Math.sin(ry), fz = Math.cos(ry);
    const base = r.path ? r.path.pts[r.path.pts.length - 1] : r.pos;
    const p = { x: base.x + rx * dist + fx * 0.25, z: base.z + rz * dist + fz * 0.25, zone: r.destZone || r.zone };
    p.yaw = yawTo(p, base);
    return p;
  }
  behindSpot(r) {
    const ry = r.goalYaw ?? r.yaw;
    const base = r.pos;
    const p = { x: base.x - Math.sin(ry) * 1.0 + Math.cos(ry) * 0.4, z: base.z - Math.cos(ry) * 1.0 - Math.sin(ry) * 0.4, zone: r.zone };
    p.yaw = ry;
    return p;
  }
  deskOf(B) { return B.slot ? { pos: { x: B.slot.x, z: B.slot.z }, yaw: B.slot.yaw || 0, goalYaw: B.slot.yaw || 0, zone: B.slot.zone } : null; }
  atDesk(B) { return !!(B.slot && this.ents.get(B.id) === B && !B.path && !B.script && Math.hypot(B.pos.x - B.slot.x, B.pos.z - B.slot.z) < 0.3); }
  eta(e, spot) {
    if (this.reduce || !spot) return 0;
    const pts = route(this.L, e.pos, e.zone, spot, spot.zone);
    const p = pathOf(pts.length > 1 ? pts : [e.pos, spot]);
    return (p.L / (SPEED * (this.braking ? 0.5 : 1))) * 1000 + TURN_MS;
  }
  deskWait(B) {
    const g = this.desired(B);
    if (!B.slot || !g || g.zone !== B.slot.zone || Math.hypot(g.x - B.slot.x, g.z - B.slot.z) > 0.01) return 0;
    return Math.min(15_000, this.eta(B, g) + (B.script ? 4000 : 0) + 2000);
  }
  visit(A, B, spot, act, always) {
    if (!B.slot) return [{ do: () => { if (always) always(); A.hold = null; } }];
    return [
      { go: () => spot(this.deskOf(B)) },
      { face: () => B.slot, until: () => this.atDesk(B), max: () => this.deskWait(B) },
      { when: () => this.atDesk(B), face: () => B.pos, ...act },
      { do: () => { if (always) always(); A.hold = null; } },
    ];
  }
  thread(a, b, type) { if (a && b) this.threads.push({ a: a.id, b: b.id, type, t0: performance.now(), until: performance.now() + 10_000 }); }
  addDesk(e, kind, extra = {}) {
    if (!e || !e.slot) return;
    const list = this.deskItems.get(e.slot.key) || [];
    list.push({ kind, t: performance.now(), at: this.now(), ...extra });
    while (list.length > 4) list.shift();
    this.deskItems.set(e.slot.key, list);
  }

  onTalk(t) {
    if (this.now() - t.at > 60_000) return;
    const A = this.ents.get(t.from), B = t.to ? this.ents.get(t.to) : null;
    const text = t.text || '';
    switch (t.type) {
      case 'brief': return this.brief(t, A, B);
      case 'workflow':
        if (A) {
          const sid = A.data.sessionId;
          this.workflowAt.set(sid, this.now());
          this.run(A, [{ gesture: 'nod', bubble: 'Workflow ' + text, ms: 1800 }]);
        }
        return;
      case 'handback': {
        if (!A) return;
        const wr = this.runOf(A);
        if (wr && this.runZone.get(wr.id) === 'meeting') {
          const steps = [{ do: (e) => { e.hold = 'sheet'; } }, { go: () => this.L.board }, { face: () => ({ x: -12.4, z: 3.3 }), gesture: 'place', bubble: text, kind: 'report', ms: 1600, end: () => { A.hold = null; wr.notes++; this.dirty = true; } }];
          if (t.verdict) steps.push({ gesture: t.verdict === 'pass' ? 'nod' : 'thumbsDown', ms: 1300 });
          this.run(A, steps);
          return;
        }
        const steps = [{ do: (e) => { e.hold = 'sheet'; } }];
        if (B && B !== A) steps.push(...this.visit(A, B, (r) => this.visitSpot(r, 1), { gesture: 'place', bubble: text, kind: 'report', ms: 1600 }, () => { this.addDesk(B, 'sheet'); this.thread(A, B, 'handback'); }));
        else steps.push({ do: (e) => { e.hold = null; } });
        if (t.verdict) steps.push({ gesture: t.verdict === 'pass' ? 'thumbsUp' : 'thumbsDown', ms: 1200 });
        if (t.esc) steps.push({ do: (e) => { e.hold = 'card'; }, go: () => ownerStand(3) }, { face: () => ({ x: 12, z: 30 }), bubble: text, kind: 'amber', ms: 6000, end: () => { A.hold = null; } });
        A.forceLounge = true;
        this.run(A, steps);
        return;
      }
      case 'question': case 'note': case 'reply': {
        if (!A || !B || A === B) return;
        const card = t.type !== 'note';
        this.run(A, [{ do: (e) => { if (card) e.hold = 'card'; } }, ...this.visit(A, B, (r) => this.visitSpot(r, 1), { gesture: t.type === 'reply' ? 'nod' : 'ask', bubble: text, kind: t.type, ms: 2000 }, () => this.thread(A, B, t.type))]);
        return;
      }
      case 'help': {
        if (!A || !B || A === B) return;
        this.run(A, this.visit(A, B, (r) => { const p = this.visitSpot(r, -1, 1.15); p.yaw = r.yaw; return p; }, { face: null, do: () => { if (B.slot) { A.chair = B.slot.key; this.chairs.set(A.chair, A.id); } }, gesture: 'sitSide', bubble: text, kind: 'help', ms: 8000, end: () => { if (A.chair) this.chairs.delete(A.chair); A.chair = null; } }, () => this.thread(A, B, 'help')));
        return;
      }
      case 'review': {
        if (!A || !B || A === B) return;
        const pass = t.verdict === 'pass';
        this.run(A, [{ do: (e) => { e.hold = 'clipboard'; } }, ...this.visit(A, B, (r) => this.behindSpot(r), { gesture: pass ? 'thumbsUp' : 'thumbsDown', bubble: text, kind: pass ? 'pass' : 'findings', ms: 2000 }, () => { if (!pass) this.addDesk(B, 'sticky'); this.thread(A, B, 'review'); })]);
        return;
      }
      case 'instruction': {
        const O = this.ents.get('owner');
        if (!O || !B) return;
        O.gesture = { name: 'ask', t0: performance.now(), dur: 2600 };
        O.bubble = { text, kind: 'instruction', until: performance.now() + 3200 };
        O.hold = 'tablet'; setTimeout(() => { if (O.hold === 'tablet') O.hold = null; }, 2600);
        this.thread(O, B, 'instruction');
        this.run(B, [{ ms: 1500 }, { gesture: 'nod', ms: 1200 }]);
        this.dirty = true;
        return;
      }
      case 'answer': {
        const O = this.ents.get('owner');
        if (!O || !B) return;
        const yes = t.permit || /\b(yes|approve|approved|ok|okay|go ahead|proceed|allow|sure|do it|ship)\b/i.test(text);
        O.gesture = { name: yes ? 'thumbsUp' : 'give', t0: performance.now(), dur: 1800 };
        O.bubble = { text: t.permit ? 'Approved' : text, kind: 'answer', until: performance.now() + 2600 };
        this.thread(O, B, 'answer');
        this.dirty = true;
        return;
      }
      case 'finding':
        this.notes.push({ rid: t.rid || '', text, t: performance.now(), at: t.at, moveTo: null });
        while (this.notes.length > 12) this.notes.shift();
        this.dirty = true;
        return;
    }
  }

  brief(t, O, C) {
    const m = { t, O, C: null, cAt: 0, phase: 'wait', given: false, cIn: false, hurry: 0, ids: t.findings && t.findings.length || t.help ? t.findings || [] : null };
    this.meets.add(m);
    if (!O || !this.run(O, this.briefSteps(m))) m.phase = 'skip';
    C = C || [...this.ents.values()].find((e) => e.kind === 'live' && e.data.spawnUid === t.uid);
    if (C) this.childBrief(C, m);
    else { this.waitBrief.set(t.uid, m); setTimeout(() => { if (this.waitBrief.get(t.uid) === m) this.waitBrief.delete(t.uid); }, 20_000); }
    if (m.phase === 'skip' && !m.C) this.meets.delete(m);
  }
  briefSteps(m) {
    const go = () => m.phase === 'go', seatO = () => this.meetSeats()[0], seatC = () => this.meetSeats()[1];
    return [
      { do: (e) => { e.hold = 'folder'; }, until: () => !!m.C, max: DISCOVER_MS },
      { do: () => this.decide(m) },
      { when: go, ms: () => m.delayO },
      { when: go, go: seatO },
      { when: go, face: seatC, until: () => m.cIn || !go() || (performance.now() > m.cEta + SLACK_MS && !(m.C && m.C.path)), max: () => Math.max(0, m.cEta - performance.now()) * 1.3 + SLACK_MS + 9000 },
      { when: () => go() && m.cIn, gesture: 'give', bubble: m.t.text, kind: 'brief', ms: 1600, end: () => this.handOver(m) },
      { do: (e) => { if (go()) this.cancelMeet(m); else if (!m.given) e.hold = null; } },
    ];
  }
  decide(m) {
    const { O, C } = m;
    O.hold = null;
    if (m.phase !== 'wait') return;
    if (!C) { m.phase = 'skip'; this.meets.delete(m); return; }
    const tn = toneOf(C.data.state);
    if (performance.now() - m.cAt > LATE_MS || C.script || tn === 'amber' || tn === 'red' || this.ents.get(C.id) !== C) return this.toDesk(C, m);
    const [seatO, seatC] = this.meetSeats();
    C.meetWait = false;
    const eO = this.eta(O, seatO), eC = this.eta(C, seatC) * 1.15 + 400, T = Math.max(eO, eC), now = performance.now();
    m.delayO = T - eO; m.delayC = T - eC; m.cEta = now + T; m.oEta = now + T;
    m.phase = 'go'; O.hold = 'folder'; O.meet = C.meet = m;
    this.run(C, [
      { ms: m.delayC },
      { go: () => seatC },
      { do: () => { m.cIn = true; }, face: () => seatO, until: () => m.given || m.phase !== 'go', max: () => Math.max(0, m.oEta - performance.now()) + 1600 + SLACK_MS },
      { do: () => { if (m.phase === 'go') this.cancelMeet(m); } },
    ]);
  }
  handOver(m) {
    const { O, C } = m;
    m.given = true; m.phase = 'done'; this.meets.delete(m);
    O.hold = null; O.meet = null; C.meet = null;
    C.hold = 'folder';
    this.thread(O, C, 'brief');
    C.afterArrive = () => this.landFolder(C, m);
  }
  cancelMeet(m) {
    if (m.phase !== 'go') return;
    m.phase = 'skip';
    for (const p of [m.O, m.C]) { p.meet = null; this.abort(p); this.retarget(p); }
    this.toDesk(m.C, m);
  }
  toDesk(C, m) {
    if (m.phase !== 'done') m.phase = 'skip';
    this.meets.delete(m);
    if (this.ents.get(C.id) !== C) return;
    if (C.meetWait) { C.meetWait = false; this.retarget(C); }
    C.hold = 'folder';
    C.afterArrive = () => this.landFolder(C, m);
  }
  landFolder(C, m) {
    if (C.hold !== 'folder') return;
    C.hold = null;
    this.addDesk(C, 'folder');
    if (m.O && m.phase !== 'done') this.thread(m.O, C, 'brief');
    if (m.ids) {
      for (const n of this.notes.filter((n) => !n.moveTo && (m.ids.length ? m.ids.includes(n.rid) : true)).slice(0, 4)) n.moveTo = { id: C.id, t: performance.now() };
      m.ids = null;
    }
  }
  // A child that joins while its brief is pending holds still where it spawned, so it walks to the meeting seat
  // and never starts a desk walk first.
  childBrief(C, m) {
    this.waitBrief.delete(m.t.uid);
    m.C = C; m.cAt = performance.now();
    if (m.phase === 'wait' && !this.rest.mode && !this.rest.pendingExit && (!this.acts || this.acts.clearAt(C.pos, C))) { C.meetWait = true; if (C.path && !C.script) { C.path = null; C.turn = null; C.arrive = null; } }
    if (m.phase !== 'wait') this.toDesk(C, m);
  }
  tickMeets(now) {
    for (const m of this.meets) {
      const gone = (p) => p && this.ents.get(p.id) !== p;
      if (m.phase === 'go' && (m.hurry && now > m.hurry || gone(m.O) || gone(m.C))) { this.cancelMeet(m); continue; }
      if (m.phase === 'wait' && m.C && now - m.cAt > LATE_MS) this.toDesk(m.C, m);
    }
  }

  onFx(f) {
    const e = this.ents.get(f.id);
    if (!e) return;
    const t = performance.now();
    if (f.type === 'interrupt') { this.stop(e); e.gesture = { name: 'flinch', t0: t, dur: 450 }; this.retarget(e); }
    else if (f.type === 'compact') e.gesture = { name: 'reshuffle', t0: t, dur: 1200 };
    else if (f.type === 'test_pass' || f.type === 'test_fail') this.fx.push({ kind: f.type === 'test_pass' ? 'tick' : 'cross', id: e.id, t0: t, dur: 600 });
    this.dirty = true;
  }

  update(dt, tNow) {
    let moving = false;
    const speed = SPEED * (this.braking ? 0.5 : 1);
    let offMove = false;
    for (const e of this.ents.values()) {
      // Off-duty walkers (idle life, roster) run at the ambient rate; only on-duty movement asks for the full frame rate.
      const off = !e.script && this.acts.eligible(e);
      if (e.turn) {
        const k = Math.min(1, (tNow - e.turn.t0) / TURN_MS);
        e.yaw = e.turn.from + (e.turn.to - e.turn.from) * (1 - Math.pow(1 - k, 3));
        if (off) offMove = true; else moving = true;
        if (k >= 1) e.turn = null;
      } else if (e.path) {
        if (e.pauseUntil > tNow) continue;
        const wait = this.yieldFor(e, dt);
        e.pd = Math.min(e.path.L, e.pd + speed * (e.speedK || 1) * dt * (wait ? 0.25 : 1));
        const p = pointAt(e.path, e.pd);
        const ln = Math.hypot(p.dx, p.dz) || 1, sx = -p.dz / ln, sz = p.dx / ln;
        let ox = p.x + sx * e.side, oz = p.z + sz * e.side;
        if (this.L.grid && blocked(this.L.grid, { x: ox, z: oz }) && !blocked(this.L.grid, p)) { e.side *= 0.5; ox = p.x; oz = p.z; }
        e.pos.x = ox; e.pos.z = oz;
        if (Math.hypot(p.dx, p.dz) > 1e-4) e.yaw += angDiff(e.yaw, Math.atan2(p.dx, p.dz)) * Math.min(1, dt * 14);
        if (off) offMove = true; else moving = true;
        if (e.pd >= e.path.L - 1e-3) {
          e.path = null; e.zone = e.destZone;
          if (e.goalYaw != null) e.turn = { from: e.yaw, to: e.yaw + angDiff(e.yaw, e.goalYaw), t0: tNow };
          const cb = e.arrive; e.arrive = null;
          if (!e.script && e.afterArrive) { const f = e.afterArrive; e.afterArrive = null; f(); }
          if (cb) cb();
        }
      }
      if (e.gesture && tNow - e.gesture.t0 >= e.gesture.dur) { e.gesture = null; if (!e.script) this.retarget(e); }
      if (e.gesture) { if (off) offMove = true; else moving = true; }
      if (e.wait && !e.path) {
        const w = e.wait;
        const done = tNow >= w.until && (!w.cond || w.cond() || tNow >= w.max);
        if (done) { if (w.end) w.end(); this.next(e); }
      }
      if (e.bubble && tNow > e.bubble.until) { e.bubble = null; this.dirty = true; }
      if (!e.script && !e.path && !e.turn && !e.gesture && e.afterArrive) { const f = e.afterArrive; e.afterArrive = null; f(); }
    }
    if (this.meets.size) this.tickMeets(tNow);
    this.pets.update(dt, tNow);
    for (const r of this.runs.values()) if (r.wrapping) this.wrap(r, tNow);
    for (const e of this.ents.values()) if (e.leaveAt && tNow > e.leaveAt && !e.script && !e.path) this.leave(e);
    if (this.rest.tick(tNow)) moving = true;
    if (this.gamer.tick(tNow)) moving = true;
    if (this.partner.tick(tNow)) moving = true;
    this.acts.tick(tNow);
    this.fx = this.fx.filter((f) => tNow - f.t0 < f.dur);
    if (this.fx.length) moving = true;
    const nThreads = this.threads.length;
    this.threads = this.threads.filter((th) => tNow < th.until);
    if (nThreads !== this.threads.length) this.dirty = true;
    for (const n of this.notes) if (n.moveTo && tNow - n.moveTo.t < 1200) moving = true;
    if (moving || offMove) this.dirty = true;
    this.offMove = offMove;
    return moving;
  }

  // Local avoidance: a walker that has someone just ahead slows and sidesteps to its right, then eases back onto the path.
  yieldFor(e, dt) {
    if (e.side == null) e.side = 0;
    const p = pointAt(e.path, e.pd), ln = Math.hypot(p.dx, p.dz) || 1, fx = p.dx / ln, fz = p.dz / ln;
    let hit = false;
    for (const o of this.ents.values()) {
      if (o === e || !this.visible(o)) continue;
      const dx = o.pos.x - e.pos.x, dz = o.pos.z - e.pos.z, ahead = dx * fx + dz * fz;
      if (ahead > 0.05 && ahead < 0.9 && Math.abs(dx * -fz + dz * fx - e.side) < 0.45) { hit = true; break; }
    }
    if (!hit) for (const o of this.pets.list) { const dx = o.pos.x - e.pos.x, dz = o.pos.z - e.pos.z, ahead = dx * fx + dz * fz; if (ahead > 0.05 && ahead < 0.7 && Math.abs(dx * -fz + dz * fx - e.side) < 0.35) { hit = true; break; } }
    const near = e.pd < 0.6 || e.path.L - e.pd < 0.6;
    const goal = hit && !near ? -0.5 : 0;
    e.side += (goal - e.side) * Math.min(1, dt * 5);
    return hit && Math.abs(e.side) < 0.3;
  }

  // A click greeting pauses an off-duty figure in place; its activity clock is extended so nothing loses time.
  pause(e, ms) {
    const now = performance.now();
    e.pauseUntil = now + ms;
    if (e.act && e.act.until) e.act.until += ms;
    if (e.turn) e.turn.t0 += ms;
    if (e.gesture) e.gesture.t0 += ms;
  }

  // Departure re-checks the door booking with the real ETA, so leavers reach the exit at least EXIT_GAP_MS apart.
  leave(e) {
    const now = performance.now(), eta = this.reduce ? 0 : this.eta(e, EXIT);
    if (!this.reduce && now + eta < (this.doorAt || 0) + EXIT_GAP_MS) { e.leaveAt = (this.doorAt || 0) + EXIT_GAP_MS - eta; return; }
    this.doorAt = now + eta;
    e.leaveAt = 0;
    const done = () => { if (!this.leaver(e)) return; e.gone = true; e.seat = null; e.hold = null; this.dirty = true; };
    if (!this.run(e, [{ go: () => EXIT }, { do: done }])) done();
  }

  attention() {
    const out = [];
    for (const e of this.ents.values()) {
      if (e.kind !== 'live') continue;
      const tn = toneOf(e.data.state);
      if (tn === 'amber' || tn === 'red') out.push(e);
    }
    return out.sort((a, b) => (toneOf(a.data.state) === 'amber' ? 0 : 1) - (toneOf(b.data.state) === 'amber' ? 0 : 1));
  }
  label(e) { return nameOf(e.data); }
}
