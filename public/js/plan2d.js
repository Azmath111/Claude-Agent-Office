import { PL, SITE, OWNER_DOOR, OWNER_SPOT, GAMER, CI_TOWER, LAB_WALL, GYM, GYM_POS, GF } from './layout.js';
import { TONE, toneOf, WORKING } from './sim.js';

const FONT = 'Geist, system-ui, sans-serif';
const ease = (k) => 1 - Math.pow(1 - k, 3);

export class Plan2D {
  constructor(canvas, sim) {
    this.c = canvas; this.g = canvas.getContext('2d'); this.sim = sim;
    this.view = { cx: 0, cy: 0, s: 8 }; this.goal = null; this.need = true; this.renders = 0; this.pad = { top: 0, bottom: 0, right: 0 };
    this.reduce = false;
  }
  get portrait() { return this.vh > this.vw * 1.1; }
  toPlan(x, z) { return this.portrait ? { u: -z, v: x } : { u: x, v: z }; }
  toScreen(x, z) {
    const p = this.toPlan(x, z), V = this.view;
    return { x: (p.u - V.cx) * V.s + this.vw / 2, y: (p.v - V.cy) * V.s + this.vh / 2 };
  }
  resize(w, h) {
    this.vw = w; this.vh = h;
    const dpr = Math.min(2, devicePixelRatio || 1);
    this.c.width = Math.round(w * dpr); this.c.height = Math.round(h * dpr);
    this.g.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.need = true;
  }
  viewFor(kind, ents) {
    const pts = [];
    if (kind === 'overview') pts.push([SITE.x0, SITE.z0], [SITE.x1, SITE.z1]);
    else for (const e of ents) pts.push([e.pos.x - (kind === 'agent' ? 5 : 3), e.pos.z - (kind === 'agent' ? 5 : 3)], [e.pos.x + (kind === 'agent' ? 5 : 3), e.pos.z + (kind === 'agent' ? 5 : 3)]);
    if (!pts.length) pts.push([OWNER_DOOR.x - 6, OWNER_DOOR.z - 6], [OWNER_DOOR.x + 6, OWNER_DOOR.z + 2]);
    const pp = pts.map(([x, z]) => this.toPlan(x, z));
    const u0 = Math.min(...pp.map((p) => p.u)), u1 = Math.max(...pp.map((p) => p.u)), v0 = Math.min(...pp.map((p) => p.v)), v1 = Math.max(...pp.map((p) => p.v));
    const W = this.vw - 16 - (this.pad.right || 0), H = this.vh - this.pad.top - this.pad.bottom - 16;
    const s = Math.min(W / (u1 - u0 || 1), H / (v1 - v0 || 1), 26);
    const cx = (u0 + u1) / 2 + (this.pad.right || 0) / 2 / s, cy = (v0 + v1) / 2 - (this.pad.top - this.pad.bottom) / 2 / s;
    return { cx, cy, s };
  }
  flyTo(v) { this.goal = { ...v, t0: performance.now(), from: { ...this.view } }; if (this.reduce) { this.view = { cx: v.cx, cy: v.cy, s: v.s }; this.goal = null; } this.need = true; }
  stepCam() {
    if (!this.goal) return false;
    const k = Math.min(1, (performance.now() - this.goal.t0) / 420), e = ease(k), f = this.goal.from;
    this.view = { cx: f.cx + (this.goal.cx - f.cx) * e, cy: f.cy + (this.goal.cy - f.cy) * e, s: f.s + (this.goal.s - f.s) * e };
    if (k >= 1) this.goal = null;
    return true;
  }
  obstacles() { return this.labelRects || []; }
  figRect(e) { const p = this.toScreen(e.pos.x, e.pos.z), r = Math.max(5.5, 0.48 * this.view.s) * (e.seat != null && !e.slot ? 0.72 : 1) + 3; return { x: p.x - r, y: p.y - r, w: 2 * r, h: 2 * r }; }
  project(e) { const p = this.toScreen(e.pos.x, e.pos.z); return { x: p.x, y: p.y - Math.max(7, 0.5 * this.view.s) - 2 }; }
  pick(cx, cy) {
    const r = this.c.getBoundingClientRect();
    const x = cx - r.left, y = cy - r.top;
    let best = null, bd = 22;
    for (const e of this.sim.ents.values()) {
      if (!this.sim.visible(e)) continue;
      const p = this.toScreen(e.pos.x, e.pos.z), d = Math.hypot(p.x - x, p.y - y);
      if (d < bd) { bd = d; best = e.id; }
    }
    return best;
  }
  rect(x0, z0, x1, z1) {
    const a = this.toScreen(x0, z0), b = this.toScreen(x1, z1);
    return [Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y)];
  }
  sync(t) {
    let amb = 0;
    for (const th of this.sim.threads) amb = Math.max(amb, 1);
    if (this.sim.pets.walking) amb = Math.max(amb, 8);
    return this.reduce ? 0 : amb;
  }
  render(t) {
    const g = this.g, sim = this.sim, L = sim.L, S = this.view.s;
    g.clearRect(0, 0, this.vw, this.vh);
    g.fillStyle = '#E9E5DC'; g.fillRect(0, 0, this.vw, this.vh);
    g.fillStyle = '#F1EEE7'; g.strokeStyle = '#CDB891'; g.lineWidth = 2;
    g.beginPath(); g.rect(...this.rect(PL.x0, PL.z0, PL.x1, PL.z1)); g.fill(); g.stroke();
    const work = new Set();
    for (const e of sim.ents.values()) if (e.kind === 'live' && e.slot && WORKING.has(e.data.state)) work.add(e.slot.zone);
    const labels = [];
    this.labelRects = [];
    for (const z of L.zones) {
      const r = this.rect(z.x0, z.z0, z.x1, z.z1);
      g.fillStyle = work.has(z.id) ? '#F7EBD0' : z.open ? 'rgba(0,0,0,0)' : '#ECE7DC';
      g.fillRect(...r);
      if (!z.open) { g.strokeStyle = '#C9B48C'; g.lineWidth = Math.max(1.5, S * 0.14); g.strokeRect(...r); }
      labels.push({ z, r });
    }
    const obs = [...sim.ents.values()].filter((e) => sim.visible(e)).map((e) => this.figRect(e));
    g.fillStyle = '#D8C29C';
    for (const [zid, list] of L.desks) if (!L.rooms.has(zid)) for (const d of list) {
      const p = this.toScreen(d.desk.x, d.desk.z), w = Math.max(5, 1.8 * S * 0.55), h = Math.max(3, 0.8 * S * 0.55);
      const rr = this.portrait ? [p.x - h / 2, p.y - w / 2, h, w] : [p.x - w / 2, p.y - h / 2, w, h];
      g.fillRect(...rr); obs.push({ x: rr[0], y: rr[1], w: rr[2], h: rr[3] });
    }
    {
      const w0 = this.toScreen(GAMER.wall.x0, GAMER.wall.z), w1 = this.toScreen(GAMER.wall.x1, GAMER.wall.z);
      g.strokeStyle = '#2B2D33'; g.lineWidth = Math.max(2, S * 0.12); g.beginPath(); g.moveTo(w0.x, w0.y); g.lineTo(w1.x, w1.y); g.stroke();
      const a = this.toScreen(GAMER.desk.x - 0.95, GAMER.desk.z - 0.37), b = this.toScreen(GAMER.desk.x + 0.95, GAMER.desk.z + 0.37);
      const r = [Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y)];
      g.fillStyle = '#24262C'; g.fillRect(...r); obs.push({ x: r[0], y: r[1], w: r[2], h: r[3] });
      const m0 = this.toScreen(GAMER.desk.x - 0.4, GAMER.desk.z - 0.2), m1 = this.toScreen(GAMER.desk.x + 0.4, GAMER.desk.z - 0.2);
      g.strokeStyle = '#8C6FD1'; g.lineWidth = Math.max(1.5, S * 0.08); g.beginPath(); g.moveTo(m0.x, m0.y); g.lineTo(m1.x, m1.y); g.stroke();
    }
    {
      const mark = (x, z, w, d, col) => { const r = this.rect(x - w / 2, z - d / 2, x + w / 2, z + d / 2); g.fillStyle = col; g.fillRect(...r); obs.push({ x: r[0], y: r[1], w: r[2], h: r[3] }); };
      const door = this.rect(GYM.x0 - 0.1, GYM.doorZ - GYM.doorW / 2, GYM.x0 + 0.1, GYM.doorZ + GYM.doorW / 2);
      g.fillStyle = '#F1EEE7'; g.fillRect(door[0] - 2, door[1], door[2] + 4, door[3]);
      for (const [x, z] of GYM_POS.run) mark(x, z, 1.9, 0.84, '#8E939B');
      for (const [x, z] of GYM_POS.row) mark(x + 0.3, z, 2.4, 0.3, '#8E939B');
      for (const [x, z] of GYM_POS.bench) mark(x - 0.28, z, 1.25, 0.34, '#8E939B');
      for (const [i, [x, z]] of GYM_POS.yoga.entries()) mark(x, z, 0.76, 1.9, ['#A9C8C5', '#D2BCCF', '#E8CFA8'][i]);
      for (const [i, [x, z]] of GYM_POS.pushup.entries()) mark(x, z, 1.9, 0.76, ['#D2BCCF', '#E8CFA8'][i]);
      mark(30.5, 1.86, 3.5, 0.36, '#8E939B'); mark(32.3, 12.9, 1.8, 0.08, '#6E737B'); mark(GYM.cooler.x, GYM.cooler.z, 0.36, 0.36, '#A8D4EA'); mark(GYM.x1 - 0.2, (GYM.z0 + GYM.z1) / 2, 0.08, GYM.z1 - GYM.z0 - 0.6, '#BCD3DD');
      mark(GF.bag.x, GF.bag.z + 0.05, 0.95, 0.95, '#D98FA8');
    }
    const od = this.toScreen(OWNER_SPOT.x, OWNER_SPOT.z), cp = this.toScreen(CI_TOWER.x, CI_TOWER.z);
    g.font = `600 12px ${FONT}`;
    for (const [p, s] of [[od, 'You'], [cp, 'CI']]) {
      const w = g.measureText(s).width, r0 = Math.max(6, S * 0.6);
      obs.push({ x: p.x - r0, y: p.y - r0, w: 2 * r0, h: 2 * r0 }, { x: p.x - w / 2, y: p.y + Math.max(8, S * 0.7) + 2, w, h: 14 });
    }
    g.font = `620 12px ${FONT}`; g.textBaseline = 'top'; g.fillStyle = 'rgba(52,48,42,0.72)';
    for (const { z, r } of labels) {
      const maxW = r[2] - 10;
      if (maxW < 30) continue;
      const w = Math.min(maxW, g.measureText(z.label).width), h = 14;
      const xs = [r[0] + 6, r[0] + r[2] - 6 - w, r[0] + (r[2] - w) / 2], ys = [r[1] + 5, r[1] + r[3] - 19, r[1] + (r[3] - h) / 2];
      const cands = [];
      for (const y of ys) for (const x of xs) cands.push([x, y]);
      const hit = (x, y) => obs.some((d) => x - 2 < d.x + d.w && x + w + 2 > d.x && y - 2 < d.y + d.h && y + h + 2 > d.y);
      const c = cands.find(([x, y]) => !hit(x, y));
      if (!c) continue;
      g.fillText(z.label, c[0], c[1], maxW);
      this.labelRects.push({ x: c[0], y: c[1], w, h }); obs.push({ x: c[0], y: c[1], w, h });
    }
    const waiting = [...sim.ents.values()].some((e) => e.data.state === 'owner');
    g.fillStyle = waiting ? TONE.amber : '#BEA47C';
    g.beginPath(); g.arc(od.x, od.y, Math.max(6, S * 0.6), 0, Math.PI * 2); g.fill();
    this.text('You', od.x, od.y + Math.max(8, S * 0.7) + 2, 'center');
    const ci = sim.data && sim.data.ci;
    g.fillStyle = !ci ? '#9A958B' : ci.state === 'green' ? TONE.green : ci.state === 'red' ? TONE.red : ci.state === 'running' && Math.floor(t / 900) % 2 && !this.reduce ? '#FFFFFF' : '#9A958B';
    g.strokeStyle = '#34302A'; g.lineWidth = 1;
    g.beginPath(); g.arc(cp.x, cp.y, Math.max(6, S * 0.55), 0, Math.PI * 2); g.fill(); g.stroke();
    this.text('CI', cp.x, cp.y + Math.max(8, S * 0.7) + 2, 'center');
    g.fillStyle = '#FFFFFF';
    sim.notes.forEach((n, i) => {
      if (n.moveTo) return;
      const p = this.toScreen(LAB_WALL.x0 + 0.6 + (i % 6) * 2.9, LAB_WALL.z + 0.6 + Math.floor(i / 6) * 0.9);
      const s = Math.max(5, S * 0.5);
      g.fillRect(p.x - s / 2, p.y - s / 2, s, s); g.strokeStyle = '#34302A'; g.strokeRect(p.x - s / 2, p.y - s / 2, s, s);
    });
    g.setLineDash([5, 4]);
    for (const th of sim.threads) {
      const a = sim.ents.get(th.a), b = sim.ents.get(th.b);
      if (!a || !b) continue;
      const pa = this.toScreen(a.pos.x, a.pos.z), pb = this.toScreen(b.pos.x, b.pos.z);
      g.strokeStyle = `rgba(52,48,42,${0.5 * Math.min(1, ((th.until - t) / 10_000) * 3)})`; g.lineWidth = 1.5;
      g.beginPath(); g.moveTo(pa.x, pa.y); g.lineTo(pb.x, pb.y); g.stroke();
    }
    g.setLineDash([]);
    const R0 = Math.max(5.5, 0.48 * S);
    for (const e of sim.ents.values()) {
      if (!sim.visible(e)) continue;
      const p = this.toScreen(e.pos.x, e.pos.z);
      const R = e.seat != null && !e.slot ? R0 * 0.72 : R0;
      const tn = toneOf(e.data.state);
      const dim = (e.data.state === 'lounge' || e.kind === 'roster') && !e.script && !e.path;
      g.globalAlpha = dim ? 0.55 : 1;
      if (tn === 'amber' || tn === 'red') { g.fillStyle = tn === 'amber' ? 'rgba(217,138,28,0.22)' : 'rgba(210,63,51,0.2)'; g.beginPath(); g.arc(p.x, p.y, R * 2.2, 0, Math.PI * 2); g.fill(); }
      g.fillStyle = e.kind === 'gf' ? '#F3C6D3' : '#FBFAF7'; g.strokeStyle = '#34302A'; g.lineWidth = 1.3;
      g.beginPath(); g.arc(p.x, p.y, R, 0, Math.PI * 2); g.fill(); g.stroke();
      if (e.type === 'main') { g.fillStyle = '#34302A'; g.beginPath(); g.arc(p.x, p.y, R * 0.42, 0, Math.PI * 2); g.fill(); }
      if (tn) { g.strokeStyle = TONE[tn]; g.lineWidth = 3; g.beginPath(); g.arc(p.x, p.y, R + 2.5, 0, Math.PI * 2); g.stroke(); }
      if (this.selected === e.id) { g.strokeStyle = '#34302A'; g.lineWidth = 1.5; g.beginPath(); g.arc(p.x, p.y, R + 6, 0, Math.PI * 2); g.stroke(); }
      g.globalAlpha = 1;
    }
    for (const p of sim.pets.list) {
      const q = this.toScreen(p.pos.x, p.pos.z), r = Math.max(3, 0.2 * S);
      g.fillStyle = p.kind === 'dog' ? '#C98A4B' : p.kind === 'rabbit' ? '#E6DCCB' : '#8A8D94'; g.beginPath(); g.arc(q.x, q.y, r, 0, Math.PI * 2); g.fill();
    }
    this.renders++; this.need = false;
  }
  text(s, x, y, align) { const g = this.g; g.fillStyle = 'rgba(52,48,42,0.78)'; g.font = `600 12px ${FONT}`; g.textAlign = align || 'left'; g.textBaseline = 'top'; g.fillText(s, x, y); g.textAlign = 'left'; const w = g.measureText(s).width; if (this.labelRects) this.labelRects.push({ x: align === 'center' ? x - w / 2 : x, y, w, h: 14 }); }
}
