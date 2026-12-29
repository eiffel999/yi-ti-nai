// 共振峰合成的呆萌怪叫：声门脉冲 → 五级串联共振峰。四种口味四副嗓子，全部原创。
import { rng, hash, clamp, lerp, smooth, tone, modal, ad, filt, finish, Biquad } from './dsp.js';
const VSR = 32000, TAU = Math.PI * 2;

// 元音共振峰（Hz），乘以每副嗓子的 fs（声道长短）
const V = {
  a: [800, 1250, 2650, 3500, 4600], e: [510, 1900, 2600, 3500, 4600], E: [660, 1750, 2500, 3500, 4600], i: [300, 2350, 3050, 3700, 4700], o: [470, 830, 2500, 3400, 4500],
  u: [320, 720, 2350, 3350, 4500], y: [290, 1850, 2250, 3300, 4500], '@': [520, 1400, 2500, 3500, 4600], m: [250, 1050, 2150, 3200, 4400], l: [360, 1150, 2900, 3600, 4600],
};
/**
 * 嗓子 ch：{f0, fs 声道系数, br 气声, jit 抖, rough 粗哑, oq 开商, vib:[速率,半音]}
 * 片段 seg：{d 秒, v:'a' 或 ['a','o'], p:[半音…] 沿时间均匀插值, a 音量, at/re 起落秒, h 气声覆盖, q 有声程度, vib:[速率,半音], trem:[速率,深度], lick:[速率,深度] 舌头打嘟噜}
 *          {d, r:1} 停顿
 */
