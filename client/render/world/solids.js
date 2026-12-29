// 关卡物体 → 模型。静态的捏进所在段的大网格，会动的单独捏一份交给 BatchedMesh。
import { matSet, palOf, PAL } from './materials.js';
import { spec, mix, rng, hash, clamp } from './kit.js';

const TAU = Math.PI * 2;
export const isGone = (s) => s.mat === 'invisible';
export const needsAnim = (cs) => cs.dyn || cs.crumble || cs.bounce || cs.plate;

export function icicles(b, pts, seed = 1, k = 1) {
  const R = rng(seed), a = spec('ice', '#e9f8ff', { t: 1, ro: 0.08 }), c = spec('plain', '#ffffff', { ro: 0.5 });
  for (const [x, y, z] of pts) { const L = (0.18 + R() * R() * 0.75) * k, r = 0.05 + L * 0.075; b.at(x, y, z, 0, () => b.spike(r, L, c, a)); }
}
const edgePts = (w, d, y, step, R) => { const p = []; const run = (n, f) => { for (let i = 0; i < n; i++) if (R() < 0.5) p.push(f((i + 0.2 + R() * 0.6) / n)); }; run(Math.ceil(w / step), t => [(t - 0.5) * w * 0.94, y, d / 2 - 0.08]); run(Math.ceil(w / step), t => [(t - 0.5) * w * 0.94, y, -d / 2 + 0.08]); run(Math.ceil(d / step), t => [w / 2 - 0.08, y, (t - 0.5) * d * 0.94]); run(Math.ceil(d / step), t => [-w / 2 + 0.08, y, (t - 0.5) * d * 0.94]); return p; };
export const bolt = (b, x, y, z, r, sp) => b.at(x, y, z, 0, () => b.dome(r, r * 0.55, sp));
export function gearPoly(n, ri, ro) { const p = []; for (let k = 0; k < n; k++) for (const [f, r] of [[0, ri], [0.2, ri], [0.32, ro], [0.68, ro], [0.8, ri]]) { const a = (k + f) / n * TAU; p.push([Math.cos(a) * r, Math.sin(a) * r]); } return p; }
/** 趴在地上的小人图标（踏板需要几个人就画几个） */
function people(b, n, y, w, sp) { const s = Math.min(1, w / (n * 0.62)); for (let i = 0; i < n; i++) b.at((i - (n - 1) / 2) * 0.58 * s, y, 0, 0, () => { b.at(0, 0, -0.17, 0, () => b.cyl(0.12, 0.05, { sp, r: 0.02, seg: 14 })); b.at(0, 0, 0.13, 0, () => b.box(0.3, 0.05, 0.3, { sp, r: 0.024, seg: 1, faces: 'tnsew' })); }, s); }

