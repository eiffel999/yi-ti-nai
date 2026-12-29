// 确定性物理：服务器权威运行，客户端用同一份代码做预测/回滚。
// 只允许依赖 constants.js，不允许用 Math.random / Date / DOM。
import { C, DT, BTN, MAX_PLAYERS } from './constants.js';

const D2R = Math.PI / 180, TAU = Math.PI * 2;
const OFFS = [C.R, C.H / 2, C.H - C.R]; // 三个碰撞球

/* ---------------- 关卡编译 ---------------- */
function eulerYXZ(rx, ry, rz) {
  const cx = Math.cos(rx), sx = Math.sin(rx), cy = Math.cos(ry), sy = Math.sin(ry), cz = Math.cos(rz), sz = Math.sin(rz);
  return [cy * cz + sy * sx * sz, sy * sx * cz - cy * sz, sy * cx,
          cx * sz, cx * cz, -sx,
          cy * sx * sz - sy * cz, sy * sz + cy * sx * cz, cy * cx];
}
function mul(a, b) {
  const o = new Array(9);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c];
  return o;
}
function axisRot(axis, a) {
  return axis === 'x' ? eulerYXZ(a, 0, 0) : axis === 'z' ? eulerYXZ(0, 0, a) : eulerYXZ(0, a, 0);
}
const smooth = (u) => u * u * (3 - 2 * u);
function pingpong(t, m) { // 0..1..0，两端停 pause 秒
  const pause = m.pause || 0, period = m.period, full = period + 2 * pause;
  let u = ((t / full + (m.phase || 0)) % 1 + 1) % 1 * full;
  const half = period / 2;
  if (u < half) return smooth(u / half);
  u -= half; if (u < pause) return 1;
  u -= pause; if (u < half) return 1 - smooth(u / half);
  return 0;
}

/** 求物体在 tick 时刻的位姿。drive 是 0..1 的机关进度。返回 {x,y,z,m(9, 行主序)} */
export function solidTransform(cs, tick, drive = 0) {
  const t = tick * DT; let [x, y, z] = cs.pos, m = cs.m0;
  if (cs.move) { const k = pingpong(t, cs.move), d = cs.move.to; x += d[0] * k; y += d[1] * k; z += d[2] * k; }
  if (cs.orbit) {
    const o = cs.orbit, a = (o.phase || 0) * TAU + t * o.speed * D2R, c = Math.cos(a) * o.radius, s = Math.sin(a) * o.radius;
    if (o.plane === 'xy') { x += c; y += s; } else if (o.plane === 'zy') { z += c; y += s; } else { x += c; z += s; }
  }
  if (cs.spin) m = mul(m, axisRot(cs.spin.axis || 'y', ((cs.spin.phase || 0) * TAU + t * cs.spin.speed * D2R) % TAU));
  if (cs.swing) {
    const w = cs.swing, a = w.amp * D2R * Math.sin(TAU * (t / w.period + (w.phase || 0))), arm = w.arm || 0;
    m = mul(m, axisRot(w.axis || 'z', a));
    x += -m[1] * arm; y += arm - m[4] * arm; z += -m[7] * arm;
  }
  if (cs.drive) { const k = smooth(drive), d = cs.drive.to; x += d[0] * k; y += d[1] * k; z += d[2] * k; }
  return { x, y, z, m };
}

