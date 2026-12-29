// 建模小工具：所有几何都从这里“捏”出来，统一顶点格式，方便整段合并成一个 draw call。
// 顶点：position f3 | normal i8x4 | uv f2 | color u16x4(线性，a=透明度) | aMat u8x4(图层,粗糙,金属,自发光/4) | aScroll f1(贴图沿 V 滚动，单位 uv/秒)
import * as THREE from 'three';

export const D2R = Math.PI / 180;
export function rng(seed) { let a = seed >>> 0 || 1; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export function hash(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619); return h >>> 0; }
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, k) => a + (b - a) * k;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

const _col = new THREE.Color();
export const lin = (hex) => { _col.set(hex); return [_col.r, _col.g, _col.b]; };
/** 混色（sRGB 空间，直觉一致） */
export function mix(a, b, k) { const A = new THREE.Color(a), B = new THREE.Color(b); A.convertLinearToSRGB(); B.convertLinearToSRGB(); A.lerp(B, k); return '#' + [A.r, A.g, A.b].map(v => Math.round(clamp(v, 0, 1) * 255).toString(16).padStart(2, '0')).join(''); }

/** 材质描述：layer=贴图层名，tint=颜色，ro 粗糙 me 金属 em 自发光 t 贴图周期(米) fit 按整数格铺满 */
export function spec(layer, tint = '#ffffff', o = {}) { return { layer, c: lin(tint), ro: o.ro ?? 0.5, me: o.me ?? 0, em: o.em ?? 0, t: o.t ?? 1, fit: o.fit ?? false, k: o.k ?? 1, sc: o.sc ?? 0, a: o.a ?? 1, rot: o.rot ?? 0 }; }

let LAYERS = {};
export const setLayers = (m) => { LAYERS = m; };

const V = new THREE.Vector3(), Nn = new THREE.Vector3();

