// 造型：一盒长了短胳膊短腿的牛奶（原创）。接口说明见 README.md。
// 几何体、贴图按口味缓存共享；每个角色只新建 Mesh、变形权重和眼睛/嘴的材质。
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { FLAVORS } from '/shared/constants.js';

/* ================= 盒型（米，脚底为 0，面朝 +Z） =================
 * W/D 盒身半宽半深；Y0 盒底；YE 屋檐；YR 屋脊；YF 封口顶；top 顶的样式；四种剪影各不相同 */
const Y0 = 0.25, PUFF = 0.034, INK = '#2a1718'; // PUFF：常态就有点胀包
const SHAPE = {
  plain:  { W: 0.39,  D: 0.32,  YE: 0.97, YR: 1.24, YF: 1.37,  top: 'gable', eyeX: 0.2,   eyeR: 0.102, eyeY: 0.835, mouthY: 0.64, belt: 0.455, sh: 0.665, arm: 1,    leg: 1 },    // 标准屋顶盒 + 弯吸管
  berry:  { W: 0.44,  D: 0.385, YE: 0.83, YR: 1.03, YF: 1.13,  top: 'gable', eyeX: 0.232, eyeR: 0.106, eyeY: 0.712, mouthY: 0.55, belt: 0.405, sh: 0.57,  arm: 0.9,  leg: 1.1 },  // 矮胖小盒 + 大草莓
  choco:  { W: 0.435, D: 0.33,  YE: 1.13, YR: 1.195, YF: 1.25, top: 'flat',  eyeX: 0.218, eyeR: 0.1,   eyeY: 0.985, mouthY: 0.785, belt: 0.5,  sh: 0.8,   arm: 1.25, leg: 1.15 }, // 大块头砖形盒：平顶、两只折角耳朵、封口夹
  matcha: { W: 0.32,  D: 0.29,  YE: 1.0,  YR: 1.3,  YF: 1.38,  top: 'slant', eyeX: 0.168, eyeR: 0.095, eyeY: 0.87, mouthY: 0.68, belt: 0.455, sh: 0.7,   arm: 0.95, leg: 0.92 }, // 瘦高斜顶盒 + 旋盖 + 茶筅
};
const MOUTH = { w: 0.6, h: 0.24 }, U = 721; // U：设计稿每米像素
const TW = 2048, TH = 1024, TB = 966, WHITE_UV = [0.5, 0.012];
for (const id in SHAPE) {
  const G = SHAPE[id]; G.per = 4 * (G.W + G.D); const dy = G.YR - G.YE, fin = G.YF - G.YR;
  const f = G.top === 'slant' ? Math.hypot(dy, 2 * G.D - 0.07) : Math.hypot(dy, G.D - 0.042), b = G.top === 'slant' ? dy : f;
  G.vE = G.YE - Y0; G.vF = G.vE + f; G.vB = G.vE + b; G.fin = fin; G.px = Math.min(TW / G.per, TB / (G.vF + fin + 0.01));
  /** 高度 y 处的截面：半深和中心 z */
  G.sec = (y) => { const t = Math.max(0, Math.min(1, (y - G.YE) / dy)); if (G.top === 'slant') { const zf = G.D + (-G.D + 0.07 - G.D) * t; return [(zf + G.D) / 2, (zf - G.D) / 2]; } return [G.D + (0.042 - G.D) * t, 0]; };
}

/* ================= 口味配色与文案 ================= */
const KIND = {
  plain: {
    roof: '#2f6fed', body: '#f7f9fd', light: '#ffffff', deep: '#1b3f94', limb: '#e9eff9', boot: '#2f6fed', sole: '#17357c', blush: '#ff9fb0',
    big: ['老', '纯'], slogan: '啥也没加 真的', badge: ['脑子', '0', '添加'],
    list: ['水、牛奶、又是水、', '一点点骨气'], warn: '本品对早八过敏', keep: '撑到周五', roofBack: '看路！别看我',
    table: [['能量', '躺着就有', '3%'], ['蛋白质', '嘴硬', '88%'], ['钙', '没补到腿', '2%'], ['智商', '未检出', '0%']],
  },
  berry: {
    roof: '#e8336d', body: '#ffb9cd', light: '#fff3f6', deep: '#99173f', limb: '#ffd3df', boot: '#e8336d', sole: '#8f163c', blush: '#ff5f8e',
    big: ['莓', '完'], slogan: '莓完莓了 又来一天', badge: ['草莓', '1颗', '见过'],
    list: ['牛奶、草莓（见过一面）、', '粉色、委屈'], warn: '捏一下会哭', keep: '哭完为止', roofBack: '别拽！在哭了',
    table: [['能量', '靠撒娇', '9%'], ['草莓', '精神上有', '1%'], ['眼泪', '管够', '200%'], ['胆量', '未检出', '0%']],
  },
  choco: {
    roof: '#3f2114', body: '#9a6442', light: '#ffe8cb', deep: '#2c150b', limb: '#b98058', boot: '#3f2114', sole: '#f2c48d', blush: '#e0603c',
    big: ['巧', '大', '力'], slogan: '力气大 主意少', badge: ['力气', '99', '脑子1'],
    list: ['牛奶、可可、蛮力、', '一身腱子肉（画的）'], warn: '请勿让它帮忙搬家', keep: '扛不住为止', roofBack: '都抓紧我！（会松）',
    table: [['能量', '用不完', '999%'], ['可可', '晒的', '30%'], ['肌肉', '画上去的', '80%'], ['思考', '偶尔', '1%']],
  },
  matcha: {
    roof: '#3f7d3a', body: '#bfdc9f', light: '#fbfbe6', deep: '#234a22', limb: '#d6e8bd', boot: '#3f7d3a', sole: '#20441f', blush: '#f0a27a',
    big: ['抹', '了', '茶'], slogan: '抹了 但没完全抹', badge: ['禅意', '微苦', '随缘'],
    list: ['牛奶、抹茶、禅意、', '抹布水（划掉）'], warn: '着急的人不建议喝', keep: '随缘', roofBack: '莫催 在爬了',
    table: [['能量', '心静自然有', '5%'], ['抹茶', '抹了一点', '12%'], ['苦味', '来自生活', '100%'], ['急躁', '未检出', '0%']],
  },
};
const FONT = '"YouYuan","HarmonyOS Sans SC","MiSans","Microsoft YaHei UI","Microsoft YaHei","PingFang SC","Noto Sans CJK SC",sans-serif';

/* ================= 贴图 ================= */
function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function text(g, s, x, y, size, fill, o = {}) {
  g.save(); g.translate(x, y); if (o.rot) g.rotate(o.rot); if (o.sx) g.scale(o.sx, 1);
  g.font = `900 ${size}px ${FONT}`; g.textAlign = o.align || 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineCap = 'round';
  if (o.max) { const w = g.measureText(s).width; if (w > o.max) g.scale(o.max / w, o.max / w); }
  if (o.stroke) { g.strokeStyle = o.stroke; g.lineWidth = o.sw || size * 0.24; g.strokeText(s, 0, 0); }
  const fat = o.fat ?? 0.05; if (fat) { g.strokeStyle = fill; g.lineWidth = size * fat; g.strokeText(s, 0, 0); }
  g.fillStyle = fill; g.fillText(s, 0, 0); g.restore();
}
function rr(g, x, y, w, h, r) { g.beginPath(); g.roundRect(x, y, w, h, r); }
function alpha(hex, a) { const c = new THREE.Color(hex); return `rgba(${Math.round(c.r ** (1 / 2.2) * 255)},${Math.round(c.g ** (1 / 2.2) * 255)},${Math.round(c.b ** (1 / 2.2) * 255)},${a})`; }

/** 从屋檐往下淌的一圈“奶油刘海” */
function drips(g, k, yE, PANEL, WD) {
  const list = [], [fx, fw] = PANEL.F, [bx, bw] = PANEL.B, [lx, lw] = PANEL.L, [rx, rw] = PANEL.R;
  const put = (x0, w, arr) => arr.forEach(([t, wd, len]) => list.push([x0 + t * w, wd, len]));
  put(fx, fw, [[0.025, 32, 150], [0.13, 24, 40], [0.27, 28, 14], [0.42, 27, 66], [0.55, 30, 104], [0.72, 28, 16], [0.87, 25, 48], [0.975, 32, 172]]);
  put(rx, rw, [[0.17, 30, 78], [0.36, 36, 132], [0.55, 26, 56], [0.73, 34, 104], [0.9, 26, 60]]);
  put(bx, bw, [[0.02, 32, 120], [0.13, 28, 64], [0.27, 34, 34], [0.44, 28, 54], [0.6, 30, 26], [0.76, 30, 60], [0.9, 32, 110]]);
  put(lx, lw, [[0.03, 30, 92], [0.2, 34, 120], [0.39, 27, 58], [0.57, 36, 142], [0.78, 28, 70], [0.93, 26, 100]]);
  const h = (x) => {
    let m = 0, f = 0;
    for (const [c, w, l] of list) {
      let d = Math.abs(x - c); d = Math.min(d, WD - d) / w; if (d < 1) m = Math.max(m, l * Math.sqrt(1 - d ** 3.2));
      f = Math.max(f, l * 0.32 * Math.exp(-(d * d) / 1.5));
    }
    return yE + 14 + Math.max(m, f);
  };
  const trace = (dy) => { g.beginPath(); g.moveTo(0, 0); for (let x = 0; x <= WD; x += 2) g.lineTo(x, h(x) + dy); g.lineTo(WD, 0); g.closePath(); };
  trace(9); g.fillStyle = alpha(k.deep, 0.22); g.fill();
  trace(0); g.fillStyle = k.roof; g.fill();
  g.lineCap = 'round'; g.strokeStyle = 'rgba(255,255,255,.42)'; g.lineWidth = 7; // 塑料高光
  for (const [c, w, l] of list) if (l > 48) { g.beginPath(); g.moveTo(c - w * 0.42, yE + 16 + l * 0.42); g.lineTo(c - w * 0.42, yE + 16 + l * 0.66); g.stroke(); }
}