function rails(b, cs, p) { // 传送带
  const [w, h, d] = cs.size, [vx, vz] = cs.belt, sp = Math.hypot(vx, vz) || 1, ax = Math.abs(vx) > Math.abs(vz) * 3 ? 'x' : Math.abs(vz) > Math.abs(vx) * 3 ? 'z' : null, set = matSet('belt', p, cs.color);
  if (!ax) { const top = spec('belt', '#ffffff', { t: 1, ro: 0.7, rot: Math.atan2(vx, -vz), sc: sp }); b.box(w, h, d, { ...set, top, r: 0.09 }); return; }
  const L = ax === 'x' ? w : d, W = ax === 'x' ? d : w, sg = Math.sign(ax === 'x' ? vx : vz), rw = Math.min(0.2, W * 0.12);
  // 在局部坐标里统一让带子沿 +Z 走，再转过去
  b.at(0, 0, 0, ax === 'x' ? 90 * sg : sg > 0 ? 0 : 180, () => {
    const bw = W - rw * 2, nL = Math.max(1, Math.round(L)), nU = Math.max(1, Math.round(bw / 1.3)), mk = (rot, len) => { const q = spec('belt', '#ffffff', { ro: 0.72, fit: true, rot, sc: sp * nL / L }); q.t = len; return q; };
    // top：u=x v=-z，要让 +V 指向 +Z → 旋转 180°
    const T = mk(Math.PI, 1), r = Math.min(h * 0.46, 0.24); T.fitV = nL; b.box(bw + 0.02, h, L, { top: uvN(T, bw, nU), side: spec('plain', '#39404b', { ro: 0.75 }), bot: spec('plain', '#2c323b', { ro: 0.8 }), r, seg: 3, faces: 'tbns' });
    const rail = spec('plain', cs.color || p.trim, { ro: 0.3 }), rollers = spec('roller', mix(cs.color || p.body, '#ffffff', 0.1), { t: h, fit: true, fitV: 1, ro: 0.35 });
    for (const s of [1, -1]) b.at(s * (W / 2 - rw / 2), 0, 0, 0, () => b.box(rw, h * 0.94, L - r * 0.7, { top: rail, side: rail, r: 0.05, seg: 2, y: h * 0.03, trim: rail }).at(s * (rw / 2 + 0.004), 0, 0, s * 90, () => b.plane(L - r * 1.6, h * 0.62, rollers)));
    const leg = spec('plain', p.dark, { ro: 0.6 }); b.at(0, -h / 2 - 0.06, 0, 0, () => { for (let k = 0, n = Math.max(2, Math.round(L / 2)); k < n; k++) b.at(0, 0, ((k + 0.5) / n - 0.5) * L * 0.86, 0, () => b.box(W * 0.94, 0.14, 0.2, { sp: leg, r: 0.04, seg: 1 })); });
  });
}
const uvN = (sp, len, n) => { sp.t = len / n; return sp; };

function glassBox(o, cs, set) {
  const [w, h, d] = cs.size, b = o.solid, thin = Math.min(w, d) < 0.35, fr = thin ? Math.min(w, d) * 0.55 : 0.07, f = set.trim;
  o.glass.box(w * 0.995, h, d * 0.995, { top: set.top, side: set.side, bot: set.bot, r: 0.03, seg: 1, ao: 0.95 });
  const bar = (x, y, z, lx, ly, lz) => b.at(x, y, z, 0, () => b.box(lx, ly, lz, { sp: f, r: 0.03, seg: 1, ao: 0.9 }));
  if (thin) { const ax = w > d; bar(0, h / 2 - fr / 2 + 0.02, 0, ax ? w + 0.04 : fr * 2.2, fr * 1.7, ax ? fr * 2.2 : d + 0.04); for (const s of [1, -1]) bar(ax ? s * (w / 2 - 0.05) : 0, 0, ax ? 0 : s * (d / 2 - 0.05), ax ? 0.12 : fr * 2.2, h, ax ? fr * 2.2 : 0.12); }
  else for (const y of h > 0.5 ? [h / 2 - fr / 2, -h / 2 + fr / 2] : [0]) { const H = h > 0.5 ? fr : h; for (const s of [1, -1]) { bar(0, y, s * (d / 2 - fr / 2), w + 0.02, H + 0.01, fr); bar(s * (w / 2 - fr / 2), y, 0, fr, H + 0.01, d + 0.02); } }
}

function foamBlobs(b, w, d, h, round, set, seed) {
  const R = rng(seed), n = Math.round((w + d) * 2 / (b.lod < 0.6 ? 1.0 : 0.7)); for (let i = 0; i < n; i++) { let x, z; const t = (i + R() * 0.5) / n; if (round) { x = Math.sin(t * TAU) * w / 2 * 0.95; z = Math.cos(t * TAU) * w / 2 * 0.95; } else { let q = t * 2 * (w + d); if (q < w) { x = q - w / 2; z = d / 2; } else if ((q -= w) < d) { x = w / 2; z = d / 2 - q; } else if ((q -= d) < w) { x = w / 2 - q; z = -d / 2; } else { q -= w; x = -w / 2; z = q - d / 2; } x *= 0.96; z *= 0.96; } const r = 0.2 + R() * 0.24; b.at(x, h / 2 - r * 0.62 - R() * h * 0.35, z, R() * 90, () => b.ball(r, set.side, { seg: 9, rows: 4, to: 0.62, sq: 0.86, ao: 0.86 })); }
}

