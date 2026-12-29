// 角色动作系统：只认“造型接口”（looks/README.md），不关心长什么样。
// createCharacter({slot,name,flavor}) → { root, update(dt,p), emote(id), dispose(), … }
import * as THREE from 'three';
import { build as defaultBuild } from './looks/index.js';
import { C, FLAVORS } from '/shared/constants.js';

const TAU = Math.PI * 2, { sin, cos, abs, min, max, PI, exp, hypot, atan2, asin } = Math;
const clamp = (x, a, b) => max(a, min(b, x)), mix = (a, b, k) => a + (b - a) * k, smooth = (u) => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); };
const wrap = (a) => a - TAU * Math.round(a / TAU);

/* ---------- 弹簧：肉感全靠它 ---------- */
class Spring {
  constructor(k, d, x = 0) { this.k = k; this.d = d; this.x = x; this.v = 0; }
  to(t, dt) { const n = dt > 0.012 ? 2 : 1, h = dt / n; for (let i = 0; i < n; i++) { this.v += ((t - this.x) * this.k - this.v * this.d) * h; this.x += this.v * h; } return this.x; }
}

/* ---------- 姿势参数 ----------
 * hy 身体抬高 hz 前移 px 前俯(+)/后仰(-) rz 侧倾 ry 转身 pv 旋转支点高度
 * 腿 l*/ /* r*：a 前抬(弧度) b 外张 l 长度 z 前移；手 L*/ /* R*：a 前抬 b 外张 r 向内拧 e 肘弯0..1 l 长度 z 肩前移 x 肩内收 p 伸食指
 * bx bz 盒身弯曲 bg 胀包 tw 拧 sa sb 肚里的奶左右/前后晃 op 盒顶掀开 0..1 lu 双腿抬高 yw 整体朝向（先歪后转） */
const KEYS = ['hy', 'hz', 'px', 'rz', 'ry', 'pv', 'la', 'lb', 'll', 'lz', 'ra', 'rb', 'rl', 'rzz',
  'La', 'Lb', 'Lr', 'Le', 'Ll', 'Lz', 'Lx', 'Lp', 'Ra', 'Rb', 'Rr', 'Re', 'Rl', 'Rz', 'Rx', 'Rp', 'bx', 'bz', 'bg', 'tw', 'sa', 'sb', 'op', 'lu', 'yw'];
const REST = Object.fromEntries(KEYS.map(k => [k, 0])); REST.ll = REST.rl = REST.Ll = REST.Rl = 1; REST.Lb = REST.Rb = 0.32; REST.Le = REST.Re = 0.12; REST.lb = REST.rb = 0.04;
const legs = (T, a1, a2, b = 0.04, l1 = 1, l2 = 1) => { T.la = a1; T.ra = a2; T.lb = T.rb = b; T.ll = l1; T.rl = l2; };
const armL = (T, a, b, r = 0, e = 0, l = 1, z = 0, x = 0, p = 0) => { T.La = a; T.Lb = b; T.Lr = r; T.Le = e; T.Ll = l; T.Lz = z; T.Lx = x; T.Lp = p; };
const armR = (T, a, b, r = 0, e = 0, l = 1, z = 0, x = 0, p = 0) => { T.Ra = a; T.Rb = b; T.Rr = r; T.Re = e; T.Rl = l; T.Rz = z; T.Rx = x; T.Rp = p; };
/** 让身体朝水平方向 (x,z) 歪，量为倾角正弦 */
const lean = (T, x, z) => { T.rz = -asin(clamp(x, -0.95, 0.95)); T.px = asin(clamp(z / max(0.1, cos(T.rz)), -0.95, 0.95)); };

const BLEND = { run: 0.1, idle: 0.16, air: 0.1, hang: 0.22, climb: 0.14, sit: 0.13, reel: 0.12, stun: 0.05, dizzy: 0.15, teeter: 0.12, emote: 0.18 };
const CONF = [0xff4d6d, 0xffd23f, 0x3ec6ff, 0x6ee07a, 0xb98cff, 0xffffff, 0xff9a3d];
const EMOTE_T = [0, 3.8, 3.4, 6.5, 3.0, 4.2];