function sing(ch, segs, seed, tail = 0.05) {
  const total = segs.reduce((s, g) => s + g.d, 0) + tail, n = Math.ceil(total * VSR), out = new Float32Array(n), r = rng(seed), lp = new Biquad('hp', 900, 0.6, VSR), BW = [85, 105, 150, 230, 300];
  const F = V[Array.isArray(segs[0].v) ? segs[0].v[0] : segs[0].v || '@'].map(x => x * ch.fs), y1 = [0, 0, 0, 0, 0], y2 = [0, 0, 0, 0, 0], A = [0, 0, 0, 0, 0], B = [0, 0, 0, 0, 0], C = [0, 0, 0, 0, 0];
  let ph = 0, gPrev = 0, amp = 0, si = 0, s0 = 0, f0 = ch.f0, jit = 0, alt = 1, brN = 0, vo = 1, lickA = 0;
  for (let i = 0; i < n; i++) {
    const t = i / VSR; while (si < segs.length - 1 && t >= s0 + segs[si].d) { s0 += segs[si].d; si++; }
    const g = segs[si], u = clamp((t - s0) / g.d, 0, 1), lt = t - s0, past = t >= s0 + g.d;
    if (!(i & 15)) {
      let target = 0; if (!g.r && !past) target = (g.a ?? 1) * smooth(lt / (g.at ?? 0.02)) * smooth((g.d - lt) / (g.re ?? 0.03)) * (g.trem ? 1 - g.trem[1] * (0.5 + 0.5 * Math.cos(TAU * g.trem[0] * lt)) : 1);
      amp = target;
      if (!g.r) {
        const p = g.p || [0], k = u * (p.length - 1), j = Math.min(p.length - 2, Math.floor(k)); let semi = p.length > 1 ? lerp(p[j], p[j + 1], smooth(k - j)) : p[0]; const vb = g.vib || ch.vib; if (vb) semi += vb[1] * Math.sin(TAU * vb[0] * t);
        f0 = ch.f0 * Math.pow(2, semi / 12); const v = Array.isArray(g.v) ? g.v : [g.v || '@'], kv = u * (v.length - 1), jv = Math.min(v.length - 1, Math.floor(kv)), a = V[v[jv]], b = V[v[Math.min(v.length - 1, jv + 1)]], uu = smooth(kv - jv);
        lickA = g.lick ? g.lick[1] * Math.pow(0.5 + 0.5 * Math.sin(TAU * g.lick[0] * lt), 2) : 0;
        for (let q = 0; q < 5; q++) { let T = lerp(a[q], b[q], uu) * ch.fs; if (lickA) T = lerp(T, V.l[q] * ch.fs, lickA); if (q === 0) T = Math.max(T, f0 * 1.02); F[q] += (T - F[q]) * 0.045; }
        brN = g.h ?? ch.br; vo = g.q ?? 1;
      }
      for (let q = 0; q < 5; q++) { const f = Math.min(F[q], VSR * 0.45), bw = BW[q] * (ch.bw || 1) * (1 + 0.4 * lickA), R = Math.exp(-Math.PI * bw / VSR); C[q] = -R * R; B[q] = 2 * R * Math.cos(TAU * f / VSR); A[q] = 1 - B[q] - C[q]; }
    }
    // 声门：开相正弦升、闭相回落，取差分得到带亮边的脉冲；2 倍过采样
    let src = 0; for (let k = 0; k < 2; k++) { ph += f0 * (1 + jit) / (VSR * 2); if (ph >= 1) { ph -= 1; jit = (r() - 0.5) * 2 * ch.jit; alt = ch.rough ? (alt > 0.99 ? 1 - ch.rough * (0.6 + 0.4 * r()) : 1) : 1; } const oq = ch.oq || 0.6, x = ph / oq; const gl = x < 0.67 ? 0.5 * (1 - Math.cos(Math.PI * x / 0.67)) : x < 1 ? Math.cos(Math.PI / 2 * (x - 0.67) / 0.33) : 0; src += (gl - gPrev) * alt; gPrev = gl; }
    src *= VSR / f0 / 55; const open = ph < (ch.oq || 0.6) ? 1 : 0.35, nz = lp.run(r() * 2 - 1);
    let y = (src * vo * (1 - 0.4 * brN) + nz * brN * (vo > 0.3 ? open : 1) * 0.9) * amp * (1 - 0.45 * lickA);
    for (let q = 0; q < 5; q++) { const z = A[q] * y + B[q] * y1[q] + C[q] * y2[q]; y2[q] = y1[q]; y1[q] = z; y = z; }
    out[i] = y;
  }
  return out;
}
/** “噗”：嘴唇抖动。rate(t) 每秒抖几下，lips 是嘴皮子共鸣 */
function razz(dur, rate, amp, lips, wet, seed) {
  const o = new Float32Array(Math.ceil((dur + 0.08) * VSR)), r = rng(seed), b1 = new Biquad('bp', lips[0], 3, VSR), b2 = new Biquad('bp', lips[1], 2.5, VSR), b3 = new Biquad('bp', lips[2] || 2600, 1.2, VSR), lp = new Biquad('lp', 5200, 0.7, VSR); let ph = 0, k = 1;
  for (let i = 0; i < o.length; i++) { const t = i / VSR; if (t < dur) { ph += rate(t) * k / VSR; if (ph >= 1) { ph -= 1; k = 1 + (r() - 0.5) * 0.35; } }
    const e = t < dur ? Math.pow(Math.max(0, 1 - ph * 1.8), 2) * amp(t) : 0, x = e * (0.55 * (r() * 2 - 1) * wet + (ph < 0.12 ? 1.1 : -0.12)); o[i] = lp.run(b1.run(x) * 1.6 + b2.run(x) + b3.run(x) * 0.5 * wet); }
  return o;
}
const cat = (...parts) => { // [波形, 起点秒, 音量]
  const n = Math.max(...parts.map(([x, t]) => Math.ceil(t * VSR) + x.length)), o = new Float32Array(n); for (const [x, t, g = 1] of parts) { let pk = 1e-6; for (const v of x) pk = Math.max(pk, Math.abs(v)); const s = Math.floor(t * VSR); for (let i = 0; i < x.length; i++) o[s + i] += x[i] / pk * g; } return o; };