/** 往 o={solid,glass,glow} 里捏一个物体（局部坐标，中心在原点） */
export function shape(o, cs, pal, L) {
  const b = o.solid, mat = cs.mat || 'steel', set = matSet(mat, pal, cs.color), seed = hash(cs.id);
  if (cs.type === 'sph') { b.ball(cs.r, set.side, { seg: 22, rows: 14 }); return; }
  if (cs.plate) return plateButton(b, cs, pal);
  if (cs.type === 'cyl') return cylinder(o, cs, set, pal, seed);
  const [w, h, d] = cs.size, m = Math.min(w, d), flat = w > 1.7 && d > 1.7;
  if (cs.crumble) { // 会塌的箱子：颜色旧、贴红条、箱盖翘着
    const F = (c) => spec('cardFrag', c, { t: 1.6, fit: true, ro: 0.88 }), side = F('#fff3e2'); side.fitV = 1; b.box(w, h, d, { top: F('#ffffff'), side, bot: F('#b08a60'), trim: spec('plain', '#ff9a78', { ro: 0.6 }), trimW: 0.06, lip: 0.03, r: 0.035, seg: 1 });
    const fl = spec('cardTop', '#f4d3a2', { t: 1, ro: 0.85 }), R = rng(seed); for (const [x, z, ry, l] of [[0, d / 2, 0, w], [w / 2, 0, 90, d], [0, -d / 2, 180, w], [-w / 2, 0, 270, d]]) b.at(x, h / 2 - 0.02, z, ry, () => b.at(0, 0, 0.14, 0, () => b.box(l * 0.82, 0.03, 0.34, { sp: fl, r: 0.012, seg: 1 }), 1, 32 + R() * 30, (R() - 0.5) * 6)); return;
  }
  if (cs.belt) return rails(b, cs, pal);
  switch (mat) {
    case 'glass': return glassBox(o, cs, set);
    case 'ice': { b.box(w, h, d, { ...set, r: Math.min(0.1, h * 0.35), trimW: 0.1, lip: 0.06, ao: 0.85 }); if (h < 1.6 && m > 1.2) icicles(b, edgePts(w, d, -h / 2 + 0.03, 0.42, rng(seed)), seed); return; }
    case 'foam': case 'milk': { const f = mat === 'foam'; b.box(w, h, d, { ...set, r: Math.min(f ? 0.3 : 0.2, h * 0.48, m * 0.4), seg: 3, trimW: 0.12, ao: 0.8 }); if (f && (cs.bounce || (flat && h > 0.5))) foamBlobs(b, w, d, h, false, set, seed); return; }
    case 'cardboard': { b.box(w, h, d, { ...set, r: 0.03, seg: 1, trimW: 0.07, lip: 0.03 }); return; }
    case 'crate': { b.box(w, h, d, { ...set, r: 0.06, trimW: 0.13, lip: 0.07 }); if (h > 0.6 && m > 1) for (const x of [-1, 1]) for (const z of [-1, 1]) b.at(x * (w / 2 - 0.09), -0.02, z * (d / 2 - 0.09), 0, () => b.box(0.24, h - 0.06, 0.24, { sp: set.trim, r: 0.07, seg: 1, faces: 'nsew' })); return; }
    case 'wood': { b.box(w, Math.min(h, 0.6), d, { ...set, r: 0.04, seg: 1, trimW: 0.08, lip: 0.04, y: h / 2 - Math.min(h, 0.6) / 2 }); if (h > 0.6) b.at(0, -0.3, 0, 0, () => b.box(w - 0.1, h - 0.6, d - 0.1, { sp: set.side, r: 0.04, seg: 1 })); if (flat) for (const x of [-0.38, 0, 0.38]) b.at(x * w, -h / 2 - 0.09, 0, 0, () => b.box(0.26, 0.2, d * 0.96, { sp: set.side, r: 0.03, seg: 1, faces: 'bnsew' })); return; }
    case 'pipe': { b.box(w, h, d, { ...set, r: Math.min(0.24, h * 0.42, m * 0.4), seg: 3 }); const ax = w > d, n = Math.max(2, Math.round((ax ? w : d) / 2.2)); for (let i = 0; i <= n; i++) b.at(ax ? (i / n - 0.5) * (w - 0.3) : 0, -0.012, ax ? 0 : (i / n - 0.5) * (d - 0.3), 0, () => b.box(ax ? 0.22 : w + 0.12, h + 0.08, ax ? d + 0.12 : 0.22, { sp: set.trim, r: 0.08, seg: 2 })); return; }
    case 'neon': { b.box(w, h, d, { ...set, r: Math.min(0.12, h * 0.4, m * 0.3) }); return; }
  }
  // 平台通用款：侧板 + 亮顶面 + 包边 + 角上铆钉 + 底下一层龙骨
  const slim = m < 0.55; if (slim && mat === 'steel') { const L = [w, h, d].sort((x, y) => y - x); if (L[1] < 0.55) set.side = set.top = spec('plain', cs.color || mix(pal.wall2, '#ffffff', 0.3), { ro: 0.38 }); }
  b.box(w, h, d, { ...set, trim: slim ? (mat === 'hazard' ? undefined : (m > 0.25 ? set.trim : undefined)) : set.trim, top: slim ? (mat === 'hazard' ? set.side : set.top) : set.top, r: clamp(Math.min(w, h, d) * 0.24, 0.015, 0.1), seg: slim ? 1 : 2, trimW: Math.min(0.16, m * 0.1), lip: Math.min(0.08, h * 0.25) });
  if (flat && !cs.ghost) {
    const st = spec('brushed', '#ffffff', { ro: 0.25, me: 0.3 }); for (const x of [-1, 1]) for (const z of [-1, 1]) bolt(b, x * (w / 2 - 0.2), h / 2, z * (d / 2 - 0.2), 0.055, st);
    if (h <= 1.4) b.at(0, -h / 2 - 0.05, 0, 0, () => b.box(w - 0.5, 0.18, d - 0.5, { sp: spec('plain', mix(pal.dark, '#ffffff', 0.12), { ro: 0.6 }), r: 0.05, seg: 1, faces: 'bnsew' }));
  }
}

