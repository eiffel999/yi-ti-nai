// 四人试跑机器人：用真实物理让 4 盒被锁住的奶沿 route 走完一段或整关。
//   node tools/team-bot.mjs zone5            单段（失败就回到这步开始前换手感重试，最多 15 次，还不行就跳过）
//   node tools/team-bot.mjs level1           整关（每段 × 每个种子各一个线程）
//   可选参数：--seeds 3（跑几个种子取平均） --seed 1（起始种子） --tries 15
//             --live（不回档：真的会摔、会收链自救、会按重来，一口气跑到通关）  -v（单线程，打印每次失败原因）
// 可复用：import { TeamBot } from './team-bot.mjs'
//   const bot = new TeamBot(L, { seed }); 每 tick：inputs = bot.act(s)  → [{mx,mz,b} ×4]，然后 step(L, s, inputs) 或发给服务器。
//   每 tick 调一次 act，s 用最新的权威状态即可（少几 tick 也没事）。人数可以少于 4。bot 只看 s，不改 s。
//   bot.done 全员到终点；bot.prog 每人走到路线第几个物体；bot.ev 本 tick 事件 {t:'moved'|'fail',s,k,why}。
//   opts.lookahead=1 起跳前用真实物理预演一次（约 5ms 一下），摔得少；0=全凭手感。
import { Worker, isMainThread, workerData, parentPort } from 'node:worker_threads';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { compileLevel, createState, addPlayer, step, cloneState, solidTransform, crumbleGone } from '../shared/sim.js';
import { soloZone } from '../shared/level/assemble.js';
import { C, BTN, DT } from '../shared/constants.js';

const { JUMP, ANCHOR, REEL, RESET } = BTN;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const hyp = Math.hypot;
/** 上升到 dy 高度时还能飞多远（中心到中心） */
const reachOf = (dy) => dy > 1.72 ? 0 : (0.383 + Math.sqrt(2 * (1.72 - dy) / 28.8)) * C.SPEED;
const flightT = (dy) => 0.383 + Math.sqrt(Math.max(0, 2 * (1.72 - Math.min(1.7, dy)) / 28.8));

/* ---------- 几何 ---------- */
const w2l = (T, x, y, z) => { const m = T.m, dx = x - T.x, dy = y - T.y, dz = z - T.z; return [m[0] * dx + m[3] * dy + m[6] * dz, m[1] * dx + m[4] * dy + m[7] * dz, m[2] * dx + m[5] * dy + m[8] * dz]; };
const l2w = (T, x, y, z) => { const m = T.m; return { x: T.x + m[0] * x + m[1] * y + m[2] * z, y: T.y + m[3] * x + m[4] * y + m[5] * z, z: T.z + m[6] * x + m[7] * y + m[8] * z }; };
const halfY = (cs) => cs.type === 'sph' ? cs.r : cs.hy;
/** 顶面上离世界点 q 最近的点（留 inset 边距），返回世界坐标 */
function nearTop(cs, T, q, inset) {
  let [x, , z] = w2l(T, q.x, T.y, q.z);
  if (cs.type === 'box') { const a = Math.max(0, cs.hx - inset), b = Math.max(0, cs.hz - inset); x = clamp(x, -a, a); z = clamp(z, -b, b); }
  else { const r = hyp(x, z), a = Math.max(0, cs.r - inset); if (r > a) { x *= a / r; z *= a / r; } }
  return l2w(T, x, halfY(cs), z);
}
/** 点 (x,y,z) 外扩 R 是否碰到物体 */
function hits(cs, T, x, y, z, R) {
  const dx = x - T.x, dy = y - T.y, dz = z - T.z; if (dx * dx + dy * dy + dz * dz > (cs.rad + R) ** 2) return false;
  const [a, b, c] = w2l(T, x, y, z);
  if (cs.type === 'box') return hyp(Math.max(0, Math.abs(a) - cs.hx), Math.max(0, Math.abs(b) - cs.hy), Math.max(0, Math.abs(c) - cs.hz)) < R;
  if (cs.type === 'cyl') return hyp(Math.max(0, hyp(a, c) - cs.r), Math.max(0, Math.abs(b) - cs.hy)) < R;
  return hyp(a, b, c) < cs.r + R;
}
const periodOf = (cs) => cs.move ? cs.move.period + 2 * (cs.move.pause || 0) : cs.swing ? cs.swing.period : cs.orbit ? 360 / Math.abs(cs.orbit.speed) : cs.spin ? 360 / Math.abs(cs.spin.speed || 1) : 0;

export class TeamBot {
  /** opts: seed 随机种子；recover 摔了自己想办法（联机压测用 true）；lookahead 起跳前在脑内预演几次（0=不预演，全凭手感） */
  constructor(L, opts = {}) {
    this.L = L; this.o = { seed: 1, recover: true, lookahead: 0, ...opts };
    this.nodes = []; // 路线去重后的落脚点
    for (const r of opts.route || L.level.route) {
      const cs = L.byId.get(r.on); if (!cs) throw new Error('route 引用了不存在的物体 ' + r.on);
      const last = this.nodes[this.nodes.length - 1]; if (last && last.cs === cs) { if (r.at) last.out = r.at; if (r.boost) last.boost = true; continue; }
      this.nodes.push({ cs, boost: !!r.boost, in: r.at, out: null, cap: this.capOf(cs) });
    }
    for (const n of this.nodes) { const y = (n.cs.T0 || solidTransform(n.cs, 0, 0)).y + halfY(n.cs); n.plates = L.plates.filter(q => q !== n.cs && !n.cs.dyn && Math.abs(q.T0.y + halfY(q) - y) < 0.35 && q.T0.x > n.cs.lo[0] && q.T0.x < n.cs.hi[0] && q.T0.z > n.cs.lo[2] && q.T0.z < n.cs.hi[2]); n.alts = n.cs.orbit ? L.solids.filter(q => q.orbit && !q.ghost && q.orbit.radius === n.cs.orbit.radius && q.orbit.speed === n.cs.orbit.speed && q.type === n.cs.type && hyp(q.pos[0] - n.cs.pos[0], q.pos[1] - n.cs.pos[1], q.pos[2] - n.cs.pos[2]) < 0.01) : [n.cs]; n.ids = [...n.alts, ...n.plates].map(q => q.i); } // alts：同一条轨道上的几个一样的台子，坐哪个都行
    this.last = this.nodes.length - 1; this.grids = new Map(); this.links = new Map(); this.onMask = [true, true, true, true];
    this.m = { rng: 1, prog: [0, 0, 0, 0], mv: -1, ph: '', t0: 0, tp: 0, par: null, spot: [null, null, null, null], path: [null, null, null, null], stuck: [0, 0, 0, 0], ready: 0, bad: 0, falls: 0, rst: 0, dash: null, duty: [], offT: [0, 0, 0, 0] };
    this.reseed(this.o.seed); this.ev = null; // 本 tick 发生的事：{t:'moved'|'fail', s, k, why}
  }
  get prog() { return this.m.prog; }
  get done() { return this.m.prog.every((k, i) => !this.onMask[i] || k === this.last); }
  rnd() { this.m.rng = (this.m.rng * 48271) % 2147483647; return this.m.rng / 2147483647; }
  reseed(n) { this.m.rng = (n * 7919 + 13) % 2147483647 || 7; for (let i = 0; i < 3; i++) this.rnd(); }
  capOf(cs) { if (cs.bounce) return 2; const n = (a) => Math.max(1, Math.floor((a * 2 + 0.35) / 0.92)); return clamp(cs.type === 'box' ? n(cs.hx) * n(cs.hz) : Math.floor((cs.r + 0.25) ** 2 * 3.1 / 0.95), 2, 4); }
  T(cs, tick, s) { return cs.dyn ? solidTransform(cs, tick, cs.drive ? s.dr[cs.di] : 0) : cs.T0; }
  windAt(tick, x, y, z) {
    let a = 0, b = 0, c = 0;
    for (const v of this.L.winds) if (Math.abs(x - v.pos[0]) < v.size[0] / 2 && Math.abs(y + 0.7 - v.pos[1]) < v.size[1] / 2 && Math.abs(z - v.pos[2]) < v.size[2] / 2)
      if (!v.period || ((tick * DT / v.period + (v.phase || 0)) % 1) < (v.duty ?? 0.5)) { a += v.force[0]; b += v.force[1]; c += v.force[2]; }
    return [a, b, c];
  }

