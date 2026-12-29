// 离线合成用的小工具：全部是纯函数，输出 Float32Array，浏览器主线程 / Worker / Node 都能跑。
export const SR = 48000;
const TAU = Math.PI * 2;

/** 可复现的随机数 */
export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export const hash = str => { let h = 2166136261; for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619); return h >>> 0; };
export const buf = (sec, sr = SR) => new Float32Array(Math.ceil(sec * sr));
export const hz = m => 440 * Math.pow(2, (m - 69) / 12);
export const lerp = (a, b, u) => a + (b - a) * u;
export const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
export const smooth = u => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); };
/** 分段线性：pts=[[t,v],…] */
export const line = (pts, t) => {
  if (t <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) if (t < pts[i][0]) { const a = pts[i - 1], b = pts[i]; return a[1] + (b[1] - a[1]) * (t - a[0]) / (b[0] - a[0]); }
  return pts[pts.length - 1][1];
};
/** 起音 a 秒、随后按 d 秒（-60dB≈6.9d）指数衰减 */
export const ad = (t, a, d) => t < 0 ? 0 : t < a ? t / a : Math.exp(-(t - a) / d);

/** RBJ 双二阶滤波器；set() 可以随时改频率 */
export class Biquad {
  constructor(type, f, q = 0.707, sr = SR, g = 0) { this.type = type; this.sr = sr; this.x1 = this.x2 = this.y1 = this.y2 = 0; this.set(f, q, g); }
  set(f, q = 0.707, g = 0) {
    const w = TAU * clamp(f, 10, this.sr * 0.47) / this.sr, c = Math.cos(w), al = Math.sin(w) / (2 * q); let b0, b1, b2, a0 = 1 + al, a1 = -2 * c, a2 = 1 - al;
    if (this.type === 'lp') { b1 = 1 - c; b0 = b2 = b1 / 2; } else if (this.type === 'hp') { b1 = -(1 + c); b0 = b2 = (1 + c) / 2; }
    else if (this.type === 'bp') { b0 = al; b1 = 0; b2 = -al; }
    else { const A = Math.pow(10, g / 40); b0 = 1 + al * A; b1 = -2 * c; b2 = 1 - al * A; a0 = 1 + al / A; a2 = 1 - al / A; } // peak
    this.b0 = b0 / a0; this.b1 = b1 / a0; this.b2 = b2 / a0; this.a1 = a1 / a0; this.a2 = a2 / a0;
  }
  run(x) { const y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2; this.x2 = this.x1; this.x1 = x; this.y2 = this.y1; this.y1 = y; return y; }
}
export const filt = (out, type, f, q, sr = SR, g) => { const b = new Biquad(type, f, q, sr, g); for (let i = 0; i < out.length; i++) out[i] = b.run(out[i]); return out; };

/** 模态合成：一组衰减正弦（敲击声的骨架）。modes=[[频率,幅度,衰减秒],…] */
export function modal(out, t0, modes, sr = SR, gain = 1, r = null) {
  const s = Math.floor(t0 * sr);
  for (const [f, a, d] of modes) {
    if (f > sr * 0.46) continue;
    const w = TAU * f / sr, k = Math.exp(-1 / (d * sr)), c = 2 * k * Math.cos(w), k2 = k * k, ph = r ? r() * TAU : 0;
    let y1 = Math.sin(ph) * a * gain, y2 = Math.sin(ph - w) * a * gain / k; const n = Math.min(out.length, s + Math.ceil(d * 7.5 * sr));
    for (let i = s; i < n; i++) { if (i >= 0) out[i] += y1; const y = c * y1 - k2 * y2; y2 = y1; y1 = y; }
  }
  return out;
}
/** 扫频音：f(t)、a(t) 是函数，shape 0=正弦 1=偏方；h2 加二次谐波 */
export function tone(out, t0, dur, f, a, { sr = SR, shape = 0, h2 = 0, h3 = 0 } = {}) {
  const s = Math.floor(t0 * sr), n = Math.min(out.length, s + Math.floor(dur * sr)); let ph = 0;
  for (let i = s; i < n; i++) {
    const t = (i - s) / sr; ph += f(t) / sr; if (ph > 1) ph -= 1; let y = Math.sin(TAU * ph);
    if (h2) y += h2 * Math.sin(2 * TAU * ph); if (h3) y += h3 * Math.sin(3 * TAU * ph); if (shape) y = Math.tanh(y * (1 + 4 * shape)) / Math.tanh(1 + 4 * shape);
    out[i] += y * a(t);
  }
  return out;
}
/** 噪声经带通/低通/高通：f(t) 可变 */
export function noise(out, t0, dur, type, f, q, a, r, sr = SR) {
  const s = Math.floor(t0 * sr), n = Math.min(out.length, s + Math.floor(dur * sr)), vary = typeof f === 'function', b = new Biquad(type, vary ? f(0) : f, q, sr);
  for (let i = s; i < n; i++) { const t = (i - s) / sr; if (vary && !(i & 15)) b.set(f(t), q); out[i] += b.run(r() * 2 - 1) * a(t); }
  return out;
}