export class Builder {
  constructor(lod = 1, proxy = null) { this.p = []; this.n = []; this.u = []; this.c = []; this.m = []; this.s = []; this.i = []; this.M = new THREE.Matrix4(); this.N = new THREE.Matrix3(); this.stack = []; this.cull = null; this.nv = 0; this.shade = null; this.lod = lod; this.proxy = proxy; this.flat = 0; this.soft = false; } // lod：圆周段数系数；flat：小于这个尺寸(米)的盒子不倒角；soft：无碰撞装饰，贴近镜头会淡出；proxy：顺手捏一份极简版只给阴影用
  /* ---- 变换栈 ---- */
  set(m) { this.M.copy(m); this.N.getNormalMatrix(m); return this; }
  at(x, y, z, ry = 0, fn, s = 1, rx = 0, rz = 0) {
    this.stack.push(this.M.clone());
    const e = new THREE.Euler(rx * D2R, ry * D2R, rz * D2R, 'YXZ'), sc = typeof s === 'number' ? V.set(s, s, s) : V.set(s[0], s[1], s[2]);
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(e), sc.clone());
    this.set(new THREE.Matrix4().multiplyMatrices(this.M, m)); fn(this); this.set(this.stack.pop()); return this;
  }
  /* ---- 底层 ---- */
  v(x, y, z, nx, ny, nz, u, v, sp, k = 1, a = 1) {
    V.set(x, y, z).applyMatrix4(this.M); Nn.set(nx, ny, nz).applyMatrix3(this.N).normalize();
    this.p.push(V.x, V.y, V.z); this.n.push(Nn.x, Nn.y, Nn.z);
    if (sp.rot) { const c = Math.cos(sp.rot), s = Math.sin(sp.rot), q = u * c - v * s; v = u * s + v * c; u = q; }
    this.u.push(u, v); k *= sp.k; if (this.shade) k *= this.shade(V, Nn);
    this.c.push(sp.c[0] * k, sp.c[1] * k, sp.c[2] * k, a * sp.a);
    const L = LAYERS[sp.layer]; if (L === undefined) throw new Error('没有贴图层 ' + sp.layer);
    this.m.push(this.soft ? L + 128 : L, sp.ro, sp.me, sp.em); this.s.push(sp.sc);
    return this.nv++;
  }
  tri(a, b, c) {
    const p = this.p, n = this.n, ax = p[a * 3], ay = p[a * 3 + 1], az = p[a * 3 + 2];
    const e1x = p[b * 3] - ax, e1y = p[b * 3 + 1] - ay, e1z = p[b * 3 + 2] - az, e2x = p[c * 3] - ax, e2y = p[c * 3 + 1] - ay, e2z = p[c * 3 + 2] - az;
    const gx = e1y * e2z - e1z * e2y, gy = e1z * e2x - e1x * e2z, gz = e1x * e2y - e1y * e2x;
    const nx = n[a * 3] + n[b * 3] + n[c * 3], ny = n[a * 3 + 1] + n[b * 3 + 1] + n[c * 3 + 1], nz = n[a * 3 + 2] + n[b * 3 + 2] + n[c * 3 + 2];
    if (gx * gx + gy * gy + gz * gz < 1e-14) return;
    if (this.cull) { const l = Math.hypot(nx, ny, nz) || 1; if (this.cull(nx / l, ny / l, nz / l)) return; }
    if (gx * nx + gy * ny + gz * nz >= 0) this.i.push(a, b, c); else this.i.push(a, c, b);
  }
  quad(a, b, c, d) { this.tri(a, b, c); this.tri(a, c, d); }
  /* ---- 圆角盒：每个面可单独给材质；trim 是顶面包边，lip 是侧面上沿包边 ---- */
  box(w, h, d, o = {}) {
    if (this.proxy && Math.max(w, h, d) * this.lodScale() > 0.5) this.proxyBox(w, h, d, o.y ?? 0);
    const seg = o.seg === 0 || (this.flat && Math.max(w, h, d) * this.lodScale() < this.flat) || (this.flat && (o.r ?? 0.08) * this.lodScale() < this.flat * 0.05) ? 0 : this.lod < 0.95 ? Math.min(o.seg ?? 1, (o.r ?? 0) > 0.19 && this.lod > 0.6 ? 2 : 1) : o.seg ?? 2, A = [w / 2, h / 2, d / 2], r = seg ? Math.min(o.r ?? 0.08, w / 2 * 0.98, h / 2 * 0.98, d / 2 * 0.98) : 0;
    const side = o.side || o.sp, top = o.top || o.sp || side, bot = o.bot || side, y0 = o.y ?? 0; // y0：盒中心高度
    const faces = o.faces || 'tbnsew', ao = o.ao ?? 0.72;
    const F = { t: [0, 2, 1, 1, top], b: [0, 2, 1, -1, bot], s: [0, 1, 2, 1, side], n: [0, 1, 2, -1, o.back || side], e: [2, 1, 0, 1, side], w: [2, 1, 0, -1, side] };
    const angs = []; for (let k = seg; k > 0; k--) angs.push(Math.tan(Math.PI / 4 * k / seg));
    for (const f of faces) {
      const [ua, va, na, sg, sp] = F[f], hu = A[ua] - r, hv = A[va] - r;
      const isTop = f === 't', isSide = f !== 't' && f !== 'b';
      const tw = isTop && o.trim ? Math.min(o.trimW ?? 0.14, hu * 0.6, hv * 0.6) : 0, lip = isSide && o.trim ? Math.min(o.lip ?? 0.05, hv * 0.9) : 0;
      const mk = (half, insA, insB) => { const l = angs.map(t => [-half, -t]); l.push([-half, 0]); if (insA) l.push([-half + insA, 0]); if (insB) l.push([half - insB, 0]); l.push([half, 0]); for (let k = angs.length - 1; k >= 0; k--) l.push([half, angs[k]]); return l; };
      const gu = mk(hu, tw, tw), gv = mk(hv, tw, tw || lip), nu = gu.length, nv = gv.length, b0 = angs.length;
      const uIn = tw ? b0 + 1 : 0, vIn = tw ? b0 + 1 : 0, cache = new Map();
      const vert = (reg, i, j) => {
        const key = reg * 4096 + i * 64 + j; let id = cache.get(key); if (id !== undefined) return id;
        const [cu, tu] = gu[i], [cv, tv] = gv[j], q = [0, 0, 0], nn = [0, 0, 0], l = 1 / Math.hypot(1, tu, tv);
        nn[ua] = tu * l; nn[va] = tv * l; nn[na] = sg * l; q[ua] = cu + nn[ua] * r; q[va] = cv + nn[va] * r; q[na] = sg * (A[na] - r) + nn[na] * r;
        const S = reg ? o.trim : sp; let uu = q[ua], vv = q[va];
        if (isTop) vv = -vv; if (f === 'n' || f === 'e') uu = -uu;
        if (S.fit) { const Lu = tw && !reg ? w * 0 + 2 * (A[ua] - r - tw) : 2 * A[ua], Lv = tw && !reg ? 2 * (A[va] - r - tw) : 2 * A[va]; const nU = Math.max(1, Math.round(Lu / S.t)), nV = S.fitV ?? Math.max(1, Math.round(Lv / S.t)); uu = (uu / Lu + 0.5) * nU; vv = (vv / Lv + 0.5) * nV; }
        else { uu /= S.t; vv /= S.t; if (S.wrapY && isSide) uu *= 1; }
        const yk = (q[1] + A[1]) / (2 * A[1]), k = f === 'b' ? ao * 0.72 : isSide ? lerp(ao, 1, Math.pow(yk, 0.8)) : 1;
        id = this.v(q[0], q[1] + y0, q[2], nn[0], nn[1], nn[2], uu, vv, S, reg ? Math.max(k, 0.94) : k); cache.set(key, id); return id;
      };
      for (let i = 0; i < nu - 1; i++) for (let j = 0; j < nv - 1; j++) {
        let reg = 0; if (tw) reg = (i < uIn || i >= nu - 1 - uIn || j < vIn || j >= nv - 1 - vIn) ? 1 : 0; else if (lip) reg = j >= nv - 1 - (b0 + 1) ? 1 : 0;
        this.quad(vert(reg, i, j), vert(reg, i + 1, j), vert(reg, i + 1, j + 1), vert(reg, i, j + 1));
      }
    }
    return this;
  }
  lodScale() { const e = this.M.elements; return Math.hypot(e[4], e[5], e[6]); }
  proxyBox(w, h, d, y) { const p = this.proxy, x = w / 2, u = h / 2, z = d / 2, b = p.p.length / 3; for (let k = 0; k < 8; k++) { V.set(k & 1 ? x : -x, (k & 2 ? u : -u) + y, k & 4 ? z : -z).applyMatrix4(this.M); p.p.push(V.x, V.y, V.z); } for (const f of [0, 2, 3, 0, 3, 1, 4, 5, 7, 4, 7, 6, 0, 1, 5, 0, 5, 4, 2, 6, 7, 2, 7, 3, 0, 4, 6, 0, 6, 2, 1, 3, 7, 1, 7, 5]) p.i.push(b + f); }
  proxyLathe(pts, y, a0, a1) { const p = this.proxy, n = 9, _ = 0; let mx = pts[0]; for (const q of pts) if (q[0] > mx[0]) mx = q; const R = [pts[0], mx, pts.slice().reverse().find(q => q[0] >= mx[0] * 0.9) || mx, pts[pts.length - 1]]; void _; const b = p.p.length / 3; for (const q of R) for (let k = 0; k < n; k++) { const a = a0 + (a1 - a0) * k / (n - 1); V.set(Math.sin(a) * q[0], q[1] + y, Math.cos(a) * q[0]).applyMatrix4(this.M); p.p.push(V.x, V.y, V.z); } for (let r = 0; r < 3; r++) for (let k = 0; k < n - 1; k++) { const a = b + r * n + k; p.i.push(a, a + 1, a + n + 1, a, a + n + 1, a + n); } }
  /* ---- 车削：pts=[[半径,y],…] 自上而下或自下而上都行；specs 可为单个或每段一个 ---- */
  lathe(pts, specs, o = {}) {
    let rr = 0; for (const q of pts) rr = Math.max(rr, q[0]); rr *= this.lodScale(); const want = o.seg ?? 24, floorSeg = Math.min(want, rr > 2.4 ? 30 : rr > 1.2 ? 18 : rr > 0.7 ? 14 : rr > 0.3 ? 10 : 6), a0 = (o.a0 ?? 0) * D2R, a1 = (o.a1 ?? 360) * D2R, seg = Math.max(o.a1 !== undefined ? 2 : floorSeg, Math.round(want * this.lod)), sharp = o.sharp ?? 0.75, n = pts.length;
    const nor = []; for (let i = 0; i < n - 1; i++) { const dr = pts[i + 1][0] - pts[i][0], dy = pts[i + 1][1] - pts[i][1], l = Math.hypot(dr, dy) || 1; nor.push([-dy / l, dr / l]); }
    // 让法线朝外：对最大半径附近的段取外向
    let mi = 0, mr = -1; nor.forEach((q, i) => { const r = (pts[i][0] + pts[i + 1][0]) / 2; if (r > mr && Math.abs(q[0]) > 0.2) { mr = r; mi = i; } }); const flip = (mr < 0 ? (nor[0][1] < 0) : nor[mi][0] < 0) !== !!o.inside; if (flip) nor.forEach(q => { q[0] = -q[0]; q[1] = -q[1]; });
    let ymin = 1e9, ymax = -1e9, rmax = 0; for (const q of pts) { ymin = Math.min(ymin, q[1]); ymax = Math.max(ymax, q[1]); rmax = Math.max(rmax, q[0]); }
    if (this.proxy && rmax * this.lodScale() > 0.2) this.proxyLathe(pts, o.y ?? 0, a0, a1);
    let run = 0; const ao = o.ao ?? 0.72;
    for (let i = 0; i < n - 1; i++) {
      const sp = Array.isArray(specs) ? specs[i] : specs, L = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]), planar = Math.abs(nor[i][1]) > 0.8 && !o.wrap;
      const sm = (j) => { if (j < 0 || j >= n - 1) return nor[i]; const d = nor[i][0] * nor[j][0] + nor[i][1] * nor[j][1]; if (d < sharp) return nor[i]; const x = nor[i][0] + nor[j][0], y = nor[i][1] + nor[j][1], l = Math.hypot(x, y) || 1; return [x / l, y / l]; };
      const nA = sm(i - 1), nB = sm(i + 1), nU = Math.max(1, Math.round(rmax * (a1 - a0) / sp.t)); let pa = -1, pb = -1;
      for (let k = 0; k <= seg; k++) {
        const a = a0 + (a1 - a0) * k / seg, c = Math.sin(a), s = Math.cos(a), row = (q, nn, vv) => {
          const x = q[0] * c, z = q[0] * s, yk = (q[1] - ymin) / (ymax - ymin || 1), kk = nn[1] < -0.6 ? ao * 0.72 : nn[1] > 0.75 ? 1 : lerp(ao, 1, Math.pow(yk, 0.8));
          return this.v(x, q[1] + (o.y ?? 0), z, nn[0] * c, nn[1], nn[0] * s, planar ? x / sp.t : nU * k / seg, planar ? -z / sp.t : vv, sp, kk);
        };
        const vA = sp.fit ? 0 : run / sp.t, vB = sp.fit ? 1 : (run + L) / sp.t, A = row(pts[i], nA, planar ? 0 : (flip ? 1 - vA : vA)), B = row(pts[i + 1], nB, planar ? 0 : (flip ? 1 - vB : vB));
        if (k) this.quad(pa, A, B, pb); pa = A; pb = B;
      }
      run += L;
    }
    return this;
  }
  /** 圆柱（圆角、可包边）。y 为中心 */
  cyl(r, h, o = {}) {
    const b = Math.min(o.r ?? 0.06, r * 0.45, h * 0.45), y = h / 2, side = o.side || o.sp, top = o.top || o.sp || side, trim = o.trim; if (!trim && this.flat && r * this.lodScale() < 0.13) return this.lathe([[0, y], [r, y], [r, -y]], [top, side], { seg: Math.min(o.seg ?? 12, 12), y: o.y ?? 0, sharp: 0.72, ao: o.ao }); if (!trim && (r < 0.75 || this.lod < 0.62)) return this.lathe([[0, y], [r - b, y], [r, y - b], [r, -y + b], ...(o.noBot ? [] : [[r - b, -y]])], [top, top, side, side], { seg: o.seg ?? 28, y: o.y ?? 0, sharp: 0.72, ao: o.ao, a0: o.a0, a1: o.a1 });
    const tw = trim ? Math.min(o.trimW ?? 0.14, r * 0.35) : 0, s7 = 0.7071;
    const P = [[0, y]], S = []; if (tw) { P.push([r - b - tw, y]); S.push(top); } P.push([r - b, y]); S.push(tw ? trim : top); P.push([r - b + b * s7, y - b + b * s7]); S.push(trim || side); P.push([r, y - b]); S.push(trim || side);
    if (trim) { const lp = Math.min(o.lip ?? 0.05, h * 0.3); P.push([r, y - b - lp]); S.push(trim); }
    P.push([r, -y + b]); S.push(side); P.push([r - b + b * s7, -y + b - b * s7]); S.push(side); P.push([r - b, -y]); S.push(side); if (!o.noBot) { P.push([0, -y]); S.push(o.bot || side); }
    return this.lathe(P, S, { seg: o.seg ?? 28, y: o.y ?? 0, sharp: 0.6, ao: o.ao, a0: o.a0, a1: o.a1 });
  }
  /** 冰溜子：四棱小锥 */
  spike(r, L, c, a) { const n = 4, A = [], B = [], C = this.v(0, -L, 0, 0, -1, 0, 0, 0, a); for (let k = 0; k <= n; k++) { const t = k / n * Math.PI * 2, x = Math.sin(t), z = Math.cos(t); A.push(this.v(x * r * 1.7, 0.03, z * r * 1.7, x, 0.3, z, 0, 0, c)); B.push(this.v(x * r * 0.9, -L * 0.28, z * r * 0.9, x, -0.2, z, 0, 0, a)); } for (let k = 0; k < n; k++) { this.quad(A[k], B[k], B[k + 1], A[k + 1]); this.tri(B[k], C, B[k + 1]); } }
  /** 铆钉：六边小圆顶 */
  dome(r, h, sp) { const n = 6, A = [], C = this.v(0, h, 0, 0, 1, 0, 0, 0, sp); for (let k = 0; k <= n; k++) { const t = k / n * Math.PI * 2, x = Math.sin(t), z = Math.cos(t); A.push(this.v(x * r, 0, z * r, x, 0.5, z, 0, 0, sp, 0.9)); } for (let k = 0; k < n; k++) this.tri(C, A[k], A[k + 1]); return this; }
  /** 椭球 */
  ball(r, sp, o = {}) { const n = Math.max(4, Math.round((o.rows ?? 10) * Math.min(1, this.lod * 1.15))), P = []; for (let k = 0; k <= n; k++) { const a = Math.PI * (o.from ?? 0) + Math.PI * ((o.to ?? 1) - (o.from ?? 0)) * k / n; P.push([Math.sin(a) * r, Math.cos(a) * r * (o.sq ?? 1)]); } return this.lathe(P, sp, { seg: o.seg ?? 16, sharp: -1, wrap: true, y: o.y ?? 0, ao: o.ao ?? 0.78 }); }
  /** 圆环（躺在 xz 平面） */
  torus(R, r, sp, o = {}) { const n = Math.max(5, Math.round((o.rows ?? 8) * this.lod)), P = []; for (let k = 0; k <= n; k++) { const a = Math.PI * 2 * k / n; P.push([R + Math.cos(a) * r, Math.sin(a) * r * (o.sq ?? 1)]); } return this.lathe(P, sp, { seg: o.seg ?? 24, sharp: -1, wrap: true, y: o.y ?? 0, a0: o.a0, a1: o.a1 }); }
  /** 沿折线/曲线的管子。pts:[[x,y,z],…] */
  tube(pts, r, sp, o = {}) {
    const seg = Math.max(4, Math.round((o.seg ?? 10) * this.lod)), P = pts.map(q => new THREE.Vector3(...q)), n = P.length, T = new THREE.Vector3(), X = new THREE.Vector3(), Y = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0); let prev = null, len = 0, lastX = null;
    if (this.proxy) { const r0 = typeof r === 'function' ? r(0.5) : r; if (r0 * this.lodScale() > 0.05) { const px = this.proxy, b = px.p.length / 3; P.forEach(q => { for (const [x, y, z] of [[r0, 0, 0], [0, r0, 0], [-r0, 0, 0], [0, -r0, 0], [0, 0, r0], [0, 0, -r0]]) { V.set(q.x + x, q.y + y, q.z + z).applyMatrix4(this.M); px.p.push(V.x, V.y, V.z); } }); for (let k = 0; k < n - 1; k++) for (const [a, c] of [[0, 2], [1, 3], [4, 5]]) { const u = b + k * 6; px.i.push(u + a, u + c, u + 6 + c, u + a, u + 6 + c, u + 6 + a); } } }
    for (let i = 0; i < n; i++) {
      T.copy(P[Math.min(n - 1, i + 1)]).sub(P[Math.max(0, i - 1)]).normalize();
      if (!lastX) { X.crossVectors(Math.abs(T.y) > 0.95 ? new THREE.Vector3(1, 0, 0) : up, T).normalize(); lastX = X.clone(); } else { X.copy(lastX).addScaledVector(T, -lastX.dot(T)).normalize(); lastX.copy(X); }
      Y.crossVectors(T, X); if (i) len += P[i].distanceTo(P[i - 1]); const row = [], rr = typeof r === 'function' ? r(i / (n - 1)) : r;
      for (let k = 0; k <= seg; k++) { const a = Math.PI * 2 * k / seg, c = Math.cos(a), s = Math.sin(a), nx = X.x * c + Y.x * s, ny = X.y * c + Y.y * s, nz = X.z * c + Y.z * s; row.push(this.v(P[i].x + nx * rr, P[i].y + ny * rr, P[i].z + nz * rr, nx, ny, nz, k / seg * Math.max(1, Math.round(6.28 * rr / sp.t)), len / sp.t, sp, lerp(0.74, 1, ny * 0.5 + 0.5))); }
      if (prev) for (let k = 0; k < seg; k++) this.quad(prev[k], row[k], row[k + 1], prev[k + 1]); prev = row;
    }
    if (o.caps !== false) for (const e of [0, n - 1]) { T.copy(P[e]).sub(P[e ? n - 2 : 1]).normalize(); const rr = typeof r === 'function' ? r(e / (n - 1)) : r; const c = this.v(P[e].x + T.x * rr * 0.3, P[e].y + T.y * rr * 0.3, P[e].z + T.z * rr * 0.3, T.x, T.y, T.z, 0, 0, sp); const ids = []; X.crossVectors(Math.abs(T.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : up, T).normalize(); Y.crossVectors(T, X); for (let k = 0; k <= seg; k++) { const a = Math.PI * 2 * k / seg, cc = Math.cos(a), s = Math.sin(a); ids.push(this.v(P[e].x + (X.x * cc + Y.x * s) * rr, P[e].y + (X.y * cc + Y.y * s) * rr, P[e].z + (X.z * cc + Y.z * s) * rr, T.x, T.y, T.z, cc * 0.3, s * 0.3, sp, 0.92)); } for (let k = 0; k < seg; k++) this.tri(c, ids[k], ids[k + 1]); }
    return this;
  }
  /** 星形轮廓拉伸（齿轮等）。poly:[[x,y],…] 绕原点逆时针，朝 +z，厚 d，倒角 b */
  extrude(poly, d, face, side, o = {}) {
    const n = poly.length, z = d / 2, b = Math.min(o.b ?? 0.05, d * 0.4), hole = o.hole || 0, sh = (q, k) => { const l = Math.hypot(q[0], q[1]); return [q[0] * (l - k) / l, q[1] * (l - k) / l]; };
    for (const sg of [1, -1]) {
      const c = hole ? -1 : this.v(0, 0, sg * z, 0, 0, sg, 0, 0, face), a = [], e = [], h = [];
      for (let k = 0; k <= n; k++) { const q = poly[k % n], i = sh(q, b); a.push(this.v(i[0], i[1], sg * z, 0, 0, sg, i[0] / face.t, i[1] / face.t, face)); if (hole) { const l = Math.hypot(...q); h.push(this.v(q[0] / l * hole, q[1] / l * hole, sg * z, 0, 0, sg, q[0] / l * hole / face.t, q[1] / l * hole / face.t, face)); } }
      for (let k = 0; k < n; k++) { if (hole) this.quad(h[k], a[k], a[k + 1], h[k + 1]); else this.tri(c, a[k], a[k + 1]); }
      for (let k = 0; k < n; k++) { const q = poly[k], r = poly[(k + 1) % n], i = sh(q, b), j = sh(r, b), nx = r[1] - q[1], ny = -(r[0] - q[0]), l = Math.hypot(nx, ny) || 1; e.length = 0; const N = [nx / l * 0.7, ny / l * 0.7, sg * 0.7], ed = o.edge || side; e.push(this.v(i[0], i[1], sg * z, ...N, 0, 0, ed), this.v(j[0], j[1], sg * z, ...N, 0, 0, ed), this.v(r[0], r[1], sg * (z - b), ...N, 0, 0, ed), this.v(q[0], q[1], sg * (z - b), ...N, 0, 0, ed)); this.quad(...e); }
    }
    for (let k = 0; k < n; k++) { const q = poly[k], r = poly[(k + 1) % n], nx = r[1] - q[1], ny = -(r[0] - q[0]), l = Math.hypot(nx, ny) || 1, N = [nx / l, ny / l, 0], w = l / side.t; this.quad(this.v(q[0], q[1], z - b, ...N, 0, 1, side), this.v(r[0], r[1], z - b, ...N, w, 1, side), this.v(r[0], r[1], -z + b, ...N, w, 0, side, 0.8), this.v(q[0], q[1], -z + b, ...N, 0, 0, side, 0.8)); if (hole) { const lq = Math.hypot(...q), lr = Math.hypot(...r), a = [q[0] / lq * hole, q[1] / lq * hole], c = [r[0] / lr * hole, r[1] / lr * hole], M = [-a[0] / hole, -a[1] / hole, 0]; this.quad(this.v(a[0], a[1], z, ...M, 0, 1, side, 0.6), this.v(c[0], c[1], z, ...M, w, 1, side, 0.6), this.v(c[0], c[1], -z, ...M, w, 0, side, 0.5), this.v(a[0], a[1], -z, ...M, 0, 0, side, 0.5)); } }
    return this;
  }
  /** 平面片，中心在原点朝 +z。rect=[u0,v0,u1,v1]。colorFn(u,v)→亮度 */
  plane(w, h, sp, o = {}) {
    const nx = o.nx ?? 1, ny = o.ny ?? 1, R = o.rect, ids = [];
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const a = i / nx, b = j / ny, x = (a - 0.5) * w, y = (b - 0.5) * h; const g = o.shade ? o.shade(a, b) : 1, u = R ? lerp(R[0], R[2], a) : sp.fit ? a * Math.max(1, Math.round(w / sp.t)) : x / sp.t, v = R ? lerp(R[1], R[3], b) : sp.fit ? b * Math.max(1, Math.round(h / sp.t)) : y / sp.t; ids.push(this.v(x, y, 0, 0, 0, 1, u, v, sp, typeof g === 'number' ? g : g[0], typeof g === 'number' ? 1 : g[1])); }
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i; this.quad(ids[a], ids[a + 1], ids[a + nx + 2], ids[a + nx + 1]); }
    return this;
  }
  get empty() { return this.i.length === 0; }
  /** 按三角形中心分块，key(x,y,z)→块名。返回 [几何] */
  chunks(key) { const m = new Map(), I = this.i, p = this.p; for (let k = 0; k < I.length; k += 3) { const a = I[k] * 3, b = I[k + 1] * 3, c = I[k + 2] * 3, q = key((p[a] + p[b] + p[c]) / 3, (p[a + 1] + p[b + 1] + p[c + 1]) / 3, (p[a + 2] + p[b + 2] + p[c + 2]) / 3); let l = m.get(q); if (!l) m.set(q, l = []); l.push(I[k], I[k + 1], I[k + 2]); } return [...m.values()].map(l => this.build(l)); }
  build(src = this.i) {
    // 去掉没被引用的顶点（墙体剔除背面后会剩很多）
    const map = new Int32Array(this.nv).fill(-1), idx = new Uint32Array(src.length); let n = 0; for (let k = 0; k < src.length; k++) { const a = src[k]; if (map[a] < 0) map[a] = n++; idx[k] = map[a]; }
    const P = new Float32Array(n * 3), N = new Int8Array(n * 4), U = new Float32Array(n * 2), C = new Uint16Array(n * 4), M = new Uint8Array(n * 4), S = new Float32Array(n);
    for (let a = 0; a < this.nv; a++) { const q = map[a]; if (q < 0) continue; for (let k = 0; k < 3; k++) { P[q * 3 + k] = this.p[a * 3 + k]; N[q * 4 + k] = Math.round(this.n[a * 3 + k] * 127); } U[q * 2] = this.u[a * 2]; U[q * 2 + 1] = this.u[a * 2 + 1]; for (let k = 0; k < 4; k++) C[q * 4 + k] = clamp(this.c[a * 4 + k], 0, 1) * 65535; M[q * 4] = this.m[a * 4]; M[q * 4 + 1] = clamp(this.m[a * 4 + 1], 0, 1) * 255; M[q * 4 + 2] = clamp(this.m[a * 4 + 2], 0, 1) * 255; M[q * 4 + 3] = clamp(this.m[a * 4 + 3] / 4, 0, 1) * 255; S[q] = this.s[a]; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(U, 2)); g.setAttribute('color', new THREE.BufferAttribute(C, 4, true)); g.setAttribute('aMat', new THREE.BufferAttribute(M, 4, true)); g.setAttribute('aScroll', new THREE.BufferAttribute(S, 1)); g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.computeBoundingSphere(); g.computeBoundingBox(); return g;
  }
}

/** 阴影替身：只有位置的极简网格 */
export class ShadowProxy { constructor() { this.p = []; this.i = []; } get empty() { return !this.i.length; } build(src = this.i) { const g = new THREE.BufferGeometry(), map = new Map(), P = [], I = new Uint32Array(src.length); src.forEach((a, k) => { let q = map.get(a); if (q === undefined) { map.set(a, q = P.length / 3); P.push(this.p[a * 3], this.p[a * 3 + 1], this.p[a * 3 + 2]); } I[k] = q; }); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3)); g.setIndex(new THREE.BufferAttribute(I, 1)); g.computeBoundingSphere(); g.computeBoundingBox(); return g; } }
ShadowProxy.prototype.chunks = Builder.prototype.chunks;