const BUCKET = 4;
export function compileLevel(level) {
  const solids = [], byId = new Map(), crumbles = [], plates = [], drives = [];
  for (const s of level.solids) {
    const cs = { ...s, i: solids.length, type: s.type || 'box' };
    if (byId.has(cs.id)) throw new Error('重复的物体 id: ' + cs.id);
    if (!cs.id) throw new Error('物体缺少 id: ' + JSON.stringify(s));
    const rot = s.rot || [0, 0, 0];
    cs.m0 = eulerYXZ(rot[0] * D2R, rot[1] * D2R, rot[2] * D2R);
    if (cs.type === 'box') { cs.hx = s.size[0] / 2; cs.hy = s.size[1] / 2; cs.hz = s.size[2] / 2; cs.rad = Math.hypot(cs.hx, cs.hy, cs.hz); }
    else if (cs.type === 'cyl') { cs.r = s.size[0]; cs.hy = s.size[1] / 2; cs.rad = Math.hypot(cs.r, cs.hy); } // size:[半径, 高]
    else if (cs.type === 'sph') { cs.r = s.size[0]; cs.rad = cs.r; }
    else throw new Error('未知类型 ' + cs.type);
    cs.dyn = !!(cs.move || cs.spin || cs.swing || cs.orbit || cs.drive);
    if (cs.crumble) { cs.ci = crumbles.length; crumbles.push(cs); }
    if (cs.plate) { cs.pi = plates.length; plates.push(cs); }
    if (cs.drive) { cs.di = drives.length; drives.push(cs); }
    // 包围范围（对运动采样）
    let lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    const n = cs.dyn ? 128 : 1;
    const per = cs.move ? cs.move.period + 2 * (cs.move.pause || 0) : cs.swing ? cs.swing.period : cs.orbit ? 360 / Math.abs(cs.orbit.speed) : 1;
    for (let k = 0; k < n; k++) for (const dv of cs.drive ? [0, 1] : [0]) {
      const T = solidTransform(cs, k / n * per * 60, dv);
      const e = cs.type === 'box' && !cs.spin && !cs.swing
        ? [0, 1, 2].map(r => Math.abs(T.m[r * 3]) * cs.hx + Math.abs(T.m[r * 3 + 1]) * cs.hy + Math.abs(T.m[r * 3 + 2]) * cs.hz)
        : [cs.rad, cs.rad, cs.rad];
      [T.x, T.y, T.z].forEach((v, a) => { lo[a] = Math.min(lo[a], v - e[a]); hi[a] = Math.max(hi[a], v + e[a]); });
    }
    cs.lo = lo; cs.hi = hi;
    if (!cs.dyn) cs.T0 = solidTransform(cs, 0, 0);
    cs.stamp = -1; cs.sd = -1; cs.TA = null; cs.TB = null;
    solids.push(cs); byId.set(cs.id, cs);
  }
  const plateIdx = new Map(plates.map(p => [p.id, p.pi]));
  for (const d of drives) { if (!plateIdx.has(d.drive.plate)) throw new Error(d.id + ' 的 drive.plate 不存在: ' + d.drive.plate); d.dp = plateIdx.get(d.drive.plate); }
  let ymin = 1e9, ymax = -1e9; for (const s of solids) { ymin = Math.min(ymin, s.lo[1]); ymax = Math.max(ymax, s.hi[1]); }
  const nb = Math.ceil((ymax - ymin) / BUCKET) + 3, buckets = Array.from({ length: nb }, () => []);
  for (const s of solids) for (let b = Math.max(0, Math.floor((s.lo[1] - ymin) / BUCKET)); b <= Math.min(nb - 1, Math.floor((s.hi[1] - ymin) / BUCKET)); b++) buckets[b].push(s);
  return { level, solids, byId, crumbles, plates, drives, buckets, ymin, nb, killY: level.killY ?? ymin - 15,
    winds: level.winds || [], checkpoints: level.checkpoints || [], finish: level.finish, spawn: level.spawn };
}

/* ---------------- 状态 ---------------- */
export const PF = ['on', 'x', 'y', 'z', 'vx', 'vy', 'vz', 'yaw', 'gr', 'gid', 'gvx', 'gvy', 'gvz', 'coy', 'buf', 'jh', 'anc', 'reel', 'stun', 'pb'];
const newPlayer = () => { const p = {}; for (const k of PF) p[k] = 0; p.gid = -1; return p; };

/** opts: {checkpoints:true, sour:false}  sour=过期酸奶上涨模式 */
export function createState(L, opts = {}) {
  return { tick: 0, players: Array.from({ length: MAX_PLAYERS }, newPlayer), len: new Array(MAX_PLAYERS).fill(C.CHAIN),
    cr: L.crumbles.map(() => 0), pl: L.plates.map(() => 0), dr: L.drives.map(() => 0),
    cp: -1, fin: 0, rst: 0, start: 0, falls: 0, useCp: opts.checkpoints === false ? 0 : 1, sour: opts.sour ? 1 : 0, sy: L.spawn[1] - 14 };
}
const SF = ['tick', 'cp', 'fin', 'rst', 'start', 'falls', 'useCp', 'sour', 'sy'];
export function cloneState(s) {
  const o = { players: s.players.map(p => { const q = {}; for (const k of PF) q[k] = p[k]; return q; }), len: s.len.slice(), cr: s.cr.slice(), pl: s.pl.slice(), dr: s.dr.slice() };
  for (const k of SF) o[k] = s[k];
  return o;
}
const rd = (v) => Math.round(v * 1e4) / 1e4;
export function packState(s) { return [SF.map(k => rd(s[k])), s.players.map(p => p.on ? PF.map(k => rd(p[k])) : 0), s.len.map(rd), s.cr, s.pl, s.dr.map(rd)]; }
export function unpackState(a) {
  const s = { players: a[1].map(v => { const p = newPlayer(); if (v) PF.forEach((k, i) => p[k] = v[i]); return p; }), len: a[2].slice(), cr: a[3].slice(), pl: a[4].slice(), dr: a[5].slice() };
  SF.forEach((k, i) => s[k] = a[0][i]);
  return s;
}

/** 当前生效的铁链：[{a,b,i}]，相邻的在线玩家之间一条 */
export function linksOf(s) {
  const r = []; let prev = -1;
  for (let i = 0; i < MAX_PLAYERS; i++) if (s.players[i].on) { if (prev >= 0) r.push({ a: prev, b: i, i: prev }); prev = i; }
  return r;
}
export function respawnPoint(L, s) { return s.useCp && s.cp >= 0 ? L.checkpoints[s.cp].pos : L.spawn; }
function placeAt(p, slot, pos) {
  const on = p.on; for (const k of PF) p[k] = 0; p.on = on; p.gid = -1;
  p.x = pos[0] + (slot - 1.5) * 1.0; p.y = pos[1] + 0.3; p.z = pos[2];
}
export function addPlayer(L, s, slot) {
  const p = s.players[slot]; let near = null, bd = 9;
  s.players.forEach((q, i) => { if (q.on && Math.abs(i - slot) < bd) { bd = Math.abs(i - slot); near = q; } });
  p.on = 1; placeAt(p, slot, respawnPoint(L, s));
  if (near) { p.x = near.x; p.y = near.y + C.H + 0.2; p.z = near.z; } // 中途加入：掉在邻居头上
  s.len[slot] = C.CHAIN; for (const l of linksOf(s)) s.len[l.i] = C.CHAIN;
}
export function removePlayer(s, slot) { s.players[slot].on = 0; for (const l of linksOf(s)) s.len[l.i] = C.CHAIN; }
export function respawnTeam(L, s) {
  const at = respawnPoint(L, s);
  s.players.forEach((p, i) => { if (p.on) placeAt(p, i, at); });
  s.len.fill(C.CHAIN); s.sy = Math.min(s.sy, at[1] - 14); s.rst = 0; s.falls++;
}