const PATTERN = {
  plain(g, k, WD, TD, r) { // 奶牛斑，但是蓝的
    g.fillStyle = alpha(k.roof, 0.13);
    for (let i = 0; i < 16; i++) { const x = r() * WD, y = TD - 440 + r() * 420; g.beginPath(); for (let a = 0; a < 6.3; a += 0.3) { const q = 34 + 24 * Math.sin(a * 2 + i) + 10 * Math.sin(a * 3 + i * 2); g.lineTo(x + Math.cos(a) * q * 1.25, y + Math.sin(a) * q); } g.closePath(); g.fill(); }
  },
  berry(g, k, WD, TD, r) { // 草莓籽
    g.fillStyle = alpha(k.light, 0.85);
    for (let y = TD - 640, j = 0; y < TD; y += 52, j++) for (let x = (j % 2) * 40; x < WD; x += 80) { g.save(); g.translate(x + r() * 8, y + r() * 8); g.rotate(r() - 0.5); g.beginPath(); g.ellipse(0, 0, 5, 10, 0, 0, 7); g.fill(); g.restore(); }
  },
  choco(g, k, WD, TD) { // 巧克力格
    const s = WD / 20; g.lineWidth = 7;
    for (let x = 0; x < WD; x += s) for (let y = TD - 720; y < TD; y += s) { g.strokeStyle = alpha(k.deep, 0.17); rr(g, x + 7, y + 7, s - 14, s - 14, 14); g.stroke(); g.strokeStyle = 'rgba(255,235,210,.10)'; rr(g, x + 13, y + 13, s - 26, s - 26, 10); g.stroke(); }
  },
  matcha(g, k, WD, TD) { // 一圈圈茶纹
    g.strokeStyle = alpha(k.roof, 0.15); g.lineWidth = 7;
    for (let y = TD - 640, j = 0; y < TD + 40; y += 64, j++) for (let x = (j % 2) * 64; x < WD + 64; x += 128) for (const q of [54, 37, 20]) { g.beginPath(); g.arc(x, y, q, Math.PI, 0); g.stroke(); }
  },
};

function drawBody(id) {
  const k = KIND[id], G = SHAPE[id], f = FLAVORS.find(q => q.id === id), c = canvas(TW, TH), g = c.getContext('2d'), sc = G.px / U;
  let sd = id.length * 7919 + id.charCodeAt(0); const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  g.scale(sc, sc); const TD = TB / sc, WD = G.per * U, cy = (v) => TD - v * U, PL = 2 * G.D * U, PF = 2 * G.W * U;
  // 四个面的横向范围（从外面看左→右）：左侧面 L、正面 F、右侧面 R、背面 B
  const L = [0, PL], F = [PL, PF], R = [PL + PF, PL], B = [2 * PL + PF, PF], mid = (p) => p[0] + p[1] / 2;
  g.fillStyle = k.body; g.fillRect(0, 0, TW / sc, TH / sc); PATTERN[id](g, k, WD, TD, rnd);
  const yE = cy(G.vE), yBelt = cy(G.belt - Y0), waves = Math.round(G.per * 3.2);
  g.fillStyle = k.roof; g.beginPath(); g.moveTo(0, TD + 10); for (let x = 0; x <= WD + 8; x += 8) g.lineTo(x, yBelt + 36 + Math.sin(x / WD * Math.PI * 2 * waves) * 9); g.lineTo(WD, TD + 10); g.fill();
  drips(g, k, yE, { L, F, R, B }, WD);
  // 封口压纹 + 日期条
  for (const [p, vR, s] of [[F, G.vF, '保质期：' + k.keep], [B, G.vB, '别撕！会疼！'], [L, G.vB, ''], [R, G.vB, '']]) {
    const yR = cy(vR), yT = cy(vR + G.fin), hF = yR - yT; g.fillStyle = alpha(k.deep, 0.35); g.fillRect(p[0], yR - 5, p[1], 9);
    g.strokeStyle = 'rgba(255,255,255,.16)'; g.lineWidth = 4; for (let x = p[0] + 6; x < p[0] + p[1]; x += 16) { g.beginPath(); g.moveTo(x, yT + 10); g.lineTo(x, yR - 10); g.stroke(); }
    if (s && G.top !== 'flat') { const h = Math.min(54, hF * 0.72), y = (yR + yT) / 2 + 3; rr(g, mid(p) - 170, y - h / 2, 340, h, 14); g.fillStyle = k.light; g.fill(); text(g, s, mid(p), y + 2, h * 0.68, k.deep, { max: 310 }); }
  }
  // 顶的正面：大名。斜顶盒上半截留给旋盖
  { const len = (G.vF - G.vE) * U, y = G.top === 'slant' ? yE - 150 : yE - len / 2, z = Math.min(1, len / 285), small = G.top === 'slant' ? 0.86 : 1;
    g.save(); g.translate(mid(F), y); g.scale(z * small, z * small);
    text(g, k.big.join(''), 0, -26, k.big.length > 2 ? 152 : 178, k.light, { rot: -0.045, stroke: k.deep, sw: 30, max: PF / z / small - 50, fat: 0.07 });
    rr(g, -128, 70, 256, 54, 27); g.fillStyle = k.light; g.fill(); text(g, f.flavor, 0, 98, 38, k.deep, { max: 230 }); g.restore(); }
  // 顶的背面：队友天天看到的一句话
  text(g, k.roofBack, mid(B), yE - (G.vB - G.vE) * U / 2, 86, k.light, { stroke: k.deep, sw: 22, max: PF - 116, fat: 0.06, rot: 0.03 });
  if (G.top !== 'flat') for (const p of [L, R]) { g.save(); g.translate(mid(p) + (G.top === 'slant' ? (p === L ? -70 : 70) : 0), yE - 62); g.lineJoin = 'round'; g.beginPath(); g.moveTo(0, -48); g.lineTo(54, 40); g.lineTo(-54, 40); g.closePath(); g.lineWidth = 16; g.strokeStyle = g.fillStyle = '#ffd23f'; g.stroke(); g.fill(); text(g, '奶', 0, 11, 56, INK); g.restore(); }

  // 背面大包装：按这一面的可用高度整体缩放
  const area = yBelt - yE, zB = Math.min(area / 371, PF / 562 * 1.12), at = (p, dy, z, fn) => { g.save(); g.translate(mid(p), yE + area * dy); g.scale(z, z); fn(); g.restore(); };
  at(B, 0.45, zB, () => { const n = k.big.length;
    g.fillStyle = k.light; g.beginPath(); for (let a = 0; a <= 6.2832; a += 0.02) { const q = 1 + 0.10 * Math.pow(Math.abs(Math.sin(a * 5.5 + 0.4)), 0.6) + 0.05 * Math.sin(a * 3); g.lineTo(Math.cos(a) * 226 * q, Math.sin(a) * 104 * q); } g.closePath();
    g.shadowColor = alpha(k.deep, 0.35); g.shadowOffsetY = 9; g.fill(); g.shadowColor = 'transparent';
    for (const [dx, dy, q] of [[-226, 92, 15], [230, 78, 19], [240, -74, 12], [-240, -66, 11]]) { g.beginPath(); g.arc(dx, dy, q, 0, 7); g.fill(); }
    text(g, k.big.join(''), 0, 2, n > 2 ? 168 : 200, k.roof, { rot: -0.04, max: 400, stroke: k.deep, sw: 13, fat: 0.07 });
    text(g, k.slogan, -24, 146, 44, k.deep, { max: 360, stroke: k.light, sw: 15 });
    g.save(); g.translate(192, 120); g.rotate(0.2); g.beginPath(); for (let i = 0; i <= 36; i++) { const a = i / 36 * 6.2832, q = i % 2 ? 64 : 73; g.lineTo(Math.cos(a) * q, Math.sin(a) * q); } g.fillStyle = '#ffd23f'; g.shadowColor = alpha(k.deep, 0.4); g.shadowOffsetY = 6; g.fill(); g.shadowColor = 'transparent';
    text(g, k.badge[0], 0, -35, 25, INK, { max: 92 }); text(g, k.badge[1], 0, 1, 47, '#d42a2a', { max: 104, fat: 0.08 }); text(g, k.badge[2], 0, 37, 25, INK, { max: 92 }); g.restore(); });
  const low = (p, s) => text(g, s, mid(p), (yBelt + 40 + TD) / 2 + 8, 42, k.light, { max: p[1] - 90 });
  low(F, '净含量：就这么点'); low(B, '再拽咬人'); low(L, '轻拿轻放 不放也行'); low(R, '朝上 ↑（大概）');
  // 右侧面：营养成分表；左侧面：配料表 + 条码
  const zS = Math.min(area / 371, PL / 461) * 1.06, w = 369, x = -w / 2;
  at(R, 0.62, zS, () => { const y = -98, h = 196; rr(g, x, y, w, h, 14); g.fillStyle = k.light; g.fill(); g.strokeStyle = k.deep; g.lineWidth = 6; g.stroke();
    rr(g, x, y, w, 46, [14, 14, 0, 0]); g.fillStyle = k.deep; g.fill(); text(g, '营养成分表（仅供娱乐）', 0, y + 25, 30, k.light, { max: w - 24 });
    k.table.forEach((t, i) => { const q = y + 66 + i * 36; text(g, t[0], x + 16, q, 27, k.deep, { align: 'left' }); text(g, t[1], x + w * 0.56, q, 25, k.deep, { max: w * 0.4 }); text(g, t[2], x + w - 14, q, 28, '#c92a3a', { align: 'right' }); if (i < 3) { g.fillStyle = alpha(k.deep, 0.35); g.fillRect(x + 12, q + 17, w - 24, 2.5); } }); });
  at(L, 0.62, zS, () => { const y = -102; rr(g, x, y, w, 204, 14); g.fillStyle = k.light; g.fill();
    text(g, '配料表', x + 16, y + 28, 34, id === 'choco' ? '#8a4a20' : k.roof, { align: 'left' });
    k.list.forEach((s, i) => text(g, s, x + 16, y + 66 + i * 32, 27, k.deep, { align: 'left', max: w - 30 }));
    text(g, '过敏提示：' + k.warn, x + 16, y + 132, 24, '#c92a3a', { align: 'left', max: w - 30 });
    let bx = x + 16; g.fillStyle = INK; while (bx < x + w - 128) { const q = 2 + Math.floor(rnd() * 4) * 2; g.fillRect(bx, y + 152, q, 40); bx += q + 3 + Math.floor(rnd() * 3) * 2; }
    text(g, '一提奶', x + w - 14, y + 173, 30, k.deep, { align: 'right' }); });
  g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#fff'; g.fillRect(0, TB + 16, TW, TH);
  return c;
}

