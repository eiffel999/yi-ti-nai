// 样本库：键 → 波形。键的写法：i:乐器:音高  d:鼓  s:音效:变体  v:嗓音:槽位  a:环境声  ir:混响
import { SR, rng, hash, buf, smooth, tone, noise, modal, ad, finish, Biquad } from './dsp.js';
import { renderNote, renderDrum, noteKey } from './instruments.js';
import { SFX, renderSfx } from './sfx.js';
import { VOICES, renderVoice } from './voice.js';
import { SONGS, compile, keysOf } from './score.js';

/* 环境底噪：每段一条 6 秒无缝循环，很轻，给空间感 */
const AMB = {
  title: null,
  cold: (o, r, sr) => { tone(o, 0, 9, () => 50, () => 0.5, { sr }); tone(o, 0, 9, () => 100, t => 0.35 + 0.05 * Math.sin(t * 2.1), { sr }); tone(o, 0, 9, () => 150.5, () => 0.14, { sr }); noise(o, 0, 9, 'bp', 700, 0.4, t => 0.5 + 0.12 * Math.sin(t * 0.7), r, sr); },
  fill: (o, r, sr) => { noise(o, 0, 9, 'bp', 380, 0.5, () => 0.5, r, sr); tone(o, 0, 9, () => 98, t => 0.28 * (0.7 + 0.3 * Math.sin(6.283 * 6 * t)), { sr, h2: 0.5 }); for (let t = 0.3; t < 8.6; t += 1.5) modal(o, t, [[430, 0.5, 0.05], [910, 0.3, 0.03]], sr, 0.7, r); },
  mix: (o, r, sr) => { noise(o, 0, 9, 'lp', 420, 0.8, t => 0.9 * (0.65 + 0.35 * Math.sin(6.283 * t / 1.5)), r, sr); for (let t = 0.2; t < 8.5; t += 0.35 + r() * 0.7) { const f = 220 + 260 * r(); tone(o, t, 0.12, x => f * (1 + 6 * x), x => 0.5 * ad(x, 0.01, 0.03), { sr }); } },
  pallet: (o, r, sr) => { noise(o, 0, 9, 'bp', 260, 0.4, t => 0.6 + 0.1 * Math.sin(t), r, sr); tone(o, 0, 9, () => 60, () => 0.2, { sr, h2: 0.4 }); for (const t of [1.7, 4.9]) modal(o, t, [[190, 0.8, 0.12], [340, 0.4, 0.08], [560, 0.2, 0.05]], sr, 0.8, r); },
  roof: (o, r, sr) => { noise(o, 0, 9, 'bp', t => 480 + 160 * Math.sin(t * 6.283 / 3), 0.6, t => 0.8 + 0.35 * Math.sin(t * 6.283 / 3 + 1), r, sr); for (const [t0, f] of [[1.1, 2900], [1.32, 3300], [3.9, 2600], [4.05, 2600], [4.2, 3100]]) tone(o, t0, 0.13, x => f * (1 + 0.16 * Math.sin(x * 48)), x => 0.12 * smooth(x / 0.02) * smooth((0.13 - x) / 0.05), { sr }); },
};
function renderAmb(id) {
  const sr = 24000, L = 6 * sr, X = 2 * sr, o = buf(9, sr); AMB[id](o, rng(hash('amb' + id)), sr); const out = new Float32Array(L);
  for (let i = 0; i < L; i++) { const j = i + X; out[i] = i >= L - X ? o[j] * Math.cos((i - L + X) / X * Math.PI / 2) + o[i - L + X] * Math.sin((i - L + X) / X * Math.PI / 2) : o[j]; }
  return { sr, data: finish(out, { sr, loud: 0.1, win: 1, fin: 0.00001, fout: 0.00001, hp: 0 }), loop: [0, 6] };
}
/* 小房间混响脉冲响应：几声早反射 + 越来越暗的尾巴 */
function renderIR() {
  const r = rng(77), o = buf(0.95), lp = new Biquad('lp', 7000, 0.6), n = Math.floor(0.08 * SR);
  for (let i = 0; i < o.length; i++) { const t = i / SR; if (!(i & 63)) lp.set(900 + 6200 * Math.exp(-t / 0.22), 0.6); o[i] = lp.run(r() * 2 - 1) * smooth(t / 0.018) * Math.exp(-t / 0.18) * 0.6; }
  for (const [t, g] of [[0.011, 0.7], [0.019, -0.5], [0.031, 0.45], [0.043, -0.3]]) o[Math.floor(t * SR)] += g; for (let i = 0; i < n; i++) o[o.length - 1 - i] *= i / n; return { sr: SR, data: o };
}

export function renderKey(key) {
  const [k, a, b] = key.split(':');
  return k === 'i' ? renderNote(a, +b) : k === 'd' ? renderDrum(a) : k === 's' ? renderSfx(a, +b) : k === 'v' ? renderVoice(a, +b) : k === 'a' ? renderAmb(a) : renderIR();
}
const cache = {};
export const song = id => cache[id] || (cache[id] = compile(id));
export const songKeys = id => { const s = song(id); return s.keys || (s.keys = [...keysOf(s, noteKey), 'd:swell', 'd:crash', 'd:tri', ...(AMB[id] ? ['a:' + id] : [])]); };
export const hasAmb = id => !!AMB[id];
/** 加载顺序：混响 → 界面音 → 标题曲 → 游戏音效 → 嗓音 → 其余曲子 */
export function allKeys() {
  const K = new Set(['ir', 's:uiHover:0', 's:uiClick:0', 's:join:0', 's:leave:0', ...songKeys('title')]);
  for (const n in SFX) for (let i = 0; i < SFX[n].n; i++) K.add(`s:${n}:${i}`); for (const v of VOICES) for (let s = 1; s <= 4; s++) K.add(`v:${v}:${s}`);
  for (const id in SONGS) for (const k of songKeys(id)) K.add(k); return [...K];
}