const fx = (sec, f) => { const o = new Float32Array(Math.ceil(sec * VSR)); f(o); return o; };
const thud = (f = 120) => fx(0.3, o => { tone(o, 0, 0.3, t => f * (0.55 + 0.6 * Math.exp(-t / 0.03)), t => ad(t, 0.002, 0.05), { sr: VSR }); modal(o, 0, [[f * 4.1, 0.25, 0.02], [f * 7.3, 0.12, 0.012]], VSR); });
const glug = (n, f, gap, seed) => fx(n * gap + 0.2, o => { const r = rng(seed); for (let i = 0; i < n; i++) { const k = f * (0.85 + 0.4 * r()); tone(o, i * gap * (0.9 + 0.2 * r()), 0.11, t => k * (1 + 7 * t), t => ad(t, 0.008, 0.024), { sr: VSR }); } });

// 四副嗓子：老纯=一本正经男低音；莓完=尖细亢奋；巧大力=巨型沙哑闷嗓；抹了茶=鼻音拖腔
const CH = [
  { f0: 116, fs: 0.93, br: 0.10, jit: 0.006, rough: 0, oq: 0.58 },
  { f0: 395, fs: 1.30, br: 0.16, jit: 0.010, rough: 0, oq: 0.66, bw: 1.3 },
  { f0: 74, fs: 0.76, br: 0.16, jit: 0.020, rough: 0.30, oq: 0.50 },
  { f0: 205, fs: 1.08, br: 0.07, jit: 0.008, rough: 0.12, oq: 0.42, vib: [4.3, 0.35], bw: 0.8 },
];
const S = (d, v, p, o = {}) => ({ d, v, p, ...o }), R = d => ({ d, r: 1 }), H = (v, d = 0.05, a = 0.4) => ({ d, v, p: [0], a, h: 1.2, q: 0, at: 0.012, re: 0.012 }); // H=喷口气
const rep = (n, f) => Array.from({ length: n }, (_, i) => f(i)).flat();