/* 嘴：2×5 格，每格 512×204（含腮红） */
const MOUTHS = ['calm', 'grit', 'scream', 'dead', 'smug', 'cry', 'dizzy', 'laugh', 'ko', 'oh'];
const MCW = 512, MCH = 204.8;
function drawMouths(blush) {
  const c = canvas(1024, 1024), g = c.getContext('2d'); g.lineCap = g.lineJoin = 'round';
  const line = (w, fn, col = INK) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); fn(); g.stroke(); };
  const cheeks = (a, dx = 196, y = 66, s = 1) => { for (const q of [-1, 1]) { g.fillStyle = alpha(blush, a); g.beginPath(); g.ellipse(q * dx, y, 42 * s, 25 * s, 0, 0, 7); g.fill(); g.strokeStyle = alpha(blush, Math.min(1, a + 0.35)); g.lineWidth = 6; for (const i of [-1, 0, 1]) { g.beginPath(); g.moveTo(q * dx + i * 17 + 5, y - 10 * s); g.lineTo(q * dx + i * 17 - 5, y + 10 * s); g.stroke(); } } };
  // 张开的嘴：path 画轮廓，里面依次填口腔、舌头、上牙
  const open = (path, tongue, teeth) => { g.save(); path(); g.fillStyle = '#5a1220'; g.fill(); g.clip(); if (tongue) { g.fillStyle = '#ff7286'; tongue(); g.fill(); g.strokeStyle = '#d9455e'; g.lineWidth = 6; g.beginPath(); g.moveTo(0, 210); g.lineTo(0, 158); g.stroke(); } if (teeth) { g.fillStyle = '#fffdf4'; teeth(); } g.restore(); path(); g.strokeStyle = INK; g.lineWidth = 13; g.stroke(); };
  const D_ = {
    calm() { cheeks(0.34, 208, 84); open(() => { g.beginPath(); g.moveTo(-40, 82); g.quadraticCurveTo(2, 72, 44, 84); g.quadraticCurveTo(48, 122, 8, 124); g.quadraticCurveTo(-38, 124, -40, 82); g.closePath(); }, null, () => { rr(g, -14, 70, 28, 34, [0, 0, 8, 8]); g.fill(); }); line(8, () => { g.moveTo(-16, 148); g.quadraticCurveTo(4, 153, 22, 147); }, alpha(INK, 0.45)); },
    grit() { cheeks(0.6, 200, 60); const p = () => { g.beginPath(); g.moveTo(-98, 62); g.quadraticCurveTo(-50, 34, 0, 48); g.quadraticCurveTo(52, 32, 100, 58); g.quadraticCurveTo(116, 100, 94, 136); g.quadraticCurveTo(40, 156, 0, 140); g.quadraticCurveTo(-52, 158, -96, 134); g.quadraticCurveTo(-116, 100, -98, 62); };
      p(); g.fillStyle = '#fffdf4'; g.fill(); g.save(); p(); g.clip(); line(8, () => { g.moveTo(-120, 98); for (let i = -5; i <= 5; i++) g.lineTo(i * 22, 96 + (i % 2 ? 7 : -5)); }); line(7, () => { for (const x of [-66, -33, 0, 33, 66]) { g.moveTo(x, 30); g.lineTo(x + 3, 170); } }); g.restore(); p(); g.strokeStyle = INK; g.lineWidth = 13; g.stroke(); },
    scream() { open(() => { g.beginPath(); g.moveTo(-84, 40); g.bezierCurveTo(-50, 12, 50, 12, 84, 40); g.bezierCurveTo(108, 86, 70, 112, 92, 150); g.bezierCurveTo(74, 196, -74, 196, -92, 150); g.bezierCurveTo(-70, 112, -108, 86, -84, 40); g.closePath(); }, () => { g.beginPath(); g.ellipse(0, 182, 60, 46, 0, 0, 7); }, () => { rr(g, -58, 14, 116, 34, 9); g.fill(); }); },
    dead() { cheeks(0.2); line(14, () => { g.moveTo(-86, 92); g.quadraticCurveTo(0, 84, 88, 95); }); line(11, () => { g.moveTo(-96, 84); g.lineTo(-84, 102); g.moveTo(98, 86); g.lineTo(86, 104); });
      g.fillStyle = '#e9f7ff'; g.strokeStyle = '#7fb9dc'; g.lineWidth = 6; g.beginPath(); g.moveTo(52, 98); g.lineTo(52, 142); g.quadraticCurveTo(52, 164, 64, 164); g.quadraticCurveTo(76, 164, 76, 142); g.lineTo(74, 99); g.closePath(); g.fill(); g.stroke(); line(14, () => { g.moveTo(40, 91); g.lineTo(88, 95); }); },
    smug() { cheeks(0.62, 200, 58); open(() => { g.beginPath(); g.moveTo(-86, 70); g.quadraticCurveTo(10, 98, 112, 26); g.quadraticCurveTo(118, 126, 26, 138); g.quadraticCurveTo(-52, 140, -86, 70); g.closePath(); }, null, () => { g.fillRect(-120, 0, 260, 200); }); g.save(); line(7, () => { g.moveTo(-60, 106); g.quadraticCurveTo(30, 122, 104, 80); for (const x of [-34, -4, 26, 56, 84]) { g.moveTo(x, 84 - Math.max(0, x) * 0.28); g.lineTo(x - 3, 136 - Math.max(0, x - 40) * 0.5); } }); g.restore(); line(12, () => { g.moveTo(98, 14); g.quadraticCurveTo(116, 20, 126, 38); g.moveTo(-98, 58); g.lineTo(-80, 80); }); },
    cry() { cheeks(0.6, 200, 64); open(() => { g.beginPath(); g.moveTo(-88, 126); g.bezierCurveTo(-72, 30, 72, 30, 88, 126); g.bezierCurveTo(60, 108, 36, 140, 0, 122); g.bezierCurveTo(-36, 140, -60, 108, -88, 126); g.closePath(); }, () => { g.beginPath(); g.ellipse(0, 124, 46, 26, 0, 0, 7); }); line(10, () => { g.moveTo(-34, 160); g.quadraticCurveTo(0, 146, 34, 160); }); },
    dizzy() { cheeks(0.35); g.fillStyle = '#ff7286'; g.strokeStyle = INK; g.lineWidth = 11; rr(g, 22, 92, 56, 78, [4, 4, 28, 28]); g.fill(); g.stroke(); line(6, () => { g.moveTo(50, 104); g.lineTo(50, 140); }, '#d9455e'); line(14, () => { g.moveTo(-98, 92); for (let x = -98; x <= 98; x += 4) g.lineTo(x, 88 + Math.sin(x * 0.095) * 15); }); },
    laugh() { cheeks(0.72, 206, 56, 1.1); open(() => { g.beginPath(); g.moveTo(-116, 34); g.quadraticCurveTo(0, 62, 116, 34); g.bezierCurveTo(118, 150, 66, 192, 0, 192); g.bezierCurveTo(-66, 192, -118, 150, -116, 34); g.closePath(); }, () => { g.beginPath(); g.ellipse(0, 184, 66, 48, 0, 0, 7); }, () => { rr(g, -22, 30, 40, 48, [0, 0, 10, 10]); g.fill(); g.strokeStyle = INK; g.lineWidth = 6; g.stroke(); }); },
    ko() { cheeks(0.3); g.fillStyle = '#ff7286'; g.strokeStyle = INK; g.lineWidth = 11; g.beginPath(); g.moveTo(-8, 78); g.lineTo(-2, 142); g.quadraticCurveTo(6, 186, 44, 176); g.quadraticCurveTo(76, 162, 58, 78); g.closePath(); g.fill(); g.stroke(); line(6, () => { g.moveTo(26, 92); g.lineTo(32, 146); }, '#d9455e'); line(14, () => { g.moveTo(-76, 66); g.quadraticCurveTo(0, 92, 82, 68); }); },
    oh() { cheeks(0.4); open(() => { g.beginPath(); g.ellipse(0, 96, 27, 33, 0, 0, 7); }); },
  };
  MOUTHS.forEach((m, i) => { const x = (i % 2) * MCW, y = Math.floor(i / 2) * MCH; g.save(); g.beginPath(); g.rect(x + 2, y + 2, MCW - 4, MCH - 4); g.clip(); g.translate(x + MCW / 2, y); D_[m](); g.restore(); });
  return c;
}

/* 眼睛：1×5 格贴在眼球正面。0 眼白 1 蚊香 2 '>' 3 ✕ 4 '^' */
const EYES = { ball: 0, spiral: 1, squeeze: 2, cross: 3, happy: 4 };
function drawEyes() {
  const n = 5, s = 256, c = canvas(s * n, s), g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, s * n, s); g.lineCap = g.lineJoin = 'round'; g.strokeStyle = INK;
  const at = (i, w, fn) => { g.save(); g.translate(i * s + s / 2, s / 2); g.lineWidth = w; g.beginPath(); fn(); g.stroke(); g.restore(); };
  at(1, 17, () => { for (let a = 0; a < 6.2832 * 2.6; a += 0.1) { const q = 5 + a * 5.7; g.lineTo(Math.cos(a) * q, Math.sin(a) * q); } });
  at(2, 34, () => { g.moveTo(-52, -52); g.lineTo(48, 2); g.lineTo(-52, 54); });
  at(3, 32, () => { g.moveTo(-46, -46); g.lineTo(46, 46); g.moveTo(46, -46); g.lineTo(-46, 46); });
  at(4, 34, () => { g.moveTo(-66, 34); g.quadraticCurveTo(0, -72, 66, 34); });
  return c;
}
function toTex(c, aniso = 8) { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso; return t; }

