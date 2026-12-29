// 场景总装：createWorld({scene,camera,renderer,L,quality}) → {update(dt,{tick,s,focus,zone}), setQuality(q), dispose()}
// 静态几何按段合并（每段 1 个主网格 + 1 个墙体 + 贴纸 + 光晕 + 玻璃），会动的全部塞进一个 BatchedMesh。
import * as THREE from 'three';
import { solidTransform } from '/shared/sim.js';
import { DT } from '/shared/constants.js';
import { Builder, ShadowProxy, setLayers, spec, rng, hash, clamp, lerp, smooth } from './world/kit.js';
import { layerIndex, buildLayers, Stickers } from './world/textures.js';
import { palOf, PAL, makeUniforms, makeMaterials, makeEnv } from './world/materials.js';
import { shape, needsAnim, isGone, plateFrame, swingRig, swingMount } from './world/solids.js';
import { KINDS } from './world/deco.js';
import { buildShaft, SHAFT } from './world/shaft.js';
import { buildSky, SUN_DIR } from './world/sky.js';
import { buildFlares, buildDecals, buildWinds, buildDust, buildMist, buildFlags, buildGoal, buildSour } from './world/extras.js';

const TRIKE = /_(cargo|cargoStripe|trike\w*|wheel\d|wheelCap\d|elder\d)$/;
setLayers(layerIndex());
/** 各画质的精细度：lod 圆周段数系数；view 竖直方向画多远(米)；anim 动画物体范围 */
const QC = { high: { lod: 0.9, wall: 0.72, view: 30, anim: 30, flat: 0.25, wflat: 0.6 }, mid: { lod: 0.64, wall: 0.46, view: 22, anim: 20, flat: 1.0, wflat: 3 }, low: { lod: 0.46, wall: 0.34, view: 18, anim: 16, flat: 1.7, wflat: 6 } };

export function createWorld({ scene, camera, renderer, L, quality = 'mid' }) {
  let W = null, q = quality;
  if (camera && camera.far < 700) { camera.far = 700; camera.updateProjectionMatrix(); }
  const make = () => { W = build({ scene, camera, renderer, L, quality: q }); };
  make();
  return {
    update(dt, o) { W.update(dt, o || {}); },
    setQuality(n) { if (n === q) return; q = n; W.dispose(); make(); },
    dispose() { W.dispose(); },
    /** 加载时调一次：把五段的材质编译好、几何和贴图全传进显存，爬到新区段不卡。r/cam 可省略 */
    warmup(r = renderer, cam = camera) { return W.warmup(r, cam); },
    get stats() { return W.stats; },
  };
}

