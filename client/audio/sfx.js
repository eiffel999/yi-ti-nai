// 音效表：每个音效 = 离线合成函数 + 播放参数。
import { SR, rng, hash, buf, hz, ad, smooth, line, modal, tone, noise, finish } from './dsp.js';

const metal = (o, t, f, g, d, r) => modal(o, t, [[f, 1, d], [f * 1.483, 0.7, d * 0.8], [f * 2.17, 0.55, d * 0.6], [f * 3.31, 0.35, d * 0.4], [f * 4.76, 0.2, d * 0.25]].map(m => [m[0] * (0.985 + 0.03 * r()), m[1], m[2]]), SR, g, r); // 一节铁链
const thump = (o, t, f, g, d = 0.05) => tone(o, t, d * 7, x => f * (0.6 + 0.75 * Math.exp(-x / 0.022)), x => g * ad(x, 0.0015, d), { h2: 0.1 });
const tick = (o, t, f, g, r, d = 0.003) => noise(o, t, d * 8, 'bp', f, 1, x => g * ad(x, 0.0004, d), r);
const blip = (o, t, f0, f1, d, g, o2) => tone(o, t, d, x => f0 * Math.pow(f1 / f0, Math.min(1, x / (d * 0.8))), x => g * smooth(x / 0.004) * smooth((d - x) / (d * 0.5)), o2);
const slosh = (o, t, g, r) => { for (let i = 0; i < 3; i++) { const f = 380 + 320 * r(); tone(o, t + i * 0.035 + r() * 0.01, 0.09, x => f * (1 + 6 * x), x => g * ad(x, 0.006, 0.018)); } }; // 盒里牛奶晃一下
const carton = (o, t, g, r, f = 420) => { modal(o, t, [[f, 0.8, 0.02], [f * 1.72, 0.5, 0.013], [f * 2.9, 0.3, 0.008]], SR, g, r); noise(o, t, 0.05, 'bp', 1900, 0.8, x => g * 0.7 * ad(x, 0.001, 0.008), r); };
const bell = (o, t, m, g, d = 0.4) => modal(o, t, [[hz(m), 1, d], [hz(m) * 2.0, 0.25, d * 0.5], [hz(m) * 2.756, 0.22, d * 0.3], [hz(m) * 5.4, 0.08, d * 0.1]], SR, g);
const toot = (o, t, m0, m1, d, g, a = 0.02) => tone(o, t, d, x => hz(m0 + (m1 - m0) * smooth(x / d)), x => g * smooth(x / a) * smooth((d - x) / 0.05), { shape: 0.35, h2: 0.5, h3: 0.35 });

// 脚步材质：mat → 声音组
const GROUP = { steel: 'metal', pipe: 'metal', hazard: 'metal', gold: 'metal', neon: 'glass', glass: 'glass', ice: 'ice', belt: 'rubber', rubber: 'rubber', foam: 'soft', cardboard: 'card', crate: 'wood', wood: 'wood', concrete: 'stone', paint: 'stone', invisible: 'stone', milk: 'wet' };
const STEP = {
  metal: (o, r) => { thump(o, 0, 150, 0.5, 0.02); modal(o, 0, [[430, 0.5, 0.04], [917, 0.42, 0.03], [1510, 0.25, 0.02], [2630, 0.1, 0.012]], SR, 0.8, r); tick(o, 0, 2600, 0.5, r); },
  glass: (o, r) => { thump(o, 0, 170, 0.35, 0.018); modal(o, 0, [[1180, 0.5, 0.035], [2340, 0.35, 0.025], [3990, 0.15, 0.015]], SR, 0.7, r); tick(o, 0, 3800, 0.4, r); },
  ice: (o, r) => { noise(o, 0, 0.13, 'bp', t => 3800 - 9000 * t, 1.3, t => 0.8 * smooth(t / 0.01) * Math.exp(-t / 0.03), r); modal(o, 0, [[1760, 0.3, 0.025], [3120, 0.2, 0.015]], SR, 0.7, r); thump(o, 0, 170, 0.35, 0.015); },
  rubber: (o, r) => { thump(o, 0, 125, 0.8, 0.024); tone(o, 0, 0.1, t => 430 - 1500 * t, t => 0.6 * ad(t, 0.002, 0.014)); noise(o, 0, 0.06, 'lp', 900, 0.8, t => 0.6 * ad(t, 0.002, 0.012), r); },
  soft: (o, r) => { noise(o, 0, 0.12, 'bp', 700, 0.6, t => smooth(t / 0.015) * Math.exp(-t / 0.028), r); thump(o, 0, 110, 0.5, 0.02); },
  card: (o, r) => { modal(o, 0, [[235, 1, 0.03], [390, 0.6, 0.02], [710, 0.3, 0.012]], SR, 0.9, r); noise(o, 0, 0.06, 'bp', 1500, 0.8, t => 0.55 * ad(t, 0.001, 0.012), r); },
  wood: (o, r) => { modal(o, 0, [[310, 1, 0.03], [640, 0.6, 0.02], [1220, 0.35, 0.012]], SR, 1, r); tick(o, 0, 2000, 0.5, r); },
  stone: (o, r) => { thump(o, 0, 165, 0.8, 0.018); noise(o, 0, 0.05, 'bp', 1700, 0.8, t => 0.6 * ad(t, 0.0008, 0.009), r); },
  wet: (o, r) => { noise(o, 0, 0.1, 'bp', t => 900 + 9000 * t, 1.6, t => 0.8 * smooth(t / 0.008) * Math.exp(-t / 0.022), r); slosh(o, 0.01, 0.6, r); },
};
export const STEP_GROUPS = Object.keys(STEP);
export const stepGroup = mat => GROUP[mat] || (STEP[mat] ? mat : 'stone');