/* ================= 变形：盒身是软的 ================= */
const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), smooth = (u) => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); };
const NM = 6; // 变形方向：0 左右弯 1 前后弯 2 胀包 3 拧 4 奶往左右晃 5 奶往前后晃
/** 常态点 (x,y,z) 在各变形方向上的单位位移，写进 out[NM*3]。棱角处位移小，所以鼓成球也看得出盒子的棱 */
function deltas(G, x, y, z, out) {
  const h = Math.max(0, y - Y0), s = h / (G.YF - Y0), e = Math.sin(Math.PI * clamp(h / (G.YR + 0.05 - Y0), 0, 1)), [hz, zc] = G.sec(y);
  const nx = clamp(Math.abs(x) / G.W, 0, 1), lz = z - zc, nz = clamp(Math.abs(lz) / hz, 0, 1), sx = Math.sign(x), sz = Math.sign(lz), low = Math.sin(Math.PI * clamp(h / (G.YE - Y0), 0, 1)) ** 0.8;
  const fx = nx ** 3 * (1 - 0.8 * nz * nz), fz = nz ** 3 * (1 - 0.8 * nx * nx), up = clamp((y - G.YE) / 0.06, 0, 1);
  out[0] = h * h; out[1] = 0; out[2] = 0;
  out[3] = 0; out[4] = 0; out[5] = h * h;
  out[6] = sx * fx * e * 0.8; out[7] = up * 0.75 * (1 - nx * nx) * (1 - clamp(z / G.D, -1, 1) ** 2); out[8] = sz * fz * e;
  out[9] = z * s; out[10] = 0; out[11] = -x * s;
  out[12] = fx * low; out[13] = 0; out[14] = 0;
  out[15] = 0; out[16] = 0; out[17] = fz * low;
  return out;
}
const dA = new Float32Array(NM * 3), dB = new Float32Array(NM * 3), v3 = new THREE.Vector3(), m3 = new THREE.Matrix3();
const o0 = new Float32Array(NM * 3), oD = [0, 1, 2].map(() => new Float32Array(NM * 3));
/** 第 7 个变形（只有盒身有）：掀盖时舌头翻过盒沿搭到脸上 */
function addTongue(geo, G, from, to) {
  const { D, YE } = G, p = geo.attributes.position, n = p.count, T = new Float32Array(n * 3), TN = new Float32Array(n * 3), tg = geo.clone(), q = tg.attributes.position; let lo = 9, hi = -9, ym = 0;
  for (let i = from; i < to; i++) { lo = Math.min(lo, p.getZ(i)); hi = Math.max(hi, p.getZ(i)); ym += p.getY(i) / (to - from); }
  for (let i = from; i < to; i++) {
    const u = (p.getZ(i) - lo) / (hi - lo), a = Math.max(0, (u - 0.5) / 0.5) * 2.5, th = (p.getY(i) - ym) * 0.42, r = 0.045, down = Math.max(0, a - 1.35) * 0.115, b = Math.min(a, 1.5);
    q.setXYZ(i, p.getX(i) * (1 + 0.12 * Math.min(1, a)), YE + 0.022 - (1 - Math.cos(b)) * r - down + th * Math.cos(b), (u < 0.5 ? lo + (D - 0.02 - lo) * u * 2 : D - 0.02) + Math.sin(b) * r + th * Math.sin(b) + 0.004);
    // 胀包时舌头要跟着盒沿往外走
    deltas(G, p.getX(i), YE - 0.002, D, dB); const k = Math.min(1, u * 1.6); for (let m = 0; m < NM; m++) for (let c = 0; c < 3; c++) geo.morphAttributes.position[m].array[i * 3 + c] = dB[m * 3 + c] * (c === 2 ? k : 1);
  }
  tg.computeVertexNormals(); const a = geo.attributes.normal, b = tg.attributes.normal;
  for (let i = from; i < to; i++) { T[i * 3] = q.getX(i) - p.getX(i); T[i * 3 + 1] = q.getY(i) - p.getY(i); T[i * 3 + 2] = q.getZ(i) - p.getZ(i); TN[i * 3] = b.getX(i) - a.getX(i); TN[i * 3 + 1] = b.getY(i) - a.getY(i); TN[i * 3 + 2] = b.getZ(i) - a.getZ(i); }
  geo.morphAttributes.position.push(new THREE.BufferAttribute(T, 3)); geo.morphAttributes.normal.push(new THREE.BufferAttribute(TN, 3)); return geo;
}
function hardMove(G, a, x, y, z, nr, i, P, N, base, pivot) {
  const H = 0.02, q = (m, r, c) => (oD[c][m * 3 + r] - o0[m * 3 + r]) / H; deltas(G, a[0], a[1], a[2], o0); for (let c = 0; c < 3; c++) deltas(G, a[0] - (c === 0 ? H : 0), a[1] - (c === 1 ? H : 0), a[2] - (c === 2 ? H : 0), oD[c]);
  const rx = x - a[0], ry = y - a[1], rz = z - a[2], nx = nr.getX(i), ny = nr.getY(i), nz = nr.getZ(i);
  for (let m = 0; m < NM; m++) { // 反对称部分 = 小角度旋转（上面用的是反向差分，所以取负）
    const wx = -(q(m, 2, 1) - q(m, 1, 2)) / 2, wy = -(q(m, 0, 2) - q(m, 2, 0)) / 2, wz = -(q(m, 1, 0) - q(m, 0, 1)) / 2, k = m === 2 ? 0 : 1, b = m * 3, j = i * 3;
    P[m][j] = o0[b] + k * (wy * rz - wz * ry) - (pivot ? base[b] : 0); P[m][j + 1] = o0[b + 1] + k * (wz * rx - wx * rz) - (pivot ? base[b + 1] : 0); P[m][j + 2] = o0[b + 2] + k * (wx * ry - wy * rx) - (pivot ? base[b + 2] : 0);
    N[m][j] = k * (wy * nz - wz * ny); N[m][j + 1] = k * (wz * nx - wx * nz); N[m][j + 2] = k * (wx * ny - wy * nx);
  }
}
/** 给几何加变形目标（位置+法线，法线用雅可比的逆转置）。geo 坐标 = 盒子坐标 - pivot */
function addMorphs(geo, G, pv = [0, 0, 0], rigid = []) {
  const p = geo.attributes.position, nr = geo.attributes.normal, n = p.count, P = [], N = [], base = deltas(G, ...pv, new Float32Array(NM * 3)).slice(), pivot = pv.some(v => v);
  for (let m = 0; m < NM; m++) { P.push(new Float32Array(n * 3)); N.push(new Float32Array(n * 3)); }
  const K = 0.14, H = 0.004, J = new Float32Array(NM * 9);
  for (let i = 0; i < n; i++) {
    const rg = rigid.find(r => i >= r.from && i < r.to); // 挂件是硬的：只跟着挂点平移和转动，不变形
    if (rg) { hardMove(G, rg.at, p.getX(i) + pv[0], p.getY(i) + pv[1], p.getZ(i) + pv[2], nr, i, P, N, base, pivot); continue; }
    const x = p.getX(i) + pv[0], y = p.getY(i) + pv[1], z = p.getZ(i) + pv[2]; deltas(G, x, y, z, dA); for (let m = 0; m < NM; m++) for (let a = 0; a < 3; a++) P[m][i * 3 + a] = dA[m * 3 + a] - (pivot ? base[m * 3 + a] : 0);
    for (let c = 0; c < 3; c++) { deltas(G, x + (c === 0 ? H : 0), y + (c === 1 ? H : 0), z + (c === 2 ? H : 0), dB); for (let m = 0; m < NM; m++) for (let r = 0; r < 3; r++) J[m * 9 + r * 3 + c] = clamp((dB[m * 3 + r] - dA[m * 3 + r]) / H, -6, 6); }
    const ox = nr.getX(i), oy = nr.getY(i), oz = nr.getZ(i);
    for (let m = 0; m < NM; m++) { const j = m * 9; m3.set(1 + K * J[j], K * J[j + 1], K * J[j + 2], K * J[j + 3], 1 + K * J[j + 4], K * J[j + 5], K * J[j + 6], K * J[j + 7], 1 + K * J[j + 8]).invert().transpose(); v3.set(ox, oy, oz).applyMatrix3(m3).normalize(); N[m][i * 3] = (v3.x - ox) / K; N[m][i * 3 + 1] = (v3.y - oy) / K; N[m][i * 3 + 2] = (v3.z - oz) / K; }
  }
  geo.morphAttributes.position = P.map(a => new THREE.BufferAttribute(a, 3)); geo.morphAttributes.normal = N.map(a => new THREE.BufferAttribute(a, 3)); geo.morphTargetsRelative = true;
  return geo;
}

