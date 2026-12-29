// 程序贴图：全部用 canvas 画。颜色进 rgb，高度进 alpha（着色器里当凹凸和粗糙度用），打包成一张纹理数组。
import * as THREE from 'three';
import { rng } from './kit.js';

const FONT = `'Microsoft YaHei','PingFang SC','Noto Sans CJK SC',sans-serif`;
const TAU = Math.PI * 2;

/* c=颜色画布 h=高度画布 S=边长 R=随机 */
const P = {
  plain(c, h, S, R) { fill(c, S, '#ffffff'); fill(h, S, g(128)); specks(c, S, R, 260, '#000000', 0.012, 2); },
  tread(c, h, S, R) { // 防滑钢板：圆胖的菱形凸点
    fill(c, S, '#eef1f3'); fill(h, S, g(70)); const n = 6, q = S / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const x = (i + 0.5) * q, y = (j + 0.5) * q, a = (i + j) % 2 ? Math.PI / 4 : -Math.PI / 4; pill(c, x + S * 0.006, y + S * 0.01, q * 0.62, q * 0.24, a, '#c9d2d9'); pill(c, x, y, q * 0.6, q * 0.21, a, '#ffffff'); pill(h, x, y, q * 0.64, q * 0.26, a, g(150)); pill(h, x, y, q * 0.5, q * 0.15, a, g(200)); }
  },
  panel(c, h, S) { // 侧板：竖缝 + 铆钉
    fill(c, S, '#ffffff'); fill(h, S, g(150)); c.fillStyle = 'rgba(0,0,0,.17)'; c.fillRect(0, 0, S * 0.012, S); c.fillRect(S * 0.988, 0, S * 0.012, S); h.fillStyle = g(60); h.fillRect(0, 0, S * 0.016, S); h.fillRect(S * 0.984, 0, S * 0.016, S);
    for (const x of [0.12, 0.88]) for (const y of [0.24, 0.72]) { dot(c, x * S, y * S + S * 0.012, S * 0.034, 'rgba(0,0,0,.16)'); dot(c, x * S, y * S, S * 0.03, '#ffffff'); dot(h, x * S, y * S, S * 0.034, g(215)); }
  },
  frost(c, h, S, R) { // 结霜钢板
    P.tread(c, h, S, R); for (let k = 0; k < 26; k++) blob(c, S, R() * S, R() * S, S * (0.06 + R() * 0.16), 'rgba(255,255,255,.55)'); for (let k = 0; k < 12; k++) blob(h, S, R() * S, R() * S, S * (0.08 + R() * 0.14), 'rgba(190,190,190,.75)');
    c.strokeStyle = 'rgba(255,255,255,.9)'; c.lineWidth = S * 0.004; for (let k = 0; k < 26; k++) star(c, R() * S, R() * S, S * (0.012 + R() * 0.02));
  },
  ice(c, h, S, R) {
    fill(c, S, '#bfe6fb'); fill(h, S, g(160)); for (let k = 0; k < 30; k++) blob(c, S, R() * S, R() * S, S * (0.1 + R() * 0.2), R() < 0.5 ? 'rgba(236,250,255,.55)' : 'rgba(122,196,240,.4)');
    for (let k = 0; k < 9; k++) crack(c, h, S, R, 'rgba(255,255,255,.95)', S * 0.006, 5, 0.09);
    for (let k = 0; k < 70; k++) { const x = R() * S, y = R() * S, r = S * (0.003 + R() * 0.008); c.strokeStyle = 'rgba(255,255,255,.75)'; c.lineWidth = S * 0.002; c.beginPath(); c.arc(x, y, r, 0, TAU); c.stroke(); }
  },
  belt(c, h, S) { // 传送带：橡胶条纹 + 箭头（+V 方向前进）
    fill(c, S, '#48505c'); fill(h, S, g(120)); const n = 8; for (let k = 0; k < n; k++) { const y = k * S / n; c.fillStyle = '#39404b'; c.fillRect(0, y, S, S / n * 0.2); h.fillStyle = g(50); h.fillRect(0, y, S, S / n * 0.2); }
    c.lineJoin = c.lineCap = 'round'; const ch = (x, col, w) => { x.strokeStyle = col; x.lineWidth = w; x.beginPath(); x.moveTo(S * 0.27, S * 0.66); x.lineTo(S * 0.5, S * 0.4); x.lineTo(S * 0.73, S * 0.66); x.stroke(); }; ch(c, '#2f353f', S * 0.17); ch(c, '#ffd23f', S * 0.12); ch(h, g(190), S * 0.13);
  },
  roller(c, h, S) { // 传送带侧面：滚轮
    fill(c, S, '#ffffff'); fill(h, S, g(130)); const x = S / 2, y = S / 2; dot(c, x, y + S * 0.02, S * 0.33, 'rgba(0,0,0,.25)'); dot(c, x, y, S * 0.31, '#59616e'); dot(c, x, y, S * 0.24, '#c7ced8'); dot(c, x, y, S * 0.09, '#59616e'); dot(h, x, y, S * 0.31, g(60)); dot(h, x, y, S * 0.24, g(190)); dot(h, x, y, S * 0.09, g(90));
  },
  foam(c, h, S, R) {
    fill(c, S, '#ffffff'); fill(h, S, g(110)); for (let k = 0; k < 90; k++) { const x = R() * S, y = R() * S, r = S * (0.02 + R() * R() * 0.1); wrap(S, x, y, r, (X, Y) => { const G = c.createRadialGradient(X - r * 0.3, Y - r * 0.3, r * 0.1, X, Y, r); G.addColorStop(0, 'rgba(255,255,255,1)'); G.addColorStop(0.75, 'rgba(255,255,255,.7)'); G.addColorStop(0.95, 'rgba(214,190,205,.55)'); G.addColorStop(1, 'rgba(214,190,205,0)'); c.fillStyle = G; c.beginPath(); c.arc(X, Y, r, 0, TAU); c.fill(); const H = h.createRadialGradient(X, Y, 0, X, Y, r); H.addColorStop(0, 'rgba(235,235,235,1)'); H.addColorStop(1, 'rgba(90,90,90,.3)'); h.fillStyle = H; h.beginPath(); h.arc(X, Y, r, 0, TAU); h.fill(); }); }
  },
  cardTop(c, h, S, R) {
    card(c, h, S, R); c.fillStyle = 'rgba(255,236,190,.62)'; c.fillRect(S * 0.41, 0, S * 0.18, S); c.fillStyle = 'rgba(255,255,255,.35)'; c.fillRect(S * 0.43, 0, S * 0.02, S); line(c, S / 2, 0, S / 2, S, 'rgba(110,66,24,.55)', S * 0.008); h.fillStyle = g(165); h.fillRect(S * 0.41, 0, S * 0.18, S); h.fillStyle = g(90); h.fillRect(S * 0.496, 0, S * 0.008, S); edge(c, h, S);
  },
  cardSide(c, h, S, R) {
    card(c, h, S, R); edge(c, h, S); c.fillStyle = 'rgba(255,236,190,.62)'; c.fillRect(S * 0.41, 0, S * 0.18, S * 0.2); const ink = '#8a4a1c'; arrowUp(c, S * 0.72, S * 0.72, S * 0.2, ink); arrowUp(c, S * 0.86, S * 0.72, S * 0.2, ink); line(c, S * 0.66, S * 0.86, S * 0.92, S * 0.86, ink, S * 0.014);
    c.fillStyle = ink; c.font = `900 ${S * 0.17}px ${FONT}`; c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillText('一提', S * 0.08, S * 0.42); c.font = `700 ${S * 0.075}px ${FONT}`; c.fillText('轻拿 轻放 别放', S * 0.08, S * 0.58); c.fillRect(S * 0.08, S * 0.68, S * 0.42, S * 0.018); for (let k = 0; k < 14; k++) c.fillRect(S * (0.08 + k * 0.03), S * 0.74, S * (0.006 + (k * 7 % 3) * 0.005), S * 0.13);
  },
  cardFrag(c, h, S, R) { // 会塌的纸箱：旧、软、贴红条
    fill(c, S, '#d3a36c'); fill(h, S, g(135)); flute(c, S); for (let k = 0; k < 9; k++) blob(c, S, R() * S, R() * S, S * (0.06 + R() * 0.13), 'rgba(120,74,30,.2)'); for (let k = 0; k < 4; k++) crack(c, h, S, R, 'rgba(92,50,16,.85)', S * 0.012, 5, 0.09);
    c.strokeStyle = '#e8402f'; c.lineWidth = S * 0.04; c.setLineDash([S * 0.0833, S * 0.0417]); c.strokeRect(S * 0.06, S * 0.06, S * 0.88, S * 0.88); c.setLineDash([]); c.save(); c.translate(S * 0.5, S * 0.5); c.rotate(-0.16); c.fillStyle = '#e8402f'; rr(c, -S * 0.27, -S * 0.15, S * 0.54, S * 0.3, S * 0.05); c.fill(); c.fillStyle = '#fff6e2'; c.font = `900 ${S * 0.21}px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('易塌', 0, S * 0.01); c.restore(); edge(c, h, S);
  },
  crate(c, h, S) { // 塑料周转筐侧面
    fill(c, S, '#ffffff'); fill(h, S, g(190)); const hole = (x, y, w, q) => { c.fillStyle = 'rgba(0,0,0,.62)'; rr(c, x * S, y * S, w * S, q * S, S * 0.03); c.fill(); c.fillStyle = 'rgba(0,0,0,.3)'; rr(c, x * S, (y + q * 0.55) * S, w * S, q * 0.45 * S, S * 0.03); c.fill(); h.fillStyle = g(20); rr(h, x * S, y * S, w * S, q * S, S * 0.03); h.fill(); };
    hole(0.32, 0.1, 0.36, 0.13); for (let j = 0; j < 3; j++) for (let i = 0; i < 5; i++) hole(0.07 + i * 0.178, 0.32 + j * 0.21, 0.14, 0.15);
  },
  crateTop(c, h, S) { fill(c, S, '#ffffff'); fill(h, S, g(190)); const n = 5, q = S / n; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { c.fillStyle = 'rgba(0,0,0,.33)'; rr(c, (i + 0.2) * q, (j + 0.2) * q, q * 0.6, q * 0.6, q * 0.16); c.fill(); h.fillStyle = g(60); rr(h, (i + 0.2) * q, (j + 0.2) * q, q * 0.6, q * 0.6, q * 0.16); h.fill(); } },
  hazard(c, h, S) { fill(c, S, '#ffc91f'); fill(h, S, g(140)); c.fillStyle = '#2c2d33'; for (let k = -2; k < 4; k++) { const x = k * S / 2; c.beginPath(); c.moveTo(x, S); c.lineTo(x + S / 4, S); c.lineTo(x + S / 4 + S, 0); c.lineTo(x + S, 0); c.fill(); } },
  concrete(c, h, S, R) { fill(c, S, '#f1f0ec'); fill(h, S, g(130)); for (let k = 0; k < 24; k++) blob(c, S, R() * S, R() * S, S * (0.08 + R() * 0.16), R() < 0.5 ? 'rgba(255,255,255,.5)' : 'rgba(150,150,150,.1)'); specks(c, S, R, 900, '#5b6470', 0.22, 1.4); specks(c, S, R, 500, '#ffffff', 0.7, 1.6); line(c, 0, 0, S, 0, 'rgba(0,0,0,.2)', S * 0.012); line(c, 0, 0, 0, S, 'rgba(0,0,0,.2)', S * 0.012); line(h, 0, 0, S, 0, g(60), S * 0.012); line(h, 0, 0, 0, S, g(60), S * 0.012); },
  wood(c, h, S, R) { fill(c, S, '#e8b77a'); fill(h, S, g(150)); for (let k = 0; k < 4; k++) { const y = k * S / 4; c.fillStyle = ['#edbf85', '#e2ae6e', '#f0c58e', '#dfa968'][k]; c.fillRect(0, y, S, S / 4); c.strokeStyle = 'rgba(140,84,34,.32)'; c.lineWidth = S * 0.005; for (let j = 0; j < 5; j++) { const yy = y + S / 4 * (0.16 + j * 0.17), a = 0.012 * S * (R() + 0.4), ph = R() * 6; c.beginPath(); for (let i = 0; i <= 24; i++) { const x = i / 24; c.lineTo(x * S, yy + Math.sin(x * TAU + ph) * a); } c.stroke(); } c.fillStyle = 'rgba(82,44,14,.75)'; c.fillRect(0, y, S, S * 0.014); h.fillStyle = g(40); h.fillRect(0, y, S, S * 0.016); for (const x of [0.06, 0.94]) { dot(c, x * S, y + S / 8, S * 0.013, '#8b8f96'); dot(h, x * S, y + S / 8, S * 0.014, g(210)); } } },
  rubber(c, h, S) { fill(c, S, '#ffffff'); fill(h, S, g(80)); const n = 5, q = S / n; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const x = (i + 0.5) * q, y = (j + 0.5) * q; dot(c, x, y + q * 0.05, q * 0.3, 'rgba(0,0,0,.28)'); dot(c, x, y, q * 0.27, '#ffffff'); dot(h, x, y, q * 0.3, g(200)); } },
  milk(c, h, S, R) { fill(c, S, '#ffffff'); fill(h, S, g(130)); for (let k = 0; k < 14; k++) blob(c, S, R() * S, R() * S, S * (0.1 + R() * 0.18), 'rgba(232,222,236,.42)'); },
  brushed(c, h, S, R) { fill(c, S, '#f7f7f7'); fill(h, S, g(128)); for (let k = 0; k < 340; k++) { const y = R() * S; c.fillStyle = R() < 0.5 ? 'rgba(0,0,0,.035)' : 'rgba(255,255,255,.4)'; c.fillRect(0, y, S, 1 + R() * 2); } },
  tile(c, h, S, R) { fill(c, S, '#d3cbbb'); fill(h, S, g(40)); const n = 4, q = S / n, e = q * 0.035; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const k = 246 + Math.round(R() * 9); c.fillStyle = `rgb(${k},${k},${k})`; rr(c, i * q + e, j * q + e, q - 2 * e, q - 2 * e, q * 0.07); c.fill(); c.fillStyle = 'rgba(255,255,255,.7)'; rr(c, i * q + e * 2.4, j * q + e * 2.4, q * 0.7, q * 0.1, q * 0.05); c.fill(); h.fillStyle = g(160); rr(h, i * q + e, j * q + e, q - 2 * e, q - 2 * e, q * 0.08); h.fill(); } },
  corrug(c, h, S) { const n = 8; for (let x = 0; x < S; x++) { const a = Math.sin(x / S * n * TAU), k = Math.round(232 + 23 * a), q = Math.round(128 + 90 * a); c.fillStyle = `rgb(${k},${k},${k})`; c.fillRect(x, 0, 1, S); h.fillStyle = g(q); h.fillRect(x, 0, 1, S); } },
  coldpanel(c, h, S, R) { fill(c, S, '#f6fbff'); fill(h, S, g(150)); const n = 4; for (let k = 0; k < n; k++) { const x = k * S / n; c.fillStyle = 'rgba(40,90,140,.10)'; c.fillRect(x + S / n * 0.3, 0, S / n * 0.4, S); h.fillStyle = g(105); h.fillRect(x + S / n * 0.3, 0, S / n * 0.4, S); } line(c, 0, 0, 0, S, 'rgba(30,70,120,.4)', S * 0.018); line(h, 0, 0, 0, S, g(20), S * 0.018); line(c, 0, 0, S, 0, 'rgba(30,70,120,.25)', S * 0.014); line(h, 0, 0, S, 0, g(40), S * 0.014); for (let k = 0; k < 16; k++) blob(c, S, R() * S, R() * S, S * (0.05 + R() * 0.12), 'rgba(255,255,255,.7)'); },
  copper(c, h, S, R) { fill(c, S, '#ffffff'); fill(h, S, g(128)); for (let k = 0; k < 240; k++) { const x = R() * S, y = R() * S, r = S * (0.02 + R() * 0.025); wrap(S, x, y, r, (X, Y) => { const G = c.createRadialGradient(X, Y, 0, X, Y, r); G.addColorStop(0, 'rgba(255,255,255,.35)'); G.addColorStop(1, 'rgba(120,60,30,.07)'); c.fillStyle = G; c.beginPath(); c.arc(X, Y, r, 0, TAU); c.fill(); const H = h.createRadialGradient(X, Y, 0, X, Y, r); H.addColorStop(0, 'rgba(100,100,100,.9)'); H.addColorStop(1, 'rgba(150,150,150,0)'); h.fillStyle = H; h.beginPath(); h.arc(X, Y, r, 0, TAU); h.fill(); }); } line(c, 0, 0, S, 0, 'rgba(90,40,16,.45)', S * 0.02); for (let k = 0; k < 8; k++) { dot(c, (k + 0.5) * S / 8, S * 0.05, S * 0.02, 'rgba(255,240,220,.95)'); dot(h, (k + 0.5) * S / 8, S * 0.05, S * 0.022, g(230)); } },
  swirl(c, h, S) { fill(c, S, '#ffffff'); fill(h, S, g(128)); c.lineCap = 'round'; for (let j = -1; j < 5; j++) for (const [o, col, w] of [[0, 'rgba(232,96,140,.30)', 0.07], [0.09, 'rgba(255,236,214,.9)', 0.035]]) { c.strokeStyle = col; c.lineWidth = S * w; c.beginPath(); for (let i = -2; i <= 42; i++) { const x = i / 40; c.lineTo(x * S, S * ((j + o * 2.2) / 4 + 0.045 * Math.sin(x * TAU * 2))); } c.stroke(); } },
  roofing(c, h, S, R) { fill(c, S, '#eceff2'); fill(h, S, g(140)); for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { const k = 232 + Math.round(R() * 20); c.fillStyle = `rgb(${k},${k},${k})`; rr(c, i * S / 2 + S * 0.01, j * S / 2 + S * 0.01, S * 0.48, S * 0.48, S * 0.02); c.fill(); } line(c, 0, 0, S, 0, 'rgba(60,60,90,.35)', S * 0.02); line(c, 0, 0, 0, S, 'rgba(60,60,90,.35)', S * 0.02); line(c, S / 2, 0, S / 2, S, 'rgba(60,60,90,.28)', S * 0.012); line(c, 0, S / 2, S, S / 2, 'rgba(60,60,90,.28)', S * 0.012); specks(c, S, R, 700, '#6a6f86', 0.18, 1.5); },
  city(c, h, S, R) { fill(c, S, '#8a86b4'); fill(h, S, g(128)); const n = 8, q = S / n; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const on = R() < 0.34; c.fillStyle = on ? ['#fff0b8', '#ffd98a', '#ffe9d2'][Math.floor(R() * 3)] : '#726da0'; rr(c, (i + 0.22) * q, (j + 0.2) * q, q * 0.56, q * 0.58, q * 0.08); c.fill(); } },
  grate(c, h, S) { fill(c, S, '#ffffff'); fill(h, S, g(200)); const n = 6, q = S / n; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { c.fillStyle = 'rgba(0,0,0,.55)'; rr(c, (i + 0.16) * q, (j + 0.16) * q, q * 0.68, q * 0.68, q * 0.1); c.fill(); h.fillStyle = g(20); rr(h, (i + 0.16) * q, (j + 0.16) * q, q * 0.68, q * 0.68, q * 0.1); h.fill(); } },
  pack(c, h, S) { // 一盒奶的正面（无品牌，只有波浪和圆脸色块）
    fill(c, S, '#ffffff'); fill(h, S, g(140)); c.fillStyle = 'rgba(0,0,0,.42)'; c.beginPath(); c.moveTo(0, S * 0.62); c.bezierCurveTo(S * 0.3, S * 0.5, S * 0.6, S * 0.76, S, S * 0.6); c.lineTo(S, S); c.lineTo(0, S); c.fill(); c.fillStyle = 'rgba(0,0,0,.55)'; c.font = `900 ${S * 0.42}px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('奶', S / 2, S * 0.36); c.fillStyle = 'rgba(0,0,0,.12)'; c.fillRect(0, 0, S, S * 0.06); edge(c, h, S);
  },
  sack(c, h, S, R) { fill(c, S, '#f4ead6'); fill(h, S, g(128)); c.strokeStyle = 'rgba(150,120,80,.18)'; c.lineWidth = 1; for (let k = 0; k < 64; k++) { line(c, k * S / 64, 0, k * S / 64, S, 'rgba(150,120,80,.14)', 1); line(c, 0, k * S / 64, S, k * S / 64, 'rgba(150,120,80,.14)', 1); } },
};
export const LAYER_NAMES = Object.keys(P);

