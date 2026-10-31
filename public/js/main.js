import { Sim } from './sim.js';
import { Chrome, who } from './chrome.js';
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
import { Plan2D } from './plan2d.js';
import { nameOf } from './personas.js';
import { loadConfig } from './config.js';

await loadConfig();

const $ = (id) => document.getElementById(id);
const phone = matchMedia('(max-width: 720px)').matches || (matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 600);
const mq = matchMedia('(prefers-reduced-motion: reduce)');
const sim = new Sim();
sim.reduce = mq.matches;

const app = {
  phone, sim, reduce: mq.matches, selected: null, vw: innerWidth, vh: innerHeight, padTop: 60, padBottom: 0, padRight: 0,
  mode: localStorage.getItem('agent-floor-view') || (phone ? 'plan' : '3d'),
};
const chrome = new Chrome(app);
const plan = new Plan2D($('plan'), sim);
let s3 = null;

async function load3d() {
  if (s3) return s3;
  try {
    const { Scene3D } = await import('./scene3d.js');
    const s = new Scene3D($('gl'), sim, { phone });
    s.reduce = app.reduce;
    s.dayMode = app.dayMode;
    s.onWake = () => { if (!ticking && !raf && !timer && !document.hidden) raf = requestAnimationFrame(tick); };
    s.pad = pad();
    s.resize(app.vw, app.vh);
    const ld = $('loading');
    ld.hidden = false;
    await s.init((k) => { ld.querySelector('i').style.transform = 'scaleX(' + k + ')'; });
    ld.hidden = true;
    s3 = s;
    s3.flyTo(s3.viewFor('overview'));
    s3.stepCam(1);
    return s3;
  } catch (err) {
    console.warn('3D view unavailable', err);
    $('loading').hidden = true;
    $('nogl').hidden = false;
    app.mode = 'plan';
    return null;
  }
}
const view = () => (app.mode === '3d' && s3 ? s3 : plan);

function pad() {
  const top = $('strip').offsetHeight + ($('brake').hidden ? 0 : $('brake').offsetHeight);
  app.padTop = top;
  app.padBottom = phone ? (chrome.sheetY != null ? Math.min(app.vh * 0.5, $('panel').offsetHeight - chrome.sheetY) : 132) : 0;
  app.padRight = !phone && (app.selected || app.object) ? 384 : 0;
  return { top, bottom: app.padBottom, right: app.padRight };
}
function applyPad() { const p = pad(); plan.pad = p; if (s3) s3.pad = p; }

async function setMode(m) {
  if (m === '3d') { const ok = await load3d(); if (!ok) m = 'plan'; }
  app.mode = m;
  localStorage.setItem('agent-floor-view', m);
  $('gl').hidden = m !== '3d';
  $('plan').hidden = m !== 'plan';
  const b = $('btn-view');
  b.textContent = m === '3d' ? 'Plan' : '3D';
  b.setAttribute('aria-label', m === '3d' ? 'Show the flat plan (V)' : 'Show the 3D model (V)');
  b.setAttribute('aria-pressed', 'false');
  applyPad();
  view().resize(app.vw, app.vh);
  if (m === 'plan') { plan.view = plan.viewFor('overview'); }
  wake(true);
}