/* ================= 几何 ================= */
const col = new THREE.Color();
/** 统一成 position/normal/uv/color + index；没花纹的零件 uv 指向白条，颜色走顶点色 */
function paint(geo, hex, shade) {
  const n = geo.attributes.position.count, c = new Float32Array(n * 3), p = geo.attributes.position; col.set(hex);
  for (let i = 0; i < n; i++) { const k = shade ? shade(p.getX(i), p.getY(i), p.getZ(i)) : 1; c[i * 3] = col.r * k; c[i * 3 + 1] = col.g * k; c[i * 3 + 2] = col.b * k; }
  const uv = new Float32Array(n * 2); for (let i = 0; i < n; i++) { uv[i * 2] = WHITE_UV[0]; uv[i * 2 + 1] = WHITE_UV[1]; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', geo.attributes.position); g.setAttribute('normal', geo.attributes.normal);
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  g.setIndex(geo.index || [...Array(n).keys()]);
  return g;
}
const move = (g, x, y, z) => g.translate(x, y, z);

/** 圆角矩形截面放样。rings: [y, 半宽, 半深, 圆角, 侧面内折, 正面v(米), 背面v, 中心z, 明暗]；flip=朝里的面 */
function loft(G, rings, flip = false, nF = 10, nC = 4) {
  const tpl = [], pl = [2 * G.D, 2 * G.W, 2 * G.D, 2 * G.W], r0 = 0.06; let u0 = 0;
  for (let k = 0; k < 4; k++) {
    for (let i = 0; i <= nF; i++) tpl.push([k, -1 + 2 * i / nF, 0, u0 + r0 + (pl[k] - 2 * r0) * i / nF]);
    for (let j = 1; j < nC; j++) tpl.push([k, 2, j / nC, u0 + pl[k] - r0 + 2 * r0 * j / nC]);
    u0 += pl[k];
  }
  tpl.push([0, -1, 0, G.per + r0]);
  const m = tpl.length, pos = [], uv = [], color = [], idx = [];
  for (const [y, hx, hz, r, pinch, vF, vB, zc = 0, sh = 1] of rings) for (const [k, t, a, u] of tpl) {
    let x, z, v; const ax = hx - r, az = hz - r;
    if (t <= 1) { if (k === 0) { x = -hx + pinch * (1 - Math.abs(t)); z = t * az; v = vB + (vF - vB) * (t + 1) / 2; } else if (k === 1) { x = t * ax; z = hz; v = vF; } else if (k === 2) { x = hx - pinch * (1 - Math.abs(t)); z = -t * az; v = vF + (vB - vF) * (t + 1) / 2; } else { x = -t * ax; z = -hz; v = vB; } }
    else { const sx = k === 1 || k === 2 ? 1 : -1, sz = k < 2 ? 1 : -1, th = Math.PI - (k + a) * Math.PI / 2; x = sx * ax + r * Math.cos(th); z = sz * az + r * Math.sin(th); v = k < 2 ? vF : vB; }
    pos.push(x, y, z + zc); uv.push(u * G.px / TW, 1 - (TB - v * G.px) / TH); color.push(sh, sh, sh);
  }
  for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < m - 1; j++) { const a = i * m + j, b = a + 1, d = a + m, c = d + 1; if (flip) idx.push(a, c, b, a, d, c); else idx.push(a, b, c, a, c, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3)); g.setIndex(idx); g.computeVertexNormals();
  const N = g.attributes.normal; // 接缝法线缝合
  for (let i = 0; i < rings.length; i++) { const a = i * m, b = a + m - 1, x = N.getX(a) + N.getX(b), y = N.getY(a) + N.getY(b), z = N.getZ(a) + N.getZ(b), l = Math.hypot(x, y, z) || 1; N.setXYZ(a, x / l, y / l, z / l); N.setXYZ(b, x / l, y / l, z / l); }
  return g;
}

const GUM = '#a52a40', DEEP = '#6d1526';
/** 盒身（到屋檐为止，口是敞开的：里面是口腔、奶和舌头） */
function boxShell(G, k) {
  const { W, D, YE } = G, R = [], b = (y) => 0.8 + 0.2 * clamp((y - Y0) / 0.16, 0, 1), put = (y, hx, hz, r, v, s) => R.push([y, hx, hz, r, 0, v, v, 0, s]);
  put(Y0 + 0.012, W - 0.014, D - 0.014, 0.055, 0.014, 0.76); put(Y0 + 0.042, W, D, 0.06, 0.042, 0.84);
  for (let i = 1; i <= 10; i++) { const y = Y0 + 0.042 + (YE - Y0 - 0.042) * i / 10; put(y, W, D, 0.06, y - Y0, b(y)); }
  const P = [loft(G, R), paint(loft(G, [[Y0, 0.002, 0.002, 0.001, 0, 0, 0], [Y0, W - 0.045, D - 0.045, 0.04, 0, 0, 0], [Y0 + 0.0125, W - 0.0138, D - 0.0138, 0.055, 0, 0, 0]]), k.roof, () => 0.72)], inner = (a, hex, sh) => P.push(paint(loft(G, a.map(([y, i, r]) => [y, W - i, D - i, r, 0, 0, 0, 0, 1]), true), hex, sh)); // 内壁
  P.push(paint(loft(G, [[YE, W, D, 0.06, 0, 0, 0], [YE + 0.001, W - 0.018, D - 0.018, 0.045, 0, 0, 0]]), '#ffe3e6'));
  inner([[YE - 0.13, 0.018, 0.045], [YE - 0.06, 0.018, 0.045], [YE + 0.001, 0.018, 0.045]], GUM, (x, y) => 0.55 + 0.45 * clamp((y - YE + 0.13) / 0.13, 0, 1));
  P.push(paint(loft(G, [[YE - 0.1, W - 0.016, D - 0.016, 0.045, 0, 0, 0], [YE - 0.095, 0.01, 0.01, 0.005, 0, 0, 0]]), '#fffaf0')); // 奶面
  const flat = G.top === 'flat', to = new THREE.SphereGeometry(1, 18, 10); to.scale(W * 0.5, flat ? 0.075 : 0.1, D * 0.62); to.translate(0, YE - (flat ? 0.05 : 0.036), D * 0.28); P.tongue = P.reduce((q, g) => q + g.attributes.position.count, 0); P.push(paint(to, '#ff7d90', (x, y, z) => 1 - 0.22 * Math.exp(-((x / 0.022) ** 2)))); P.tongueEnd = P.tongue + to.attributes.position.count;
  return P;
}
/** 盖子：整个盒顶，绕后屋檐往后掀。先按合上的位置建，最后减去枢轴 */
function lidShell(G) {
  const { W, D, YE, YR, YF } = G, R = [], I = [], gable = G.top === 'gable', fold = gable ? Math.min(0.21, W * 0.52) : 0, T0 = G.top === 'flat' ? 0.12 : 0.05;
  R.push([YE, W, D, 0.06, 0, G.vE, G.vE, 0, 0.97]); I.push([YE, W - 0.016, D - 0.016, 0.045, 0, 0, 0, 0]);
  let hzT = 0.042, zT = 0; const mixv = (a, b, t) => a + (b - a) * t;
  for (let i = 0; i <= 8; i++) {
    const t = T0 + (1 - T0) * i / 8, y = YE + (YR - YE) * t, [hz, zc] = G.sec(y), r = Math.min(0.058 + (0.03 - 0.058) * t, hz - 0.006); hzT = hz; zT = zc;
    const p = fold * t * (1 - 0.72 * Math.max(0, (t - 0.8) / 0.2)); R.push([y, W - 0.006 * t, hz, r, p, mixv(G.vE, G.vF, t), mixv(G.vE, G.vB, t), zc, 1]);
    if (i < 8) { const h2 = Math.max(0.016, hz - 0.018); I.push([y - 0.012, W - 0.02, h2, Math.min(0.04, h2 - 0.004), p, 0, 0, zc]); }
  }
  I.push([YR - 0.014, W - 0.03, 0.012, 0.006, 0, 0, 0, zT], [YR - 0.013, 0.01, 0.002, 0.001, 0, 0, 0, zT]); // 内壁封顶
  const fin = (y, hx, hz, r, p, d, s) => R.push([y, hx, hz, r, p, G.vF + d, G.vB + d, zT, s]), hf = Math.min(0.036, hzT), F = YF - YR;
  fin(YR + 0.01, W - 0.002, hf, 0.028, fold * 0.13, 0.012, 0.9); fin(YR + F * 0.25, W + 0.004, hf, 0.03, fold * 0.03, F * 0.25, 1); fin(YF - F * 0.35, W + 0.004, hf, 0.03, 0, F * 0.65, 1); fin(YF - 0.014, W + 0.002, hf - 0.002, 0.03, 0, F - 0.014, 1); fin(YF - 0.003, W - 0.006, hf - 0.012, 0.02, 0, F - 0.004, 1); fin(YF, W - 0.02, 0.002, 0.001, 0, F, 1);
  const P = [loft(G, R), paint(loft(G, I, true), GUM, (x, y) => 1 - 0.5 * clamp((y - YE) / (YR - YE), 0, 1))];
  P.push(paint(loft(G, [[YE, W - 0.018, D - 0.018, 0.045, 0, 0, 0], [YE - 0.001, W, D, 0.06, 0, 0, 0]]), '#ffe3e6'));
  for (const x of [-0.066, 0.066]) { const t = new THREE.CapsuleGeometry(0.056, 0.05, 4, 10); t.scale(1, 1, 0.36); P.push(paint(move(t, x, YE - 0.066, D - 0.042), '#fffdf2', (a, b) => 0.9 + 0.1 * clamp((YE - b) / 0.09, 0, 1))); } // 两颗大门牙
  return P;
}

/** 腰上缠一圈铁链 + 一把小锁 */
function chainBelt(G, parts) {
  const BELT_Y = G.belt, D = G.D, hx = G.W + 0.03, hz = G.D + 0.03, r = 0.07, sx = 2 * (hx - r), sz = 2 * (hz - r), arc = Math.PI / 2 * r, per = 2 * (sx + sz) + 4 * arc, n = Math.round(per / 0.0785 / 2) * 2, M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  const link = new THREE.TorusGeometry(0.036, 0.0135, 5, 10); link.scale(1.5, 1, 1);
  const seg = [[sx, 0], [arc, 1], [sz, 2], [arc, 3], [sx, 4], [arc, 5], [sz, 6], [arc, 7]];
  for (let i = 0; i < n; i++) {
    let s = (i + 0.5) / n * per, x, z, a, k = 0; while (s > seg[k][0]) { s -= seg[k][0]; k++; }
    const side = k >> 1, ang = side * Math.PI / 2; // 正面从 -x 走到 +x，然后右侧、背面、左侧
    const C = [[sx / 2, sz / 2], [sx / 2, -sz / 2], [-sx / 2, -sz / 2], [-sx / 2, sz / 2]];
    if (k % 2) { a = ang + s / r; const c = C[side]; x = c[0] + Math.sin(a) * r; z = c[1] + Math.cos(a) * r; }
    else { a = ang; const c = C[(side + 3) % 4]; x = c[0] + Math.sin(a) * r + Math.cos(a) * s; z = c[1] + Math.cos(a) * r - Math.sin(a) * s; }
    e.set(i % 2 ? 1.15 : -0.35, a, 0.12 * Math.sin(i * 2.4), 'YXZ'); q.setFromEuler(e); M.compose(new THREE.Vector3(x, BELT_Y + 0.008 * Math.sin(i * 1.7), z), q, new THREE.Vector3(1, 1, 1));
    parts.push(paint(link.clone().applyMatrix4(M), i % 2 ? '#a9b4c2' : '#c3ccd8'));
  }
  // 锁
  const z = D + 0.078, y = BELT_Y - 0.052;
  const body = new THREE.CapsuleGeometry(0.03, 0.062, 4, 10); body.rotateZ(Math.PI / 2); body.scale(1, 1.42, 0.86); parts.push(paint(move(body, 0, y, z), '#f6b73c', (a, b) => 0.86 + 0.14 * clamp((b - y) / 0.05, 0, 1)));
  const sh = new THREE.TorusGeometry(0.031, 0.0095, 6, 12, Math.PI); sh.scale(1, 1.25, 1); parts.push(paint(move(sh, 0, y + 0.032, z), '#d5dde6'));
  const kh = new THREE.CircleGeometry(0.0105, 12); parts.push(paint(move(kh, 0, y + 0.007, z + 0.0275), '#4a2a10')); parts.push(paint(move(new THREE.PlaneGeometry(0.0085, 0.024), 0, y - 0.008, z + 0.0275), '#4a2a10'));
}

