// Part-based figure and pose values adapted from develop212/agent-floor src/world/Character.ts (MIT, see THIRD-PARTY.md).
import * as THREE from 'three';
import { Kit, G, hash, damp } from './kit3d.js';
import { propOf } from './personas.js';
import { exPose } from './workout.js';

const SEAT_H = 0.5, STAND_H = 0.78;
const SHIRTS = ['#3d5a80', '#e07a5f', '#81b29a', '#f2cc8f', '#6d597a', '#457b9d', '#e76f51', '#2a9d8f', '#bc6c25', '#577590', '#c44536', '#4d908e'];
const SKIN = ['#f1c7a5', '#e0ac85', '#c68863', '#9c6644', '#7a4a2e', '#f6d5bd', '#d9a066'];
const HAIR = ['#1f1a17', '#3b2a20', '#6b4423', '#a5682a', '#d9b26f', '#b6b6b6', '#2f2f3a', '#7c2d12'];
const PANTS = ['#2b2f3a', '#3a4252', '#4a3f35', '#23324a'];
const DARK = '#1d1f24';
const HATS = new Set(['tophat', 'beanie', 'cap', 'beret', 'bowler', 'crown', 'hardhat', 'hood']);
const PROPC = { tophat: '#1c1d20', crown: '#e2b33c', hardhat: '#f2b632', leaf: '#5aa05a', quill: '#f4efe6', pencil: '#f2c14e', badge: '#f4efe6', tie: '#8d2f2f', bowtie: '#2f4a8d', beret: '#b23a48', beanie: '#e07a5f', cap: '#3d5a80', bowler: '#2b2b2b', hood: '#55606e', visor: '#2a9d8f', headband: '#e76f51', goggles: '#2f3a44', shades: '#111214' };

export const hitGeo = new THREE.BoxGeometry(0.75, 1.8, 0.75).translate(0, 0.9, 0);
const hitMat = new THREE.MeshBasicMaterial({ visible: false });
const ringGeo = new THREE.RingGeometry(0.42, 0.55, 32).rotateX(-Math.PI / 2);
const selGeo = new THREE.RingGeometry(0.62, 0.7, 40).rotateX(-Math.PI / 2);
const blobGeo = new THREE.CircleGeometry(0.42, 20).rotateX(-Math.PI / 2);
const blobMat = new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.16, depthWrite: false });
const selMat = new THREE.MeshBasicMaterial({ color: '#1E1D1B', transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false });
const ringMats = new Map();
function ringMat(c) { let m = ringMats.get(c); if (!m) { m = new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.6, depthWrite: false, toneMapped: false }); ringMats.set(c, m); } return m; }