function cylinder(o, cs, set, pal, seed) {
  const b = o.solid, mat = cs.mat || 'steel', r = cs.size[0], h = cs.size[1], seg = clamp(Math.round(12 + r * 9), 12, 52);
  if (mat === 'glass') { o.glass.cyl(r, h, { top: set.top, side: set.side, bot: set.bot, r: 0.03, seg, ao: 0.95 }); for (const s of [1, -1]) b.torus(r - 0.03, 0.05, set.trim, { y: s * (h / 2 - 0.05), seg, rows: 6 }); return; }
  if (cs.spin && (cs.spin.axis || 'y') === 'y' && r > 1.2 && h < 0.9 && !cs.ghost) { // 会转的圆台 = 大齿轮
    const n = Math.round(r * 6), hub = spec('plain', '#ffffff', { ro: 0.3 }), dk = spec('plain', mix(pal.dark, '#000000', 0.1), { ro: 0.7 }), top = set.top;
    b.at(0, 0, 0, 0, () => b.extrude(gearPoly(n, r - 0.03, r + 0.2), h, top, set.side, { b: Math.min(0.07, h * 0.3), edge: set.trim }), 1, -90);
    b.cyl(r * 0.94, 0.02, { top, side: set.trim, trim: set.trim, trimW: 0.1, y: h / 2, r: 0.006, seg, noBot: true });
    for (let k = 0; k < 5; k++) b.at(Math.sin(k / 5 * TAU) * r * 0.58, h / 2 + 0.012, Math.cos(k / 5 * TAU) * r * 0.58, 0, () => b.cyl(r * 0.17, 0.012, { sp: k ? dk : spec('plain', pal.accent2, { ro: 0.4 }), r: 0.004, seg: 18, noBot: true }));
    b.cyl(r * 0.2, 0.05, { sp: hub, y: h / 2 + 0.02, r: 0.02, seg: 20, noBot: true }); return;
  }
  if (mat === 'foam') { b.lathe([[0, h / 2], [r * 0.72, h / 2], [r * 0.93, h / 2 - 0.05], [r, h / 2 - h * 0.3], [r * 0.99, -h * 0.1], [r * 0.86, -h / 2], [0, -h / 2]], [set.top, set.top, set.side, set.side, set.side, set.bot], { seg, sharp: 0.2, ao: 0.8 }); foamBlobs(b, r * 2, r * 1.2, h, true, set, seed); return; }
  if (mat === 'ice') { b.cyl(r, h, { ...set, r: Math.min(0.1, h * 0.3), trimW: 0.1, seg, ao: 0.85 }); if (h < 1.6) { const R = rng(seed), p = []; for (let k = 0; k < r * 10; k++) { const a = R() * TAU; p.push([Math.sin(a) * (r - 0.1), -h / 2 + 0.03, Math.cos(a) * (r - 0.1)]); } icicles(b, p, seed); } return; }
  if (mat === 'milk' && r < 0.6 && h / r > 2.4) { // 细高的“牛奶圆柱”= 一瓶奶
    const col = spec('plain', ['#ff5a6e', '#2b84f3', '#ffc62e', '#35b8a6'][seed % 4], { ro: 0.32 }), g = spec('milk', cs.color || '#ffffff', { t: 4, ro: 0.1 }), y = (k) => -h / 2 + h * k;
    b.lathe([[0, y(1)], [r * 0.5, y(1)], [r * 0.56, y(0.97)], [r * 0.56, y(0.88)], [r * 0.44, y(0.86)], [r * 0.46, y(0.76)], [r * 0.94, y(0.56)], [r, y(0.5)], [r, y(0.42)], [r, y(0.16)], [r, y(0.05)], [r * 0.9, y(0)], [0, y(0)]], [col, col, col, col, g, g, g, g, col, g, g, g], { seg: r > 0.3 ? 18 : 12, sharp: 0.5, ao: 0.8 }); return;
  }
  const big = r > 1 && h > 2.5; let side = set.side, top = set.top;
  if (big && mat === 'steel') side = pal === PAL.z3 ? spec('copper', '#f0a06a', { t: 2.4, ro: 0.3, me: 0.55 }) : spec('panel', mix(pal.wall, '#ffffff', 0.35), { t: 2, ro: 0.35 });
  if (big && mat === 'steel') top = spec('tread', mix(pal.top, '#ffffff', 0.2), { t: 1, ro: 0.4 });
  if (mat === 'steel' && r <= 1) side = spec('brushed', cs.color || mix(pal.wall2, '#ffffff', 0.45), { ro: 0.3, me: 0.35 });
  b.cyl(r, h, { ...set, side, top, trim: r > 0.4 ? set.trim : undefined, r: clamp(Math.min(r, h) * 0.2, 0.01, 0.1), seg, trimW: Math.min(0.16, r * 0.14) });
  if (big && !cs.ghost) { const band = spec('plain', mat === 'milk' ? pal.trim : pal === PAL.z3 ? '#ffe2c0' : pal.trim, { ro: 0.3, me: 0.1 }), n = Math.max(2, Math.round(h / 2.6)); for (let k = 0; k < n; k++) { const y = ((k + 0.5) / n - 0.5) * h * 0.92; b.cyl(r + 0.045, 0.2, { sp: band, y, r: 0.05, seg }); const st = spec('brushed', '#ffffff', { ro: 0.25, me: 0.4 }); if (r < 3 || pal === PAL.z3) for (let q = 0, m = Math.round(r * 3.6); q < m; q++) { const a = q / m * TAU; b.at(Math.sin(a) * (r + 0.045), y, Math.cos(a) * (r + 0.045), a * 180 / Math.PI, () => bolt(b, 0, 0, 0, 0.055, st), 1, 90); } } }
}