/* ---------------- 单步 ---------------- */
function prep(cs, s) { // 准备好当前 tick(TA) 与上一 tick(TB) 的位姿
  if (!cs.dyn) { cs.TA = cs.TB = cs.T0; return; }
  const dv = cs.drive ? s.dr[cs.di] : 0, pv = cs.drive ? (cs.prevDr ?? dv) : 0;
  if (cs.stamp === s.tick && cs.sd === dv && cs.sp === pv) return;
  cs.TA = solidTransform(cs, s.tick, dv); cs.TB = solidTransform(cs, s.tick - 1, pv); cs.stamp = s.tick; cs.sd = dv; cs.sp = pv;
}
export function crumbleGone(cs, s) { // 碎掉期间没有碰撞
  if (!cs.crumble) return false; const t0 = s.cr[cs.ci]; if (!t0) return false;
  const e = (s.tick - t0) * DT; return e >= cs.crumble.delay && e < cs.crumble.delay + cs.crumble.respawn;
}
const V = [0, 0, 0];
function surfVel(cs, x, y, z, grip = 1) { // 物体表面某点速度（含传送带）
  if (cs.dyn) {
    const A = cs.TA, B = cs.TB, dx = x - A.x, dy = y - A.y, dz = z - A.z, m = A.m, n = B.m;
    const lx = m[0] * dx + m[3] * dy + m[6] * dz, ly = m[1] * dx + m[4] * dy + m[7] * dz, lz = m[2] * dx + m[5] * dy + m[8] * dz;
    V[0] = (x - (B.x + n[0] * lx + n[1] * ly + n[2] * lz)) / DT; V[1] = (y - (B.y + n[3] * lx + n[4] * ly + n[5] * lz)) / DT; V[2] = (z - (B.z + n[6] * lx + n[7] * ly + n[8] * lz)) / DT;
  } else V[0] = V[1] = V[2] = 0;
  if (cs.belt) { const m = cs.TA.m, b = cs.belt, u = b[0] * grip, v = b[1] * grip; V[0] += m[0] * u + m[2] * v; V[1] += m[3] * u + m[5] * v; V[2] += m[6] * u + m[8] * v; }
  return V;
}
const N = { x: 0, y: 0, z: 0, d: 0 };
function sphereHit(cs, cx, cy, cz, R) {
  const T = cs.TA, m = T.m, dx = cx - T.x, dy = cy - T.y, dz = cz - T.z;
  if (dx * dx + dy * dy + dz * dz > (cs.rad + R) * (cs.rad + R)) return false;
  const lx = m[0] * dx + m[3] * dy + m[6] * dz, ly = m[1] * dx + m[4] * dy + m[7] * dz, lz = m[2] * dx + m[5] * dy + m[8] * dz;
  let nx, ny, nz, dep;
  if (cs.type === 'sph') {
    const d = Math.hypot(lx, ly, lz) || 1e-6; if (d > cs.r + R) return false; nx = lx / d; ny = ly / d; nz = lz / d; dep = cs.r + R - d;
  } else {
    let qx, qy, qz, rr = 0;
    if (cs.type === 'box') { qx = Math.max(-cs.hx, Math.min(cs.hx, lx)); qy = Math.max(-cs.hy, Math.min(cs.hy, ly)); qz = Math.max(-cs.hz, Math.min(cs.hz, lz)); }
    else { rr = Math.hypot(lx, lz); const k = rr > cs.r ? cs.r / rr : 1; qx = lx * k; qz = lz * k; qy = Math.max(-cs.hy, Math.min(cs.hy, ly)); }
    const ex = lx - qx, ey = ly - qy, ez = lz - qz, d2 = ex * ex + ey * ey + ez * ez;
    if (d2 > R * R) return false;
    if (d2 > 1e-10) { const d = Math.sqrt(d2); nx = ex / d; ny = ey / d; nz = ez / d; dep = R - d; }
    else { // 球心在内部：沿最浅方向推出
      const py = cs.hy - Math.abs(ly);
      if (cs.type === 'box') {
        const px = cs.hx - Math.abs(lx), pz = cs.hz - Math.abs(lz); nx = ny = nz = 0;
        if (py <= px && py <= pz) { ny = ly >= 0 ? 1 : -1; dep = R + py; } else if (px <= pz) { nx = lx >= 0 ? 1 : -1; dep = R + px; } else { nz = lz >= 0 ? 1 : -1; dep = R + pz; }
      } else { const pr = cs.r - rr; if (py <= pr) { nx = nz = 0; ny = ly >= 0 ? 1 : -1; dep = R + py; } else { ny = 0; const k = rr || 1; nx = lx / k; nz = lz / k; dep = R + pr; } }
    }
  }
  N.x = m[0] * nx + m[1] * ny + m[2] * nz; N.y = m[3] * nx + m[4] * ny + m[5] * nz; N.z = m[6] * nx + m[7] * ny + m[8] * nz; N.d = dep;
  return true;
}