/** K 计权后 win 秒窗口的最大 RMS，近似“听起来多响” */
export function loudness(x, sr = SR, win = 0.1) {
  let K = Math.tan(Math.PI * 1681.97 / sr), Q = 0.7071752, Vh = Math.pow(10, 3.99984 / 20), Vb = Math.pow(Vh, 0.49966677), a0 = 1 + K / Q + K * K;
  const b0 = (Vh + Vb * K / Q + K * K) / a0, b1 = 2 * (K * K - Vh) / a0, b2 = (Vh - Vb * K / Q + K * K) / a0, a1 = 2 * (K * K - 1) / a0, a2 = (1 - K / Q + K * K) / a0;
  K = Math.tan(Math.PI * 38.135 / sr); Q = 0.5003270; a0 = 1 + K / Q + K * K; const c1 = 2 * (K * K - 1) / a0, c2 = (1 - K / Q + K * K) / a0;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0, z1 = 0, z2 = 0, acc = 0, best = 0; const W = Math.max(1, Math.min(x.length, Math.floor(win * sr))), sq = new Float32Array(x.length);
  for (let i = 0; i < x.length; i++) {
    const v = x[i], y = b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2, z = y - 2 * y1 + y2 - c1 * z1 - c2 * z2; x2 = x1; x1 = v; y2 = y1; y1 = y; z2 = z1; z1 = z;
    sq[i] = z * z; acc += sq[i]; if (i >= W) acc -= sq[i - W]; if (acc > best) best = acc;
  }
  return Math.sqrt(best / W);
}
/** 收尾：去直流、首尾淡入淡出、按响度归一（不超过 peak） */
export function finish(out, { sr = SR, loud = 0.14, peak = 0.95, fin = 0.001, fout = 0.012, win = 0.1, hp = 25 } = {}) {
  if (hp) filt(out, 'hp', hp, 0.707, sr);
  const a = Math.max(1, Math.floor(fin * sr)), b = Math.max(1, Math.floor(fout * sr)), n = out.length;
  for (let i = 0; i < a && i < n; i++) out[i] *= i / a; for (let i = 0; i < b && i < n; i++) out[n - 1 - i] *= i / b;
  let pk = 0; for (let i = 0; i < n; i++) { const v = Math.abs(out[i]); if (v > pk) pk = v; } if (pk < 1e-6) return out;
  let g = loud / Math.max(1e-6, loudness(out, sr, win));
  if (pk * g > peak) { // 峰太尖：先软削到差不多，再限峰，保住响度
    const lim = peak, over = Math.min(pk * g / peak, 2.2); g = lim * over / pk;
    for (let i = 0; i < n; i++) { const v = out[i] * g; out[i] = lim * Math.tanh(v / lim); } return out;
  }
  for (let i = 0; i < n; i++) out[i] *= g; return out;
}

/* ---------- 波表乐器：几张由暗到亮的单周期表，按亮度包络插值 ---------- */
const TN = 1024, SINE = new Float32Array(TN); for (let i = 0; i < TN; i++) SINE[i] = Math.sin(TAU * i / TN);
/** spec(h, 频率, 亮度0..1) → 谐波幅度 */
export function tables(freq, sr, spec, K = 5, maxH = 48) {
  const T = []; const H = Math.min(maxH, Math.floor(sr * 0.44 / freq));
  for (let k = 0; k < K; k++) { const t = new Float32Array(TN + 1), b = K > 1 ? k / (K - 1) : 1; for (let h = 1; h <= H; h++) { const a = spec(h, h * freq, b); if (Math.abs(a) < 1e-5) continue; const p = (h * h * 37) & (TN - 1); for (let i = 0; i < TN; i++) t[i] += a * SINE[(h * i + p) & (TN - 1)]; } t[TN] = t[0]; T.push(t); }
  return T;
}
/** o: {dur, amp(t), bright(t), pitch(t) 半音, det:[音分…], vib:[速率,半音深度,延迟]} */
export function wave(out, t0, freq, T, o, sr) {
  const s = Math.floor(t0 * sr), n = Math.min(out.length, s + Math.floor(o.dur * sr)), det = o.det || [0], K = T.length - 1, ph = det.map((_, i) => (i * 0.377) % 1), dr = det.map(c => Math.pow(2, c / 1200)), vib = o.vib, g = 1 / Math.sqrt(det.length);
  let inc = freq / sr, A = 0, B = 0, T0 = T[0], T1 = T[0];
  for (let i = s; i < n; i++) {
    const t = (i - s) / sr;
    if (!((i - s) & 15)) {
      let p = o.pitch ? o.pitch(t) : 0; if (vib && t > vib[2]) p += Math.sin(TAU * vib[0] * (t - vib[2])) * vib[1] * Math.min(1, (t - vib[2]) / 0.25);
      inc = freq * Math.pow(2, p / 12) / sr; const b = clamp(o.bright ? o.bright(t) : 1, 0, 1) * K, k = Math.min(K - 1, Math.floor(b)); if (K) { T0 = T[k]; T1 = T[k + 1]; B = b - k; }
    }
    A = o.amp(t); let y = 0;
    for (let v = 0; v < ph.length; v++) { ph[v] += inc * dr[v]; if (ph[v] >= 1) ph[v] -= 1; const x = ph[v] * TN, j = x | 0, f = x - j; y += (T0[j] + (T0[j + 1] - T0[j]) * f) * (1 - B) + (T1[j] + (T1[j + 1] - T1[j]) * f) * B; }
    out[i] += y * A * g;
  }
  return out;
}