const VOX = {
  laugh: [
    // 老纯：三声“呵”间隔完全相等，毫无感情，停顿，再补一声“嗯。”
    s => cat([sing(CH[0], [...rep(3, () => [H('@', 0.05), S(0.13, '@', [0.4, 0, -0.5], { re: 0.06 }), R(0.17)]), R(0.18), S(0.24, 'm', [-1, -4], { a: 0.75, re: 0.1 })], s), 0]),
    // 莓完：越笑越高的“嘻”机关枪，最后倒吸一口气吸出一声“叽”
    s => cat([sing(CH[1], [...rep(7, i => [H('i', 0.028, 0.5), S(0.062, 'i', [i * 1.1 + 2, i * 1.1 - 1], { re: 0.025 }), R(0.012)]), R(0.05), S(0.24, ['y', 'i'], [10, 15, 21], { a: 0.55, h: 0.9, q: 0.7 }), R(0.05), S(0.16, ['i', 'a'], [9, 3], { a: 0.95 })], s), 0]),
    // 巧大力：慢速“吼、吼、吼”，自己把自己笑岔气
    s => cat([sing(CH[2], [...[0.26, 0.24, 0.2, 0.15, 0.12, 0.1].flatMap((d, i) => [H('o', 0.06, 0.45), S(d, ['o', '@'], [3 - i * 0.4, -1 - i * 0.4], { re: 0.07 }), R(0.05)]), S(0.4, ['u', 'o'], [14, 17, 2], { a: 0.5, h: 0.5 })], s), 0], [thud(80), 0.06, 0.25], [thud(80), 0.45, 0.25]),
    // 抹了茶：懒洋洋的“诶～～嘿”，拐三个弯再破音
    s => cat([sing(CH[3], [S(0.62, ['E', 'e', 'E'], [-3, 5, -2, 7], { re: 0.04 }), H('E', 0.05), S(0.17, 'E', [3, -1]), R(0.05), H('E', 0.05), S(0.42, ['E', 'a'], [2, 1, 13, 12], { a: 0.95, re: 0.12 })], s), 0]),
  ],
  butt: [
    s => cat([razz(0.13, t => 95 - 200 * t, t => ad(t, 0.004, 0.06), [330, 780], 0.7, s), 0, 0.95], [sing(CH[0], [R(0.42), H('@', 0.07, 0.8), S(0.09, '@', [-2, -3], { h: 0.7 }), R(0.05), S(0.2, 'm', [2, -2], { a: 0.8 })], s), 0, 0.75]), // 噗。……咳嗯。
    s => cat([razz(0.62, t => 210 + 260 * t + 60 * Math.sin(t * 24), t => ad(t, 0.01, 0.4), [880, 1750, 3400], 0.35, s), 0, 0.85], [sing(CH[1], [R(0.68), H('i', 0.03), S(0.07, 'i', [7, 5]), H('i', 0.03), S(0.09, 'i', [9, 6])], s), 0, 0.8]),
    s => cat([razz(1.0, t => 50 - 20 * t + 9 * Math.sin(t * 15), t => 0.5 + 0.5 * ad(t, 0.01, 0.5) - 0.4 * smooth((t - 0.8) / 0.2), [190, 430], 0.9, s), 0, 1], [sing(CH[2], [R(1.05), S(0.55, ['a', '@'], [2, -5], { h: 0.75, a: 0.8, re: 0.3 })], s), 0, 0.7]),
    s => cat(...[0, 0.13, 0.22, 0.43].map((t, i) => [razz(i === 3 ? 0.5 : 0.07, x => i === 3 ? 70 + 190 * x * x * 3 : 85 + 20 * i, x => ad(x, 0.004, i === 3 ? 0.5 : 0.05), [420, 1050], 0.8, s + i), t, 0.9]), [sing(CH[3], [R(1.02), S(0.3, ['E', 'e'], [0, 2, 10], { a: 0.8 })], s), 0, 0.8]),
  ],
  dead: [
    s => cat([sing(CH[0], [S(0.13, 'a', [2, 1]), R(0.16), S(0.85, ['a', '@', 'm'], [0, -2, -9], { a: 0.85, re: 0.25 })], s), 0], [thud(150), 1.22, 0.8], [thud(210), 1.36, 0.35]), // 啊。……呃——（咚、哒）
    s => cat([sing(CH[1], [H('a', 0.03), S(0.3, 'a', [15, 13], { vib: [8, 0.8] }), S(0.24, 'a', [10, 8], { vib: [8, 0.9] }), S(0.24, ['a', 'E'], [5, 3], { vib: [7, 1] }), S(0.35, ['E', '@'], [0, -7], { re: 0.2, h: 0.5 }), R(0.16), S(0.07, 'i', [17, 21], { a: 0.6 })], s), 0]),
    s => cat([sing(CH[2], [S(0.2, 'u', [3, 6]), S(1.0, ['a', 'o', 'u'], [5, 0, -5], { trem: [11, 0.75], a: 0.95, re: 0.3 })], s), 0, 0.9], [glug(6, 330, 0.1, s), 0.7, 0.55]),
    s => cat([sing(CH[3], [S(0.1, 'E', [4, 6], { a: 0.8 }), R(0.14), S(1.05, ['a', 'E', 'i'], [7, 3, -2, -10], { h: 0.3, re: 0.3 })], s), 0, 0.9], [fx(0.6, o => tone(o, 0, 0.6, t => 1500 * Math.pow(0.4, t / 0.6), t => 0.3 * smooth(t / 0.1) * smooth((0.6 - t) / 0.2), { sr: VSR })), 0.95, 0.22]),
  ],
  taunt: [
    s => cat([sing(CH[0], [S(0.17, 'm', [-1, 1]), R(0.05), S(0.24, ['m', '@'], [1, 9], { re: 0.05 }), R(0.26), H('@', 0.06, 0.7), S(0.18, '@', [-1, -5], { re: 0.08 })], s), 0]), // 嗯哼？……哼。
    s => cat([sing(CH[1], [S(0.95, ['y', 'E', 'y', 'E'], [3, 7, 2, 8], { lick: [10.5, 0.95], a: 1 }), R(0.05), S(0.12, ['y', 'i'], [12, 16], { a: 0.8 })], s), 0]), // 略略略略～咧！
    s => cat([sing(CH[2], [S(0.09, 'l', [0, 3], { a: 0.7 }), S(0.24, ['a', 'E', 'i'], [7, 4]), S(0.2, ['i', 'a'], [2, -1]), R(0.12), S(0.08, 'l', [2, 5], { a: 0.7 }), S(0.26, ['a', 'E', 'i'], [11, 7]), S(0.34, ['i', 'a'], [4, -3], { re: 0.14 })], s), 0]), // 来啊～来啊！
    s => cat([sing(CH[3], [S(0.26, 'E', [0, 0.5]), S(0.2, ['i', '@'], [5, 4]), S(0.17, 'E', [-4, -3]), R(0.04), S(0.55, ['e', 'E', 'a'], [2, -3, 9, 14], { re: 0.09 })], s), 0]),
  ],
  scream: [
    s => cat([sing(CH[0], [S(1.15, 'a', [4, 4, 4, 4], { at: 0.008, re: 0.012 }), R(0.3), S(0.13, 'a', [-3, -4], { a: 0.55 })], s), 0]), // 平静地“啊——————”，戛然而止，“啊。”
    s => cat([sing(CH[1], [S(0.14, ['i', 'E'], [6, 14]), S(0.75, ['a', 'a', 'E'], [15, 18, 16, 19], { vib: [13, 0.9] }), S(0.2, ['E', 'i'], [19, 8], { re: 0.12 })], s), 0]),
    s => cat([sing(CH[2], [S(0.28, ['u', 'o'], [2, 9]), S(0.07, 'o', [9, 24], { a: 0.6 }), S(0.72, ['a', 'i', 'a'], [33, 35, 31, 34], { vib: [6.5, 1], h: 0.35, a: 0.95 }), S(0.05, 'a', [30, 8], { a: 0.5 }), S(0.28, ['a', 'o'], [6, -4], { re: 0.14 })], s), 0]), // 低音炮吼到一半劈成假声
    s => cat([sing(CH[3], [S(0.12, ['m', 'E'], [2, 9]), S(1.0, ['E', 'E', 'a'], [10, 12, 9, 6], { trem: [9.5, 0.85], vib: [9.5, 1.3], re: 0.12 })], s), 0]), // 山羊
  ],
  oof: [
    s => cat([thud(130), 0, 0.5], [sing(CH[0], [S(0.17, ['u', '@'], [5, -4], { at: 0.008, re: 0.07 })], s), 0.01]),
    s => cat([thud(230), 0, 0.35], [sing(CH[1], [S(0.05, 'y', [8, 17], { at: 0.006 }), S(0.1, 'i', [17, 11], { re: 0.05 })], s), 0]),
    s => cat([thud(75), 0, 0.7], [sing(CH[2], [H('o', 0.03, 0.8), S(0.26, ['o', '@'], [9, -3], { h: 0.4, at: 0.01, re: 0.12 })], s), 0]),
    s => cat([thud(170), 0, 0.4], [sing(CH[3], [S(0.27, ['a', 'o', 'u'], [5, 12, 1], { at: 0.01, re: 0.08 })], s), 0]),
  ],
};
export const VOICES = Object.keys(VOX);
/** kind=laugh…oof, slot=1..4 */
export function renderVoice(kind, slot) {
  const x = VOX[kind][slot - 1](hash(kind + slot)); filt(x, 'peak', 2900, 0.8, VSR, 5); for (const v of x) if (!Number.isFinite(v)) throw new Error('NaN ' + kind + slot);
  return { sr: VSR, data: finish(x, { sr: VSR, loud: kind === 'oof' ? 0.2 : kind === 'scream' ? 0.22 : 0.18, peak: 0.95, win: 0.12, hp: 45, fout: 0.02 }) };
}