app.stop = (kind) => {
  applyPad();
  const v = view();
  if (kind === 'overview') { app.selected = null; app.object = null; chrome.renderPanel(sim, null, true); v.flyTo(v.viewFor('overview')); }
  else if (kind === 'attention') {
    const a = sim.attention();
    if (a.length === 1) return app.select(a[0].id, true);
    v.flyTo(v.viewFor('attention', a));
  } else if (kind === 'working') {
    const w = [...sim.ents.values()].filter((e) => e.kind === 'live' && ['reading', 'editing', 'running'].includes(e.data.state));
    if (w.length) v.flyTo(v.viewFor('attention', w));
  }
  if (phone && chrome.setDetent) chrome.setDetent(0);
  sync(true);
  wake(true);
};
app.select = (id, fly) => {
  app.object = null;
  const prev = app.selected;
  app.selected = id && sim.ents.has(id) ? id : null;
  plan.selected = app.selected;
  if (s3) s3.selected = app.selected;
  applyPad();
  chrome.renderPanel(sim, app.selected, true);
  if (phone && chrome.setDetent) chrome.setDetent(app.selected ? 1 : 0);
  applyPad();
  const v = view();
  if (app.selected && fly) {
    const e = sim.ents.get(app.selected);
    if (v === s3) s3.flyTo(s3.viewFor('agent', [e]), app.selected); else v.flyTo(v.viewFor('agent', [e]));
  }
  if (!app.selected && s3) s3.follow = null;
  if (app.selected) { const h = $('pn-title'); if (h && fly) focusTitle(h); }
  wake(true);
};
app.selectObject = (o) => {
  app.selected = null; plan.selected = null; if (s3) s3.selected = null;
  app.object = o;
  applyPad();
  chrome.renderPanel(sim, null, true);
  if (phone && chrome.setDetent) chrome.setDetent(1);
  applyPad();
  if (s3) { s3.pad = pad(); s3.frame(o.x, Math.min(1, o.y * 0.5), o.z, Math.max(5, Math.min(16, o.r * 7 + 4))); }
  const h = $('pn-title'); if (h) focusTitle(h);
  wake(true);
};
app.openUsage = () => { const o = s3 && s3.H && s3.H.picks.find((p) => p.kind === 'usage'); app.selectObject(o || { kind: 'usage', id: 'usage:gauge', label: 'Usage', x: -1.7, y: 1.6, z: 9.6, r: 0.9 }); };
// The panel title takes focus for screen readers; the ring shows only when the panel was opened from the keyboard.
let keyNav = false;
addEventListener('keydown', (ev) => { if (ev.key === 'Tab' || ev.key === 'Enter' || ev.key === ' ' || ev.key.startsWith('Arrow') || ev.key === 'Escape') keyNav = true; }, true);
addEventListener('pointerdown', () => { keyNav = false; }, true);
function focusTitle(h) { h.classList.toggle('kb', keyNav); h.focus({ preventScroll: true }); }
app.onSheet = () => { applyPad(); wake(true); };
$('panel').addEventListener('transitionend', () => wake(true));

const DAY_NEXT = { auto: 'day', day: 'night', night: 'auto' };
const DAY_ICON = {
  auto: '<circle cx="10" cy="10" r="6.2"/><path d="M10 3.8v12.4a6.2 6.2 0 0 0 0-12.4z" fill="currentColor"/>',
  day: '<circle cx="10" cy="10" r="3.4"/><path d="M10 1.8v2M10 16.2v2M1.8 10h2M16.2 10h2M4.2 4.2l1.4 1.4M14.4 14.4l1.4 1.4M4.2 15.8l1.4-1.4M14.4 5.6l1.4-1.4"/>',
  night: '<path d="M15.8 12.6A6.6 6.6 0 0 1 7.4 4.2a6.6 6.6 0 1 0 8.4 8.4z"/>',
};
const DAY_LABEL = { auto: 'Light: auto, follows the clock', day: 'Light: day', night: 'Light: night' };
app.dayMode = DAY_NEXT[localStorage.getItem('agent-floor-light')] ? localStorage.getItem('agent-floor-light') : 'auto';
function setDay(m) {
  app.dayMode = m;
  localStorage.setItem('agent-floor-light', m);
  const b = $('btn-day');
  b.querySelector('svg').innerHTML = DAY_ICON[m];
  b.setAttribute('aria-label', DAY_LABEL[m] + '. Click for ' + DAY_LABEL[DAY_NEXT[m]].slice(7));
  b.title = DAY_LABEL[m];
  if (s3) { s3.dayMode = m; s3.applyDaylight(true); }
  wake(true);
}