/** 踏板按钮：底座是静态的，按钮会下陷。返回按钮的局部模型（顶面 = 物理顶面） */
function plateButton(b, cs, pal) {
  const n = Math.min(4, cs.plate.need || 1), white = spec('plain', '#ffffff', { ro: 0.4, em: 0.12 }), lite = spec('plain', '#ffffff', { ro: 0.34, em: 0.16 }), sh = spec('plain', '#d9d9d9', { ro: 0.4 });
  if (cs.type === 'cyl') { const [r, h] = cs.size; b.cyl(r * 0.92, h, { top: lite, side: sh, trim: white, trimW: 0.1, r: 0.07, seg: 32 }); people(b, n, h / 2 + 0.012, r * 1.5, spec('plain', '#3a3f55', { ro: 0.5 })); return; }
  const [w, h, d] = cs.size; b.box(w * 0.92, h, d * 0.92, { top: lite, side: sh, trim: white, trimW: 0.09, r: Math.min(0.08, h * 0.4) }); people(b, n, h / 2 + 0.012, w * 0.8, spec('plain', '#3a3f55', { ro: 0.5 }));
}
export function plateFrame(b, cs, pal) { // 按钮外面一圈固定边框（静态）
  const f = spec('hazard', '#ffffff', { t: 0.8, ro: 0.4 }), dk = spec('plain', pal.dark, { ro: 0.6 });
  if (cs.type === 'cyl') { const [r, h] = cs.size; b.lathe([[r * 1.12, -h / 2], [r * 1.12, h / 2 - 0.05], [r * 1.08, h / 2 - 0.01], [r * 0.97, h / 2 - 0.01], [r * 0.94, h / 2 - 0.06], [r * 0.94, -h / 2]], [f, f, f, dk, dk], { seg: 36 }); return; }
  const [w, h, d] = cs.size, t = 0.13; for (const s of [1, -1]) { b.at(0, -0.02, s * (d / 2 + t / 2 - 0.02), 0, () => b.box(w + t * 2, h, t, { sp: f, r: 0.04, seg: 1 })); b.at(s * (w / 2 + t / 2 - 0.02), -0.02, 0, 0, () => b.box(t, h, d, { sp: f, r: 0.04, seg: 1 })); }
  b.at(0, -h / 2 - 0.05, 0, 0, () => b.box(w + 0.1, 0.1, d + 0.1, { sp: dk, r: 0.03, seg: 1 }));
}