function gather(L, s, p, out) {
  out.length = 0;
  const b0 = Math.max(0, Math.floor((p.y - 1 - L.ymin) / BUCKET)), b1 = Math.min(L.nb - 1, Math.floor((p.y + C.H + 1 - L.ymin) / BUCKET));
  for (let b = b0; b <= b1; b++) for (const cs of L.buckets[b]) {
    if (p.x + 1.2 < cs.lo[0] || p.x - 1.2 > cs.hi[0] || p.z + 1.2 < cs.lo[2] || p.z - 1.2 > cs.hi[2] || p.y + C.H + 1 < cs.lo[1] || p.y - 1 > cs.hi[1]) continue;
    if (b > b0 && out.includes(cs)) continue;
    if (cs.ghost || crumbleGone(cs, s)) continue;
    prep(cs, s); out.push(cs);
  }
}

function collide(p, w, cs, s, slot, ev) {
  for (let k = 0; k < 3; k++) {
    if (!sphereHit(cs, p.x, p.y + OFFS[k], p.z, C.R)) continue;
    const nx = N.x, ny = N.y, nz = N.z, dep = N.d;
    if (k === 0 && ny > 0.5) { // 脚踩地
      surfVel(cs, p.x, p.y, p.z, p.anc ? C.BELT_GRIP : 1);
      const rvy = p.vy - (cs.dyn ? V[1] : 0);
      if (p.vy > 1 && rvy > 0.5) { p.y += Math.min(dep, 0.02); continue; }
      p.y += Math.min(dep / ny, 0.5);
      if (cs.bounce && !(w.b & BTN.ANCHOR)) {
        p.vy = cs.bounce; p.gr = 0; p.coy = 0; p.jh = 0; w.bounced = 1; w.ground = null; ev?.push({ t: 'bounce', s: slot, id: cs.id }); return;
      }
      if (w.bounced) return;
      if (!w.was && !w.ground) { const hit = -rvy; p.vx -= V[0]; p.vz -= V[2]; if (hit > 3) ev?.push({ t: 'land', s: slot, v: hit, id: cs.id }); }
      w.ground = cs; p.gvx = V[0]; p.gvy = V[1]; p.gvz = V[2]; if (p.vy < 0) p.vy = 0;
      // 踩在很陡的斜面上会往下出溜
    } else {
      p.x += nx * dep; p.y += ny * dep; p.z += nz * dep;
      if (ny < -0.35 && w.up) w.roof = 1;
      surfVel(cs, p.x, p.y + OFFS[k], p.z);
      const vn = (p.vx - V[0]) * nx + (p.vy - V[1]) * ny + (p.vz - V[2]) * nz;
      if (vn < 0) { p.vx -= vn * nx; p.vy -= vn * ny; p.vz -= vn * nz; }
      if (cs.knock && Math.abs(V[0]) + Math.abs(V[1]) + Math.abs(V[2]) > 0.8 && !p.stun) {
        p.vx = nx * cs.knock; p.vz = nz * cs.knock; p.vy = Math.max(p.vy, cs.knock * 0.45); p.stun = C.STUN; ev?.push({ t: 'knock', s: slot, id: cs.id });
      }
      // 差一点点没跳上去：自动蹭上平台
      if (!w.was && !w.bounced && ny > -0.3 && ny < 0.5 && cs.type !== 'sph' && !cs.noLedge && cs.TA.m[4] > 0.95) {
        const up = cs.TA.y + cs.hy - p.y;
        if (up > 0.02 && up <= (w.up ? 1.3 : C.LEDGE) && (w.up || w.mx * nx + w.mz * nz < -0.25) && p.vy < 4.2 && p.vy > -9) { p.vy = 4.2; ev?.push({ t: 'ledge', s: slot }); }
      }
    }
  }
}

const cand = Array.from({ length: MAX_PLAYERS }, () => []);
const W = Array.from({ length: MAX_PLAYERS }, () => ({}));
const weight = (p) => p.anc ? 0 : p.gr ? C.W_GROUND : 1;