const FPS_CAP = 60;
let raf = 0, timer = 0, last = performance.now(), forceRender = true, lastFrame = 0, lastTags = 0, ticking = false;
function wake(force) {
  if (force) forceRender = true;
  if (timer) { clearTimeout(timer); timer = 0; }
  if (!raf && !document.hidden) raf = requestAnimationFrame(tick);
}
function sync(force) { chrome.strip(sim); if (force) chrome.renderPanel(sim, app.selected); }
function tick(t) {
  raf = 0;
  ticking = true;
  const dt = Math.min(0.1, (t - last) / 1000);
  last = t;
  const moving = sim.update(dt, t);
  const v = view();
  const cam = v.stepCam(dt);
  let amb = v === s3 ? s3.sync(t) : plan.sync(t);
  const need = moving || cam || sim.dirty || forceRender || v.need || amb > 0;
  if (need) {
    const layout = moving || cam || forceRender || t - lastTags > (sim.dirty ? 100 : 1000);
    v.render(t);
    v.lastAmb = t;
    if (layout) { chrome.tags(sim, v, app.selected); lastTags = t; }
    sim.dirty = false; forceRender = false;
    lastFrame = t;
  }
  window.__floor.renders = (s3 ? s3.renders : 0) + plan.renders;
  ticking = false;
  const fps = moving || cam ? FPS_CAP : Math.min(FPS_CAP, amb);
  // Anything moving renders every display frame; a still floor stops the loop until something wakes it.
  if (fps > 0 && !raf && !document.hidden) raf = requestAnimationFrame(tick);
}

const seenFx = new Set();
const prevState = new Map();
function onState(s, first) {
  sim.onSnapshot(s, first);
  for (const a of s.agents) {
    const p = prevState.get(a.id);
    if (!first && p !== a.state) {
      const se = sim.ents.get(a.id), name = se ? cap(who(se)) : nameOf(a), ty = se && se.session ? 'session' : a.kind === 'main' ? 'main' : a.agentType;
      if (a.state === 'owner') { chrome.toast(`${name} is waiting on you${a.q ? ': ' + a.q : ''}`, 'amber', ty); chrome.tone('chime'); chrome.notify(`${name} is waiting on you`, a.q || a.activity || '', 'owner-' + a.id); }
      else if (a.state === 'permission') { chrome.toast(`${name} needs a permission for ${a.tool}`, 'amber', ty); chrome.tone('chime'); }
      else if (a.state === 'blocked' && p !== 'blocked') chrome.toast(`${name} is blocked${a.rule ? ' by ' + a.rule : ''}`, 'red', ty);
    }
    prevState.set(a.id, a.state);
  }
  sync(true);
  if (app.selected && !sim.ents.has(app.selected)) app.select(null);
  if (first) { applyPad(); const v = view(); if (v === plan) plan.view = plan.viewFor('overview'); else s3.flyTo(s3.viewFor('overview')); }
  wake(true);
}
function onFx(list) {
  for (const f of list) {
    const key = f.seq + ':' + f.type;
    if (seenFx.has(key)) continue;
    seenFx.add(key);
    if (sim.now() - (f.at || (f.talk && f.talk.at) || 0) > 60_000) continue;
    const e = f.id && sim.ents.get(f.id);
    const name = e ? cap(who(e)) : 'An agent', ty = e ? (e.session ? 'session' : e.type) : null;
    if (f.type === 'talk') sim.onTalk(f.talk);
    else if (f.type === 'commit') { chrome.toast(`${name} committed${f.msg ? ': ' + f.msg : ''}`, null, ty); if (s3) s3.spawnTruck(f.msg); }
    else if (f.type === 'push') { chrome.toast(`${name} pushed${f.msg ? ' to ' + f.msg : ''}`, null, ty); if (s3) s3.spawnPlane(f.msg); }
    else if (f.type === 'test_fail') { sim.onFx(f); chrome.toast(`${name}: tests failed`, 'red', ty); chrome.tone('low'); }
    else if (f.type === 'test_pass') sim.onFx(f);
    else if (f.type === 'ci_red') { chrome.toast(`CI failed${f.name ? ': ' + f.name : ''}`, 'red'); chrome.tone('low'); chrome.notify('CI failed', f.name || '', 'ci'); }
    else if (f.type === 'interrupt' || f.type === 'compact') sim.onFx(f);
    if (f.type === 'talk' && f.talk.type === 'handback') {
      const a = sim.ents.get(f.talk.from);
      chrome.toast(`${a ? nameOf(a.data) : 'An agent'} handed back${f.talk.text ? ': ' + f.talk.text : ''}`, null, a ? a.type : null);
    }
  }
  if (seenFx.size > 500) seenFx.clear();
  wake(true);
}