  /* ---------- 平台网格：哪里能站、哪里会被扫到 ---------- */
  grid(cs) {
    let g = this.grids.get(cs); if (g) return g;
    const hx = cs.type === 'box' ? cs.hx : cs.r, hz = cs.type === 'box' ? cs.hz : cs.r, ins = 0.28, st = 0.45;
    const ax = Math.max(0, hx - ins), az = Math.max(0, hz - ins), nx = clamp(Math.round(ax * 2 / st) + 1, 1, 40), nz = clamp(Math.round(az * 2 / st) + 1, 1, 40);
    g = { nx, nz, sx: nx > 1 ? ax * 2 / (nx - 1) : 1, sz: nz > 1 ? az * 2 / (nz - 1) : 1, ax, az, c: [] };
    const T = cs.T0 || solidTransform(cs, 0, 0), top = halfY(cs), ty = T.y + top;
    const mv = cs.dyn && !cs.drive && !(cs.spin && !cs.move && !cs.orbit), swept = mv ? this.L.solids.filter(o => o !== cs && !o.ghost && !o.dyn && !o.plate && o.hi[0] > cs.lo[0] && o.lo[0] < cs.hi[0] && o.hi[2] > cs.lo[2] && o.lo[2] < cs.hi[2] && o.hi[1] > cs.lo[1] + 0.3 && o.lo[1] < cs.hi[1] + 1.7) : [];
    const near = cs.dyn ? [] : this.L.solids.filter(o => o !== cs && !o.ghost && !o.plate && o.hi[0] > cs.lo[0] - 0.5 && o.lo[0] < cs.hi[0] + 0.5 && o.hi[2] > cs.lo[2] - 0.5 && o.lo[2] < cs.hi[2] + 0.5 && o.hi[1] > ty + 0.1 && o.lo[1] < ty + 1.7);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const lx = nx > 1 ? -ax + i * g.sx : 0, lz = nz > 1 ? -az + j * g.sz : 0, w = l2w(T, lx, top, lz); let cost = cs.type !== 'box' && hyp(lx, lz) > cs.r - ins + 0.01 ? 99 : 0;
      for (const o of near) {
        const N = o.dyn ? 24 : 1, per = periodOf(o); let n = 0;
        for (let q = 0; q < N; q++) { const To = o.dyn ? solidTransform(o, q / N * per * 60, 0) : o.T0; if (hits(o, To, w.x, w.y + 0.55, w.z, 0.4) || hits(o, To, w.x, w.y + 1.05, w.z, 0.4)) n++; }
        cost += o.dyn ? n / N * 4 : n * 99;
      }
      if (swept.length && cost < 50) for (let q = 0, hit = 0; q < 60 && !hit; q++) { const Tc = solidTransform(cs, q / 60 * periodOf(cs) * 60, 0), v = l2w(Tc, lx, top, lz); for (const o of swept) if (hits(o, o.T0, v.x, v.y + 0.55, v.z, 0.4) || hits(o, o.T0, v.x, v.y + 1.1, v.z, 0.4)) { hit = 1; cost += 2.5; break; } } // 台子载着人路过时会被刮到的位置
      g.c.push({ lx, lz, cost: Math.min(cost, 99) });
    }
    this.grids.set(cs, g); return g;
  }
  cellAt(g, lx, lz) { const i = g.nx > 1 ? clamp(Math.round((lx + g.ax) / g.sx), 0, g.nx - 1) : 0, j = g.nz > 1 ? clamp(Math.round((lz + g.az) / g.sz), 0, g.nz - 1) : 0; return j * g.nx + i; }
  clear(g, ax, az, bx, bz) { const d = hyp(bx - ax, bz - az), n = Math.ceil(d / 0.25); for (let k = 1; k <= n; k++) if (g.c[this.cellAt(g, ax + (bx - ax) * k / n, az + (bz - az) * k / n)].cost > 0.2) return false; return true; }
  /** 网格最短路，返回沿途格子（局部坐标） */
  route(g, ax, az, bx, bz) {
    const n = g.c.length, dist = new Float64Array(n).fill(1e9), prev = new Int32Array(n).fill(-1), done = new Uint8Array(n), a = this.cellAt(g, ax, az), b = this.cellAt(g, bx, bz); dist[a] = 0;
    for (let it = 0; it < n; it++) {
      let u = -1, bd = 1e9; for (let i = 0; i < n; i++) if (!done[i] && dist[i] < bd) { bd = dist[i]; u = i; } if (u < 0 || u === b) break; done[u] = 1;
      const ui = u % g.nx, uj = (u / g.nx) | 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const i = ui + di, j = uj + dj; if ((!di && !dj) || i < 0 || j < 0 || i >= g.nx || j >= g.nz) continue; const v = j * g.nx + i, c = dist[u] + hyp(di * g.sx, dj * g.sz) * (1 + g.c[v].cost * 6); if (c < dist[v]) { dist[v] = c; prev[v] = u; } }
    }
    const pts = []; for (let u = b; u >= 0 && u !== a; u = prev[u]) pts.push([g.c[u].lx, g.c[u].lz]); return pts.reverse();
  }

  /* ---------- 起跳点/落点 ---------- */
  /** k → k+1 的起跳点与落点（世界坐标）。静态平台算一次缓存；会动的按预测时刻现算 */
  hop(k, s, tick, from) {
    const A = this.nodes[k], B = this.nodes[k + 1], a = A.cs, b = B.cs, dyn = a.dyn || b.dyn;
    if (!dyn && this.links.has(k)) return this.links.get(k);
    const Ta = this.T(a, tick, s), Tb = this.T(b, tick, s), ga = this.grid(a), gb = this.grid(b); let best = null, bc = 1e9;
    const insB = b.type === 'box' ? Math.min(0.65, b.hx, b.hz) : Math.min(0.7, b.r);
    for (const c of ga.c) {
      if (c.cost >= 50) continue; const p = l2w(Ta, c.lx, halfY(a), c.lz), q = nearTop(b, Tb, p, insB), D = hyp(q.x - p.x, q.z - p.z), dy = q.y - p.y;
      let cost = D + c.cost * 2; if (dy > 0.5 && D < 1.25) cost += (1.25 - D) * 4 + 1;
      if (!dyn) { const [lx, , lz] = w2l(Tb, q.x, q.y, q.z); cost += Math.min(6, gb.c[this.cellAt(gb, lx, lz)].cost * 2); }
      if (from) cost += 0.12 * hyp(from.x - p.x, from.z - p.z);
      if (A.out) cost += 0.3 * hyp(c.lx - A.out[0], c.lz - A.out[1]);
      if (cost >= bc) continue;
      if (!dyn && !A.boost && !a.bounce) { // 飞行路上有没有挡路的
        const tf = flightT(dy); let block = 0;
        for (let i = 1; i <= 5 && !block; i++) { const t = tf * i / 6, y = p.y + (t < 0.383 ? 9.2 * t - 12 * t * t : 1.76 - 14.4 * (t - 0.383) ** 2), x = p.x + (q.x - p.x) * i / 6, z = p.z + (q.z - p.z) * i / 6; for (const o of this.L.solids) if (!o.ghost && !o.dyn && o !== a && o !== b && (hits(o, o.T0, x, y + 0.5, z, 0.38) || hits(o, o.T0, x, y + 1.08, z, 0.38))) { block = 1; break; } }
        cost += block * 6; if (cost >= bc) continue;
      }
      bc = cost; best = { p, q };
    }
    if (!best) { const q = l2w(Tb, 0, halfY(b), 0), p = nearTop(a, Ta, q, 0.2); best = { p, q }; }
    const { p, q } = best, D = hyp(q.x - p.x, q.z - p.z), h = { p, q, D, dy: q.y - p.y, dx: (q.x - p.x) / (D || 1), dz: (q.z - p.z) / (D || 1) };
    if (D < 0.05) { const d = hyp(Tb.x - Ta.x, Tb.z - Ta.z) || 1; h.dx = (Tb.x - Ta.x) / d; h.dz = (Tb.z - Ta.z) / d; }
    if (!dyn) this.links.set(k, h); return h;
  }

  /* ---------- 站位 ---------- */
  /** 给没轮到的人挑站位：在落脚侧/起跳侧附近，铁链够得着，不挡跑道，不被机关扫到 */
  assign(s) {
    const m = this.m, i = m.mv, k = m.prog[i], h = this.hop(k, s, s.tick, s.players[i]), on = [0, 1, 2, 3].filter(j => s.players[j].on), taken = [h.p], pos = {};
    const next = k + 2 <= this.last ? this.hop(k + 1, s, s.tick, h.q) : null;
    const order = on.filter(j => j !== i).sort((a, b) => Math.abs(a - i) - Math.abs(b - i));
    for (const j of order) {
      const n = m.prog[j], cs = this.nodes[n].cs, T = this.T(cs, s.tick, s), g = this.grid(cs), same = on.filter(q => q !== i && m.prog[q] === n); let f;
      if (n === k + 1) { let ix = h.dx, iz = h.dz; if (next) { const d = hyp(next.p.x - h.q.x, next.p.z - h.q.z); if (d > 0.8) { ix = (next.p.x - h.q.x) / d; iz = (next.p.z - h.q.z) / d; } } const r = 1 + same.filter(q => q > j).length; f = { x: h.q.x + ix * 0.95 * r, z: h.q.z + iz * 0.95 * r }; }
      else if (n === k) { const r = same.filter(q => q < j && q > i).length + 1; f = { x: h.p.x - h.dx * 0.95 * r, z: h.p.z - h.dz * 0.95 * r }; }
      else f = n < k ? this.hop(n, s, s.tick).p : this.hop(n - 1, s, s.tick).q;
      let best = null, bc = 1e9; const P = s.players[j];
      for (const c of g.c) {
        if (c.cost >= 50) continue; const w = l2w(T, c.lx, halfY(cs), c.lz); let cost = hyp(w.x - f.x, w.z - f.z) + c.cost * 12 + 0.15 * hyp(w.x - P.x, w.z - P.z);
        for (const t of taken) { const d = hyp(w.x - t.x, w.z - t.z); if (Math.abs(w.y - t.y) < 1.5 && d < 0.95) cost += (0.95 - d) * 9; }
        // 跑道 + 落地区
        const ux = w.x - h.p.x, uz = w.z - h.p.z, al = clamp(ux * h.dx + uz * h.dz, n === k ? -0.9 : 0, h.D + 0.9), la = hyp(ux - h.dx * al, uz - h.dz * al); if (n >= k && n <= k + 1 && la < 1) cost += (1 - la) * 5;
        // 铁链：邻居现在/将要在的位置
        for (const q of [j - 1, j + 1]) { if (q === i) { for (const e of [h.p, h.q]) { const d = hyp(w.x - e.x, w.y - e.y, w.z - e.z); if (d > 4.1) cost += (d - 4.1) * 8; } } else if (pos[q]) { const N = pos[q], d = hyp(w.x - N.x, w.y - N.y, w.z - N.z); if (d > 4.2) cost += (d - 4.2) * 8; } }
        if (cost < bc) { bc = cost; best = [c.lx, c.lz]; }
      }
      if (m.duty.includes(j)) best = this.plateSpot(j, k, T);
      best ||= [0, 0]; const w = l2w(T, best[0], halfY(cs), best[1]); pos[j] = w; taken.push(w); m.spot[j] = cs.spin && cs.type !== 'box' ? [w.x - T.x, w.z - T.z, 1] : [best[0], best[1], 0]; m.path[j] = null; m.stuck[j] = 0;
    }
    if (m.duty.includes(i)) m.spot[i] = [...this.plateSpot(i, k, this.T(this.nodes[k].cs, s.tick, s)), 0];
  }
  /** 踩踏板的人站哪（平台局部坐标），两个人并排 */
  plateSpot(j, k, T) { const P = this.L.plates[this.nodes[k + 1].cs.dp], n = this.m.duty.indexOf(j) - (this.m.duty.length - 1) / 2, wide = P.hx >= P.hz, w = l2w(P.T0, wide ? n * 0.95 : 0, 0, wide ? 0 : n * 0.95), q = w2l(T, w.x, w.y, w.z); return [q[0], q[2]]; }
  spotW(j, s) { const cs = this.nodes[this.m.prog[j]].cs, T = this.T(cs, s.tick, s), sp = this.m.spot[j] || [0, 0, 0]; return sp[2] ? { x: T.x + sp[0], y: T.y + halfY(cs), z: T.z + sp[1] } : l2w(T, sp[0], halfY(cs), sp[1]); }

  /* ---------- 走路/蹲地 ---------- */
  /** 接下来 n tick 内，从 p 以速度 (vx,vz) 走会不会被撞飞；返回几 tick 后，0=安全 */
  danger(s, p, vx, vz, n = 34) {
    this.knock ||= this.L.solids.filter(c => c.knock && c.dyn && !c.ghost);
    for (const c of this.knock) { if (p.x + 4 < c.lo[0] || p.x - 4 > c.hi[0] || p.z + 4 < c.lo[2] || p.z - 4 > c.hi[2] || p.y + 2.2 < c.lo[1] || p.y - 0.5 > c.hi[1]) continue;
      for (let t = 4; t <= n; t += 5) { const T = this.T(c, s.tick + t, s), x = p.x + vx * t / 60, z = p.z + vz * t / 60; if (hits(c, T, x, p.y + 0.5, z, 0.5) || hits(c, T, x, p.y + 1.05, z, 0.5)) return t; } }
    return 0;
  }
  /** 有扫杆：能停就停，停着也会挨撞就继续冲，都不行就跳 */
  dodge(s, p, inp) {
    if (!p.gr || !this.L.solids.some(c => c.knock)) return inp; const v = C.SPEED / 127, go = this.danger(s, p, inp.mx * v + p.gvx, inp.mz * v + p.gvz), stay = this.danger(s, p, p.gvx, p.gvz);
    if (!go) return inp.b & ANCHOR && stay ? { ...inp, b: 0 } : inp; if (!stay) return { mx: 0, mz: 0, b: 0 };
    let best = null, bt = Math.max(go, stay); for (let a = 0; a < 8; a++) { const x = Math.cos(a * Math.PI / 4), z = Math.sin(a * Math.PI / 4), cs = p.gid >= 0 ? this.L.solids[p.gid] : null, q = cs ? nearTop(cs, this.T(cs, s.tick, s), { x: p.x + x, z: p.z + z }, 0.15) : null; if (!q || hyp(q.x - p.x - x, q.z - p.z - z) > 0.15) continue; const d = this.danger(s, p, x * 5.6 + p.gvx, z * 5.6 + p.gvz) || 99; if (d > bt) { bt = d; best = this.mk(x, z); } }
    if (best && bt >= 24) return best; return Math.min(go, stay) <= 10 ? { ...inp, b: JUMP } : inp;
  }
  mk(x, z, b = 0) { const d = hyp(x, z), k = d > 1 ? 127 / d : 127; return { mx: Math.round(x * k), mz: Math.round(z * k), b }; }
  /** 在平台 cs 上走向世界点 goal；到了返回 null */
  walk(j, s, cs, goal, tol) {
    const p = s.players[j], T = this.T(cs, s.tick, s), m = this.m; let gx = goal.x - p.x, gz = goal.z - p.z; const d = hyp(gx, gz); if (d < tol) return null;
    if (!cs.dyn && p.gr) {
      const g = this.grid(cs), [ax, , az] = w2l(T, p.x, p.y, p.z), [bx, , bz] = w2l(T, goal.x, goal.y, goal.z);
      if (g.c.length > 1 && !this.clear(g, ax, az, bx, bz)) {
        let P = m.path[j]; if (!P || s.tick - P.t > 25) P = m.path[j] = { t: s.tick, pts: this.route(g, ax, az, bx, bz) };
        while (P.pts.length > 1 && (hyp(P.pts[0][0] - ax, P.pts[0][1] - az) < 0.35 || this.clear(g, ax, az, P.pts[1][0], P.pts[1][1]))) P.pts.shift();
        if (P.pts.length) { const w = l2w(T, P.pts[0][0], halfY(cs), P.pts[0][1]); gx = w.x - p.x; gz = w.z - p.z; }
      }
    }
    let b = 0; const q = hyp(gx, gz) || 1, sp = clamp(d / 0.7, 0.25, 1); gx /= q; gz /= q;
    for (let n = 0; n < 4; n++) { // 绕开挡在前面的队友
      const o = s.players[n]; if (n === j || !o.on || Math.abs(o.y - p.y) > 1.3) continue; const ox = o.x - p.x, oz = o.z - p.z, od = hyp(ox, oz), al = ox * gx + oz * gz; if (od > 1.25 || al < 0.3 || d < Math.max(al, 0.6) || Math.abs(ox * gz - oz * gx) > 0.82) continue;
      const side = ox * gz - oz * gx > 0 ? -1 : 1, w = ((1.25 - od) * 2.2 + 0.4) * side, hx = gx, hz = gz; gx += hz * w; gz -= hx * w;
    }
    { const e = hyp(gx, gz) || 1; gx /= e; gz /= e; const c = nearTop(cs, T, { x: p.x + gx * 0.5, z: p.z + gz * 0.5 }, 0.1); gx = (c.x - p.x) * 2 * sp; gz = (c.z - p.z) * 2 * sp; } // 别把自己绕出平台
    if (Math.abs(p.gvx) + Math.abs(p.gvz) > 0.3 && (cs.belt || (cs.spin && cs.type !== 'box'))) { gx -= p.gvx / C.SPEED; gz -= p.gvz / C.SPEED; } // 传送带/转盘：抵消
    if (hyp(p.vx, p.vz) < 0.6 && p.gr) m.stuck[j]++; else m.stuck[j] = Math.max(0, m.stuck[j] - 1);
    if (m.stuck[j] > 40) { const c = nearTop(cs, T, { x: p.x + gx * 1.2, z: p.z + gz * 1.2 }, 0.1); if (hyp(c.x - p.x - gx * 1.2, c.z - p.z - gz * 1.2) < 0.2) b = JUMP; m.stuck[j] = 0; } // 真卡住了：前面还有地就蹦一下
    return this.mk(gx, gz, b);
  }
  capped(j, s) { return s.players.some(q => q.on && q.gr && q.gid === -2 - j); } // 头上站着人
  hold(j, s, brace) {
    const p = s.players[j], cs = this.nodes[this.m.prog[j]].cs, w = this.spotW(j, s), still = { mx: 0, mz: 0, b: ANCHOR }, rest = brace || cs.ice || this.m.ready > 0 || s.tick - this.m.t0 > 240 ? still : { mx: 0, mz: 0, b: 0 }; // 队友还在走位时先别蹲死，免得堵路
    if (!p.gr) return cs.bounce ? still : this.mk((w.x - p.x) * 2 - p.vx * 0.3, (w.z - p.z) * 2 - p.vz * 0.3);
    const belt = hyp(p.gvx, p.gvz) > 0.3 && !!(cs.belt || (cs.spin && cs.type !== 'box')), gust = hyp(...this.windAt(s.tick, p.x, p.y, p.z)) > 9;
    if (cs.bounce || (gust && !belt) || (brace && !belt)) return still;
    if (this.capped(j, s)) return still; if (p.gid <= -2) { const d = hyp(w.x - p.x, w.z - p.z) || 1; return this.mk((w.x - p.x) / d * 0.35, (w.z - p.z) / d * 0.35); } // 站在队友头上：慢慢挪，不然速度会叠加
    if (belt) return this.walk(j, s, cs, w, 0.12) || { mx: 0, mz: 0, b: brace ? ANCHOR : 0 };
    return this.walk(j, s, cs, w, p.anc ? 0.55 : 0.28) || rest;
  }

  /* ---------- 决策 ---------- */
  locate(s) {
    const m = this.m; this.onMask = s.players.map(p => !!p.on);
    for (let j = 0; j < 4; j++) { const p = s.players[j]; if (!p.on || !p.gr || p.gid < 0 || (j === m.mv && m.ph === 'air') || m.dash) continue; let b = -1; for (let k = 0; k <= this.last; k++) if (this.nodes[k].ids.includes(p.gid) && (b < 0 || Math.abs(k - m.prog[j]) < Math.abs(b - m.prog[j]))) b = k; if (b >= 0) { m.prog[j] = b; this.ride(b, p.gid); } }
  }
  ride(k, gid) { const n = this.nodes[k]; if (n.alts.length > 1) { const q = n.alts.find(c => c.i === gid); if (q) n.cs = q; } }
  /** 谁先走：落在最后的优先；同一格里编号小的先走；相邻两人最多差一步；下一格要站得下 */
  pick(s) {
    const m = this.m, on = [0, 1, 2, 3].filter(j => s.players[j].on); let best = -1;
    for (const j of on) {
      const k = m.prog[j], q = on.indexOf(j); if (k >= this.last) continue;
      if ([on[q - 1], on[q + 1]].some(n => n !== undefined && k + 1 - m.prog[n] > 1)) continue;
      if (on.filter(n => m.prog[n] === k + 1).length >= this.nodes[k + 1].cap) continue;
      if (best < 0 || k < m.prog[best]) best = j;
    }
    return best;
  }
  roll() { const r = () => this.rnd(); return { run: 0.35 + r() * 1.1, edge: r() * 0.28, eager: 0.86 + r() * 0.2, hold: r() < 0.85 ? 42 : 12 + r() * 12, patient: r() < 0.75, ox: (r() - 0.5) * 0.5, oz: (r() - 0.5) * 0.5, late: r() * 14 }; }
  begin(s) {
    const m = this.m, on = this.on(s); m.dash = null; m.duty = []; m.mv = this.pick(s); if (m.mv < 0) return false;
    const k = m.prog[m.mv], A = this.nodes[k], b = this.nodes[k + 1].cs, here = on.filter(j => m.prog[j] === k); let e = k + 1; while (e < this.last && this.nodes[e].cs.crumble) e++;
    if (e > k + 1 || A.cs.crumble || this.drifts(k, s)) m.dash = { to: e, list: on, t: 0, late: [], R: [], off: [0, 0, 0, 0] }; // 会塌的箱子、会跑远的台子：全队一口气冲过去
    else if (b.drive) { // 踏板机关：留两个人踩着，其余先走；不锁定的踏板，最后踩的人一起冲
      const P = this.L.plates[b.dp], need = Math.min(P.plate.need || 1, on.length);
      if (A.plates.includes(P) && !(P.plate.latch && s.pl[b.dp])) { const g = here.filter(j => j !== m.mv); if (g.length >= need) m.duty = g.slice(-need); else { m.dash = { to: k + 1, list: here, t: 0, late: [], R: [], off: [0, 0, 0, 0], duty: 1 }; m.duty = here.slice(-need); } }
    }
    m.pk = m.prog.slice(); m.pause = s.tick + (this.rnd() < 0.55 ? 0 : this.rnd() * 160); m.ph = 'stage'; m.t0 = m.tp = s.tick; m.par = this.roll(); m.ready = 0; m.falls = s.falls; m.path.fill(null); m.stuck.fill(0); this.assign(s); return true;
  }
  /** 这一步的两个台子会不会互相跑远到铁链够不着（要抢时间一起过） */
  drifts(k, s) {
    const A = this.nodes[k], a = A.cs, b = this.nodes[k + 1].cs; if ((!a.dyn && !b.dyn) || a.drive || b.drive) return false; if (A.far !== undefined) return A.far;
    let mx = 0; const per = Math.max(a.drive ? 0 : periodOf(a), b.drive ? 0 : periodOf(b)); if ([a, b].some(c => c.spin && c.type === 'box' && Math.max(c.hx, c.hz) > 2.5)) return A.far = true; if (a.spin && a.type !== 'box' && !b.dyn) return A.far = false;
    for (let q = 0; q < 24; q++) { const T = s.tick + q / 24 * per * 60, Ta = this.T(a, T, s), Tb = this.T(b, T, s); let u = nearTop(a, Ta, Tb, 0.4), v = nearTop(b, Tb, u, 0.4); u = nearTop(a, Ta, v, 0.4); mx = Math.max(mx, hyp(u.x - v.x, u.y - v.y, u.z - v.z)); }
    return A.far = mx > 4;
  }
  /** 现在起跑能不能到：预测落点位置 + 风 */
  goodTime(s, h, k, lead) {
    const m = this.m, A = this.nodes[k], b = this.nodes[k + 1].cs, up = h.dy > 1.6 || h.D > reachOf(h.dy) + 0.5;
    if (b.crumble && s.cr[b.ci]) return false;
    for (const c of [A.cs, b]) if (c.drive && s.dr[c.di] > 0.02 && s.dr[c.di] < 0.98) return false;
    if (A.cs.bounce) return !b.dyn || h.dy < A.cs.bounce ** 2 / 48 - 0.2;
    let wx = 0, wy = 0, wz = 0; for (const f of [0.1, 0.35, 0.6]) { const w = this.windAt(s.tick + (lead + f) * 60, h.p.x + h.dx * f * 4, h.p.y + 1.2, h.p.z + h.dz * f * 4); wx += w[0] / 3; wy += w[1] / 3; wz += w[2] / 3; }
    const along = wx * h.dx + wz * h.dz, side = Math.abs(wx * h.dz - wz * h.dx);
    if (up) return wy > 20 || along > (m.par.patient ? 12 : 6);
    if (m.par.patient && (side > 5 || along < -9)) return false;
    return h.D < reachOf(h.dy) * m.par.eager + 0.35;
  }
  on(s) { return [0, 1, 2, 3].filter(j => s.players[j].on); }
  /** 助跑 + 起跳 + 空中转向。R={k,ph:'run'|'air',tp,par}。返回输入；R.res: 'ok' 落到 k+1，'back' 落回原地，'lost' 落到别处 */
  leap(i, s, R) {
    const p = s.players[i], A = this.nodes[R.k], a = A.cs, b = this.nodes[R.k + 1].cs, dyn = a.dyn || b.dyn, par = R.par, t = s.tick - R.tp; let out; R.res = '';
    if (R.ph === 'run') {
      const h = this.hop(R.k, s, s.tick + (dyn ? 30 : 0), p), rem = (h.p.x - p.x) * h.dx + (h.p.z - p.z) * h.dz, sp = p.vx * h.dx + p.vz * h.dz;
      if (a.bounce) { out = this.mk(h.q.x - p.x, h.q.z - p.z); if (!p.gr) { R.ph = 'air'; R.tp = s.tick; } }
      else {
        const reach = A.boost ? 99 : reachOf(h.dy) * 1.12 + 0.5, bt = rem < par.edge + 0.08 && (sp > 2 || rem < -0.1) && h.D + rem < reach ? JUMP : 0;
        out = (t < 40 && rem > 1.2 && this.walk(i, s, a, h.p, 0.8)) || this.mk(h.p.x + h.dx * 0.6 - p.x, h.p.z + h.dz * 0.6 - p.z); out.b = bt;
        if (!bt && rem < 0.3 && h.D + rem >= reach) out = hyp(p.gvx, p.gvz) > 0.3 && (a.belt || (a.spin && a.type !== 'box')) ? this.mk(-p.gvx / C.SPEED, -p.gvz / C.SPEED) : { mx: 0, mz: 0, b: ANCHOR }; // 还够不着：在边上等
        if (!p.gr && (p.jh || p.vy > 3 || t > 90)) { R.ph = 'air'; R.tp = s.tick; } else if (t > 75 && p.gr) R.res = 'back';
      }
    }
    if (R.ph === 'air') {
      const t = s.tick - R.tp, h0 = this.T(b, s.tick, s), dyTop = h0.y + halfY(b) - p.y, vy = p.vy, G = C.GRAV * 1.2, tl = vy > 0 ? vy / 24 + Math.sqrt(Math.max(0, 2 * (vy * vy / 48 - dyTop) / G)) : (vy + Math.sqrt(Math.max(0, vy * vy - 2 * G * dyTop))) / G;
      const q = nearTop(b, this.T(b, s.tick + clamp(tl || 0, 0, 0.8) * 60, s), p, Math.min(0.55, (b.type === 'box' ? Math.min(b.hx, b.hz) : b.r) * 0.8));
      for (const o of this.on(s)) if (o !== i) { const w = s.players[o], ox = q.x - w.x, oz = q.z - w.z, od = hyp(ox, oz); if (od < 0.95 && Math.abs(w.y - q.y) < 1) { const f = od > 0.05 ? (0.95 - od) / od : 0, c = nearTop(b, h0, { x: q.x + ox * f, z: q.z + oz * f }, 0.3); q.x = c.x; q.z = c.z; } }
      const gx = q.x + par.ox - p.x, gz = q.z + par.oz - p.z, d = hyp(gx, gz) || 1e-3;
      if (this.windAt(s.tick, p.x, p.y, p.z)[1] > 20 && p.y < q.y - 0.1) { // 被上升气流托着：别急着飘出去
        out = this.windAt(s.tick, p.x + gx / d * 0.8, p.y, p.z + gz / d * 0.8)[1] < 20 ? this.mk(-p.vx * 0.5, -p.vz * 0.5) : this.mk(gx, gz, JUMP);
      } else {
        const v = Math.min(C.SPEED, d / 0.12), ex = gx / d * v - p.vx, ez = gz / d * v - p.vz, e = Math.max(1, hyp(ex, ez)), lean = d > 0.6 ? 0.35 : 0; // 想要的速度 - 现在的速度
        out = this.mk(ex / e + gx / d * lean, ez / e + gz / d * lean);
      }
      if (p.jh && t < par.hold) out.b |= JUMP; if (b.bounce && p.vy < 0 && Math.abs(dyTop) < 1.6) out.b |= ANCHOR;
      if (p.gr && this.nodes[R.k + 1].ids.includes(p.gid)) R.res = 'ok'; else if (p.gr && t > 6 && A.ids.includes(p.gid)) R.res = 'back'; else if (p.gr && t > 20 && (p.gid >= 0 || t > 90)) R.res = 'lost';
    }
    return out;
  }
  calm(s, skip) { const tol = s.tick - this.m.tp > 270 ? 9 : 0.8; for (const j of this.on(s)) if (j !== skip) { const q = s.players[j], sp = this.spotW(j, s); if (!q.gr || (!this.nodes[this.m.prog[j]].cs.bounce && hyp(sp.x - q.x, sp.z - q.z) > tol)) return false; } return true; }
  act(s) {
    const m = this.m, out = [0, 1, 2, 3].map(() => ({ mx: 0, mz: 0, b: 0 })), still = { mx: 0, mz: 0, b: ANCHOR }; this.ev = null; this.locate(s);
    if (this.o.recover && !m.dash?.t && this.rescue(s, out)) return out;
    if (m.mv >= 0 && m.ph === 'stage' && m.prog.some((v, j) => v !== m.pk[j])) m.mv = -1; // 走着走着踩上了别的台子：重新排队
    if (m.mv < 0 && !this.begin(s)) { // 到终点了：往终点盒中间凑
      const f = this.L.finish; for (let j = 0; j < 4; j++) { const p = s.players[j]; if (p.on && p.gr && f) { const x = f.pos[0] + (j - 1.5) - p.x, z = f.pos[2] - p.z; if (hyp(x, z) > 0.6) out[j] = this.mk(x, z); } } return out;
    }
    const i = m.mv, k = m.prog[i], a = this.nodes[k].cs; let b = this.nodes[k + 1].cs; const p = s.players[i], par = m.par;
    if (m.dash?.t) return this.dash(s, out);
    for (const j of this.on(s)) if (j !== i) out[j] = this.dodge(s, s.players[j], this.hold(j, s, m.ph === 'air'));
    if (m.ph === 'stage' && s.tick < m.pause && !this.L.winds.length) { for (const j of this.on(s)) out[j] = this.dodge(s, s.players[j], a.belt ? this.hold(j, s) : still); }
    else if (m.ph === 'stage') {
      const B = this.nodes[k + 1]; if (B.alts.length > 1) { let bd = 1e9; const c0 = nearTop(a, this.T(a, s.tick, s), p, 0.2); for (const c of B.alts) { const T = this.T(c, s.tick + 35, s), d = hyp(T.x - c0.x, T.y - c0.y, T.z - c0.z); if (d < bd) { bd = d; B.cs = c; } } b = B.cs; }
      const lead = 0.15 + par.run / C.SPEED, dyn = a.dyn || b.dyn, h = this.hop(k, s, dyn ? s.tick + Math.round((lead + 0.4) * 60) : s.tick, p), boost = this.nodes[k].boost, onDuty = m.duty.includes(i);
      const st = onDuty ? this.spotW(i, s) : nearTop(a, this.T(a, s.tick, s), { x: h.p.x - h.dx * par.run, z: h.p.z - h.dz * par.run }, 0.25), w = p.gr ? this.walk(i, s, a, st, 0.3) : null, wd = this.windAt(s.tick, p.x, p.y, p.z);
      const calm = this.calm(s, i); m.ready = calm && !w && p.gr ? m.ready + 1 : 0;
      out[i] = !p.gr && !a.bounce ? this.mk((st.x - p.x) * 2 - p.vx * 0.3, (st.z - p.z) * 2 - p.vz * 0.3) : a.bounce || wd[1] > 15 || (hyp(...wd) > 9 && !boost && a.ice) ? still : w || (hyp(p.gvx, p.gvz) > 0.3 && (a.belt || (a.spin && a.type !== 'box')) ? { mx: 0, mz: 0, b: 0 } : still);
      out[i] = this.capped(i, s) ? still : this.dodge(s, p, out[i]);
      const ok = a.bounce ? calm && s.tick - m.tp > 20 : m.ready > par.late || (s.tick - m.tp > 300 && p.gr);
      if (ok && this.goodTime(s, h, k, lead) && this.dream(s)) {
        m.ph = 'run'; m.tp = s.tick;
        if (m.dash) { const D = m.dash, gap = 8 + this.rnd() * 22; D.t = s.tick; for (const j of D.list) { D.late[j] = D.list.indexOf(j) * gap; D.R[j] = { k: m.prog[j], ph: 'run', tp: s.tick + D.late[j], par: this.roll() }; } return this.dash(s, out); }
      }
    }
    if (m.ph === 'run' || m.ph === 'air') {
      const R = m.R = { k, ph: m.ph, tp: m.tp, par }; out[i] = this.leap(i, s, R); m.ph = R.ph; m.tp = R.tp;
      if (R.res === 'ok') { m.prog[i] = k + 1; m.mv = -1; this.ev = { t: 'moved', s: i, k, ticks: s.tick - m.t0 }; return out; }
      if (R.res === 'back') { m.ph = 'stage'; m.tp = s.tick; m.par = this.roll(); m.ready = 0; }
      if (R.res === 'lost') this.fail(i, k, '落在 ' + (p.gid >= 0 ? this.L.solids[p.gid].id : '队友头上'));
    }
    if (!this.ev) { // 失败判定
      if (s.falls !== m.falls) this.fail(i, k, '全队回存档点');
      else if (p.y < Math.min(this.topY(k, s), this.topY(k + 1, s)) - 2) this.fail(i, k, '掉下去了');
      else for (const j of this.on(s)) if (j !== i && s.players[j].y < this.topY(m.prog[j], s) - 1.3) { this.fail(j, m.prog[j], '等人时被带下去'); break; }
      if (!this.ev && s.tick - m.t0 > 60 * 26) this.fail(i, k, '等不到能跳的时机');
    }
    return out;
  }
  topY(k, s) { const c = this.nodes[k].cs; return this.T(c, s.tick, s).y + halfY(c); }
  /** 全队冲刺：各跑各的，掉了的由已经到站的人蹲着收链捞上来 */
  dash(s, out) {
    const m = this.m, D = m.dash, el = s.tick - D.t, at = (j) => { const p = s.players[j]; if (!p.gr) return -1; for (let k = D.to; k >= 0; k--) if (this.nodes[k].ids.includes(p.gid)) return k; return -1; }, home = D.list.filter(j => at(j) === D.to);
    for (const j of D.list) if (home.includes(j)) { m.prog[j] = D.to; D.off[j] = 0; }
    if (home.length === D.list.length) { this.ev = { t: 'moved', s: m.mv, k: D.to - 1, ticks: s.tick - m.t0 }; m.dash = null; m.mv = -1; return out; }
    for (const j of D.list) {
      const R = D.R[j], p = s.players[j], n = at(j);
      if (home.includes(j)) { // 到站：往里让一让，下面有人吊着就蹲地收链
        const need = D.list.some(q => Math.abs(q - j) === 1 && !home.includes(q) && (D.off[q] || !s.players[q].gr)), h = this.hop(D.to - 1, s, s.tick), deep = (p.x - h.q.x) * h.dx + (p.z - h.q.z) * h.dz;
        out[j] = need ? { mx: 0, mz: 0, b: ANCHOR | (D.off.some(Boolean) ? REEL : 0) } : deep < 0.9 && !this.nodes[D.to].cs.bounce ? this.mk(h.dx, h.dz) : { mx: 0, mz: 0, b: ANCHOR }; continue;
      }
      if (s.tick < R.tp && R.ph === 'run' && !D.off[j]) { out[j] = this.hold(j, s, false); continue; }
      if (n >= 0 && n < D.to && (n > R.k || D.off[j])) { R.k = n; R.ph = 'run'; R.tp = s.tick; R.par = this.roll(); m.prog[j] = n; D.off[j] = 0; }
      if (!D.off[j] && (p.y < Math.min(this.topY(R.k, s), this.topY(R.k + 1, s)) - 1 || (p.gr && n < 0 && p.gid >= 0))) D.off[j] = s.tick;
      if (D.off[j]) { out[j] = this.climb(j, s, home); continue; }
      const next = this.nodes[R.k + 1].cs; if (R.ph === 'run' && next.crumble && crumbleGone(next, s) && !this.nodes[R.k].cs.crumble) { R.tp = s.tick; out[j] = { mx: 0, mz: 0, b: ANCHOR }; continue; }
      out[j] = this.leap(j, s, R); if (R.res === 'back' || R.res === 'lost') { R.ph = 'run'; R.tp = s.tick; R.par = this.roll(); } if (R.res === 'ok') { R.k++; m.prog[j] = R.k; R.ph = 'run'; R.tp = s.tick; R.par = this.roll(); }
    }
    if (s.falls !== m.falls) this.fail(m.mv, D.to - 1, '全队回存档点'); else if (el > 60 * 16 || (el > 200 && !home.length && D.list.every(j => D.off[j]))) this.fail(m.mv, D.to - 1, `冲刺失败（到了 ${home.length} 个）`);
    return out;
  }
  fail(j, k, why) { this.ev = { t: 'fail', s: j, k, why }; if (this.o.recover) { this.m.mv = -1; this.m.dash = null; } }
  /** 起跳前在脑内用真实物理预演一遍；不成就换个手感再等等 */
  dream(s) {
    if (!this.o.lookahead || this.dreaming || this.m.dash) return true;
    const m0 = this.m; if (m0.dt0 !== m0.t0) { m0.dt0 = m0.t0; m0.no = 0; m0.dAt = -99; } if (m0.no >= 20) return true; if (s.tick - m0.dAt < 8) return false; m0.dAt = s.tick; // 别每 tick 都算；否决 20 次还等不到就硬跳
    const rec = this.o.recover; this.dreaming = true; let ok = false;
    this.m = structuredClone(m0); const q = cloneState(s); this.m.ph = 'run'; this.m.tp = s.tick; this.o.recover = false;
    for (let t = 0; t < 140; t++) { step(this.L, q, this.act(q)); if (this.ev?.t === 'moved') { ok = true; break; } if (this.ev || this.m.ph === 'stage') break; }
    this.o.recover = rec; this.dreaming = false; this.m = m0; this.ev = null; if (!ok) { this.m.no++; this.m.par = this.roll(); this.m.ready = -4; } return ok;
  }
  /** 谁来捞 j：链子上最近的、站得最高的队友 */
  puller(j, s, safe) { for (let d = 1; d < 4; d++) { const c = [j - d, j + d].filter(n => safe.includes(n)).sort((a, b) => this.topY(this.m.prog[b], s) - this.topY(this.m.prog[a], s)); if (c.length) return c[0]; } return -1; }
  /** 掉下去的人往回爬：朝最近的、站稳的队友收链 */
  climb(j, s, safe) {
    const p = s.players[j], m = this.m, g = this.puller(j, s, safe);
    const t = s.tick; if (g < 0) { const h = this.hop(Math.min(m.prog[j], this.last - 1), s, s.tick).p; return this.mk(h.x - p.x, h.z - p.z, t % 60 < 25 ? JUMP : 0); }
    const q = s.players[g], x = q.x - p.x, z = q.z - p.z, cyc = (t + j * 37) % 420;
    if (cyc > 260 && p.gid >= 0 && p.gr || (cyc > 262 && !p.gr && p.y < this.topY(m.prog[g], s) - 2.5)) { const a = (Math.floor(t / 420) % 2 ? 1 : -1) * (cyc < 340 ? 1.5 : 0.5), c = Math.cos(a), e = Math.sin(a); return this.mk(x * c - z * e, x * e + z * c, cyc % 45 < 24 ? JUMP : 0); } // 直着爬不上去：绕开头顶/面前的东西再来
    const go = p.y > this.topY(m.prog[g], s) - 0.6 || hyp(x, z) > 2.5; // 快到顶了才往里挪，先别顶着平台底
    return this.mk(go ? x : 0, go ? z : 0, REEL | (Math.abs(g - j) > 1 && p.gr ? ANCHOR : 0) | (p.gr && t % 50 < 20 ? JUMP : 0));
  }
  /** 摔了以后的自救：有人还站在路线上 → 他蹲地收链，掉下去的人也收链往回爬；全掉了 → 按住重来 */
  rescue(s, out) {
    const m = this.m, on = this.on(s); m.offT ||= [0, 0, 0, 0];
    for (const j of on) { const p = s.players[j], good = p.gr && (this.nodes[m.prog[j]].ids.includes(p.gid) || (p.gid <= -2 && p.y > this.topY(m.prog[j], s))); m.offT[j] = good || (j === m.mv && m.ph !== 'stage' && p.y > this.topY(m.prog[j], s) - 2) ? 0 : m.offT[j] + (p.y < this.topY(m.prog[j], s) - 0.8 || p.gr ? 3 : 1); }
    const off = on.filter(j => m.offT[j] > 90), spread = on.some((j, q) => q && Math.abs(m.prog[j] - m.prog[on[q - 1]]) > 1);
    if (s.falls !== m.falls) { m.falls = s.falls; m.mv = -1; m.bad = 0; m.rst = 0; }
    if (!off.length && !spread) { if (m.bad) { m.bad = 0; m.mv = -1; } m.rst = 0; return false; }
    if (!m.bad) m.bad = s.tick; const t = s.tick - m.bad; m.mv = -1; m.dash = null;
    if (m.rst || t > 60 * 12 || (off.length === on.length && t > 150)) { m.rst = 1; for (const j of on) out[j] = { mx: 0, mz: 0, b: RESET }; return true; }
    if (!off.length) { // 都站着但队伍脱节：落后的人朝前面的人收链
      const lo = on.reduce((a, j) => m.prog[j] < m.prog[a] ? j : a, on[0]), nb = [lo - 1, lo + 1].filter(j => on.includes(j)).sort((a, b) => m.prog[b] - m.prog[a])[0], q = s.players[nb], p = s.players[lo];
      for (const j of on) out[j] = { mx: 0, mz: 0, b: ANCHOR | (j === nb ? REEL : 0) }; out[lo] = this.mk(q.x - p.x, q.z - p.z, REEL | (t % 50 < 20 ? JUMP : 0)); return true;
    }
    const safe = on.filter(j => !off.includes(j)); for (const j of on) out[j] = off.includes(j) ? this.climb(j, s, safe) : { mx: 0, mz: 0, b: ANCHOR | (off.some(o => this.puller(o, s, safe) === j) ? REEL : 0) };
    return true;
  }
}

