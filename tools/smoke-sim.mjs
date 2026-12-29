// 物理冒烟测试：站立、跳高、跳远、吊人、收链、蹲地、边缘、回滚一致性、性能
import { compileLevel, createState, addPlayer, step, cloneState, packState, unpackState, linkPath } from '../shared/sim.js';
import { plat, disc } from '../shared/level/helpers.js';
import { C, BTN } from '../shared/constants.js';
let bad = 0; const ok = (n, c, x = '') => { console.log((c ? 'OK  ' : 'FAIL ') + n, x); if (!c) bad++; };
const base = { spawn: [0, 0, 0], checkpoints: [], solids: [plat('g', 0, 0, 0, 12, 12), plat('mv', 20, 0, 0, 4, 4, { move: { to: [0, 6, 0], period: 6 } }), disc('sp', 40, 0, 0, 5, { spin: { speed: 60 } }), plat('low', 0, -30, 0, 80, 80)] };
const I = (mx = 0, mz = 0, b = 0) => ({ mx: mx * 127, mz: mz * 127, b });
const run = (L, s, n, f, ev) => { for (let i = 0; i < n; i++) step(L, s, f(i), ev); };
const L = compileLevel(base);
{ const s = createState(L); addPlayer(L, s, 0); run(L, s, 60, () => [I()]); const p = s.players[0]; ok('站稳', p.gr && Math.abs(p.y) < 0.01, p.y);
  let top = 0; for (let i = 0; i < 60; i++) { step(L, s, [I(0, 0, i < 40 ? 1 : 0)]); top = Math.max(top, p.y); } ok('跳高', top > 1.6 && top < 1.9, top.toFixed(2));
  p.x = -5; run(L, s, 60, () => [I(1)]); const x0 = p.x; let air = 0, xa = 0; for (let i = 0; i < 80; i++) { step(L, s, [I(1, 0, 1)]); if (!p.gr) { if (!air) xa = p.x; air++; } else if (air) break; } console.log('     跑跳距离', (p.x - xa).toFixed(2), '滞空', (air / 60).toFixed(2)); }
{ const s = createState(L); addPlayer(L, s, 0); addPlayer(L, s, 1); const [a, b] = s.players; a.x = 4.9; a.y = 0; b.x = 7.2; b.y = 0;
  run(L, s, 180, () => [I(0, 0, BTN.ANCHOR), I()]); const d = linkPath(L, s, a, b).d; ok('蹲地拉得住', a.gr && b.y < -3 && Math.abs(d - C.CHAIN) < 0.05, `a.x=${a.x.toFixed(2)} b.y=${b.y.toFixed(2)} d=${d.toFixed(3)}`);
  const s2 = cloneState(s); let t = 0; while (s2.players[0].gr && t < 1200) { step(L, s2, [I(), I()]); t++; } console.log('     站着不蹲，被拖下去用时', (t / 60).toFixed(1), 's');
  run(L, s, 240, () => [I(0, 0, BTN.ANCHOR), I(0, 0, BTN.REEL)]); console.log('     自己爬链后 b.y=', b.y.toFixed(2), 'len', s.len[0].toFixed(2)); run(L, s, 120, () => [I(0, 0, BTN.ANCHOR), I(-1, 0, BTN.REEL)]); ok('能爬回平台', b.gr && b.y > -0.1, b.y.toFixed(2)); }
{ const s = createState(L); addPlayer(L, s, 0); const p = s.players[0]; p.x = 20; p.y = 0.2; let ug = 0; run(L, s, 60, () => [I()]); for (let i = 0; i < 360; i++) { step(L, s, [I()]); if (!p.gr) ug++; } ok('跟着升降台', ug < 4, 'ungrounded ' + ug);
  p.x = 43; p.y = 0.2; p.z = 0; p.vx = p.vy = p.vz = 0; p.gr = 0; run(L, s, 90, () => [I()]); const r = Math.hypot(p.x - 40, p.z); ok('跟着转盘', p.gr && Math.abs(r - 3) < 0.4, r.toFixed(2)); }
{ const s = createState(L); for (let i = 0; i < 4; i++) addPlayer(L, s, i); const rnd = (() => { let x = 7; return () => (x = (x * 16807) % 2147483647) / 2147483647; })(); const ins = Array.from({ length: 900 }, () => [0, 1, 2, 3].map(() => I(Math.round(rnd() * 2 - 1), Math.round(rnd() * 2 - 1), rnd() < .3 ? 1 : 0)));
  let mid; for (let i = 0; i < 900; i++) { if (i === 400) mid = cloneState(s); step(L, s, ins[i]); } const e = JSON.stringify(packState(s)); for (let i = 400; i < 900; i++) step(L, mid, ins[i]); ok('回滚重算一致', JSON.stringify(packState(mid)) === e);
  ok('打包往返', JSON.stringify(packState(unpackState(packState(s)))) === e, e.length + ' 字节'); ok('无 NaN', !/null|NaN/.test(e));
  const t0 = performance.now(); for (let i = 0; i < 20000; i++) step(L, s, ins[i % 900]); console.log('     性能 µs/tick', ((performance.now() - t0) / 20).toFixed(1)); }
{ // 收链爬回：不同平台厚度、蹲的位置、吊的人往里推/往外推/不动，都必须能上来
  const miss = []; let n = 0, slow = 0; for (const h of [0.3, 0.5, 1, 2.5]) for (const edge of [0.3, 0.5, 0.8, 1.5, 3]) for (const push of [-1, 0, 1]) for (const who of [0, 1]) {
    const M = compileLevel({ spawn: [0, 0, 0], checkpoints: [], solids: [plat('p', 0, 0, 0, 10, 10, { h }), plat('low', 0, -40, 0, 60, 60)] }), s = createState(M); addPlayer(M, s, 0); addPlayer(M, s, 1); const [a, b] = s.players; a.x = 5 - edge; a.y = 0; a.z = 0.3; b.x = 5.6; b.y = -1.5; b.z = 0;
    run(M, s, 90, () => [I(0, 0, BTN.ANCHOR), I()]); let t = 0; while (t < 720 && !(b.gr && b.y > -0.1)) { const near = b.y > -1.4; step(M, s, [I(0, 0, BTN.ANCHOR | (who ? 0 : BTN.REEL)), I(near && push === 0 ? 0 : push, 0, who ? BTN.REEL : 0)]); t++; } n++; slow = Math.max(slow, t); if (t >= 720) miss.push(`厚${h} 边${edge} 推${push} ${who ? '自己收' : '队友收'} y=${b.y.toFixed(2)}`); }
  ok('收链爬回 ' + (n - miss.length) + '/' + n, !miss.length, miss.length ? '\n     ' + miss.slice(0, 14).join('\n     ') : '最慢 ' + (slow / 60).toFixed(1) + 's'); }
process.exit(bad ? 1 : 0);