function connect() {
  const es = new EventSource('/events');
  let first = true;
  const conn = $('conn');
  es.addEventListener('open', () => { conn.classList.add('on'); conn.querySelector('span').textContent = 'Live'; });
  es.addEventListener('error', () => { conn.classList.remove('on'); conn.querySelector('span').textContent = 'Reconnecting'; });
  es.addEventListener('state', (ev) => { const s = JSON.parse(ev.data); onState(s, first); first = false; });
  es.addEventListener('fx', (ev) => onFx(JSON.parse(ev.data)));
}

function pointerSetup() {
  for (const c of [$('gl'), $('plan')]) {
    let down = null;
    c.addEventListener('pointerdown', (ev) => { down = { x: ev.clientX, y: ev.clientY }; });
    c.addEventListener('pointerup', (ev) => {
      if (!down || ev.button !== 0 || Math.hypot(ev.clientX - down.x, ev.clientY - down.y) > 6) return;
      const v = view();
      if (v !== s3) { app.select(v.pick(ev.clientX, ev.clientY), true); return; }
      const h = s3.pickAny(ev.clientX, ev.clientY);
      if (!h) return app.select(null);
      if (h.ent) { s3.greet(h.ent); return app.select(h.ent, true); }
      if (h.pet) { const p = sim.pets.list.find((q) => q.id === h.pet); app.selectObject({ kind: 'pet', id: h.pet, label: { dog: 'Biscuit the office dog', cat: 'Miso the office cat', rabbit: 'Clover the office rabbit' }[p.kind], x: p.pos.x, y: 0.4, z: p.pos.z, r: 0.6 }); s3.flyTo(s3.viewFor('agent', [p]), p.id); wake(true); return; }
      if (h.obj) return app.selectObject(h.obj);
      if (h.outdoor) return app.selectObject(h.outdoor);
      app.select(null); s3.frame(h.floor.x, 0, h.floor.z, 12); wake(true);
    });
    if (!phone) c.addEventListener('pointermove', (ev) => {
      if (ev.buttons) return;
      const id = view().pick(ev.clientX, ev.clientY);
      if (id !== chrome.hover) { chrome.hover = id; c.style.cursor = id ? 'pointer' : ''; wake(true); }
    });
  }
  addEventListener('keydown', (ev) => {
    if (ev.ctrlKey || ev.metaKey || ev.altKey || (ev.target && /INPUT|TEXTAREA|SELECT/.test(ev.target.tagName))) return;
    if (ev.key === 'Escape') app.select(null);
    else if (ev.key === 'f' || ev.key === 'F') app.stop('overview');
    else if (ev.key === 'v' || ev.key === 'V') setMode(app.mode === '3d' ? 'plan' : '3d');
  });
  $('btn-view').addEventListener('click', () => setMode(app.mode === '3d' ? 'plan' : '3d'));
  $('btn-over').addEventListener('click', () => app.stop('overview'));
  $('btn-day').addEventListener('click', () => setDay(DAY_NEXT[app.dayMode]));
}

function resize() {
  app.vw = innerWidth; app.vh = innerHeight;
  applyPad();
  plan.resize(app.vw, app.vh);
  if (s3) s3.resize(app.vw, app.vh);
  wake(true);
}

mq.addEventListener('change', () => { app.reduce = sim.reduce = plan.reduce = mq.matches; if (s3) s3.reduce = mq.matches; wake(true); });
plan.reduce = app.reduce;
document.addEventListener('visibilitychange', () => { if (!document.hidden) wake(true); });
addEventListener('resize', resize);
setInterval(() => { if (document.hidden) return; chrome.strip(sim); chrome.renderPanel(sim, app.selected); if (sim.data && !raf) chrome.tags(sim, view(), app.selected); }, 1000);

window.__floor = { sim, app, chrome, get view() { return view(); }, get s3() { return s3; }, renders: 0 };
(async () => {
  try { await Promise.race([Promise.all([document.fonts.load('600 16px Geist'), document.fonts.load('500 16px "JetBrains Mono"')]), new Promise((r) => setTimeout(r, 1500))]); } catch {}
  setDay(app.dayMode);
  resize();
  pointerSetup();
  await setMode(app.mode);
  chrome.renderPanel(sim, null, true);
  connect();
})();