const badgeMats = new Map();
export function badgeMat(kind, TONE) {
  let m = badgeMats.get(kind);
  if (m) return m;
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  const col = { amber: TONE.amber, red: TONE.red, done: TONE.green, think: '#ffffff', blue: TONE.blue, tick: TONE.green, cross: TONE.red }[kind];
  g.shadowColor = 'rgba(0,0,0,0.25)'; g.shadowBlur = 10; g.shadowOffsetY = 3;
  g.fillStyle = col; g.beginPath(); g.arc(64, 60, 46, 0, Math.PI * 2); g.fill();
  g.shadowColor = 'transparent';
  g.strokeStyle = g.fillStyle = '#ffffff'; g.lineCap = g.lineJoin = 'round';
  if (kind === 'done' || kind === 'tick') { g.lineWidth = 12; g.beginPath(); g.moveTo(42, 62); g.lineTo(58, 78); g.lineTo(88, 46); g.stroke(); }
  else if (kind === 'cross') { g.lineWidth = 12; g.beginPath(); g.moveTo(46, 42); g.lineTo(82, 78); g.moveTo(82, 42); g.lineTo(46, 78); g.stroke(); }
  else if (kind === 'think' || kind === 'blue') { g.fillStyle = kind === 'think' ? '#4A7DB0' : '#ffffff'; for (let i = 0; i < 3; i++) { g.beginPath(); g.arc(40 + i * 24, 60, 8, 0, Math.PI * 2); g.fill(); } }
  else { g.fillRect(58, 30, 12, 38); g.beginPath(); g.arc(64, 84, 7.5, 0, Math.PI * 2); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  m = new THREE.SpriteMaterial({ map: t, depthWrite: false, transparent: true, toneMapped: false });
  badgeMats.set(kind, m);
  return m;
}

const dotsMats = [];
function dotsMat(n) {
  if (dotsMats[n]) return dotsMats[n];
  const c = document.createElement('canvas'); c.width = 128; c.height = 80;
  const g = c.getContext('2d');
  g.shadowColor = 'rgba(0,0,0,0.22)'; g.shadowBlur = 8; g.shadowOffsetY = 2;
  g.fillStyle = '#ffffff'; g.beginPath(); g.roundRect(8, 8, 112, 54, 27); g.fill();
  g.beginPath(); g.moveTo(30, 58); g.lineTo(22, 76); g.lineTo(46, 60); g.fill();
  g.shadowColor = 'transparent'; g.fillStyle = '#5a6068';
  for (let i = 0; i < 3; i++) { g.globalAlpha = i < n ? 1 : 0.25; g.beginPath(); g.arc(40 + i * 24, 35, 8, 0, Math.PI * 2); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return (dotsMats[n] = new THREE.SpriteMaterial({ map: t, depthWrite: false, transparent: true, toneMapped: false }));
}
const wfMats = new Map();
function wfMat(col) {
  let m = wfMats.get(col);
  if (m) return m;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#ffffff'; g.beginPath(); g.arc(32, 32, 28, 0, Math.PI * 2); g.fill();
  g.fillStyle = col; g.beginPath(); g.arc(32, 32, 21, 0, Math.PI * 2); g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  m = new THREE.SpriteMaterial({ map: t, depthWrite: false, transparent: true, toneMapped: false });
  wfMats.set(col, m);
  return m;
}
const boneMat = new THREE.MeshLambertMaterial({ color: '#f1ede2', transparent: true, opacity: 0 });
const holeMat = new THREE.MeshBasicMaterial({ color: '#1d1f24', transparent: true, opacity: 0 });
const boneCyl = new THREE.CylinderGeometry(0.035, 0.035, 1, 8), boneKnob = new THREE.SphereGeometry(0.055, 10, 8), skullGeo = new THREE.SphereGeometry(0.27, 18, 14), holeGeo = new THREE.SphereGeometry(0.055, 10, 8), ribGeo = new THREE.TorusGeometry(0.17, 0.022, 6, 18, Math.PI * 1.4);
const flushGeo = new THREE.SphereGeometry(0.262, 16, 12);
const mouthGeo = new THREE.SphereGeometry(0.05, 10, 8);
const mouthMat = new THREE.MeshBasicMaterial({ color: '#4a2620' });
const flushMat = new THREE.MeshBasicMaterial({ color: '#e0453a', transparent: true, opacity: 0.32, depthWrite: false });
let angryMat = null;
function grumbleMat() {
  if (angryMat) return angryMat;
  const c = document.createElement('canvas'); c.width = 128; c.height = 80;
  const g = c.getContext('2d');
  g.fillStyle = '#ffffff'; g.beginPath(); g.roundRect(20, 6, 88, 58, 22); g.fill();
  g.beginPath(); g.moveTo(52, 60); g.lineTo(44, 76); g.lineTo(66, 62); g.fill();
  g.fillStyle = '#D23F33'; g.font = '800 40px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('!#@', 64, 37);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return (angryMat = new THREE.SpriteMaterial({ map: t, depthWrite: false, transparent: true, toneMapped: false }));
}
let wMat = null;
function webMat() {
  if (wMat) return wMat;
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  g.strokeStyle = 'rgba(240,240,240,0.9)'; g.lineWidth = 2;
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; g.beginPath(); g.moveTo(64, 64); g.lineTo(64 + Math.cos(a) * 60, 64 + Math.sin(a) * 60); g.stroke(); }
  for (let r = 12; r < 60; r += 12) { g.beginPath(); for (let i = 0; i <= 8; i++) { const a = (i / 8) * Math.PI * 2; g.lineTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r); } g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return (wMat = new THREE.SpriteMaterial({ map: t, depthWrite: false, transparent: true, toneMapped: false }));
}
let zMat = null;
function zzzMat() {
  if (zMat) return zMat;
  const c = document.createElement('canvas'); c.width = 128; c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#ffffff'; g.strokeStyle = 'rgba(40,44,52,0.55)'; g.lineWidth = 5; g.textAlign = 'center'; g.textBaseline = 'middle';
  [[38, 100, 30], [66, 66, 38], [96, 28, 46]].forEach(([x, y, s]) => { g.font = `800 ${s}px sans-serif`; g.strokeText('z', x, y); g.fillText('z', x, y); });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return (zMat = new THREE.SpriteMaterial({ map: t, depthWrite: false, transparent: true, toneMapped: false }));
}
let alMat = null;
function alertMat() {
  if (alMat) return alMat;
  const c = document.createElement('canvas'); c.width = 128; c.height = 80;
  const g = c.getContext('2d');
  g.shadowColor = 'rgba(0,0,0,0.22)'; g.shadowBlur = 8; g.shadowOffsetY = 2;
  g.fillStyle = '#ffffff'; g.beginPath(); g.roundRect(30, 6, 68, 58, 29); g.fill();
  g.beginPath(); g.moveTo(52, 60); g.lineTo(44, 76); g.lineTo(66, 62); g.fill();
  g.shadowColor = 'transparent'; g.fillStyle = '#25272A'; g.fillRect(58, 16, 12, 28); g.beginPath(); g.arc(64, 52, 6.5, 0, Math.PI * 2); g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return (alMat = new THREE.SpriteMaterial({ map: t, depthWrite: false, transparent: true, toneMapped: false }));
}
let swMat = null;
function sweatMat() {
  if (swMat) return swMat;
  const c = document.createElement('canvas'); c.width = 64; c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#9cc3e0'; g.strokeStyle = 'rgba(40,60,90,0.55)'; g.lineWidth = 3;
  g.beginPath(); g.moveTo(32, 6); g.bezierCurveTo(46, 26, 52, 36, 52, 42); g.arc(32, 42, 20, 0, Math.PI); g.bezierCurveTo(12, 36, 18, 26, 32, 6); g.fill(); g.stroke();
  g.fillStyle = 'rgba(255,255,255,0.85)'; g.beginPath(); g.arc(25, 42, 5, 0, Math.PI * 2); g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return (swMat = new THREE.SpriteMaterial({ map: t, depthWrite: false, transparent: true, toneMapped: false }));
}
let qMat = null;
function questionMat() {
  if (qMat) return qMat;
  const c = document.createElement('canvas'); c.width = 128; c.height = 80;
  const g = c.getContext('2d');
  g.fillStyle = '#ffffff'; g.beginPath(); g.roundRect(30, 6, 68, 58, 29); g.fill();
  g.beginPath(); g.moveTo(52, 60); g.lineTo(44, 76); g.lineTo(66, 62); g.fill();
  g.fillStyle = '#4A7DB0'; g.font = '700 46px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('?', 64, 37);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return (qMat = new THREE.SpriteMaterial({ map: t, depthWrite: false, transparent: true, toneMapped: false }));
}
const env = (T, a, b) => (T <= a || T >= b ? 0 : Math.min(1, (T - a) / 0.18, (b - T) / 0.18));
function win(t, period, start, len) {
  const u = ((t % period) + period) % period;
  if (u < start || u > start + len) return 0;
  const x = (u - start) / len, a = Math.min(1, x / 0.25, (1 - x) / 0.25);
  return a * a * (3 - 2 * a);
}

function looks(type) {
  if (type === 'girlfriend') return { shirt: '#e3a6b8', skin: '#f1c7a5', hair: '#5b3424', style: 0, pants: '#46506a' };
  const h = hash(type || 'agent');
  return {
    shirt: type === 'main' ? '#2d3340' : type === 'owner' ? '#2f4a6d' : SHIRTS[h % SHIRTS.length],
    skin: SKIN[(h >>> 3) % SKIN.length], hair: HAIR[(h >>> 7) % HAIR.length], style: (h >>> 11) % 4, pants: PANTS[(h >>> 15) % PANTS.length],
  };
}

function addProp(k, p) {
  const c = PROPC[p] || DARK, s = 1.12;
  const B = (w, h, d, x, y, z, o = {}) => k.add(G.rbox(w * s, h * s, d * s, Math.min(w, h, d) * 0.3 * s), c, x * s, y * s + 0.03, z * s, o);
  const C = (r, h, x, y, z, o = {}) => k.add(G.cyl(r * s, r * s, h * s, 16), c, x * s, y * s + 0.03, z * s, o);
  const S = (r, x, y, z, sy = 1, o = {}) => k.add(G.sph(r * s, 14, 10), c, x * s, y * s + 0.03, z * s, { sy, ...o });
  switch (p) {
    case 'tophat': C(0.15, 0.3, 0, 0.36, 0); C(0.27, 0.025, 0, 0.21, 0); break;
    case 'headphones': case 'headset': k.add(G.tor(0.26, 0.022, 6, 16, Math.PI), DARK, 0, 0.04, 0); for (const x of [-1, 1]) C(0.075, 0.07, x * 0.25, 0.0, 0, { rz: Math.PI / 2 }); if (p === 'headset') B(0.02, 0.02, 0.2, 0.2, -0.1, -0.1); break;
    case 'glasses': for (const x of [-1, 1]) k.add(G.tor(0.06, 0.012, 5, 14), DARK, x * 0.09, 0.03, -0.25, { cast: false }); break;
    case 'beanie': S(0.25, 0, 0.1, 0, 0.72); S(0.06, 0, 0.29, 0); break;
    case 'visor': B(0.46, 0.04, 0.16, 0, 0.13, -0.16); break;
    case 'cap': S(0.245, 0, 0.1, 0, 0.6); B(0.24, 0.025, 0.2, 0, 0.1, -0.26); break;
    case 'beret': C(0.26, 0.07, 0.03, 0.22, 0, { rz: -0.25 }); break;
    case 'bun': S(0.11, 0, 0.2, 0.16); break;
    case 'quill': B(0.03, 0.34, 0.012, 0.22, 0.2, 0.03, { rz: -0.5 }); break;
    case 'leaf': S(0.09, 0.08, 0.28, 0, 0.35, { rz: -0.5 }); break;
    case 'pencil': B(0.025, 0.28, 0.025, 0.24, 0.06, -0.04, { rx: -1.1 }); break;
    case 'headband': k.add(G.tor(0.255, 0.03, 6, 20), c, 0, 0.12, 0, { rx: Math.PI / 2 }); break;
    case 'bowler': S(0.21, 0, 0.17, 0, 0.72); C(0.28, 0.022, 0, 0.15, 0); break;
    case 'crown': C(0.18, 0.07, 0, 0.27, 0); for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; k.add(G.cone(0.05, 0.14, 4), c, Math.cos(a) * 0.17, 0.4, Math.sin(a) * 0.17); } break;
    case 'shades': B(0.32, 0.07, 0.025, 0, 0.0, -0.25); break;
    case 'hood': S(0.29, 0, 0.0, 0.09, 1.02); break;
    case 'hardhat': S(0.26, 0, 0.1, 0, 0.72); C(0.32, 0.03, 0, 0.1, 0); break;
    case 'goggles': B(0.46, 0.035, 0.035, 0, 0.12, -0.12); for (const x of [-1, 1]) B(0.13, 0.08, 0.04, x * 0.08, 0.12, -0.21); break;
  }
}