/** 推进一个 tick。inputs[slot] = {mx,mz(-127..127 整数，世界坐标方向), b(按键位)}。events 可选，收集音效/特效事件 */
export function step(L, s, inputs, ev) {
  s.tick++;
  // 机关进度（用上一 tick 的踩踏结果）
  for (const d of L.drives) {
    const on = s.pl[d.dp]; d.prevDr = s.dr[d.di]; const sp = DT / (d.drive.time || 2);
    s.dr[d.di] = Math.max(0, Math.min(1, s.dr[d.di] + (on ? sp : -sp * (d.drive.back ?? 1))));
  }
  let nOn = 0;
  for (let i = 0; i < MAX_PLAYERS; i++) {
    const p = s.players[i]; if (!p.on) continue; nOn++;
    const inp = inputs[i] || { mx: 0, mz: 0, b: 0 }, w = W[i];
    let mx = inp.mx / 127, mz = inp.mz / 127; const ml = Math.hypot(mx, mz); if (ml > 1) { mx /= ml; mz /= ml; }
    const mag = Math.min(1, ml); w.mx = ml > 0.01 ? mx / Math.min(1, ml) : 0; w.mz = ml > 0.01 ? mz / Math.min(1, ml) : 0;
    w.up = 0; w.ox = w.oz = 0; w.roof = 0; w.vault = null; w.b = inp.b; w.was = p.gr; w.bounced = 0; w.ground = null; w.cx = w.cy = w.cz = 0;
    const jp = (inp.b & BTN.JUMP) && !(p.pb & BTN.JUMP); p.pb = inp.b;
    if (p.stun > 0) p.stun--;
    p.buf = jp ? C.BUFFER : Math.max(0, p.buf - 1); p.coy = p.gr ? C.COYOTE : Math.max(0, p.coy - 1);
    p.reel = (inp.b & BTN.REEL) ? 1 : 0;
    p.anc = p.gr && (inp.b & BTN.ANCHOR) && !p.buf ? 1 : 0;
    const gs = p.gid >= 0 ? L.solids[p.gid] : null;
    const ctl = p.stun ? 0.15 : 1, sp = C.SPEED * (p.reel && p.gr ? 0.6 : 1);
    if (p.gr) {
      const tx = p.anc ? 0 : mx * sp * ctl, tz = p.anc ? 0 : mz * sp * ctl;
      const acc = (gs && gs.ice ? (p.anc ? 14 : C.ACC_ICE) : C.ACC_GROUND) * DT * (p.stun ? 0.3 : 1), dx = tx - p.vx, dz = tz - p.vz, d = Math.hypot(dx, dz), k = d > acc ? acc / d : 1;
      p.vx += dx * k; p.vz += dz * k;
    } else if (mag > 0.01) {
      const cur = p.vx * w.mx + p.vz * w.mz, add = Math.max(0, Math.min(C.SPEED * mag - cur, C.ACC_AIR * ctl * DT));
      const lx = p.vx - cur * w.mx, lz = p.vz - cur * w.mz, f = C.AIR_LATERAL * DT;
      p.vx += w.mx * add - lx * f; p.vz += w.mz * add - lz * f;
    }
    if (ml > 0.05) { const ty = Math.atan2(mx, mz); let dy = ty - p.yaw; dy -= TAU * Math.round(dy / TAU); p.yaw += dy * 0.25; p.yaw -= TAU * Math.round(p.yaw / TAU); }
    // 被平台/传送带带着走
    if (p.gr && gs) { prep(gs, s); surfVel(gs, p.x, p.y, p.z, p.anc ? C.BELT_GRIP : 1); w.cx = V[0]; w.cy = V[1]; w.cz = V[2]; p.gvx = V[0]; p.gvy = V[1]; p.gvz = V[2]; }
    else if (p.gr && p.gid <= -2) { const q = s.players[-2 - p.gid]; if (q.on) { w.cx = p.gvx = q.vx + (q.gr ? q.gvx : 0); w.cz = p.gvz = q.vz + (q.gr ? q.gvz : 0); p.gvy = 0; } }
    else if (!p.gr) { p.gvx = p.gvy = p.gvz = 0; }
    if (p.buf && p.coy && !p.stun) {
      p.vy = C.JUMP + Math.max(0, p.gvy) * 0.8; if (p.gr) { p.vx += p.gvx; p.vz += p.gvz; }
      p.buf = p.coy = 0; p.gr = 0; p.jh = 1; p.anc = 0; w.was = 0; w.cx = w.cy = w.cz = 0; w.jumped = 1; p.gvx = p.gvy = p.gvz = 0; ev?.push({ t: 'jump', s: i });
    } else w.jumped = 0;
    if (p.jh && (p.vy <= 0 || !(inp.b & BTN.JUMP))) { if (p.vy > 3) p.vy *= 0.55; p.jh = 0; }
    p.vy -= C.GRAV * (p.vy < 0 ? C.FALL_MUL : 1) * DT; if (p.vy < -C.VMAX_FALL) p.vy = -C.VMAX_FALL;
    for (const v of L.winds) if (Math.abs(p.x - v.pos[0]) < v.size[0] / 2 && Math.abs(p.y + 0.7 - v.pos[1]) < v.size[1] / 2 && Math.abs(p.z - v.pos[2]) < v.size[2] / 2) {
      const on = v.period ? ((s.tick * DT / v.period + (v.phase || 0)) % 1) < (v.duty ?? 0.5) : true;
      if (on && !p.anc) { const k = p.gr ? 0.5 : 1; p.vx += v.force[0] * DT * k; p.vy += v.force[1] * DT; p.vz += v.force[2] * DT * k; }
    }
  }
  const links = linksOf(s);
  for (const l of links) {
    const a = s.players[l.a], b = s.players[l.b], solidA = a.gr && a.gid >= 0, solidB = b.gr && b.gid >= 0;
    const want = (a.reel || b.reel) && (solidA || solidB), pd = linkPath(L, s, a, b).d, pe = PV.e, pnx = PV.nx, pnz = PV.nz;
    s.len[l.i] = want ? Math.max(C.CHAIN_MIN, Math.min(s.len[l.i], pd) - C.REEL_SPEED * DT) : Math.min(C.CHAIN, s.len[l.i] + C.REEL_BACK * DT);
    if (want) for (const [me, mate, w] of [[a, b, W[l.a]], [b, a, W[l.b]]]) if (!me.gr && me.y < mate.y) { w.up = 1; if (pe) { w.ox = pnx; w.oz = pnz; } if (mate.gr && mate.gid >= 0 && mate.y - me.y < 1.6) w.vault = mate; }
  }
  drag(L, s, links);
  let vm = 0; for (const p of s.players) if (p.on) vm = Math.max(vm, Math.abs(p.vx) + Math.abs(p.vy) + Math.abs(p.vz));
  const sub = vm > 24 ? 4 : vm > 11 ? 3 : 2, h = DT / sub;
  for (let i = 0; i < MAX_PLAYERS; i++) if (s.players[i].on) gather(L, s, s.players[i], cand[i]);
  for (let q = 0; q < sub; q++) {
    for (let i = 0; i < MAX_PLAYERS; i++) { const p = s.players[i]; if (!p.on) continue; const w = W[i]; p.x += (p.vx + w.cx) * h; p.y += (p.vy + w.cy) * h; p.z += (p.vz + w.cz) * h; }
    for (let it = 0; it < 4; it++) {
      for (const l of links) solveLink(L, s, l);
      solveBodies(s, ev);
      for (let i = 0; i < MAX_PLAYERS; i++) { const p = s.players[i]; if (p.on) for (const cs of cand[i]) collide(p, W[i], cs, s, i, ev); }
    }
  }
  // 落地/贴地
  for (let i = 0; i < MAX_PLAYERS; i++) {
    const p = s.players[i], w = W[i]; if (!p.on) continue;
    if (w.roof && (w.ox || w.oz)) { p.vx = w.ox * 2.6; p.vz = w.oz * 2.6; } // 收链时头顶住平台底：往边外让，别卡死
    else if (w.vault && !w.ground && !w.bounced) { // 快到边了：自动翻上去，不用自己找角度
      const q = w.vault, rise = q.y - p.y, dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz);
      if (rise > -0.25 && d > 0.7) { if (rise > 0) p.vy = Math.max(p.vy, Math.min(4.2, 1.6 + rise * 6)); p.vx = dx / d * 2.8; p.vz = dz / d * 2.8; }
    }
    if (!w.ground && w.was && !w.jumped && !w.bounced && p.vy <= 0 && p.gid >= 0) {
      const y0 = p.y, vy = p.vy; p.y -= 0.12;
      for (const cs of cand[i]) if (sphereHit(cs, p.x, p.y + C.R, p.z, C.R) && N.y > 0.7) { p.y += Math.min(N.d / N.y, 0.12); p.vy = 0; w.ground = cs; break; }
      if (!w.ground) { p.y = y0; p.vy = vy; }
    }
    const head = w.head; w.head = undefined;
    if (w.ground) { p.gr = 1; p.gid = w.ground.i; }
    else if (head !== undefined && !w.bounced) { p.gr = 1; p.gid = -2 - head; }
    else { if (w.was) { p.vx += p.gvx; p.vz += p.gvz; } p.gr = 0; p.gid = -1; p.anc = 0; }
  }
  triggers(L, s, inputs, ev, nOn);
}

