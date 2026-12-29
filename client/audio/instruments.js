// 乐器采样：每件乐器隔几个半音合成一颗样本，播放时用 playbackRate 补齐。
import { SR, rng, hash, buf, hz, ad, smooth, line, modal, tone, noise, filt, finish, tables, wave } from './dsp.js';

const LO = 24000; // 暗的乐器用低采样率，省内存省时间
const bump = (hzv, f, w) => Math.exp(-Math.pow((hzv - f) / w, 2));

/** step=采样间隔半音, rel=松键衰减, ring=敲了就让它自己响完（不截断）, loop=[起点,长度,交叉淡化] 长音循环 */
export const INST = {
  tuba: { sr: LO, step: 3, rel: 0.05, len: 1.3, loop: [0.5, 0.7, 0.12], gen(o, m, f, r) {
    const T = tables(f, LO, (h, z, b) => (h === 1 ? 0.75 : 1) * Math.exp(-(h - 1) * (0.62 - 0.40 * b)) * (0.55 + 0.8 * bump(z, 230, 170)));
    wave(o, 0, f, T, { dur: 1.3, amp: t => smooth(t / 0.028) * (0.62 + 0.38 * Math.exp(-t / 0.16)), bright: t => 0.25 + 0.75 * smooth(t / 0.03) * Math.exp(-t / 0.14), pitch: t => -0.7 * Math.exp(-t / 0.022) }, LO);
    noise(o, 0, 0.06, 'bp', 320, 1.2, t => 0.5 * ad(t, 0.004, 0.012), r, LO); } },
  bassoon: { sr: LO, step: 3, rel: 0.04, len: 1.5, loop: [0.62, 0.784, 0.15], gen(o, m, f, r) {
    const T = tables(f, LO, (h, z, b) => Math.pow(h, -0.9 + 0.35 * b) * (0.18 + 1.3 * bump(z, 470, 190) + 0.55 * bump(z, 1180, 320)) * (z > 3500 ? 0.3 : 1));
    wave(o, 0, f, T, { dur: 1.5, amp: t => smooth(t / 0.018) * (0.75 + 0.25 * Math.exp(-t / 0.1)), bright: t => 0.35 + 0.65 * Math.exp(-t / 0.09), pitch: t => 0.45 * Math.exp(-t / 0.012), vib: [5.1, 0.12, 0.3] }, LO);
    noise(o, 0, 0.03, 'bp', 1500, 1, t => 0.12 * ad(t, 0.002, 0.006), r, LO); } },
  clar: { sr: SR, step: 3, rel: 0.045, len: 1.7, loop: [0.72, 0.943, 0.15], gen(o, m, f, r) {
    const T = tables(f, SR, (h, z, b) => (h & 1 ? 1 : 0.07 + 0.1 * b) * Math.exp(-(h - 1) * (0.42 - 0.24 * b)) * (z > 6500 ? 0.25 : 1), 4, 24);
    wave(o, 0, f, T, { dur: 1.7, amp: t => smooth(t / 0.022) * (0.85 + 0.15 * Math.exp(-t / 0.12)), bright: t => 0.3 + 0.5 * Math.exp(-t / 0.07), pitch: t => -0.35 * Math.exp(-t / 0.018), vib: [5.3, 0.1, 0.28] }, SR);
    noise(o, 0, 1.7, 'bp', f * 2, 2, t => 0.012 + 0.08 * ad(t, 0.004, 0.012), r); } },
  whistle: { sr: SR, step: 3, rel: 0.05, len: 1.95, loop: [0.75, 1.0714, 0.18], gen(o, m, f, r) { // 口哨：正弦 + 气声 + 往上“兜”一下
    let ph = 0; const vr = 5.6; for (let i = 0; i < o.length; i++) {
      const t = i / SR, v = t > 0.16 ? Math.min(1, (t - 0.16) / 0.3) * Math.sin(6.283 * vr * (t - 0.16)) : 0;
      ph += f * Math.pow(2, (-1.3 * Math.exp(-t / 0.026) + 0.27 * v) / 12) / SR; if (ph > 1) ph -= 1; const a = smooth(t / 0.03) * (0.9 + 0.1 * v);
      o[i] = a * (Math.sin(6.283185 * ph) + 0.05 * Math.sin(12.56637 * ph) + 0.025 * Math.sin(18.849 * ph)); }
    const nz = buf(1.95); noise(nz, 0, 1.95, 'bp', f, 5, t => (0.32 + 0.9 * Math.exp(-t / 0.03)) * smooth(t / 0.012), r); noise(nz, 0, 1.95, 'bp', Math.min(9000, f * 2.4), 1.4, t => 0.045, r);
    for (let i = 0; i < o.length; i++) o[i] += nz[i] * 0.42; } },
  brass: { sr: SR, step: 3, rel: 0.06, len: 2.3, loop: [1.0, 1.154, 0.2], gen(o, m, f, r) {
    const T = tables(f, SR, (h, z, b) => Math.pow(h, -0.35) / (1 + Math.pow(z / (520 + 2700 * b), 2.6)), 6, 32);
    wave(o, 0, f, T, { dur: 2.3, det: [0, 7], amp: t => smooth(t / 0.035) * (0.8 + 0.2 * Math.exp(-t / 0.2)), bright: t => line([[0, 0.05], [0.05, 0.95], [0.22, 0.5], [1.0, 0.55], [2.4, 0.55]], t), pitch: t => -0.8 * Math.exp(-t / 0.02), vib: [5.2, 0.11, 0.35] }, SR);
    noise(o, 0, 0.05, 'bp', 1200, 1, t => 0.12 * ad(t, 0.003, 0.01), r); } },
  accord: { sr: SR, step: 3, rel: 0.05, len: 1.3, loop: [0.5, 0.7, 0.2], gen(o, m, f) {
    const T = tables(f, SR, (h, z) => Math.pow(h, -0.95) * (h === 2 ? 1.5 : 1) / (1 + Math.pow(z / 3400, 3)), 1, 22);
    wave(o, 0, f, T, { dur: 1.3, det: [-9, 8], amp: t => smooth(t / 0.03) * (0.85 + 0.15 * Math.exp(-t / 0.1)) }, SR); } },
  strings: { sr: LO, step: 4, rel: 0.22, len: 4.6, loop: [1.4, 3.0, 0.8], gen(o, m, f) {
    const T = tables(f, LO, (h, z) => Math.pow(h, -1) * (0.7 + 0.5 * bump(z, 520, 300)) / (1 + Math.pow(z / 3000, 2)), 1, 30);
    for (const [d, vr, ph] of [[-11, 5.1, 0], [3, 5.7, 1], [12, 4.7, 2]]) wave(o, 0, f * Math.pow(2, d / 1200), T, { dur: 4.6, amp: t => 0.6 * smooth(t / 0.16), pitch: t => 0.09 * Math.sin(6.283 * vr * t + ph) }, LO); } },
  ice: { sr: LO, step: 4, rel: 0.5, len: 5.2, loop: [1.5, 3.5, 1.0], gen(o, m, f, r) { // 冷气垫：几层慢慢拍频的正弦 + 一丝气声
    const P = [[1, 1], [1.003, 0.8], [2.0, 0.34], [2.007, 0.3], [3.01, 0.16], [4.02, 0.09], [6.03, 0.035]];
    P.forEach(([k, a], i) => tone(o, 0, 5.2, () => f * k, t => a * smooth(t / (0.5 + i * 0.12)) * (1 + 0.22 * Math.sin(1.7 * t + i * 2)), { sr: LO }));
    noise(o, 0, 5.2, 'bp', f * 4, 3, t => 0.16 * smooth(t / 0.9), r, LO); } },
  pizz: { sr: SR, step: 3, ring: true, len: 0.9, gen(o, m, f, r) { // 拨弦：谐波各自衰减，低音拖得久
    const D = 0.34 * Math.pow(220 / f, 0.35), M = []; for (let h = 1; h <= 26; h++) { const z = f * h * Math.sqrt(1 + 0.00012 * h * h); if (z > 9000) break; M.push([z, Math.abs(Math.sin(h * Math.PI * 0.19)) / Math.pow(h, 1.05) * (0.6 + 0.8 * bump(z, 300, 200)), D / (1 + 0.16 * Math.pow(h, 1.35))]); }
    modal(o, 0, M, SR, 1, r); noise(o, 0, 0.03, 'bp', 700, 0.9, t => 0.7 * ad(t, 0.001, 0.005), r); } },
  xylo: { sr: SR, step: 3, ring: true, len: 0.65, gen(o, m, f, r) {
    modal(o, 0, [[f, 1, 0.13 * Math.pow(700 / f, 0.4)], [f * 3.0, 0.42, 0.045], [f * 6.1, 0.2, 0.016], [f * 1.004, 0.3, 0.09]], SR); noise(o, 0, 0.02, 'bp', 3200, 0.8, t => 1.1 * ad(t, 0.0005, 0.0025), r); modal(o, 0, [[620, 0.35, 0.012]], SR); } },
  marimba: { sr: SR, step: 3, ring: true, len: 0.9, gen(o, m, f, r) {
    modal(o, 0, [[f, 1, 0.24 * Math.pow(300 / f, 0.5)], [f * 3.93, 0.3, 0.05], [f * 9.4, 0.08, 0.015]], SR); noise(o, 0, 0.025, 'bp', 900, 0.8, t => 0.6 * ad(t, 0.0008, 0.004), r); } },
  glock: { sr: SR, step: 3, ring: true, len: 2.2, gen(o, m, f, r) {
    modal(o, 0, [[f, 1, 0.62], [f * 1.0016, 0.45, 0.5], [f * 2.756, 0.34, 0.2], [f * 5.404, 0.14, 0.07], [f * 8.9, 0.05, 0.025]], SR, 1, r); noise(o, 0, 0.01, 'bp', 6000, 0.8, t => 0.35 * ad(t, 0.0004, 0.0015), r); } },
  celesta: { sr: SR, step: 3, ring: true, len: 1.5, gen(o, m, f, r) {
    modal(o, 0, [[f, 1, 0.36], [f * 2.0, 0.24, 0.2], [f * 4.02, 0.12, 0.09], [f * 0.5, 0.12, 0.3]], SR, 1, r); noise(o, 0, 0.012, 'bp', 2400, 0.8, t => 0.25 * ad(t, 0.0006, 0.003), r); } },
};