/**
 * n 变体数, len 秒, gen(o,r,变体号)；播放参数：gain, gap 同名最短间隔秒, poly 同名最多同时几个, j 随机微变调(±比例),
 * ref 衰减参考距离, wet 混响, loud 归一响度, key=true 跟随当前段落调性移调, ui=true 不做空间定位, duck 播放时压低音乐
 */
export const SFX = {
  jump: { n: 3, len: 0.24, gain: 0.5, gap: 0.04, poly: 4, j: 0.06, gen(o, r, i) { const f = [300, 330, 275][i]; blip(o, 0, f, f * 2.25, 0.15, 0.9, { h2: 0.25 }); noise(o, 0, 0.12, 'bp', t => 900 + 5000 * t, 1, t => 0.35 * smooth(t / 0.01) * Math.exp(-t / 0.035), r); carton(o, 0, 0.35, r, 520); } },
  land: { n: 3, len: 0.3, gain: 0.55, gap: 0.05, poly: 4, j: 0.07, gen(o, r) { thump(o, 0, 120, 1, 0.035); carton(o, 0.002, 0.5, r, 360); slosh(o, 0.03, 0.22, r); } },
  landHard: { n: 2, len: 0.6, gain: 0.8, gap: 0.09, poly: 3, j: 0.05, gen(o, r) { thump(o, 0, 88, 1.3, 0.075); carton(o, 0.002, 0.9, r, 270); carton(o, 0.09, 0.35, r, 420); carton(o, 0.16, 0.2, r, 500); slosh(o, 0.06, 0.4, r); noise(o, 0, 0.12, 'lp', 700, 0.7, t => 0.7 * ad(t, 0.001, 0.025), r); } },
  ledge: { n: 2, len: 0.26, gain: 0.42, gap: 0.12, poly: 3, j: 0.08, gen(o, r) { noise(o, 0, 0.11, 'bp', t => 1500 + 6000 * t, 2, t => 0.7 * smooth(t / 0.02) * smooth((0.11 - t) / 0.03) * (0.6 + 0.4 * Math.sin(t * 420)), r); blip(o, 0.08, 520, 880, 0.09, 0.55); carton(o, 0.09, 0.45, r, 480); } },
  bounce: { n: 2, len: 0.62, gain: 0.72, gap: 0.08, poly: 4, j: 0.05, gen(o, r, i) { const b = i ? 150 : 165; tone(o, 0, 0.6, t => b * line([[0, 1.6], [0.05, 0.9], [0.4, 3.1], [0.6, 3.6]], t) * (1 + 0.16 * Math.exp(-t / 0.2) * Math.sin(6.283 * 17 * t)), t => ad(t, 0.003, 0.15) * smooth((0.6 - t) / 0.1), { h2: 0.4, h3: 0.12 }); slosh(o, 0.01, 0.6, r); noise(o, 0, 0.1, 'bp', 700, 1, t => 0.5 * ad(t, 0.002, 0.02), r); } }, // 奶泡弹床：啵—嘤
  stomp: { n: 3, len: 0.36, gain: 0.62, gap: 0.08, poly: 3, j: 0.08, gen(o, r, i) { const f = [820, 910, 740][i]; tone(o, 0.012, 0.2, t => f * line([[0, 0.7], [0.05, 1.35], [0.12, 1.1], [0.2, 0.62]], t), t => 0.7 * smooth(t / 0.012) * smooth((0.2 - t) / 0.08), { shape: 0.25, h2: 0.5, h3: 0.3 }); noise(o, 0.012, 0.2, 'bp', f * 2, 3, t => 0.35 * smooth(t / 0.01) * smooth((0.2 - t) / 0.1), r); thump(o, 0, 140, 0.8, 0.03); } }, // 踩到队友：橡皮鸭子似的一声叽
  knock: { n: 2, len: 0.55, gain: 0.85, gap: 0.12, poly: 3, j: 0.05, gen(o, r) { modal(o, 0, [[560, 1.2, 0.03], [905, 0.6, 0.02], [1610, 0.3, 0.012]], SR, 1, r); thump(o, 0, 170, 1.3, 0.04); tick(o, 0, 2600, 1.2, r, 0.005); tone(o, 0.05, 0.45, t => 420 + 900 * smooth(t / 0.45), t => 0.28 * smooth(t / 0.06) * smooth((0.45 - t) / 0.25), {}); noise(o, 0.04, 0.4, 'bp', t => 800 + 3500 * t, 1.2, t => 0.35 * smooth(t / 0.05) * smooth((0.4 - t) / 0.25), r); } }, // 啪！咻——
  chainSlack: { n: 3, len: 0.42, gain: 0.34, gap: 0.22, poly: 2, j: 0.09, gen(o, r) { for (let i = 0; i < 6; i++) metal(o, i * 0.045 + r() * 0.025, 1500 + r() * 1300, 0.55 - i * 0.05, 0.026, r); } },
  chainTaut: { n: 3, len: 0.62, gain: 0.6, gap: 0.16, poly: 3, j: 0.06, gen(o, r, i) { for (let k = 0; k < 4; k++) metal(o, k * 0.011, 1100 + r() * 900, 0.8 - k * 0.12, 0.045, r); tone(o, 0.03, 0.55, t => [205, 230, 185][i] * (1 + 0.35 * Math.exp(-t / 0.035)) * (1 + 0.035 * Math.sin(6.283 * 21 * t)), t => 0.75 * ad(t, 0.002, 0.1), { shape: 0.3, h2: 0.4, h3: 0.4 }); tick(o, 0, 3200, 0.8, r, 0.004); thump(o, 0, 130, 0.5, 0.03); } }, // 哐—嘣嗡
  chainReel: { n: 4, len: 0.26, gain: 0.32, gap: 0.13, poly: 2, j: 0.03, gen(o, r, i) { for (let k = 0; k < 3; k++) { const t = 0.004 + k * 0.062; metal(o, t, 1250 + 90 * ((k + i) % 3) + r() * 60, 0.6, 0.02, r); modal(o, t, [[330, 0.7, 0.014]], SR, 1); tick(o, t, 2900, 0.7, r); } } }, // 棘轮：咔咔咔（连着触发就是循环）
  anchor: { n: 2, len: 0.4, gain: 0.62, gap: 0.15, poly: 3, j: 0.05, gen(o, r) { tone(o, 0, 0.3, t => 78 + 300 * Math.exp(-t / 0.035), t => 1.1 * ad(t, 0.002, 0.06), { h2: 0.3 }); noise(o, 0, 0.09, 'bp', t => 1700 - 12000 * t, 1.6, t => 0.8 * smooth(t / 0.004) * Math.exp(-t / 0.022), r); carton(o, 0.012, 0.5, r, 300); blip(o, 0.13, 210, 150, 0.12, 0.22); } }, // 一屁股坐实
  crumble: { n: 2, len: 0.85, gain: 0.55, gap: 0.2, poly: 3, j: 0.06, gen(o, r) { for (let t = 0; t < 0.72; t += 0.016 + 0.05 * r() * (1 - t)) { const g = 0.25 + 0.55 * r() * (0.4 + t); noise(o, t, 0.03, 'bp', 1100 + 2600 * r(), 1.5, x => g * ad(x, 0.0006, 0.004), r); if (r() < 0.35) modal(o, t, [[250 + 260 * r(), g, 0.018]], SR, 0.8, r); } noise(o, 0, 0.8, 'bp', 900, 0.6, t => 0.12 * smooth(t / 0.2), r); } },
  break: { n: 2, len: 0.8, gain: 0.72, gap: 0.12, poly: 3, j: 0.05, gen(o, r) { thump(o, 0, 105, 1.1, 0.06); noise(o, 0, 0.5, 'bp', t => 2300 - 2600 * t, 0.7, t => 0.9 * ad(t, 0.002, 0.07), r); for (let i = 0; i < 9; i++) modal(o, i * 0.05 + r() * 0.03, [[210 + 320 * r(), 0.6 * (1 - i / 11), 0.028], [700 + 500 * r(), 0.25, 0.014]], SR, 1, r); } },
  plateOn: { n: 1, len: 0.62, gain: 0.6, gap: 0.12, poly: 2, j: 0.01, key: true, gen(o, r) { thump(o, 0, 140, 0.8, 0.03); modal(o, 0, [[480, 0.6, 0.03], [1130, 0.4, 0.02]], SR, 1, r); tick(o, 0, 2400, 0.7, r); bell(o, 0.07, 79, 0.55, 0.12); bell(o, 0.16, 84, 0.6, 0.2); } },
  plateOff: { n: 1, len: 0.5, gain: 0.45, gap: 0.12, poly: 2, j: 0.01, key: true, gen(o, r) { modal(o, 0, [[620, 0.6, 0.025], [1390, 0.4, 0.016]], SR, 1, r); tick(o, 0, 2800, 0.6, r); bell(o, 0.05, 84, 0.45, 0.1); bell(o, 0.14, 77, 0.45, 0.13); } },
  checkpoint: { n: 1, len: 1.7, gain: 0.85, gap: 1, poly: 1, j: 0, key: true, ui: true, duck: 0.5, wet: 0.3, gen(o, r) { [[0, 67], [0.09, 72], [0.18, 74], [0.27, 79]].forEach(([t, m]) => { bell(o, t, m, 0.6, 0.28); toot(o, t, m - 12, m - 12, 0.085, 0.26); }); bell(o, 0.36, 84, 0.8, 0.45); bell(o, 0.36, 79, 0.4, 0.4); toot(o, 0.36, 60, 60, 0.42, 0.3); toot(o, 0.36, 67, 67, 0.42, 0.24); blip(o, 0.92, 240, 700, 0.07, 0.5); for (let i = 0; i < 5; i++) bell(o, 0.5 + i * 0.05, 91 + [0, 5, 7, 0, 5][i], 0.09, 0.15); void r; } }, // 5,1,2,5→1’，最后开瓶“啵”
  reset: { n: 1, len: 1.0, gain: 0.7, gap: 0.6, poly: 1, j: 0.02, ui: true, wet: 0.15, gen(o, r) { let ph = 0; for (let i = 0; i < SR * 0.72; i++) { const t = i / SR, f = 1250 * Math.pow(0.2, smooth(t / 0.72)) * (1 + 0.05 * Math.sin(6.283 * 14 * t)); ph += f / SR; o[i] += 0.6 * smooth(t / 0.03) * smooth((0.72 - t) / 0.06) * (Math.sin(6.283 * ph) + 0.18 * Math.sin(12.566 * ph)); } noise(o, 0, 0.72, 'bp', t => 5200 - 5800 * t, 1.5, t => 0.35 * smooth(t / 0.1) * (0.5 + 0.5 * Math.sin(6.283 * 19 * t)), r); thump(o, 0.74, 130, 1, 0.045); blip(o, 0.76, 300, 560, 0.12, 0.45); } },
  dead: { n: 1, len: 1.5, gain: 0.8, gap: 0.8, poly: 1, j: 0.02, ui: true, duck: 0.35, wet: 0.2, gen(o, r) { toot(o, 0, 50, 49.6, 0.24, 0.9); toot(o, 0.3, 49, 41.5, 0.85, 1, 0.03); noise(o, 0.42, 0.75, 'bp', t => 1500 - 900 * t, 1.6, t => 0.4 * smooth(t / 0.1) * smooth((0.75 - t) / 0.4), r); carton(o, 1.2, 0.7, r, 330); carton(o, 1.31, 0.35, r, 420); thump(o, 1.2, 120, 0.7, 0.04); } }, // 大号泄了气，然后空盒子倒地
  finish: { n: 1, len: 2.0, gain: 0.9, gap: 2, poly: 1, j: 0, key: true, ui: true, duck: 0.2, wet: 0.35, gen(o, r) { [60, 64, 62, 65].forEach((m, i) => { toot(o, i * 0.09, m, m, 0.085, 0.45); bell(o, i * 0.09, m + 24, 0.3, 0.15); }); [55, 60, 64, 67, 72].forEach((m, i) => toot(o, 0.36, m - 0.2, m, 0.75, 0.3 - i * 0.02)); bell(o, 0.36, 84, 0.5, 0.5); bell(o, 0.36, 91, 0.35, 0.4); noise(o, 0.36, 1.2, 'hp', 4500, 0.7, t => 0.45 * ad(t, 0.002, 0.2), r); for (let i = 0; i < 14; i++) tick(o, 0.45 + r() * 0.9, 1800 + 2600 * r(), 0.45, r, 0.004); thump(o, 0.36, 90, 0.9, 0.08); } },
  wind: { n: 2, len: 2.8, gain: 0.4, gap: 1.6, poly: 2, j: 0.05, wet: 0.15, gen(o, r, i) { const E = t => Math.pow(Math.sin(Math.PI * Math.min(1, t / 2.8)), 1.3); noise(o, 0, 2.8, 'bp', t => 420 + 380 * E(t) + 60 * Math.sin(t * 5 + i), 0.9, t => E(t), r); noise(o, 0, 2.8, 'bp', t => 1150 + 700 * E(t) + 130 * Math.sin(t * 3.1 + i * 2), 9, t => 0.75 * E(t) * (0.7 + 0.3 * Math.sin(t * 7)), r); noise(o, 0, 2.8, 'hp', 3800, 0.7, t => 0.13 * E(t), r); } },
  uiHover: { n: 1, len: 0.06, gain: 0.2, gap: 0.03, poly: 2, j: 0.03, ui: true, wet: 0, gen(o, r) { blip(o, 0, 880, 1100, 0.045, 1); tick(o, 0, 3000, 0.25, r, 0.002); } },
  uiClick: { n: 1, len: 0.14, gain: 0.4, gap: 0.04, poly: 2, j: 0.02, ui: true, wet: 0.05, gen(o, r) { tone(o, 0, 0.12, t => 380 + 620 * smooth(t / 0.05), t => ad(t, 0.002, 0.024), { h2: 0.2 }); tick(o, 0, 1500, 0.6, r); } }, // 瓶盖“啵”
  join: { n: 1, len: 0.95, gain: 0.6, gap: 0.2, poly: 2, j: 0, key: true, ui: true, wet: 0.2, gen(o, r) { blip(o, 0, 260, 900, 0.07, 0.8); [[0.09, 67], [0.18, 72], [0.27, 76]].forEach(([t, m]) => { bell(o, t, m, 0.55, 0.16); toot(o, t, m - 12, m - 12, 0.08, 0.25); }); bell(o, 0.36, 79, 0.6, 0.25); void r; } },
  leave: { n: 1, len: 0.8, gain: 0.5, gap: 0.2, poly: 2, j: 0, key: true, ui: true, wet: 0.2, gen(o, r) { [[0, 76], [0.1, 72], [0.2, 67]].forEach(([t, m]) => { bell(o, t, m, 0.45, 0.13); toot(o, t, m - 12, m - 12.4, 0.09, 0.28); }); blip(o, 0.36, 500, 190, 0.16, 0.5); void r; } },
  countdown: { n: 1, len: 0.4, gain: 0.6, gap: 0.2, poly: 1, j: 0, ui: true, wet: 0.1, gen(o, r) { bell(o, 0, 72, 0.9, 0.09); modal(o, 0, [[980, 0.6, 0.02], [1530, 0.3, 0.014]], SR, 1, r); } },
  go: { n: 1, len: 0.9, gain: 0.7, gap: 0.3, poly: 1, j: 0, ui: true, wet: 0.2, gen(o, r) { bell(o, 0, 84, 0.8, 0.25); bell(o, 0, 79, 0.5, 0.22); toot(o, 0, 60, 60, 0.3, 0.4); toot(o, 0, 64, 64, 0.3, 0.3); toot(o, 0, 67, 67, 0.3, 0.3); tick(o, 0, 2600, 0.8, r, 0.006); } }, // 倒计时最后一声（可选）
};
for (const g of STEP_GROUPS) SFX['step_' + g] = { n: 3, len: 0.24, gain: 0.26, gap: 0.045, poly: 4, j: 0.08, wet: 0.08, loud: 0.12, gen: (o, r) => STEP[g](o, r) };

const VG = { laugh: 0.8, butt: 0.75, dead: 0.8, taunt: 0.8, scream: 0.8, oof: 0.62 };
export const VOICE_DEF = kind => ({ n: 1, gain: VG[kind], gap: kind === 'oof' ? 0.25 : 0.35, poly: 1, j: 0.035, wet: 0.14, ref: 11 });

export function renderSfx(name, i) {
  const d = SFX[name], o = buf(d.len), short = d.len < 0.2; d.gen(o, rng(hash(name + '#' + i)), i);
  return { sr: SR, data: finish(o, { loud: d.loud || 0.16, peak: 0.93, win: 0.1, fin: 0.0008, fout: short ? 0.012 : 0.03, hp: 30 }) };
}