/* ---------- 跑一段（可回档） ---------- */
/** 把全队直接放到路线第 k 个物体上 */
export function placeTeam(L, bot, s, k) {
  const m = bot.m, cs = bot.nodes[k].cs, T = bot.T(cs, s.tick, s), g = bot.grid(cs), e = k < bot.last ? bot.hop(k, s, s.tick).p : l2w(T, 0, 0, 0), used = [];
  for (let j = 0; j < 4; j++) {
    const p = s.players[j]; if (!p.on) continue; let best = null, bc = 1e9;
    for (const c of g.c) { if (c.cost >= 50) continue; const w = l2w(T, c.lx, halfY(cs), c.lz); let cost = hyp(w.x - e.x, w.z - e.z) + c.cost * 5; for (const u of used) { const d = hyp(w.x - u.x, w.z - u.z); if (d < 0.9) cost += (0.9 - d) * 20; } if (cost < bc) { bc = cost; best = w; } }
    best ||= l2w(T, 0, halfY(cs), 0); used.push(best); Object.assign(p, { x: best.x, y: best.y + 0.05, z: best.z, vx: 0, vy: 0, vz: 0, gr: 0, gid: -1, anc: 0, stun: 0, buf: 0, coy: 0, jh: 0 }); m.prog[j] = k;
  }
  s.len.fill(C.CHAIN); m.mv = -1; for (let t = 0; t < 12; t++) step(L, s, [0, 1, 2, 3].map(() => ({ mx: 0, mz: 0, b: ANCHOR })));
}
/** 跑 route 的 [from,to] 段。返回每步的重试次数、用时、卡点。
 *  每次移动最多重试 tries 次；同一步（四个人加起来，含回溯后重来）累计失败超过 tries×2 就判卡死、跳过 */
