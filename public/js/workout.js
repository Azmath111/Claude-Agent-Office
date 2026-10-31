// Exercise poses for the gym, plus the stroke clocks the equipment shares. Every station runs a 16 s set: 13 s of
// work, then a rest with a towel. Yoga flows through four poses. x holds whole-body goals: height, forward slide,
// pitch, leg and shin angles, arm length (the figures have no elbows, so a shorter arm reads as a bent one).
const TAU = Math.PI * 2, HALF = Math.PI / 2;
export const SET = 16, WORK = 13;
const wave = (T, p) => 0.5 - 0.5 * Math.cos((TAU * T) / p);
const ease = (k) => k * k * (3 - 2 * k);
const clamp01 = (k) => Math.max(0, Math.min(1, k));
export const setAt = (T) => ((T % SET) + SET) % SET;
export const working = (T) => setAt(T) < WORK;
export const rowK = (T) => { const u = ((T % 2.4) + 2.4) % 2.4 / 2.4; return u < 0.4 ? ease(u / 0.4) : 1 - ease((u - 0.4) / 0.6); };
export const rowSlide = (k) => 0.18 - k * 0.35;
export const benchK = (T) => (working(T) ? wave(T, 3) : 0);
export const BENCH_Y = 0.62;
export const barY = (k) => BENCH_Y + 0.4 * (1 - 0.5 * k);
export const ropeU = (T) => ((T * 1.7) % 1 + 1) % 1;

const FLOW = [
  { by: 0.78, ll: 0, lr: 0.95, sl: 0, sr: -1.95, brx: 0, lx: 2.95, rx: 2.95, lz: 0.28, rz: -0.28, tx: 0, hx: -0.12 },
  { by: 0.62, ll: 1.15, lr: -0.72, sl: -1.15, sr: 0, brx: 0, lx: 0, rx: 0, lz: -1.5, rz: 1.5, tx: -0.04, hx: -0.05 },
  { by: 0.72, ll: 0.75, lr: 0.75, sl: 0, sr: 0, brx: -1.15, lx: 3.05, rx: 3.05, lz: 0.05, rz: -0.05, tx: 1.15, hx: 0.25 },
  { by: 0.26, ll: 1.5, lr: 1.5, sl: -2.5, sr: -2.5, brx: 0, lx: 0.75, rx: 0.75, lz: 0.2, rz: -0.2, tx: 0, hx: 0.05 },
];
const yoga = (T, q, x) => {
  const P = 7, i = Math.floor(T / P), u = ((T % P) + P) % P, f = ease(clamp01((u - 5.8) / 1.2));
  const a = FLOW[((i % 4) + 4) % 4], b = FLOW[(((i + 1) % 4) + 4) % 4], m = (n) => a[n] + (b[n] - a[n]) * f;
  x.by = m('by'); x.brx = m('brx'); x.ll = m('ll'); x.lr = m('lr'); x.sl = m('sl'); x.sr = m('sr');
  q.lx = m('lx'); q.rx = m('rx'); q.lz = m('lz'); q.rz = m('rz'); q.tx += m('tx'); q.hx = m('hx');
};

export function exPose(name, T, q, x) {
  const on = working(T), ph = setAt(T);
  switch (name) {
    case 'row': {
      const k = on ? rowK(T) : 0.6;
      x.by = 0.37; x.bz = rowSlide(k); x.ll = x.lr = 2.25 - 0.85 * k; x.sl = x.sr = -2.15 + 2.05 * k;
      q.tx += 0.42 - 0.72 * k; q.lx = q.rx = 1.55 - 0.5 * k; q.lz = 0.12; q.rz = -0.12; x.asL = x.asR = 1 - 0.34 * k; q.hx = -0.1;
      break;
    }
    case 'bench': {
      const k = benchK(T);
      x.by = BENCH_Y; x.brx = HALF; x.ll = x.lr = -0.2; x.sl = x.sr = -1.25;
      q.lx = q.rx = HALF; q.lz = 0.1; q.rz = -0.1; x.asL = x.asR = 1 - 0.5 * k; q.tx = 0; q.hx = -0.05;
      break;
    }
    case 'pull': {
      if (!on) break;
      const k = wave(ph, 3.2), up = clamp01(ph / 0.4) * clamp01((WORK - ph) / 0.4), by = 0.78 + up * (0.68 + 0.24 * k);
      x.by = by; x.ll = x.lr = 0.12 * up; x.sl = x.sr = -0.5 * up;
      q.lx = q.rx = 3.05 * up; q.lz = -0.1 * up; q.rz = 0.1 * up; x.asL = x.asR = up > 0.9 ? Math.max(0.4, (2.28 - by - 0.44) / 0.36) : 1; q.hx = -0.2 * up;
      break;
    }
    case 'curl': {
      if (!on) break;
      const a = wave(T, 2.4), b = wave(T + 1.2, 2.4);
      q.lx = 0.1 + 2.05 * a; q.rx = 0.1 + 2.05 * b; q.lz = 0.1; q.rz = -0.1; x.asL = 1 - 0.32 * a; x.asR = 1 - 0.32 * b; q.tx += 0.03; q.hx = 0.08;
      break;
    }
    case 'squat': {
      const k = on ? wave(T, 3) : 0, a = 1.25 * k;
      x.by = 0.78 - 0.56 * (1 - Math.cos(a)); x.ll = x.lr = a; x.sl = x.sr = -1.85 * a;
      q.lx = q.rx = 0.1 + 1.45 * k; q.lz = 0.1; q.rz = -0.1; q.tx += 0.42 * k; q.hx = -0.25 * k;
      break;
    }
    case 'pushup': {
      if (!on) { x.by = 0.3; x.ll = x.lr = 1.4; x.sl = x.sr = -2.2; q.lx = q.rx = 0.5; q.lz = 0.2; q.rz = -0.2; break; }
      const k = wave(T, 2.6), f = 0.36 - 0.2 * k;
      x.by = 0.07 + 0.7 * Math.sin(f); x.brx = -(HALF - f); x.ll = x.lr = 0; x.sl = x.sr = 0;
      q.lx = q.rx = 1.45; q.lz = -0.08; q.rz = 0.08; x.asL = x.asR = 1 - 0.45 * k; q.tx = 0; q.hx = -0.45;
      break;
    }
    case 'rope': {
      if (!on) break;
      const u = ropeU(T), h = Math.sin(Math.PI * u);
      x.by = 0.78 + h * 0.13; x.ll = x.lr = 0.14 - h * 0.1; x.sl = x.sr = -0.3 + h * 0.18;
      q.lx = q.rx = 0.5 + Math.sin(u * TAU) * 0.08; q.lz = -0.35; q.rz = 0.35; q.hx = 0.05;
      break;
    }
    case 'yoga': yoga(T, q, x); break;
    case 'kneel': x.by = 0.44; x.ll = x.lr = 1.15; x.sl = x.sr = -2.05; break;
  }
}
