// 铁链表现：Verlet/PBD 软链 + 环环相扣的实例化铁环。纯视觉，不影响物理。
//
// createChain({scene, L, body=true}) → { update(dt, a, b, len, pivot, reeling, env?), tension, snap, mid, setVisible(v), dispose() }
//   a/b      两端拴点（Vector3）。默认传玩家身体中心（脚底 + C.MID），锁扣会自动挪到胶囊表面；
//            如果传的已经是身体表面的点，建链时写 body:false。
//   pivot    linkPath 返回 e=1 时的支点，否则 null。
//   reeling  false/true；也可以传 'a' / 'b' 表示哪一头在收，铁环会朝那一头吞进去。
//   env      可选 {tick, s}：动态平台和塌掉的箱子按这个时刻算碰撞（tick 可以是小数）。不传就用物理里最近一次的 tick。
//   tension  只读 0..1，当前绷紧程度，可以拿去驱动角色表情/音效。
//   snap     只读，铁链“咣”一下绷直的那一帧 >0（按速度 0..1），>0.3 时可以喊 fx {t:'taut'}，位置用 mid。
// 同一个 scene 里所有链共用 2 个 draw call（铁环 + 锁扣）。
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { C } from '../../shared/constants.js';
import { solidTransform, crumbleGone } from '../../shared/sim.js';

/* ---------------- 尺寸 ---------------- */
const WIRE = 0.036, BEND = 0.074, HALF = 0.06;          // 铁丝半径 / 环端圆弧半径 / 直段半长
const PITCH = 2 * (HALF + BEND) - 2 * WIRE;              // 环距：相邻两环刚好扣住
const MAXR = 52, SLOTS = 4;                              // 每条链最多多少环 / 一个场景最多几条链
const N = 28, NODE_R = 0.1;                              // 软链节点数 / 节点碰撞半径
const ITER = 7, GRAVITY = 21;
const BUCKET = 4;                                        // 与 sim.js 的分桶高度一致