/** 打击乐：没有音高，一种一颗（部分两颗轮换） */
export const DRUM = {
  kick: [0.4, (o, r) => { tone(o, 0, 0.4, t => 46 + 95 * Math.exp(-t / 0.028), t => ad(t, 0.001, 0.09), { h2: 0.12 }); noise(o, 0, 0.012, 'bp', 1800, 0.7, t => 0.35 * ad(t, 0.0005, 0.003), r); }],
  snare: [0.3, (o, r) => { modal(o, 0, [[185, 0.6, 0.05], [278, 0.4, 0.035], [420, 0.2, 0.02]]); noise(o, 0, 0.28, 'bp', 3600, 0.5, t => 0.9 * ad(t, 0.001, 0.045) + 0.12 * ad(t, 0.001, 0.1), r); }],
  brush: [0.24, (o, r) => { noise(o, 0, 0.24, 'bp', 4200, 0.6, t => smooth(t / 0.02) * Math.exp(-t / 0.05), r); modal(o, 0, [[210, 0.12, 0.03]]); }],
  hat: [0.09, (o, r) => { noise(o, 0, 0.09, 'hp', 7200, 0.8, t => ad(t, 0.0006, 0.014), r); }],
  shaker: [0.12, (o, r) => { noise(o, 0, 0.12, 'bp', 6200, 1.1, t => smooth(t / 0.03) * Math.exp(-Math.max(0, t - 0.03) / 0.018), r); }],
  wood: [0.16, (o, r) => { modal(o, 0, [[980, 1, 0.022], [1530, 0.5, 0.014], [2480, 0.25, 0.008]]); noise(o, 0, 0.008, 'bp', 2600, 1, t => 0.5 * ad(t, 0.0004, 0.002), r); }],
  woodlo: [0.2, (o, r) => { modal(o, 0, [[610, 1, 0.03], [1010, 0.45, 0.018], [1690, 0.2, 0.01]]); noise(o, 0, 0.008, 'bp', 1800, 1, t => 0.5 * ad(t, 0.0004, 0.002), r); }],
  snap: [0.16, (o, r) => { noise(o, 0, 0.14, 'bp', 2300, 2.2, t => ad(t, 0.0008, 0.011) + 0.6 * ad(t - 0.011, 0.0006, 0.018), r); }],
  clank: [0.5, (o, r) => { modal(o, 0, [[523, 0.6, 0.09], [811, 0.8, 0.07], [1373, 0.6, 0.06], [2210, 0.35, 0.045], [3320, 0.2, 0.03]], SR, 1, r); noise(o, 0, 0.02, 'bp', 3000, 0.8, t => 0.8 * ad(t, 0.0005, 0.004), r); }],
  clink: [0.4, (o, r) => { modal(o, 0, [[2093, 1, 0.09], [2101, 0.6, 0.07], [4710, 0.35, 0.03], [7450, 0.15, 0.015]], SR, 1, r); }], // 奶瓶对碰
  stamp: [0.42, (o, r) => { tone(o, 0, 0.3, t => 62 + 70 * Math.exp(-t / 0.03), t => ad(t, 0.001, 0.07)); modal(o, 0, [[340, 0.4, 0.05], [655, 0.35, 0.04], [1190, 0.22, 0.03]], SR, 1, r); noise(o, 0.05, 0.3, 'hp', 4500, 0.7, t => 0.22 * ad(t, 0.02, 0.07), r); }], // 压盖机：哐—嗤
  hiss: [0.34, (o, r) => { noise(o, 0, 0.34, 'bp', t => 5200 - 4200 * t, 0.8, t => smooth(t / 0.012) * Math.exp(-t / 0.07), r); }],
  teeth: [0.42, (o, r) => { for (let i = 0; i < 9; i++) { const t = i * 0.041 + r() * 0.004, g = 0.55 + 0.45 * Math.sin(i / 8 * Math.PI); modal(o, t, [[1750 + r() * 220, g, 0.006], [2900 + r() * 300, 0.5 * g, 0.004]]); } }], // 冻得牙齿打架
  crash: [2.2, (o, r) => { noise(o, 0, 2.2, 'hp', 4200, 0.6, t => ad(t, 0.002, 0.34), r); noise(o, 0, 1.2, 'bp', 2600, 0.7, t => 0.4 * ad(t, 0.002, 0.16), r); modal(o, 0, [[3170, 0.08, 0.3], [4410, 0.07, 0.25], [5230, 0.06, 0.2]], SR, 1, r); }],
  swell: [1.0, (o, r) => { noise(o, 0, 1.0, 'hp', t => 6500 - 3000 * t, 0.7, t => Math.pow(t, 2.6), r); }], // 倒放镲：段间过渡
  tri: [1.1, (o, r) => { modal(o, 0, [[3951, 0.8, 0.3], [6380, 0.5, 0.22], [8870, 0.4, 0.14]], SR, 1, r); }],
  timp: [1.0, (o, r) => { modal(o, 0, [[73.4, 1, 0.26], [110, 0.7, 0.2], [146.8, 0.5, 0.16], [183, 0.3, 0.1]], SR, 1, r); noise(o, 0, 0.03, 'lp', 700, 0.7, t => 0.8 * ad(t, 0.001, 0.008), r); }],
  tamb: [0.2, (o, r) => { for (let i = 0; i < 4; i++) modal(o, i * 0.007, [[6100 + r() * 1800, 0.5, 0.03], [8200 + r() * 1800, 0.4, 0.025]], SR, 1, r); noise(o, 0, 0.16, 'hp', 6800, 0.8, t => 0.5 * ad(t, 0.002, 0.03), r); }],
};

