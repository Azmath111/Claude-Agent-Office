import { toneOf, WORKING, STATE_LABEL, BLOCK_LABEL } from './sim.js';
import { glyph, nameOf } from './personas.js';

const $ = (id) => document.getElementById(id);
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
export const clip = (s, n) => (s && s.length > n ? s.slice(0, n - 1) + '…' : s || '');
export function dur(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return s + 's';
  const m = Math.floor(s / 60);
  if (m < 60) return m + 'm ' + String(s % 60).padStart(2, '0') + 's';
  const h = Math.floor(m / 60);
  return h + 'h ' + String(m % 60).padStart(2, '0') + 'm';
}
export function ago(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return m + 'm ago';
  const h = Math.round(m / 60);
  return h < 48 ? h + 'h ago' : Math.round(h / 24) + 'd ago';
}
const kidName = (k) => (k.type && k.type !== 'agent' ? k.type : k.description || 'an agent');
function waitText(on) {
  if (on.length > 1) return `Waiting on ${on.length} agents`;
  return on.length ? `Waiting on ${kidName(on[0])}` : STATE_LABEL.delegating;
}
export function stateText(a, now) {
  if (a.state === 'delegating') return a.wfName ? 'Running workflow ' + a.wfName : waitText(a.waitingOn || []);
  const base = a.state === 'blocked' && a.rule ? `Blocked by ${a.rule}` : STATE_LABEL[a.state] || a.state;
  return base;
}
export const who = (e) => (e.data.kind === 'main' ? (e.session ? 'Session: ' + clip(e.data.title || 'Claude session', 26) : 'orchestrator') : nameOf(e.data));
const gty = (e) => (e.session ? 'session' : e.type);
const seatNote = (sim, e) => { if (!e.slot || !(e.slot.extra || e.slot.stand)) return ''; const z = sim.L.byId.get(e.slot.zone); return `No free desk in ${z ? z.label : 'this section'}, ${e.slot.stand ? 'standing at the edge' : 'on a pulled-up chair'}`; };
export function limitWhen(h) {
  const d = new Date(h.resetAt);
  return h.kind === 'weekly' ? d.toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}