export function runSegment(L, { from = 0, to, seed = 1, tries = 15, budgetMs = 50000, verbose = false } = {}) {
  const all = L.level.route, end = to ?? all.length - 1, bot = new TeamBot(L, { seed, recover: false, route: all.slice(from, end + 1) }), s = createState(L), t0 = Date.now(); s.tick = seed * 37;
  for (let j = 0; j < 4; j++) addPlayer(L, s, j); placeTeam(L, bot, s, 0);
  const hist = [], rows = bot.nodes.slice(0, -1).map((n, k) => ({ from: n.cs.id, to: bot.nodes[k + 1].cs.id, retry: 0, ticks: 0, why: {}, stuck: false })), base = s.tick, used = rows.map(() => 0), cap = tries * 2; let salt = 1;
  while (!bot.done && Date.now() - t0 < budgetMs) {
    bot.m.mv = -1; let snap = { s: cloneState(s), m: structuredClone(bot.m) }; const k = bot.m.prog[bot.pick(s)], first = snap; let ok = false, n = 0; hist.push(snap); if (hist.length > 4) hist.shift();
    for (; n <= tries && used[k] <= cap && !ok && Date.now() - t0 < budgetMs; n++) {
      if (n) { if (n % 5 === 0 && hist.length > 1) { hist.pop(); snap = hist[hist.length - 1]; } Object.assign(s, cloneState(snap.s)); bot.m = structuredClone(snap.m); bot.reseed(seed * 1000 + ++salt); }
      for (let t = 0; t < 60 * 40; t++) { step(L, s, bot.act(s)); if (bot.ev) break; }
      if (bot.ev?.t === 'moved') ok = true; else { const why = bot.ev ? bot.ev.why : '超时', f = rows[bot.ev?.k ?? k] || rows[k]; used[k]++; f.retry++; f.why[why] = (f.why[why] || 0) + 1; if (verbose) console.log(`  ${f.from}→${f.to} ${bot.ev?.s}号 失败${n + 1}: ${why}`); }
    }
    const r = rows[k]; if (ok) r.ticks += s.tick - snap.s.tick;
    else if (Date.now() - t0 >= budgetMs) break; // 算力预算用完，不算卡死
    else { r.stuck = true; hist.length = 0; Object.assign(s, cloneState(first.s)); bot.m = structuredClone(first.m); let e = k + 1; while (e < bot.last && bot.nodes[e].cs.crumble) e++; placeTeam(L, bot, s, e); }
  }
  if (bot.done && L.finish && end === all.length - 1) for (let t = 0; t < 60 * 15 && !s.fin; t++) step(L, s, bot.act(s)); // 四人走进终点盒
  return { rows, done: bot.done, fin: !!s.fin, ticks: s.tick - base, ms: Date.now() - t0 };
}
/** 不回档地真跑：会摔、会收链自救、会按重来。联机压测的行为就是这个 */
export function runLive(L, { seed = 1, minutes = 20, budgetMs = 45000, lookahead = 1, onTick } = {}) {
  const bot = new TeamBot(L, { seed, lookahead }), s = createState(L), t0 = Date.now(); for (let j = 0; j < 4; j++) addPlayer(L, s, j); let best = 0; const at = [];
  while (!s.fin && !(bot.done && !L.finish) && s.tick < minutes * 3600 && Date.now() - t0 < budgetMs) { step(L, s, bot.act(s)); onTick?.(s, bot); const lo = Math.min(...bot.prog); if (lo > best) { best = lo; at.push([lo, s.tick]); } }
  return { fin: s.fin || (bot.done && !L.finish), best, last: bot.last, falls: s.falls, minutes: s.tick / 3600, ms: Date.now() - t0, at, nodes: bot.nodes.map(n => n.cs.id) };
}