/** 铁链绕过平台边缘：上面的人站在 G 上、下面的人在 G 顶面以下且直线穿过 G 时，返回边缘支点。
 *  返回 {d 路径长, e 是否有支点, x,y,z 支点}（共享对象，立刻用掉） */
const PV = { d: 0, e: 0, x: 0, y: 0, z: 0, nx: 0, nz: 0 }; // nx,nz：该边朝外的水平方向
export function linkPath(L, s, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z; PV.d = Math.hypot(dx, dy, dz); PV.e = 0;
  let u = a, v = b; if (dy > 0) { u = b; v = a; }
  if (!u.gr || u.gid < 0 || Math.abs(dy) < 0.4) return PV;
  const cs = L.solids[u.gid]; if (cs.type === 'sph') return PV; prep(cs, s);
  const T = cs.TA, m = T.m, loc = (p) => { const x = p.x - T.x, y = p.y + C.MID - T.y, z = p.z - T.z; return [m[0] * x + m[3] * y + m[6] * z, m[1] * x + m[4] * y + m[7] * z, m[2] * x + m[5] * y + m[8] * z]; };
  const A = loc(u), B = loc(v), top = cs.hy; if (m[4] < 0.6 || B[1] >= top + 0.3) return PV;
  const k = (A[1] - top) / (A[1] - B[1] || 1e-6), ix = A[0] + (B[0] - A[0]) * k, iz = A[2] + (B[2] - A[2]) * k; // 直线穿过顶面的位置
  const py = top + 0.3; let ex = 0, ez = 0, ox = 0, oz = 0;
  if (cs.type === 'box') {
    if (Math.abs(ix) >= cs.hx || Math.abs(iz) >= cs.hz) return PV;
    let best = 1e9; const q = 0.1;
    for (let o = 0; o < 4; o++) {
      let x, z; const sg = o & 1 ? 1 : -1, near = (h, a0, b0, pa, pb) => Math.max(-h, Math.min(h, a0 + (b0 - a0) * pa / (pa + pb + 1e-6)));
      if (o < 2) { x = sg * (cs.hx + q); z = near(cs.hz, A[2], B[2], Math.abs(A[0] - x), Math.abs(B[0] - x) + Math.abs(B[1] - top)); }
      else { z = sg * (cs.hz + q); x = near(cs.hx, A[0], B[0], Math.abs(A[2] - z), Math.abs(B[2] - z) + Math.abs(B[1] - top)); }
      const len = Math.hypot(A[0] - x, A[1] - py, A[2] - z) + Math.hypot(B[0] - x, B[1] - py, B[2] - z); if (len < best) { best = len; ex = x; ez = z; ox = o < 2 ? sg : 0; oz = o < 2 ? 0 : sg; }
    }
    PV.d = best;
  } else {
    if (Math.hypot(ix, iz) >= cs.r) return PV;
    let rx = B[0], rz = B[2], r = Math.hypot(rx, rz); if (r < 0.2) { rx = A[0]; rz = A[2]; r = Math.hypot(rx, rz) || 1; if (r === 1 && !rx) rx = 1; }
    ox = rx / r; oz = rz / r; ex = ox * (cs.r + 0.1); ez = oz * (cs.r + 0.1);
    PV.d = Math.hypot(A[0] - ex, A[1] - py, A[2] - ez) + Math.hypot(B[0] - ex, B[1] - py, B[2] - ez);
  }
  PV.nx = m[0] * ox + m[2] * oz; PV.nz = m[6] * ox + m[8] * oz;
  PV.e = 1; PV.x = T.x + m[0] * ex + m[1] * py + m[2] * ez; PV.y = T.y + m[3] * ex + m[4] * py + m[5] * ez; PV.z = T.z + m[6] * ex + m[7] * py + m[8] * ez;
  return PV;
}