/** 盒顶配件：远看剪影就能分清是谁 */
const HAT = {
  plain(P) { // 弯吸管
    P.at = [0.18, 1.36, 0];
    const path = new THREE.CatmullRomCurve3([[0.18, 1.3, 0], [0.18, 1.47, 0], [0.186, 1.53, 0], [0.23, 1.562, 0.004], [0.37, 1.59, 0.01]].map(v => new THREE.Vector3(...v)), false, 'centripetal');
    const g = new THREE.TubeGeometry(path, 26, 0.031, 10); const p = g.attributes.uv; const pt = paint(g, '#ffffff'), c = pt.attributes.color;
    for (let i = 0; i < c.count; i++) if (((p.getX(i) * 9 + p.getY(i)) % 1) < 0.45) { col.set('#ff5a5f'); c.setXYZ(i, col.r, col.g, col.b); }
    P.push(pt); const rim = new THREE.TorusGeometry(0.0285, 0.008, 6, 12); rim.rotateY(Math.PI / 2); rim.rotateZ(0.19); P.push(paint(move(rim, 0.37, 1.59, 0.01), '#ffd9da')); const hole = new THREE.CircleGeometry(0.028, 12); hole.rotateY(Math.PI / 2); hole.rotateZ(0.19); P.push(paint(move(hole, 0.371, 1.59, 0.01), '#7a2b30'));
  },
  berry(P) { // 一颗比脑子大的草莓
    P.at = [0.14, 1.12, 0];
    const r = 0.145, g = new THREE.SphereGeometry(r, 20, 16), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i) / r, k = y < 0 ? 1 - 0.42 * y * y : 1; p.setXYZ(i, p.getX(i) * k, p.getY(i) * (y < 0 ? 1.12 : 0.8), p.getZ(i) * k); } g.computeVertexNormals();
    const T = (q) => { q.rotateZ(-0.3); return move(q, 0.14, 1.255, 0); }; P.push(paint(T(g), '#f0203c', (x, y) => 0.8 + 0.2 * clamp((y - 1.12) / 0.15, 0, 1)));
    for (let j = 0; j < 3; j++) for (let i = 0; i < 7; i++) { const a = (i + j * 0.5) / 7 * 6.2832, y = [0.3, -0.2, -0.66][j] * r, q = [0.95, 0.965, 0.76][j] * r, s = new THREE.SphereGeometry(0.0115, 5, 4); s.scale(0.8, 1.4, 0.8); P.push(paint(T(move(s, Math.cos(a) * q, y, Math.sin(a) * q)), '#ffe08a')); }
    for (let i = 0; i < 6; i++) { const l = new THREE.ConeGeometry(0.043, 0.145, 6); l.scale(1, 1, 0.35); l.translate(0, 0.072, 0); l.rotateX(1.95); l.rotateY(i / 6 * 6.2832); P.push(paint(T(move(l, 0, 0.122, 0)), i % 2 ? '#4fb84a' : '#3da03f')); }
    P.push(paint(T(move(new THREE.CylinderGeometry(0.011, 0.016, 0.07, 6), 0, 0.15, 0)), '#3da03f'));
  },
  choco(P, G) { // 两只折角耳朵 + 一个大封口夹
    P.at = null;
    for (const s of [-1, 1]) { const sh = new THREE.Shape(); sh.moveTo(0, 0.25); sh.lineTo(0.17, 0.02); sh.quadraticCurveTo(0.19, -0.02, 0.17, -0.04); sh.lineTo(0, -0.25); sh.closePath();
      const e = new THREE.ExtrudeGeometry(sh, { depth: 0.03, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.01, bevelSegments: 2, curveSegments: 4 }); e.rotateX(-Math.PI / 2); if (s < 0) e.rotateY(Math.PI); e.rotateZ(s * -0.42); P.push(paint(move(e, s * (G.W + 0.004), G.YE + 0.03, 0), '#54301d')); const tip = new THREE.SphereGeometry(0.018, 8, 6); P.push(paint(move(tip, s * (G.W + 0.15), G.YE + 0.004, 0), '#ffd23f')); }
    P.at = [-0.14, G.YF - 0.01, 0];
    // 大木夹子：两片夹腿张开，中间一圈弹簧，斜着夹在封口上
    const T = (q) => { q.rotateY(0.75); q.rotateZ(0.16); return move(q, -0.14, 1.232, 0); };
    for (const s of [-1, 1]) { const sh = new THREE.Shape(); sh.moveTo(-0.055, 0); sh.lineTo(0.055, 0); sh.lineTo(0.05, 0.3); sh.quadraticCurveTo(0.045, 0.345, 0, 0.345); sh.quadraticCurveTo(-0.045, 0.345, -0.05, 0.3); sh.closePath();
      const b = new THREE.ExtrudeGeometry(sh, { depth: 0.03, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 2, curveSegments: 5, steps: 1 }), p = b.attributes.position; b.translate(0, 0, -0.015);
      for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setZ(i, p.getZ(i) + s * (0.045 + 0.34 * Math.max(0, y - 0.11))); } b.computeVertexNormals(); P.push(paint(T(b), s > 0 ? '#ffc53a' : '#ff9f2e', (x, y) => 0.86 + 0.14 * clamp((y - 1.2) / 0.3, 0, 1)));
      const w = new THREE.TorusGeometry(0.05, 0.009, 5, 10, Math.PI); w.scale(1.15, 0.5, 1); P.push(paint(T(move(w, 0, 0.1, s * 0.066)), '#dfe6ee')); }
    for (const x of [-0.045, -0.015, 0.015, 0.045]) { const r = new THREE.TorusGeometry(0.036, 0.0125, 6, 12); r.rotateY(Math.PI / 2); P.push(paint(T(move(r, x, 0.11, 0)), '#c3ccd8')); }
  },
  matcha(P, G) { // 斜面上一个旋盖，脊上插着茶筅
    const a = Math.atan2(G.YR - G.YE, 2 * G.D - 0.07), t = 0.66, z = G.D + (0.07 - 2 * G.D) * t, y = G.YE + (G.YR - G.YE) * t, C = (q) => { q.rotateX(Math.PI / 2 - a); q.rotateX(-Math.PI / 2 + 2 * a); return move(q, 0, y, z); }; P.at = [0, y, z];
    P.push(paint(C(move(new THREE.CylinderGeometry(0.105, 0.112, 0.03, 20), 0, 0.012, 0)), '#fbfbe6'));
    const cap = new THREE.CylinderGeometry(0.086, 0.092, 0.075, 40, 1), p = cap.attributes.position; for (let i = 0; i < p.count; i++) { const r = Math.hypot(p.getX(i), p.getZ(i)); if (r > 0.05) { const k = i % 2 ? 1 : 0.94; p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); } } cap.computeVertexNormals(); P.push(paint(C(move(cap, 0, 0.062, 0)), '#ff9a3d')); const top = new THREE.SphereGeometry(0.082, 18, 6, 0, 6.2832, 0, 1.5708); top.scale(1, 0.2, 1); P.push(paint(C(move(top, 0, 0.098, 0)), '#ffb35c'));
    const T = (q) => { q.rotateZ(-0.12); return move(q, 0.02, G.YF - 0.015, -G.D + 0.035); }; P.at = [0.02, G.YF - 0.015, -G.D + 0.035];
    P.push(paint(T(move(new THREE.CylinderGeometry(0.036, 0.042, 0.075, 12), 0, 0.03, 0)), '#e2b872')); const ring = new THREE.TorusGeometry(0.04, 0.011, 6, 14); ring.rotateX(Math.PI / 2); P.push(paint(T(move(ring, 0, 0.068, 0)), '#8f3d2f'));
    for (let i = 0; i < 12; i++) { const c = new THREE.CatmullRomCurve3([[0.03, 0.065, 0], [0.07, 0.115, 0], [0.08, 0.165, 0], [0.05, 0.2, 0]].map(v => new THREE.Vector3(...v))); const g = new THREE.TubeGeometry(c, 6, 0.0095, 5); g.rotateY(i / 12 * 6.2832); P.push(paint(T(g), i % 2 ? '#f1d196' : '#e6c07c')); }
    P.push(paint(T(move(new THREE.SphereGeometry(0.054, 10, 8).scale(1, 0.9, 1), 0, 0.12, 0)), '#8fbe63'));
  },
};