/** 吊着摆的物体：吊绳画进自己的局部模型里（支点在局部 (0,arm,0)） */
export function swingRig(b, cs, pal) {
  const a = cs.swing.arm || 0; if (a < 1.2) return; const hw = cs.type === 'box' ? cs.size[0] / 2 - 0.12 : cs.size[0] * 0.7, hd = cs.type === 'box' ? cs.size[2] / 2 - 0.12 : cs.size[0] * 0.7, top = cs.type === 'sph' ? cs.r : cs.type === 'cyl' ? cs.size[1] / 2 : cs.size[1] / 2;
  const rope = spec('plain', '#3c4150', { ro: 0.55, me: 0.2 }), yel = spec('hazard', '#ffffff', { t: 0.6, ro: 0.4 }), y1 = Math.min(a - 0.3, top + Math.max(2.4, Math.min(3.4, a * 0.5)));
  if (cs.type !== 'sph') for (const x of [-1, 1]) for (const z of [-1, 1]) b.tube([[x * hw, top - 0.02, z * hd], [x * 0.1, y1, z * 0.1]], 0.035, rope, { seg: 5, caps: false });
  b.at(0, y1 + 0.05, 0, 0, () => b.box(0.42, 0.5, 0.26, { sp: yel, r: 0.08 })); b.tube([[0, cs.type === 'sph' ? top - 0.1 : y1 + 0.25, 0], [0, a, 0]], 0.055, rope, { seg: 6, caps: false });
}
export function swingMount(b, cs, pal) { const a = cs.swing.arm || 0; if (a < 1.2) return; const y = spec('plain', pal.accent2, { ro: 0.35 }), g = spec('brushed', '#cfd6e2', { ro: 0.25, me: 0.5 }), x = cs.swing.axis === 'x'; b.at(0, a, 0, x ? 90 : 0, () => { b.at(0, 0, 0, 0, () => b.cyl(0.3, 0.34, { sp: y, r: 0.08, seg: 20 }), 1, 90); b.at(0, 0, 0, 0, () => b.cyl(0.1, 0.56, { sp: g, r: 0.03, seg: 12 }), 1, 90); b.at(0, 0.36, 0, 0, () => b.box(0.5, 0.5, 0.5, { sp: y, r: 0.08 })); }); }

export { palOf };