const g = (v) => `rgb(${v},${v},${v})`;
function fill(c, S, col) { c.fillStyle = col; c.fillRect(0, 0, S, S); }
function dot(c, x, y, r, col) { c.fillStyle = col; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); }
function line(c, x0, y0, x1, y1, col, w) { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke(); }
function rr(c, x, y, w, h, r) { c.beginPath(); c.roundRect(x, y, w, h, r); }
function pill(c, x, y, l, w, a, col) { c.save(); c.translate(x, y); c.rotate(a); c.fillStyle = col; rr(c, -l / 2, -w / 2, l, w, w / 2); c.fill(); c.restore(); }
function wrap(S, x, y, r, fn) { for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const X = x + i * S, Y = y + j * S; if (X + r > 0 && X - r < S && Y + r > 0 && Y - r < S) fn(X, Y); } }
function blob(c, S, x, y, r, col) { wrap(S, x, y, r, (X, Y) => { const G = c.createRadialGradient(X, Y, 0, X, Y, r); G.addColorStop(0, col); G.addColorStop(1, col.replace(/[\d.]+\)$/, '0)')); c.fillStyle = G; c.beginPath(); c.arc(X, Y, r, 0, TAU); c.fill(); }); }
function specks(c, S, R, n, col, a, r) { c.fillStyle = col; for (let k = 0; k < n; k++) { c.globalAlpha = a * (0.4 + R() * 0.6); c.beginPath(); c.arc(R() * S, R() * S, r * (0.5 + R()) * S / 512, 0, TAU); c.fill(); } c.globalAlpha = 1; }
function star(c, x, y, r) { for (let k = 0; k < 3; k++) { const a = k * Math.PI / 3; c.beginPath(); c.moveTo(x - Math.cos(a) * r, y - Math.sin(a) * r); c.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); c.stroke(); } }
function crack(c, h, S, R, col, w, n, st) { let x = R() * S, y = R() * S, a = R() * TAU; const pts = [[x, y]]; for (let k = 0; k < n; k++) { a += (R() - 0.5) * 1.5; x += Math.cos(a) * S * st; y += Math.sin(a) * S * st; pts.push([x, y]); } for (const [q, cc, ww] of [[c, col, w], [h, g(60), w * 1.2]]) { q.strokeStyle = cc; q.lineWidth = ww; q.lineJoin = 'round'; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { q.beginPath(); pts.forEach(p => q.lineTo(p[0] + i * S, p[1] + j * S)); q.stroke(); } } }
function flute(c, S) { c.strokeStyle = 'rgba(120,72,28,.09)'; c.lineWidth = S * 0.004; for (let k = 0; k < 32; k++) { c.beginPath(); c.moveTo(0, k * S / 32); c.lineTo(S, k * S / 32); c.stroke(); } }
function card(c, h, S, R) { fill(c, S, '#dcab70'); fill(h, S, g(140)); flute(c, S); for (let k = 0; k < 8; k++) blob(c, S, R() * S, R() * S, S * 0.2, 'rgba(255,220,160,.18)'); }
function edge(c, h, S) { c.strokeStyle = 'rgba(96,54,18,.55)'; c.lineWidth = S * 0.022; c.strokeRect(0, 0, S, S); h.strokeStyle = g(40); h.lineWidth = S * 0.024; h.strokeRect(0, 0, S, S); }
function arrowUp(c, x, y, s, col) { c.strokeStyle = col; c.lineWidth = s * 0.17; c.lineJoin = c.lineCap = 'round'; c.beginPath(); c.moveTo(x, y + s * 0.5); c.lineTo(x, y - s * 0.5); c.moveTo(x - s * 0.26, y - s * 0.2); c.lineTo(x, y - s * 0.5); c.lineTo(x + s * 0.26, y - s * 0.2); c.stroke(); }

