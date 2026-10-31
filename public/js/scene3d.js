import * as THREE from 'three';
import { OrbitControls } from '/vendor/OrbitControls.js';
import { PL, SITE, OWNER_DOOR, OWNER_IN, GAMER, LAB_WALL, MEET_SCREEN, BREAKOUT, HOLD, GYM } from './layout.js';
import { syncGym, clockOf } from './gym3d.js';
import { working, setAt } from './workout.js';
import { drawStream } from './stream3d.js';
import { RUSH_K, BACK_K } from './gamer.js';
import { TONE, toneOf, WORKING, BLOCK_ZONE, BLOCK_LABEL } from './sim.js';
import { BUS, FADE_MS } from './rest.js';
import { nameOf } from './personas.js';
import { buildOffice, TILE, canvasTex, chair, C } from './office3d.js';
import { Figure, badgeMat } from './figure.js';
import { Kit, G, damp, hash } from './kit3d.js';
import { makeGrid } from './grid.js';
import { PetFigure } from './pet3d.js';
import { BOWL, SUN } from './pets.js';
import { FOOS, PONG } from './acts.js';

const FONT = 'Geist, system-ui, sans-serif';
const MONO = '"JetBrains Mono", ui-monospace, monospace';
const ease = (k) => 1 - Math.pow(1 - k, 3);
const smooth = (a, b, x) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
const base = (p) => (p || '').split(/[\\/]/).pop();
const FPS = 60;
const LIFE = 60;
const angDiff = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
const clampL = (v) => Math.max(-1.0, Math.min(1.0, v));
const finiteV = (v) => !!v && Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z);
const RUN_COLS = ['#6d597a', '#2a9d8f', '#e76f51', '#457b9d', '#bc6c25'];
const runCol = (id) => RUN_COLS[hash(id) % RUN_COLS.length];
const SIT_GESTURE = new Set(['sitSide', 'reshuffle']);
const GESTURE_POSE = { huddle: 'huddle', place: 'place', thumbsUp: 'thumbsUp', thumbsDown: 'thumbsDown', ask: 'talk', nod: 'nod', give: 'give', reshuffle: 'reshuffle', sitSide: 'lean' };
const DESK_POSE = { editing: 'type', reading: 'chin', running: 'watch', permission: 'wave', delegating: 'fold', blocked: 'fold', error: 'headhands', idle: 'lean' };
const LOUNGE_POSE = { sofa: ['sofa', true], coffee: ['sip', false], window: ['window', false], chat: ['stand', false] };
const PLANE_TYPES = new Set(['brief', 'handback', 'question', 'reply', 'review', 'help', 'note', 'instruction', 'answer']);

const planeGeo = (() => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.22, -0.16, 0.02, -0.14, 0, 0, -0.08, 0, 0, 0.22, 0, 0, -0.08, 0.16, 0.02, -0.14, 0, 0, 0.22, 0, -0.06, -0.1, 0, 0, -0.08], 3));
  g.computeVertexNormals();
  return g;
})();
const planeMat = new THREE.MeshLambertMaterial({ color: '#ffffff', side: THREE.DoubleSide, emissive: '#ffffff', emissiveIntensity: 0.3 });
const rippleGeo = new THREE.RingGeometry(0.5, 0.58, 40).rotateX(-Math.PI / 2);