const limitSource = (h) => (h.source === 'limits.json' ? 'Usage file (limits.json)' : 'Transcript API error, HTTP 429' + (h.account ? ', account ' + h.account : ''));
// Display usage (server limits.usage): a window counts only until its reset time; amber at 90, red at 95.
export const useTone = (p) => (p >= 95 ? 'red' : p >= 90 ? 'amber' : '');
export function usageNow(sim) {
  const u = sim.data && sim.data.limits && sim.data.limits.usage;
  if (!u || !u.s || !u.w) return null;
  const n = sim.now(), win = (x) => (x.resetAt > n ? { pct: x.pct, resetAt: x.resetAt } : { pct: 0, resetAt: 0 });
  return { s: win(u.s), w: win(u.w), old: !!u.old, src: u.src, at: u.at, err: u.err || '' };
}
const resetText = (x, weekly) => (!x.resetAt ? 'reset time unknown' : 'resets ' + (weekly ? new Date(x.resetAt).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' }) : new Date(x.resetAt).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })));
const useSource = (u) => (u.src === 'api' ? 'Anthropic usage API' : u.src === 'limits.json' ? 'Usage file (limits.json)' : 'None');
const TALK = { brief: 'Briefed', handback: 'Handed back', question: 'Asked', reply: 'Replied', note: 'Messaged', help: 'Helped', review: 'Reviewed', workflow: 'Ran workflow', finding: 'Filed finding' };

export class Chrome {
  constructor(app) {
    this.app = app;
    this.toastsEl = $('toasts');
    this.tagsEl = $('tags');
    this.tagEls = new Map();
    this.bubbleEls = new Map();
    this.panel = $('panel'); this.body = $('pn-body');
    this.panelKey = '';
    this.phone = app.phone;
    this.detent = 0;
    this.alerts = localStorage.getItem('agent-floor-alerts') === 'on';
    this.audio = null;
    this.setupAlerts();
    this.setupKey();
    if (this.phone) this.setupSheet();
    $('meta').addEventListener('click', (ev) => { if (ev.target.closest('[data-usage]') && app.openUsage) app.openUsage(); });
    $('att').addEventListener('click', (ev) => { const b = ev.target.closest('[data-stop]'); if (b) app.stop(b.dataset.stop); });
    this.body.addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-id],[data-stop],[data-close]');
      if (!b) return;
      if (b.dataset.close != null) app.select(null);
      else if (b.dataset.stop) app.stop(b.dataset.stop);
      else app.select(b.dataset.id, true);
    });
  }

  strip(sim) {
    const s = sim.data, now = sim.now();
    if (!s) return;
    const live = [...sim.ents.values()].filter((e) => e.kind === 'live');
    const amber = live.filter((e) => toneOf(e.data.state) === 'amber');
    const red = live.filter((e) => toneOf(e.data.state) === 'red');
    const work = live.filter((e) => WORKING.has(e.data.state));
    const longest = work.reduce((m, e) => Math.max(m, e.data.since ? now - e.data.since : 0), 0);
    const names = (l) => l.map(who).join(', ');
    let h = '';
    const hit = sim.limitHit && sim.limitHit.resetAt > now ? sim.limitHit : null;
    const back = !hit && sim.rest.returning, calm = hit || back;
    if (hit) h += `<span class="chip calm"><span>${hit.kind === 'weekly' ? 'Closed until ' + esc(limitWhen(hit)) : 'Session limit, back at ' + esc(limitWhen(hit))}</span></span>`;
    else if (back) h += `<span class="chip calm"><span>Weekly limit reset, office returning</span></span>`;
    else if (amber.length) h += `<button class="chip amber" type="button" data-stop="attention"><i aria-hidden="true"></i><b>${amber.length}</b><span class="lg">waiting on you</span><span class="sm">waiting</span><span class="who" title="${esc(names(amber))}">${esc(clip(names(amber), 40))}</span></button>`;
    else h += `<span class="chip calm"><span class="lg">Nobody waiting on you</span><span class="sm">All clear</span></span>`;
    const nb = red.filter((e) => e.data.state === 'blocked').length;
    const rl = nb === red.length ? 'blocked' : nb ? 'blocked or erroring' : 'erroring';
    if (!calm && red.length) h += `<button class="chip red" type="button" data-stop="attention"><i aria-hidden="true"></i><b>${red.length}</b><span class="lg">${rl}</span><span class="sm">${nb ? 'blocked' : red.length > 1 ? 'errors' : 'error'}</span><span class="who" title="${esc(names(red))}">${esc(clip(names(red), 36))}</span></button>`;
    if (!calm && work.length) h += `<button class="chip green" type="button" data-stop="working"><i aria-hidden="true"></i><b>${work.length}</b><span>working</span><span class="who ${longest > 300_000 ? 'stuck' : ''}">longest ${dur(longest)}</span></button>`;
    if (h !== this.attH) { $('att').innerHTML = h; this.attH = h; }
    const L = s.limits || {};
    const u = usageNow(sim);
    const chipU = (label, x, weekly) => `<button class="m use ${useTone(x.pct)}" type="button" data-usage title="${esc((weekly ? '7-day' : '5-hour') + ' window, ' + resetText(x, weekly))}">${label} <b>${x.pct}%</b></button>`;
    const lim = calm ? '' : !u ? `<span class="m" title="No usage reading yet">Usage <b>unknown</b></span>`
      : chipU('5h', u.s, false) + chipU('7d', u.w, true) + (u.old ? `<span class="m ago" title="${esc((u.err === 'off' ? 'Live usage is off' : 'Live usage unavailable' + (u.err ? ' (' + u.err + ')' : '')) + '. From ' + useSource(u) + '.')}">last known${u.at ? ', ' + ago(now - u.at) : ''}</span>` : '');
    const run = (r, label) => {
      const cls = !r ? '' : r.state === 'green' ? 'green' : r.state === 'red' ? 'red' : r.state === 'running' ? 'run' : '';
      const word = !r ? 'unknown' : r.state === 'green' ? 'passed' : r.state === 'red' ? 'failed' : r.state === 'running' ? 'running' : 'cancelled';
      return `<span class="m" title="${esc(r ? r.name + ' on ' + r.branch : '')}"><i class="dot ${cls}" aria-hidden="true"></i>${label}<span class="lg"> ${word}</span><span class="sr sm"> ${word}</span></span>`;
    };
    const lc = s.lastCommit, lp = s.lastPush;
    const last = lp && (!lc || lp.at >= lc.at) ? `Pushed<span class="lg"> ${esc(lp.msg || '')}</span> ${ago(now - lp.at)}` : lc ? `Committed ${ago(now - lc.at)}<span class="lg">: ${esc(clip(lc.msg || '', 40))}</span>` : '';
    const m = lim + run(s.ci, 'CI') + run(s.deploy, 'Deploy') + (last ? `<span class="m last" title="${esc(lc ? lc.msg : '')}">${last}</span>` : '');
    if (m !== this.metaH) { $('meta').innerHTML = m; this.metaH = m; }
    const br = $('brake');
    const brake = hit ? (hit.kind === 'weekly' ? `Weekly limit reached. We will open again on ${limitWhen(hit)}.` : `Session limit reached. Back at ${limitWhen(hit)}.`)
      : back ? 'Weekly limit reset. The office is on its way back.' : s.braking ? `Limit brake on${L.s != null && !L.stale ? `, session ${L.s}%, week ${L.w}%` : ''}. Agents are winding down.` : '';
    const rm = sim.rest.mode || '';
    if (document.body.dataset.rest !== rm) document.body.dataset.rest = rm;
    br.hidden = !brake;
    if (brake && br.textContent !== brake) br.textContent = brake;
    document.documentElement.style.setProperty('--brake-h', brake ? '32px' : '0px');
  }

  tags(sim, view, selected) {
    const now = sim.now();
    const items = [];
    for (const e of sim.ents.values()) {
      if (!sim.visible(e)) continue;
      const st = e.data.state, tn = toneOf(st);
      const isSel = selected === e.id;
      // Tags only on active figures; idle, done, roaming, playing and roster figures show their name on hover or click.
      const engaged = e.kind === 'live' && (e.script || e.meet || (e.data.wf && sim.runZone && sim.runZone.has(e.data.wf)));
      let pr = tn === 'amber' || tn === 'red' ? 0 : e.bubble ? 1 : isSel ? 2 : WORKING.has(st) || st === 'delegating' || engaged || e.kind === 'owner' ? 3 : 9;
      if (this.phone && (pr === 4 || (pr === 3 && view.is3d)) && !isSel) pr = 9;
      if (pr === 9 && !isSel && !(this.hover === e.id)) continue;
      items.push({ e, pr, tn });
    }
    items.sort((a, b) => a.pr - b.pr);
    const placed = [];
    const figs = view.figRect ? [...sim.ents.values()].filter((x) => sim.visible(x)).map((x) => ({ id: x.id, r: view.figRect(x) })) : [];
    if (view.obstacles) for (const r of view.obstacles()) figs.push({ id: '', r });
    const br = document.getElementById('brake'), topBound = document.getElementById('strip').offsetHeight + (br.hidden ? 0 : br.offsetHeight) + 4, botBound = this.app.vh - (this.app.padBottom || 0) - 4, rightBound = this.app.vw - (this.app.padRight || 0) - 4;
    const seen = new Set();
    for (const it of items) {
      const e = it.e;
      let el = this.tagEls.get(e.id);
      if (!el) {
        el = document.createElement('button'); el.type = 'button'; el.className = 'tag fade'; el.dataset.id = e.id; el.dataset.fresh = '1';
        el.addEventListener('click', () => this.app.select(e.id, true));
        this.tagsEl.appendChild(el); this.tagEls.set(e.id, el);
      }
      const st = e.data.state;
      const el2 = e.data.since ? now - e.data.since : 0;
      let line = '';
      if (it.tn === 'amber' || it.tn === 'red' || it.tn === 'blue') line = esc(clip(stateText(e.data), 34));
      else if (e.skel) line = `Idle for ${Math.max(1, Math.round((now - (e.data.lastActivity || now)) / 60000))} min`;
      else if (WORKING.has(st) && el2 > 30_000) line = el2 > 300_000 ? `<span class="stuck">Possibly stuck <b>${dur(el2)}</b></span>` : `${esc(STATE_LABEL[st])} <b>${dur(el2)}</b>`;
      else if (e.kind !== 'owner' && (st === 'delegating' || selected === e.id)) line = esc(stateText(e.data));
      const showBar = st === 'running' && el2 > 30_000;
      const html = `<span class="row">${glyph(gty(e))}<span class="nm">${esc(who(e))}</span></span>${line ? `<span class="ln ${el2 > 300_000 && WORKING.has(st) ? 'stuck' : ''}">${line}</span>` : ''}${showBar ? `<span class="bar"><span></span></span>` : ''}`;
      if (el.dataset.h !== html) { el.innerHTML = html; el.dataset.h = html; }
      const cls = 'tag' + (it.tn ? ' t-' + it.tn : '') + (selected === e.id ? ' sel' : '') + (el.dataset.fresh ? ' fade' : '');
      if (el.className !== cls) el.className = cls;
      el.setAttribute('aria-label', `${who(e)}, ${stateText(e.data)}`);
      if (showBar) { const b = el.querySelector('.bar span'); if (b) b.style.transform = `scaleX(${((el2 / 1000) % 20) / 20})`; }
      const p = view.project(e);
      el.hidden = false;
      const w = el.offsetWidth || 90, h = el.offsetHeight || 24;
      const bub = e.bubble;
      let bel = this.bubbleEls.get(e.id);
      if (bub) {
        if (!bel) { bel = document.createElement('div'); bel.className = 'bubble'; this.tagsEl.appendChild(bel); this.bubbleEls.set(e.id, bel); }
        const kindWord = { instruction: 'Instruction', answer: 'Answer', brief: 'Brief', report: 'Report', question: 'Question', reply: 'Reply', help: 'Help', findings: 'Findings', pass: 'Pass', amber: 'Needs you' }[bub.kind] || '';
        const bh = `${kindWord ? `<span class="k">${kindWord}</span>` : ''}${esc(clip(bub.text, 140))}`;
        if (bel.dataset.h !== bh) { bel.innerHTML = bh; bel.dataset.h = bh; }
        const bc = 'bubble' + (bub.kind === 'amber' || bub.kind === 'findings' || bub.kind === 'pass' ? ' ' + bub.kind : '');
        if (bel.className !== bc) bel.className = bc;
      } else if (bel) { bel.remove(); this.bubbleEls.delete(e.id); bel = null; }
      if (bel) bel.hidden = false;
      const bw = bel ? bel.offsetWidth : 0, bh2 = bel ? bel.offsetHeight + 4 : 0;
      const W = Math.max(w, bw), H = h + bh2;
      let ok = null;
      const tries = [];
      for (const dy of [0, -1, 1, -2, 2, -3, 3]) for (const dx of [0, -0.5, 0.5, -1, 1]) tries.push([dx * (W + 6), dy * (h + 4)]);
      for (const strict of e.bubble ? [true, false] : [true]) {
        for (const [dx, dy] of tries) {
          const r = { x: p.x - W / 2 + dx, y: p.y - H + dy, w: W, h: H };
          if (r.y < topBound || r.y + r.h > botBound || r.x < 4 || r.x + r.w > rightBound) continue;
          if (placed.some((q) => r.x < q.x + q.w + 3 && r.x + r.w + 3 > q.x && r.y < q.y + q.h + 3 && r.y + r.h + 3 > q.y)) continue;
          if (strict && figs.some((f) => f.id !== e.id && r.x < f.r.x + f.r.w && r.x + r.w > f.r.x && r.y < f.r.y + f.r.h && r.y + r.h > f.r.y)) continue;
          ok = r; break;
        }
        if (ok) break;
      }
      if (!ok) { el.hidden = true; if (bel) bel.hidden = true; seen.add(e.id); continue; }
      placed.push(ok);
      el.hidden = false;
      el.style.transform = `translate(${Math.round(ok.x + (W - w) / 2)}px, ${Math.round(ok.y + bh2)}px)`;
      if (bel) { bel.hidden = false; bel.style.transform = `translate(${Math.round(ok.x + (W - bw) / 2)}px, ${Math.round(ok.y)}px)`; }
      seen.add(e.id);
    }
    for (const [id, el] of this.tagEls) {
      if (seen.has(id)) { if (el.dataset.fresh) { delete el.dataset.fresh; requestAnimationFrame(() => el.classList.remove('fade')); } if (el.dataset.out) { delete el.dataset.out; clearTimeout(el._t); el.classList.remove('fade'); } continue; }
      if (el.dataset.out) continue;
      el.dataset.out = '1'; el.classList.add('fade'); this.tagEls.delete(id);
      el._t = setTimeout(() => el.remove(), this.app.reduce ? 0 : 180);
    }
    for (const [id, el] of this.bubbleEls) if (!seen.has(id)) { el.remove(); this.bubbleEls.delete(id); }
    this.placedRects = placed;
  }

  panelHtml(sim, id) {
    const now = sim.now();
    const e = id && sim.ents.get(id);
    if (!e) return this.overviewHtml(sim);
    const a = e.data, tn = toneOf(a.state);
    const el = a.since && (WORKING.has(a.state)) ? now - a.since : 0;
    const title = a.kind === 'main' ? (e.session ? 'Claude session' : 'Orchestrator') : nameOf(a);
    const sub = a.kind === 'main' ? a.title : a.description;
    let h = `<div class="pn-head">${glyph(gty(e))}<div class="pn-id"><h2 id="pn-title" tabindex="-1">${esc(title)}</h2>${sub ? `<p>${esc(sub)}</p>` : ''}${sim.rest.mode ? `<span class="pill"><i aria-hidden="true"></i>${sim.rest.returning ? 'Returning from usage limit' : 'Paused by usage limit'}</span>` : `<span class="pill ${tn || ''}"><i aria-hidden="true"></i>${esc(stateText(a))}${el > 30_000 ? ` <b>${dur(el)}</b>` : ''}</span>`}</div><button class="btn icon x" type="button" data-close aria-label="Close (Esc)"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 5l10 10M15 5L5 15"/></svg></button></div>`;
    if (e.kind === 'roster') return h + `<h3>Now</h3><p class="now">Not running in the last 6 hours.</p>`;
    h += `<h3>Now</h3>`;
    if (a.state === 'owner') h += `<p class="qcard">${esc(a.q || a.activity || 'Waiting for your reply')}</p>`;
    else if (a.state === 'blocked' || a.state === 'error') h += `<p class="qcard red">${esc(a.err || a.activity)}</p>`;
    else if (a.state === 'permission') h += `<p class="qcard">${esc(a.tool)} is waiting for your permission</p>`;
    if (a.state === 'delegating' && (a.waitingOn || []).length > 1) h += `<ul class="files">${a.waitingOn.map((k) => `<li>${esc(kidName(k))}</li>`).join('')}</ul>`;
    if (a.state !== 'owner' && a.activity) h += `<p class="now">${esc(a.activity)}</p>`;
    if (seatNote(sim, e)) h += `<p class="now">${esc(seatNote(sim, e))}</p>`;
    if (el > 300_000) h += `<p class="now stuck">Possibly stuck, running ${dur(el)}</p>`;
    if (a.files && a.files.length) h += `<ul class="files">${a.files.slice(0, 6).map((f) => `<li>${esc(f)}</li>`).join('')}</ul>`;
    const talks = (sim.data.talks || []).filter((t) => t.from === a.id || t.to === a.id).slice(-5).reverse();
    if (talks.length) {
      h += `<h3>Talks</h3><ul class="list">` + talks.map((t) => {
        const out = t.from === a.id;
        const other = out ? t.to : t.from;
        const oe = other && sim.ents.get(other);
        const on = oe ? who(oe) : t.type === 'brief' ? t.toType || 'agent' : t.type === 'workflow' || t.type === 'finding' ? '' : 'another session';
        const verb = TALK[t.type] || 'Messaged';
        const dir = t.type === 'workflow' || t.type === 'finding' ? '' : out ? ' to ' : ' from ';
        return `<li><span class="tx"><span class="who">${esc(out ? verb : verb)}</span>${esc(dir)}${esc(on)}: ${esc(clip(t.text, 90))}</span><span class="ag">${ago(now - t.at)}</span></li>`;
      }).join('') + `</ul>`;
    }
    const rec = (a.recent || []).slice().reverse();
    if (rec.length) h += `<h3>Recent</h3><ul class="list">` + rec.map((r) => `<li class="${r.err ? 'err' : ''}"><span class="tx"><em>${esc(r.tool)}</em>${esc(r.text)}</span><span class="ag">${ago(now - r.at)}</span></li>`).join('') + `</ul>`;
    return h;
  }
  overviewHtml(sim) {
    const now = sim.now();
    const live = [...sim.ents.values()].filter((e) => e.kind === 'live');
    const att = sim.attention();
    const work = live.filter((e) => WORKING.has(e.data.state)).sort((a, b) => (a.data.since || 0) - (b.data.since || 0));
    const row = (e) => {
      const tn = toneOf(e.data.state);
      const el = e.data.since && WORKING.has(e.data.state) ? dur(now - e.data.since) : '';
      return `<li><button type="button" class="${tn === 'amber' || tn === 'red' ? tn : ''}" data-id="${esc(e.id)}">${glyph(gty(e))}<span class="tx"><b>${esc(who(e))}</b> <span>${esc(stateText(e.data))}${e.data.state === 'owner' && e.data.q ? ': ' + esc(clip(e.data.q, 60)) : ''}${e.slot && (e.slot.extra || e.slot.stand) ? ', no desk' : ''}</span></span><span class="ag">${el}</span></button></li>`;
    };
    let h = `<div class="stops"><button class="btn" type="button" data-stop="overview">Overview</button><button class="btn" type="button" data-stop="attention">Needs you</button></div>`;
    h += `<h3 id="pn-title" tabindex="-1">Needs you</h3>` + (att.length ? `<ul class="rows">${att.map(row).join('')}</ul>` : `<p class="empty">Nobody is waiting on you.</p>`);
    if (work.length) h += `<h3>Working</h3><ul class="rows">${work.map(row).join('')}</ul>`;
    const nodesk = live.filter((e) => e.slot && (e.slot.extra || e.slot.stand));
    if (nodesk.length) h += `<h3>No free desk (${nodesk.length})</h3><ul class="rows">${nodesk.map(row).join('')}</ul>`;
    h += `<h3>Key</h3><ul class="list key-in"><li><span class="tx">Amber: waiting on you or a permission</span></li><li><span class="tx">Red: blocked, error or CI failed</span></li><li><span class="tx">Green: working</span></li><li><span class="tx">Blue: waiting on an agent</span></li><li><span class="tx">Owner: you, at your desk; figures waiting on you queue there</span></li></ul>`;
    return h;
  }
  objectHtml(sim, o) {
    const head = `<div class="pn-head"><div class="pn-id"><h2 id="pn-title" tabindex="-1">${esc(o.label)}</h2>${o.zone ? `<p>${esc(o.zone.label)}</p>` : ''}</div><button class="btn icon x" type="button" data-close aria-label="Close (Esc)"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 5l10 10M15 5L5 15"/></svg></button></div>`;
    let h = head;
    const row = (e) => `<li><button type="button" data-id="${esc(e.id)}">${glyph(gty(e))}<span class="tx"><b>${esc(who(e))}</b> <span>${esc(stateText(e.data))}</span></span><span class="ag"></span></button></li>`;
    if (o.deskKey) {
      const e = [...sim.ents.values()].find((x) => x.slot && x.slot.key === o.deskKey && x.kind === 'live');
      h += `<h3>At this desk</h3>` + (e ? `<ul class="rows">${row(e)}</ul>` : `<p class="empty">Nobody is sitting here.</p>`);
    } else if (o.kind === 'screen') {
      const r = sim.roomRun;
      if (!r) h += `<p class="empty">No workflow is running in the room.</p>`;
      else {
        const ms = [...sim.ents.values()].filter((e) => e.kind === 'live' && e.data.wf === r.id);
        h += `<h3>Workflow ${esc(r.data.name)}</h3><ul class="list">${(r.data.phases.length ? r.data.phases : [r.data.phase || 'Working']).map((p) => `<li><span class="tx">${esc(p)}${p === r.data.phase ? ' (now)' : ''}</span></li>`).join('')}</ul>`;
        if (ms.length) h += `<h3>Members</h3><ul class="rows">${ms.map(row).join('')}</ul>`;
      }
    } else if (o.kind === 'ci') {
      const w = (x) => (!x ? 'Unknown' : x.state === 'green' ? 'Passed' : x.state === 'red' ? 'Failed' : x.state === 'running' ? 'Running' : 'Cancelled');
      const ci = sim.data && sim.data.ci, dp = sim.data && sim.data.deploy;
      h += `<ul class="list"><li><span class="tx"><b>CI</b> ${esc(w(ci))}${ci ? ', ' + esc(ci.name + ' on ' + ci.branch) : ''}</span></li><li><span class="tx"><b>Deploy</b> ${esc(w(dp))}${dp ? ', ' + esc(dp.name + ' on ' + dp.branch) : ''}</span></li></ul>`;
      if (ci && ci.state === 'red') {
        const jobs = ci.jobs || [];
        if (jobs.length) h += `<h3>Failing jobs</h3><ul class="list">${jobs.map((j) => `<li><span class="tx"><b>${esc(j.name)}</b>${j.step ? ' ' + esc(j.step) : ''}</span><span class="ag">${esc(j.block ? BLOCK_LABEL[j.block] : 'No block')}</span></li>`).join('')}</ul>`;
        h += `<h3>Fire on</h3><p class="now">${esc((ci.blocks || []).map((b) => BLOCK_LABEL[b] || b).join(', ') || 'None')}${ci.fallback ? ` (by workflow name ${esc(ci.name)})` : ''}</p>`;
      }
    } else if (o.kind === 'board') {
      const kids = [...sim.ents.values()].filter((e) => e.kind === 'live' && e.data.kind === 'sub' && e.data.state !== 'lounge');
      h += kids.length ? `<ul class="rows">${kids.map(row).join('')}</ul>` : `<p class="empty">No subagents open.</p>`;
    } else if (o.kind === 'limit') {
      const hit = sim.limitHit && sim.limitHit.resetAt > sim.now() ? sim.limitHit : null;
      if (!hit) h += `<p class="empty">${sim.rest.returning ? 'Weekly limit reset. The office is on its way back.' : 'No usage limit is active.'}</p>`;
      else h += `<ul class="list"><li><span class="tx"><b>${hit.kind === 'weekly' ? 'Weekly limit' : 'Session limit'}</b></span></li><li><span class="tx">Resets ${esc(limitWhen(hit))}</span><span class="ag">in ${dur(Math.ceil(Math.max(0, hit.resetAt - sim.now()) / 60000) * 60000)}</span></li><li><span class="tx">Source: ${esc(limitSource(hit))}</span></li>${hit.at ? `<li><span class="tx">Detected</span><span class="ag">${ago(sim.now() - hit.at)}</span></li>` : ''}${hit.text ? `<li><span class="tx">${esc(hit.text)}</span></li>` : ''}</ul>`;
    } else if (o.kind === 'usage') {
      const u = usageNow(sim);
      if (!u) h += `<p class="empty">No usage reading yet.</p>`;
      else {
        const li = (name, x, weekly) => `<li><span class="tx"><b>${name}</b> ${x.pct}%</span><span class="ag ${useTone(x.pct)}">${esc(resetText(x, weekly))}</span></li>`;
        h += `<ul class="list">${li('5 hours', u.s, false)}${li('7 days', u.w, true)}<li><span class="tx">Source: ${esc(useSource(u))}${u.old ? ', last known' : ''}</span></li>${u.at ? `<li><span class="tx">As of</span><span class="ag">${esc(new Date(u.at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }))}</span></li>` : ''}${u.old && u.err ? `<li><span class="tx">${u.err === 'off' ? 'Live reading is off' : 'Live reading failed: ' + esc(u.err)}</span></li>` : ''}</ul>`;
      }
    } else if (o.kind === 'gamer') {
      const gm = sim.gamer, m = gm.screen(), on = m === 'play' || m === 'paused';
      const txt = { pc: { play: 'Playing', paused: 'Paused', saver: 'Screensaver', off: 'Off' }[m], sign: { play: 'LIVE', paused: 'BRB', saver: 'Off', off: 'Off' }[m], chair: gm.seated() && on ? 'In use' : 'Empty', mic: m === 'play' ? 'On air' : 'Muted', ring: on ? 'On' : 'Off', bed: sim.rest.mode === 'sleep' ? 'Owner napping' : 'Empty', neon: m === 'off' ? 'Off' : 'On', bag: sim.rest.mode === 'sleep' ? 'Girlfriend napping' : 'Her spot', table: 'Tea and books' }[o.part];
      if (txt) h += `<p class="now">${esc(txt)}</p>`;
    } else if (o.kind === 'gym') {
      const n = o.ex ? [...sim.ents.values()].filter((e) => e.act && e.act.arrived && (o.ex === 'cooler' ? e.act.kind === 'cooler' : e.act.kind === 'gym' && e.act.spot.ex === o.ex && (o.i == null || e.act.spot.i === o.i))).length : 0;
      if (o.ex) h += `<p class="now">${n ? 'In use' : 'Free'}</p>`;
    } else if (o.kind === 'outdoor') {
      h += `<p class="now">${o.label === 'Street' ? 'Outside the office, by the road.' : o.label === 'Entrance' ? 'The front door. Finished sessions leave this way.' : 'Outside the office.'}</p>`;
    } else if (o.kind === 'pet') {
      const p = sim.pets.list.find((q) => q.id === o.id);
      const doing = { worker: 'Keeping someone company', pat: 'Getting a pat', sofa: 'Napping on the sofa', sun: 'Napping in the sun', drink: 'Drinking', sniff: 'Sniffing around', follow: 'Following someone', rest: 'Resting', nibble: 'Nibbling a plant', binky: 'Happy hops' };
      if (p) h += `<p class="now">${esc(doing[p.act] || 'Wandering')}</p>`;
    }
    return h;
  }
  renderPanel(sim, id, force) {
    if (!id && this.app.object) { const h = this.objectHtml(sim, this.app.object); if (!this.phone) { this.panel.classList.add('open'); this.panel.setAttribute('aria-hidden', 'false'); this.panel.inert = false; } if (h !== this.panelKey || force) { this.body.innerHTML = h; this.panelKey = h; } return; }
    const show = this.phone || !!id;
    if (!this.phone) { this.panel.classList.toggle('open', show); this.panel.setAttribute('aria-hidden', show ? 'false' : 'true'); this.panel.inert = !show; }
    if (!show) return;
    const h = this.panelHtml(sim, id);
    if (h === this.panelKey && !force) return;
    const st = this.body.scrollTop;
    this.body.innerHTML = h;
    this.body.scrollTop = st;
    this.panelKey = h;
  }

  toast(text, tone, type) {
    const li = document.createElement('li');
    if (tone) li.className = tone;
    li.innerHTML = `<i aria-hidden="true"></i>${type ? glyph(type) : ''}<span>${esc(text)}</span>`;
    this.toastsEl.prepend(li);
    const R = this.app.reduce;
    li.animate(R ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, transform: 'translateY(-8px) scale(0.96)' }, { opacity: 1, transform: 'none' }], { duration: 240, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' });
    setTimeout(() => {
      const a = li.animate(R ? [{ opacity: 1 }, { opacity: 0 }] : [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-8px)' }], { duration: 160, easing: 'cubic-bezier(0.23, 1, 0.32, 1)', fill: 'forwards' });
      a.finished.then(() => li.remove(), () => li.remove());
    }, tone === 'amber' || tone === 'red' ? 9000 : 6000);
    while (this.toastsEl.children.length > 3) this.toastsEl.lastElementChild.remove();
    $('live').textContent = text;
  }

  setupAlerts() {
    const b = $('btn-alerts');
    const paint = () => { b.setAttribute('aria-pressed', String(this.alerts)); b.setAttribute('aria-label', this.alerts ? 'Alerts on' : 'Alerts off'); b.title = this.alerts ? 'Alerts on: sound and notifications' : 'Alerts off'; };
    paint();
    b.addEventListener('click', async () => {
      this.alerts = !this.alerts;
      localStorage.setItem('agent-floor-alerts', this.alerts ? 'on' : 'off');
      this.unlockAudio();
      if (this.alerts && 'Notification' in window && Notification.permission === 'default') { try { await Notification.requestPermission(); } catch {} }
      paint();
    });
    const unlock = () => this.unlockAudio();
    addEventListener('pointerdown', unlock, { once: true });
    addEventListener('keydown', unlock, { once: true });
  }
  unlockAudio() {
    if (!this.audio) { try { this.audio = new (window.AudioContext || window.webkitAudioContext)(); } catch {} }
    if (this.audio && this.audio.state === 'suspended') this.audio.resume().catch(() => {});
  }
  tone(kind) {
    if (!this.alerts || !this.audio || this.audio.state !== 'running') return;
    const ctx = this.audio, t = ctx.currentTime;
    const note = (f, at, len, type, gain) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t + at); g.gain.exponentialRampToValueAtTime(gain, t + at + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + at + len);
      o.connect(g).connect(ctx.destination); o.start(t + at); o.stop(t + at + len + 0.05);
    };
    if (kind === 'chime') { note(880, 0, 0.5, 'sine', 0.07); note(1318.5, 0.14, 0.6, 'sine', 0.05); }
    else note(174.6, 0, 0.55, 'triangle', 0.09);
  }
  notify(title, body, tag) {
    if (!this.alerts || !('Notification' in window) || Notification.permission !== 'granted') return;
    try { new Notification(title, { body, tag, silent: true }); } catch {}
  }

  setupKey() {
    const b = $('btn-key'), k = $('key');
    b.addEventListener('click', () => {
      const open = k.hidden;
      k.hidden = !open;
      b.setAttribute('aria-expanded', String(open));
    });
    addEventListener('pointerdown', (ev) => { if (!k.hidden && !ev.target.closest('.keywrap')) { k.hidden = true; b.setAttribute('aria-expanded', 'false'); } });
  }

  setupSheet() {
    const p = this.panel, grip = $('grip');
    const H = () => p.offsetHeight;
    const peek = 132;
    this.detents = () => [H() - peek, Math.round(H() * 0.45), 0];
    const setY = (y, anim) => { p.classList.toggle('dragging', !anim); p.style.transform = `translateY(${y}px)`; this.sheetY = y; this.app.onSheet(H() - y); };
    this.setDetent = (i) => { this.detent = i; this.body.style.touchAction = i === 2 ? 'pan-y' : 'none'; this.body.style.overflow = i === 2 ? 'auto' : 'hidden'; setY(this.detents()[i], true); };
    let drag = null;
    const down = (ev) => {
      if (ev.target.closest('button') && ev.currentTarget !== grip) return;
      if (ev.currentTarget !== grip && this.body.scrollTop > 0 && this.detent === 2) return;
      drag = { y0: ev.clientY, s0: this.sheetY ?? this.detents()[0], hist: [[ev.clientY, performance.now()]], id: ev.pointerId, moved: false };
    };
    const move = (ev) => {
      if (!drag || ev.pointerId !== drag.id) return;
      const dy = ev.clientY - drag.y0;
      if (!drag.moved && Math.abs(dy) < 8) return;
      if (!drag.moved) { drag.moved = true; try { ev.currentTarget.setPointerCapture(ev.pointerId); } catch {} }
      const ds = this.detents();
      let y = drag.s0 + dy;
      if (y < 0) y = -Math.sqrt(-y) * 2;
      if (y > ds[0]) y = ds[0] + Math.sqrt(y - ds[0]) * 2;
      setY(y, false);
      drag.hist.push([ev.clientY, performance.now()]); if (drag.hist.length > 5) drag.hist.shift();
      ev.preventDefault();
    };
    const up = (ev) => {
      if (!drag) return;
      const d = drag; drag = null;
      if (!d.moved) { if (ev.currentTarget === grip) this.setDetent(this.detent === 0 ? 1 : 0); return; }
      const [y1, t1] = d.hist[0], [y2, t2] = d.hist[d.hist.length - 1];
      const v = ((y2 - y1) / Math.max(1, t2 - t1)) * 1000;
      const proj = this.sheetY + (v / 1000) * 0.99 / (1 - 0.99);
      const ds = this.detents();
      let best = 0, bd = Infinity;
      ds.forEach((y, i) => { const dd = Math.abs(y - proj); if (dd < bd) { bd = dd; best = i; } });
      this.setDetent(best);
    };
    for (const el of [grip, this.body]) { el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); }
    requestAnimationFrame(() => this.setDetent(0));
    addEventListener('resize', () => this.setDetent(this.detent));
  }
}