const mkCanvas = (w, h, rd) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d', { willReadFrequently: !!rd })]; };

export function layerIndex() { const m = {}; LAYER_NAMES.forEach((n, i) => m[n] = i); return m; }
/** 纹理数组。size 低画质 256，其余 512 */
export function buildLayers(size, aniso) {
  const n = LAYER_NAMES.length, S = size, data = new Uint8Array(S * S * 4 * n), [, c] = mkCanvas(S, S, 1), [, h] = mkCanvas(S, S, 1);
  LAYER_NAMES.forEach((name, k) => {
    c.save(); h.save(); P[name](c, h, S, rng(k * 977 + 13)); c.restore(); h.restore(); c.setLineDash([]);
    const a = c.getImageData(0, 0, S, S).data, b = h.getImageData(0, 0, S, S).data, o = k * S * S * 4;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const s = (y * S + x) * 4, d = o + ((S - 1 - y) * S + x) * 4; data[d] = a[s]; data[d + 1] = a[s + 1]; data[d + 2] = a[s + 2]; data[d + 3] = b[s]; } // 上下翻转，让 V 朝上
  });
  const t = new THREE.DataArrayTexture(data, S, S, n); t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = aniso; t.needsUpdate = true; return t;
}

/* ---------------- 贴纸图集：标牌文字、光斑、接触阴影 ---------------- */
export class Stickers {
  constructor(size = 2048) { this.size = size; this.req = new Map(); this.uses = []; this.sprites();
  }
  /** 登记一张贴纸；同 key 复用。w,h 单位米，draw(ctx,W,H) */
  add(key, w, h, draw, ppm = 110) { if (!this.req.has(key)) this.req.set(key, { key, w, h, draw, ppm }); return this.req.get(key); }
  sprites() {
    this.add('soft', 1, 1, (c, W) => { const G = c.createRadialGradient(W / 2, W / 2, 0, W / 2, W / 2, W / 2); for (let k = 0; k <= 10; k++) { const t = k / 10; G.addColorStop(t, `rgba(255,255,255,${Math.pow(1 - t, 1.8) * (1 - t * 0.2)})`); } c.fillStyle = G; c.fillRect(0, 0, W, W); }, 128);
    this.add('box', 1, 1, (c, W) => { const n = 128, id = c.createImageData(W, W); for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) { const u = Math.abs(x / W - 0.5) * 2, v = Math.abs(y / W - 0.5) * 2, f = (q) => { const t = Math.min(1, Math.max(0, (1 - q) / 0.45)); return t * t * (3 - 2 * t); }; id.data.set([255, 255, 255, 255 * f(u) * f(v)], (y * W + x) * 4); } void n; c.putImageData(id, 0, 0); }, 128);
    this.add('ring', 1, 1, (c, W) => { c.strokeStyle = '#fff'; c.lineWidth = W * 0.09; c.beginPath(); c.arc(W / 2, W / 2, W * 0.42, 0, TAU); c.stroke(); }, 128);
    this.add('white', 0.2, 0.2, (c, W) => { c.fillStyle = '#fff'; c.fillRect(0, 0, W, W); }, 128);
    this.add('snow', 1, 1, (c, W) => { const R = rng(5); for (let k = 0; k < 46; k++) { const a = R() * TAU, d = R() * 0.34 * W, r = W * (0.05 + R() * 0.11); blobAt(c, W / 2 + Math.cos(a) * d, W / 2 + Math.sin(a) * d, r, 'rgba(255,255,255,.8)'); } }, 160);
  }
  bake(aniso) {
    const list = [...this.req.values()].sort((a, b) => b.h * b.ppm - a.h * a.ppm); let S = this.size, k = 1, ok = false;
    while (!ok) { // 放不下就整体缩一点
      let x = 2, y = 2, row = 0; ok = true; for (const r of list) { const w = Math.min(S - 4, Math.ceil(r.w * r.ppm * k)), h = Math.min(S - 4, Math.ceil(r.h * r.ppm * k)); if (x + w + 4 > S) { x = 2; y += row + 4; row = 0; } if (y + h + 2 > S) { ok = false; k *= 0.92; break; } r.px = [x, y, w, h]; x += w + 4; row = Math.max(row, h); }
    }
    const [cv, c] = mkCanvas(S, S); for (const r of list) { const [x, y, w, h] = r.px; c.save(); c.beginPath(); c.rect(x - 1, y - 1, w + 2, h + 2); c.clip(); const [cc, cx] = mkCanvas(w, h); r.draw(cx, w, h); c.drawImage(cc, x, y); c.restore(); r.rect = [x / S, 1 - (y + h) / S, (x + w) / S, 1 - y / S]; }
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.premultiplyAlpha = true; this.scale = k; this.tex = t; return t;
  }
}
function blobAt(c, x, y, r, col) { const G = c.createRadialGradient(x, y, 0, x, y, r); G.addColorStop(0, col); G.addColorStop(0.6, col); G.addColorStop(1, col.replace(/[\d.]+\)$/, '0)')); c.fillStyle = G; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); }

