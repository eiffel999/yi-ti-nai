// 关卡验收：node tools/check-level.mjs zone1   或   node tools/check-level.mjs level1
// 用真实物理让“笨机器人”逐步试跳 route，每步 60 次，报告成功率；并检查铁链够不够长、区段规则。
import { compileLevel, createState, addPlayer, step, cloneState, solidTransform } from '../shared/sim.js';
import { soloZone } from '../shared/level/assemble.js'; import { C, BTN } from '../shared/constants.js';
const name = process.argv[2] || 'level1', verbose = process.argv.includes('-v'), TRIES = 60;
const mod = (await import(name.startsWith('zone') ? `../shared/level/${name}.js` : `../shared/${name}.js`)).default;
const level = name.startsWith('zone') ? soloZone(mod) : mod, L = compileLevel(level);
let seed = 12345; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
let bad = 0, warn = 0; const FAIL = m => { bad++; console.log('✗', m); }, WARN = m => { warn++; console.log('!', m); };
const topOf = (cs, T, lx, lz) => { const hy = cs.type === 'sph' ? cs.r : cs.hy, m = T.m; return { x: T.x + m[0] * lx + m[1] * hy + m[2] * lz, y: T.y + m[3] * lx + m[4] * hy + m[5] * lz, z: T.z + m[6] * lx + m[7] * hy + m[8] * lz }; };
const nearest = (cs, T, p, inset) => { // 顶面上离 p 最近的点
  const m = T.m, dx = p.x - T.x, dy = (p.y ?? T.y) - T.y, dz = p.z - T.z; let lx = m[0] * dx + m[3] * dy + m[6] * dz, lz = m[2] * dx + m[5] * dy + m[8] * dz;
  if (cs.type === 'box') { const a = Math.max(0, cs.hx - inset), b = Math.max(0, cs.hz - inset); lx = Math.max(-a, Math.min(a, lx)); lz = Math.max(-b, Math.min(b, lz)); }
  else { const r = Math.hypot(lx, lz), a = Math.max(0, cs.r - inset); if (r > a) { lx *= a / r; lz *= a / r; } } return topOf(cs, T, lx, lz); };