function solveWrap(s, a, b, L0) { // 有支点时：两头各自朝支点收
  const ex = PV.x, ey = PV.y, ez = PV.z, d = PV.d;
  let wa = weight(a), wb = weight(b); if (wa + wb === 0) return;
  const inv = 1 / (wa + wb), e = Math.min(d - L0, 0.03) * inv;
  let ax = ex - a.x, ay = ey - a.y - C.MID, az = ez - a.z, bx = ex - b.x, by = ey - b.y - C.MID, bz = ez - b.z;
  const la = Math.hypot(ax, ay, az) || 1, lb = Math.hypot(bx, by, bz) || 1; ax /= la; ay /= la; az /= la; bx /= lb; by /= lb; bz /= lb;
  a.x += ax * e * wa; a.y += ay * e * wa; a.z += az * e * wa; b.x += bx * e * wb; b.y += by * e * wb; b.z += bz * e * wb;
  const vr = -((a.vx + (a.gr ? a.gvx : 0)) * ax + a.vy * ay + (a.vz + (a.gr ? a.gvz : 0)) * az + (b.vx + (b.gr ? b.gvx : 0)) * bx + b.vy * by + (b.vz + (b.gr ? b.gvz : 0)) * bz);
  if (vr > 0) { const j = vr * inv; a.vx += ax * j * wa; a.vy += ay * j * wa; a.vz += az * j * wa; b.vx += bx * j * wb; b.vy += by * j * wb; b.vz += bz * j * wb; }
}

function solveLink(L, s, l) {
  const a = s.players[l.a], b = s.players[l.b], L0 = s.len[l.i];
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, d = Math.hypot(dx, dy, dz);
  if (d < 1e-6 || d + 2.5 < L0) return;
  linkPath(L, s, a, b); if (PV.d <= L0) return; if (PV.e) return solveWrap(s, a, b, L0);
  let wa = weight(a), wb = weight(b); if (wa + wb === 0) { if (d < L0 * 1.35) return; wa = wb = C.W_GROUND; }
  const nx = dx / d, ny = dy / d, nz = dz / d, inv = 1 / (wa + wb), e = Math.min(d - L0, 0.6) * inv;
  a.x += nx * e * wa; a.y += ny * e * wa; a.z += nz * e * wa; b.x -= nx * e * wb; b.y -= ny * e * wb; b.z -= nz * e * wb;
  const ax = a.gr ? a.gvx : 0, az = a.gr ? a.gvz : 0, bx = b.gr ? b.gvx : 0, bz = b.gr ? b.gvz : 0;
  const vr = (b.vx + bx - a.vx - ax) * nx + (b.vy - a.vy) * ny + (b.vz + bz - a.vz - az) * nz;
  if (vr > 0) { const j = vr * inv; a.vx += nx * j * wa; a.vy += ny * j * wa; a.vz += nz * j * wa; b.vx -= nx * j * wb; b.vy -= ny * j * wb; b.vz -= nz * j * wb; }
}
function solveBodies(s, ev) {
  for (let i = 0; i < MAX_PLAYERS; i++) for (let j = i + 1; j < MAX_PLAYERS; j++) {
    let a = s.players[i], b = s.players[j]; if (!a.on || !b.on) continue;
    let dx = b.x - a.x, dz = b.z - a.z; const dy = b.y - a.y, d = Math.hypot(dx, dz);
    if (d >= C.R * 2 || Math.abs(dy) >= C.H) continue;
    if (Math.abs(dy) > C.H - 0.5 && d < C.R * 1.7) { // 踩头
      const up = dy > 0 ? b : a, dn = dy > 0 ? a : b, ui = dy > 0 ? j : i, di = dy > 0 ? i : j;
      if (up.vy > dn.vy + 0.5) continue;
      up.y = dn.y + C.H; if (up.vy < 0) { if (up.vy < -4 && !W[ui].was) ev?.push({ t: 'stomp', s: ui, o: di }); up.vy = Math.max(0, dn.vy); } W[ui].head = di; continue;
    }
    if (d < 1e-4) { dx = 1; dz = 0; } const k = d < 1e-4 ? 1 : d, wa = weight(a) + 0.05, wb = weight(b) + 0.05, e = (C.R * 2 - d) / (wa + wb) * 0.6;
    a.x -= dx / k * e * wa; a.z -= dz / k * e * wa; b.x += dx / k * e * wb; b.z += dz / k * e * wb;
  }
}