/** 自动换行、自动缩字号的一段文字 */
export function drawText(c, text, x, y, w, h, o = {}) {
  const lines0 = String(text).split('\n'); let fs = Math.min(h * 0.86 / lines0.length, o.max || 1e9), lines = lines0;
  const F = (s) => `${o.weight || 900} ${s}px ${FONT}`;
  const fits = (s, L) => { c.font = F(s); return L.every(t => c.measureText(t).width <= w) && L.length * s * 1.16 <= h; };
  if (!fits(fs, lines) && lines0.length === 1 && text.length > 5) { // 试试折成两三行
    let best = fs; while (best > 4 && !fits(best, lines0)) best *= 0.95; for (const n of [2, 3]) { const L = [], q = Math.ceil(text.length / n); for (let k = 0; k < text.length; k += q) L.push(text.slice(k, k + q)); let s = h * 0.86 / n; while (s > 4 && !fits(s, L)) s *= 0.95; if (s > best * 1.12) { best = s; lines = L; } } fs = best;
  }
  while (fs > 4 && !fits(fs, lines)) fs *= 0.95; c.font = F(fs); c.textAlign = 'center'; c.textBaseline = 'middle';
  lines.forEach((t, i) => { const yy = y + (i - (lines.length - 1) / 2) * fs * 1.16 + fs * 0.03; if (o.stroke) { c.strokeStyle = o.stroke; c.lineWidth = fs * (o.sw || 0.16); c.lineJoin = 'round'; c.strokeText(t, x, yy); } if (o.glow) { c.shadowColor = o.glow; c.shadowBlur = fs * 0.35; c.fillStyle = o.color; c.fillText(t, x, yy); c.shadowBlur = fs * 0.12; } c.fillStyle = o.color || '#222'; c.fillText(t, x, yy); c.shadowBlur = 0; }); return fs;
}
export { rr as roundRect, FONT };