/* ---------------- 几何与材质 ---------------- */
function ringGeometry(seg = 22, rad = 8) { // 跑道形圆环，长轴沿 X，环面在 XY
  const pos = [], nor = [], idx = [];
  const arcLen = Math.PI * BEND, total = 4 * HALF + 2 * arcLen;
  for (let i = 0; i < seg; i++) {
    let s = i / seg * total, x, y, nx, ny;
    if (s < 2 * HALF) { x = -HALF + s; y = -BEND; nx = 0; ny = -1; }
    else if ((s -= 2 * HALF) < arcLen) { const a = -Math.PI / 2 + s / BEND; nx = Math.cos(a); ny = Math.sin(a); x = HALF + nx * BEND; y = ny * BEND; }
    else if ((s -= arcLen) < 2 * HALF) { x = HALF - s; y = BEND; nx = 0; ny = 1; }
    else { s -= 2 * HALF; const a = Math.PI / 2 + s / BEND; nx = Math.cos(a); ny = Math.sin(a); x = -HALF + nx * BEND; y = ny * BEND; }
    for (let j = 0; j < rad; j++) {
      const p = j / rad * Math.PI * 2, c = Math.cos(p), q = Math.sin(p);
      pos.push(x + nx * c * WIRE, y + ny * c * WIRE, q * WIRE); nor.push(nx * c, ny * c, q);
      const a = i * rad + j, b = i * rad + (j + 1) % rad, d = ((i + 1) % seg) * rad + j, e = ((i + 1) % seg) * rad + (j + 1) % rad;
      idx.push(a, d, b, b, d, e);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx);
  return g;
}

function paint(g, hex, metal) { // 顶点色 + 金属度，合并前统一属性
  g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv');
  const n = g.attributes.position.count, c = new THREE.Color(hex), col = new Float32Array(n * 3), m = new Float32Array(n).fill(metal);
  for (let i = 0; i < n; i++) c.toArray(col, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('aMetal', new THREE.BufferAttribute(m, 1));
  return g;
}

function lockGeometry() { // 锁扣：+X 朝链条方向，原点在身体表面。黄铜锁身 + 钢圈口 + 奶滴形锁孔
  const parts = [];
  const body = new RoundedBoxGeometry(0.17, 0.27, 0.2, 3, 0.06); body.translate(0.075, 0, 0); parts.push(paint(body, '#f2b32c', 1));
  const band = new RoundedBoxGeometry(0.05, 0.292, 0.222, 2, 0.022); band.translate(0.075, 0, 0); parts.push(paint(band, '#c97a1c', 1));
  const collar = new THREE.TorusGeometry(0.082, 0.03, 10, 24); collar.rotateY(Math.PI / 2); collar.translate(0.165, 0, 0); parts.push(paint(collar, '#dfe6ee', 1));
  const hole = new THREE.CylinderGeometry(0.066, 0.066, 0.012, 20); hole.rotateZ(Math.PI / 2); hole.translate(0.162, 0, 0); parts.push(paint(hole, '#23262e', 0.2));
  const back = new THREE.CylinderGeometry(0.115, 0.135, 0.05, 24); back.rotateZ(Math.PI / 2); back.translate(-0.018, 0, 0); parts.push(paint(back, '#aeb9c6', 1));
  const drop = new THREE.Shape(); // 奶滴
  drop.moveTo(0, 0.062); drop.bezierCurveTo(0.012, 0.03, 0.036, 0.012, 0.036, -0.014); drop.absarc(0, -0.014, 0.036, 0, Math.PI, true); drop.bezierCurveTo(-0.036, 0.012, -0.012, 0.03, 0, 0.062);
  for (const s of [1, -1]) {
    const plate = new THREE.ExtrudeGeometry(drop, { depth: 0.008, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.006, bevelSegments: 2, curveSegments: 10 });
    plate.scale(1.25, 1.25, 1); if (s < 0) plate.rotateY(Math.PI); plate.translate(0.075, 0, s * 0.108); parts.push(paint(plate, '#fff8ea', 0));
    const eye = new THREE.ExtrudeGeometry(drop, { depth: 0.006, bevelEnabled: false, curveSegments: 10 });
    eye.scale(0.62, 0.62, 1); if (s < 0) eye.rotateY(Math.PI); eye.translate(0.075, -0.004, s * 0.122); parts.push(paint(eye, '#23262e', 0.2));
  }
  for (const y of [-0.112, 0.112]) for (const z of [-0.072, 0.072]) { const rv = new THREE.SphereGeometry(0.015, 8, 6); rv.translate(0.148, y, z); parts.push(paint(rv, '#d9862a', 1)); }
  const g = mergeGeometries(parts); parts.forEach(p => p.dispose()); return g;
}

function studioEnv() { // 画一张小小的摄影棚全景，金属才有高光可反射（不依赖世界里的 environment）
  const c = document.createElement('canvas'); c.width = 256; c.height = 128; const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, 128); g.addColorStop(0, '#dbe9ff'); g.addColorStop(0.2, '#8fa6c6'); g.addColorStop(0.47, '#4d5b73'); g.addColorStop(0.53, '#1d222c'); g.addColorStop(0.8, '#2b313d'); g.addColorStop(1, '#566074');
  x.fillStyle = g; x.fillRect(0, 0, 256, 128); x.fillStyle = '#ffffff';
  for (const [a, b, w, h] of [[14, 14, 40, 34], [100, 10, 26, 46], [170, 18, 52, 24]]) x.fillRect(a, b, w, h);
  x.fillStyle = '#ffd08a'; x.fillRect(64, 44, 22, 14); x.fillStyle = '#8fc4ff'; x.fillRect(230, 46, 20, 16); x.fillStyle = '#6d7a92'; x.fillRect(0, 96, 256, 6);
  const t = new THREE.CanvasTexture(c); t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.SRGBColorSpace; return t;
}

const batches = new WeakMap(); // scene → 共享批次
function getBatch(scene) {
  let B = batches.get(scene); if (B) return B;
  const env = studioEnv(), rg = ringGeometry(), lg = lockGeometry(), cap = MAXR * SLOTS;
  const heat = new THREE.InstancedBufferAttribute(new Float32Array(cap), 1); heat.setUsage(THREE.DynamicDrawUsage); rg.setAttribute('aHeat', heat);
  const rm = new THREE.MeshStandardMaterial({ color: '#b9c4d3', metalness: 1, roughness: 0.22, envMap: env, envMapIntensity: 1.35 });
  rm.onBeforeCompile = (sh) => { // 每个铁环一个“热度”：钢 → 橙 → 橙红，带一点自发光
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aHeat; varying float vHeat;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvHeat = aHeat;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vHeat;')
      .replace('#include <color_fragment>', '#include <color_fragment>\nvec3 hot = mix( vec3( 1.0, 0.46, 0.06 ), vec3( 1.0, 0.12, 0.03 ), smoothstep( 0.4, 1.0, vHeat ) );\ndiffuseColor.rgb = mix( diffuseColor.rgb, hot, smoothstep( 0.03, 0.5, vHeat ) );')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += hot * vHeat * vHeat * 0.75;');
  };
  const lm = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 1, roughness: 0.27, envMap: env, envMapIntensity: 1.6 });
  lm.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aMetal; varying float vMetal;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvMetal = aMetal;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vMetal;').replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor *= vMetal * 0.9;');
  };
  const rings = new THREE.InstancedMesh(rg, rm, cap), locks = new THREE.InstancedMesh(lg, lm, SLOTS * 2);
  for (const m of [rings, locks]) { m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.castShadow = m.receiveShadow = true; m.count = 0; m.visible = false; scene.add(m); }
  rings.name = 'chain-rings'; locks.name = 'chain-locks';
  B = { rings, locks, heat, slots: [],
    pack() { // 把各条链自己的缓冲紧凑地拼到一起
      let r = 0, l = 0;
      for (const s of B.slots) {
        if (!s.show || !s.n) continue;
        rings.instanceMatrix.array.set(s.n === MAXR ? s.mat : s.mat.subarray(0, s.n * 16), r * 16); heat.array.set(s.n === MAXR ? s.heat : s.heat.subarray(0, s.n), r); r += s.n;
        locks.instanceMatrix.array.set(s.lock, l * 16); l += 2;
      }
      rings.count = r; locks.count = l; rings.visible = r > 0; locks.visible = l > 0;
      rings.instanceMatrix.needsUpdate = heat.needsUpdate = locks.instanceMatrix.needsUpdate = true;
    },
    release(slot) {
      B.slots.splice(B.slots.indexOf(slot), 1); if (B.slots.length) return B.pack();
      for (const m of [rings, locks]) { scene.remove(m); m.geometry.dispose(); m.material.dispose(); m.dispose(); } env.dispose(); batches.delete(scene);
    } };
  batches.set(scene, B); return B;
}