/** 有人吊着时，站着没蹲的人会被慢慢拖向边缘；吊的人越多越快 */
function drag(L, s, links) {
  for (let k = 0; k < links.length; k++) for (const dir of [1, -1]) {
    const l = links[k], me = dir > 0 ? l.a : l.b, p = s.players[me]; if (!p.gr || p.anc) continue;
    let n = 0, q = k, o = dir > 0 ? l.b : l.a;
    while (true) { const m = s.players[o]; if (m.gr) break; const lk = links[q], a = s.players[lk.a], b = s.players[lk.b]; if (linkPath(L, s, a, b).d < s.len[lk.i] - 0.12) break; n++; q += dir; if (q < 0 || q >= links.length) break; o = dir > 0 ? links[q].b : links[q].a; }
    const m = s.players[dir > 0 ? l.b : l.a]; if (!n || m.y > p.y - 0.8) continue;
    linkPath(L, s, s.players[l.a], s.players[l.b]); const tx = (PV.e ? PV.x : m.x) - p.x, tz = (PV.e ? PV.z : m.z) - p.z, d = Math.hypot(tx, tz); if (d < 0.05) continue;
    const v = C.DRAG * n * n / d; W[me].cx += tx * v; W[me].cz += tz * v;
  }
}

const inBox = (p, b, m = 0) => Math.abs(p.x - b.pos[0]) < b.size[0] / 2 + m && Math.abs(p.y + 0.5 - b.pos[1]) < b.size[1] / 2 + m && Math.abs(p.z - b.pos[2]) < b.size[2] / 2 + m;
function triggers(L, s, inputs, ev, nOn) {
  if (!nOn) return;
  const cnt = L.plates.map(() => 0); let dead = false, reset = false, inside = 0;
  for (let i = 0; i < MAX_PLAYERS; i++) {
    const p = s.players[i]; if (!p.on) continue;
    if (p.gr && p.gid >= 0) {
      const cs = L.solids[p.gid];
      if (cs.crumble && !s.cr[cs.ci]) { s.cr[cs.ci] = s.tick; ev?.push({ t: 'crumble', id: cs.id, s: i }); }
      if (cs.plate) cnt[cs.pi]++;
    }
    if (p.y < L.killY || (s.sour && p.y < s.sy - 0.6)) dead = true;
    if ((inputs[i]?.b || 0) & BTN.RESET) reset = true;
    if (L.finish && inBox(p, L.finish)) inside++;
    if (s.useCp && p.gr) for (let c = s.cp + 1; c < L.checkpoints.length; c++) {
      const cp = L.checkpoints[c]; if (Math.hypot(p.x - cp.pos[0], p.z - cp.pos[2]) < (cp.r || 3) && Math.abs(p.y - cp.pos[1]) < 1.2) { s.cp = c; ev?.push({ t: 'checkpoint', i: c, s: i }); }
    }
  }
  L.plates.forEach((pl, i) => {
    const need = Math.min(pl.plate.need || 1, nOn), on = cnt[i] >= need || (pl.plate.latch && s.pl[i]) ? 1 : 0;
    if (on !== s.pl[i]) ev?.push({ t: on ? 'plateOn' : 'plateOff', id: pl.id }); s.pl[i] = on;
  });
  for (const cs of L.crumbles) { const t0 = s.cr[cs.ci]; if (t0 && (s.tick - t0) * DT >= cs.crumble.delay + cs.crumble.respawn) s.cr[cs.ci] = 0; else if (t0 && s.tick - t0 === Math.ceil(cs.crumble.delay / DT)) ev?.push({ t: 'break', id: cs.id }); }
  if (s.sour && !s.fin && s.tick > 60 * 25) s.sy += (L.level.sourSpeed || 0.12) * DT;
  s.rst = reset && !s.fin ? s.rst + 1 : 0;
  if (dead || s.rst >= 60) { ev?.push({ t: dead ? 'dead' : 'reset' }); if (s.sour && !s.useCp) s.sy = L.spawn[1] - 14; respawnTeam(L, s); if (s.sour) s.sy = respawnPoint(L, s)[1] - 14; return; }
  if (!s.fin && inside === nOn) { s.fin = s.tick; ev?.push({ t: 'finish' }); }
}