/** 一个音对应哪颗样本 */
export const noteKey = (inst, midi) => { const s = INST[inst].step; return `i:${inst}:${Math.round(midi / s) * s}`; };
export function renderNote(inst, midi) {
  const I = INST[inst], f = hz(midi), o = buf(I.len, I.sr); I.gen(o, midi, f, rng(hash(inst + midi)));
  const out = finish(o, { sr: I.sr, loud: 0.12, peak: 0.9, win: I.ring ? 0.12 : 0.3, fout: I.loop ? 0.0001 : 0.03 }); if (!I.loop) return { sr: I.sr, data: out };
  // 无缝循环：循环长取音高周期的整数倍，末尾与起点前的一段交叉淡化
  const [ls, L0, xf] = I.loop, L = Math.round(Math.round(L0 * f) / f * I.sr), a = Math.floor(ls * I.sr), e = a + L, X = Math.floor(xf * I.sr);
  for (let i = 0; i < X; i++) { const u = i / X, k = e - X + i; out[k] = out[k] * (1 - u) + out[k - L] * u; }
  return { sr: I.sr, data: out.slice(0, e + 2 > out.length ? out.length : e + 2), loop: [a / I.sr, e / I.sr] };
}
export function renderDrum(name) {
  const [len, gen] = DRUM[name], o = buf(len); gen(o, rng(hash('d' + name))); return { sr: SR, data: finish(o, { loud: 0.12, peak: 0.9, win: 0.08, fin: name === 'swell' ? 0.01 : 0.0003, fout: name === 'swell' ? 0.004 : 0.02 }) };
}