/* ---------------- 动态平台位姿缓存（几条链共用） ---------------- */
const poseCaches = new WeakMap();
function poses(L) {
  let P = poseCaches.get(L);
  if (!P) poseCaches.set(L, P = { dyn: L.solids.filter(s => s.dyn), rec: new Map() });
  return P;
}
function poseAt(P, cs, tick, drive) {
  let r = P.rec.get(cs);
  if (!r) { const T = solidTransform(cs, tick, drive); P.rec.set(cs, r = { tick, drive, T, Tp: T }); return r; }
  if (r.tick !== tick || r.drive !== drive) { const jump = Math.abs(tick - r.tick) > 12; r.Tp = r.T; r.T = solidTransform(cs, tick, drive); if (jump) r.Tp = r.T; r.tick = tick; r.drive = drive; }
  return r;
}

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const sstep = (a, b, v) => { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); };
const HH = C.H / 2 - C.R; // 胶囊中段半高
const BELT = 0.24;         // 水平出链时下移到角色腰带的高度
let seedCounter = 0;

export function createChain({ scene, L, body = true }) {
  const B = getBatch(scene), P = L ? poses(L) : null, seed = ++seedCounter * 1.7;
  const slot = { n: 0, show: true, mat: new Float32Array(MAXR * 16), heat: new Float32Array(MAXR), lock: new Float32Array(32) };
  if (B.slots.length >= SLOTS) throw new Error('同一场景最多 ' + SLOTS + ' 条铁链'); B.slots.push(slot);

  const px = new Float64Array(N), py = new Float64Array(N), pz = new Float64Array(N), ox = new Float64Array(N), oy = new Float64Array(N), oz = new Float64Array(N);
  const vx = new Float64Array(N), vy = new Float64Array(N), vz = new Float64Array(N), qx = new Float64Array(N), qy = new Float64Array(N), qz = new Float64Array(N), cum = new Float64Array(N);
  const cand = []; // {cs,T,Tp,dyn}
  const pool = Array.from({ length: 40 }, () => ({ cs: null, T: null, Tp: null, moving: false }));
  // 两端（表面点）：当前 / 上一帧；d* 为出链方向
  const A = new THREE.Vector3(), E = new THREE.Vector3(), A0 = new THREE.Vector3(), E0 = new THREE.Vector3(), dA = new THREE.Vector3(1, 0, 0), dE = new THREE.Vector3(-1, 0, 0);
  const lastA = new THREE.Vector3(), lastB = new THREE.Vector3(), K = new THREE.Vector3(), K0 = new THREE.Vector3(), ca = new THREE.Vector3(), cb = new THREE.Vector3();
  const nrm = new THREE.Vector3(0, 1, 0), tA = new THREE.Vector3(1, 0, 0), tE = new THREE.Vector3(-1, 0, 0), mid = new THREE.Vector3();
  let ready = false, hasK = false, uK = 0.5, tension = 0, heat = 0, pluck = 0, time = 0, lastArc = 0, ref = 0, roll = 0, flow = 0, reelAmt = 0, wasTaut = false, snap = 0, lastRaw = 0;

  /** 出链点：从身体中心沿 dir 走到胶囊表面。松的时候方向压平（从腰间出链），绷紧时正对拉力方向 */
  function exitPoint(out, dir, c, tx, ty, tz, taut, k) {
    let x = tx - c.x, y = (ty - c.y) * (0.12 + 0.88 * taut), z = tz - c.z; const h = Math.hypot(x, z);
    if (h < 0.25) { const f = (1 - h / 0.25) * (1 - 0.9 * taut) * 0.4, dh = Math.hypot(dir.x, dir.z) || 1; x += dir.x / dh * f; z += dir.z / dh * f; } // 几乎正上/正下方：沿用原来的朝向
    const l = Math.hypot(x, y, z); if (l > 1e-5) { dir.x += (x / l - dir.x) * k; dir.y += (y / l - dir.y) * k; dir.z += (z / l - dir.z) * k; const n = dir.length(); if (n > 1e-4) dir.multiplyScalar(1 / n); else dir.set(x / l, y / l, z / l); }
    if (!body) { out.copy(c); return; }
    const dh = Math.hypot(dir.x, dir.z), dv = Math.abs(dir.y); let t = dh > 1e-4 ? C.R / dh : 9;
    const hh = dir.y > 0 ? 0.19 : HH; if (t * dv > hh) t = dv * hh + Math.sqrt(Math.max(0, C.R * C.R - hh * hh * dh * dh)); // 向上出链时低一点：矮个子角色头顶才不会悬空
    out.copy(c).addScaledVector(dir, t - 0.02 - 0.1 * reelAmt * dh); out.y -= BELT * dh * dh;
  }

  function reset(ropeLen) { // 摆成一条带点横向弯的下垂弧线，速度清零
    const legs = hasK ? [A, K, E] : [A, E], d1 = legs[0].distanceTo(legs[1]), d2 = hasK ? K.distanceTo(E) : 0, D = d1 + d2 || 1e-6;
    const sag = Math.sqrt(Math.max(0, ropeLen * ropeLen - D * D)) * 0.42, dx = E.x - A.x, dz = E.z - A.z, h = Math.hypot(dx, dz) || 1;
    for (let i = 0; i < N; i++) {
      const u = i / (N - 1), s = u * D; let p, q, f; if (s <= d1 || !hasK) { p = legs[0]; q = legs[1]; f = d1 ? Math.min(1, s / d1) : 0; } else { p = K; q = E; f = d2 ? (s - d1) / d2 : 0; }
      const w = Math.sin(Math.PI * u), side = sag * 0.5 * w * Math.sin(u * 5 + seed);
      px[i] = p.x + (q.x - p.x) * f - dz / h * side; py[i] = p.y + (q.y - p.y) * f - sag * w * 0.7; pz[i] = p.z + (q.z - p.z) * f + dx / h * side;
      vx[i] = vy[i] = vz[i] = 0;
    }
    A0.copy(A); E0.copy(E); K0.copy(K); pluck = 0;
  }

  function gather(ropeLen, env) { // 收集链条能碰到的物体
    cand.length = 0; if (!L) return;
    const s = env && env.s; let tick = env && env.tick; if (tick === undefined || tick === null) { tick = s ? s.tick : 0; if (!s) for (const d of P.dyn) if (d.stamp > tick) tick = d.stamp; }
    const slackR = Math.max(0.35, ropeLen * 0.5);
    let x0 = Math.min(A.x, E.x), x1 = Math.max(A.x, E.x), y0 = Math.min(A.y, E.y), y1 = Math.max(A.y, E.y), z0 = Math.min(A.z, E.z), z1 = Math.max(A.z, E.z);
    if (hasK) { x0 = Math.min(x0, K.x); x1 = Math.max(x1, K.x); y0 = Math.min(y0, K.y); y1 = Math.max(y1, K.y); z0 = Math.min(z0, K.z); z1 = Math.max(z1, K.z); }
    const m = clamp(slackR - Math.max(x1 - x0, y1 - y0, z1 - z0) * 0.35, 0.4, 2.6); x0 -= m; x1 += m; z0 -= m; z1 += m; y0 -= m; y1 += 0.5;
    const b0 = Math.max(0, Math.floor((y0 - L.ymin) / BUCKET)), b1 = Math.min(L.nb - 1, Math.floor((y1 - L.ymin) / BUCKET));
    for (let b = b0; b <= b1; b++) for (const cs of L.buckets[b]) {
      if (cs.ghost || x1 < cs.lo[0] || x0 > cs.hi[0] || z1 < cs.lo[2] || z0 > cs.hi[2] || y1 < cs.lo[1] || y0 > cs.hi[1]) continue;
      if (cand.length >= pool.length) return;
      if (b > b0) { let dup = false; for (const c of cand) if (c.cs === cs) { dup = true; break; } if (dup) continue; }
      if (cs.crumble && s && crumbleGone(cs, s)) continue;
      const c = pool[cand.length]; c.cs = cs;
      if (cs.dyn) { const r = poseAt(P, cs, tick, cs.drive ? (s ? s.dr[cs.di] : Math.max(0, cs.sd)) : 0); c.T = r.T; c.Tp = r.Tp; c.moving = r.T !== r.Tp; } else { c.T = c.Tp = cs.T0; c.moving = false; }
      cand.push(c);
    }
  }

  function collide(i, inv, mu) { // 节点 i 对所有候选物体；inv=1/子步数
    let x = px[i], y = py[i], z = pz[i];
    for (let c = 0; c < cand.length; c++) {
      const o = cand[c], cs = o.cs, T = o.T, m = T.m, dx = x - T.x, dy = y - T.y, dz = z - T.z, R = NODE_R, rr = cs.rad + R;
      if (dx * dx + dy * dy + dz * dz > rr * rr) continue;
      const lx = m[0] * dx + m[3] * dy + m[6] * dz, ly = m[1] * dx + m[4] * dy + m[7] * dz, lz = m[2] * dx + m[5] * dy + m[8] * dz;
      let nx = 0, ny = 0, nz = 0, dep = 0;
      if (cs.type === 'sph') { const d = Math.sqrt(lx * lx + ly * ly + lz * lz) || 1e-6; if (d >= rr) continue; nx = lx / d; ny = ly / d; nz = lz / d; dep = rr - d; }
      else {
        let cx, cz, rad = 0; const cy = clamp(ly, -cs.hy, cs.hy);
        if (cs.type === 'box') { cx = clamp(lx, -cs.hx, cs.hx); cz = clamp(lz, -cs.hz, cs.hz); } else { rad = Math.sqrt(lx * lx + lz * lz); const k = rad > cs.r ? cs.r / rad : 1; cx = lx * k; cz = lz * k; }
        const ex = lx - cx, ey = ly - cy, ez = lz - cz, d2 = ex * ex + ey * ey + ez * ez;
        if (d2 >= R * R) continue;
        if (d2 > 1e-12) { const d = Math.sqrt(d2); nx = ex / d; ny = ey / d; nz = ez / d; dep = R - d; }
        else { // 陷进去了：走最浅的面，偏向顶面
          const dy2 = cs.hy - ly, dn = cs.hy + ly, py2 = Math.min(dy2 * 0.7, dn); let side;
          if (cs.type === 'box') { const ax = cs.hx - Math.abs(lx), az = cs.hz - Math.abs(lz); side = Math.min(ax, az); if (py2 > side) { if (ax < az) nx = lx < 0 ? -1 : 1; else nz = lz < 0 ? -1 : 1; } }
          else { side = cs.r - rad; if (py2 > side) { nx = lx / (rad || 1); nz = lz / (rad || 1); } }
          if (py2 <= side) { ny = dy2 * 0.7 <= dn ? 1 : -1; dep = (ny > 0 ? dy2 : dn) + R; } else dep = side + R;
        }
      }
      x += (m[0] * nx + m[1] * ny + m[2] * nz) * dep; y += (m[3] * nx + m[4] * ny + m[5] * nz) * dep; z += (m[6] * nx + m[7] * ny + m[8] * nz) * dep;
      // 摩擦：相对物体表面的切向位移打折（动平台会把链子一起带走）
      let sx = 0, sy = 0, sz = 0;
      if (o.moving) { const q = o.Tp, n = q.m; sx = (T.x + m[0] * lx + m[1] * ly + m[2] * lz - (q.x + n[0] * lx + n[1] * ly + n[2] * lz)) * inv; sy = (T.y + m[3] * lx + m[4] * ly + m[5] * lz - (q.y + n[3] * lx + n[4] * ly + n[5] * lz)) * inv; sz = (T.z + m[6] * lx + m[7] * ly + m[8] * lz - (q.z + n[6] * lx + n[7] * ly + n[8] * lz)) * inv; }
      x -= (x - ox[i] - sx) * mu; z -= (z - oz[i] - sz) * mu; if (o.moving && sy > 0) y += sy * 0.5;
    }
    px[i] = x; py[i] = y; pz[i] = z;
  }

  function capsulePush(i, c) { // 别从自己人身体里穿过去
    const dx = px[i] - c.x, dz = pz[i] - c.z, dy0 = py[i] - c.y, dy = dy0 - clamp(dy0, -HH, HH), r = C.R + 0.05, d2 = dx * dx + dy * dy + dz * dz;
    if (d2 >= r * r || d2 < 1e-9) return; const d = Math.sqrt(d2), k = (r - d) / d; px[i] += dx * k; py[i] += dy * k; pz[i] += dz * k;
  }
  function reach(i, x, y, z, r) { // 长程约束：离锚点不能超过中间链子的长度
    const dx = px[i] - x, dy = py[i] - y, dz = pz[i] - z, d2 = dx * dx + dy * dy + dz * dz; if (d2 <= r * r) return;
    const k = r / Math.sqrt(d2); px[i] = x + dx * k; py[i] = y + dy * k; pz[i] = z + dz * k;
  }

  function substep(h, f, inv, rest, taut) { // f：本子步结束时端点插值到哪里
    const last = N - 1, damp = Math.exp(-h * (0.7 + 7 * taut)), g = GRAVITY * h, vmax = 38;
    for (let i = 0; i < N; i++) {
      ox[i] = px[i]; oy[i] = py[i]; oz[i] = pz[i]; let a = vx[i] * damp, b = (vy[i] - g) * damp, c = vz[i] * damp; const sp = a * a + b * b + c * c;
      if (sp > vmax * vmax) { const k = vmax / Math.sqrt(sp); a *= k; b *= k; c *= k; }
      px[i] += a * h; py[i] += b * h; pz[i] += c * h;
    }
    const ax = A0.x + (A.x - A0.x) * f, ay = A0.y + (A.y - A0.y) * f, az = A0.z + (A.z - A0.z) * f, ex = E0.x + (E.x - E0.x) * f, ey = E0.y + (E.y - E0.y) * f, ez = E0.z + (E.z - E0.z) * f;
    const kx = K0.x + (K.x - K0.x) * f, ky = K0.y + (K.y - K0.y) * f, kz = K0.z + (K.z - K0.z) * f, kp = uK * last, ki = Math.min(last - 1, Math.floor(kp)), kf = kp - ki, minD = rest * 0.72, bendD = rest * 1.25;
    for (let it = 0; it < ITER; it++) {
      px[0] = ax; py[0] = ay; pz[0] = az; px[last] = ex; py[last] = ey; pz[last] = ez;
      if (hasK) { // 支点压在 ki 与 ki+1 之间的某处，链子可以在支点上滑
        const w0 = 1 - kf, w1 = kf, s = 1 / (w0 * w0 + w1 * w1), dx = (kx - px[ki] * w0 - px[ki + 1] * w1) * s, dy = (ky - py[ki] * w0 - py[ki + 1] * w1) * s, dz = (kz - pz[ki] * w0 - pz[ki + 1] * w1) * s;
        px[ki] += dx * w0; py[ki] += dy * w0; pz[ki] += dz * w0; px[ki + 1] += dx * w1; py[ki + 1] += dy * w1; pz[ki + 1] += dz * w1;
      }
      for (let q = 0; q < last; q++) {
        const i = it & 1 ? last - 1 - q : q, j = i + 1, dx = px[j] - px[i], dy = py[j] - py[i], dz = pz[j] - pz[i], d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
        let e; if (d > rest) e = (d - rest) / d; else if (d < minD) e = (d - minD) / d * 0.6; else continue;
        const wi = i === 0 ? 0 : j === last ? 1 : 0.5, wj = 1 - wi;
        px[i] += dx * e * wi; py[i] += dy * e * wi; pz[i] += dz * e * wi; px[j] -= dx * e * wj; py[j] -= dy * e * wj; pz[j] -= dz * e * wj;
      }
      if (it % 3 === 1) for (let i = 0; i + 2 < N; i++) { // 抗折：链环折不成死角
        const j = i + 2, dx = px[j] - px[i], dy = py[j] - py[i], dz = pz[j] - pz[i], d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6; if (d >= bendD) continue;
        const e = (d - bendD) / d * 0.3; if (i > 0) { px[i] += dx * e; py[i] += dy * e; pz[i] += dz * e; } if (j < last) { px[j] -= dx * e; py[j] -= dy * e; pz[j] -= dz * e; }
      }
      for (let i = 1; i < last; i++) {
        if (hasK) { if (i <= ki) { reach(i, ax, ay, az, i * rest); reach(i, kx, ky, kz, (kp - i) * rest); } else { reach(i, kx, ky, kz, (i - kp) * rest); reach(i, ex, ey, ez, (last - i) * rest); } }
        else { reach(i, ax, ay, az, i * rest); reach(i, ex, ey, ez, (last - i) * rest); }
      }
      if (it === ITER - 1 || it === ITER - 4) { const mu = it === ITER - 1 ? 0.28 : 0; for (let i = 1; i < last; i++) { if (body && taut < 0.9) { capsulePush(i, ca); capsulePush(i, cb); } if (cand.length) collide(i, inv, mu); } }
    }
    px[0] = ax; py[0] = ay; pz[0] = az; px[last] = ex; py[last] = ey; pz[last] = ez;
    const ih = 1 / h; for (let i = 0; i < N; i++) { vx[i] = (px[i] - ox[i]) * ih; vy[i] = (py[i] - oy[i]) * ih; vz[i] = (pz[i] - oz[i]) * ih; }
  }

  /* ---- 输出铁环 ---- */
  const J = { x: 0, y: 0, z: 0 }; let seg = 0;
  function sample(s) { // 沿折线弧长取点；s 单调递增时 seg 只往前走
    const last = N - 1; if (s <= 0) { J.x = qx[0] + tA.x * s; J.y = qy[0] + tA.y * s; J.z = qz[0] + tA.z * s; return; }
    if (s >= cum[last]) { const o = s - cum[last]; J.x = qx[last] - tE.x * o; J.y = qy[last] - tE.y * o; J.z = qz[last] - tE.z * o; return; }
    while (seg < last - 1 && cum[seg + 1] < s) seg++;
    const l = cum[seg + 1] - cum[seg], f = l > 1e-9 ? (s - cum[seg]) / l : 0;
    J.x = qx[seg] + (qx[seg + 1] - qx[seg]) * f; J.y = qy[seg] + (qy[seg + 1] - qy[seg]) * f; J.z = qz[seg] + (qz[seg + 1] - qz[seg]) * f;
  }
  function writeLock(at, P0, t, up) {
    let ux = up.x, uy = up.y, uz = up.z; const d = ux * t.x + uy * t.y + uz * t.z; ux -= t.x * d; uy -= t.y * d; uz -= t.z * d; let l = Math.hypot(ux, uy, uz);
    if (l < 1e-3) { ux = 1 - t.x * t.x; uy = -t.x * t.y; uz = -t.x * t.z; l = Math.hypot(ux, uy, uz) || 1; } ux /= l; uy /= l; uz /= l;
    const m = slot.lock; m[at] = t.x; m[at + 1] = t.y; m[at + 2] = t.z; m[at + 3] = 0; m[at + 4] = ux; m[at + 5] = uy; m[at + 6] = uz; m[at + 7] = 0;
    m[at + 8] = t.y * uz - t.z * uy; m[at + 9] = t.z * ux - t.x * uz; m[at + 10] = t.x * uy - t.y * ux; m[at + 11] = 0; m[at + 12] = P0.x; m[at + 13] = P0.y; m[at + 14] = P0.z; m[at + 15] = 1;
  }

  function writeRings(dt, taut, reeling) {
    const last = N - 1;
    // 1) 绷紧时的颤动（只加在显示上）：常驻细颤 + 突然绷直的一下拨弦
    const amp = 0.007 * tension + 0.075 * pluck, w1 = time * 78 + seed, w2 = time * 53 + seed * 2;
    let sx = -(pz[last] - pz[0]), sz = px[last] - px[0], sl = Math.hypot(sx, sz); if (sl < 0.2) { sx = 1; sz = 0.3; sl = 1.044; } sx /= sl; sz /= sl;
    const kp = uK * last;
    for (let i = 0; i < N; i++) {
      let u = i / last; if (hasK) u = i < kp ? i / kp : (i - kp) / (last - kp); const e = Math.sin(Math.PI * u), a = amp * e * Math.sin(w1 + u * 9), b = amp * 0.7 * e * Math.sin(w2 - u * 6);
      qx[i] = px[i] + sx * a; qy[i] = py[i] + b; qz[i] = pz[i] + sz * a;
      cum[i] = i ? cum[i - 1] + Math.sqrt((qx[i] - qx[i - 1]) ** 2 + (qy[i] - qy[i - 1]) ** 2 + (qz[i] - qz[i - 1]) ** 2) : 0;
    }
    const arc = cum[last];
    // 2) 环在链上的“材料坐标”：收链时朝收的那头吞进锁扣，环本身不缩放
    const share = reeling === 'a' ? 1 : reeling === 'b' ? 0 : 0.5, dArc = clamp(arc - lastArc, -0.5, 0.5); lastArc = arc;
    ref += dArc * share; flow += dArc; roll += Math.abs(dArc) * reelAmt * 2.2; if (reelAmt < 0.02) roll += (Math.round(roll / Math.PI) * Math.PI - roll) * Math.min(1, dt * 4);
    const pitch = Math.max(PITCH, arc / (MAXR - 3)), per = pitch * 2; ref -= Math.floor(ref / per) * per;
    // 3) 端部方向（锁扣朝向）
    seg = 0; const look = Math.min(0.3, arc * 0.5), kd = Math.min(1, dt * 18);
    sample(look); let x = J.x - qx[0], y = J.y - qy[0], z = J.z - qz[0], l = Math.hypot(x, y, z); if (l > 1e-4) { tA.x += (x / l * 0.65 + dA.x * 0.35 - tA.x) * kd; tA.y += (y / l * 0.65 + dA.y * 0.35 - tA.y) * kd; tA.z += (z / l * 0.65 + dA.z * 0.35 - tA.z) * kd; if (tA.lengthSq() < 0.01) tA.copy(dA); tA.normalize(); }
    sample(arc - look); x = J.x - qx[last]; y = J.y - qy[last]; z = J.z - qz[last]; l = Math.hypot(x, y, z); if (l > 1e-4) { tE.x += (x / l * 0.65 + dE.x * 0.35 - tE.x) * kd; tE.y += (y / l * 0.65 + dE.y * 0.35 - tE.y) * kd; tE.z += (z / l * 0.65 + dE.z * 0.35 - tE.z) * kd; if (tE.lengthSq() < 0.01) tE.copy(dE); tE.normalize(); }
    writeLock(0, A, tA, nrm); writeLock(16, E, tE, nrm);
    // 4) 逐环：每个环架在相邻两个“扣点”之间，法线沿链平行传播，奇偶环差 90°
    seg = 0; let k = 0, idx = Math.floor((0.07 - ref) / pitch), s = ref + idx * pitch; // s = 环心弧长
    let nx = nrm.x, ny = nrm.y * 0.96 + 0.04, nz = nrm.z; const M = slot.mat, H = slot.heat, reach0 = pitch * 0.5;
    sample(s - reach0); let ax = J.x, ay = J.y, az = J.z, first = true;
    for (; s < arc - 0.07 && k < MAXR; idx++, s += pitch) {
      sample(s + reach0); const bx = J.x, by = J.y, bz = J.z; let tx = bx - ax, ty = by - ay, tz = bz - az, tl = Math.sqrt(tx * tx + ty * ty + tz * tz);
      if (tl < 1e-5) { tx = tA.x; ty = tA.y; tz = tA.z; tl = 1; } tx /= tl; ty /= tl; tz /= tl;
      const dn = nx * tx + ny * ty + nz * tz; nx -= tx * dn; ny -= ty * dn; nz -= tz * dn; let nl = Math.sqrt(nx * nx + ny * ny + nz * nz);
      if (nl < 1e-3) { if (Math.abs(ty) < 0.8) { nx = -ty * tx; ny = 1 - ty * ty; nz = -ty * tz; } else { nx = 1 - tx * tx; ny = -tx * ty; nz = -tx * tz; } nl = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1; } nx /= nl; ny /= nl; nz /= nl;
      if (first) { nrm.set(nx, ny, nz); first = false; }
      if (s > 0.05) {
        const wob = Math.sin(idx * 12.9898 + seed) * 0.16 * (1 - taut * 0.7), an = (idx & 1 ? Math.PI / 2 : 0) + 0.6 + wob + roll, c = Math.cos(an), q = Math.sin(an);
        const rx = ty * nz - tz * ny, ry = tz * nx - tx * nz, rz = tx * ny - ty * nx, ux = nx * c + rx * q, uy = ny * c + ry * q, uz = nz * c + rz * q;
        const edge = Math.min(s, arc - s), sc = edge < 0.13 ? 0.62 + 0.38 * sstep(0.05, 0.13, edge) : 1, o = k * 16; // 只在锁口里收一点，避免露馅
        M[o] = tx * sc; M[o + 1] = ty * sc; M[o + 2] = tz * sc; M[o + 3] = 0; M[o + 4] = ux * sc; M[o + 5] = uy * sc; M[o + 6] = uz * sc; M[o + 7] = 0;
        M[o + 8] = (ty * uz - tz * uy) * sc; M[o + 9] = (tz * ux - tx * uz) * sc; M[o + 10] = (tx * uy - ty * ux) * sc; M[o + 11] = 0;
        M[o + 12] = (ax + bx) * 0.5; M[o + 13] = (ay + by) * 0.5; M[o + 14] = (az + bz) * 0.5; M[o + 15] = 1;
        const u = s / arc, foc = hasK ? Math.exp(-49 * (u - uK) * (u - uK)) * 0.45 : 0.3 * Math.sin(Math.PI * u), run = reelAmt * 0.3 * Math.max(0, Math.sin((share > 0.7 ? 1 : share < 0.3 ? -1 : u < 0.5 ? 1 : -1) * s * 5 + time * 16));
        H[k] = clamp(heat * (0.66 + foc + 0.08 * Math.sin(time * 9 + idx * 1.3)) + run * (0.4 + heat * 0.6), 0, 1); k++;
      }
      ax = bx; ay = by; az = bz;
    }
    slot.n = k; sample(arc * (hasK ? uK : 0.5)); mid.set(J.x, J.y, J.z);
  }

  const api = {
    get tension() { return tension; }, get snap() { return snap; }, mid,
    update(dt, a, b, len, pivot = null, reeling = false, env = null) {
      if (!Number.isFinite(a.x + a.y + a.z + b.x + b.y + b.z) || !Number.isFinite(len)) return;
      dt = Number.isFinite(dt) ? clamp(dt, 0, 0.1) : 0; time = (time + dt) % 1000;
      if (pivot && !Number.isFinite(pivot.x + pivot.y + pivot.z)) pivot = null;
      // 松紧：物理口径的路径长 vs 当前链长
      const raw = pivot ? a.distanceTo(pivot) + pivot.distanceTo(b) : a.distanceTo(b), slack = Math.max(0, len - raw), taut = 1 - sstep(0.02, 0.42, slack);
      const hang = pivot ? 1 : clamp(Math.abs(a.y - b.y) / Math.max(0.5, raw), 0, 1), over = clamp((raw / len - 1) * 5, 0, 1);
      const want = clamp((1 - sstep(0, 0.22, slack)) * (0.42 + 0.5 * hang + 0.4 * over + (reeling ? 0.2 : 0)), 0, 1);
      tension += (want - tension) * (1 - Math.exp(-dt * (want > tension ? 14 : 7))); heat += (tension - heat) * (1 - Math.exp(-dt * (tension > heat ? 4.5 : 1.8)));
      reelAmt += ((reeling ? 1 : 0) - reelAmt) * Math.min(1, dt * 10);
      snap = 0; const speed = dt > 1e-4 ? (raw - lastRaw) / dt : 0; lastRaw = raw;
      if (slack < 0.03 && !wasTaut) { wasTaut = true; if (ready && speed < 45) { snap = clamp((speed - 1.5) / 7, 0, 1); pluck = Math.max(pluck, 0.25 + 0.75 * snap); } } else if (slack > 0.25) wasTaut = false; pluck *= Math.exp(-dt * 5.5);

      const jumpLim = Math.max(2.2, 42 * dt), tele = !ready || lastA.distanceTo(a) > jumpLim || lastB.distanceTo(b) > jumpLim; lastA.copy(a); lastB.copy(b);
      ca.copy(a); cb.copy(b); const kd = tele ? 1 : 1 - Math.exp(-dt * (6 + 22 * taut)), had = hasK; hasK = !!pivot;
      if (hasK) { K.copy(pivot); K.y -= 0.17; if (!had) K0.copy(K); else if (K0.distanceTo(K) > 1) K0.copy(K); } // 支点在顶面上方 0.3：显示时压到平台棱上
      if (tele) { dA.set(b.x - a.x, 0, b.z - a.z); if (dA.lengthSq() < 1e-4) dA.set(1, 0, 0); dA.normalize(); dE.copy(dA).negate(); }
      const T = hasK ? K : null; exitPoint(A, dA, a, T ? T.x : b.x, T ? T.y : b.y, T ? T.z : b.z, taut, kd); exitPoint(E, dE, b, T ? T.x : a.x, T ? T.y : a.y, T ? T.z : a.z, taut, kd);
      const d1 = hasK ? A.distanceTo(K) : 0, d2 = hasK ? K.distanceTo(E) : 0, D = hasK ? d1 + d2 : A.distanceTo(E), inset = body ? 2 * C.R : 0, rope = Math.max(D + (slack > 0 ? Math.max(0, Math.min(slack, len - inset - D)) : 0), D, 0.05);
      if (hasK) uK = clamp(d1 / (D || 1), 0.02, 0.98);
      gather(rope, env);
      if (tele) { reset(rope); tA.copy(dA); tE.copy(dE); const rest = rope / (N - 1); for (let i = 0; i < 24; i++) substep(1 / 90, 1, 0, rest, 0.4); vx.fill(0); vy.fill(0); vz.fill(0); lastArc = rope; if (!ready) ref = 0; ready = true; }
      else if (dt > 0 || A0.distanceToSquared(A) + E0.distanceToSquared(E) > 1e-6) {
        dt = Math.max(dt, 1 / 240); const n = clamp(Math.ceil(dt * 125), 1, 6), h = dt / n, rest = Math.max(rope, D * 1.0005) / (N - 1);
        for (let q = 1; q <= n; q++) substep(h, q / n, 1 / n, rest, taut);
      }
      let bad = false; for (let i = 0; i < N; i++) if (!(Math.abs(px[i] - a.x) + Math.abs(py[i] - a.y) + Math.abs(pz[i] - a.z) < 60)) { bad = true; break; } // NaN 或飞走：重摆
      if (bad) reset(rope);
      A0.copy(A); E0.copy(E); K0.copy(K);
      writeRings(dt, taut, reeling); B.pack();
    },
    setVisible(v) { if (slot.show !== !!v) { slot.show = !!v; B.pack(); } },
    dispose() { if (B.slots.includes(slot)) B.release(slot); },
  };
  return api;
}