function build({ scene, camera, renderer, L, quality }) {
  const low = quality === 'low', high = quality === 'high', qc = QC[quality] || QC.mid, root = new THREE.Group(); root.name = 'world'; scene.add(root);
  const zones = L.level.zones, pals = zones.map(palOf), zi5 = zones.findIndex(z => palOf(z, zones.indexOf(z)) === PAL.z5), hasRoof = zi5 >= 0, roofY = hasRoof ? zones[zi5].y0 : zones[zones.length - 1].y1 + 4;
  const U = makeUniforms(), aniso = Math.min(low ? 2 : 8, renderer.capabilities.getMaxAnisotropy());
  const layers = buildLayers(low ? 256 : 512, aniso); U.uAtlas.value = layers;
  const MT = makeMaterials(U, quality, layerIndex().ice), stickers = new Stickers(low ? 1024 : 2048);

  /* ---------- 建模上下文 ---------- */
  const nz = zones.length, SP = zones.map(() => new ShadowProxy()), B = zones.map((_, i) => ({ solid: new Builder(qc.lod, low ? null : SP[i]), wall: new Builder(qc.wall), glass: new Builder(qc.lod) })), deferred = [], flares = [], mist = [], anims = new Map(), animInst = [];
  for (const b of B) { b.solid.flat = b.glass.flat = qc.flat; b.wall.flat = qc.wflat; }
  const statics = L.solids.filter(s => !s.dyn && !s.ghost && !s.crumble && !isGone(s) && s.type !== 'sph' && s.id !== 'ground');
  const v = new THREE.Vector3(), v2 = new THREE.Vector3();
  const inXZ = (s, x, y, z, pad = 0) => { const T = s.T0, m = T.m; if (m[4] < 0.9) return false; const dx = x - T.x, dy = y - T.y, dz = z - T.z, lx = m[0] * dx + m[3] * dy + m[6] * dz, lz = m[2] * dx + m[5] * dy + m[8] * dz; return s.type === 'box' ? Math.abs(lx) <= s.hx + pad && Math.abs(lz) <= s.hz + pad : lx * lx + lz * lz <= (s.r + pad) * (s.r + pad); };
  const groundY = L.byId.has('ground') ? L.byId.get('ground').T0.y + L.byId.get('ground').hy : -1e9;
  function context(b, z, wall) {
    const k = {
      b, q: quality, low, lean: low || (wall && !high), zone: z, pal: pals[z], roofY, legTop: true, R: rng(1), wz: 0, idx: 0,
      at(x, y, zz, fn, ry = 0, s = 1) { b.at(x, y, zz, ry, fn, s); },
      world(fn) { const m = b.M.clone(); b.stack.push(m); b.set(new THREE.Matrix4()); fn(); b.set(b.stack.pop()); },
      scale() { const e = b.M.elements; return Math.hypot(e[4], e[5], e[6]); },
      below(x, y, zz, maxd) { if (wall) return y - 0.001; v.set(x, y, zz).applyMatrix4(b.M); let top = -1e9; if (groundY <= v.y + 0.05) top = groundY; for (const s of statics) { const t = s.T0.y + s.hy; if (t > top && t <= v.y + 0.05 && inXZ(s, v.x, v.y, v.z, 0.05)) top = t; } const d = (v.y - top) / k.scale(); return d <= maxd ? y - d : null; },
      above(x, y, zz, maxd) { if (wall) return null; v.set(x, y, zz).applyMatrix4(b.M); let bot = 1e9; for (const s of statics) { const t = s.T0.y - s.hy; if (t < bot && t >= v.y - 0.05 && inXZ(s, v.x, v.y, v.z)) bot = t; } const d = (bot - v.y) / k.scale(); return d <= maxd ? d : null; },
      behind(x, y, zz, d) { for (const t of [0.12, d * 0.6, d]) { v.set(x, y, zz - t).applyMatrix4(b.M); for (const s of statics) if (Math.abs(v.y - s.T0.y) <= s.hy + 0.1 && inXZ(s, v.x, v.y, v.z, 0.08)) return true; } return false; },
      sticker(key, w, h, draw, o = {}) { deferred.push({ M: b.M.clone(), zone: z, w, h, wall, soft: b.soft, req: stickers.add(key, w, h, draw, o.ppm), z: o.z ?? 0.01, sp: spec('plain', o.tint || '#ffffff', { ro: 0.5, em: o.em || 0, a: o.a ?? 1 }) }); },
      sprite(name, w, h, color, a = 1, zz = 0) { deferred.push({ M: b.M.clone(), zone: z, w, h, wall, req: stickers.req.get(name), z: zz, sp: spec('plain', color, { ro: 0.9, a }) }); },
      halo(w, h, zz, color, a = 0.5) { deferred.push({ M: b.M.clone(), zone: z, w, h, wall, req: stickers.req.get('soft'), z: zz, glow: true, sp: spec('plain', color, { em: 1, a }) }); },
      pool(size, color, a) { b.at(0, 0, 0, 0, () => k.halo(size, size, 0, color, a), 1, -90); },
      ao(w, d, a = 0.42) { b.at(0, 0.018, 0, 0, () => k.sprite('box', w, d, '#1c1c3a', a), 1, -90); },
      flare(x, y, zz, size, color, a = 0.5, blink = 0) { v.set(x, y, zz).applyMatrix4(b.M); flares.push({ x: v.x, y: v.y, z: v.z, size: size * k.scale(), color, a, blink, zone: z }); },
      mist(x, y, zz, size, color, a) { v.set(x, y, zz).applyMatrix4(b.M); mist.push({ x: v.x, y: v.y, z: v.z, size, color, a }); },
      anim(key, make, upd, off = [0, 0, 0]) { let g = anims.get(key); if (!g) { const nb = new Builder(b.lod); nb.flat = b.flat; nb.soft = b.soft; make(nb); anims.set(key, g = { b: nb, n: 0 }); } g.n++; animInst.push({ g, base: b.M.clone().multiply(new THREE.Matrix4().makeTranslation(...off)), upd, zone: z }); },
    }; return k;
  }
  const deco = zones.map((_, i) => context(B[i].solid, i, false));

  /* ---------- 物体 ---------- */
  const dyn = [], mat4of = (T, M) => { const m = T.m; return M.set(m[0], m[1], m[2], T.x, m[3], m[4], m[5], T.y, m[6], m[7], m[8], T.z, 0, 0, 0, 1); }, M0 = new THREE.Matrix4(), M1 = new THREE.Matrix4(), M2 = new THREE.Matrix4();
  const cargo = L.solids.find(s => /_cargo$/.test(s.id)), hasTruck = (L.level.deco || []).some(d => d.kind === 'truck'), swapTrike = cargo && !hasTruck; let truckPos = null;
  for (const cs of L.solids) {
    if (isGone(cs) || cs.id === 'ground') continue; if (swapTrike && TRIKE.test(cs.id)) continue;
    const z = clamp(cs.zone ?? nz - 1, 0, nz - 1), pal = pals[z];
    if (needsAnim(cs)) {
      const o = { solid: new Builder(qc.lod), glass: new Builder(qc.lod) }; o.solid.flat = qc.flat; o.solid.soft = o.glass.soft = !!cs.ghost; shape(o, cs, pal, L); o.solid.soft = true; const T0 = solidTransform(cs, 0, 0);
      if (cs.swing) { const buddy = L.solids.some(s => s !== cs && s.ghost && s.swing && Math.hypot(s.pos[0] - cs.pos[0], s.pos[2] - cs.pos[2]) < 3.5 && s.pos[1] > cs.pos[1] && s.pos[1] < cs.pos[1] + (cs.swing.arm || 0) + 1); if (!buddy && !cs.ghost) { swingRig(o.solid, cs, pal); M0.identity().setPosition(cs.pos[0], cs.pos[1], cs.pos[2]); B[z].solid.set(M0); swingMount(B[z].solid, cs, pal); B[z].solid.set(M0.identity()); } }
      if (cs.plate) { B[z].solid.set(mat4of(T0, M0)); plateFrame(B[z].solid, cs, pal); B[z].solid.set(M0.identity()); }
      if (cs.move && !cs.ghost && cs.type === 'box' && Math.hypot(cs.move.to[0], cs.move.to[2]) > 2.5 && Math.abs(cs.move.to[1]) < 1 && cs.mat !== 'invisible' && !cs.knock) { const t = cs.move.to, y = cs.pos[1] - cs.hy - 0.32, rail = spec('plain', pal.dark, { ro: 0.5 }); B[z].solid.tube([[cs.pos[0], y, cs.pos[2]], [cs.pos[0] + t[0], y + t[1], cs.pos[2] + t[2]]], 0.09, rail, { seg: 7 }); for (const e of [0, 1]) B[z].solid.at(cs.pos[0] + t[0] * e, y + t[1] * e, cs.pos[2] + t[2] * e, 0, () => B[z].solid.ball(0.2, spec('plain', pal.accent2, { ro: 0.3 }), { seg: 12, rows: 8 })); }
      dyn.push({ cs, o, z, y: cs.pos[1], st: { gone: 0, pop: 1, press: 0, wob: 0, wv: 0, glow: 0 }, T: T0, col: new THREE.Color(1, 1, 1) }); continue;
    }
    const o = B[z]; mat4of(cs.T0, M0); o.solid.set(M0); o.glass.set(M0); o.solid.soft = o.glass.soft = !!cs.ghost; shape(o, cs, pal, L); o.solid.soft = o.glass.soft = false;
    if (!cs.ghost && cs.type === 'box' && z < nz && cs.mat !== 'glass' && cs.hx > 0.45 && cs.hz > 0.45) { // 压在别的物体上：接触暗边
      const T = cs.T0, bot = T.y - cs.hy; let hit = Math.abs(bot - groundY) < 0.06; if (!hit) for (const s of statics) if (s !== cs && Math.abs(s.T0.y + s.hy - bot) < 0.06 && inXZ(s, T.x, bot, T.z)) { hit = true; break; } if (hit) o.solid.at(0, -cs.hy, 0, 0, () => deco[z].ao(cs.hx * 2 + 1.1, cs.hz * 2 + 1.1, 0.5)); }
    o.solid.set(M0.identity()); o.glass.set(M0);
  }
  /* ---------- 装饰 ---------- */
  const rel = zones.map(() => [0, 0]); for (const d of L.level.deco || []) if (d.to) { const o = zones[d.zone].origin, l = Math.hypot(...d.to), a = Math.hypot(d.to[0] - d.pos[0] + o[0], d.to[1] - d.pos[1] + o[1], d.to[2] - d.pos[2] + o[2]); rel[d.zone][0] += l; rel[d.zone][1] += a; } // to 有的段写相对、有的写绝对：按整段哪种更短来判断
  (L.level.deco || []).forEach((d0, i) => {
    let d = d0; const z = d.zone || 0, k = deco[z], fn = KINDS[d.kind]; if (!fn) { console.warn('没有这种装饰', d.kind); return; }
    if (d.to && rel[z][1] < rel[z][0]) { const o = zones[z].origin; d = { ...d, to: [d.to[0] - d.pos[0] + o[0], d.to[1] - d.pos[1] + o[1], d.to[2] - d.pos[2] + o[2]] }; }
    if (swapTrike && d.kind === 'sign' && Math.hypot(d.pos[0] - cargo.pos[0], d.pos[1] - cargo.pos[1], d.pos[2] - cargo.pos[2]) < 1.3) return; // 贴在旧车厢上的牌子，新车自己有
    if (d.kind === 'cable') { let hit = 0; const sag = d.sag ?? Math.hypot(...d.to) * 0.07; for (let j = 1; j < 24; j++) { const t = j / 24, x = d.pos[0] + d.to[0] * t, y = d.pos[1] + d.to[1] * t - sag * 4 * t * (1 - t), zz = d.pos[2] + d.to[2] * t; for (const o of statics) if (inXZ(o, x, y, zz) && y > o.T0.y - o.hy && y < o.T0.y + o.hy + 1.9) { hit = 1; break; } } if (hit) return; } // 从平台里穿出来、扫到人头顶的线不画
    k.R = rng(hash(d.kind + i + d.pos.join())); k.pal = pals[z]; const r = d.rot || [0, 0, 0]; k.b.soft = true; k.b.at(d.pos[0], d.pos[1], d.pos[2], r[1], () => fn(k, d), d.scale ?? 1, r[0], r[2]); k.b.soft = false; if (d.kind === 'truck') truckPos = d.pos;
  });
  if (swapTrike) { const z = clamp(cargo.zone ?? nz - 1, 0, nz - 1), k = deco[z], p = cargo.pos; k.R = rng(4); truckPos = [p[0] - 0.7, p[1] - 1.2, p[2]]; k.at(...truckPos, () => KINDS.truck(k, {}), -90); }
  /* ---------- 竖井 ---------- */
  buildShaft({ zones, roofY, hasRoof, mk: (i) => { const k = context(B[i].wall, i, true); k.R = rng(100 + i * 7); return k; } });
  const flags = buildFlags(L, { b: (z) => B[z].solid }, pals, U);
  /* 冷气与蒸汽 */
  zones.forEach((z, i) => { const id = Object.keys(PAL).find(a => PAL[a] === pals[i]), R = rng(50 + i), n = low ? 0 : id === 'z1' ? 20 : id === 'z3' ? 12 : id === 'z2' ? 4 : 0; for (let j = 0; j < n; j++) { const a = R() * 6.283, r = 6 + R() * 14; mist.push({ x: Math.cos(a) * r, y: z.y0 + (id === 'z1' ? (j < 14 ? 0.5 + R() * 1.4 : 5 + R() * 10) : R() * (z.y1 - z.y0)), z: Math.sin(a) * r, size: 5 + R() * 5, color: id === 'z1' ? '#f2fbff' : id === 'z3' ? '#fff0ee' : '#fffaf0', a: id === 'z1' ? 0.34 : 0.2 }); } });

  /* ---------- 贴纸图集落位 ---------- */
  const stickerTex = stickers.bake(aniso); U.uSticker.value = stickerTex; const SB = zones.map(() => [new Builder(), new Builder()]);
  for (const s of deferred) { const b = SB[s.zone][s.glow ? 1 : 0]; b.soft = !!s.soft; b.set(s.M); b.at(0, 0, s.z, 0, () => b.plane(s.w, s.h, s.sp, { rect: s.req.rect })); }
  /* ---------- 成网格 ---------- */
  const chunks = [], put = (g, m, o = {}) => { const x = new THREE.Mesh(g, m); x.receiveShadow = o.recv !== false; x.renderOrder = o.order || 0; x.matrixAutoUpdate = false; x.userData.tag = o.tag; root.add(x); const bb = g.boundingBox; chunks.push({ m: x, lo: bb.min.y, hi: bb.max.y, tag: o.tag }); return x; };
  const shadowMat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  zones.forEach((z, i) => { // 主几何按「楼层 × 象限」切块，墙按「楼层 × 朝向」切块：看不见的块整块不画
    const H = z.y1 - z.y0, n = Math.max(1, Math.round(H / 7.5)), slab = (y) => clamp(Math.floor((y - z.y0) / H * n), 0, n - 1);
    if (!B[i].solid.empty) for (const g of B[i].solid.chunks((x, y, zz) => slab(y) * 4 + (x > 0 ? 1 : 0) + (zz > 0 ? 2 : 0))) put(g, MT.solid, { tag: 'solid' });
    if (!B[i].wall.empty) for (const g of B[i].wall.chunks((x, y, zz) => slab(y) * 4 + (Math.abs(x) > Math.abs(zz) ? (x > 0 ? 0 : 1) : zz > 0 ? 2 : 3))) put(g, MT.wall, { tag: 'wall' });
    if (!B[i].glass.empty) put(B[i].glass.build(), MT.glass, { order: 2, tag: 'glass' }); if (!SB[i][0].empty) put(SB[i][0].build(), MT.sticker, { order: 1, tag: 'sticker' }); if (!SB[i][1].empty) put(SB[i][1].build(), MT.glow, { order: 4, recv: false, tag: 'glow' });
    if (!SP[i].empty) for (const g of SP[i].chunks((x, y) => slab(y))) { const x = new THREE.Mesh(g, shadowMat); x.castShadow = true; x.layers.set(1); x.matrixAutoUpdate = false; root.add(x); chunks.push({ m: x, lo: g.boundingBox.min.y, hi: g.boundingBox.max.y, tag: 'shadow' }); }
  });
  /* 动态批 */
  const solidsG = [], glassG = []; for (const d of dyn) { if (!d.o.solid.empty) solidsG.push([d, d.o.solid.build()]); if (!d.o.glass.empty) glassG.push([d, d.o.glass.build()]); }
  const animG = [...anims.values()].map(a => [a, a.b.build()]);
  const batch = (list, extra, mat) => { let vc = 0, ic = 0, n = 0; for (const [, g] of [...list, ...extra]) { vc += g.attributes.position.count; ic += g.index.count; } n = list.length + extra.reduce((a, [x]) => a + x.n, 0); if (!n) return null; const m = new THREE.BatchedMesh(n, vc, ic, mat); m.sortObjects = false; m.frustumCulled = false; m.castShadow = m.receiveShadow = true; root.add(m); return m; };
  const bm = batch(solidsG, [], MT.solid), ba = batch([], animG, MT.solid), bg = batch(glassG, [], MT.glass); if (ba) ba.castShadow = false; if (bg) { bg.renderOrder = 2; bg.castShadow = false; }
  for (const [d, g] of solidsG) { d.id = bm.addInstance(bm.addGeometry(g)); bm.setColorAt(d.id, d.col); g.dispose(); } for (const [d, g] of glassG) { d.gid = bg.addInstance(bg.addGeometry(g)); g.dispose(); } for (const [a, g] of animG) { a.geo = ba.addGeometry(g); g.dispose(); } for (const a of animInst) { a.id = ba.addInstance(a.g.geo); ba.setColorAt(a.id, new THREE.Color(1, 1, 1)); a.y = a.base.elements[13]; }
  for (const d of dyn) d.o = null; B.length = SP.length = 0; deferred.length = 0;

  /* ---------- 灯光 ---------- */
  const env = low ? null : makeEnv(renderer); if (env) scene.environment = env.texture;
  const hemi = new THREE.HemisphereLight(0xffffff, 0x888888, 1), sun = new THREE.DirectionalLight(0xffffff, 2.5), fill = new THREE.DirectionalLight(0xffffff, 0.5), spotA = low ? null : new THREE.PointLight(0xffffff, 0, 16, 1.6); root.add(hemi, sun, sun.target, fill, fill.target); if (spotA) root.add(spotA);
  if (!low) { sun.castShadow = true; sun.shadow.camera.layers.enable(1); const s = high ? 2048 : 1536; sun.shadow.mapSize.set(s, s); const c = sun.shadow.camera, h = 19; c.left = -h; c.right = h; c.top = h; c.bottom = -h; c.near = 1; c.far = 90; sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.035; sun.shadow.radius = high ? 2.6 : 1.8; }
  if (!scene.fog) scene.fog = new THREE.Fog(0xffffff, 20, 80);

  /* ---------- 小系统 ---------- */
  const sky = buildSky({ U, solidMat: MT.solid, roofY, quality }); root.add(sky.group);
  const decals = buildDecals(24, U), winds = buildWinds(L.winds, U), dust = buildDust(low ? 90 : 240, U), goal = buildGoal(L, truckPos, U), flareM = flares.length ? buildFlares(flares, U) : null, mistM = low ? null : buildMist(mist, U); let sour = null;
  root.add(decals.mesh, dust.mesh); if (winds.mesh) root.add(winds.mesh); if (goal) root.add(goal.mesh); if (flareM) root.add(flareM); if (mistM) root.add(mistM); if (flags) root.add(flags.mesh);
  zones.forEach((z, i) => { U.uFogY.value[i] = i ? z.y0 : -1e5; }); for (let i = 0; i < 5; i++) U.uFogC.value[i].set((pals[i] || pals[nz - 1]).fog);

  /* ---------- 每帧 ---------- */
  const linP = pals.map(p => { const o = {}; for (const k of ['sky', 'gnd', 'sun', 'fog', 'glow']) o[k] = new THREE.Color(p[k]); return Object.assign(o, { sunI: p.sunI, hemi: p.hemi, env: p.env, fogN: p.fogN, fogF: p.fogF, out: p === PAL.z5 ? 1 : 0 }); });
  const cur = { sky: linP[0].sky.clone(), gnd: linP[0].gnd.clone(), sun: linP[0].sun.clone(), fog: linP[0].fog.clone(), glow: linP[0].glow.clone(), sunI: 2, hemi: 1, env: 0.5, fogN: 10, fogF: 60, out: 0 }, tgt = { sky: new THREE.Color(), gnd: new THREE.Color(), sun: new THREE.Color(), fog: new THREE.Color(), glow: new THREE.Color() };
  let first = true, clock = 0; const focus = new THREE.Vector3(), fv = new THREE.Vector3(), dirIn = new THREE.Vector3(0.36, 1, 0.42).normalize(), dir = new THREE.Vector3(), qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), prevVy = [0, 0, 0, 0], tmpC = new THREE.Color(), white = new THREE.Color(1, 1, 1);
  const aces = (c) => { // 近似 ACES，让别家材质用的 scene.fog 跟画面同色
    if (high) return c; const f = (x) => clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0, 1); return tmpC.setRGB(f(c.r * 0.6 * renderer.toneMappingExposure), f(c.g * 0.6 * renderer.toneMappingExposure), f(c.b * 0.6 * renderer.toneMappingExposure)); };
  /** 从 (x,y,z) 往下找最近的可站面 */
  const drop = (x, y, z) => { let best = -1e9; for (const cs of L.solids) { if (cs.ghost || isGone(cs) || x < cs.lo[0] || x > cs.hi[0] || z < cs.lo[2] || z > cs.hi[2] || cs.lo[1] > y + 0.3 || cs.hi[1] < best) continue; const T = cs.dyn ? (cs._wT || cs.T0) : cs.T0; if (!T) continue; if (cs.crumble && cs._gone) continue; const m = T.m; if (cs.type === 'sph') continue; if (m[4] < 0.5) continue; const dx = x - T.x, dz = z - T.z, yy = T.y + (cs.hy - m[1] * dx - m[7] * dz) / m[4], dy = yy - T.y, lx = m[0] * dx + m[3] * dy + m[6] * dz, lz = m[2] * dx + m[5] * dy + m[8] * dz; const ok = cs.type === 'box' ? Math.abs(lx) <= cs.hx + 0.06 && Math.abs(lz) <= cs.hz + 0.06 : lx * lx + lz * lz <= cs.r * cs.r; if (ok && yy <= y + 0.3 && yy > best) best = yy; } return best; };

  function update(dt, { tick = 0, s = null, focus: f, zone } = {}) {
    dt = Math.min(dt || 0, 0.1); clock += dt; if (f) focus.copy(f); const t = tick * DT; U.uTime.value = t % 3600;
    let zi = typeof zone === 'number' ? zone : zone && zone.id ? zones.findIndex(z => z.id === zone.id) : -1; if (zi < 0 || zi >= nz) { zi = 0; for (let i = 0; i < nz; i++) if (focus.y >= zones[i].y0 - 1) zi = i; }
    /* 灯光按高度在相邻两段之间过渡 */
    let a = 0; for (let i = 0; i < nz; i++) if (focus.y >= zones[i].y0) a = i; let b = a, k = 0; const up1 = a + 1 < nz ? zones[a].y1 - focus.y : 99, dn1 = a > 0 ? focus.y - zones[a].y0 : 99; if (up1 < 2.5) { b = a + 1; k = 0.5 * (1 - up1 / 2.5); } else if (dn1 < 2.5) { b = a - 1; k = 0.5 * (1 - dn1 / 2.5); }
    const A = linP[a], C = linP[b], e = first ? 1 : 1 - Math.exp(-dt * 3.2); for (const n of ['sky', 'gnd', 'sun', 'fog', 'glow']) { tgt[n].copy(A[n]).lerp(C[n], k); cur[n].lerp(tgt[n], e); } for (const n of ['sunI', 'hemi', 'env', 'fogN', 'fogF', 'out']) cur[n] = lerp(cur[n], lerp(A[n], C[n], k), e); first = false;
    const dawn = hasRoof ? smooth(roofY - 2, zones[zi5].y1 - 3, focus.y) : 1, camOut = hasRoof ? smooth(roofY - 26, roofY + 1, camera.position.y) : 1;
    hemi.color.copy(cur.sky); hemi.groundColor.copy(cur.gnd); hemi.intensity = cur.hemi * (low ? 1.05 : 0.42); if (!low) scene.environmentIntensity = cur.env * 0.55; sun.color.copy(cur.sun); sun.intensity = cur.sunI * (low ? 0.8 : 0.8) * lerp(1, 0.72 + 0.4 * dawn, cur.out);
    dir.copy(dirIn).lerp(v2.set(SUN_DIR.x, 0.62, SUN_DIR.z).normalize(), cur.out).normalize(); fill.color.copy(cur.glow); fill.intensity = 0.3; fill.position.copy(focus).add(v.set(-dir.x * 10, 4, -dir.z * 10)); fill.target.position.copy(focus);
    /* 阴影相机跟随 + 贴像素，防抖 */
    qa.setFromUnitVectors(up, dir); if (sun.castShadow) { const tx = 38 / sun.shadow.mapSize.x; qb.copy(qa).invert(); fv.copy(focus).applyQuaternion(qb); fv.x = Math.round(fv.x / tx) * tx; fv.z = Math.round(fv.z / tx) * tx; fv.applyQuaternion(qa); } else fv.copy(focus); sun.target.position.copy(fv); sun.position.copy(fv).addScaledVector(dir, 42);
    if (spotA) { spotA.color.copy(cur.glow); spotA.intensity = lerp(9, 0, cur.out); spotA.position.set(focus.x * 0.6, focus.y + 5.5, focus.z * 0.6); }
    U.uFog.value.set(cur.fogN, cur.fogF, 1, qc.view); scene.fog.color.copy(aces(cur.fog)); scene.fog.near = cur.fogN; scene.fog.far = cur.fogN + cur.fogF * 1.3; U.uRim.value.copy(cur.sky);
    sky.uniforms.uDawn.value = dawn; sky.uniforms.uVeil.value = hasRoof ? (1 - camOut) * 0.92 : 0; sky.uniforms.uVeilC.value.copy(linP[Math.min(nz - 1, a + 1)].fog); sky.setVisible(hasRoof && camera.position.y > roofY - 6);
    camera.updateMatrixWorld(); U.uSunV.value.copy(dir).transformDirection(camera.matrixWorldInverse); v.copy(focus); v.y += 0.9; v.applyMatrix4(camera.matrixWorldInverse); U.uFocus.value.set(v.x, v.y, v.z, f && s && s.players.some(p => p.on) ? 1 : 0); U.uFocusY.value = focus.y - 0.35;
    /* 只画附近几段 */
const cy = camera.position.y, R = U.uFog.value.w; for (const c of chunks) c.m.visible = c.tag === 'shadow' ? c.lo < focus.y + 17 && c.hi > focus.y - 6 : c.lo < cy + R && c.hi > cy - R;

    /* 动态物体 */
    const range = qc.anim; for (const d of dyn) {
      const cs = d.cs, st = d.st, near = Math.abs(d.y - focus.y) < range; if (d.vis !== near) { d.vis = near; if (d.id !== undefined) bm.setVisibleAt(d.id, near); if (d.gid !== undefined) bg.setVisibleAt(d.gid, near); } if (!near) continue;
      const T = cs.dyn ? solidTransform(cs, tick, cs.drive && s ? s.dr[cs.di] : 0) : d.T; cs._wT = T; mat4of(T, M0); let col = white, vis = true;
      if (cs.crumble) {
        const t0 = s ? s.cr[cs.ci] : 0, el = t0 ? (tick - t0) * DT : -1, D = cs.crumble.delay, Rr = cs.crumble.respawn; cs._gone = t0 && el >= D && el < D + Rr;
        if (el >= 0 && el < D) { const q = clamp(el / D, 0, 1), am = 0.02 + q * 0.055, w = t * 55; M1.makeRotationFromEuler(eul.set(Math.sin(w * 1.1) * am * 0.5, Math.sin(w * 0.7) * am * 0.4, Math.cos(w) * am * 0.6)); M1.setPosition(Math.sin(w * 1.3) * am, -q * 0.07 + Math.abs(Math.sin(w)) * 0.02, Math.cos(w * 1.7) * am); M0.multiply(M1); col = tmpK.setRGB(1, lerp(1, 0.5, q * (0.6 + 0.4 * Math.sin(t * 22))), lerp(1, 0.42, q)); st.pop = 0; }
        else if (cs._gone) { const g = el - D, left = Rr - g; if (g < 0.75) { const sc = clamp(1.25 - g * 1.4, 0.05, 1); M1.makeRotationFromEuler(eul.set(g * 2.2, g * 0.9, g * -2.9)); M1.scale(v.setScalar(sc)); M1.setPosition(0, -g * g * 11 - g * 1.2, 0); M0.multiply(M1); } else if (left < 0.32) { const u = 1 - left / 0.32; M1.makeScale(u, u, u); M0.multiply(M1); } else vis = false; st.pop = 0; }
        else if (st.pop < 1) { st.pop = Math.min(1, st.pop + dt * 2.2); const u = st.pop, e2 = 1 + Math.sin(u * 13) * 0.14 * (1 - u); M1.makeScale(e2, 2 - e2, e2); M0.multiply(M1); }
      }
      if (cs.bounce) {
        if (s) for (let i = 0; i < 4; i++) { const p = s.players[i]; if (p.on && prevVy[i] < 1 && p.vy > cs.bounce * 0.6 && Math.abs(p.y - (T.y + cs.hy)) < 1 && Math.hypot(p.x - T.x, p.z - T.z) < cs.rad + 0.5) { st.wob = -0.62; st.wv = -1; } }
        st.wv += (-st.wob * 260 - st.wv * 7.5) * Math.min(dt, 0.033); st.wob += st.wv * Math.min(dt, 0.033); const w = clamp(st.wob, -0.6, 0.6) + Math.sin(t * 2.6 + cs.pos[0]) * 0.035, sy = 1 + w * 0.55, sx = 1 - w * 0.22; M1.makeScale(sx, sy, sx); M1.setPosition(0, (sy - 1) * cs.hy, 0); M0.multiply(M1);
      }
      if (cs.plate) {
        let n = 0; if (s) for (const p of s.players) if (p.on && p.gr && p.gid === cs.i) n++; const on = s ? s.pl[cs.pi] : 0, need = cs.plate.need || 1, tg = on ? 1 : n ? 0.35 + 0.4 * n / need : 0; st.press += (tg - st.press) * Math.min(1, dt * 14); M1.makeTranslation(0, 0.1 - st.press * 0.12, 0); M0.multiply(M1); const pu = 0.5 + 0.5 * Math.sin(t * 4); tmpK.set(cs.color && !on && !n ? cs.color : on ? '#3dff8f' : n ? '#ffd23f' : '#ff5a3c'); if (!on && !n) tmpK.multiplyScalar(0.8 + pu * 0.3); st.c = st.c || new THREE.Color(1, 1, 1); st.c.lerp(tmpK, Math.min(1, dt * 12)); col = st.c;
      }
      if (cs.drive && s) { const pl = L.plates[cs.dp], on = pl && s.pl[pl.pi]; st.glow += ((on ? 1 : 0) - st.glow) * Math.min(1, dt * 6); if (st.glow > 0.01) col = tmpK.setRGB(lerp(1, 0.78, st.glow), 1, lerp(1, 0.8, st.glow)); }
      if (cs.crumble && d.shown !== vis) { d.shown = vis; bm.setVisibleAt(d.id, vis); }
      if (d.id !== undefined) { if (vis) bm.setMatrixAt(d.id, M0); if (!col.equals(d.col)) { d.col.copy(col); bm.setColorAt(d.id, col); } } if (d.gid !== undefined) bg.setMatrixAt(d.gid, M0);
    }
    for (const x of animInst) { const near = Math.abs(x.y - focus.y) < range; if (x.vis !== near) { x.vis = near; ba.setVisibleAt(x.id, near); } if (!near) continue; ba.setMatrixAt(x.id, M2.multiplyMatrices(x.base, x.upd(t, M1, clock))); }
    /* 小系统 */
    winds.update(t, dt); dust.update(dt, focus, Object.keys(PAL).find(n => PAL[n] === pals[a])); decals.begin();
    if (s) for (let i = 0; i < 4; i++) { const p = s.players[i]; prevVy[i] = p.vy; if (!p.on || Math.abs(p.y - focus.y) > 25) continue; const y = drop(p.x, p.y, p.z); if (y < -1e8) continue; const h = p.y - y; if (h > 16) continue; const air = smooth(0.15, 0.9, h); decals.put(p.x, y, p.z, 1.15 + Math.min(1, h * 0.12), 0.06, 0.05, 0.14, lerp(low ? 0.55 : 0.4, 0.5, air), 0); if (air > 0.05) decals.put(p.x, y, p.z, 0.95, 1, 1, 1, air * 0.7, 1); }
    if (flags) flags.update(dt, s ? s.cp : -1, t, decals, focus); if (goal) { const on = focus.y > goal.pos[1] - 30; goal.mesh.visible = on; if (on) goal.update(t, decals); } decals.end();
    const sr = !!(s && s.sour && s.sy > focus.y - 60); if (sr && !sour) { sour = buildSour({ U, solidMat: MT.solid, half: SHAFT + 0.4, roofY: hasRoof ? roofY : 1e9 }); root.add(sour.group); } if (sour) sour.update(t, s ? s.sy : 0, focus, sr);
  }
  function warmup(r, cam) {
    const t0 = performance.now(); if (!sour) { sour = buildSour({ U, solidMat: MT.solid, half: SHAFT + 0.4, roofY: hasRoof ? roofY : 1e9 }); root.add(sour.group); }
    const old = [], c = cam.clone(); root.traverse(m => { old.push([m, m.visible, m.frustumCulled]); m.visible = true; m.frustumCulled = false; }); dyn.forEach(d => { if (d.id !== undefined) bm.setVisibleAt(d.id, true); if (d.gid !== undefined) bg.setVisibleAt(d.gid, true); d.vis = undefined; d.shown = undefined; }); animInst.forEach(x => { ba.setVisibleAt(x.id, true); x.vis = undefined; });
    const rt = high ? new THREE.WebGLRenderTarget(32, 32, { type: THREE.HalfFloatType, samples: 4 }) : null, vp = r.getViewport(new THREE.Vector4()), was = r.getRenderTarget(); r.setRenderTarget(rt); if (!rt) r.setViewport(0, 0, 8, 8); r.compile(scene, c); r.render(scene, c); r.setRenderTarget(was); if (!rt) r.setViewport(vp); rt?.dispose();
    for (const [m, v0, f] of old) { m.visible = v0; m.frustumCulled = f; } sour.group.visible = false; return performance.now() - t0;
  }
  const stats = () => { const o = {}; root.traverse(m => { if (m.isMesh && m.geometry.index) o[m.uuid.slice(0, 4)] = m.geometry.index.count / 3 | 0; }); return { flares: flares.length, dyn: dyn.length, anim: animInst.length, stickerScale: stickers.scale, chunks: chunks.length, tris: chunks.reduce((a, c) => { a[c.tag] = (a[c.tag] || 0) + (c.m.geometry.index.count / 3 | 0); return a; }, {}), vis: chunks.reduce((a, c) => { if (c.m.visible) a[c.tag] = (a[c.tag] || 0) + (c.m.geometry.index.count / 3 | 0); return a; }, {}), batchTris: bm ? bm.geometry.index.count / 3 | 0 : 0 }; };
  return { update, warmup, get stats() { return stats(); }, dispose() {
    scene.remove(root); root.traverse(m => { if (m.isMesh) { m.geometry.dispose(); const mm = m.material; if (mm && !MT.all.includes(mm)) mm.dispose(); if (m.isBatchedMesh || m.isInstancedMesh) m.dispose(); } }); MT.all.forEach(m => m.dispose()); layers.dispose(); stickerTex.dispose(); flags?.dispose(); if (env) { env.dispose(); if (scene.environment === env.texture) scene.environment = null; } sun.shadow.map?.dispose(); sun.dispose(); } };
}
const eul = new THREE.Euler(), tmpK = new THREE.Color();