/** 手臂：枢轴在肩膀，自然下垂朝 -Y，掌心朝 +Z。变形 0=肘弯 1=伸食指 */
function armGeo(k, side) {
  const P = [], limb = k.limb;
  const tube = new THREE.CylinderGeometry(0.05, 0.043, 0.25, 12, 8, true); P.push(paint(move(tube, 0, -0.115, 0), limb)); P.push(paint(new THREE.SphereGeometry(0.054, 12, 8), limb));
  const cuff = new THREE.TorusGeometry(0.047, 0.02, 7, 14); cuff.rotateX(Math.PI / 2); P.push(paint(move(cuff, 0, -0.226, 0), k.boot));
  const palm = new THREE.SphereGeometry(0.076, 16, 12); palm.scale(1.02, 1.1, 0.92); P.push(paint(move(palm, 0, -0.302, 0.004), '#ffffff'));
  const th = new THREE.CapsuleGeometry(0.026, 0.045, 4, 8); th.rotateZ(side * 0.95); P.push(paint(move(th, -side * 0.066, -0.275, 0.028), '#ffffff'));
  for (const x of [-0.034, 0, 0.034]) { const f = new THREE.CapsuleGeometry(0.0235, 0.03, 3, 8); P.push(paint(move(f, x, -0.36 + Math.abs(x) * 0.2, 0.012), '#ffffff')); } // 三根肉手指
  const before = P.reduce((s, g) => s + g.attributes.position.count, 0), fin = new THREE.CapsuleGeometry(0.025, 0.05, 4, 8); P.push(paint(move(fin, -side * 0.01, -0.33, 0.01), '#ffffff'));
  const g = mergeGeometries(P), p = g.attributes.position, nr = g.attributes.normal, n = p.count, e = new Float32Array(n * 3), en = new Float32Array(n * 3), f = new Float32Array(n * 3);
  const EY = -0.115;
  for (let i = 0; i < n; i++) {
    const y = p.getY(i), z = p.getZ(i), w = clamp((EY + 0.05 - y) / 0.1, 0, 1), a = -1.75 * w * w * (3 - 2 * w), c = Math.cos(a), s = Math.sin(a), dy = y - EY;
    e[i * 3 + 1] = EY + dy * c - z * s - y; e[i * 3 + 2] = dy * s + z * c - z;
    const ny = nr.getY(i), nz = nr.getZ(i); en[i * 3 + 1] = ny * c - nz * s - ny; en[i * 3 + 2] = ny * s + nz * c - nz;
    if (i >= before) f[i * 3 + 1] = -0.105;
  }
  g.morphAttributes.position = [new THREE.BufferAttribute(e, 3), new THREE.BufferAttribute(f, 3)]; g.morphAttributes.normal = [new THREE.BufferAttribute(en, 3), new THREE.BufferAttribute(new Float32Array(n * 3), 3)]; g.morphTargetsRelative = true;
  return g;
}
/** 腿：枢轴在胯，朝 -Y，长 0.27，一双大胶靴 */
function legGeo(k) {
  const P = [], sole = -0.27;
  P.push(paint(move(new THREE.CylinderGeometry(0.066, 0.062, 0.15, 12, 1, true), 0, -0.05, 0), k.limb, (x, y) => 0.82 + 0.18 * clamp(-y / 0.08, 0, 1)));
  P.push(paint(move(new THREE.CylinderGeometry(0.084, 0.082, 0.1, 14, 1, true), 0, -0.165, 0), k.boot)); const cuff = new THREE.TorusGeometry(0.078, 0.02, 7, 16); cuff.rotateX(Math.PI / 2); P.push(paint(move(cuff, 0, -0.115, 0), k.light));
  const foot = new THREE.SphereGeometry(0.1, 18, 12); foot.scale(1.06, 0.86, 1.6); move(foot, 0, -0.205, 0.05); const p = foot.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) < sole + 0.022) p.setY(i, sole + 0.022); foot.computeVertexNormals(); P.push(paint(foot, k.boot));
  const s = new THREE.CylinderGeometry(0.1, 0.1, 0.03, 20); s.scale(1.12, 1, 1.66); P.push(paint(move(s, 0, sole + 0.015, 0.05), k.sole));
  return mergeGeometries(P);
}
/** 嘴：贴在正面的一小片，和盒身吃同样的变形 */
function mouthGeo(G) { const g = new THREE.PlaneGeometry(MOUTH.w, MOUTH.h, 10, 4); g.translate(0, G.mouthY, G.D + 0.004); return addMorphs(g, G); }
/** 眼皮：半球壳，边缘一圈深色睫毛线 */
function lidGeo() {
  const g = new THREE.SphereGeometry(1, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2), t = new THREE.TorusGeometry(1, 0.07, 6, 24); t.rotateX(Math.PI / 2);
  const a = paint(g, '#ffffff'), b = paint(t, '#3a2024'); return mergeGeometries([a, b]);
}

/* ================= 共享缓存 ================= */
const SHARED = {}, CACHE = {};
function shared() {
  if (SHARED.ball) return SHARED;
  const ball = new THREE.SphereGeometry(1, 24, 16), p = ball.attributes.position, u = ball.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i) * 0.49 + 0.5, p.getY(i) * 0.49 + 0.5);
  const pup = mergeGeometries([paint(new THREE.SphereGeometry(1, 16, 10).scale(1, 1, 0.3), '#1c1013'), paint(new THREE.SphereGeometry(0.3, 8, 6).scale(1, 1, 0.3).translate(0.34, 0.4, 0.2), '#ffffff')]);
  const brow = new THREE.CapsuleGeometry(0.0155, 0.082, 4, 8); brow.rotateZ(Math.PI / 2); brow.scale(1, 1, 0.8);
  return Object.assign(SHARED, { ball, pup, brow, lid: lidGeo(), eyeCanvas: drawEyes(),
    ink: new THREE.MeshStandardMaterial({ color: '#33191b', roughness: 0.55 }), pupil: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.25 }) });
}
function assets(id) {
  if (CACHE[id]) return CACHE[id];
  const k = KIND[id], G = SHAPE[id], B = boxShell(G, k), L = lidShell(G), hinge = [0, G.YE, -G.D]; chainBelt(G, B); let n0 = L.reduce((q, g) => q + g.attributes.position.count, 0); const rigid = [];
  HAT[id]({ at: null, push(g) { const n = g.attributes.position.count; if (this.at) rigid.push({ from: n0, to: n0 + n, at: this.at }); n0 += n; L.push(g); } }, G);
  const grow = (g) => { g.computeBoundingSphere(); g.boundingSphere.radius += 0.3; return g; };
  return CACHE[id] = { k, G, hinge, body: grow(addTongue(addMorphs(mergeGeometries(B), G), G, B.tongue, B.tongueEnd)), top: grow(addMorphs(mergeGeometries(L).translate(0, -hinge[1], -hinge[2]), G, hinge, rigid)),
    armL: armGeo(k, 1), armR: armGeo(k, -1), leg: legGeo(k), mouth: mouthGeo(G), mouthCanvas: drawMouths(k.blush), map: toTex(drawBody(id)) };
}

/* ================= 表情 =================
 * cell 眼球贴图；skin=眼球染成肤色（闭眼类）；sx/sy 眼睛放大；pupil 瞳孔；div 两眼外斜；gx/gy 视线
 * red 憋红脸 wander 两眼各看各的程度；mouth:null = 不画嘴（盒顶当嘴用）
 * top/bot 上下眼皮 0..1（0.5=盖一半）；tilt 眼皮倾斜（+ 凶 / - 委屈）；bl/br 左右眉高度（99=不要眉毛）；bt 眉倾斜 */
const FACE = {
  calm:   { sx: 1.04, sy: 1.06, pupil: 0.27, div: 0.1, gy: 0.04, top: 0.17, bl: 0.028, br: 0.036, bt: -0.16, wander: 1, mouth: 'calm' },
  strain: { cell: 'squeeze', skin: 1, sx: 1.12, sy: 1.0, pupil: 0, top: 0, bl: -0.012, br: -0.012, bt: 0.42, red: 0.42, mouth: 'grit' },
  panic:  { sx: 1.28, sy: 1.36, pupil: 0.17, top: 0, bl: 0.062, br: 0.062, bt: -0.5, mouth: 'scream' },
  dead:   { sy: 0.94, pupil: 0.24, div: 0.2, gy: -0.2, top: 0.5, bot: 0.24, bl: -0.02, br: -0.02, bt: 0, wander: 0.5, mouth: 'dead' },
  smug:   { sx: 1.05, pupil: 0.42, gx: 0.55, gy: 0.02, top: 0.45, bot: 0.17, tilt: 0.16, bl: 0.055, br: -0.004, bt: 0.12, mouth: 'smug' },
  cry:    { sx: 1.18, sy: 1.22, pupil: 0.6, gy: 0.1, top: 0.14, bot: 0.12, tilt: -0.4, bl: 0.035, br: 0.035, bt: -0.62, mouth: 'cry' },
  dizzy:  { cell: 'spiral', sx: 1.24, sy: 1.24, pupil: 0, top: 0, bl: 0.05, br: 0.02, bt: -0.25, mouth: 'dizzy' },
  laugh:  { cell: 'happy', skin: 1, sx: 1.2, sy: 1.1, pupil: 0, top: 0, bl: 0.045, br: 0.045, bt: -0.18, mouth: 'laugh' },
  howl:   { cell: 'squeeze', skin: 1, sx: 1.25, sy: 1.15, pupil: 0, top: 0, bl: 0.05, br: 0.05, bt: -0.3, red: 0.25, mouth: null },
  ko:     { cell: 'cross', sx: 1.1, sy: 1.1, pupil: 0, top: 0, bl: 0.03, br: 0.0, bt: -0.3, mouth: 'ko' },
  oh:     { sx: 1.08, sy: 1.1, pupil: 0.3, div: 0, top: 0.2, bl: 0.04, br: 0.04, bt: -0.1, mouth: 'oh' },
};
const F0 = { cell: 'ball', skin: 0, sx: 1, sy: 1, pupil: 0.36, div: 0, gx: 0, gy: 0, top: 0, bot: 0, tilt: 0, bl: 0, br: 0, bt: 0, red: 0, wander: 0, mouth: 'calm' };
const LERP = ['sx', 'sy', 'pupil', 'div', 'gx', 'gy', 'top', 'bot', 'tilt', 'bl', 'br', 'bt', 'red', 'wander'];
for (const n in FACE) FACE[n] = { ...F0, ...FACE[n] };