const TF = (cs, t, dv = 0) => solidTransform(cs, t, dv);
const dvOf = (cs, s) => cs.drive ? s.dr[cs.di] : 0;
const log = []; // --trace 步号：回放三次该步的轨迹
function attempt(a, b, ra, rb, tr) {
  const s = createState(L); s.tick = Math.floor(rnd() * 60 * 40); addPlayer(L, s, 0); const p = s.players[0], P = L.plates.length;
  const A = topOf(a, TF(a, s.tick, a.drive ? 1 : 0), ...(ra.at || [0, 0])); p.x = A.x; p.y = A.y + 0.05; p.z = A.z; for (const d of L.drives) s.dr[d.di] = 1; if (P) for (const pl of L.plates) s.pl[pl.pi] = 1;
  const inset = rnd() * 0.35 - 0.1, eager = 0.75 + rnd() * 0.3, hold = rnd() < 0.8 ? 40 : 8 + rnd() * 12, landIn = 0.25 + rnd() * 0.3, maxT = 60 * 14; let air = 0; const evs = [];
  for (let i = 0; i < maxT; i++) {
    if (P) for (const pl of L.plates) s.pl[pl.pi] = pl.plate.latch ? 1 : s.pl[pl.pi]; for (const d of L.drives) s.dr[d.di] = Math.max(s.dr[d.di], 1);
    const Tb = TF(b, s.tick + (p.gr ? 25 : 12), 1), tgt = a === b ? topOf(b, Tb, ...(rb.at || [0, 0])) : nearest(b, Tb, p, Math.min(landIn + 0.3, b.type === 'box' ? Math.min(b.hx, b.hz) : b.r)); let gx, gz, jump = 0;
    if (a === b) { gx = tgt.x - p.x; gz = tgt.z - p.z; if (p.gr && p.gid === b.i && Math.hypot(gx, gz) < 0.4) return true; }
    else if (p.gr && p.gid === b.i) return true;
    else if (p.gr) {
      const Ta = TF(a, s.tick, 1), off = nearest(a, Ta, tgt, inset); gx = off.x - p.x; gz = off.z - p.z; const d = Math.hypot(gx, gz), D = Math.hypot(tgt.x - p.x, tgt.z - p.z), dy = tgt.y - p.y;
      const reach = a.bounce || b.wind || ra.boost ? 99 : dy > 1.65 ? -1 : (0.383 + Math.sqrt(Math.max(0, 2 * (1.72 - dy) / 28.8))) * C.SPEED * eager + 0.25;
      const nb = nearest(b, Tb, p, 0), hug = Math.hypot(nb.x - p.x, nb.z - p.z) < 0.75 && dy > 0.2; // 目标就立在脚边：贴着直接跳
      if (hug && D < reach) { gx = tgt.x - p.x; gz = tgt.z - p.z; jump = i % 20 < 2 ? 0 : 1; } else if (d < 0.4) { if (D < reach) { gx = tgt.x - p.x; gz = tgt.z - p.z; if (Math.hypot(p.vx, p.vz) > 2.5 || D < 1.6) jump = 1; } else if (d < 0.2) gx = gz = 0; }
      if (ra.wait && i < ra.wait * 60) { gx = gz = 0; jump = 0; }
      if (p.gid !== a.i && p.gid >= 0 && i > 60 && !(rb.free)) { if (p.y < A.y - 3) return false; }
    } else { gx = tgt.x - p.x; gz = tgt.z - p.z; air++; jump = p.jh && air < hold ? 1 : 0; if (Math.hypot(gx, gz) < 0.15) gx = gz = 0; }
    if (p.gr) air = 0; const d = Math.hypot(gx, gz), k = d > 0.35 ? 1 / d : d > 0.03 ? 1 / 0.35 : 0;
    step(L, s, [{ mx: Math.round(gx * k * 127), mz: Math.round(gz * k * 127), b: jump ? BTN.JUMP : 0 }], evs);
    if (tr) { if (i % 6 === 0) log.push(`${p.x.toFixed(1)},${p.y.toFixed(2)},${p.z.toFixed(1)}[${p.gr ? L.solids[p.gid]?.id : '空'}]`); for (const e of evs) log.push(`<${e.t} ${e.id || ''}>`); }
    if (b.bounce && a !== b && evs.some(e => e.t === 'bounce' && e.id === b.id)) return true; evs.length = 0; // 弹床一碰就弹，碰到即算到达
    if (p.y < Math.min(A.y, TF(b, s.tick, 1).y) - 5 || s.falls) return false;
  }
  return false;
}
// —— 静态规则
const ids = L.byId; if (name.startsWith('zone')) {
  for (const cs of L.solids) if (!/^(ground|wall|exit)/.test(cs.id) && (Math.max(Math.abs(cs.lo[0]), Math.abs(cs.hi[0]), Math.abs(cs.lo[2]), Math.abs(cs.hi[2])) > 18)) FAIL(`${cs.id} 超出水平范围 ±18`);
  if (Math.hypot(mod.exit[0], mod.exit[2]) > 11) FAIL('exit 水平偏移超过 11'); const st = mod.solids.find(s => s.id === 'start'); if (!st || Math.abs(st.pos[1] + st.size[1] / 2) > 0.01 || st.pos[0] || st.pos[2]) FAIL("需要 id 为 start、顶面在 (0,0,0) 的起始平台");
}
for (const r of level.route) if (!ids.has(r.on)) FAIL('route 引用了不存在的物体 ' + r.on);
if (bad) process.exit(1);
const t0 = Date.now(); console.log(`${level.name}: ${L.solids.length} 个物体, ${level.route.length} 步路线, 高 ${level.top.toFixed(1)} m\n 步  成功率  高差   链距  从 -> 到`);
const ti = process.argv.indexOf('--trace'); if (ti > 0) { const i = +process.argv[ti + 1], ra = level.route[i], rb = level.route[i + 1]; for (let k = 0; k < 3; k++) { log.length = 0; const r = attempt(ids.get(ra.on), ids.get(rb.on), ra, rb, true); console.log(`\n${ra.on} -> ${rb.on} 第${k + 1}次 ${r ? '成功' : '失败'}\n` + log.slice(0, 45).join(' ')); } process.exit(0); }
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? +process.argv[i + 1] : d; }, from = arg('--from', 0), to = arg('--to', 1e9); // 整关可拆成几份并行
let hard = 0; for (let i = from; i + 1 < level.route.length && i < to; i++) {
  const ra = level.route[i], rb = level.route[i + 1], a = ids.get(ra.on), b = ids.get(rb.on); let win = 0; for (let k = 0; k < TRIES; k++) if (attempt(a, b, ra, rb)) win++;
  let span = 1e9, sdy = 0; for (let k = 0; k < 200; k++) { const t = k * 13, Ta = TF(a, t, 1), Tb = TF(b, t, 1), q = nearest(a, Ta, Tb, 0.4), w = nearest(b, Tb, q, 0.5), d = Math.hypot(q.x - w.x, q.y - w.y, q.z - w.z); if (d < span) { span = d; sdy = w.y - q.y; } }
  const rate = win / TRIES, line = `${String(i).padStart(3)}  ${(rate * 100).toFixed(0).padStart(4)}%  ${sdy.toFixed(2).padStart(6)}  ${span.toFixed(2).padStart(5)}  ${ra.on} -> ${rb.on}`;
  if (rate < 0.1 && !rb.skipCheck) FAIL(line + '   ← 机器人几乎过不去'); else if (span > 4.4 && a !== b && !ra.boost && !a.bounce) FAIL(line + '   ← 铁链不够长'); else if (rate < 0.35) { hard++; console.log('▲', line); } else console.log(' ', line);
}
console.log(`\n结果：${bad} 个必须修, ${warn} 个提醒, ${hard} 步偏难, 用时 ${((Date.now() - t0) / 1000).toFixed(1)}s`); process.exit(bad ? 1 : 0);