let lodSink = null;
// Each part is built twice, coarse and fine; Figure.setLod shows one by camera distance.
const part = (target, describe) => {
  let first = null;
  for (const q of [1, 2.4]) {
    G.k = q;
    const k = new Kit(); describe(k);
    const g = k.build(false).children[0]; g.castShadow = false; g.userData.fine = q > 1; g.visible = q === 1;
    target.add(g); if (lodSink) lodSink.push(g); if (!first) first = g;
  }
  G.k = 1.2;
  return first;
};

// Holds used by few figures are built on first use, so an idle figure stays as light as before.
const LAZY = {
  towel: (k) => { k.add(G.rbox(0.05, 0.3, 0.16, 0.02), '#f4f1ea', 0, -0.08, -0.06); k.add(G.box(0.055, 0.03, 0.165), '#7fb0d9', 0, -0.14, -0.06); },
  dumbbell: (k) => { k.add(G.cyl(0.018, 0.018, 0.2), '#3a3f47', 0, -0.03, 0, { rz: Math.PI / 2 }); for (const s of [-1, 1]) k.add(G.cyl(0.05, 0.05, 0.05, 10), '#25272a', s * 0.1, -0.03, 0, { rz: Math.PI / 2 }); },
  dumbbellL: (k) => LAZY.dumbbell(k),
  book: (k) => { k.add(G.box(0.03, 0.2, 0.26), '#b5546a', 0, -0.03, -0.12, { rz: 0.5 }); k.add(G.box(0.035, 0.18, 0.24), '#f6f5f1', 0.004, -0.03, -0.12, { rz: 0.5 }); },
  sketch: (k) => { k.add(G.box(0.012, 0.26, 0.2), '#f6f5f1', 0, -0.05, -0.12, { rz: 0.5 }); k.add(G.box(0.014, 0.05, 0.2), '#6d597a', 0, 0.07, -0.12, { rz: 0.5 }); },
  snack: (k) => { k.add(G.cyl(0.1, 0.09, 0.02, 12), '#f4f1ea', 0, -0.02, -0.08); for (const [x, z] of [[-0.03, -0.06], [0.03, -0.09], [0.0, -0.11]]) k.add(G.sph(0.03, 8, 6), '#c98a4b', x, 0.01, z, { sy: 0.5 }); },
};