/* ---------- 漫画符号（汗、泪、星星、灵魂……），所有角色共用贴图 ---------- */
const CELL = { sweat: 0, star: 1, confetti: 2, zz: 3, soul: 4, ha: 5, vein: 6, drop: 7, pu: 8, cloud: 9 }, FXN = 48;
let fxTex = null, fxGeo = null;
function fxAtlas() {
  if (fxTex) return fxTex; const c = document.createElement('canvas'); c.width = 512; c.height = 384; const g = c.getContext('2d'); g.lineJoin = g.lineCap = 'round';
  const at = (i, fn) => { g.save(); g.translate((i % 4) * 128 + 64, (i >> 2) * 128 + 64); fn(); g.restore(); }, INK = '#2a1718';
  const drop = (r, h) => { g.beginPath(); g.moveTo(0, -h); g.bezierCurveTo(r * 0.4, -h * 0.45, r, -h * 0.1, r, h * 0.35); g.arc(0, h * 0.35, r, 0, PI); g.bezierCurveTo(-r, -h * 0.1, -r * 0.4, -h * 0.45, 0, -h); g.closePath(); };
  at(0, () => { drop(27, 46); g.fillStyle = '#8fd8ff'; g.fill(); g.lineWidth = 8; g.strokeStyle = '#2470b8'; g.stroke(); g.lineWidth = 7; g.strokeStyle = '#fff'; g.beginPath(); g.arc(0, 16, 15, 2.2, 3.3); g.stroke(); });
  at(1, () => { g.beginPath(); for (let i = 0; i < 10; i++) { const a = i * PI / 5 - PI / 2, r = i % 2 ? 24 : 48; g.lineTo(cos(a) * r, sin(a) * r); } g.closePath(); g.lineWidth = 16; g.strokeStyle = INK; g.stroke(); g.fillStyle = '#ffd52e'; g.fill(); g.lineWidth = 5; g.strokeStyle = '#ffd52e'; g.stroke(); });
  at(2, () => { g.fillStyle = '#fff'; g.beginPath(); g.roundRect(-34, -20, 68, 40, 6); g.fill(); });
  at(3, () => { g.lineWidth = 34; g.strokeStyle = INK; const z = () => { g.beginPath(); g.moveTo(-26, -30); g.lineTo(28, -30); g.lineTo(-28, 32); g.lineTo(30, 32); g.stroke(); }; z(); g.lineWidth = 16; g.strokeStyle = '#fff'; z(); });
  at(4, () => { // 升天的奶滴
    g.beginPath(); g.moveTo(-34, 34); g.bezierCurveTo(-44, -20, -30, -50, 2, -50); g.bezierCurveTo(36, -50, 42, -18, 32, 26); g.quadraticCurveTo(28, 52, 8, 40); g.quadraticCurveTo(-4, 30, -10, 44); g.quadraticCurveTo(-26, 60, -34, 34); g.closePath(); g.fillStyle = 'rgba(255,255,255,.94)'; g.fill(); g.lineWidth = 7; g.strokeStyle = '#7f95b5'; g.stroke();
    g.fillStyle = INK; for (const x of [-13, 15]) { g.beginPath(); g.ellipse(x, -14, 5, 8, 0, 0, 7); g.fill(); } g.lineWidth = 5; g.strokeStyle = INK; g.beginPath(); g.ellipse(1, 9, 7, 9, 0, 0, 7); g.stroke(); });
  at(5, () => { g.font = '900 78px "YouYuan","Microsoft YaHei","PingFang SC",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 22; g.strokeStyle = '#fff'; g.strokeText('哈', 0, 4); g.lineWidth = 3; g.strokeStyle = g.fillStyle = INK; g.strokeText('哈', 0, 4); g.fillText('哈', 0, 4); });
  at(6, () => { const v = () => { for (let i = 0; i < 4; i++) { g.rotate(PI / 2); g.beginPath(); g.moveTo(10, -42); g.quadraticCurveTo(12, -12, 42, -10); g.stroke(); } }; g.lineWidth = 24; g.strokeStyle = '#fff'; v(); g.lineWidth = 13; g.strokeStyle = '#e3263c'; v(); });
  at(7, () => { drop(30, 44); g.fillStyle = '#fff'; g.fill(); g.lineWidth = 6; g.strokeStyle = 'rgba(120,140,175,.75)'; g.stroke(); });
  at(8, () => { g.rotate(-0.12); g.font = '900 96px "YouYuan","Microsoft YaHei","PingFang SC",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 20; g.strokeStyle = '#fff'; g.strokeText('噗', 0, 4); g.fillStyle = '#d42a2a'; g.fillText('噗', 0, 4); });
  at(9, () => { const b = [[-22, 10, 26], [20, 12, 28], [0, -12, 30], [-4, 18, 26]]; g.fillStyle = 'rgba(120,130,150,.8)'; for (const [x, y, r] of b) { g.beginPath(); g.arc(x, y, r + 5, 0, 7); g.fill(); } g.fillStyle = '#fff'; for (const [x, y, r] of b) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); } });
  fxTex = new THREE.CanvasTexture(c); fxTex.colorSpace = THREE.SRGBColorSpace; fxTex.anisotropy = 4; return fxTex;
}
class Fx {
  constructor(parent) {
    if (!fxGeo) fxGeo = new THREE.PlaneGeometry(1, 1);
    const g = this.geo = fxGeo.clone(); this.cell = new THREE.InstancedBufferAttribute(new Float32Array(FXN), 1); this.cell.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aCell', this.cell);
    const m = this.mat = new THREE.MeshBasicMaterial({ map: fxAtlas(), transparent: true, depthWrite: false, alphaTest: 0.02 });
    m.onBeforeCompile = (s) => { s.vertexShader = 'attribute float aCell;\n' + s.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\n vMapUv = vec2((uv.x + mod(aCell,4.0)) * .25, (uv.y + 2.0 - floor(aCell/4.0)) / 3.0);'); };
    m.customProgramCacheKey = () => 'char-fx';
    const q = this.mesh = new THREE.InstancedMesh(g, m, FXN); q.instanceMatrix.setUsage(THREE.DynamicDrawUsage); q.frustumCulled = false; q.renderOrder = 5; q.count = 0; q.setColorAt(0, new THREE.Color(1, 1, 1)); q.instanceColor.setUsage(THREE.DynamicDrawUsage);
    this.cam = new THREE.Quaternion(); q.onBeforeRender = (r, s, c) => { c.getWorldQuaternion(this.cam); };
    this.p = Array.from({ length: FXN }, () => ({ on: 0, c: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, g: 0, t: 0, life: 1, s: 0.1, rot: 0, vr: 0, hex: 0xffffff })); this.i = 0; parent.add(q);
    this.M = new THREE.Matrix4(); this.v = new THREE.Vector3(); this.q = new THREE.Quaternion(); this.qr = new THREE.Quaternion(); this.sv = new THREE.Vector3(); this.col = new THREE.Color(); this.Z = new THREE.Vector3(0, 0, 1); this.n = 0;
  }
  spawn(c, x, y, z, vx, vy, vz, grav, life, s, rot = 0, vr = 0, hex = 0xffffff) { const p = this.p[this.i = (this.i + 1) % FXN]; p.on = 1; p.c = c; p.x = x; p.y = y; p.z = z; p.vx = vx; p.vy = vy; p.vz = vz; p.g = grav; p.life = life; p.t = 0; p.s = s; p.rot = rot; p.vr = vr; p.hex = hex; }
  put(c, x, y, z, s, rot, hex = 0xffffff, sx = 1) { if (this.n >= FXN) return; const i = this.n++; this.v.set(x, y, z); this.qr.setFromAxisAngle(this.Z, rot); this.qr.premultiply(this.q); this.sv.set(s * sx, s, s); this.mesh.setMatrixAt(i, this.M.compose(this.v, this.qr, this.sv)); this.cell.array[i] = c; this.mesh.setColorAt(i, this.col.setHex(hex)); }
  begin(rootQ) { this.n = 0; this.q.copy(rootQ).invert().multiply(this.cam); }
  end(dt) {
    for (const p of this.p) if (p.on) { p.t += dt; if (p.t >= p.life) { p.on = 0; continue; } p.vy -= p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.rot += p.vr * dt; const u = p.t / p.life, k = min(1, u * 9) * min(1, (1 - u) * 4); this.put(p.c, p.x, p.y, p.z, p.s * k, p.rot, p.hex, p.c === CELL.confetti ? cos(p.t * 11 + p.rot) : 1); }
    this.mesh.count = this.n; if (this.n) { this.mesh.instanceMatrix.needsUpdate = this.mesh.instanceColor.needsUpdate = this.cell.needsUpdate = true; }
  }
  dispose() { this.mesh.removeFromParent(); this.mesh.dispose(); this.geo.dispose(); this.mat.dispose(); }
}

/* ---------- 名字牌 ---------- */
class NameTag {
  constructor(name, flavor, y) {
    const c = this.c = document.createElement('canvas'); c.width = 640; c.height = 144; this.f = flavor; this.t = new THREE.CanvasTexture(c); this.t.colorSpace = THREE.SRGBColorSpace; this.t.anisotropy = 4;
    this.m = new THREE.SpriteMaterial({ map: this.t, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false }); const s = this.s = new THREE.Sprite(this.m); s.center.set(0.5, 0); s.position.y = y; s.renderOrder = 20; this.wp = new THREE.Vector3(); this.cp = new THREE.Vector3();
    s.scale.set(1.42, 0.32, 1);
    s.onBeforeRender = (r, sc, cam) => { // 越远越淡；同时略微放大，远了也认得出
      const d = this.wp.setFromMatrixPosition(s.matrixWorld).distanceTo(this.cp.setFromMatrixPosition(cam.matrixWorld)); this.m.opacity = mix(1, 0.32, smooth((d - 7) / 26)) * smooth((d - 0.9) / 1.2); const k = clamp(d / 9, 0.72, 2.6) * 0.3; s.scale.set(k * 640 / 144, k, 1); };
    this.set(name);
  }
  set(name) {
    const g = this.c.getContext('2d'), s = String(name || this.f.name).slice(0, 12); g.clearRect(0, 0, 640, 144); g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    let z = 84; const font = () => { g.font = `900 ${z}px "HarmonyOS Sans SC","MiSans","Microsoft YaHei UI","Microsoft YaHei","PingFang SC","Noto Sans CJK SC",sans-serif`; }; font(); const w = g.measureText(s).width; if (w > 570) { z *= 570 / w; font(); }
    g.lineWidth = 26; g.strokeStyle = 'rgba(20,16,28,.92)'; g.strokeText(s, 320, 62); g.lineWidth = 13; g.strokeStyle = this.f.accent; g.strokeText(s, 320, 62); g.fillStyle = '#fff'; g.fillText(s, 320, 62);
    g.beginPath(); g.moveTo(302, 118); g.lineTo(338, 118); g.lineTo(320, 137); g.closePath(); g.lineWidth = 9; g.strokeStyle = 'rgba(20,16,28,.92)'; g.stroke(); g.fillStyle = this.f.main; g.fill(); this.t.needsUpdate = true;
  }
  dispose() { this.s.removeFromParent(); this.t.dispose(); this.m.dispose(); }
}

/* ================= 角色 ================= */
export function createCharacter({ slot = 0, name = '', flavor, build = defaultBuild } = {}) {
  const fl = typeof flavor === 'string' ? FLAVORS.find(f => f.id === flavor) || FLAVORS[slot % 4] : flavor || FLAVORS[slot % 4];
  const look = build({ slot, flavor: fl }), P = look.parts || {}, dim = { height: C.H, width: 0.8, depth: 0.64, hipY: 0.25, headY: 1, topY: 1.6, faceY: 0.85, faceZ: 0.4, eyeX: 0.14, ...look.dims };
  const anchorY = look.chainAnchorY ?? C.MID;
  const root = new THREE.Group(), rig = new THREE.Group(); root.name = 'player' + slot; root.add(rig); rig.add(look.root);
  const tag = new NameTag(name, fl, dim.topY + 0.1); root.add(tag.s);
  const fx = new Fx(root);
  // 部件的静止位姿（枢轴=关节，自然朝 -Y）
  const limbs = [['legL', 1], ['legR', -1], ['armL', 1], ['armR', -1]].map(([n, s]) => P[n] ? { n, s, o: P[n], p: P[n].position.clone(), sc: P[n].scale.clone(), arm: n[0] === 'a' } : null).filter(Boolean);
  for (const l of limbs) l.o.rotation.order = 'XZY';
  const hipDrop = dim.hipY - 0.02;

  const T = { ...REST }, N = { ...REST }, S = { ...REST }; // 目标、当前、切换瞬间的快照
  let state = '', st = 0, w = 1, wt = 0.15, t = slot * 2.31, phi = slot * 1.7, airT = 0, hangT = 0, gndT = 0, dizzy = 0, peak = 0, was = 1, pvx = 0, pvz = 0, em = 0, emT = 0, seenStun = 0, spinS = 1, spinX = 0, spinZ = 0, shake = 0, face = '', forced = null, sweat = 0, tear = 0, conf = 0, cYaw = 0, tens = 0, moveMag = 0, first = 1, full = 0, drip = 0;
  const sq = new Spring(250, 13, 1), sx = new Spring(95, 5.2), sz = new Spring(95, 5.2), hx = new Spring(26, 2.6), hz = new Spring(26, 2.6), tw = new Spring(60, 5), bg = new Spring(170, 9), op = new Spring(190, 11), ga = new Spring(70, 3.6), gb = new Spring(70, 3.6);
  const DF = { bendX: 0, bendZ: 0, bulge: 0, twist: 0, sloshX: 0, sloshZ: 0 };
  const c = { x: 0, y: 1, z: 0 }, q = new THREE.Quaternion(), qy = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'XZY'), pv = new THREE.Vector3(), tv = new THREE.Vector3();
  const setFace = (f) => { if (f !== face) { face = f; look.setFace?.(f); } };
  const gaze = (x, y) => look.setGaze?.(x, y);

  /** 盒子坐标 → root 坐标（跟着身体歪和压扁） */
  function local(x, y, z) { return tv.set(x * look.root.scale.x, y * look.root.scale.y, z * look.root.scale.z).applyQuaternion(rig.quaternion).add(rig.position); }

  /* ---- 各状态写目标姿势 T，返回表情 ---- */
  const DO = {
    idle() {
      const br = sin(t * 2.3), g = ((t * 0.16 + slot * 0.27) % 1) * 4, i = g | 0, u = smooth(min(1, (g - i) * 5)) * (1 - smooth(max(0, (g - i) * 5 - 4))), look_ = (i === 0 ? 1 : i === 2 ? -1 : 0) * u;
      T.ry = look_ * 0.32; T.tw = look_ * 0.22; T.rz = sin(t * 1.15) * 0.022; T.bg = 0.014 * br; T.bx = -look_ * 0.03; gaze(look_ * 0.95, i === 3 ? 0.55 * u : 0);
      armL(T, sin(t * 1.15) * 0.08, 0.34 + 0.05 * br, 0, 0.12); armR(T, -sin(t * 1.15) * 0.08, 0.34 + 0.05 * br, 0, 0.12); T.hy = 0;
      if (i === 1 && st > 5) { T.ra = 0.45 * max(0, sin(t * 11)) * u; T.rl = 1; } // 等烦了，抖脚
      return st > 14 ? 'dead' : 'calm';
    },
    run() {
      const s = clamp(moveMag / C.SPEED, 0.25, 1.25), a = sin(phi), b = cos(phi), pull = smooth((tens - 0.55) / 0.35);
      legs(T, 1.15 * s * a, -1.15 * s * a, 0.03, 1 - 0.42 * s * max(0, b), 1 - 0.42 * s * max(0, -b));
      const la = sin(phi - 1.15), lb = sin(phi - 2.4); // 身体比脚慢半拍，奶又比身体慢半拍
      T.hy = 0.06 * s * abs(cos(phi - 0.7)) - 0.012; T.rz = 0.19 * s * la; T.px = 0.1 * s + 0.05 * s * sin(phi * 2 - 1.2) + 0.34 * pull; T.ry = 0.14 * s * a; T.tw = -0.2 * s * la;
      T.bx = 0.2 * s * lb; T.bz = -0.05 * s + 0.04 * s * sin(phi * 2 - 2); T.sa = -0.06 * s * lb; T.sb = 0.03 * s * sin(phi * 2 - 2.6); T.bg = 0.02 * s * sin(phi * 2 - 1.6); T.op = 0.05 * s * max(0, sin(phi * 2 - 1));
      armL(T, -0.75 * s * a + 0.1, 0.78 + 0.16 * abs(b), 0.3, 0.42); armR(T, 0.75 * s * a + 0.1, 0.78 + 0.16 * abs(b), 0.3, 0.42);
      gaze(0, 0); if (pull > 0.4) { armL(T, -0.9 - 0.3 * a, 0.7, 0, 0.1); armR(T, -0.9 + 0.3 * a, 0.7, 0, 0.1); return 'strain'; }
      return 'calm';
    },
    air(p) {
      const up = smooth((p.vy + 1.5) / 5), k = sin(t * 23), k2 = cos(t * 23), panic = smooth((-p.vy - 1) / 5);
      legs(T, mix(0.95 * sin(t * 19), 0.55, up), mix(-0.95 * sin(t * 19), -0.5, up), mix(0.28, 0.1, up), 1 - 0.24 * up, 1 - 0.1 * up);
      T.px = mix(-0.12, 0.1, up); T.rz = 0.1 * sin(t * 9) * panic; T.bz = mix(-0.05, 0.04, up); T.tw = 0.2 * sin(t * 12) * panic;
      armL(T, mix(0.85 * k, 0.15, up), mix(2.05 + 0.55 * k2, 2.45, up), 0, 0.12); armR(T, mix(-0.85 * k, 0.15, up), mix(2.05 - 0.55 * k2, 2.45, up), 0, 0.12);
      T.Ll = T.Rl = 1 + 0.12 * up; T.op = panic * (0.26 + 0.12 * sin(t * 31)); T.bg = 0.02 * up; gaze(0, up > 0.5 ? 0.6 : -0.7);
      return p.vy < -6.5 || airT > 0.95 ? 'panic' : up > 0.5 ? 'oh' : 'calm';
    },
    sit() {
      const k = smooth((tens - 0.2) / 0.4), j = sin(t * 47) * 0.02 * k; T.hy = -hipDrop; legs(T, 1.46 + j, 1.46 - j, 0.3, 0.95, 0.95); T.lu = 0.075;
      const h = hypot(c.x, c.z) || 1; lean(T, -c.x / h * 0.3 * k, -c.z / h * 0.3 * k - 0.05); T.rz += j; const inf = smooth((st - 0.1) / 1.1); T.bg = 0.03 + inf * (0.105 + 0.012 * sin(t * 2.4)) + 0.03 * k + j * 0.25; T.lz = T.rzz = dim.depth * 0.5 - 0.13 + T.bg * 0.55;
      if (k > 0.35) { // 被人拽：两手死死抠地
        armL(T, 0.42 + j * 3, 0.62, 0, 0, 1.22, 0.06); armR(T, 0.42 - j * 3, 0.62, 0, 0, 1.22, 0.06); T.bz = 0.08 * k; gaze(0, 0); return 'strain';
      }
      // 没人拽：抱臂，摆烂
      const zf = dim.depth * 0.5 + T.bg * 0.75; armL(T, 0.92, -0.06, 1.42, 0.86, 1.02, zf - 0.02, 0.06); armR(T, 1.06, -0.06, 1.42, 0.86, 1.02, zf + 0.03, 0.06);
      T.la = 1.46 + 0.1 * max(0, sin(t * 6)); gaze(sin(t * 0.7) > 0.3 ? 0.4 : -0.2, 0.1); return st > 3.5 ? 'dead' : 'smug';
    },
    reel() {
      const s = sin(t * 7.5), h = hypot(c.x, c.z), a = clamp(PI / 2 + asin(clamp(c.y, -1, 1)) * 0.85, 0.75, 2.6), mv = clamp(moveMag / 2, 0, 1); T.ry = cYaw;
      const k = (0.4 + 0.08 * s) * (h > 0.15 ? 1 : 0.35); lean(T, -sin(cYaw) * k, -cos(cYaw) * k); T.hy = -0.03 + 0.02 * s;
      legs(T, 0.72 + mv * 0.5 * sin(phi), -0.12 - mv * 0.5 * sin(phi), 0.12); T.bz = -0.12 + 0.05 * s; T.bg = 0.075 + 0.045 * s; T.tw = 0.18 * s;
      armL(T, a + 0.34 * s, -0.52, 0.4, 0.05, 1.2 + 0.24 * s, 0.14, 0.05); armR(T, a - 0.34 * s, -0.52, 0.4, 0.05, 1.2 - 0.24 * s, 0.14, 0.05); gaze(0, 0); return 'strain';
    },
    climb() {
      const s = sin(t * 8.5); T.pv = anchorY; T.ry = cYaw; lean(T, hx.x * 0.45, hz.x * 0.45); T.rz += 0.09 * s; T.bx = 0.07 * s;
      const a = clamp(PI / 2 + asin(clamp(c.y, -1, 1)) * 0.95, 1.2, 2.85); armL(T, a + 0.3 * s, -0.42, 0.3, 0.02, 1.18 + 0.3 * s, 0.13, 0.05); armR(T, a - 0.3 * s, -0.42, 0.3, 0.02, 1.18 - 0.3 * s, 0.13, 0.05);
      legs(T, 0.55 + 0.6 * s, 0.55 - 0.6 * s, 0.3, 0.9, 0.9); T.hy = 0.03 * abs(s); T.bg = 0.06 + 0.04 * s; gaze(0, 0.8); return 'strain';
    },
    hang() { // 腰上被拎着，四肢耷拉
      T.pv = anchorY; lean(T, hx.x * 0.8, hz.x * 0.8); T.ry = 0.5 * sin(t * 0.8 + slot) + tw.x * 0.2; const d = T.px, r = T.rz, a = sin(t * 2.1), b = sin(t * 2.1 + 1.3); T.px += 0.24;
      legs(T, d * 0.9 + 0.3 + 0.14 * a + hz.v * 0.05, d * 0.9 + 0.12 + 0.14 * b + hz.v * 0.05, 0.02); T.lb = 0.05 + r * 0.8; T.rb = 0.05 - r * 0.8;
      armL(T, d * 0.9 + 0.42 + 0.12 * b, 0.1 + r * 0.8, 0, 0.03, 1.06); armR(T, d * 0.9 + 0.42 + 0.12 * a, 0.1 - r * 0.8, 0, 0.03, 1.06); T.bz = 0.13; T.sb = 0.03 * b; T.bg = 0.01 * a; gaze(0.1 * a, -0.5);
      return st > 5 && (t * 0.12 + slot * 0.3) % 1 < 0.6 ? 'cry' : 'dead';
    },
    stun() {
      const u = min(1, st / 0.5), sp = TAU * (1 - (1 - u) * (1 - u)); T.pv = 0.72; if (spinX) T.px = spinX * sp; else T.rz = spinZ * sp;
      const j = sin(t * 40) * 0.25; armL(T, j, 1.65, 0, 0, 1.12); armR(T, -j, 1.65, 0, 0, 1.12); legs(T, j, -j, 0.75); T.bg = 0.02; T.op = 0.45 * sin(PI * u); return 'dizzy';
    },
    dizzy() { const a = t * 7; lean(T, sin(a) * 0.17, cos(a) * 0.13); T.bx = 0.11 * sin(a - 0.9); T.bz = 0.11 * cos(a - 0.9); legs(T, 0.15 * sin(a), -0.15 * sin(a), 0.14); armL(T, 0.25, 0.7 + 0.2 * sin(a), 0, 0.2); armR(T, 0.25, 0.7 - 0.2 * sin(a), 0, 0.2); return 'dizzy'; },
    teeter() { const a = t * 17; T.px = 0.26 + 0.12 * sin(t * 6); T.rz = 0.08 * sin(t * 9); T.bz = -0.1; armL(T, 1.2 * sin(a), 1.5 + 0.5 * cos(a), 0, 0.05); armR(T, 1.2 * sin(a + 0.6), 1.5 + 0.5 * cos(a + 0.6), 0, 0.05); legs(T, -0.35, 0.18 + 0.2 * sin(a)); gaze(0, -0.9); return 'panic'; },
    emote() { return EM[em](st); },
  };
  const EM = [null,
    (s) => { // 笑到发癫：盒顶整个掀开当嘴，一手拍肚子一手乱挥
      const i = smooth(s / 0.22) * (1 - smooth((s - 3.45) / 0.3)), j = abs(sin(s * 14)), r = sin(s * 5.2 - 0.9), pat = max(0, sin(s * 14)); // r：前仰后合
      T.op = i * (0.72 + 0.2 * j); T.px = i * (-0.13 + 0.36 * r); T.rz = i * (0.08 * sin(s * 3.1) + 0.025 * sin(s * 28)); T.bz = i * -0.12 * sin(s * 5.2 - 1.9); T.bx = i * 0.05 * sin(s * 3.1 - 1); T.hy = 0.05 * i * j; T.bg = i * (0.115 + 0.03 * j); T.sa = 0.04 * i * sin(s * 14);
      legs(T, 0.1 + 0.55 * i * max(0, -sin(s * 7)), -0.12, 0.16); T.ll = 1 - 0.2 * i * max(0, -sin(s * 7)); // 笑得跺脚
      const z = dim.depth * 0.5 + T.bg * 0.7; armL(T, 0.95 + 0.38 * pat, 0.02 + 0.12 * pat, 1.35, 0.72, 1.05, z - 0.06, 0.04); armR(T, 0.5 * sin(s * 11), 2.3 + 0.55 * cos(s * 11), 0, 0.2 + 0.2 * sin(s * 11), 1.15);
      drip -= 1; if (drip <= 0 && s > 0.25 && s < 3.4) { drip = 17; const k = sin(s * 37), v = local(k * dim.width * 0.2, (dim.openY ?? dim.headY) + 0.05, dim.depth * 0.2); fx.spawn(CELL.drop, v.x, v.y, v.z, k * 0.9, 2.5 + 0.5 * cos(s * 23), 0.55 + 0.4 * cos(s * 19), 7.5, 0.75, 0.14 + 0.03 * k, -k * 0.5); fx.spawn(CELL.drop, v.x, v.y, v.z, -k * 0.6 - 0.35, 2.1, 0.8, 7.5, 0.65, 0.1, 0.4); }
      if ((s * 2.6 | 0) !== ((s - 1 / 60) * 2.6 | 0) && s < 3.3) { const k = (s * 2.6 | 0) % 2 ? 1 : -1; fx.spawn(CELL.ha, k * 0.55, 1.35, 0.3, k * 0.45, 0.7, 0, 0.4, 0.95, 0.32, -k * 0.25); } return i > 0.4 ? 'howl' : 'laugh'; },
    (s) => { // 扭屁股：转过身去，再回头瞄你
      const a = s * 9, i = smooth(s / 0.35) * (1 - smooth((s - 3.05) / 0.3)); T.ry = PI * 0.86 * i; T.hy = -0.05 + 0.035 * abs(cos(a)); T.px = 0.2 * i; T.rz = 0.24 * sin(a) * i; T.bx = 0.33 * sin(a) * i; T.tw = -0.4 * i + 0.25 * sin(a) * i; T.sa = 0.07 * sin(a - 1) * i; T.bg = 0.045 * i; legs(T, 0.12, 0.12, 0.16, 1 - 0.18 * max(0, sin(a)), 1 - 0.18 * max(0, -sin(a)));
      armL(T, -0.35, 0.95, 0.2, 0.75, 0.92); armR(T, -0.35, 0.95, 0.2, 0.75, 0.92); gaze(-0.9, 0.2); return 'smug'; },
    (s) => { // 躺平装死
      const k = smooth(s / 0.42), up = smooth((s - 5.9) / 0.5), l = k * (1 - up); T.px = -PI / 2 * l; T.hy = (dim.depth / 2 + 0.03) * l; T.hz = dim.height * 0.5 * l; T.yw = 1.95 * l; T.rz = 0.0; T.bg = 0.02 * sin(s * 2.2) * l; T.op = 0.3 * l * smooth((s - 0.6) / 0.3);
      const tw_ = s > 1.6 && s < 1.9 ? 0.5 * abs(sin(s * 32)) : 0; armL(T, 0.0, mix(0.4, 1.35, l), 0, 0); armR(T, 0.0, mix(0.4, 1.5, l), 0, 0); legs(T, 0.06 + tw_, 0.1, 0.38 * l);
      if (s > 0.9 && s < 5.2) fx.put(CELL.soul, 0.1 * sin(s * 2.6), 0.75 + min(1, (s - 0.9) * 0.3) * 0.75 + 0.04 * sin(s * 3), -0.1, 0.4 * smooth((s - 0.9) / 0.5) * (1 - smooth((s - 4.8) / 0.4)), 0.16 * sin(s * 2.2)); return up > 0.3 ? 'calm' : 'ko'; },
    (s) => { // 指人嘲讽
      const j = abs(sin(s * 13)), i = smooth(s / 0.2); T.ry = -0.42 * i; T.px = -0.22 * i + 0.03 * j; T.rz = 0.09 * i; T.hy = 0.02 * j; T.bg = 0.05 + 0.022 * j; T.bz = -0.07; legs(T, 0.36, -0.14, 0.1);
      armR(T, 1.72 + 0.07 * sin(s * 13), 0.62, 0, 0, 1.4, 0.12, 0, 1); armL(T, 0.95, -0.15, 1.3, 0.8, 1, dim.depth * 0.45, 0.04); gaze(0, 0); return s % 1.5 > 1.05 ? 'laugh' : 'smug'; },
    (s) => { // 转圈撒花
      const a = s * 6.6, i = smooth(s / 0.3) * (1 - smooth((s - 3.9) / 0.3)), h = abs(sin(s * 6.6)); T.ry = wrap(a * 1) ; T.hy = 0.32 * h * i; T.rz = 0.1 * sin(a * 2) * i; legs(T, 0.7 * h * sin(a), -0.7 * h * sin(a), 0.22 * h);
      armL(T, 0.25 * sin(a * 2), 2.5 + 0.3 * sin(a * 2), 0, 0.05, 1.12); armR(T, -0.25 * sin(a * 2), 2.5 - 0.3 * sin(a * 2), 0, 0.05, 1.12); T.bx = 0.08 * sin(a * 2);
conf += 1; if (conf % 3 === 0 && s < 3.7) { const n = conf / 3, r = n * 2.4, v = 0.9 + (n * 0.37 % 1) * 1.3; fx.spawn(CELL.confetti, cos(r) * 0.25, 1.5, sin(r) * 0.25, cos(r) * v, 3 + (n * 0.61 % 1) * 1.6, sin(r) * v, 5.4, 1.5, 0.13 + (n % 3) * 0.02, r, 5, CONF[n % CONF.length]); } return 'laugh'; },
  ];

  function choose(p, dt) {
    const air = !p.gr && (airT > 0.06 || p.vy > 3), spd = moveMag;
    if (em) { if (spd > 0.7 || air || p.anc || p.reel || p.stun || p.hanging || emT > EMOTE_T[em]) em = 0; else return 'emote'; }
    if (p.stun > 0 || (state === 'stun' && st < 0.5)) return 'stun';
    if (!p.gr && (p.hanging || (state === 'hang' && hangT < 0.12)) && (p.hanging || p.vy < 3)) return p.reel ? 'climb' : 'hang';
    if (air) return p.reel && tens > 0.3 ? 'climb' : 'air'; if (!p.gr && (state === 'air' || state === 'hang' || state === 'climb')) return state;
    if (p.anc) return 'sit'; if (p.reel) return 'reel'; if (spd > 0.45) return 'run'; if (dizzy > 0) return 'dizzy'; if (p.teeter) return 'teeter'; return 'idle';
  }

  function update(dt, p) {
    dt = clamp(dt || 0, 0, 0.05); t += dt; const yaw = p.yaw || 0, cy = cos(yaw), sy = sin(yaw), f = 1 - exp(-dt * 12);
    root.position.set(p.x, p.y, p.z); root.rotation.y = yaw;
    if (first) { pvx = p.vx; pvz = p.vz; was = p.gr; first = 0; }
    // 铁链方向 → 角色自身坐标，平滑
    const d = p.chainDir; if (d) { c.x = mix(c.x, d.x * cy - d.z * sy, f); c.y = mix(c.y, d.y, f); c.z = mix(c.z, d.x * sy + d.z * cy, f); }
    const target = hypot(c.x, c.z) > 0.2 ? atan2(c.x, c.z) : 0; cYaw = wrap(cYaw + wrap(target - cYaw) * f); tens = mix(tens, p.tension || 0, f); hx.to(c.x, dt); hz.to(c.z, dt);
    moveMag = hypot(p.vx, p.vz);
    // 起跳 / 落地 / 被撞
    if (p.gr) { gndT += dt; airT = 0; } else { airT += dt; gndT = 0; } hangT = p.hanging ? 0 : hangT + dt;
    if (was && !p.gr && p.vy > 3) { sq.v += 4.6; }
    if (!was && p.gr) { const v = -peak; if (v > 1.5) { sq.v -= min(8.5, 0.9 + v * 0.42); tw.v += (slot % 2 ? 1 : -1) * min(3, v * 0.2); bg.v += min(1.6, v * 0.13); if (v > 7) op.v += min(8, v * 0.45); }
      if (v > 9) for (let i = 0; i < min(7, v / 2.6); i++) { const a = i * 2.4 + t; fx.spawn(CELL.drop, cos(a) * 0.12, dim.topY - 0.28, sin(a) * 0.12, cos(a) * 1.3, 2.4 + (i % 3) * 0.6, sin(a) * 1.3, 9, 0.62, 0.13 + (i % 3) * 0.03, 0); }
      if (v > 17) dizzy = max(dizzy, 0.9); }
    peak = p.gr ? 0 : min(peak, p.vy); was = p.gr;
    if (p.stun > 0 && !seenStun) { const lx = p.vx * cy - p.vz * sy, lz = p.vx * sy + p.vz * cy; spinX = spinZ = 0; if (abs(lz) > abs(lx)) spinX = lz > 0 ? 1 : -1; else spinZ = lx > 0 ? -1 : 1; dizzy = 1.7; sq.v -= 5; } seenStun = p.stun > 0; dizzy = max(0, dizzy - dt);
    phi += moveMag * dt * TAU / 1.3; if (phi > 1e4) phi -= 1e4 - 1e4 % TAU;

    // 状态切换：从当前姿势快照平滑过渡，循环动作不会被抹平
    const ns = choose(p, dt); emT += dt; if (ns !== state) { for (const k of KEYS) S[k] = N[k]; if (state === 'stun') { S.px = wrap(S.px); S.rz = wrap(S.rz); } S.ry = wrap(S.ry); w = state ? 0 : 1; wt = BLEND[ns] || 0.15; if (ns === 'sit') sq.v -= 4.2; if (state === 'sit' && ns !== 'sit') sq.v += 3; state = ns; st = 0; } else st += dt;
    q.copy(root.quaternion).setFromAxisAngle(tv.set(0, 1, 0), yaw); fx.begin(q);
    for (const k of KEYS) T[k] = REST[k]; let want = DO[state](p) || 'calm';
    w = min(1, w + dt / wt); const k = smooth(w); for (const n of KEYS) N[n] = mix(S[n], T[n], k);
    if (dizzy > 0 && state !== 'emote') want = 'dizzy'; setFace(forced || want);

    // 弹性滞后：加速度把奶甩向反方向，盒身软软地跟
    const ax = (p.vx - pvx) / max(dt, 1e-3), az = (p.vz - pvz) / max(dt, 1e-3); pvx = p.vx; pvz = p.vz; const lx = ax * cy - az * sy, lz = ax * sy + az * cy;
    sx.to(clamp(-lx * 0.0075, -0.4, 0.4), dt); sz.to(clamp(-lz * 0.0075, -0.4, 0.4), dt); tw.to(0, dt); ga.to(clamp(-lx * 0.004, -0.14, 0.14), dt); gb.to(clamp(-lz * 0.004, -0.14, 0.14), dt);
    // 胀包：憋着慢慢鼓，一松劲“噗”地瘪回去
    if (bg.x > 0.085 && T.bg > 0.07) full = 1; if (full && T.bg < 0.045 && bg.x < 0.12 && state !== 'reel' && state !== 'climb' && state !== 'emote') { full = 0; puffOut(); }
    bg.to(N.bg, dt); op.to(max(0, N.op), dt);
    sq.to(p.gr ? 1 : clamp(1 + p.vy * 0.008, 0.93, 1.1), dt); const s = clamp(sq.x, 0.5, 1.4), wide = 1 / Math.sqrt(s);

    e.set(N.px, N.ry, N.rz); q.setFromEuler(e); pv.set(0, N.pv, 0); tv.copy(pv).applyQuaternion(q); rig.position.set(-tv.x, N.pv - tv.y + N.hy, N.hz - tv.z);
    if (N.yw) { qy.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, N.yw); q.premultiply(qy); rig.position.applyQuaternion(qy); } rig.quaternion.copy(q); look.root.scale.set(wide, s, wide);
    for (const l of limbs) {
      const o = l.o, L = l.s > 0; let a, b, len, r = 0, z = 0, x = 0, el = 0, pt = 0;
      if (l.arm) { if (L) { a = N.La; b = N.Lb; r = N.Lr; el = N.Le; len = N.Ll; z = N.Lz; x = N.Lx; pt = N.Lp; } else { a = N.Ra; b = N.Rb; r = N.Rr; el = N.Re; len = N.Rl; z = N.Rz; x = N.Rx; pt = N.Rp; } }
      else if (L) { a = N.la; b = N.lb; len = N.ll; z = N.lz; } else { a = N.ra; b = N.rb; len = N.rl; z = N.rzz; }
      o.position.set(l.p.x - l.s * x, l.p.y + (l.arm ? 0 : N.lu), l.p.z + z); o.rotation.set(-a, -l.s * r, l.s * b); o.scale.set(l.sc.x, l.sc.y * len, l.sc.z); if (l.arm) look.setLimb?.(l.n, el, pt);
    }
    DF.bendX = N.bx + sx.x; DF.bendZ = N.bz + sz.x; DF.bulge = bg.x + (1 - s) * 0.2; DF.twist = N.tw + tw.x * 0.35; DF.sloshX = N.sa + ga.x; DF.sloshZ = N.sb + gb.x;
    look.setTop?.(max(0, op.x)); look.deform?.(DF); look.update?.(dt);
    symbols(dt, want); fx.end(dt); tag.s.position.y = dim.topY + 0.1 + max(-0.35, N.hy) + (s - 1) * 0.8 - (state === 'emote' && em === 3 ? 0.25 : 0);
  }

  function puffOut() {
    op.v += 7.5; sq.v += 2.6; const v = local(0, (dim.openY ?? dim.headY) + 0.12, dim.depth * 0.45), x = v.x, y = v.y, z = v.z; fx.spawn(CELL.pu, x + 0.42, y + 0.2, z, 0.35, 0.8, 0, 1, 0.9, 0.46, -0.1);
    for (let i = 0; i < 4; i++) fx.spawn(CELL.cloud, x + (i - 1.5) * 0.1, y, z, (i - 1.5) * 0.7, 0.75 + 0.25 * (i % 2), 0.5, 0.6, 0.6, 0.2 + 0.05 * (i % 2), i, 1.5);
  }
  /* ---- 表情配套的漫画符号 ---- */
  function symbols(dt, want) {
    const f_ = forced || want;
    if (f_ === 'strain' || (f_ === 'panic' && state !== 'emote')) { sweat -= dt; if (sweat < 0) { sweat = f_ === 'panic' ? 0.13 : 0.24; const k = (t * 13 | 0) % 2 ? 1 : -1; const v = local(k * dim.width * 0.52, dim.headY + 0.08, 0.1); fx.spawn(CELL.sweat, v.x, v.y, v.z, k * 1.0, 1.5, 0.15, 6, 0.55, 0.15, -k * 0.7, k * 1.2); } }
    if (f_ === 'cry' || f_ === 'howl') { tear -= dt; if (tear < 0) { tear = f_ === 'howl' ? 0.14 : 0.09; for (const k of [-1, 1]) { const v = local(k * (dim.eyeX + 0.075), dim.faceY - 0.05, dim.faceZ + 0.01); fx.spawn(CELL.sweat, v.x, v.y, v.z, k * 0.55, 0.65, 0.35, 6, 0.55, 0.115, k * 0.5, 0); } } }
    if (f_ === 'dizzy') for (let i = 0; i < 3; i++) { const a = t * 5 + i * TAU / 3, v = local(0, dim.topY + 0.02, 0); fx.put(CELL.star, v.x + cos(a) * 0.4, v.y + sin(a * 2) * 0.03, v.z + sin(a) * 0.4, 0.2, sin(t * 6 + i) * 0.4); }
    if (state === 'sit' && tens > 0.45) { const v = local(-dim.width * 0.42, dim.headY + 0.17, dim.depth * 0.5); fx.put(CELL.vein, v.x, v.y, v.z, 0.2 + 0.025 * sin(t * 12), 0.1); }
    if (state === 'idle' && st > 14) for (let i = 0; i < 2; i++) { const u = (t * 0.4 + i * 0.5) % 1; fx.put(CELL.zz, 0.3 + u * 0.3, 1.35 + u * 0.5, 0.1, 0.2 * sin(PI * u), 0.2); }
  }

  return {
    root, look, name: tag,
    update,
    /** 1 傻笑 2 扭屁股 3 躺平 4 嘲讽 5 撒花；0 取消。移动/起跳/蹲/收链/被撞都会打断 */
    emote(id) { em = EM[id] ? id : 0; emT = 0; conf = 0; if (state === 'emote') { for (const k of KEYS) S[k] = N[k]; S.ry = wrap(S.ry); w = 0; st = 0; } },
    get emoting() { return em; }, get state() { return state; },
    setName(s) { tag.set(s); }, setNameVisible(v) { tag.s.visible = v; },
    /** 测试/过场用：强制表情，传 null 恢复自动 */
    forceFace(n) { forced = n || null; },
    /** 铁链拴点的世界坐标（跟着身体歪），写进 out */
    getAnchor(out) { return out.copy(local(0, anchorY, 0)).applyAxisAngle(THREE.Object3D.DEFAULT_UP, root.rotation.y).add(root.position); },
    dispose() { root.removeFromParent(); tag.dispose(); fx.dispose(); look.dispose?.(); },
  };
}