/* ================= 组装 ================= */
export function build({ slot = 0, flavor } = {}) {
  const id = typeof flavor === 'string' ? flavor : flavor?.id || FLAVORS[slot % FLAVORS.length].id;
  const A = assets(KIND[id] ? id : 'plain'), S = shared(), G = A.G, { W, D, YE } = G;
  const skin = new THREE.MeshStandardMaterial({ map: A.map, vertexColors: true, roughness: 0.42 }), lidMat = new THREE.MeshStandardMaterial({ color: A.k.body, vertexColors: true, roughness: 0.5 });
  const root = new THREE.Group(), solid = (g, x, y, z, k = 1) => { const m = new THREE.Mesh(g, skin); m.position.set(x, y, z); m.scale.setScalar(k); m.castShadow = m.receiveShadow = true; root.add(m); return m; };
  const body = solid(A.body, 0, 0, 0), top = solid(A.top, ...A.hinge);
  const armL = solid(A.armL, W + 0.035, G.sh, 0.02, G.arm), armR = solid(A.armR, -W - 0.035, G.sh, 0.02, G.arm), lx = W * 0.48, legL = solid(A.leg, lx, 0.27, 0), legR = solid(A.leg, -lx, 0.27, 0);
  legL.scale.set(G.leg, 1, G.leg); legR.scale.copy(legL.scale);

  const eyeTex = toTex(S.eyeCanvas, 4); eyeTex.repeat.set(1 / 5, 1);
  const mouthTex = toTex(A.mouthCanvas, 4); mouthTex.repeat.set(0.5, 0.2);
  const ballMat = new THREE.MeshStandardMaterial({ map: eyeTex, roughness: 0.22 });
  const mouthMat = new THREE.MeshStandardMaterial({ map: mouthTex, transparent: true, roughness: 0.6, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const bound = new THREE.Sphere(new THREE.Vector3(0, 0.8, 0.2), 0.8);
  const inst = (g, m, n) => { const q = new THREE.InstancedMesh(g, m, n); q.instanceMatrix.setUsage(THREE.DynamicDrawUsage); q.boundingSphere = bound; return q; };
  const eyes = new THREE.Group(), balls = inst(S.ball, ballMat, 2), pupils = inst(S.pup, S.pupil, 2), lids = inst(S.lid, lidMat, 4), brows = inst(S.brow, S.ink, 2);
  eyes.add(balls, pupils, lids, brows); root.add(eyes);
  const mouth = new THREE.Mesh(A.mouth, mouthMat); mouth.receiveShadow = true; root.add(mouth);

  const skinCol = new THREE.Color(A.k.body), RED = new THREE.Color('#ffa99c'), WHITE = new THREE.Color('#ffffff'), cur = { ...FACE.calm }; let tgt = FACE.calm, faceName = 'calm', time = slot * 2.37, gx = 0, gy = 0, cgx = 0, cgy = 0;
  const bl = [0, 0]; let blinkT = -2 - slot * 0.9; // 眨眼：两只眼先后慢吞吞地合上
  const w = new Float32Array(NM), d = new Float32Array(NM * 3), M = new THREE.Matrix4(), X = new THREE.Matrix4(), E = new THREE.Matrix4(), v = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = new THREE.Vector3();
  const FLAT = 0.52;
  /** 盒子坐标上一点变形后的位置 */
  const at = (x, y, z, out) => { deltas(G, x, y, z, d); let a = x, b = y, c = z; for (let m = 0; m < NM; m++) { a += w[m] * d[m * 3]; b += w[m] * d[m * 3 + 1]; c += w[m] * d[m * 3 + 2]; } return out.set(a, b, c); };
  const p0 = new THREE.Vector3(), p1 = new THREE.Vector3(), p2 = new THREE.Vector3();

  function applyCells() {
    eyeTex.offset.x = EYES[tgt.cell] / 5; mouth.visible = !!tgt.mouth; if (!tgt.mouth) return;
    const i = MOUTHS.indexOf(tgt.mouth); mouthTex.offset.set((i % 2) * 0.5, 1 - (Math.floor(i / 2) + 1) * 0.2);
  }
  const bump = (u, a, b, c, f) => u < a || u > f ? 0 : u < b ? (u - a) / (b - a) : u < c ? 1 : 1 - (u - c) / (f - c);
  function layout() {
    const c = cur, r = G.eyeR;
    for (let i = 0; i < 2; i++) {
      const s = i ? -1 : 1, ex = s * G.eyeX, ey = G.eyeY; at(ex, ey, D, p0); at(ex + 0.02, ey, D, p1); at(ex, ey + 0.02, D, p2); // 贴着鼓起来的面走
      const yaw = -Math.atan2(p1.z - p0.z, 0.02) * 0.8, pit = Math.atan2(p2.z - p0.z, 0.02) * 0.8, roll = -Math.atan2(p2.x - p0.x, 0.02) * 0.9;
      e.set(pit, yaw, roll); q.setFromEuler(e); sc.set(r * c.sx, r * c.sy, r * FLAT); E.compose(p0, q, sc);
      M.copy(E); if (tgt.cell === 'spiral') M.multiply(X.makeRotationZ(s * time * 7)); else if (tgt.cell === 'squeeze' && s > 0) M.multiply(X.makeRotationZ(Math.PI)); balls.setMatrixAt(i, M);
      // 瞳孔沿眼球表面滑动；放空时两只眼偶尔各看各的
      const u = (time * 0.13 + 0.35) % 1, dr = c.wander * smooth((u - 0.45) / 0.12) * (1 - smooth((u - 0.86) / 0.02)), wx = i ? -0.42 * dr : 0.16 * dr, wy = i ? 0.3 * dr : -0.26 * dr;
      const px = clamp(c.gx + cgx, -1, 1) * 0.5 + s * c.div + wx, py = clamp(c.gy + cgy, -1, 1) * 0.42 + wy, vis = c.pupil > 0.03 && tgt.cell === 'ball' ? c.pupil : 0.0001;
      e.set(-py, px, 0); q.setFromEuler(e); M.copy(E).multiply(X.makeRotationFromQuaternion(q)).multiply(X.makeTranslation(0, 0, 0.97)).multiply(X.makeScale(vis, vis * (c.sx / c.sy), 0.3)); pupils.setMatrixAt(i, M);
      const lid = (n, k, dir) => { if (k < 0.02) M.makeScale(0, 0, 0); else { e.set(dir * (-Math.PI / 2 + Math.PI * k), 0, dir < 0 ? Math.PI : 0); M.copy(E).multiply(X.makeRotationZ(s * c.tilt)); q.setFromEuler(e); M.multiply(X.makeRotationFromQuaternion(q)).multiply(X.makeScale(1.07, 1.07, 1.12)); } lids.setMatrixAt(n, M); };
      lid(i * 2, Math.max(c.top, bl[i]), 1); lid(i * 2 + 1, Math.max(c.bot, bl[i] * 0.3), -1);
      const by = Math.min(YE - 0.012, ey + r * c.sy + 0.024 + (i ? c.br : c.bl)); at(s * (G.eyeX + 0.004), by, D, p1); p1.z += 0.017;
      e.set(pit, yaw, s * c.bt + roll); q.setFromEuler(e); sc.set(1, 1, 1); M.compose(p1, q, sc); brows.setMatrixAt(i, M);
    }
    balls.instanceMatrix.needsUpdate = pupils.instanceMatrix.needsUpdate = lids.instanceMatrix.needsUpdate = brows.instanceMatrix.needsUpdate = true;
    skin.color.copy(WHITE).lerp(RED, c.red); lidMat.color.copy(skinCol).multiply(skin.color); if (tgt.skin) ballMat.color.copy(lidMat.color); else ballMat.color.copy(WHITE);
  }
  w[2] = PUFF; applyCells(); layout();

  return {
    root, parts: { body, armL, armR, legL, legR, eyes, mouth, top },
    chainAnchorY: G.belt, dims: { height: G.YF, width: W * 2, depth: D * 2, hipY: Y0, headY: YE, topY: 1.6, faceY: G.eyeY, faceZ: D + 0.06, eyeX: G.eyeX, openY: YE },
    faces: Object.keys(FACE),
    setFace(name) { const f = FACE[name] ? name : 'calm'; if (f === faceName) return; faceName = f; tgt = FACE[f]; applyCells(); },
    setGaze(x, y) { gx = x; gy = y; },
    setLimb(name, elbow, point = 0) { const m = name === 'armL' ? armL : name === 'armR' ? armR : null; if (m) { m.morphTargetInfluences[0] = elbow; m.morphTargetInfluences[1] = point; } },
    /** 盒顶掀开 0..1 */
    setTop(k) { top.rotation.x = -clamp(k, 0, 1.15) * 1.78; body.morphTargetInfluences[NM] = smooth((k - 0.35) / 0.3); },
    /** 每帧在摆好四肢之后调用：盒身软变形，肩膀和盒盖跟上 */
    deform(o) {
      w[0] = o.bendX; w[1] = o.bendZ; w[2] = Math.max(-0.05, o.bulge + PUFF); w[3] = o.twist; w[4] = o.sloshX; w[5] = o.sloshZ;
      for (const m of [body, mouth, top]) for (let i = 0; i < NM; i++) m.morphTargetInfluences[i] = w[i];
      at(...A.hinge, top.position); for (const [m, s] of [[armL, 1], [armR, -1]]) { at(s * W, G.sh, 0, p0); m.position.x += p0.x - s * W; m.position.z += p0.z; }
    },
    update(dt) {
      time += dt; const k = 1 - Math.exp(-dt * 20); for (const n of LERP) cur[n] += (tgt[n] - cur[n]) * k; cgx += (gx - cgx) * k; cgy += (gy - cgy) * k;
      blinkT += dt; if (blinkT > 1.1) blinkT = -(2.6 + ((time * 7.13) % 1) * 2.4); const on = tgt.cell === 'ball' && faceName !== 'panic' ? 1 : 0; bl[0] = on * bump(blinkT, 0, 0.16, 0.3, 0.55); bl[1] = on * bump(blinkT, 0.17, 0.36, 0.52, 0.86);
      layout();
    },
    dispose() { root.removeFromParent(); for (const m of [balls, pupils, lids, brows]) m.dispose(); for (const m of [eyeTex, mouthTex, ballMat, mouthMat, skin, lidMat]) m.dispose(); },
  };
}