export class Figure {
  constructor(e, opts) {
    this.id = e.id;
    this.lodMeshes = lodSink = []; this.fine = false;
    const L = looks(e.type), prop = propOf(e.type);
    this.root = new THREE.Group();
    this.flip = new THREE.Group(); this.flip.rotation.y = Math.PI; this.root.add(this.flip);
    const P = () => new THREE.Group();
    Object.assign(this, { body: P(), torso: P(), head: P(), armL: P(), armR: P(), legL: P(), legR: P(), shinL: P(), shinR: P() });
    this.flip.add(this.body);
    this.torso.position.y = 0.3;
    part(this.torso, (k) => {
      k.add(G.cap(0.2, 0.2), L.shirt);
      k.add(G.cyl(0.07, 0.08, 0.06), L.skin, 0, 0.22, 0);
      if (prop === 'tie') { k.add(G.box(0.06, 0.2, 0.03), PROPC.tie, 0, 0.05, -0.2, { rx: 0.15 }); }
      if (prop === 'bowtie') k.add(G.box(0.14, 0.06, 0.04), PROPC.bowtie, 0, 0.17, -0.17);
      if (prop === 'lanyard') { k.add(G.box(0.03, 0.2, 0.02), '#c44536', -0.06, 0.12, -0.2, { rz: 0.35, rx: 0.15 }); k.add(G.box(0.03, 0.2, 0.02), '#c44536', 0.06, 0.12, -0.2, { rz: -0.35, rx: 0.15 }); k.add(G.box(0.1, 0.13, 0.015), '#f4efe6', 0, -0.02, -0.215, { rx: 0.15 }); }
      if (prop === 'badge') k.add(G.box(0.08, 0.1, 0.02), '#f4efe6', 0.09, 0.08, -0.2);
      if (e.type === 'main') { k.add(G.box(0.05, 0.22, 0.03), '#f2f0ea', 0, 0.06, -0.21, { rx: 0.15 }); k.add(G.box(0.03, 0.16, 0.035), '#c44536', 0, 0.04, -0.215, { rx: 0.15 }); }
    });
    this.body.add(this.torso);
    this.head.position.y = 0.52;
    part(this.head, (k) => {
      k.add(G.sph(0.25, 18, 14), L.skin);
      for (const x of [-1, 1]) {
        k.add(G.sph(0.034, 8, 6), DARK, x * 0.085, 0.02, -0.228, { cast: false });
        k.add(G.sph(0.035, 8, 6), '#f19a8a', x * 0.14, -0.06, -0.2, { sy: 0.6, sz: 0.4, cast: false });
      }
      const hat = HATS.has(prop);
      k.add(G.hemi(0.268), L.hair, 0, 0.02, 0.02, { rx: -0.32 });
      if (!hat && L.style === 1) k.add(G.sph(0.1), L.hair, 0, 0.22, 0.14);
      if (!hat && L.style === 2) k.add(G.rbox(0.46, 0.36, 0.16, 0.07), L.hair, 0, -0.1, 0.13);
      if (!hat && L.style === 3) for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; k.add(G.sph(0.075, 8, 6), L.hair, Math.cos(a) * 0.12, 0.24, Math.sin(a) * 0.12 + 0.03); }
      addProp(k, prop);
      if (e.type === 'girlfriend') {
        k.add(G.rbox(0.5, 0.5, 0.18, 0.08), L.hair, 0, -0.14, 0.13);
        for (const x of [-1, 1]) k.add(G.rbox(0.09, 0.34, 0.12, 0.04), L.hair, x * 0.24, -0.1, -0.06);
        k.add(G.sph(0.045, 8, 6), '#f19ab2', 0.2, 0.15, -0.14);
      }
      if (e.type === 'owner') {
        k.add(G.tor(0.285, 0.026, 6, 18, Math.PI), DARK, 0, 0.03, 0);
        for (const x of [-1, 1]) { k.add(G.cyl(0.085, 0.085, 0.08, 14), DARK, x * 0.27, 0, 0, { rz: Math.PI / 2 }); k.add(G.cyl(0.06, 0.06, 0.02, 14), '#b48cff', x * 0.315, 0, 0, { rz: Math.PI / 2, cast: false }); }
        k.add(G.box(0.018, 0.018, 0.3), DARK, 0.19, -0.09, -0.12, { ry: 0.67, rx: 0.3 });
        k.add(G.sph(0.032, 8, 6), DARK, 0.09, -0.14, -0.24);
      }
    });
    this.torso.add(this.head);
    for (const [arm, x] of [[this.armL, -1], [this.armR, 1]]) {
      arm.position.set(x * 0.255, 0.14, 0);
      part(arm, (k) => { k.add(G.cap(0.062, 0.24), L.shirt, 0, -0.16, 0); k.add(G.sph(0.07, 10, 8), L.skin, 0, -0.33, 0); });
      this.torso.add(arm);
    }
    for (const [leg, shin, x] of [[this.legL, this.shinL, -1], [this.legR, this.shinR, 1]]) {
      leg.position.set(x * 0.1, 0.08, 0);
      part(leg, (k) => k.add(G.cap(0.078, 0.2), L.pants, 0, -0.14, 0));
      shin.position.y = -0.3;
      part(shin, (k) => { k.add(G.cap(0.07, 0.18), L.pants, 0, -0.12, 0); k.add(G.rbox(0.13, 0.08, 0.2, 0.035), DARK, 0, -0.26, -0.04); });
      leg.add(shin);
      this.body.add(leg);
    }
    this.hand = new THREE.Group(); this.hand.position.set(0, -0.36, -0.02); this.armR.add(this.hand);
    this.holds = {};
    const hk = (name, describe) => { const g = new THREE.Group(); part(g, describe); g.visible = false; this.hand.add(g); this.holds[name] = g; };
    hk('folder', (k) => k.add(G.box(0.03, 0.34, 0.26), '#d9c49e', 0, -0.06, -0.1));
    hk('sheet', (k) => k.add(G.box(0.01, 0.3, 0.22), '#f6f5f1', 0, -0.06, -0.1));
    hk('card', (k) => { k.add(G.box(0.2, 0.13, 0.012), '#f6f5f1', 0, -0.02, -0.08); k.add(G.box(0.2, 0.025, 0.014), opts.TONE.amber, 0, 0.035, -0.08); });
    hk('clipboard', (k) => { k.add(G.box(0.02, 0.32, 0.24), '#8c6a4a', 0, -0.06, -0.1); k.add(G.box(0.022, 0.24, 0.18), '#f6f5f1', 0.004, -0.07, -0.1); });
    hk('paddle', (k) => { k.add(G.cyl(0.085, 0.085, 0.02, 14), '#c44536', 0, -0.13, -0.06, { rx: Math.PI / 2 }); k.add(G.box(0.03, 0.1, 0.025), '#8c6a4a', 0, -0.03, -0.06); });
    hk('tablet', (k) => { k.add(G.box(0.02, 0.26, 0.2), '#2d3340', 0, -0.06, -0.12); k.add(G.box(0.022, 0.22, 0.16), '#7fb0d9', 0.002, -0.06, -0.12); });
    hk('toolbox', (k) => { k.add(G.box(0.12, 0.16, 0.34), '#c44536', 0, -0.14, -0.04); k.add(G.box(0.03, 0.05, 0.2), '#2d3340', 0, -0.03, -0.04); });
    hk('phone', (k) => { k.add(G.box(0.02, 0.13, 0.07), '#1d1f24', 0, -0.03, -0.08); });
    hk('mug', (k) => { k.add(G.cyl(0.05, 0.045, 0.11, 12), '#f4f1ea', 0, 0.02, -0.06); });
    this.ring = new THREE.Mesh(ringGeo, ringMat('#000')); this.ring.position.y = 0.045; this.ring.visible = false; this.ring.renderOrder = 1; this.root.add(this.ring);
    this.sel = new THREE.Mesh(selGeo, selMat); this.sel.position.y = 0.048; this.sel.visible = false; this.sel.renderOrder = 1; this.root.add(this.sel);
    if (opts.blob) { const b = new THREE.Mesh(blobGeo, blobMat); b.position.y = 0.042; this.root.add(b); }
    this.badge = new THREE.Sprite(badgeMat('amber', opts.TONE)); this.badge.visible = false; this.badge.renderOrder = 5; this.root.add(this.badge);
    this.badgeKind = null; this.badgeS = 0; this.badgeV = 0;
    this.hit = new THREE.Mesh(hitGeo, hitMat); this.hit.userData.id = e.id; this.root.add(this.hit);
    if (e.type === 'girlfriend') this.flip.scale.setScalar(0.94);
    this.x = { by: null, bz: 0, brx: 0, ll: null, lr: null, sl: null, sr: null, asL: 1, asR: 1 }; this.xw = 0; this.xOn = false;
    this.phase = (hash(e.id) % 1000) / 160;
    this.zzz = new THREE.Sprite(zzzMat()); this.zzz.visible = false; this.zzz.renderOrder = 5; this.zzz.scale.setScalar(0.5); this.root.add(this.zzz);
    this.lie = 0;
    this.sit = 1; this.walkPhase = 0; this.hop = 0; this.hopV = 0; this.shake = 0; this.flinch = 0;
    lodSink = null;
    this.q = { lx: 0, rx: 0, lz: 0, rz: 0, tx: 0, tz: 0, hx: 0, hy: 0, hz: 0 };
    this.holdList = Object.entries(this.holds);
    this.wf = new THREE.Sprite(wfMat('#888888')); this.wf.visible = false; this.wf.renderOrder = 5; this.wf.scale.setScalar(0.2); this.root.add(this.wf); this.wfCol = null;
    this.dots = new THREE.Sprite(dotsMat(3)); this.dots.visible = false; this.dots.renderOrder = 5; this.dots.scale.set(0.42, 0.26, 1); this.root.add(this.dots);
    this.P = { catch: false, hard: false, greet: null, camLook: 0, camPitch: 0, swing: 0, cheer: false, pose: 'stand', sit: false, walk: false, hold: null, hopKick: false, shakeKick: false, flinchKick: false, look: null, say: false, listen: false, petLook: null };
    this.nodes = [];
    this.root.traverse((o) => { o.matrixAutoUpdate = false; if (o.userData.fine === undefined) this.nodes.push(o); });
  }

  setRing(color) {
    if (!color) { this.ring.visible = false; return; }
    this.ring.visible = true;
    if (this.ringColor !== color) { this.ringColor = color; this.ring.material = ringMat(color); }
  }

  setBadge(kind, TONE) {
    if (kind === this.badgeKind) return;
    this.badgeKind = kind;
    if (kind) { this.badge.material = badgeMat(kind, TONE); this.badgeS = 0; this.badgeV = 0; }
  }

  // Skeleton overlay built on first use: skull, ribs and limb bones parented to the existing joints so poses still drive it.
  buildSkeleton() {
    const mats = { bone: boneMat.clone(), hole: holeMat.clone() };
    const add = (parent, geo, mat, x, y, z, sx = 1, sy = 1, sz = 1, rx = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.rotation.x = rx; m.renderOrder = 2; parent.add(m); return m; };
    const list = [];
    list.push(add(this.head, skullGeo, mats.bone, 0, 0.02, 0));
    for (const x of [-1, 1]) list.push(add(this.head, holeGeo, mats.hole, x * 0.09, 0.03, -0.23, 1, 1.2, 0.5));
    list.push(add(this.head, holeGeo, mats.hole, 0, -0.09, -0.24, 1.4, 0.4, 0.4));
    for (let i = 0; i < 3; i++) list.push(add(this.torso, ribGeo, mats.bone, 0, 0.08 - i * 0.09, -0.02, 1, 1, 1, Math.PI / 2));
    list.push(add(this.torso, boneCyl, mats.bone, 0, 0.0, 0.12, 1, 0.42, 1));
    for (const arm of [this.armL, this.armR]) { list.push(add(arm, boneCyl, mats.bone, 0, -0.17, 0, 1, 0.32, 1)); list.push(add(arm, boneKnob, mats.bone, 0, -0.34, 0)); }
    for (const leg of [this.legL, this.legR, this.shinL, this.shinR]) list.push(add(leg, boneCyl, mats.bone, 0, -0.14, 0, 1.2, 0.28, 1.2));
    for (const m of list) { m.matrixAutoUpdate = false; m.updateMatrix(); }
    const web = new THREE.Sprite(webMat()); web.scale.setScalar(0.7); web.position.set(0.35, 1.05, 0.1); web.renderOrder = 4; this.root.add(web); web.matrixAutoUpdate = false; web.updateMatrix();
    this.skel = { mats, list, web, k: 0 };
    this.nodes.push(web);
  }
  // k: 0 = flesh, 1 = bones. Body parts hide once the bones are mostly in.
  setSkeleton(k) {
    if (!this.skel) { if (k <= 0) return; this.buildSkeleton(); }
    const S = this.skel;
    if (Math.abs(S.k - k) < 0.002) return;
    S.k = k;
    S.mats.bone.opacity = Math.min(1, k * 1.4); S.mats.hole.opacity = Math.min(1, k * 1.4);
    S.mats.bone.transparent = S.mats.hole.transparent = k < 0.7;
    for (const m of S.list) m.visible = k > 0.01;
    S.web.visible = k > 0.6; S.web.material.opacity = Math.max(0, (k - 0.6) / 0.4);
    const hideBody = k > 0.7;
    for (const m of this.lodMeshes) m.visible = !hideBody && m.userData.fine === this.fine;
    this.bodyHidden = hideBody;
  }

  // Boarding fade: one transparent clone of the shared body material, restored when fully visible.
  setFade(a) {
    if (a >= 0.999) { if (this.fadeMat) { for (const m of this.lodMeshes) m.material = this.baseMat; this.fadeMat.dispose(); this.fadeMat = null; } return; }
    if (!this.fadeMat) { this.baseMat = this.lodMeshes[0].material; this.fadeMat = this.baseMat.clone(); this.fadeMat.transparent = true; this.fadeMat.depthWrite = false; for (const m of this.lodMeshes) m.material = this.fadeMat; }
    this.fadeMat.opacity = Math.max(0, a);
  }
  ensureHold(name) {
    if (this.holds[name] || !LAZY[name]) return;
    let at = this.hand;
    if (name === 'dumbbellL') { if (!this.handL) { this.handL = new THREE.Group(); this.handL.position.set(0, -0.36, -0.02); this.handL.matrixAutoUpdate = false; this.handL.updateMatrix(); this.armL.add(this.handL); } at = this.handL; }
    lodSink = this.lodMeshes;
    const g = new THREE.Group(); g.matrixAutoUpdate = false; part(g, LAZY[name]); lodSink = null;
    for (const m of g.children) m.visible = !this.bodyHidden && m.userData.fine === this.fine;
    at.add(g); g.updateMatrix(); this.holds[name] = g; this.holdList.push([name, g]);
  }
  setBlanket(on) {
    if (on && !this.blanket) {
      const k = new Kit(); k.add(G.rbox(0.7, 0.2, 0.82, 0.08), '#e9b7c6', 0, 0, 0); k.add(G.rbox(0.6, 0.05, 0.14, 0.02), '#f7e3ea', 0, 0.09, -0.3);
      const m = k.build(false).children[0]; m.position.set(0, 0.42, 0.26); m.matrixAutoUpdate = false; m.updateMatrix(); this.root.add(m); this.blanket = m;
    }
    if (this.blanket) this.blanket.visible = !!on;
  }
  setWf(col) {
    if (col === this.wfCol) return;
    this.wfCol = col; this.wf.visible = !!col;
    if (col) this.wf.material = wfMat(col);
  }

  setLod(fine) {
    if (fine === this.fine) return;
    this.fine = fine;
    for (const m of this.lodMeshes) m.visible = !this.bodyHidden && m.userData.fine === fine;
  }

  commit() {
    for (const o of this.nodes) o.updateMatrix();
    this.root.updateMatrixWorld(true);
  }

  // Life layers run on wall time with a per-figure offset so neighbours never move in step.
  // Returns busy while a transition (sit, hop, badge) is still settling.
  pose(dt, t, p, reduce) {
    const live = reduce || (p.greet && !p.greet.quick) ? 0 : 1;
    const sitGoal = p.sit ? 1 : 0;
    this.sit = reduce ? sitGoal : damp(this.sit, sitGoal, 9, dt);
    let busy = Math.abs(this.sit - sitGoal) > 0.002;
    if (p.hopKick && !reduce) this.hopV = 5.2;
    if (this.hopV || this.hop > 0) {
      this.hopV -= 22 * dt; this.hop += this.hopV * dt;
      if (this.hop <= 0) { this.hop = 0; this.hopV = 0; } else busy = true;
    }
    if (p.shakeKick && !reduce) this.shake = 1;
    if (p.flinchKick && !reduce) this.flinch = 1;
    const s = this.sit, sin = Math.sin;
    const tt = t + this.phase * 13;
    const breath = sin(tt * 1.6) * live;
    const lieGoal = p.lie ? 1 : 0;
    this.lie = reduce ? lieGoal : damp(this.lie, lieGoal, 6, dt);
    if (Math.abs(this.lie - lieGoal) > 0.002) busy = true;
    const lie = this.lie, low = p.low ? 0.14 : 0;
    this.body.position.y = (STAND_H + (SEAT_H - low - STAND_H) * s) * (1 - lie) + (p.bed ? 0.6 : 0.24) * lie + this.hop * 0.25 + breath * 0.006;
    this.body.rotation.x = lie * (Math.PI / 2);
    const walk = p.walk && !reduce;
    const rush = walk && p.rush ? p.rush : 0;
    this.walkPhase = walk ? this.walkPhase + dt * 12 * (rush ? 1 + (rush - 1) * 0.6 : 1) : 0;
    const sw = walk ? sin(this.walkPhase) * (rush ? 0.8 : 0.65) : 0;
    if (walk) { this.body.position.y += Math.abs(sin(this.walkPhase)) * 0.04; busy = true; }
    const q = this.q;
    q.lx = 0; q.rx = 0; q.lz = 0; q.rz = 0; q.tx = breath * 0.02; q.tz = 0; q.hx = 0; q.hy = 0; q.hz = 0;
    let w = 0;
    switch (p.pose) {
      case 'walk': if (rush) { q.lx = 0.4 - sw * 1.1; q.rx = 0.4 + sw * 1.1; q.lz = 0.12; q.rz = -0.12; q.tx += 0.2; q.hx = -0.08; } else { q.lx = -sw * 0.8; q.rx = sw * 0.8; } break;
      // Gamer at the PC: left hand on the keys, right on the mouse with quick twitchy flicks, an occasional lean-in;
      // a fist pump or a frustrated head shake follows the game's own events.
      case 'game': {
        const f = p.freeze ? 0 : live, lean = win(tt, 9, 3, 2.4) * f;
        q.lx = 1.2 + sin(tt * 26) * 0.06 * f; q.lz = 0.3;
        q.rx = 1.15 + (sin(tt * 31) * 0.05 + sin(tt * 17.3 + 1) * 0.07) * f; q.rz = -0.32 + sin(tt * 23.1) * 0.06 * f;
        q.tx += 0.12 + lean * 0.16; q.hx = -0.06 + lean * 0.08; q.hy = sin(tt * 0.9) * 0.06 * f;
        if (p.tap != null) q.rx += Math.sin(Math.min(1, p.tap) * Math.PI) * 0.28;
        const fx = p.gfx;
        if (fx && live) {
          const e = fx.e;
          if (fx.kind === 'pump') { const k = env(e, 0, 1.2); q.rx = q.rx * (1 - k) + (2.75 + sin(e * 16) * 0.22) * k; q.rz -= 0.1 * k; q.tx -= 0.2 * k; q.hx -= 0.2 * k; this.body.position.y += Math.abs(sin(e * 16)) * 0.03 * k; }
          else { const k = env(e, 0, 1.3); q.hy += sin(e * 22) * 0.32 * k; q.tx -= 0.16 * k; q.lx = q.lx * (1 - k) + 0.7 * k; q.rx = q.rx * (1 - k) + 0.7 * k; q.hx += 0.1 * k; }
        }
        break;
      }
      case 'type': {
        const pause = p.hard ? 0 : win(tt, 9, 5.5, 1.7) * live, typing = live * (1 - pause), fq = p.hard ? 36 : 22, am = p.hard ? 0.2 : 0.13;
        q.lx = 1.25 + sin(tt * fq) * am * typing; q.rx = 1.25 + sin(tt * fq + 2.1) * am * typing; q.lz = 0.25; q.rz = -0.25;
        q.tx += 0.16 + pause * 0.06; q.hx = -0.1 + Math.abs(sin(tt * 7)) * 0.07 * typing + pause * 0.04; q.hy = pause * 0.42 + sin(tt * 0.5) * 0.05 * live;
        break;
      }
      case 'watch': {
        const lean = win(tt, 11, 2, 3.2) * live, look = win(tt, 11, 7, 1.5) * live;
        q.lx = 0.95; q.lz = 0.3; q.rx = 0.95 + lean * 1.25 + Math.max(0, sin(tt * 13)) * 0.09 * (1 - lean) * live; q.rz = -0.3 - lean * 0.32;
        q.tx += -0.06 + lean * 0.24; q.hx = lean * 0.1; q.hy = -look * 0.6 + sin(tt * 0.7) * 0.08 * live; q.hz = lean * 0.12;
        break;
      }
      case 'chin': {
        const scroll = win(tt, 7, 3, 1.6) * live;
        q.lx = 0.9 + scroll * 0.35 + scroll * sin(tt * 9) * 0.06; q.lz = 0.25; q.rx = 2.35 + sin(tt * 4.5) * 0.07 * live; q.rz = -0.62 + sin(tt * 4.5 + 1) * 0.05 * live;
        q.tx += 0.04; q.hz = 0.22 + sin(tt * 0.6) * 0.08 * live; q.hx = 0.18; q.hy = sin(tt * 0.45) * 0.25 * live;
        break;
      }
      case 'fold': {
        const mon = win(tt, 10, 1, 1.7) * live, watch = win(tt, 14, 8, 1.9) * live;
        q.lx = 0.9 + watch * 0.55; q.rx = 0.9; q.lz = 0.75 - watch * 0.95; q.rz = -0.75;
        q.tx += -0.08 + mon * 0.12; q.tz = sin(tt * 0.9) * 0.05 * live;
        q.hx = mon * 0.2 + watch * 0.28; q.hy = sin(tt * 0.5) * 0.35 * live * (1 - mon) * (1 - watch) - watch * 0.3;
        break;
      }
      case 'lean': {
        const st = win(tt, 16, 6, 2.3) * live;
        q.lx = 0.45 + st * 2.5; q.rx = 0.45 + st * 2.5; q.lz = 0.12 - st * 0.2; q.rz = -0.12 + st * 0.2; q.tx += -0.14 - st * 0.1;
        q.hx = -st * 0.25; q.hy = sin(tt * 0.4) * 0.4 * live * (1 - st);
        break;
      }
      case 'wave': w = win(tt, 6, 0, 2.6) * live; q.rz = 2.4 + w * (0.3 + sin(tt * 9) * 0.28); q.rx = 0.1; q.lx = 0.4; q.hy = sin(tt * 0.6) * 0.2 * live; break;
      case 'waveL': w = win(tt, 6, 0, 2.6) * live; q.lz = -(2.4 + w * (0.3 + sin(tt * 9) * 0.28)); q.lx = 0.1; q.rx = 0.9; q.rz = -0.2; q.hy = sin(tt * 0.6) * 0.2 * live; break;
      case 'headhands': q.lx = 2.3; q.rx = 2.3; q.lz = 0.45; q.rz = -0.45; q.tx += 0.2; q.hx = 0.35; q.hy = sin(tt * 1.2) * 0.12 * live; break;
      case 'sofa': {
        const fwd = win(tt, 24, 12, 10) * live;
        q.lx = 0.35 + fwd * 0.55; q.rx = 0.35 + fwd * 0.55; q.lz = 0.3 - fwd * 0.12; q.rz = -0.3 + fwd * 0.12;
        q.tx += -0.2 + fwd * 0.34; q.tz = sin(tt * 0.3) * 0.05 * live; q.hy = sin(tt * 0.35) * 0.3 * live; q.hx = fwd * 0.08;
        break;
      }
      case 'sip': {
        const sip = win(tt, 7, 1, 1.9) * live;
        q.rx = 1.15 + sip * 0.8; q.rz = -0.35 - sip * 0.1; q.lx = 0.25; q.lz = 0.1; q.hx = -sip * 0.2; q.hy = sin(tt * 0.5) * 0.3 * live * (1 - sip); q.tz = sin(tt * 0.35) * 0.04 * live;
        break;
      }
      case 'window': q.lx = -0.3; q.rx = -0.3; q.lz = 0.15; q.rz = -0.15; q.tz = sin(tt * 0.35) * 0.05 * live; q.hy = sin(tt * 0.27) * 0.38 * live; q.hx = -0.05; break;
      case 'present': {
        const point = win(tt, 7, 0.5, 3.2) * live;
        q.lx = 0.3 + point * 1.0; q.lz = -0.15 - point * 0.9; q.rx = 0.7 + sin(tt * 3.1) * 0.25 * live * (1 - point); q.rz = -0.2;
        q.hy = point * -0.9 + sin(tt * 0.5) * 0.2 * live * (1 - point); q.tz = sin(tt * 0.6) * 0.04 * live;
        break;
      }
      case 'foos': q.lx = 1.35; q.rx = 1.35; q.lz = 0.18; q.rz = -0.18; q.tx += 0.22 + sin(tt * 7) * 0.03 * live; q.tz = sin(tt * 5.3) * 0.08 * live; q.hx = 0.25; q.hy = sin(tt * 2.1) * 0.15 * live; break;
      case 'paddle': { const sw = (p.swing || 0) * live; q.rx = 0.9 + sw * 0.9; q.rz = -0.5 + sw * 0.6; q.lx = 0.5; q.lz = 0.2; q.tx += 0.12; q.tz = sw * 0.12; q.hx = 0.05; break; }
      case 'stretch': { const st = win(tt, 6, 0.5, 3.2) * live; q.lx = 0.08 + st * 2.9; q.rx = 0.08 + st * 2.9; q.lz = -st * 0.15; q.rz = st * 0.15; q.tx += -st * 0.12; q.hx = -st * 0.3; q.tz = sin(tt * 0.8) * 0.06 * live * (1 - st); break; }
      case 'read': q.rx = 0.95 + sin(tt * 0.7) * 0.05 * live; q.rz = -0.2; q.lx = 0.9; q.lz = 0.2; q.hx = 0.38; q.hy = sin(tt * 0.4) * 0.12 * live; q.tz = sin(tt * 0.5) * 0.03 * live; break;
      case 'deskNap': { const br = sin(tt * 0.9) * live; q.lx = 1.5; q.rx = 1.5; q.lz = 0.62; q.rz = -0.62; q.tx += 0.62 + br * 0.025; q.hx = 0.42; q.hz = 0.38; q.hy = 0.25; break; }
      case 'doze': { const br = sin(tt * 0.9) * live, nod = win(tt, 13, 4, 2.5) * live; q.lx = 0.35; q.rx = 0.35; q.lz = 0.22; q.rz = -0.22; q.tx += -0.22 + br * 0.02; q.hx = 0.42 + nod * 0.12; q.hz = 0.28; break; }
      case 'lie': { const br = sin(tt * 0.9) * live; q.lx = 0.05; q.rx = 0.05; q.lz = 0.12; q.rz = -0.12; q.tx += br * 0.025; q.hx = -0.15; q.hy = 0.35; break; }
      case 'slump': q.lx = 0.15; q.rx = 0.15; q.lz = 0.18; q.rz = -0.18; q.tx += 0.32; q.hx = -0.55; q.hz = 0.25; break;
      case 'pat': q.tx += 0.42; q.hx = 0.4; q.rx = 0.95 + sin(tt * 5) * 0.2 * live; q.rz = -0.12; q.lx = 0.25; break;
      case 'talk': q.rx = 1.1 + sin(tt * 6) * 0.35 * live; q.rz = -0.2; q.lx = 0.5; break;
      case 'give': q.rx = 1.35; q.rz = -0.1; q.lx = 0.2; break;
      case 'place': q.rx = 1.0; q.tx += 0.2; q.hx = 0.2; break;
      case 'thumbsUp': q.rx = 1.6; q.rz = -0.3; q.lx = 0.1; break;
      case 'thumbsDown': q.rx = 1.2; q.rz = -0.3; q.hy = sin(tt * 14) * 0.25 * live; break;
      case 'nod': q.lx = 0.3; q.rx = 0.3; q.hx = sin(tt * 9) * 0.18 * live; break;
      case 'huddle': q.lx = 0.6; q.rx = 0.9 + sin(tt * 5) * 0.3 * live; q.rz = -0.15; break;
      case 'reshuffle': q.lx = 1.1 + sin(tt * 8) * 0.25 * live; q.rx = 1.1 + sin(tt * 8 + 1.6) * 0.25 * live; q.lz = 0.3; q.rz = -0.3; q.tx += 0.1; break;
      case 'hold': q.rx = 0.6; q.lx = 0.2; q.hy = sin(tt * 0.5) * 0.15 * live; break;
      case 'ex': { const x = this.x; x.by = null; x.bz = 0; x.brx = 0; x.ll = x.lr = x.sl = x.sr = null; x.asL = x.asR = 1; exPose(p.ex, p.exT, q, x); break; }
      case 'hug': q.lx = 1.35; q.rx = 1.35; q.lz = 0.72; q.rz = -0.72; q.tx += 0.14; q.hx = 0.08; q.hz = 0.2; break;
      case 'clap': { const c = sin(tt * 15); q.lx = 1.35; q.rx = 1.35; q.lz = 0.62 + c * 0.28 * live; q.rz = -0.62 - c * 0.28 * live; q.hx = -0.1; break; }
      case 'point': q.rx = 1.45; q.rz = -0.1; q.lx = 0.2; q.hx = -0.05; break;
      case 'shoulder': q.rx = 1.25 + sin(tt * 5) * 0.09 * live; q.rz = -0.1; q.lx = 0.2; q.tx += 0.14; q.hx = 0.12; break;
      case 'ruffle': q.rx = 1.95 + sin(tt * 13) * 0.13 * live; q.rz = -0.15 + sin(tt * 11) * 0.15 * live; q.lx = 0.7; q.tx += 0.1; q.hx = 0.1; break;
      case 'five': q.rx = 2.75; q.rz = 0.1; q.lx = 0.2; q.hx = -0.15; break;
      case 'stand': default: q.lx = 0.08 + sin(tt * 1.1) * 0.03 * live; q.rx = 0.08 + sin(tt * 1.1 + 1) * 0.03 * live; q.tz = sin(tt * 0.4) * 0.03 * live; q.hy = sin(tt * 0.33) * 0.3 * live; break;
    }
    // Tired (usage at 90% or more): a slight slump; a yawn lifts a hand to the mouth, tips the head back and opens the mouth.
    if (p.tired && !reduce) { q.tx += 0.07; q.hx += p.walk ? 0.07 : 0.12; }
    const yw = p.yawn && !reduce ? Math.sin(Math.min(1, p.yawn) * Math.PI) : 0;
    if (yw > 0) {
      const m = Math.min(1, yw * 1.6);
      q.rx = q.rx * (1 - m) + 2.4 * m; q.rz = q.rz * (1 - m) - 0.6 * m;
      q.hx = q.hx * (1 - yw) - 0.32 * yw; q.tx -= 0.12 * yw;
      if (!p.sit && !p.walk) { q.lx = q.lx * (1 - yw) + 0.5 * yw; q.lz -= 0.15 * yw; }
    }
    if (yw > 0.04 && !this.mouth) { this.mouth = new THREE.Mesh(mouthGeo, mouthMat); this.mouth.matrixAutoUpdate = false; this.mouth.position.set(0, -0.1, -0.226); this.head.add(this.mouth); this.nodes.push(this.mouth); }
    if (this.mouth) { this.mouth.visible = yw > 0.04; if (yw > 0.04) this.mouth.scale.set(1.05, 0.35 + yw * 1.15, 0.45); }
    if (p.look != null) q.hy = q.hy * 0.25 + p.look;
    if (p.ex === 'kneel') { q.rx = 1.0; q.lx = 0.4; q.tx += 0.3; q.hx = 0.2; q.hz = 0.38; }
    if (p.arm === 'five') { q.lx = 2.7; q.lz = 0.1; }
    else if (p.arm === 'hand') { q.lx = 0.75; q.lz = -0.25; q.hy = q.hy * 0.5 + 0.3; }
    else if (p.arm === 'ruffled') { q.hz += sin(tt * 11) * 0.12; q.hx += 0.1; }
    if (p.handOut === 'R') { q.rx = 0.3; q.rz = 0.35; } else if (p.handOut === 'L') { q.lx = 0.3; q.lz = -0.35; }
    if (p.wipe && live) { q.rx = 2.5 + sin(tt * 9) * 0.12; q.rz = -0.6 + sin(tt * 7) * 0.1; q.hx += 0.14; q.hz += 0.08; }
    if (p.cheer && !reduce) { this.body.position.y += Math.abs(sin(tt * 8)) * 0.09; q.lx = 2.9; q.rx = 2.9; q.lz = -0.25 + sin(tt * 12) * 0.1; q.rz = 0.25 - sin(tt * 12) * 0.1; q.hx = -0.25; }
    if (p.say && !reduce) {
      if (p.pose !== 'sip') { q.rx = (p.sit ? 0.75 : 1.0) + sin(tt * 6.5) * 0.3; q.rz = -0.25 + sin(tt * 4.1) * 0.12; }
      q.lx += sin(tt * 3.3) * 0.12; q.hx += sin(tt * 5) * 0.05;
    } else if (p.listen && !reduce) q.hx += win(tt, 3.2, 1, 0.7) * 0.16;
    if (p.petLook != null && !reduce) { const g = win(tt, 9, 4, 2); q.hy = q.hy * (1 - g) + p.petLook * g; q.hx += g * 0.3; }
    if (p.hold && (p.pose === 'stand' || p.pose === 'walk')) { q.rx = Math.max(q.rx, 0.55); }
    if (p.catch && !reduce) { q.rx = 2.4; q.rz = -0.15; q.hx -= 0.15; }
    // Click greeting: full = pause, puzzled tilt with a "?", look around, turn to the camera, bounce, wave, turn back.
    // Quick (mid-choreography or urgent) = glance and wave in place without stopping. Reduced motion = glance and nod.
    let turn = 0, ask = false, mad = false;
    const G = p.greet;
    // Aim at the live camera in the figure's own frame: standing turns the whole body, seated turns the body up to
    // about 130 degrees (the chair swivels) and the head takes the rest; the head pitches up (to about 35 degrees) and the torso leans back.
    const want = p.camLook || 0, pitch = Math.min(0.62, Math.max(0, p.camPitch || 0));
    const bodyMax = s > 0.5 ? 2.3 : 2.6;
    const aimBody = Math.max(-bodyMax, Math.min(bodyMax, want * (s > 0.5 ? 1 : 0.85))), aimHead = Math.max(-1.1, Math.min(1.1, want - aimBody));
    const aim = (w, k = 1) => { turn = aimBody * w * k; q.hy = q.hy * (1 - w) + aimHead * w * k; q.hx = q.hx * (1 - w) + pitch * w * k; q.tx -= Math.max(0, (p.camPitch || 0) - 0.62) * 0.4 * w * k; };
    if (G && G.lvl === 2) {
      const T = G.e, w = Math.sin(Math.min(1, T / 1.6) * Math.PI);
      if (reduce) q.hx -= 0.15 * w;
      else { aim(w, 0.7); q.rz = q.rz * (1 - w) + (1.9 + sin(tt * 10) * 0.15) * w; q.hx -= 0.2 * w; q.hz += sin(T * 5) * 0.15 * w; }
    } else if (G && G.lvl >= 3) {
      const T = G.e, w = env(T, 0, 2.6), angry = env(T, 0.7, 2.4);
      mad = angry > 0.2;
      if (reduce) { q.hy += 0.2 * w; q.hx += 0.1 * w; }
      else {
        aim(w, 0.8); q.hx += 0.25 * env(T, 0, 0.8);
        q.hy += sin(tt * 16) * 0.22 * angry;
        q.rx = q.rx * (1 - angry) + 2.1 * angry; q.rz = q.rz * (1 - angry) + (0.5 + sin(tt * 18) * 0.28) * angry;
      }
    } else if (G) {
      const T = G.e;
      if (reduce) { const w = env(T, 0, G.quick ? 1.5 : 3); q.hy = q.hy * (1 - w) + aimHead * w; q.hx += 0.22 * env(T, 0.4, 1.2); }
      else if (G.quick) {
        const w = Math.sin(Math.min(1, T / 1.5) * Math.PI);
        aim(w, 0.6);
        q.rz = q.rz * (1 - w) + (2.6 + sin(tt * 14) * 0.32) * w; q.rx = q.rx * (1 - w) + 0.2 * w;
      } else {
        const tilt = env(T, 0.35, 1.05), look = env(T, 1.0, 1.75), face = env(T, 1.7, 2.85), wave = env(T, 2.15, 2.8);
        ask = tilt > 0.2;
        q.hz += 0.3 * tilt;
        q.hy = q.hy * (1 - look) + look * sin(((T - 1.0) / 0.75) * Math.PI * 2) * 0.75;
        aim(face);
        if (T > 1.85 && T < 2.2) this.body.position.y += sin(((T - 1.85) / 0.35) * Math.PI) * 0.08 * (1 - s * 0.6);
        q.rz = q.rz * (1 - wave) + (2.6 + sin(tt * 14) * 0.32) * wave; q.rx = q.rx * (1 - wave) + 0.2 * wave;
      }
    }
    this.flip.rotation.y = Math.PI + turn;
    if (this.shake > 0) { q.hy += sin(this.shake * 30) * 0.35 * this.shake; this.shake = Math.max(0, this.shake - dt * 1.3); busy = true; }
    if (this.flinch > 0) { q.tx -= 0.35 * this.flinch; this.flinch = Math.max(0, this.flinch - dt * 2.4); busy = true; }
    const ex = p.pose === 'ex';
    const lam = reduce ? 1e9 : ex ? 26 : 12, l14 = reduce ? 1e9 : ex ? 40 : 14, l8 = reduce ? 1e9 : p.snap ? 26 : 8, l6 = reduce ? 1e9 : ex ? 20 : 6;
    this.dt = dt;
    // Exercise goals fade in over the normal pose, so stepping onto or off a machine never pops.
    const X = this.x;
    this.xw = reduce ? (ex ? 1 : 0) : damp(this.xw, ex ? 1 : 0, 7, dt);
    if (this.xw < 0.002 && !ex) this.xw = 0;
    const xw = this.xw;
    if (xw > 0 || this.xOn) {
      const b = this.body;
      if (X.by != null) b.position.y += (X.by - b.position.y) * xw;
      b.position.z = X.bz * xw; b.rotation.x += (X.brx - b.rotation.x) * xw;
      this.armL.scale.y = 1 + (X.asL - 1) * xw; this.armR.scale.y = 1 + (X.asR - 1) * xw;
      this.xOn = xw > 0;
      if (!ex) busy = true;
    }
    const mix = (base, goal) => (goal == null ? base : base + (goal - base) * xw);
    const fl = this.set(this.legL, 'x', mix(s * (Math.PI / 2) + sw, X.ll), l14), fr = this.set(this.legR, 'x', mix(s * (Math.PI / 2) - sw, X.lr), l14);
    const fs = this.set(this.shinL, 'x', mix(-s * (Math.PI / 2) - (walk ? Math.max(0, -sin(this.walkPhase)) * 0.7 : 0), X.sl), l14), ft = this.set(this.shinR, 'x', mix(-s * (Math.PI / 2) - (walk ? Math.max(0, sin(this.walkPhase)) * 0.7 : 0), X.sr), l14);
    if (!ex && (fl || fr || fs || ft)) busy = true;
    this.set(this.armL, 'x', q.lx, lam); this.set(this.armR, 'x', q.rx, lam); this.set(this.armL, 'z', q.lz, lam); this.set(this.armR, 'z', q.rz, lam);
    this.set(this.torso, 'x', -q.tx, l6); this.set(this.torso, 'z', q.tz, l6);
    this.set(this.head, 'x', q.hx, l8); this.set(this.head, 'y', q.hy, l8); this.set(this.head, 'z', q.hz, l8);
    if (p.hold) { this.ensureHold(p.hold); if (p.hold === 'dumbbell') this.ensureHold('dumbbellL'); }
    for (let i = 0; i < this.holdList.length; i++) { const n = this.holdList[i][0]; this.holdList[i][1].visible = p.hold === n || (n === 'dumbbellL' && p.hold === 'dumbbell'); }
    if (p.blanket || this.blanket) this.setBlanket(p.blanket);
    const goal = this.badgeKind ? 0.46 : 0;
    if (reduce) this.badgeS = goal; else { this.badgeV += ((goal - this.badgeS) * 260 - this.badgeV * 20) * Math.min(dt, 0.05); this.badgeS += this.badgeV * Math.min(dt, 0.05); }
    if (Math.abs(this.badgeS - goal) > 0.003 || Math.abs(this.badgeV) > 0.01) busy = true; else this.badgeS = goal;
    this.badge.visible = this.badgeS > 0.01;
    this.badge.scale.setScalar(Math.max(0.001, this.badgeS));
    this.badge.position.y = 2.38 - s * 0.32 + this.hop * 0.25;
    if (this.wfCol) this.wf.position.set(0.32, 1.86 - s * 0.32, 0);
    if (mad && !this.flush) { this.flush = new THREE.Mesh(flushGeo, flushMat); this.flush.matrixAutoUpdate = false; this.head.add(this.flush); this.nodes.push(this.flush); }
    if (this.flush) this.flush.visible = !!(G && G.lvl >= 3) && (mad || reduce);
    this.zzz.visible = !!p.zzz;
    if (p.zzz) {
      const k = reduce ? 0.5 : (t * 0.35 + this.phase) % 1;
      if (lie > 0.5) this.zzz.position.set(0.15, (p.bed ? 1.1 : 0.75) + k * 0.35, -0.75);
      else if (p.pose === 'deskNap') this.zzz.position.set(0.25, 1.55 + k * 0.35, 0.35);
      else this.zzz.position.set(0.3, 1.75 - low + k * 0.35, 0.05);
      this.zzz.material.opacity = 1;
      this.zzz.scale.setScalar(0.42 + k * 0.12);
      this.zzzK = k;
    }
    const talk = !!p.say && !reduce;
    this.dots.visible = talk || ask || (mad && !reduce) || !!p.alert;
    const pop = p.alert ? (reduce ? 1 : 1 - Math.pow(1 - Math.min(1, p.alertK || 0), 3)) : 1;
    this.dots.scale.set(0.42 * (0.85 + 0.15 * pop), 0.26 * (0.85 + 0.15 * pop), 1);
    if (p.alert) { this.dots.material = alertMat(); this.dots.position.set(-0.34, 2.22 - s * 0.32, 0); }
    else if (mad && !reduce) { this.dots.material = grumbleMat(); this.dots.position.set(-0.34, 2.22 - s * 0.32, 0); }
    else if (ask) { this.dots.material = questionMat(); this.dots.position.set(-0.34, 2.22 - s * 0.32, 0); }
    else if (talk) { this.dots.material = dotsMat(1 + (Math.floor(t * 3.2) % 3)); this.dots.position.set(-0.34, 2.22 - s * 0.32, 0); }
    if (p.sweat && !this.sweat) { this.sweat = new THREE.Sprite(sweatMat()); this.sweat.renderOrder = 5; this.sweat.matrixAutoUpdate = false; this.root.add(this.sweat); this.nodes.push(this.sweat); }
    if (this.sweat) {
      this.sweat.visible = !!p.sweat;
      if (p.sweat) { const k = reduce ? 0.3 : (t * 0.9 + this.phase) % 1; this.sweat.position.set(-0.27, 1.76 - s * 0.32 - k * 0.12, 0.08); this.sweat.scale.setScalar(0.13); this.sweat.material.opacity = reduce ? 1 : Math.min(1, (1 - k) * 3); }
    }
    this.commit();
    return busy;
  }

  set(o, ax, v, l) {
    const nv = damp(o.rotation[ax], v, l, this.dt);
    o.rotation[ax] = nv;
    return Math.abs(nv - v) > 0.002;
  }
}