/* ---------- 命令行 ---------- */
async function loadLevel(name) {
  const f = name.startsWith('zone') ? `../shared/level/${name}.js` : `../shared/${name}.js`, mod = (await import(new URL(f, import.meta.url))).default;
  return name.startsWith('zone') ? soloZone(mod) : mod;
}
/** 粗估真人时长：机器人用时 ×1.8（商量、看路、嘴贱），每次失手算 12 秒爬回来，每步再加 2 秒四人磨合 */
const humanSec = (r) => r.ticks / 60 * 1.8 + r.retry * 12 + 2;
async function main() {
  const arg = process.argv.slice(2), num = (k, d) => { const i = arg.indexOf(k); return i >= 0 ? +arg[i + 1] : d; }, name = arg.find((a, i) => !a.startsWith('-') && !/^(--seed|--seeds|--tries)$/.test(arg[i - 1] || '')) || 'level1', seed = num('--seed', 1), seeds = num('--seeds', 3), tries = num('--tries', 15), t0 = Date.now();
  const level = await loadLevel(name), L = compileLevel(level);
  if (arg.includes('--live')) { const r = runLive(L, { seed }); console.log(`${level.name} 不回档试跑：${r.fin ? '通关' : '没通关，最远到 ' + r.nodes[r.best]}，用时 ${r.minutes.toFixed(1)} 分钟（游戏内），全队重来 ${r.falls} 次，计算 ${(r.ms / 1000).toFixed(1)}s`); process.exit(r.fin ? 0 : 1); }
  if (arg.includes('-v')) { const r = runSegment(L, { seed, tries, verbose: true }); console.log(r.done ? '走完' : '没走完', (r.ms / 1000).toFixed(1) + 's'); process.exit(0); }
  // 按区段切：每段从本段 start 跑到下一段 start；每段用几个种子各跑一遍取平均，全部丢进线程池
  const starts = level.route.map((r, i) => /_start$/.test(r.on) ? i : -1).filter(i => i >= 0), segs = starts.map((a, i) => [a, starts[i + 1] ?? level.route.length - 1]), jobs = segs.flatMap(([from, to], z) => Array.from({ length: seeds }, (_, q) => ({ z, name, from, to, seed: seed + q, tries, budgetMs: 25000 }))), res = segs.map(() => []);
  const work = async () => { while (jobs.length) { const j = jobs.shift(); res[j.z].push(await new Promise((ok, no) => { const w = new Worker(fileURLToPath(import.meta.url), { workerData: j }); w.once('message', ok); w.once('error', no); })); } };
  await Promise.all(Array.from({ length: Math.min(8, jobs.length) }, work));
  let total = 0, bot = 0, stuck = 0; const hot = []; console.log(`${level.name} 四人试跑（${seeds} 个种子取平均）\n 平均重试  机器人用时  预计真人   从 -> 到`);
  res.forEach((rs, z) => {
    let sum = 0; rs[0].rows.forEach((r0, k) => {
      const all = rs.map(o => o.rows[k]), r = { retry: all.reduce((a, q) => a + q.retry, 0) / seeds, ticks: all.reduce((a, q) => a + q.ticks, 0) / seeds }, st = all.filter(q => q.stuck).length, h = humanSec(r), why = {}; sum += h; bot += r.ticks / 60; stuck += st;
      for (const q of all) for (const [w, n] of Object.entries(q.why)) why[w] = (why[w] || 0) + n; const top = Object.entries(why).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([w, n]) => `${w}×${n}`).join('，'), line = `${r0.from} -> ${r0.to}`;
      if (st || r.retry >= 5) hot.push(`${line}：平均重试 ${r.retry.toFixed(1)}${st ? `，${st}/${seeds} 次卡死` : ''}（${top}）`);
      console.log(`${st ? '✗' : r.retry >= 5 ? '▲' : ' '} ${r.retry.toFixed(1).padStart(6)}  ${(r.ticks / 60).toFixed(1).padStart(8)}s ${h.toFixed(0).padStart(8)}s   ${line}${st ? `   ← ${st}/${seeds} 次卡死，已跳过` : ''}${top ? '   [' + top + ']' : ''}`);
    });
    total += sum; console.log(`  —— ${level.zones[z]?.name || '第' + (z + 1) + '段'}：${rs.filter(o => o.done && !o.rows.some(q => q.stuck)).length}/${seeds} 次没靠跳过就走完${rs.some(o => o.fin) ? `，${rs.filter(o => o.fin).length}/${seeds} 次触发通关` : ''}，预计真人 ${(sum / 60).toFixed(1)} 分钟\n`);
  });
  console.log(`合计：机器人 ${(bot / 60).toFixed(1)} 分钟，预计真人 ${(total / 60).toFixed(0)} 分钟（粗估，第一次玩可能翻倍），卡死 ${stuck} 次，用时 ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  if (hot.length) console.log('需要留意的步骤：\n  ' + hot.join('\n  ')); process.exit(stuck ? 1 : 0);
}
if (!isMainThread && workerData?.name) { const w = workerData, L = compileLevel(await loadLevel(w.name)); parentPort.postMessage(runSegment(L, w)); }
else if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