export class Scene3D {
  constructor(canvas, sim, opts) {
    this.sim = sim; this.canvas = canvas; this.phone = opts.phone; this.reduce = false; this.is3d = true; this.ready = false;
    const q = new URLSearchParams(location.search);
    this.stats = q.has('stats');
    const r = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', stencil: false });
    if (!r.getContext()) throw new Error('no webgl');
    this.prCap = Math.min(this.phone ? 1.5 : 2, devicePixelRatio || 1);
    this.pr = this.prCap;
    r.setPixelRatio(this.pr);
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.05;
    r.outputColorSpace = THREE.SRGBColorSpace;
    this.shadows = !this.phone && q.get('shadows') !== '0';
    r.shadowMap.enabled = this.shadows; r.shadowMap.type = THREE.PCFShadowMap; r.shadowMap.autoUpdate = false;
    r.info.autoReset = false;
    this.r = r;
    this.scene = new THREE.Scene();
    this.cam = new THREE.PerspectiveCamera(30, 1, 1, 500);
    this.target = new THREE.Vector3(0, 0, 0);
    this.cam.position.set(46, 58, 64);
    this.cam.lookAt(this.target);
    this.hemi = new THREE.HemisphereLight('#ffffff', '#b9c2cc', 1.3);
    this.sun = new THREE.DirectionalLight('#fff4e6', 1.9);
    this.sun.position.set(-22, 40, 26); this.sun.target.position.set(0, 0, 0);
    if (this.shadows) {
      this.sun.castShadow = true;
      const sc = this.sun.shadow.camera; sc.left = -42; sc.right = 42; sc.top = 26; sc.bottom = -26; sc.near = 5; sc.far = 110;
      this.sun.shadow.mapSize.set(2048, 2048); this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = 0.04; this.sun.shadow.radius = 4;
    }
    this.scene.add(this.hemi, this.sun, this.sun.target);
    this.dynamic = new THREE.Group(); this.scene.add(this.dynamic);
    this.figs = new Map(); this.desks = new Map(); this.noteMeshes = []; this.threadObjs = []; this.vehicles = []; this.rising = []; this.flights = []; this.ripples = []; this.chairs = new Map();
    this.seenThreads = new WeakSet();
    this.renders = 0; this.camGoal = null; this.need = true;
    this.perf = { calls: 0, tris: 0, ms: 0, pr: this.pr };
    this.frustum = new THREE.Frustum(); this.sph = new THREE.Sphere(new THREE.Vector3(), 1.6); this.pv = new THREE.Matrix4(); this.tv = new THREE.Vector3();
    if (!this.phone) {
      this.controls = new OrbitControls(this.cam, canvas);
      this.controls.target.copy(this.target);
      this.controls.enableDamping = true; this.controls.dampingFactor = 0.12;
      this.controls.screenSpacePanning = false;
      this.controls.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE };
      this.controls.minDistance = 5; this.controls.maxDistance = 160;
      this.controls.minPolarAngle = 0.28; this.controls.maxPolarAngle = 1.22;
      this.controls.addEventListener('change', () => { this.need = true; if (this.onWake) this.onWake(); });
      this.controls.addEventListener('start', () => { this.camGoal = null; this.follow = null; this.userMoving = true; });
      this.controls.addEventListener('end', () => { this.userMoving = false; });
    }
    this.raycaster = new THREE.Raycaster();
    if (this.stats) { this.statsEl = document.createElement('pre'); this.statsEl.style.cssText = 'position:fixed;left:8px;bottom:56px;z-index:50;margin:0;padding:6px 8px;font:500 11px/1.4 ui-monospace,monospace;background:rgba(20,22,26,.78);color:#e8eaed;border-radius:6px;pointer-events:none'; document.body.appendChild(this.statsEl); }
  }

  async init(onProgress) {
    if (onProgress) onProgress(0.3);
    Kit.rec = [];
    this.H = buildOffice(this.scene, this.sim.L, { shadows: this.shadows });
    this.doorGlow = new THREE.Mesh(new THREE.CircleGeometry(1.2, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: TONE.amber, transparent: true, opacity: 0.28, depthWrite: false, toneMapped: false }));
    this.doorGlow.position.set(OWNER_IN.x - 0.2, 0.05, OWNER_IN.z); this.doorGlow.visible = false; this.doorGlow.renderOrder = 1;
    this.scene.add(this.doorGlow);
    const dt = canvasTex(512, 320);
    this.detail = { tex: dt, key: '', slot: null, mesh: new THREE.Mesh(new THREE.PlaneGeometry(this.H.screens.MON.w, this.H.screens.MON.h), new THREE.MeshBasicMaterial({ map: dt, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })) };
    this.detail.mesh.matrixAutoUpdate = false; this.detail.mesh.visible = false; this.scene.add(this.detail.mesh);
    this.pets = this.sim.pets.list.map((p) => { const f = new PetFigure(p); this.dynamic.add(f.root); return f; });
    const bk = new Kit();
    bk.add(G.cyl(0.17, 0.13, 0.08, 16), '#3d5a80', BOWL.x, 0.04, BOWL.z);
    bk.add(G.cyl(0.13, 0.13, 0.01, 16), '#9cc3e0', BOWL.x, 0.08, BOWL.z, { cast: false });
    bk.add(G.cyl(0.15, 0.12, 0.07, 16), '#c44536', BOWL.x, 0.035, BOWL.z + 0.42);
    this.scene.add(bk.build(this.shadows));
    const sg = new THREE.PlaneGeometry(SUN.w, SUN.d).rotateX(-Math.PI / 2);
    const sp = sg.attributes.position; for (let i = 0; i < sp.count; i++) sp.setX(i, sp.getX(i) + sp.getZ(i) * 0.6);
    this.sunMat = new THREE.MeshBasicMaterial({ color: '#fff3c4', transparent: true, opacity: 0.35, depthWrite: false, toneMapped: false });
    this.sunbeam = new THREE.Mesh(sg, this.sunMat); this.sunbeam.position.set(SUN.x, 0.04, SUN.z); this.sunbeam.renderOrder = 1; this.scene.add(this.sunbeam);
    this.buildGames();
    this.sim.L.grid = makeGrid(Kit.rec, { x0: SITE.x0 - 0.5, z0: SITE.z0 - 0.5, x1: SITE.x1 + 0.5, z1: SITE.z1 + 0.5 });
    Kit.rec = null;
    this.applyDaylight(true);
    if (onProgress) onProgress(1);
    this.shadowDirty = true;
    this.ready = true; this.need = true;
  }

  hourNow() {
    if (this.dayMode === 'day') return 12;
    if (this.dayMode === 'night') return 22;
    const q = new URLSearchParams(location.search).get('hour');
    if (q != null && q !== '' && !Number.isNaN(Number(q))) return Number(q);
    const d = new Date(); return d.getHours() + d.getMinutes() / 60;
  }
  applyDaylight(force) {
    const h = this.hourNow();
    const r = this.restDim || 0, ra = Math.min(1, r), rb = Math.max(0, r - 1);
    const key = Math.round(h * 6) + ':' + (this.sim.braking ? 1 : 0) + ':' + (this.dayMode || '') + ':' + Math.round(r * 50);
    if (!force && key === this.dayKey) return;
    this.dayKey = key;
    const day = smooth(6.2, 7.8, h) * (1 - smooth(18.2, 19.8, h)) * (1 - 0.85 * ra);
    this.night = 1 - day;
    const brake = this.sim.braking ? 0.8 : 1;
    const bg = new THREE.Color('#dfe7ee').lerp(new THREE.Color('#141b26'), this.night).lerp(new THREE.Color('#05070a'), rb);
    this.scene.background = bg;
    this.hemi.color.set('#ffffff').lerp(new THREE.Color('#fff0d8'), this.night);
    this.hemi.groundColor.set('#b9c2cc').lerp(new THREE.Color('#7a6c5a'), this.night);
    this.hemi.intensity = (1.45 - 0.05 * day) * brake * (1 - 0.35 * ra) * (1 - 0.65 * rb);
    this.sun.color.set('#fff4e6').lerp(new THREE.Color('#ffe6c4'), this.night);
    this.sun.intensity = (0.5 + 0.85 * day) * brake * (1 - 0.4 * ra) * (1 - 0.75 * rb);
    this.r.toneMappingExposure = 1.0;
    const H = this.H;
    if (H) {
      H.outMat.color.set('#ffffff').lerp(new THREE.Color('#3c4352'), this.night);
      H.night.group.visible = this.night > 0.05 && rb < 0.98;
      H.night.poolMat.opacity = 0.32 * this.night * (1 - 0.55 * ra) * (1 - rb);
    }
    if (this.sunMat) { this.sunMat.opacity = 0.38 * day; this.sunbeam.visible = day > 0.05; }
    if (force) this.shadowDirty = true;
    this.need = true;
  }

  pose(f, e, t) {
    const st = e.data.state, P = f.P;
    const atHome = !e.script && !e.path && (e.slot || e.seat != null);
    P.pose = 'stand'; P.sit = false; P.walk = false; P.hold = e.hold || null; P.look = null; P.say = false; P.listen = false; P.petLook = null;
    P.hopKick = false; P.shakeKick = false; P.flinchKick = false; P.pace = false; P.gfx = null; P.freeze = false; P.tap = null; P.rush = 0; P.snap = false; P.alert = false; P.alertK = 0; P.sweat = false; P.greet = null; P.hard = false; P.catch = false; P.cheer = false; P.swing = 0; P.zzz = false; P.lie = false; P.low = false; P.bed = false; P.tired = false; P.yawn = 0; P.ex = null; P.exT = 0; P.wipe = false; P.blanket = false; P.handOut = null; P.arm = null;
    const rp = this.sim.rest.pose(e, t);
    if (rp) { P.pose = rp.pose; P.sit = rp.sit; P.zzz = !!rp.zzz; P.lie = !!rp.lie; P.low = !!rp.low; P.bed = !!rp.bed; P.blanket = !!rp.blanket; return P; }
    if (e.kind === 'owner') return this.ownerPose(e, t, P);
    if (e.kind === 'gf') return this.partnerPose(e, t, P);
    if (e.skel && !e.path) { P.pose = 'slump'; P.sit = !!(e.slot || (e.seat != null && LOUNGE_POSE[(this.sim.L.lounge[e.seat] || {}).act] && LOUNGE_POSE[this.sim.L.lounge[e.seat].act][1])); return P; }
    if (e.reviveAt && t - e.reviveAt < 2600 && !e.path) { P.pose = t - e.reviveAt > 1500 ? 'stretch' : 'stand'; return P; }
    if (e.path && !(e.pauseUntil > t)) { P.pose = 'walk'; P.walk = true; return P; }
    if (e.gesture && e.gesture.name !== 'flinch') {
      P.pose = GESTURE_POSE[e.gesture.name] || 'talk';
      P.sit = SIT_GESTURE.has(e.gesture.name) && (atHome || e.gesture.name === 'sitSide');
      return P;
    }
    if (e.script) { P.pose = e.bubble ? 'talk' : e.hold ? 'hold' : 'stand'; return P; }
    const act = e.act;
    if (act && act.arrived && act.spot && act.kind !== 'roam') {
      const pet = e.patBy ? this.petById(e.patBy) : null;
      if (pet && !pet.path && pet.anim === 'beg') { P.pose = 'pat'; pet.patted = true; return P; }
      const k = act.kind;
      if (k === 'foos') { P.pose = 'foos'; P.cheer = !!(this.games && this.games.cheerSide != null && t < this.games.cheerUntil && (act.spot.yaw === 0 ? 0 : 1) === this.games.cheerSide); }
      else if (k === 'pong') { P.pose = 'paddle'; P.hold = 'paddle'; P.swing = this.games ? this.games.swing[act.spot.yaw > 0 ? 0 : 1] : 0; }
      else if (k === 'coffee') { P.pose = 'sip'; P.hold = 'mug'; }
      else if (k === 'library') P.pose = 'chin';
      else if (k === 'gym') this.gymPose(e, f, t, P, act.spot);
      else if (k === 'cooler') { P.pose = 'sip'; P.hold = 'mug'; P.sweat = !this.reduce; }
      else if (k === 'ci') {
        P.pose = 'fold'; P.cheer = t < (this.sim.celebrateUntil || 0);
        P.look = Math.sin(t / 1000 * 0.6 + f.phase * 3) > 0.75 ? 0.7 * Math.sign(Math.sin(f.phase * 7)) : null;
      }
      else P.pose = 'stand';
      return P;
    }
    if (act && act.kind === 'stretch' && !e.path) { P.pose = 'stretch'; return P; }
    if (st === 'owner') { P.pose = 'waveL'; P.hold = 'card'; return P; }
    if ((st === 'lounge' || e.kind === 'roster') && e.seat != null) {
      const s = this.sim.L.lounge[e.seat];
      const ls = (s && LOUNGE_POSE[s.act]) || LOUNGE_POSE.chat;
      P.pose = ls[0]; P.sit = ls[1]; if (ls[0] === 'sip') P.hold = 'mug';
      const pet = e.patBy ? this.petById(e.patBy) : null;
      if (pet && !pet.path && pet.anim === 'beg') { P.pose = 'pat'; P.hold = null; P.look = 0; pet.patted = true; return P; }
      const o = f.partner && this.sim.ents.get(f.partner);
      if (o) {
        P.look = clampL(angDiff(e.yaw, Math.atan2(o.pos.x - e.pos.x, o.pos.z - e.pos.z)));
        const period = 3.2 + (f.pairSeed % 7) * 0.2, turn = Math.floor((t / 1000 + f.pairSeed) / period) % 4;
        if (turn !== 3) { P.say = (turn % 2 === 0) === f.pairFirst; P.listen = !P.say; }
      }
      return P;
    }
    const run = e.slot && e.kind === 'live' ? this.sim.runOf(e) : null;
    if (atHome && run && this.sim.runZone.has(run.id)) {
      P.sit = !e.slot.stand && !e.slot.present;
      if (e.slot.present) P.pose = 'present';
      else if (st === 'reading' && !this.reduce && P.sit && !e.slot.extra) { P.pace = true; P.pose = 'chin'; }
      else { P.pose = DESK_POSE[st] || 'lean'; if (!P.sit && P.pose !== 'type' && P.pose !== 'chin') P.pose = 'stand'; }
      const list = this.wfMembers && this.wfMembers.get(run.id);
      if (list && list.length > 1 && !run.wrapping) {
        const sp = list[Math.floor(t / 3400 + (hash(run.id) % 7)) % list.length];
        if (sp === e) P.say = true;
        else { P.listen = true; P.look = clampL(angDiff(e.yaw, Math.atan2(sp.pos.x - e.pos.x, sp.pos.z - e.pos.z))); }
      }
      return P;
    }
    if (atHome && e.slot) {
      P.pose = DESK_POSE[st] || 'lean'; P.sit = !e.slot.stand;
      if (this.sim.ciState === 'running' && e.kind === 'live') P.petLook = clampL(angDiff(e.yaw, Math.atan2(-20.5 - e.pos.x, 9.75 - e.pos.z)));
      if (e.slot.stand && P.pose !== 'type') { P.pose = st === 'reading' ? 'chin' : 'hold'; P.hold = 'clipboard'; }
      const list = this.sim.pets.list;
      for (let i = 0; i < list.length; i++) { const p = list[i]; if (p.target === e.id && p.act === 'worker' && !p.path) P.petLook = clampL(angDiff(e.yaw, Math.atan2(p.pos.x - e.pos.x, p.pos.z - e.pos.z))); }
    }
    return P;
  }
  // One set per station: work on the shared clock, then a towel wipe; the machine reads the same clock.
  gymPose(e, f, t, P, s) {
    if (e.pauseUntil > t) { P.pose = 'stand'; return; }
    const T = clockOf(s, t / 1000), on = working(T), ph = setAt(T);
    P.sweat = !this.reduce && s.ex !== 'yoga' && ph > 6;
    if (s.ex === 'run') { P.pose = 'walk'; P.walk = true; P.rush = on ? 2.2 : 1; if (!on) { P.wipe = true; P.hold = 'towel'; } return; }
    P.pose = 'ex'; P.ex = s.ex; P.exT = T;
    if (s.ex === 'curl' && on) P.hold = 'dumbbell';
    if (!on && s.ex !== 'yoga' && s.ex !== 'bench') { P.wipe = true; P.hold = 'towel'; }
  }
  // Girlfriend: reading or sketching on the bean bag, the beats beside his chair, the hug, hand in hand on the way to the bus.
  partnerPose(e, t, P) {
    const Pt = this.sim.partner, Gm = this.sim.gamer, b = Pt.beat, reduce = this.reduce;
    const look = (x, z) => Math.max(-1.1, Math.min(1.1, angDiff(e.yaw, Math.atan2(x - e.pos.x, z - e.pos.z))));
    if (Pt.held) { P.walk = !!e.heldWalk; P.pose = P.walk ? 'walk' : 'stand'; P.handOut = Pt.handSide === 'L' ? 'R' : Pt.handSide === 'R' ? 'L' : null; return P; }
    if (e.path && !(e.pauseUntil > t)) { P.pose = 'walk'; P.walk = true; return P; }
    if (Pt.hugT0 && Gm.phase === 'hug') { P.pose = 'hug'; return P; }
    if (b && b.stage === 'do') {
      if (b.kind === 'pat') P.pose = 'shoulder';
      else if (b.kind === 'ruffle') P.pose = 'ruffle';
      else if (b.kind === 'five') P.pose = 'five';
      else if (b.kind === 'give') P.pose = 'give';
      else { P.pose = 'ex'; P.ex = 'kneel'; if (b.kind === 'hands') P.handOut = 'R'; }
      return P;
    }
    if (b && b.kind === 'cheer') { P.pose = 'clap'; if (!b.hopped && t - b.t0 > 160) { b.hopped = true; P.hopKick = true; } return P; }
    if (Pt.pressed && t - Pt.pressed < 800) { P.pose = 'place'; P.look = 0; return P; }
    const seated = Pt.atHome();
    if (t < Pt.pointUntil) { P.pose = 'point'; P.sit = seated; P.low = seated; P.look = look(OWNER_DOOR.x, OWNER_DOOR.z); return P; }
    if (seated) {
      P.pose = 'read'; P.sit = true; P.low = true; P.hold = Pt.prop;
      if (!reduce && Math.sin(t / 1000 * 0.33 + 1.2) > 0.82) { const O = this.sim.ents.get('owner'); P.look = look(O.pos.x, O.pos.z); }
    }
    return P;
  }
  // Owner as a streamer: playing, the notice and pause beats, the rush, at the door glancing back at the game.
  ownerPose(e, t, P) {
    const Gm = this.sim.gamer, ph = Gm.phase, el = t - Gm.t0, seated = Gm.seated();
    const look = (x, z) => Math.max(-1.25, Math.min(1.25, angDiff(e.yaw, Math.atan2(x - e.pos.x, z - e.pos.z))));
    const Pt = this.sim.partner;
    if (Pt.held) P.handOut = Pt.handSide;
    P.sweat = ph === 'rise' || ph === 'rush' || ph === 'door' || ph === 'leave' || ph === 'back';
    if (e.path && !(e.pauseUntil > t)) {
      P.pose = 'walk'; P.walk = true; P.hold = null;
      P.rush = ph === 'rush' ? RUSH_K : ph === 'back' ? BACK_K : 0;
      const k = e.pd / (e.path.L || 1);
      if (ph === 'rush' && k > 0.45 && k < 0.7 && !this.reduce) P.look = look(GAMER.desk.x, GAMER.desk.z) * 0.8;
      return P;
    }
    if (e.gesture) { P.pose = GESTURE_POSE[e.gesture.name] || 'talk'; P.sit = seated; if (seated) P.hold = null; return P; }
    if (seated && ph !== 'rest') {
      P.pose = 'game'; P.sit = true; P.hold = null;
      if (ph === 'play') {
        const fx = Gm.fx, b = Pt.beat; if (fx) P.gfx = { kind: fx.kind, e: (t - fx.t0) / 1000 };
        if (b && b.stage === 'do') P.arm = b.kind === 'ruffle' ? 'ruffled' : b.kind === 'five' ? 'five' : b.kind === 'hands' ? 'hand' : null;
        if (t < (Gm.sipUntil || 0)) { P.pose = 'sip'; P.hold = 'mug'; }
      }
      else if (ph === 'notice') { P.freeze = true; P.look = look(OWNER_DOOR.x, OWNER_DOOR.z); P.snap = true; P.alert = true; P.alertK = el / 160; }
      else if (ph === 'pause') { P.freeze = true; P.look = look(OWNER_DOOR.x, OWNER_DOOR.z) * 0.6; P.tap = el / 260; P.alert = el < 300; P.alertK = 1; }
      else P.freeze = true;
      return P;
    }
    if (ph === 'rest') { if (seated) { P.pose = 'game'; P.sit = true; P.freeze = true; P.hold = null; } return P; }
    if (ph === 'hug') { P.pose = 'hug'; P.hold = null; return P; }
    if (ph === 'rise') { P.look = look(OWNER_DOOR.x, OWNER_DOOR.z); return P; }
    P.pose = 'read'; P.hold = 'tablet';
    if (!this.reduce && (t / 1000 + 0.6) % 3.8 < 0.9) P.look = look(GAMER.desk.x, GAMER.desk.z);
    return P;
  }
  petById(id) { const l = this.sim.pets.list; for (let i = 0; i < l.length; i++) if (l[i].id === id) return l[i]; return null; }

  // Pairs resting lounge figures with their nearest free neighbour so they can take turns talking.
  pairUp() {
    const wm = this.wfMembers || (this.wfMembers = new Map());
    for (const l of wm.values()) l.length = 0;
    for (const e of this.sim.ents.values()) {
      const r = e.slot && e.kind === 'live' ? this.sim.runOf(e) : null;
      if (!r || !this.sim.runZone.has(r.id) || e.path || e.script) continue;
      let l = wm.get(r.id); if (!l) { l = []; wm.set(r.id, l); }
      l.push(e);
    }
    for (const l of wm.values()) l.sort((a, b) => (a.id < b.id ? -1 : 1));
    const rest = this._rest || (this._rest = []);
    rest.length = 0;
    for (const [id, f] of this.figs) {
      f.partner = null;
      const e = this.sim.ents.get(id);
      if (e && f.root.visible && !e.slot && e.seat != null && !e.path && !e.script && !e.gesture && !e.patBy) rest.push(e);
    }
    for (let i = 0; i < rest.length; i++) {
      const a = rest[i], fa = this.figs.get(a.id);
      if (fa.partner) continue;
      let best = null, bd = 2.4;
      for (let j = i + 1; j < rest.length; j++) {
        const b = rest[j];
        if (this.figs.get(b.id).partner) continue;
        const d = Math.hypot(a.pos.x - b.pos.x, a.pos.z - b.pos.z);
        if (d < bd) { bd = d; best = b; }
      }
      if (!best) continue;
      const fb = this.figs.get(best.id);
      fa.partner = best.id; fb.partner = a.id;
      fa.pairSeed = fb.pairSeed = Math.round((fa.phase + fb.phase) * 7);
      fa.pairFirst = a.id < best.id; fb.pairFirst = !fa.pairFirst;
    }
  }

  sync(t) {
    if (!this.ready) return 0;
    const sim = this.sim;
    const dt = Math.min(0.1, Math.max(0, (t - (this.lt || t)) / 1000)); this.lt = t;
    this.frustum.setFromProjectionMatrix(this.pv.multiplyMatrices(this.cam.projectionMatrix, this.cam.matrixWorldInverse));
    const seen = this._seen || (this._seen = new Set()), deskOwner = this._owners || (this._owners = new Map());
    seen.clear(); deskOwner.clear();
    if (sim.dirty || t - (this.pairAt || 0) > 1000) { this.pairAt = t; this.pairUp(); }
    let amb = 0, waiting = false;
    const ts = t / 1000;
    const tired = sim.tired && !this.reduce;
    amb = Math.max(amb, this.syncRest(t, dt));
    this.applyDaylight(false);
    for (const e of sim.ents.values()) {
      let f = this.figs.get(e.id);
      // Figures use a contact blob instead of casting into the shadow map, so the map only re-renders when the building changes.
      if (!f) { f = new Figure(e, { TONE, blob: true }); this.dynamic.add(f.root); this.figs.set(e.id, f); f.commit(); }
      seen.add(e.id);
      const vis = sim.visible(e);
      if (f.root.visible !== vis) f.root.visible = vis;
      if (!vis) continue;
      const st = e.data.state, tn = toneOf(st);
      if (st === 'owner') waiting = true;
      const P = this.pose(f, e, t);
      if (f.prevState !== undefined && f.prevState !== st) {
        if (st === 'lounge' && (WORKING.has(f.prevState) || f.prevState === 'delegating' || f.prevState === 'idle')) { f.doneUntil = t + 4000; P.hopKick = true; }
        if (st === 'blocked' || st === 'error') { P.shakeKick = true; f.shakeAt = t; }
      }
      f.prevState = st;
      if (st === 'blocked' && !this.reduce && t - (f.shakeAt || 0) > 7000) { P.shakeKick = true; f.shakeAt = t; }
      if (e.gesture && e.gesture.name === 'flinch' && f.flinchT0 !== e.gesture.t0) { f.flinchT0 = e.gesture.t0; P.flinchKick = true; }
      let moved = false, px = e.pos.x, pz = e.pos.z, pyaw = e.yaw;
      if (P.pace) {
        const s = e.slot, fx = Math.sin(s.yaw), fz = Math.cos(s.yaw), rx = Math.cos(s.yaw), rz = -Math.sin(s.yaw), w = ts * 0.45 + f.phase;
        const off = Math.sin(w) * 0.55, v = Math.cos(w);
        px = s.x - fx * 0.95 + rx * off; pz = s.z - fz * 0.95 + rz * off;
        if (Math.abs(v) > 0.3) { P.pose = 'walk'; P.walk = true; P.sit = false; pyaw = Math.atan2(rx * Math.sign(v), rz * Math.sign(v)); } else { P.sit = false; pyaw = s.yaw; }
        P.say = false; P.look = null;
      }
      let py = 0;
      if (e.fadeT0) {
        const k = Math.min(1, (t - e.fadeT0) / FADE_MS), into = e.fadeDir < 0 ? k : 1 - k;
        py = 0.24 * Math.min(1, into * 2.5); pz += 0.5 * into; f.setFade(1 - into); amb = FPS;
      } else if (f.fadeMat) f.setFade(1);
      if (f.root.position.x !== px || f.root.position.z !== pz || f.root.position.y !== py || f.root.rotation.y !== pyaw) { f.root.position.set(px, py, pz); f.root.rotation.y = pyaw; moved = true; }
      const wr = e.kind === 'live' ? sim.runOf(e) : null;
      f.setWf(wr && sim.runZone.has(wr.id) ? runCol(wr.id) : null);
      const done = f.doneUntil && t < f.doneUntil;
      f.setBadge(done ? 'done' : tn === 'amber' ? 'amber' : tn === 'red' ? 'red' : st === 'reading' && e.slot && !e.script && !e.path ? 'think' : null, TONE);
      f.setRing(e.kind === 'live' && tn ? TONE[tn] : null);
      const sel = this.selected === e.id;
      f.sel.visible = sel;
      if (sel) { if (!f.selT) f.selT = t; const kk = this.reduce ? 1 : Math.min(1, (t - f.selT) / 420); f.sel.scale.setScalar(1 + 0.3 * (1 - ease(kk))); if (kk < 1) amb = FPS; } else f.selT = 0;
      if (e.slot && e.kind === 'live' && st !== 'lounge') deskOwner.set(e.slot.key, e);
      if (!this.inViewXZ(e.pos.x, e.pos.z) && !f.busy) { if (moved) f.commit(); continue; }
      const cx = this.cam.position.x - e.pos.x, cy = this.cam.position.y - 1, cz = this.cam.position.z - e.pos.z;
      f.setLod(cx * cx + cy * cy + cz * cz < 15 * 15);
      if (f.hardUntil > t && !f.waveT0) { P.hard = true; amb = FPS; }
      P.catch = f.catchUntil > t;
      if (f.waveT0) {
        const g = f.greet, T = (t - f.waveT0) / 1000;
        if (T >= g.dur) f.waveT0 = 0;
        else {
          g.e = T; P.greet = g; amb = FPS;
          const cx = this.cam.position.x - f.root.position.x, cz = this.cam.position.z - f.root.position.z, hy = 1.55 - f.sit * 0.32;
          P.camLook = angDiff(f.root.rotation.y, Math.atan2(cx, cz)); P.camPitch = Math.atan2(this.cam.position.y - hy, Math.hypot(cx, cz));
          if (!g.quick && g.lvl === 1 && P.walk) { P.walk = false; P.pose = 'stand'; }
        }
      }
      const sk = e.skel ? (this.reduce ? 1 : Math.min(1, (t - e.skelAt) / 4000)) : e.reviveAt && t - e.reviveAt < 1800 && !this.reduce ? Math.max(0, 1 - (t - e.reviveAt) / 1500) : 0;
      if (sk > 0 || f.skel) { f.setSkeleton(sk); if (sk > 0 && sk < 1) amb = FPS; }
      if (tired && e.kind !== 'owner' && e.kind !== 'gf' && !P.ex && !e.skel && !e.fadeT0 && !P.zzz && !P.lie) {
        P.tired = true;
        if (!P.walk && !P.greet && !P.cheer && !P.say) {
          const hh = hash(e.id), per = 110 + (hh % 70), ph = (ts + (hh % 997)) % per;
          if (ph < 2.6) { P.yawn = ph / 2.6; amb = FPS; }
        }
      }
      const sitBefore = f.sit;
      f.busy = f.pose(dt, ts, P, this.reduce);
      if ((f.busy && !P.pace && !(P.walk && !e.script && sim.acts.eligible(e))) || done && f.doneUntil - t > 3500) amb = FPS;
      else if (!this.reduce) amb = Math.max(amb, LIFE);
    }
    for (const [id, f] of this.figs) if (!seen.has(id)) { this.dynamic.remove(f.root); this.figs.delete(id); }
    amb = Math.max(amb, this.syncPets(dt, ts), this.syncGames(t), this.syncCiFx(t, dt), this.syncFire(t), this.syncRevive(t), this.syncHearts(t));
    if (syncGym(this.H.gym, sim.ents.values(), ts, dt, (x, z) => this.inViewXZ(x, z)) && !this.reduce) amb = Math.max(amb, LIFE);
    amb = Math.max(amb, this.syncScreens(t, deskOwner), this.syncStream(t), this.syncGauge(t));
    this.syncDetail(t);
    if (sim.dirty || t - (this.slowAt || 0) > 450) {
      this.slowAt = t;
      this.streamWaiting = waiting;
      this.doorGlow.visible = waiting;
      this.syncChairs();
      this.syncItems();
      this.syncCi(t);
      this.syncBoard();
      this.syncOverflow();
      this.syncRoom(t);
    }
    amb = Math.max(amb, this.syncNotes(t), this.syncThreads(t), this.syncRising(t), this.syncFlights(dt), this.syncVehicles(t));
    if (this.reduce) amb = 0;
    return amb;
  }

  // One canvas for the whole streamer room: about 12 Hz while the game runs and the room is on screen, else only on change.
  syncStream(t) {
    const S = this.H.stream, Gm = this.sim.gamer, mode = Gm.screen(), reduce = this.reduce;
    const key = mode + '|' + (this.streamWaiting ? 1 : 0) + '|' + (reduce ? 1 : 0) + '|' + (Gm.fx ? Gm.fx.t0 : 0);
    const anim = !reduce && mode !== 'off' && this.inViewXZ(GAMER.desk.x, GAMER.desk.z);
    const far = anim && this.cam.position.distanceTo(this.tv.set(GAMER.desk.x, 1.1, GAMER.desk.z)) > 30;
    const every = far ? 250 : mode === 'play' ? 83 : mode === 'paused' ? 166 : 500;
    if (key !== S.key || (anim && t - S.at > every)) { S.key = key; S.at = t; drawStream(S, { t, mode, reduce, fx: Gm.fx, waiting: this.streamWaiting }); this.need = true; }
    return anim ? (far ? 4 : 12) : 0;
  }

  // Small floating hearts from a pool of five sprites, drawn only while one is up.
  syncHearts(t) {
    const list = this.sim.hearts;
    if (!this.hearts) {
      if (!list.length) return 0;
      const c = document.createElement('canvas'); c.width = c.height = 64;
      const g = c.getContext('2d'); g.fillStyle = '#ef7f9f'; g.strokeStyle = 'rgba(255,255,255,0.9)'; g.lineWidth = 4;
      g.beginPath(); g.moveTo(32, 54); g.bezierCurveTo(4, 34, 8, 8, 24, 10); g.bezierCurveTo(30, 11, 32, 18, 32, 20); g.bezierCurveTo(32, 18, 34, 11, 40, 10); g.bezierCurveTo(56, 8, 60, 34, 32, 54); g.fill(); g.stroke();
      const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace;
      this.hearts = Array.from({ length: 5 }, () => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tx, transparent: true, depthWrite: false, toneMapped: false })); s.visible = false; s.renderOrder = 5; this.dynamic.add(s); return s; });
    }
    this.hearts.forEach((s, i) => {
      const h = list[i];
      s.visible = !!h;
      if (!h) return;
      const k = Math.min(1, (t - h.t0) / 2000), pop = Math.min(1, k / 0.12);
      s.position.set(h.x + Math.sin(k * 7 + i) * 0.08, h.y + k * 0.75, h.z); s.scale.setScalar(0.2 + 0.08 * pop); s.material.opacity = Math.min(1, (1 - k) * 2.5);
      s.updateMatrixWorld(true);
    });
    return list.length ? LIFE : 0;
  }

  syncPets(dt, ts) {
    let amb = 0;
    const list = this.sim.pets.list;
    for (let i = 0; i < this.pets.length; i++) {
      const pf = this.pets[i], p = list[i];
      pf.y = this.reduce ? p.y : damp(pf.y || 0, p.y, 7, dt);
      const party = !this.reduce && performance.now() < (this.sim.celebrateUntil || 0) ? Math.abs(Math.sin(ts * 7 + i)) * 0.25 : 0;
      const r = pf.root;
      const moved = r.position.x !== p.pos.x || r.position.z !== p.pos.z || r.rotation.y !== p.yaw || r.position.y !== pf.y;
      r.position.set(p.pos.x, pf.y + party, p.pos.z); r.rotation.y = p.yaw;
      if (!this.inViewXZ(p.pos.x, p.pos.z)) { if (moved) pf.commit(); p.patted = false; continue; }
      pf.pose(dt, ts, p, this.reduce);
      p.patted = false;
      if (!this.reduce && !(this.sim.rest.mode === 'away' && this.sim.rest.phase === 'gone')) amb = Math.max(amb, LIFE);
    }
    return amb;
  }

  buildGames() {
    const k = new Kit();
    k.push(FOOS.x, 0, FOOS.z);
    k.add(G.rbox(1.25, 0.22, 0.72, 0.03), '#2f6b4f', 0, 0.84, 0);
    k.add(G.box(1.15, 0.01, 0.62), '#3f8f62', 0, 0.955, 0, { cast: false });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.add(G.box(0.08, 0.74, 0.08), '#3a3f47', sx * 0.55, 0.37, sz * 0.3);
    k.pop();
    k.push(PONG.x, 0, PONG.z);
    k.add(G.box(2.4, 0.04, 1.32), '#2d5f8a', 0, 0.74, 0);
    k.add(G.box(2.4, 0.005, 0.02), '#f4f3f0', 0, 0.765, 0, { cast: false });
    k.add(G.box(0.02, 0.15, 1.4), '#e9ecef', 0, 0.84, 0);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.add(G.box(0.06, 0.72, 0.06), '#3a3f47', sx * 1.05, 0.36, sz * 0.55);
    k.pop();
    this.scene.add(k.build(this.shadows));
    for (const [kind, label, x, z, r] of [['foosball', 'Foosball table', FOOS.x, FOOS.z, 0.8], ['pingpong', 'Table tennis', PONG.x, PONG.z, 1.3], ['table', 'Breakout table', BREAKOUT.x, BREAKOUT.z, 0.6]]) this.H.picks.push({ id: kind + ':g', kind, label, x, y: 0.8, z, r, zone: this.sim.L.byId.get('play') });
    {
      const sk = new Kit();
      for (const s of this.sim.L.desks.get('breakout')) sk.add(G.cyl(0.18, 0.2, 0.06, 14), '#3a3f47', s.x + (BREAKOUT.x - s.x) * 0.25, 0.7, s.z + (BREAKOUT.z - s.z) * 0.25);
      for (const s of this.sim.L.desks.get('breakout')) sk.add(G.cyl(0.03, 0.03, 0.68, 6), C.frame, s.x + (BREAKOUT.x - s.x) * 0.25, 0.34, s.z + (BREAKOUT.z - s.z) * 0.25);
      sk.add(G.cyl(0.5, 0.5, 0.04, 22), C.wood, BREAKOUT.x, 1.06, BREAKOUT.z); sk.add(G.cyl(0.04, 0.04, 1.04, 8), C.frame, BREAKOUT.x, 0.53, BREAKOUT.z);
      this.scene.add(sk.build(this.shadows));
    }
    const rods = new THREE.Group(); rods.position.set(FOOS.x, 1.0, FOOS.z);
    for (let i = 0; i < 4; i++) {
      const rk = new Kit();
      rk.add(G.cyl(0.012, 0.012, 1.0, 6), '#c9ccd1', 0, 0, 0, { rx: Math.PI / 2, cast: false });
      for (let j = -1; j <= 1; j++) rk.add(G.box(0.04, 0.12, 0.05), i % 2 ? '#c44536' : '#3d5a80', 0, -0.05, j * 0.18, { cast: false });
      const rod = rk.build(false); rod.position.x = -0.45 + i * 0.3; rods.add(rod);
    }
    this.scene.add(rods);
    const ballGeo = new THREE.SphereGeometry(0.035, 10, 8);
    const fb = new THREE.Mesh(ballGeo, new THREE.MeshLambertMaterial({ color: '#f4f3f0' })); fb.position.set(FOOS.x, 0.99, FOOS.z); this.scene.add(fb);
    const pb = new THREE.Mesh(ballGeo, new THREE.MeshLambertMaterial({ color: '#f29e4c' })); pb.visible = false; this.scene.add(pb);
    this.games = { rods, fb, pb, swing: [0, 0], cheerSide: null, cheerUntil: 0, goalAt: 0 };
  }

  // Foosball and table tennis only animate while enough players stand at the table and it is in view.
  syncGames(t) {
    const g = this.games;
    if (!g) return 0;
    let foos = 0, pong = 0;
    for (const e of this.sim.ents.values()) { const a = e.act; if (a && a.arrived && !e.path) { if (a.kind === 'foos') foos++; else if (a.kind === 'pong') pong++; } }
    let amb = 0;
    const ts = t / 1000;
    let held = false;
    for (const e of this.sim.ents.values()) if (e.act && (e.act.kind === 'foos' || e.act.kind === 'pong') && e.pauseUntil > performance.now()) held = true;
    g.clock = (g.clock || 0) + (held ? 0 : Math.min(0.1, (t - (g.lt || t)) / 1000)); g.lt = t;
    const tc = g.clock;
    if (foos >= 2 && !this.reduce && this.inViewXZ(FOOS.x, FOOS.z)) {
      g.fb.position.set(FOOS.x + Math.sin(tc * 1.7) * 0.5, 0.99, FOOS.z + Math.sin(tc * 2.9) * 0.22);
      g.rods.rotation.x = 0;
      for (let i = 0; i < g.rods.children.length; i++) g.rods.children[i].rotation.z = Math.sin(tc * 6 + i) * 0.6;
      if (t > g.goalAt) { g.goalAt = t + 8000 + Math.random() * 8000; g.cheerSide = Math.random() < 0.5 ? 0 : 1; g.cheerUntil = t + 1800; }
      amb = Math.max(amb, LIFE);
    }
    if (pong >= 2 && !this.reduce && this.inViewXZ(PONG.x, PONG.z)) {
      const u = (tc * 0.8) % 2, dir = u < 1 ? 1 : -1, f = u < 1 ? u : u - 1;
      const x0 = PONG.x - 1.45, x1 = PONG.x + 1.45, x = dir > 0 ? x0 + (x1 - x0) * f : x1 - (x1 - x0) * f;
      g.pb.visible = true; g.pb.position.set(x, 0.95 + Math.sin(f * Math.PI) * 0.45, PONG.z + Math.sin(tc * 1.3) * 0.25);
      g.swing[0] = dir < 0 && f > 0.75 ? (f - 0.75) * 4 : dir > 0 && f < 0.2 ? 1 - f * 5 : 0;
      g.swing[1] = dir > 0 && f > 0.75 ? (f - 0.75) * 4 : dir < 0 && f < 0.2 ? 1 - f * 5 : 0;
      amb = Math.max(amb, LIFE);
    } else { g.pb.visible = false; g.swing[0] = g.swing[1] = 0; }
    return amb;
  }

  // Revival: a soft golden beam from above with a glow ring and sparkles while the bones fade back into the body.
  syncRevive(t) {
    if (!this.beam) {
      const mat = new THREE.MeshBasicMaterial({ color: '#ffe7a3', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.9, 6, 24, 1, true), mat); beam.visible = false; this.scene.add(beam);
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.35, 0.8, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#f2c14e', transparent: true, opacity: 0, depthWrite: false, toneMapped: false })); ring.visible = false; this.scene.add(ring);
      const sp = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(40 * 3), 3)), new THREE.PointsMaterial({ color: '#fff3c4', size: 0.09, transparent: true, depthWrite: false, toneMapped: false })); sp.visible = false; sp.frustumCulled = false; this.scene.add(sp);
      this.beam = { beam, ring, sp, mat };
    }
    const B = this.beam;
    let who = null;
    for (const e of this.sim.ents.values()) if (e.reviveAt && t - e.reviveAt < 2600) { who = e; break; }
    const on = !!who && !this.reduce;
    B.beam.visible = B.ring.visible = B.sp.visible = on;
    if (!on) return 0;
    const k = (t - who.reviveAt) / 2600, a = Math.sin(Math.min(1, k) * Math.PI);
    B.beam.position.set(who.pos.x, 3, who.pos.z); B.mat.opacity = 0.35 * a;
    B.ring.position.set(who.pos.x, 0.06, who.pos.z); B.ring.material.opacity = 0.6 * a; B.ring.scale.setScalar(1 + k * 0.6);
    const p = B.sp.geometry.attributes.position;
    for (let i = 0; i < 40; i++) { const ang = i * 2.4 + t / 600, r = 0.25 + (i % 5) * 0.12; p.setXYZ(i, who.pos.x + Math.cos(ang) * r, ((i * 0.37 + t / 900) % 2.4), who.pos.z + Math.sin(ang) * r); }
    p.needsUpdate = true; B.sp.material.opacity = a;
    return FPS;
  }

  // Failure fires: one small fire per office block that owns a failing job (never on the CI board). Each is
  // scaled with camera distance and ringed in red so it reads at overview; it shrinks while a fix team works.
  blockAnchor(b) {
    const A = this._anchors || (this._anchors = {});
    if (A[b] !== undefined) return A[b];
    let list = (this.sim.L.desks.get(BLOCK_ZONE[b]) || []).map((s) => s.desk);
    const half = { frontend: (d) => d.x < -11.6, backend: (d) => d.x > -11.6, database: (d) => d.x < 4.7, calc: (d) => d.x > 4.7 }[b];
    if (half) list = list.filter(half);
    if (!list.length) return (A[b] = null);
    const cx = list.reduce((s, d) => s + d.x, 0) / list.length, cz = list.reduce((s, d) => s + d.z, 0) / list.length;
    const d = list.reduce((m, q) => (Math.hypot(q.x - cx, q.z - cz) < Math.hypot(m.x - cx, m.z - cz) ? q : m));
    return (A[b] = { x: d.x, z: d.z });
  }
  makeFire() {
    if (!this.fireTex) {
      this.fireTex = {
        flame: canvasTex(64, 128, (g) => { const gr = g.createRadialGradient(32, 92, 4, 32, 80, 60); gr.addColorStop(0, 'rgba(255,240,170,1)'); gr.addColorStop(0.35, 'rgba(255,160,60,0.95)'); gr.addColorStop(0.8, 'rgba(220,70,40,0.35)'); gr.addColorStop(1, 'rgba(220,70,40,0)'); g.fillStyle = gr; g.beginPath(); g.moveTo(32, 4); g.quadraticCurveTo(62, 70, 32, 124); g.quadraticCurveTo(2, 70, 32, 4); g.fill(); }),
        smoke: canvasTex(64, 64, (g) => { const gr = g.createRadialGradient(32, 32, 2, 32, 32, 30); gr.addColorStop(0, 'rgba(120,120,120,0.55)'); gr.addColorStop(1, 'rgba(120,120,120,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); }),
        glow: canvasTex(64, 64, (g) => { const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,150,70,0.85)'); gr.addColorStop(1, 'rgba(255,90,40,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); }),
        ringGeo: new THREE.RingGeometry(1.5, 1.85, 40).rotateX(-Math.PI / 2),
      };
    }
    const T = this.fireTex;
    const grp = new THREE.Group(); grp.visible = false; this.scene.add(grp);
    const flames = [0, 1, 2].map((i) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.flame, transparent: true, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending })); s.position.set((i - 1) * 0.22, 0.4, (i % 2) * 0.1); grp.add(s); return s; });
    const smoke = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.smoke, transparent: true, depthWrite: false, toneMapped: false })); grp.add(smoke);
    const tag = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false, toneMapped: false })); tag.visible = false; tag.renderOrder = 6; this.scene.add(tag);
    const ring = new THREE.Mesh(T.ringGeo, new THREE.MeshBasicMaterial({ color: TONE.red, transparent: true, opacity: 0.5, depthWrite: false, toneMapped: false })); ring.renderOrder = 1; ring.visible = false; this.scene.add(ring);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.glow, transparent: true, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending })); glow.visible = false; glow.renderOrder = 3; this.scene.add(glow);
    return { grp, flames, smoke, tag, ring, glow, puffAt: 0, on: false, tagKey: '' };
  }
  syncFire(t) {
    const sim = this.sim, now = performance.now();
    const fires = this.fires || (this.fires = new Map());
    const want = new Set(sim.alert ? (sim.fireBlocks || []).filter((b) => this.blockAnchor(b)) : []);
    for (const b of want) if (!fires.has(b)) fires.set(b, this.makeFire());
    const team = (sim.fixTeam || []).length, ci = sim.ci || {};
    let amb = 0;
    const ts = t / 1000;
    for (const [b, F] of fires) {
      const on = want.has(b);
      if (F.on && !on) F.puffAt = now;
      F.on = on;
      const puff = now - F.puffAt < 1200;
      F.grp.visible = on || puff;
      F.ring.visible = F.glow.visible = on;
      const c = this.blockAnchor(b);
      if (on || puff) {
        F.grp.position.set(c.x, 0.78, c.z);
        const boost = Math.max(1, this.cam.position.distanceTo(F.grp.position) / 16), over = boost > 2.5;
        if (over) F.grp.position.y = 0.78 + 1.6;
        for (const m of [...F.flames.map((x) => x.material), F.smoke.material, F.glow.material]) m.depthTest = !over;
        F.grp.renderOrder = over ? 7 : 0; F.flames.forEach((x) => (x.renderOrder = over ? 7 : 0));
        F.grp.scale.setScalar(boost);
        const pulse = this.reduce ? 1 : 0.75 + 0.25 * Math.sin(ts * Math.PI * 2 * 0.7);
        F.ring.position.set(c.x, 0.08, c.z); F.ring.scale.setScalar(Math.min(1.6, Math.max(1, boost * 0.7))); F.ring.material.opacity = 0.55 * pulse;
        F.glow.position.set(c.x, F.grp.position.y + 0.45 * boost, c.z); F.glow.scale.setScalar(1.4 * boost * pulse);
        const level = on ? (team ? Math.max(0.35, 1 - ((now - (sim.fireAt || now)) / 120000) * 0.65) : 0.5) : 0;
        F.flames.forEach((s, i) => { const fl = this.reduce ? 1 : 1 + Math.sin(ts * 2.3 + i * 2.1) * 0.12; s.scale.set(0.42 * level, 0.8 * level * fl, 1); s.position.y = 0.4 * level * fl; s.visible = on; });
        const pk = puff ? (now - F.puffAt) / 1200 : 0;
        F.smoke.position.set(0, 0.9 * Math.max(level, 0.4) + (this.reduce ? 0 : (ts * 0.3) % 0.5) + pk * 0.6, 0);
        F.smoke.scale.setScalar(0.7 * Math.max(level, 0.4) + pk * 1.4);
        F.smoke.material.opacity = puff ? 0.7 * (1 - pk) : 0.45;
        F.tagK = Math.min(boost, 4.5);
        if (!this.reduce) amb = FPS;
      }
      const jobs = (ci.jobs || []).filter((j) => j.block === b).map((j) => j.name);
      const label = on && !team ? BLOCK_LABEL[b] + ': ' + (jobs.length ? jobs.join(', ') : ci.name || 'CI') : '';
      if (label !== F.tagKey) {
        F.tagKey = label;
        if (F.tag.material.map) F.tag.material.map.dispose();
        F.tag.material.map = null;
        F.tag.visible = !!label;
        if (label) {
          F.tag.material.map = canvasTex(512, 96, (g) => { g.fillStyle = '#25272A'; g.beginPath(); g.roundRect(4, 8, 504, 80, 40); g.fill(); g.fillStyle = TONE.red; g.beginPath(); g.arc(48, 48, 14, 0, 7); g.fill(); g.fillStyle = '#F4F2EC'; g.font = `650 36px ${FONT}`; g.textBaseline = 'middle'; g.fillText(label.length > 30 ? label.slice(0, 29) + '…' : label, 76, 50, 420); });
          F.tag.material.needsUpdate = true;
        }
      }
    }
    this.layoutFireTags(fires);
    return amb;
  }

  // Fire tags keep a fixed screen size and are stacked in screen space so they never overlap; a leader line
  // runs from each fire to its tag. Both ignore depth so trees and walls cannot hide them.
  layoutFireTags(fires) {
    if (!this.tagLines) {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(24 * 3), 3));
      this.tagLines = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: '#25272A', depthTest: false, transparent: true, opacity: 0.85, toneMapped: false }));
      this.tagLines.renderOrder = 8; this.tagLines.frustumCulled = false; this.scene.add(this.tagLines);
    }
    const V = THREE.Vector3, list = [], vw = this.vw || 1600, vh = this.vh || 900, tanH = Math.tan((this.cam.fov * Math.PI) / 360);
    for (const [b, F] of fires) {
      if (!F.on || !F.tag.visible) continue;
      const top = new V(F.grp.position.x, F.grp.position.y + 0.85 * F.grp.scale.x, F.grp.position.z), p = top.clone().project(this.cam);
      list.push({ F, top, p, sx: (p.x * 0.5 + 0.5) * vw, sy: (-p.y * 0.5 + 0.5) * vh });
    }
    const H = 26, W = H * (512 / 96), placed = [];
    list.sort((a, b) => b.sy - a.sy);
    for (const it of list) {
      let x = it.sx - W / 2, y = it.sy - 28 - H;
      for (let n = 0; n < 12; n++) { const hit = placed.find((r) => x < r.x + r.w + 6 && x + W + 6 > r.x && y < r.y + r.h + 4 && y + H + 4 > r.y); if (!hit) break; y = hit.y - H - 6; }
      placed.push({ x, y, w: W, h: H }); it.cx = x + W / 2; it.cy = y + H / 2; it.by = y + H;
    }
    const pos = this.tagLines.geometry.attributes.position;
    let n = 0;
    const un = (sx, sy, z) => new V((sx / vw) * 2 - 1, -((sy / vh) * 2 - 1), z).unproject(this.cam);
    for (const it of list) {
      const c = un(it.cx, it.cy, it.p.z), foot = un(it.cx, it.by, it.p.z);
      const hw = (H * 2 * this.cam.position.distanceTo(c) * tanH) / vh;
      it.F.tag.position.copy(c); it.F.tag.scale.set(hw * (512 / 96), hw, 1);
      it.F.tag.material.depthTest = false; it.F.tag.renderOrder = 9;
      if (n < 24) { pos.setXYZ(n++, it.top.x, it.top.y, it.top.z); pos.setXYZ(n++, foot.x, foot.y, foot.z); }
    }
    this.tagLines.geometry.setDrawRange(0, n); pos.needsUpdate = true; this.tagLines.visible = n > 0;
  }

  // Limit rest: soft dusk or dark, floor mats under nappers, the bus at the door and the sign by the entrance.
  // A one-sided shell cut by the near plane reads as a jagged spike, and how far that plane reaches depends on pitch and aspect, so no fixed margin is both safe and tight. Clips the visible near-plane rectangle to the box instead: anything left is a real cut.
  nearCuts(box) {
    const c = this.cam, e = c.matrixWorld.elements, h = c.near * Math.tan(c.fov * Math.PI / 360), w = h * c.aspect;
    if (box.distanceToPoint(c.position) > Math.hypot(c.near, h, w)) return false;
    let poly = [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([a, b]) => [0, 1, 2].map((i) => e[12 + i] + a * w * e[i] + b * h * e[4 + i] - c.near * e[8 + i]));
    for (let i = 0; i < 3; i++) for (const [lim, sign] of [[box.min.getComponent(i), 1], [box.max.getComponent(i), -1]]) {
      const out = [];
      poly.forEach((p, j) => {
        const q = poly[(j + 1) % poly.length], dp = (p[i] - lim) * sign, dq = (q[i] - lim) * sign;
        if (dp >= 0) out.push(p);
        if ((dp >= 0) !== (dq >= 0)) { const k = dp / (dp - dq); out.push(p.map((v, n) => v + (q[n] - v) * k)); }
      });
      poly = out;
      if (!poly.length) return false;
    }
    return true;
  }
  syncRest(t, dt) {
    const sim = this.sim, R = sim.rest;
    let amb = 0;
    const goal = R.dim();
    if (this.restDim == null || R.snapDim || this.reduce) { this.restDim = goal; R.snapDim = false; }
    else if (this.restDim !== goal) { const st = dt / 2.4; this.restDim += Math.max(-st, Math.min(st, goal - this.restDim)); amb = FPS; }
    let mk = '';
    if (R.mode === 'sleep') for (const s of R.spots.values()) if (s.kind === 'mat') mk += s.key + '|';
    if (mk !== this.matKey) {
      this.matKey = mk;
      if (this.matMesh) { this.dynamic.remove(this.matMesh); this.matMesh.traverse((o) => o.geometry && o.geometry.dispose()); this.matMesh = null; }
      if (mk) {
        const k = new Kit(), cols = ['#8fb3c9', '#a9c79a', '#d8b59a', '#b7a6cf'];
        let i = 0;
        for (const s of R.spots.values()) if (s.kind === 'mat') { k.add(G.rbox(0.82, 0.04, 1.95, 0.02), cols[i++ % 4], s.x, 0.04, s.z - 0.05, { cast: false }); k.add(G.rbox(0.5, 0.08, 0.28, 0.04), '#f4f1ea', s.x, 0.09, s.z - 0.82, { cast: false }); }
        this.matMesh = k.build(false); this.dynamic.add(this.matMesh);
      }
    }
    const B = R.bus;
    if (B) {
      if (!this.busMesh) {
        const k = new Kit();
        k.add(G.rbox(10, 2.5, 2.5, 0.25), '#2a9d8f', 0, 1.7, 0);
        k.add(G.rbox(9.4, 0.85, 2.54, 0.05), '#22313a', -0.1, 2.3, 0, { cast: false });
        k.add(G.box(0.05, 1.0, 2.1), '#22313a', 4.99, 2.15, 0, { cast: false });
        k.add(G.box(10.02, 0.14, 2.52), '#f2cc8f', 0, 1.25, 0, { cast: false });
        k.add(G.box(1.1, 2.1, 0.03), '#141a1f', BUS.door, 1.45, 1.26, { cast: false });
        for (const x of [-3.4, 3.2]) for (const z of [-1.15, 1.15]) k.add(G.cyl(0.48, 0.48, 0.3, 14), '#22252b', x, 0.48, z, { rx: Math.PI / 2 });
        for (const z of [-0.8, 0.8]) k.add(G.box(0.04, 0.22, 0.32), '#fff3c4', 5.01, 0.95, z, { cast: false });
        k.add(G.box(1.0, 0.16, 0.34), '#3a3f47', BUS.door, 0.3, 1.42, { cast: false });
        const g = k.build(false);
        const door = new THREE.Mesh(new THREE.BoxGeometry(1.05, 2.05, 0.03), new THREE.MeshLambertMaterial({ color: '#9cc3e0' }));
        door.position.set(BUS.door, 1.47, 1.29); g.add(door);
        g.rotation.y = Math.PI; this.dynamic.add(g);
        this.busMesh = g; this.busDoor = door;
        g.updateMatrixWorld(true);
        this.busBox = new THREE.Box3().setFromObject(g); this.busClip = new THREE.Box3();
      }
      this.busMesh.visible = !this.nearCuts(this.busClip.copy(this.busBox).translate(this.tv.set(B.x, -0.27, BUS.z)));
      this.busMesh.position.set(B.x, -0.27, BUS.z);
      this.busDoor.position.x = BUS.door - (B.doors || 0) * 1.0;
      amb = FPS;
    } else if (this.busMesh) this.busMesh.visible = false;
    const hit = sim.limitHit, show = !!(R.mode || R.pendingExit) && !!hit && hit.resetAt > sim.now();
    const key = show ? hit.kind + ':' + hit.resetAt + ':' + R.mode : '';
    if (key !== this.signKey) {
      this.signKey = key;
      if (!this.sign) {
        const k = new Kit();
        for (const x of [-1.05, 1.05]) k.add(G.box(0.07, 1.6, 0.07), C.frame, x, 0.8, -0.04);
        k.add(G.rbox(2.5, 1.25, 0.07, 0.03), '#2b2826', 0, 1.75, -0.04);
        const g = k.build(false);
        const tex = canvasTex(512, 256);
        const face = new THREE.Mesh(new THREE.PlaneGeometry(2.36, 1.15), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
        face.position.set(0, 1.75, 0.0); g.add(face);
        g.position.set(-27.6, -0.27, 19.4); g.rotation.y = 0.35; this.scene.add(g);
        this.sign = { g, tex, pick: { id: 'limit:sign', kind: 'limit', label: 'Limit sign', x: -27.6, y: 1.5, z: 19.4, r: 1.3, zone: null } };
      }
      this.sign.g.visible = show;
      const i = this.H.picks.indexOf(this.sign.pick);
      if (show && i < 0) this.H.picks.push(this.sign.pick);
      if (!show && i >= 0) this.H.picks.splice(i, 1);
      if (show) {
        const g = this.sign.tex.userData.g, d = new Date(hit.resetAt);
        const weekly = hit.kind === 'weekly';
        const when = weekly ? d.toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
        g.fillStyle = '#16181b'; g.fillRect(0, 0, 512, 256);
        g.fillStyle = '#9EA5AC'; g.font = `600 34px ${FONT}`; g.textBaseline = 'middle'; g.textAlign = 'center';
        g.fillText(weekly ? 'We will open again on:' : 'Session limit reached', 256, 78, 470);
        g.fillStyle = '#F4F2EC'; g.font = `680 ${weekly ? 46 : 52}px ${FONT}`;
        g.fillText(weekly ? when : 'Back at ' + when, 256, 160, 480);
        g.textAlign = 'left';
        this.sign.tex.needsUpdate = true;
      }
      this.need = true;
    }
    return amb;
  }

  // Confetti over the CI board on green; a soft red edge pulse while CI is red (0.7 Hz, low contrast, photosensitivity-safe).
  syncCiFx(t, dt) {
    const sim = this.sim;
    if (!this.cifx) {
      const n = 140, pos = new Float32Array(n * 3), col = new Float32Array(n * 3), cols = ['#e07a5f', '#f2cc8f', '#81b29a', '#3d5a80', '#c44536', '#f4f3f0'].map((c) => new THREE.Color(c));
      for (let i = 0; i < n; i++) { const c = cols[i % cols.length]; col.set([c.r, c.g, c.b], i * 3); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      const pts = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.12, vertexColors: true, toneMapped: false })); pts.visible = false; pts.frustumCulled = false; this.scene.add(pts);
      const ek = new Kit({ material: new THREE.MeshBasicMaterial({ color: TONE.red, transparent: true, opacity: 0, depthWrite: false, toneMapped: false }) });
      for (const [x, z, w, d] of [[0, PL.z0 + 0.35, PL.x1 - PL.x0, 0.7], [0, PL.z1 - 0.35, PL.x1 - PL.x0, 0.7], [PL.x0 + 0.35, 0, 0.7, PL.z1 - PL.z0], [PL.x1 - 0.35, 0, 0.7, PL.z1 - PL.z0]]) ek.add(G.plane(w, d), '#ffffff', x, 0.07, z, { rx: -Math.PI / 2, cast: false, walk: true });
      const edge = ek.build(false); edge.visible = false; this.scene.add(edge);
      this.cifx = { pts, n, seeds: Array.from({ length: n }, () => [Math.random() * 3.2 - 1.6, Math.random() * 0.5, Math.random() * 1.2 - 0.6, 0.6 + Math.random()]), edge, edgeMat: edge.children[0].material };
    }
    const F = this.cifx, now = performance.now();
    let amb = 0;
    const party = !this.reduce && now < (sim.celebrateUntil || 0);
    F.pts.visible = party;
    if (party) {
      const k = 1 - (sim.celebrateUntil - now) / 10000, p = F.pts.geometry.attributes.position;
      for (let i = 0; i < F.n; i++) { const s = F.seeds[i], y = 3.6 + s[1] - ((k * 5 * s[3]) % 3.4); p.setXYZ(i, -20.5 + s[0] + Math.sin(t / 400 + i) * 0.15, y, 9.95 + s[2]); }
      p.needsUpdate = true; amb = FPS;
    }
    F.edge.visible = !!sim.alert;
    if (sim.alert) { F.edgeMat.opacity = this.reduce ? 0.3 : 0.22 + 0.16 * (0.5 + 0.5 * Math.sin((t / 1000) * Math.PI * 2 * 0.7)); if (!this.reduce) amb = FPS; }
    return amb;
  }

  inViewXZ(x, z) { this.sph.center.set(x, 1, z); return this.frustum.intersectsSphere(this.sph); }
  inView(o) { return this.inViewXZ(o.position.x, o.position.z); }

  syncScreens(t, owners) {
    const S = this.H.screens;
    let amb = 0;
    const R = this.reduce;
    for (const [key, spot] of this.H.deskSpots) {
      const e = owners.get(key);
      let a = TILE.off, b = TILE.off;
      if (e) {
        const st = e.data.state;
        if (st === 'editing') { a = R || Math.floor(t / 380) % 2 ? TILE.codeA : TILE.codeB; b = TILE.read; }
        else if (st === 'reading') { a = TILE.read; b = TILE.codeA; }
        else if (st === 'running') { a = R || Math.floor(t / 600) % 2 ? TILE.termA : TILE.termB; b = TILE.termB; if (!R && this.inViewXZ(spot.s.x, spot.s.z)) amb = Math.max(amb, 2); }
        else if (st === 'blocked' || st === 'error') { a = TILE.alert; b = TILE.termB; }
        else if (st === 'permission') { a = TILE.codeA; b = TILE.read; }
        else if (st === 'delegating') { a = TILE.termB; b = TILE.read; }
        else { a = TILE.saver; b = TILE.saver; }
      }
      S.set(spot.idx, 0, a); S.set(spot.idx, 1, b);
    }
    return amb;
  }

  syncDetail(t) {
    const d = this.detail;
    const e = this.selected && this.sim.ents.get(this.selected);
    const spot = e && e.slot && e.kind === 'live' && e.data.state !== 'lounge' ? this.H.deskSpots.get(e.slot.key) : null;
    if (!spot) { d.mesh.visible = false; d.slot = null; return; }
    if (d.slot !== spot) { d.slot = spot; d.mesh.matrix.copy(spot.mons[0]).multiply(new THREE.Matrix4().makeTranslation(0, 0, 0.003)); d.mesh.matrixWorldNeedsUpdate = true; d.key = ''; }
    d.mesh.visible = true;
    const st = e.data.state, now = this.sim.now(), el = Math.max(0, now - (e.data.since || now));
    const step = this.reduce ? 0 : st === 'editing' ? Math.floor(t / 380) : st === 'running' ? Math.floor(t / 1000) : 0;
    const key = st + ':' + step + ':' + (e.data.activity || '') + ':' + (st === 'running' ? Math.floor(el / 1000) : '');
    if (key === d.key) return;
    d.key = key;
    const g = d.tex.userData.g, W = 512, Hh = 320;
    const file = base(e.data.path) || base(e.data.activity) || '';
    const act = (e.data.activity || '').slice(0, 64);
    const dark = st === 'running' || st === 'error' || st === 'blocked';
    const bg = dark ? '#121417' : '#F3F1EC', ink = dark ? '#D9DCDF' : '#2B2D30', mute = dark ? '#5A6068' : '#B8B4AC';
    g.fillStyle = bg; g.fillRect(0, 0, W, Hh);
    g.fillStyle = dark ? '#1E2125' : '#E4E1DA'; g.fillRect(0, 0, W, 40);
    g.font = `500 22px ${MONO}`; g.textBaseline = 'middle';
    g.fillStyle = ink; g.fillText((st === 'running' ? 'terminal' : file || 'workspace').slice(0, 30), 20, 21);
    if (st === 'running') {
      g.fillStyle = '#7FD69A'; g.fillText('$', 20, 74); g.fillStyle = ink; g.fillText(act.slice(0, 34), 46, 74);
      if (act.length > 34) g.fillText(act.slice(34, 68), 46, 104);
      if (this.reduce || step % 2 === 0) g.fillRect(20, 132, 12, 22);
      g.font = `600 22px ${FONT}`; g.fillStyle = el > 300_000 ? TONE.amber : '#C8CDD2';
      g.fillText(el > 300_000 ? `Possibly stuck, ${Math.floor(el / 60000)}m` : `Running ${Math.floor(el / 1000)}s`, 20, 240);
    } else if (st === 'blocked' || st === 'error') {
      g.font = `600 26px ${FONT}`; g.fillStyle = TONE.red;
      g.fillText(st === 'blocked' ? 'Denied by ' + (e.data.rule || 'a hook') : 'Error', 20, 90);
      g.font = `500 18px ${MONO}`; g.fillStyle = ink;
      const txt = String(e.data.err || '').slice(0, 120);
      for (let i = 0; i < 3; i++) g.fillText(txt.slice(i * 40, i * 40 + 40), 20, 140 + i * 28);
    } else {
      for (let i = 0; i < 11; i++) {
        const lw = 60 + ((i * 53 + file.length * 7) % 300), y = 62 + i * 22;
        g.fillStyle = mute; g.fillRect(14, y - 3, 22, 6);
        g.fillStyle = i % 4 === 1 ? '#8E8A83' : mute;
        const w2 = st === 'editing' && i === 6 ? 20 + (step % 18) * 14 : lw;
        g.fillRect(48 + (i % 3) * 18, y - 4, w2, 8);
        if (st === 'editing' && i === 6 && (this.reduce || step % 2)) { g.fillStyle = ink; g.fillRect(48 + 36 + w2 + 4, y - 10, 3, 20); }
      }
    }
    d.tex.needsUpdate = true;
  }

  // Pulled-up chairs with a side table and laptop for agents whose section has no free desk; rebuilt only when that set changes.
  syncOverflow() {
    let key = '';
    for (const e of this.sim.ents.values()) if (e.slot && e.slot.extra && this.sim.visible(e)) key += e.slot.key + '|';
    const ov = this.sim.rest.mode || this.sim.rest.pendingExit ? new Map() : this.sim.overflow || new Map();
    let okey = '';
    for (const [z, n] of ov) okey += z + n + '|';
    if (key !== this.ovKey) {
      this.ovKey = key;
      if (this.ovMesh) { this.dynamic.remove(this.ovMesh); this.ovMesh.traverse((o) => o.geometry && o.geometry.dispose()); this.ovMesh = null; }
      if (key) {
        const k = new Kit();
        for (const e of this.sim.ents.values()) {
          if (!e.slot || !e.slot.extra || !this.sim.visible(e)) continue;
          const s = e.slot, fx = Math.sin(s.yaw), fz = Math.cos(s.yaw), tx = s.x + fx * 0.66, tz = s.z + fz * 0.66;
          chair(k, s.x - fx * 0.05, s.z - fz * 0.05, s.yaw, C.chair);
          k.add(G.cyl(0.24, 0.24, 0.03, 16), C.wood, tx, 0.64, tz);
          k.add(G.cyl(0.03, 0.03, 0.62, 8), C.frame, tx, 0.32, tz);
          k.add(G.cyl(0.18, 0.2, 0.02, 12), C.frame, tx, 0.01, tz);
          k.push(tx, 0.655, tz, s.yaw);
          k.add(G.box(0.32, 0.015, 0.22), '#3a3f47', 0, 0.008, 0.02);
          k.add(G.box(0.32, 0.2, 0.012), '#2d3340', 0, 0.11, 0.13, { rx: -0.25 });
          k.pop();
        }
        this.ovMesh = k.build(this.shadows); this.dynamic.add(this.ovMesh); this.shadowDirty = true;
      }
    }
    if (okey !== this.ovLabelKey) {
      this.ovLabelKey = okey;
      for (const sp of this.ovLabels || []) { this.dynamic.remove(sp); sp.material.map.dispose(); sp.material.dispose(); }
      this.ovLabels = [];
      for (const [zid, n] of ov) {
        const z = this.sim.L.byId.get(zid);
        if (!z || !n) continue;
        const tx = canvasTex(256, 96, (g) => { g.fillStyle = '#25272A'; g.beginPath(); g.roundRect(4, 8, 248, 80, 40); g.fill(); g.fillStyle = '#F4F2EC'; g.font = `650 48px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('+' + n + ' no desk', 128, 50); });
        const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tx, depthWrite: false, toneMapped: false, transparent: true }));
        sp.scale.set(2.2, 0.82, 1); sp.position.set(z.x0 + 1.6, 2.9, z.z1 - 0.6); sp.renderOrder = 6;
        this.dynamic.add(sp); this.ovLabels.push(sp);
      }
    }
  }

  // Booked room: wall screen with run name, phases and members (two slides), door sign, stickies from hand-backs,
  // laptops at members' seats, the hold table for briefs and the breakout table for a second run. Redrawn only when the key changes.
  syncRoom(t) {
    const sim = this.sim, room = sim.roomRun, bo = sim.breakoutRun;
    if (!this.room) {
      const tex = canvasTex(768, 416);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1.45, 0.78), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
      m.position.set(MEET_SCREEN.x + 0.03, 1.5, MEET_SCREEN.z); m.rotation.y = Math.PI / 2; m.visible = false; this.scene.add(m);
      this.room = { tex, m, key: '', kitKey: '', signKey: '', kit: null, signs: [] };
    }
    const R = this.room;
    const members = (r) => [...sim.ents.values()].filter((e) => e.kind === 'live' && e.data.wf === r.id);
    let key = '';
    if (room) {
      const ms = members(room);
      const slide = this.reduce ? 0 : Math.floor(t / 6000) % 2;
      key = [room.id, room.data.status, room.data.phase, room.data.phases.join(','), slide, ms.map((e) => e.data.state).join(',')].join('|');
      if (key !== R.key) {
        const g = R.tex.userData.g, W = 768, H = 416, col = runCol(room.id);
        g.fillStyle = '#14171b'; g.fillRect(0, 0, W, H);
        g.fillStyle = col; g.fillRect(0, 0, W, 10);
        g.fillStyle = '#F2F2F0'; g.font = `640 40px ${FONT}`; g.textBaseline = 'middle'; g.fillText(('Workflow ' + room.data.name).slice(0, 30), 28, 52);
        g.fillStyle = room.data.status === 'running' ? TONE.green : '#9EA5AC'; g.font = `500 24px ${FONT}`; g.fillText(room.data.status === 'running' ? 'Running' : 'Wrapping up', 28, 92);
        const phases = room.data.phases.length ? room.data.phases : [room.data.phase || 'Working'];
        const cur = Math.max(0, phases.indexOf(room.data.phase));
        if (slide === 0) {
          phases.slice(0, 6).forEach((p, i) => {
            const y = 140 + i * 44, done = room.data.status !== 'running' || i < cur;
            g.strokeStyle = done ? TONE.green : i === cur ? '#F2F2F0' : '#5A6068'; g.lineWidth = 4; g.beginPath(); g.arc(44, y, 14, 0, 7); g.stroke();
            if (done) { g.beginPath(); g.moveTo(37, y); g.lineTo(42, y + 6); g.lineTo(52, y - 7); g.stroke(); }
            g.fillStyle = i === cur && !done ? '#F2F2F0' : '#9EA5AC'; g.font = `${i === cur ? 600 : 500} 28px ${FONT}`; g.fillText(p.slice(0, 34), 76, y);
          });
        } else {
          ms.slice(0, 8).forEach((e, i) => {
            const y = 140 + (i % 4) * 44, x = 28 + Math.floor(i / 4) * 370, tn = toneOf(e.data.state);
            g.fillStyle = tn ? TONE[tn] : '#6B7178'; g.beginPath(); g.arc(x + 12, y, 10, 0, 7); g.fill();
            g.fillStyle = '#ECECEA'; g.font = `500 24px ${FONT}`; g.fillText(nameOf(e.data).slice(0, 22), x + 34, y, 320);
          });
          if (ms.length > 8) { g.fillStyle = '#9EA5AC'; g.fillText('+' + (ms.length - 8) + ' more', 28, 140 + 4 * 44); }
        }
        R.tex.needsUpdate = true; R.key = key; this.need = true;
      }
    }
    R.m.visible = !!room;
    const occ = [];
    for (const e of sim.ents.values()) if (e.slot && (e.slot.zone === 'meeting' || e.slot.zone === 'breakout') && !e.slot.present && !e.slot.stand && sim.runOf(e) && sim.visible(e)) occ.push(e.slot.key);
    const kitKey = (room ? 'R' + room.notes : '') + (bo ? 'B' : '') + occ.join(',');
    if (kitKey !== R.kitKey) {
      R.kitKey = kitKey;
      if (R.kit) { this.dynamic.remove(R.kit); R.kit.traverse((o) => o.geometry && o.geometry.dispose()); R.kit = null; }
      if (kitKey) {
        const k = new Kit();
        const highTable = (c) => { k.add(G.cyl(0.42, 0.42, 0.04, 20), C.wood, c.x, 1.06, c.z); k.add(G.cyl(0.04, 0.04, 1.04, 8), C.frame, c.x, 0.53, c.z); k.add(G.cyl(0.26, 0.28, 0.03, 16), C.frame, c.x, 0.015, c.z); };
        if (room) highTable(HOLD);
        for (const ky of occ) {
          const e = [...sim.ents.values()].find((x) => x.slot && x.slot.key === ky);
          if (!e || !e.slot.desk) continue;
          const d = e.slot.desk;
          k.push(d.x, 0.745, d.z, e.slot.yaw);
          k.add(G.box(0.32, 0.015, 0.22), '#3a3f47', 0, 0.008, -0.02);
          k.add(G.box(0.32, 0.2, 0.012), '#2d3340', 0, 0.11, 0.09, { rx: 0.25 });
          k.pop();
        }
        for (let i = 0; i < (room ? Math.min(room.notes, 12) : 0); i++) k.add(G.box(0.012, 0.16, 0.16), '#F2D46B', MEET_SCREEN.x + 0.05, 2.0 - Math.floor(i / 4) * 0.22, MEET_SCREEN.z + 1.0 + (i % 4) * 0.22, { cast: false });
        R.kit = k.build(this.shadows); this.dynamic.add(R.kit); this.shadowDirty = true;
      }
    }
    const signKey = (room ? 'R' + room.data.name + room.data.status : '') + (bo ? 'B' + bo.data.name : '');
    if (signKey !== R.signKey) {
      R.signKey = signKey;
      for (const sp of R.signs) { this.dynamic.remove(sp); sp.material.map.dispose(); sp.material.dispose(); }
      R.signs = [];
      const sign = (text, col, x, z) => {
        const tx = canvasTex(512, 96, (g) => { g.fillStyle = '#25272A'; g.beginPath(); g.roundRect(4, 8, 504, 80, 40); g.fill(); g.fillStyle = col; g.beginPath(); g.arc(48, 48, 14, 0, 7); g.fill(); g.fillStyle = '#F4F2EC'; g.font = `650 40px ${FONT}`; g.textBaseline = 'middle'; g.fillText(text.slice(0, 24), 76, 50, 420); });
        const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tx, depthWrite: false, toneMapped: false, transparent: true }));
        sp.scale.set(3.2, 0.6, 1); sp.position.set(x, 3.0, z); sp.renderOrder = 6; this.dynamic.add(sp); R.signs.push(sp);
      };
      if (room) sign('In use: ' + room.data.name, room.data.status === 'running' ? TONE.green : '#9EA5AC', -8.3, -2.6);
      if (bo) sign('Breakout: ' + bo.data.name, TONE.green, BREAKOUT.x, BREAKOUT.z - 1.6);
    }
  }

  syncChairs() {
    const want = new Set(this.sim.chairs.keys());
    for (const [key, m] of this.chairs) if (!want.has(key)) { this.dynamic.remove(m); this.chairs.delete(key); this.shadowDirty = true; }
    for (const key of want) {
      if (this.chairs.has(key)) continue;
      const spot = this.H.deskSpots.get(key);
      if (!spot) continue;
      const s = spot.s, rx = Math.cos(s.yaw), rz = -Math.sin(s.yaw);
      const k = new Kit(); chair(k, s.x - rx * 1.1, s.z - rz * 1.1, s.yaw, C.chair);
      const m = k.build(this.shadows); this.dynamic.add(m); this.chairs.set(key, m); this.shadowDirty = true;
    }
  }

  syncItems() {
    const items = this.sim.deskItems;
    if (!this.itemMats) this.itemMats = { sheet: new THREE.MeshLambertMaterial({ color: '#F7F5EF' }), folder: new THREE.MeshLambertMaterial({ color: '#D9C49E' }), sticky: new THREE.MeshLambertMaterial({ color: '#F2D46B' }) };
    for (const [key, spot] of this.H.deskSpots) {
      const list = items.get(key) || [];
      const k = list.map((i) => i.kind).join(',');
      let d = this.desks.get(key);
      if ((d ? d.key : '') === k) continue;
      if (!d) { d = { key: '', g: new THREE.Group() }; this.dynamic.add(d.g); this.desks.set(key, d); }
      d.key = k; d.g.clear();
      const s = spot.s, fx = Math.sin(s.yaw), fz = Math.cos(s.yaw), rx = Math.cos(s.yaw), rz = -Math.sin(s.yaw);
      list.forEach((it, i) => {
        const o = -0.55 + i * 0.28, x = s.desk.x + rx * o - fx * 0.18, z = s.desk.z + rz * o - fz * 0.18;
        const dims = it.kind === 'folder' ? [0.25, 0.02, 0.32] : it.kind === 'sticky' ? [0.08, 0.006, 0.08] : [0.21, 0.004, 0.297];
        const m = new THREE.Mesh(G.box(...dims), this.itemMats[it.kind] || this.itemMats.sheet);
        m.position.set(x, 0.745 + dims[1] / 2, z); m.rotation.y = s.yaw + (it.kind === 'sheet' ? 0.12 * i : 0);
        d.g.add(m);
      });
    }
  }

  syncCi(t) {
    const ci = this.sim.data && this.sim.data.ci, dp = this.sim.data && this.sim.data.deploy;
    const running = [ci, dp].some((r) => r && r.state === 'running');
    const blink = this.reduce || Math.floor(t / 900) % 2 === 0;
    const prog = running && !this.reduce ? Math.floor(t / 250) % 16 : 0;
    const key = JSON.stringify([ci, dp]) + (running ? blink + ':' + prog : '');
    const col = (r) => (!r ? '#5D636A' : r.state === 'green' ? TONE.green : r.state === 'red' ? TONE.red : r.state === 'running' ? (blink ? '#F2F2F2' : '#5D636A') : '#5D636A');
    this.H.beacon.material.color.set(ci && (ci.state !== 'running' || blink) ? col(ci) : '#555b62');
    if (key === this.H.ciScreen.key) return;
    this.H.ciScreen.key = key;
    const g = this.H.ciScreen.tex.userData.g, w = 1024, h = 512;
    g.fillStyle = '#0F1113'; g.fillRect(0, 0, w, h);
    const word = (r) => (!r ? 'Unknown' : r.state === 'green' ? 'Passed' : r.state === 'red' ? 'Failed' : r.state === 'running' ? 'Running' : 'Cancelled');
    const fit = (txt, max) => { if (g.measureText(txt).width <= max) return txt; while (txt.length > 1 && g.measureText(txt + '\u2026').width > max) txt = txt.slice(0, -1); return txt + '\u2026'; };
    const wrap = (txt, max, lines) => { const out = []; let cur = ''; for (const wd of txt.split(' ')) { const nx = cur ? cur + ' ' + wd : wd; if (g.measureText(nx).width <= max || !cur) cur = nx; else { out.push(cur); cur = wd; } } if (cur) out.push(cur); if (out.length > lines) { out.length = lines; out[lines - 1] = fit(out[lines - 1] + ' \u2026', max); } return out.map((l) => fit(l, max)); };
    const X = 150, MAXW = w - X - 40;
    g.textBaseline = 'middle';
    [['CI', ci, 22], ['Deploy', dp, 268]].forEach(([label, r, y]) => {
      g.fillStyle = col(r); g.beginPath(); g.arc(84, y + 44, 38, 0, 7); g.fill();
      g.fillStyle = '#F2F2F0'; g.font = `640 64px ${FONT}`; g.fillText(label, X, y + 44);
      const lw = g.measureText(label).width;
      g.fillStyle = '#9EA5AC'; g.font = `500 40px ${FONT}`; g.fillText(word(r), X + lw + 28, y + 48);
      if (r) { g.fillStyle = '#6E757C'; g.font = `500 28px ${MONO}`; g.fillText(fit(`${r.name || ''} on ${r.branch || ''}`, MAXW), X, y + 104); }
      if (r && r.state === 'red' && (r.jobs || []).length) {
        g.fillStyle = TONE.red; g.font = `600 28px ${FONT}`;
        wrap('Failing: ' + r.jobs.map((j) => j.name).join(', '), MAXW, 2).forEach((l, i) => g.fillText(l, X, y + 148 + i * 36));
      }
    });
    if (running) { g.fillStyle = '#2B2F33'; g.fillRect(40, 482, w - 80, 12); g.fillStyle = '#F2F2F2'; g.fillRect(40 + prog * ((w - 80 - 160) / 15), 482, 160, 12); }
    this.H.ciScreen.tex.needsUpdate = true;
  }

  // Two-bar usage gauge (5h, 7d): fills over 0.9 s when a value changes (snaps in reduced motion or off screen),
  // neutral below 90%, amber from 90, red from 95; dimmed with "last known" on fallback data.
  syncGauge(t) {
    const Gg = this.H.gauge;
    if (!Gg) return 0;
    const u = this.sim.usage, n = this.sim.now(), val = (x) => (x && x.resetAt > n ? x.pct : 0);
    const to = u && u.s && u.w ? [val(u.s), val(u.w)] : null, old = !u || !!u.old;
    const key = (to ? to.join(',') : '-') + (old ? 'o' : '');
    if (key !== Gg.key) { Gg.key = key; Gg.from = Gg.shown.slice(); Gg.to = to; Gg.old = old; Gg.t0 = t; }
    const snap = this.reduce || !this.inViewXZ(Gg.x, Gg.z);
    const k = snap || !to ? 1 : Math.min(1, (t - Gg.t0) / 900);
    const dk = key + ':' + k;
    if (dk === Gg.drawn) return 0;
    if (k < 1 && t - Gg.at < 45) return FPS;
    Gg.drawn = dk; Gg.at = t;
    const e = 1 - Math.pow(1 - k, 3);
    if (to) Gg.shown = [Gg.from[0] + (to[0] - Gg.from[0]) * e, Gg.from[1] + (to[1] - Gg.from[1]) * e];
    const g = Gg.tex.userData.g, W = 512, Hh = 384;
    g.fillStyle = '#16181b'; g.fillRect(0, 0, W, Hh);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    if (old) { g.fillStyle = '#9EA5AC'; g.font = `500 24px ${FONT}`; g.fillText(to ? 'last known' : 'no reading', W / 2, 26); }
    const top = 104, bot = 300, bw = 92;
    [['5h', 168], ['7d', 344]].forEach(([label, cx], i) => {
      const v = to ? Gg.shown[i] : 0, final = to ? to[i] : 0;
      const col = final >= 95 ? TONE.red : final >= 90 ? TONE.amber : '#E8E4DA';
      g.fillStyle = '#2B2F33'; g.fillRect(cx - bw / 2, top, bw, bot - top);
      const h = Math.max(0, Math.min(1, v / 100)) * (bot - top);
      g.globalAlpha = old ? 0.6 : 1; g.fillStyle = col; g.fillRect(cx - bw / 2, bot - h, bw, h); g.globalAlpha = 1;
      g.fillStyle = 'rgba(158,165,172,0.85)';
      for (const m of [90, 95]) g.fillRect(cx - bw / 2 - 14, bot - (m / 100) * (bot - top) - 1.5, 12, 3);
      g.fillStyle = old ? '#B9BEC4' : '#F4F2EC'; g.font = `680 46px ${FONT}`;
      g.fillText(to ? Math.round(v) + '%' : '-', cx, 70);
      g.fillStyle = '#9EA5AC'; g.font = `600 34px ${FONT}`; g.fillText(label, cx, 338);
    });
    g.textAlign = 'left';
    Gg.tex.needsUpdate = true; this.need = true;
    return k < 1 ? FPS : 0;
  }

  syncBoard() {
    const kids = [...this.sim.ents.values()].filter((e) => e.kind === 'live' && e.data.kind === 'sub' && e.data.state !== 'lounge').slice(0, 8);
    const key = kids.map((e) => e.id + e.data.state).join('|');
    if (key === this.H.board.key) return;
    this.H.board.key = key;
    const tx = this.H.board.tex, g = tx.userData.g, w = 1024, h = 576;
    g.fillStyle = '#121416'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#F2F2F0'; g.font = `640 52px ${FONT}`; g.textBaseline = 'middle'; g.fillText('Open subagents', 40, 56);
    g.fillStyle = '#2B2F33'; g.fillRect(40, 96, w - 80, 3);
    if (!kids.length) { g.fillStyle = '#8B9198'; g.font = `500 40px ${FONT}`; g.fillText('None open', 40, 160); }
    kids.forEach((e, i) => {
      const y = 140 + i * 54, tn = toneOf(e.data.state);
      g.fillStyle = tn ? TONE[tn] : '#6B7178'; g.beginPath(); g.arc(56, y, 12, 0, 7); g.fill();
      g.fillStyle = '#ECECEA'; g.font = `600 36px ${FONT}`; g.fillText(nameOf(e.data), 86, y, 400);
      g.fillStyle = '#8B9198'; g.font = `500 30px ${MONO}`; g.fillText((e.data.description || '').slice(0, 30), 500, y, 490);
    });
    tx.needsUpdate = true;
  }

  syncNotes(t) {
    const notes = this.sim.notes;
    let amb = 0;
    if (!this.noteMat) { this.noteMat = new THREE.MeshLambertMaterial({ color: '#F6E27A' }); this.noteGeo = new THREE.BoxGeometry(0.42, 0.42, 0.012); }
    while (this.noteMeshes.length > notes.length) this.dynamic.remove(this.noteMeshes.pop());
    notes.forEach((n, i) => {
      let m = this.noteMeshes[i];
      if (!m) { m = new THREE.Mesh(this.noteGeo, this.noteMat); this.dynamic.add(m); this.noteMeshes[i] = m; }
      const col = i % 12, wx = Math.max(12.3, LAB_WALL.x0 + 0.7 + (col % 6) * 2.5 + (col >= 6 ? 1.2 : 0)), wy = col >= 6 ? 1.2 : 1.85;
      let x = wx, y = wy, z = LAB_WALL.z + 0.1, rx = 0, s = 1;
      if (n.moveTo) {
        const e = this.sim.ents.get(n.moveTo.id);
        if (e && e.slot) {
          const k = this.reduce ? 1 : Math.min(1, (t - n.moveTo.t) / 1200);
          const tx = e.slot.desk.x + (i % 3) * 0.16 - 0.16, tz = e.slot.desk.z;
          const kk = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
          x = wx + (tx - wx) * kk; z = z + (tz - z) * kk; y = wy + (0.76 - wy) * kk + Math.sin(kk * Math.PI) * 1.2; rx = (-Math.PI / 2) * kk; s = 1 - 0.55 * kk;
          if (k < 1) amb = FPS;
        }
      } else if (!this.reduce && t - n.t < 400) { const k = (t - n.t) / 400; y -= 0.12 * (1 - ease(k)); amb = FPS; }
      m.position.set(x, y, z); m.rotation.x = rx; m.scale.setScalar(s);
    });
    return amb;
  }

  syncThreads(t) {
    const th = this.sim.threads;
    while (this.threadObjs.length > th.length) { const o = this.threadObjs.pop(); this.dynamic.remove(o); o.geometry.dispose(); o.material.dispose(); }
    let amb = 0;
    th.forEach((tr, i) => {
      const a = this.sim.ents.get(tr.a), b = this.sim.ents.get(tr.b);
      if (!this.seenThreads.has(tr)) { this.seenThreads.add(tr); if (a && b && PLANE_TYPES.has(tr.type) && !this.reduce && t - tr.t0 < 2500) this.sendPlane(a, b, tr.type); }
      let o = this.threadObjs[i];
      if (!o) { o = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineDashedMaterial({ color: '#2A2826', dashSize: 0.3, gapSize: 0.22, transparent: true, opacity: 0.5, depthWrite: false })); this.dynamic.add(o); this.threadObjs[i] = o; }
      if (!a || !b) { o.visible = false; return; }
      o.visible = true;
      const pos = o.geometry.attributes.position;
      if (pos.getX(0) !== a.pos.x || pos.getZ(0) !== a.pos.z || pos.getX(1) !== b.pos.x || pos.getZ(1) !== b.pos.z) { pos.setXYZ(0, a.pos.x, 0.05, a.pos.z); pos.setXYZ(1, b.pos.x, 0.05, b.pos.z); pos.needsUpdate = true; o.computeLineDistances(); }
      const left = (tr.until - t) / 10_000;
      const op = 0.55 * Math.min(1, left * 3);
      if (Math.abs(o.material.opacity - op) > 0.01) { o.material.opacity = op; if (left < 0.34) amb = 8; }
    });
    return this.reduce ? 0 : amb;
  }

  // Homing paper planes: the arc is rebuilt every frame toward the receiver's current hand (or desk when it is
  // seated and typing); heading turns at a capped rate; flight time is clamped; the receiver raises a hand to catch.
  catchPoint(b, out) {
    const f = this.figs.get(b.id), st = b.data.state;
    if (b.slot && !b.path && st === 'editing' && f && f.sit > 0.5) return out.set(b.slot.desk.x, 0.78, b.slot.desk.z);
    const s = f ? f.sit : 0, yaw = b.yaw;
    return out.set(b.pos.x + Math.sin(yaw) * 0.28 - Math.cos(yaw) * 0.2, 1.62 - s * 0.32, b.pos.z + Math.cos(yaw) * 0.28 + Math.sin(yaw) * 0.2);
  }
  sendPlane(a, b, type) {
    const from = new THREE.Vector3(a.pos.x, 1.35, a.pos.z), to = this.catchPoint(b, new THREE.Vector3());
    const dist = from.distanceTo(to);
    const col = type === 'brief' ? TONE.blue : type === 'handback' ? TONE.green : type === 'review' ? '#6d597a' : type === 'instruction' || type === 'answer' ? TONE.amber : '#8a94a6';
    const trailGeo = new THREE.BufferGeometry(); trailGeo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(64 * 3), 3)); trailGeo.setDrawRange(0, 0);
    const trailMat = new THREE.LineBasicMaterial({ color: col, transparent: true, opacity: 0.85, toneMapped: false });
    const trail = new THREE.Line(trailGeo, trailMat); trail.frustumCulled = false;
    const plane = new THREE.Mesh(planeGeo, planeMat); plane.scale.setScalar(1.7); plane.position.copy(from);
    this.dynamic.add(trail, plane);
    this.flights.push({ id: b.id, from, to, last: to.clone(), plane, trail, trailMat, n: 0, t: 0, dur: Math.min(2.4, Math.max(0.9, 0.9 + dist * 0.05)), landed: false, fade: 1, col, mid: new THREE.Vector3(), q: new THREE.Quaternion(), started: false });
  }
  syncFlights(dt) {
    if (!this.flights.length && !this.ripples.length) return 0;
    const tmp = this.tv, m4 = this._m4 || (this._m4 = new THREE.Matrix4()), up = this._up || (this._up = new THREE.Vector3(0, 1, 0));
    for (const f of this.flights) {
      if (!f.landed) {
        const b = this.sim.ents.get(f.id);
        if (b && this.sim.visible(b)) this.catchPoint(b, f.last);
        f.to.lerp(f.last, f.t > 0.88 ? 1 : Math.min(1, dt * 12));
        f.t = Math.min(1, f.t + dt / f.dur);
        const u = f.t < 0.5 ? 2 * f.t * f.t : 1 - Math.pow(-2 * f.t + 2, 2) / 2;
        const dist = f.from.distanceTo(f.to);
        f.mid.copy(f.from).lerp(f.to, 0.5); f.mid.y += 0.9 + dist * 0.25;
        const v = 1 - u;
        tmp.set(v * v * f.from.x + 2 * v * u * f.mid.x + u * u * f.to.x, v * v * f.from.y + 2 * v * u * f.mid.y + u * u * f.to.y, v * v * f.from.z + 2 * v * u * f.mid.z + u * u * f.to.z);
        const dir = tmp.clone().sub(f.plane.position);
        if (dir.lengthSq() > 1e-8) {
          m4.lookAt(tmp, f.plane.position, up);
          const goal = new THREE.Quaternion().setFromRotationMatrix(m4);
          if (!f.started) { f.q.copy(goal); f.started = true; } else f.q.rotateTowards(goal, dt * 6);
          f.plane.quaternion.copy(f.q);
          f.plane.rotateZ(Math.sin(f.t * Math.PI * 3) * 0.3);
        }
        f.plane.position.copy(tmp);
        if (f.n < 64) { f.trail.geometry.attributes.position.setXYZ(f.n, tmp.x, tmp.y, tmp.z); f.n++; f.trail.geometry.attributes.position.needsUpdate = true; f.trail.geometry.setDrawRange(0, f.n); }
        const rf = b && this.figs.get(f.id);
        if (rf && f.t > 0.7) rf.catchUntil = performance.now() + 500;
        if (f.t >= 1) {
          f.landed = true; f.plane.visible = false; f.landAt = f.to.clone();
          this.lastLanding = { id: f.id, x: f.to.x, y: f.to.y, z: f.to.z, hand: b ? this.catchPoint(b, new THREE.Vector3()).toArray() : null };
          const mat = new THREE.MeshBasicMaterial({ color: f.col, transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false });
          const m = new THREE.Mesh(rippleGeo, mat); m.position.set(f.to.x, 0.06, f.to.z); this.dynamic.add(m);
          this.ripples.push({ m, mat, t: 0 });
        }
      } else { f.fade -= dt * 1.6; f.trailMat.opacity = Math.max(0, f.fade) * 0.85; }
    }
    this.flights = this.flights.filter((f) => { if (f.landed && f.fade <= 0) { f.trail.geometry.dispose(); f.trailMat.dispose(); this.dynamic.remove(f.trail, f.plane); return false; } return true; });
    for (const r of this.ripples) { r.t += dt; r.m.scale.setScalar(1 + r.t * 2.2); r.mat.opacity = Math.max(0, 0.9 - r.t * 1.4); }
    this.ripples = this.ripples.filter((r) => { if (r.mat.opacity <= 0) { r.mat.dispose(); this.dynamic.remove(r.m); return false; } return true; });
    return FPS;
  }

  syncRising(t) {
    let amb = 0;
    for (const f of this.sim.fx) {
      if (!f.mesh) {
        const e = this.sim.ents.get(f.id);
        if (!e) continue;
        f.mesh = new THREE.Sprite(badgeMat(f.kind === 'tick' ? 'tick' : 'cross', TONE).clone());
        f.mesh.scale.setScalar(0.5);
        f.base = e.slot ? { x: e.slot.desk.x, z: e.slot.desk.z } : { x: e.pos.x, z: e.pos.z };
        this.dynamic.add(f.mesh); this.rising.push(f);
      }
      const k = Math.min(1, (t - f.t0) / f.dur);
      f.mesh.position.set(f.base.x, 1.35 + (this.reduce ? 0.3 : ease(k) * 0.7), f.base.z);
      f.mesh.material.opacity = k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3;
      amb = FPS;
    }
    this.rising = this.rising.filter((f) => { if (this.sim.fx.includes(f)) return true; this.dynamic.remove(f.mesh); f.mesh.material.dispose(); return false; });
    return amb;
  }

  label(text, w, h, wm, hm) {
    const tx = canvasTex(w, h, (g) => { g.fillStyle = '#F4F2EC'; g.fillRect(0, 0, w, h); g.fillStyle = '#25272A'; g.font = `650 ${Math.round(h * 0.5)}px ${FONT}`; g.textBaseline = 'middle'; g.textAlign = 'center'; g.fillText(text, w / 2, h / 2 + 3, w - 40); });
    return new THREE.Mesh(new THREE.PlaneGeometry(wm, hm), new THREE.MeshBasicMaterial({ map: tx, side: THREE.DoubleSide, toneMapped: false }));
  }
  spawnTruck(msg) {
    if (!this.ready || this.reduce || this.vehicles.filter((v) => v.kind === 'truck').length >= 2) return;
    const k = new Kit();
    k.add(G.rbox(3.0, 1.5, 1.5, 0.08), '#f4f3f0', -0.4, 1.05, 0);
    k.add(G.rbox(1.1, 1.1, 1.45, 0.08), '#e07a5f', 1.6, 0.85, 0);
    k.add(G.box(0.05, 0.5, 1.2), '#2d3340', 2.16, 1.05, 0, { cast: false });
    for (const x of [-1.3, 1.5]) for (const z of [-0.72, 0.72]) k.add(G.cyl(0.32, 0.32, 0.22, 12), '#22252b', x, 0.32, z, { rx: Math.PI / 2 });
    const g = k.build(false);
    if (msg) { const m = this.label(msg.slice(0, 26), 768, 128, 2.6, 0.43); m.position.set(-0.4, 1.15, 0.76); g.add(m); const m2 = m.clone(); m2.position.z = -0.76; m2.rotation.y = Math.PI; g.add(m2); }
    g.rotation.y = Math.PI; g.position.set(60, -0.3, 24.2);
    this.dynamic.add(g);
    this.vehicles.push({ kind: 'truck', g, x: 60, v: 0 });
  }
  spawnPlane(ref) {
    if (!this.ready || this.reduce || this.vehicles.some((v) => v.kind === 'plane')) return;
    const k = new Kit();
    k.add(G.cap(0.35, 3.6), '#f4f3f0', 0, 0, 0, { rz: Math.PI / 2 });
    k.add(G.rbox(1.1, 0.08, 5.4, 0.03), '#f4f3f0', 0.2, 0, 0);
    k.add(G.rbox(0.6, 0.9, 0.06, 0.02), '#e07a5f', -2.0, 0.45, 0);
    k.add(G.rbox(0.5, 0.06, 1.7, 0.02), '#f4f3f0', -2.0, 0.05, 0);
    const g = k.build(false);
    const b = this.label(ref ? 'Pushed to ' + ref : 'Pushed', 1024, 160, 7, 1.1); b.position.set(-7.8, 0, 0); g.add(b);
    const a = new THREE.Vector3(PL.x0 - 50, 22, -30), c = new THREE.Vector3(PL.x1 + 50, 22, 4);
    g.position.copy(a); g.rotation.y = -Math.atan2(c.z - a.z, c.x - a.x);
    this.dynamic.add(g);
    this.vehicles.push({ kind: 'plane', g, a, c, dur: 13000, t0: performance.now() });
  }
  syncVehicles(t) {
    if (!this.vehicles.length) return 0;
    const dt = Math.min(0.05, (t - (this.vt || t)) / 1000); this.vt = t;
    for (let i = this.vehicles.length - 1; i >= 0; i--) {
      const v = this.vehicles[i];
      let done;
      if (v.kind === 'truck') { v.v = Math.min(8, v.v + dt * 3); v.x -= v.v * dt; v.g.position.x = v.x; done = v.x < -70; }
      else { const u = (t - v.t0) / v.dur; v.g.position.lerpVectors(v.a, v.c, Math.min(1, u)); done = u >= 1; }
      if (done) { this.dynamic.remove(v.g); this.vehicles.splice(i, 1); }
    }
    return FPS;
  }

  resize(w, h) {
    this.r.setSize(w, h, false);
    this.vw = w; this.vh = h;
    this.cam.aspect = w / h; this.cam.updateProjectionMatrix();
    this.need = true;
  }
  orbitTarget() { return this.controls ? this.controls.target : this.target; }
  viewFor(kind, ents) {
    const pts = [];
    if (kind === 'overview') pts.push([SITE.x0 + 1, SITE.z0, 0], [SITE.x1, SITE.z0, 0], [SITE.x0 + 1, SITE.z1 + 2, 0], [SITE.x1, SITE.z1 + 2, 0], [SITE.x0 + 1, SITE.z0, 3.4], [SITE.x1, SITE.z0, 3.4]);
    else for (const e of ents) { const r = kind === 'agent' ? 2.4 : 3; pts.push([e.pos.x - r, e.pos.z - r, 0], [e.pos.x + r, e.pos.z + r, 0], [e.pos.x, e.pos.z, 2.0]); }
    if (!pts.length) pts.push([OWNER_DOOR.x - 6, OWNER_DOOR.z - 6, 0], [OWNER_DOOR.x + 6, OWNER_DOOR.z + 2, 0]);
    const cur = this.orbitTarget();
    const dir = this.cam.position.clone().sub(cur).normalize();
    const fwd = dir.clone().negate();
    const right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0)).normalize();
    const up = new THREE.Vector3().crossVectors(right, fwd).normalize();
    const c = new THREE.Vector3();
    for (const [x, z, y] of pts) c.add(new THREE.Vector3(x, y, z));
    c.divideScalar(pts.length); c.y = 0;
    let mx = 0, my = 0;
    for (const [x, z, y] of pts) { const d = new THREE.Vector3(x, y, z).sub(c); mx = Math.max(mx, Math.abs(d.dot(right))); my = Math.max(my, Math.abs(d.dot(up))); }
    const pad = this.pad || { top: 0, bottom: 0, right: 0 };
    const uh = Math.max(0.3, (this.vh - pad.top - pad.bottom) / this.vh), uw = Math.max(0.3, (this.vw - (pad.right || 0)) / this.vw);
    const tv = Math.tan((this.cam.fov * Math.PI) / 360);
    let dist = Math.max(my / (tv * uh), mx / (tv * this.cam.aspect * uw)) * 1.06;
    const probe = this.cam.clone();
    for (let i = 0; i < 4; i++) {
      probe.position.copy(c).addScaledVector(dir, dist); probe.lookAt(c); probe.updateMatrixWorld(); probe.updateProjectionMatrix();
      let ex = 0, ey = 0;
      for (const [x, z, y] of pts) { const v = new THREE.Vector3(x, y, z).project(probe); ex = Math.max(ex, Math.abs(v.x)); ey = Math.max(ey, Math.abs(v.y)); }
      dist *= Math.max(ex / uw, ey / uh) * 1.04;
    }
    if (kind === 'agent') dist = Math.min(22, Math.max(8.5, dist)); else dist = Math.max(10, dist);
    const wpp = (2 * dist * tv) / this.vh;
    const shiftY = (pad.bottom - pad.top) / 2, shiftX = (pad.right || 0) / 2;
    return { target: c.clone().addScaledVector(up, -shiftY * wpp).addScaledVector(right, shiftX * wpp), dist };
  }
  flyTo(v, follow) {
    // One NaN in camGoal poisons the orbit target for good, so a bad view is refused and the camera stays put.
    if (!finiteV(v.target) || !Number.isFinite(v.dist)) return;
    this.camGoal = { target: v.target.clone(), dist: v.dist };
    this.follow = follow || null;
    if (this.reduce) this.stepCam(1);
    this.need = true;
  }
  stepCam(dt) {
    const cur = this.orbitTarget();
    let moved = false;
    if (this.follow) { const e = this.sim.ents.get(this.follow) || this.petById(this.follow); if (e && this.camGoal) { const g = this.viewFor('agent', [e]).target; if (finiteV(g)) this.camGoal.target.copy(g); moved = true; } }
    const off = this.cam.position.clone().sub(cur);
    if (this.camGoal) {
      const k = this.reduce ? 1 : 1 - Math.exp(-dt * 4.2);
      cur.lerp(this.camGoal.target, k);
      const d = off.length(), nd = d + (this.camGoal.dist - d) * k;
      off.setLength(nd);
      const done = cur.distanceTo(this.camGoal.target) < 0.01 && Math.abs(nd - this.camGoal.dist) < 0.01;
      if (done) { cur.copy(this.camGoal.target); off.setLength(this.camGoal.dist); if (!this.follow) this.camGoal = null; }
      moved = !done;
      this.cam.position.copy(cur).add(off);
      this.cam.lookAt(cur);
    }
    if (this.controls && this.controls.update()) moved = true;
    if (moved) { this.cam.updateMatrixWorld(); this.need = true; }
    return moved;
  }
  figRect(e) { const f = this.figs.get(e.id), mk = f && (f.dots.visible || f.badge.visible || f.zzz.visible); const a = this.project(e, mk ? 2.7 : 1.95), b = this.project(e, 0); const h = Math.max(8, b.y - a.y), w = h * 0.5; return { x: a.x - w / 2, y: a.y, w, h }; }
  project(e, y = 2.25) {
    const v = new THREE.Vector3(e.pos.x, y, e.pos.z).project(this.cam);
    return { x: (v.x * 0.5 + 0.5) * this.vw, y: (-v.y * 0.5 + 0.5) * this.vh };
  }
  // Figures first (exact hit boxes), then pets, then the static pick index, then the floor.
  pickAny(cx, cy) {
    const id = this.pick(cx, cy);
    if (id) return { ent: id };
    const ray = this.raycaster.ray, v = this.tv;
    let best = null, bd = Infinity;
    const test = (x, y, z, r, hit) => { v.set(x, y, z); if (ray.distanceSqToPoint(v) > r * r) return; const d = ray.origin.distanceTo(v); if (d < bd) { bd = d; best = hit; } };
    const tanH = Math.tan((this.cam.fov * Math.PI) / 360), px12 = (d) => (12 * 2 * d * tanH) / (this.vh || 900);
    const minR = (x, y, z, base) => Math.max(base, px12(this.cam.position.distanceTo(v.set(x, y, z))));
    for (const p of this.sim.pets.list) test(p.pos.x, 0.35 + p.y, p.pos.z, minR(p.pos.x, 0.35, p.pos.z, 0.5), { pet: p.id });
    if (best) return best;
    for (const [id2, f] of this.figs) if (f.root.visible) test(f.root.position.x, 1.0, f.root.position.z, minR(f.root.position.x, 1, f.root.position.z, 0.45), { ent: id2 });
    if (best) return best;
    for (const o of this.H.picks) test(o.x, o.y, o.z, o.r, { obj: o });
    if (best) return best;
    const t = -ray.origin.y / ray.direction.y;
    if (ray.direction.y < 0 && t > 0) {
      v.copy(ray.direction).multiplyScalar(t).add(ray.origin);
      if ((v.x > PL.x0 && v.x < PL.x1 && v.z > PL.z0 && v.z < PL.z1) || (v.x >= GYM.x0 && v.x < GYM.x1 && v.z > GYM.z0 && v.z < GYM.z1)) return { floor: { x: v.x, z: v.z } };
      if (v.x > PL.x0 - 6 && v.x < SITE.x1 + 6 && v.z > PL.z0 - 6 && v.z < PL.z1 + 12) {
        const label = v.z > PL.z1 && Math.abs(v.x + 20.5) < 3 ? 'Entrance' : v.z > PL.z1 + 3.4 ? 'Street' : v.z > PL.z1 ? 'Pavement' : 'Garden';
        return { outdoor: { kind: 'outdoor', label, x: v.x, y: 0, z: v.z, r: 1.5 } };
      }
    }
    return null;
  }
  greet(id) {
    const f = this.figs.get(id), e = this.sim.ents.get(id);
    if (!f || !e) return;
    const urgent = !!(e.script || e.meet || (e.data.wf && this.sim.runZone.has(e.data.wf)) || /^(owner|permission|blocked|error)$/.test(e.data.state));
    const now = performance.now();
    if (now - (f.lastClick || 0) > 15000) f.clicks = [];
    f.clicks = (f.clicks || []).filter((c) => now - c < 6000); f.clicks.push(now); f.lastClick = now;
    // Repeated clicks on a working agent escalate: friendly wave, then a flat wave with an eye-roll, then a grumble and harder typing.
    const lvl = WORKING.has(e.data.state) ? Math.min(3, f.clicks.length) : 1;
    f.greet = { quick: urgent, e: 0, lvl, dur: lvl === 2 ? 1.6 : lvl === 3 ? 2.6 : urgent ? 1.5 : 3.0 }; f.waveT0 = now;
    if (lvl === 3) f.hardUntil = now + 2600 + 4000;
    if (!urgent && lvl === 1) this.sim.pause(e, 3000);
    this.need = true;
  }
  frame(x, y, z, dist) { this.flyTo({ target: new THREE.Vector3(x, y, z), dist }); }

  pick(cx, cy) {
    if (!this.ready) return null;
    const rect = this.canvas.getBoundingClientRect();
    const v = new THREE.Vector2(((cx - rect.left) / rect.width) * 2 - 1, -((cy - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(v, this.cam);
    const hits = this.raycaster.intersectObjects([...this.figs.values()].filter((f) => f.root.visible).map((f) => f.hit), false);
    if (hits.length < 2) return hits.length ? hits[0].object.userData.id : null;
    // Overlapping hit boxes in a crowd: the figure whose body centre is nearest the click on screen wins.
    let best = null, bd = Infinity;
    for (const h of hits) { const e = this.sim.ents.get(h.object.userData.id); if (!e) continue; const p = this.project(e, 1.0), d = Math.hypot(p.x - (cx - rect.left), p.y - (cy - rect.top)); if (d < bd) { bd = d; best = e.id; } }
    return best;
  }
  render(t) {
    const t0 = performance.now();
    if (this.shadows && this.shadowDirty && t0 - (this.shadowAt || 0) > 100) { this.r.shadowMap.needsUpdate = true; this.shadowDirty = false; this.shadowAt = t0; }
    this.r.info.reset();
    this.r.render(this.scene, this.cam);
    const ms = performance.now() - t0;
    this.renders++; this.need = false;
    const p = this.perf;
    p.ms = p.ms * 0.9 + ms * 0.1; p.calls = this.r.info.render.calls; p.tris = this.r.info.render.triangles; p.pr = this.pr;
    this.adapt(t0);
    if (this.statsEl && t0 - (this.statsAt || 0) > 250) {
      this.statsAt = t0;
      this.statsEl.textContent = `fps ${p.fps ? p.fps.toFixed(0) : '-'}  cpu ${p.ms.toFixed(2)} ms\ncalls ${p.calls}  tris ${(p.tris / 1000).toFixed(0)}k\npx ${this.pr.toFixed(2)}  renders ${this.renders}`;
    }
  }
  // Steps resolution only after sustained slow or fast streaks, with a cooldown, so it cannot oscillate.
  adapt(now) {
    const gap = now - (this.lastFrameAt || 0);
    this.lastFrameAt = now;
    if (gap > 70) { this.streak = 0; return; }
    const p = this.perf;
    p.fps = p.fps ? p.fps * 0.9 + (1000 / gap) * 0.1 : 1000 / gap;
    this.slow = gap > 22 ? (this.slow || 0) + 1 : Math.max(0, (this.slow || 0) - 1);
    this.fast = gap < 18 ? (this.fast || 0) + 1 : 0;
    if (now - (this.prAt || 0) < 4000) return;
    let next = this.pr;
    if (this.slow > 90) next = Math.max(0.75, this.pr - 0.25);
    else if (this.fast > 1800 && this.pr < this.prCap && now - (this.downAt || 0) > 60000) next = Math.min(this.prCap, this.pr + 0.25);
    if (next !== this.pr) {
      if (next < this.pr) this.downAt = now;
      this.pr = next; this.prAt = now; this.slow = 0; this.fast = 0;
      this.r.setPixelRatio(next); this.resize(this.vw, this.vh);
    }
  }
}
