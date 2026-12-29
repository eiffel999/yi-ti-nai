// 特效：对象池 + 实例化，全部程序生成。一共 4 个 draw call，没有粒子时 0 个。
//
// createFx({scene, quality, L?}) → { event(e, pos:Vector3, extra), update(dt), setQuality(q), clear(), dispose() }
//   e      物理事件原样传进来即可；另外 main 自己造的：
//          {t:'step'} 跑步扬尘 · {t:'taut'} 铁链绷直火花（pos=链中点） · {t:'respawn'} 复活光柱
//          {t:'wind', size:[x,y,z], force:[x,y,z]} 风扇区：每帧喊一次或隔 0.3 秒内喊一次都行，不会越喊越多
//   pos    玩家事件传脚底；stomp 传被踩的头顶；break/crumble/plate 传物体中心
//          （传了 L 并且事件带 id 时，会自己去查物体的位置、大小和材质，pos 可为空）
//   extra  可选：编译后的物体 cs（脚下的/出事的那个），或 { color:'#hex' 口味色, vx, vz 玩家速度, mat 脚下材质, size:[w,h,d], cs }
import * as THREE from 'three';

const TAU = Math.PI * 2, rnd = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a), pick = (a) => a[(Math.random() * a.length) | 0];
const clamp01 = (v) => v < 0 ? 0 : v > 1 ? 1 : v;
const lin = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
const CONF = ['#ff4f74', '#ffcf2e', '#2fb0ff', '#4fd072', '#ff8f2e', '#a86bff', '#ffffff'].map(lin);
const MILK = lin('#fffdf6'), DUST = lin('#e9e4da'), GOLD = lin('#ffc31f'), SPARK = [1.2, 0.26, 0.01], WHITE = [2.4, 2.4, 2.4], BOARD = ['#c8935a', '#b57f48', '#dcae78', '#a87240'].map(lin);
const DUST_BY_MAT = { ice: '#dff4ff', cardboard: '#e6c7a0', crate: '#d3ad80', wood: '#d3ad80', milk: '#fffdf6', foam: '#fffaf0', concrete: '#d8d8d6', rubber: '#c9ccd4', gold: '#ffe9a8' };
for (const k in DUST_BY_MAT) DUST_BY_MAT[k] = lin(DUST_BY_MAT[k]);
export const FX_NAMES = ['step', 'jump', 'land', 'ledge', 'bounce', 'stomp', 'knock', 'crumble', 'break', 'plateOn', 'plateOff', 'checkpoint', 'taut', 'respawn', 'reset', 'dead', 'wind', 'finish'];
export const EVENTS_USED = FX_NAMES;

/* ---------------- 对象池：一块 Float32Array，删除时用最后一个填空 ---------------- */
class Pool {
  constructor(cap, stride) { this.cap = this.max = cap; this.st = stride; this.d = new Float32Array(cap * stride); this.n = 0; this.cur = 0; }
  alloc() { if (this.n < this.max) return this.n++ * this.st; this.cur = (this.cur + 1) % this.max; return this.cur * this.st; } // 满了就顶掉旧的
  kill(i) { const l = --this.n; if (i !== l) this.d.copyWithin(i * this.st, l * this.st, (l + 1) * this.st); }
}

/* ---------------- 材质 ---------------- */
function litMaterial(kind) { // 带光照的实体粒子；aFx.x=光泽 aFx.y=形变（奶滴拖尾 / 纸片弯曲）
  const m = new THREE.MeshPhongMaterial({ color: '#ffffff', specular: '#ffffff', shininess: 70 });
  m.onBeforeCompile = (sh) => {
    const v = kind === 'blob'
      ? 'float tl = max( aFx.y, 0.0 ); if ( position.y < 0.0 ) { transformed.xz *= 1.0 + position.y * tl * 0.86; transformed.y *= 1.0 + tl * 1.5; }\nif ( aFx.y < 0.0 ) { float an = atan( position.z, position.x ), sd = - aFx.y * 40.0; transformed.xz *= 1.0 + 0.09 * sin( an * 2.0 + sd ) + 0.06 * sin( an * 3.0 - sd * 1.7 ); }\nif ( aFx.x < 0.3 ) transformed *= 1.0 + 0.09 * sin( position.x * 4.6 + float( gl_InstanceID ) ) * sin( position.y * 5.1 + 1.3 ) * sin( position.z * 4.3 - 0.7 );'
      : kind === 'paper' ? 'transformed.z += aFx.y * position.y * position.y;' : '';
    const nrm = kind === 'blob' ? 'if ( aFx.y < 0.0 ) objectNormal.y *= 0.42; else if ( position.y < 0.0 ) objectNormal = normalize( vec3( objectNormal.x, objectNormal.y * ( 1.0 - aFx.y * 0.75 ), objectNormal.z ) );' : kind === 'paper' ? 'objectNormal.y -= sign( objectNormal.z ) * position.y * min( aFx.y, 1.0 ) * 0.12;' : '';
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aFx; varying float vGloss;').replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n' + nrm).replace('#include <begin_vertex>', '#include <begin_vertex>\nvGloss = aFx.x;\n' + v);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vGloss;')
      .replace('#include <specularmap_fragment>', 'float specularStrength = vGloss;')
      // 一点自发光 + 边缘透亮：牛奶/灰尘不会在背光面变脏
      .replace('#include <emissivemap_fragment>', 'float rim = 1.0 - abs( dot( normalize( vViewPosition ), normal ) );\ntotalEmissiveRadiance += diffuseColor.rgb * ( ' + (kind === 'blob' ? '0.44 + 0.04 * step( vGloss, 0.3 )' : kind === 'star' ? '0.42' : '0.2') + ' + 0.22 * rim * rim );');
  };
  m.customProgramCacheKey = () => 'fx-' + kind; return m;
}

const GLOW_VS = /* glsl */`
attribute vec3 iPos; attribute vec3 iAxis; attribute vec4 iPar; attribute vec4 iCol; // iPar: 半宽, 种类, 进度, 随机数
varying vec2 vUv; varying vec4 vCol; varying vec3 vPar; varying float vDepth;
void main() {
  vUv = position.xy * 2.0; vCol = iCol; vPar = iPar.yzw; float k = iPar.y; vec3 p;
  if ( k < 0.5 ) p = iPos + vec3( vUv.x, 0.0, vUv.y ) * iPar.x;                       // 贴地
  else if ( k < 3.5 ) {                                                              // 沿轴的长条，绕轴朝向镜头
    vec3 ax = normalize( iAxis ), side = cross( ax, cameraPosition - iPos ); float l = length( side ); side = l > 1e-4 ? side / l : vec3( 0.0, 0.0, 1.0 );
    p = iPos + iAxis * vUv.x + side * vUv.y * iPar.x;
  } else {                                                                           // 正对镜头
    vec3 r = vec3( viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0] ), u = vec3( viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1] );
    p = iPos + ( r * vUv.x + u * vUv.y ) * iPar.x;
  }
  vec4 mv = viewMatrix * vec4( p, 1.0 ); vDepth = - mv.z; gl_Position = projectionMatrix * mv;
}`;
const GLOW_FS = /* glsl */`
#include <common>
varying vec2 vUv; varying vec4 vCol; varying vec3 vPar; varying float vDepth;
#ifdef USE_FOG
uniform float fogNear; uniform float fogFar; uniform float fogDensity;
#endif
float seg( float d, float w ) { float a = fwidth( d ) + 1e-4; return 1.0 - smoothstep( w - a, w + a, d ); }
void main() {
  float k = vPar.x, t = vPar.y, sd = vPar.z, a = 0.0, add = 0.0; vec2 p = vUv; vec3 c = vCol.rgb;
  if ( k < 0.5 ) {                                     // 0 冲击环：外沿硬、内侧淡出，越往后越细
    float r = length( p ), R = 0.96, w = mix( 0.3, 0.02, t );
    a = smoothstep( R - w, R, r ) * seg( r, R ); a = a * 0.75 + 0.6 * seg( abs( r - R + w * 0.22 ), w * 0.2 );
  } else if ( k < 1.5 ) {                              // 1 火花/速度线：一头尖一头圆
    float h = p.x * 0.5 + 0.5, w = mix( 0.08, 0.95, h ) * smoothstep( 1.0, 0.86, h ); a = smoothstep( w, w * 0.25, abs( p.y ) ) * smoothstep( 0.0, 0.35, h ); c = mix( c, vec3( 1.0 ), 0.55 * smoothstep( 0.35, 0.0, abs( p.y ) ) * h * h ); add = 0.3;
  } else if ( k < 2.5 ) {                              // 2 风线：一笔画出来，中间打个卷。u 是笔画进度
    float asp = 7.0, r = 0.52, x = p.x * asp, u, d, wav = 0.22 * sin( x * 0.55 + sd * 6.28 ), cx = ( sd - 0.5 ) * 4.0, y = p.y * 1.0;
    float loops = step( 0.45, fract( sd * 7.3 ) ), cl = 6.2832 * r * loops, tot = 2.0 * asp + cl;
    float base = - 0.55 + wav * ( 1.0 - loops * exp( - ( x - cx ) * ( x - cx ) * 0.6 ) );
    float d1 = abs( y - base ), u1 = x < cx ? x + asp : x + asp + cl;
    vec2 q = vec2( x - cx, y - ( - 0.55 + r ) ); float d2 = abs( length( q ) - r ), an = atan( q.x, - q.y ); if ( an < 0.0 ) an += 6.2832; float u2 = cx + asp + an * r;
    float head = t * ( tot + 9.0 ), len = 9.0; float w1 = clamp( 1.0 - ( head - u1 ) / len, 0.0, 1.0 ) * step( u1, head ), w2 = clamp( 1.0 - ( head - u2 ) / len, 0.0, 1.0 ) * step( u2, head ) * loops;
    a = max( seg( d1, 0.09 * w1 + 0.004 ) * step( 0.02, w1 ) * ( 0.35 + 0.65 * w1 ), seg( d2, 0.09 * w2 + 0.004 ) * step( 0.02, w2 ) * ( 0.35 + 0.65 * w2 ) );
    a *= smoothstep( 1.0, 0.9, abs( p.x ) );
  } else if ( k < 3.5 ) {                              // 3 光柱：上端化开，里面有往上跑的条纹
    float h = p.x * 0.5 + 0.5, w = 1.0 - pow( abs( p.y ), 1.6 ), st = 0.72 + 0.28 * sin( p.y * 13.0 + sd * 20.0 + sin( h * 5.0 - t * 14.0 ) * 1.4 );
    float b0 = 0.06 * ( 1.0 - sqrt( max( 0.0, 1.0 - p.y * p.y ) ) ); a = w * pow( 1.0 - h, 1.35 ) * st * smoothstep( b0, b0 + 0.05, h ); c = mix( c, vec3( 1.0 ), 0.5 * w * w * w * ( 1.0 - h ) * ( 1.0 - h ) ); add = 0.35;
  } else if ( k < 4.5 ) {                              // 4 漫画爆点：参差的尖角，中间掏空往外散
    float r = length( p ), an = atan( p.y, p.x ) + sd * 6.28, n = 9.0, z = abs( fract( an * n / 6.2832 ) - 0.5 ) * 2.0, q = fract( sin( floor( an * n / 6.2832 ) * 17.3 + sd * 40.0 ) * 43.7 );
    float R = mix( 0.42, 0.72 + 0.28 * q, z * z ), hole = t * 1.05 * ( 0.5 + 0.5 * z ); a = seg( r, R ) * ( 1.0 - seg( r, hole ) ); c = mix( vec3( 2.2 ), c, smoothstep( 0.55, 0.75, r / R ) );
  } else if ( k < 5.5 ) {                              // 5 柔光
    float r = length( p ); a = pow( max( 0.0, 1.0 - r ), 2.2 ); add = 1.0;
  } else {                                             // 6 四角小亮星
    vec2 q = abs( p ); float s = pow( q.x, 0.55 ) + pow( q.y, 0.55 ); a = seg( s, 0.98 ); c = mix( c, vec3( 1.0 ), smoothstep( 0.75, 0.3, s ) ); add = 0.15;
  }
  a *= vCol.a;
  #ifdef USE_FOG
    #ifdef FOG_EXP2
      a *= exp( - fogDensity * fogDensity * vDepth * vDepth );
    #else
      a *= 1.0 - smoothstep( fogNear, fogFar, vDepth );
    #endif
  #endif
  if ( a < 0.004 ) discard;
  gl_FragColor = vec4( c, 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor = vec4( gl_FragColor.rgb * a, a * ( 1.0 - add ) );
}`;

function starGeometry() { // 胖乎乎的五角星
  const s = new THREE.Shape(), pts = []; for (let i = 0; i < 10; i++) { const r = i & 1 ? 0.52 : 1, a = i / 10 * TAU + Math.PI / 2; pts.push([Math.cos(a) * r, Math.sin(a) * r]); }
  const mid = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
  for (let i = 0; i < 10; i++) { const p = pts[i], q = pts[(i + 1) % 10], o = pts[(i + 9) % 10], k = i & 1 ? 0.12 : 0.3, a = mid(p, o, k), b = mid(p, q, k); if (!i) s.moveTo(...a); else s.lineTo(...a); s.quadraticCurveTo(p[0], p[1], b[0], b[1]); }
  s.closePath(); const g = new THREE.ExtrudeGeometry(s, { depth: 0.24, bevelEnabled: true, bevelSize: 0.12, bevelThickness: 0.16, bevelSegments: 2, curveSegments: 3 }); g.translate(0, 0, -0.12); g.deleteAttribute('uv');
  return g;
}

/* ---------------- 主体 ---------------- */
const CAP = { blob: 420, paper: 640, star: 48, glow: 150 };
// blob: 0x 1y 2z 3vx 4vy 5vz 6age 7life 8size 9kind(0尘 1滴 2泡 3滩) 10r 11g 12b 13floor 14..17边界 18光泽 19种子 20重力 21阻力
const BS = 22;
// paper: 0x 1y 2z 3vx 4vy 5vz 6age 7life 8w 9h 10厚 11r 12g 13b 14轴x 15轴y 16轴z 17角 18角速度 19kind(0彩带 1纸板) 20floor 21..24边界 25弯 26躺平
const PS = 27;
// star: 0x 1y 2z 3vx 4vy 5vz 6age 7life 8size 9yaw 10角 11角速度 12floor 13r 14g 15b
const SS = 16;
// glow: 0x 1y 2z 3vx 4vy 5vz 6age 7life 8size0 9size1 10kind 11axx 12axy 13axz 14r 15g 16b 17alpha 18种子 19重力 20拖长系数
const GS = 21;

export function createFx({ scene, quality = 'high', L = null }) {
  const group = new THREE.Group(); group.name = 'fx'; scene.add(group);
  const blob = new Pool(CAP.blob, BS), paper = new Pool(CAP.paper, PS), star = new Pool(CAP.star, SS), glow = new Pool(CAP.glow, GS);
  const inst = (geo, mat, cap) => {
    const m = new THREE.InstancedMesh(geo, mat, cap); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3); m.instanceColor.setUsage(THREE.DynamicDrawUsage);
    const fx = new THREE.InstancedBufferAttribute(new Float32Array(cap * 2), 2); fx.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('aFx', fx); m.userData.fx = fx; m.frustumCulled = false; m.count = 0; m.visible = false; group.add(m); return m;
  };
  const mBlob = inst(new THREE.SphereGeometry(1, 18, 12), litMaterial('blob'), CAP.blob), mPaper = inst(new THREE.BoxGeometry(1, 1, 1, 1, 4, 1), litMaterial('paper'), CAP.paper), mStar = inst(starGeometry(), litMaterial('star'), CAP.star);
  mStar.userData.fx.array.fill(1); mStar.material.shininess = 40;
  const gg = new THREE.InstancedBufferGeometry(); { const q = new THREE.PlaneGeometry(1, 1); gg.index = q.index; gg.setAttribute('position', q.attributes.position); }
  const gA = {}; for (const [k, n] of [['iPos', 3], ['iAxis', 3], ['iPar', 4], ['iCol', 4]]) { gA[k] = new THREE.InstancedBufferAttribute(new Float32Array(CAP.glow * n), n); gA[k].setUsage(THREE.DynamicDrawUsage); gg.setAttribute(k, gA[k]); }
  const mGlow = new THREE.Mesh(gg, new THREE.ShaderMaterial({ vertexShader: GLOW_VS, fragmentShader: GLOW_FS, uniforms: THREE.UniformsUtils.clone(THREE.UniformsLib.fog), fog: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor }));
  mGlow.frustumCulled = false; mGlow.visible = false; mGlow.renderOrder = 5; group.add(mGlow);

  let mul = 1, time = 0; const acc = { v: 0 };
  const cnt = (n) => { const x = n * mul; const k = Math.floor(x); return k + (Math.random() < x - k ? 1 : 0); };
  function setQuality(q) { quality = q; mul = q === 'low' ? 0.5 : q === 'mid' ? 0.8 : 1; for (const p of [blob, paper, star, glow]) { p.max = Math.ceil(p.cap * (q === 'low' ? 0.5 : 1)); p.n = Math.min(p.n, p.max); } }
  setQuality(quality);

  /* ---- 发射原语 ---- */
  const FL = { y: -1e9, x0: 0, x1: 0, z0: 0, z1: 0 }; // 当前事件的落地面：奶滴/彩带落到它上面会停住，出了边界继续掉
  function setFloor(p, cs) {
    FL.y = p.y; if (cs && cs.T0 && cs.type === 'box' && cs.m0[4] > 0.99 && Math.abs(cs.m0[0]) > 0.99) { FL.x0 = cs.pos[0] - cs.hx; FL.x1 = cs.pos[0] + cs.hx; FL.z0 = cs.pos[2] - cs.hz; FL.z1 = cs.pos[2] + cs.hz; }
    else { const r = 2.6; FL.x0 = p.x - r; FL.x1 = p.x + r; FL.z0 = p.z - r; FL.z1 = p.z + r; }
  }
  function addBlob(kind, x, y, z, vx, vy, vz, size, life, col, gloss, grav, drag) {
    const o = blob.alloc(), d = blob.d; d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = vx; d[o + 4] = vy; d[o + 5] = vz; d[o + 6] = 0; d[o + 7] = life; d[o + 8] = size; d[o + 9] = kind; d[o + 10] = col[0]; d[o + 11] = col[1]; d[o + 12] = col[2];
    d[o + 13] = FL.y; d[o + 14] = FL.x0; d[o + 15] = FL.x1; d[o + 16] = FL.z0; d[o + 17] = FL.z1; d[o + 18] = gloss; d[o + 19] = Math.random(); d[o + 20] = grav; d[o + 21] = drag;
  }
  const puff = (x, y, z, vx, vy, vz, size, life, col = DUST) => addBlob(0, x, y, z, vx, vy, vz, size, life, col, 0, -0.9, 4.2);
  const drop = (x, y, z, vx, vy, vz, size, col = MILK, life = 1.6) => addBlob(1, x, y, z, vx, vy, vz, size, life, col, 1, 19, 0.25);
  const foam = (x, y, z, vx, vy, vz, size, life, col = MILK) => addBlob(2, x, y, z, vx, vy, vz, size, life, col, 0.7, -1.2, 2.6);
  const puddle = (x, y, z, size, life, col = MILK) => addBlob(3, x, y, z, 0, 0, 0, size, life, col, 0.8, 0, 0);
  function addPaper(kind, x, y, z, vx, vy, vz, w, h, thick, col, life, bend) {
    const o = paper.alloc(), d = paper.d; d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = vx; d[o + 4] = vy; d[o + 5] = vz; d[o + 6] = 0; d[o + 7] = life; d[o + 8] = w; d[o + 9] = h; d[o + 10] = thick; d[o + 11] = col[0]; d[o + 12] = col[1]; d[o + 13] = col[2];
    const a = rnd(TAU), u = rnd(-1, 1), s = Math.sqrt(1 - u * u); d[o + 14] = Math.cos(a) * s; d[o + 15] = u; d[o + 16] = Math.sin(a) * s; d[o + 17] = rnd(TAU); d[o + 18] = rnd(5, 13) * (Math.random() < 0.5 ? -1 : 1); d[o + 19] = kind; d[o + 20] = FL.y; d[o + 21] = FL.x0; d[o + 22] = FL.x1; d[o + 23] = FL.z0; d[o + 24] = FL.z1; d[o + 25] = bend; d[o + 26] = 0;
  }
  const confetti = (x, y, z, vx, vy, vz) => { const strip = Math.random() < 0.28; addPaper(0, x, y, z, vx, vy, vz, strip ? 0.055 : rnd(0.09, 0.14), strip ? rnd(0.3, 0.42) : rnd(0.12, 0.18), 0.008, pick(CONF), rnd(2.6, 4.4), strip ? 26 : rnd(4, 9)); };
  function addStar(x, y, z, vx, vy, vz, size, life, col = GOLD) { const o = star.alloc(), d = star.d; d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = vx; d[o + 4] = vy; d[o + 5] = vz; d[o + 6] = 0; d[o + 7] = life; d[o + 8] = size; d[o + 9] = rnd(TAU); d[o + 10] = rnd(TAU); d[o + 11] = rnd(5, 10) * (Math.random() < 0.5 ? -1 : 1); d[o + 12] = FL.y; d[o + 13] = col[0]; d[o + 14] = col[1]; d[o + 15] = col[2]; }
  function addGlow(kind, x, y, z, s0, s1, life, col, alpha, ax = 0, ay = 1, az = 0, vx = 0, vy = 0, vz = 0, grav = 0, stretch = 0) {
    const o = glow.alloc(), d = glow.d; d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = vx; d[o + 4] = vy; d[o + 5] = vz; d[o + 6] = 0; d[o + 7] = life; d[o + 8] = s0; d[o + 9] = s1; d[o + 10] = kind; d[o + 11] = ax; d[o + 12] = ay; d[o + 13] = az; d[o + 14] = col[0]; d[o + 15] = col[1]; d[o + 16] = col[2]; d[o + 17] = alpha; d[o + 18] = Math.random(); d[o + 19] = grav; d[o + 20] = stretch;
  }
  const ring = (p, r0, r1, life, col = WHITE, alpha = 0.9, up = 0.05) => addGlow(0, p.x, p.y + up, p.z, r0, r1, life, col, alpha);
  const burst = (x, y, z, r, life, col, alpha = 1) => addGlow(4, x, y, z, r * 0.45, r, life, col, alpha);
  const twinkle = (x, y, z, s, life, col, vy = 0) => addGlow(6, x, y, z, s, s, life, col, 1, 0, 1, 0, 0, vy, 0);
  const spark = (x, y, z, vx, vy, vz, w, life, col) => addGlow(1, x, y, z, w, w * 0.5, life, col, 1, vx, vy, vz, vx, vy, vz, 16, 0.045);
  const pillar = (p, h, w, life, col, alpha) => addGlow(3, p.x, p.y + h / 2, p.z, w * 0.35, w, life, col, alpha, 0, h / 2, 0);

  /* ---- 事件 ---- */
  const V = new THREE.Vector3(), jobs = [], winds = [];
  const colorCache = new Map(); const col = (hex, d) => { if (!hex) return d; let c = colorCache.get(hex); if (!c) colorCache.set(hex, c = lin(hex)); return c; };
  const H = {
    step(p, e, x, dust) {
      const vx = x.vx || 0, vz = x.vz || 0, l = Math.hypot(vx, vz) || 1, bx = -vx / l, bz = -vz / l;
      for (let i = cnt(3); i-- > 0;) puff(p.x + bx * 0.22 + rnd(-0.14, 0.14), p.y + 0.06, p.z + bz * 0.22 + rnd(-0.14, 0.14), bx * rnd(0.5, 1.5) + rnd(-0.5, 0.5), rnd(0.5, 1.3), bz * rnd(0.5, 1.5) + rnd(-0.5, 0.5), i ? rnd(0.08, 0.14) : rnd(0.16, 0.22), rnd(0.34, 0.6), dust);
      if (x.mat === 'milk' || x.mat === 'foam') for (let i = cnt(2); i-- > 0;) drop(p.x, p.y + 0.08, p.z, bx * 1.5 + rnd(-1, 1), rnd(1.5, 3), bz * 1.5 + rnd(-1, 1), rnd(0.03, 0.06));
      if (x.mat === 'ice' && Math.random() < 0.5 * mul) twinkle(p.x + rnd(-0.3, 0.3), p.y + 0.12, p.z + rnd(-0.3, 0.3), 0.13, 0.35, [0.7, 0.9, 1]);
    },
    jump(p, e, x, dust) {
      const n = cnt(9), a0 = rnd(TAU); for (let i = 0; i < n; i++) { const a = a0 + i / n * TAU, c = Math.cos(a), s = Math.sin(a), v = rnd(1.8, 2.8); puff(p.x + c * 0.22, p.y + 0.09, p.z + s * 0.22, c * v, rnd(0.3, 0.9), s * v, i % 3 ? rnd(0.08, 0.14) : rnd(0.18, 0.23), rnd(0.3, 0.46), dust); }
      ring(p, 0.2, 0.85, 0.28, WHITE, 0.6);
      for (let i = cnt(3); i-- > 0;) drop(p.x + rnd(-0.15, 0.15), p.y + 0.15, p.z + rnd(-0.15, 0.15), rnd(-1.2, 1.2), rnd(2.5, 4.5), rnd(-1.2, 1.2), rnd(0.035, 0.06));
      for (let i = cnt(3); i-- > 0;) { const a = rnd(TAU); addGlow(1, p.x + Math.cos(a) * 0.42, p.y + rnd(0.1, 0.5), p.z + Math.sin(a) * 0.42, 0.035, 0.01, 0.22, WHITE, 0.7, 0, 0.32, 0, 0, 3.5, 0); }
    },
    land(p, e, x, dust) {
      const v = e.v || 8, k = clamp01((v - 5) / 9), heavy = clamp01((v - 12.5) / 11), n = cnt(6 + 9 * k), a0 = rnd(TAU), rs = 1 + heavy * 0.6;
      for (let i = 0; i < n; i++) { const a = a0 + i / n * TAU + rnd(-0.15, 0.15), c = Math.cos(a), s = Math.sin(a), q = rnd(2.2, 3.4) * (0.6 + 0.6 * k + heavy); puff(p.x + c * 0.3, p.y + 0.08, p.z + s * 0.3, c * q, rnd(0.3, 1.1) * rs, s * q, (i % 3 ? rnd(0.08, 0.14) : rnd(0.17, 0.23)) * (0.8 + 0.4 * k + 0.35 * heavy), rnd(0.32, 0.5) * rs, dust); }
      ring(p, 0.25, 0.75 + 0.45 * k + heavy * 1.3, 0.28 + heavy * 0.16, WHITE, 0.35 + 0.35 * k + 0.3 * heavy);
      if (v <= 12.5) { if (v > 8) for (let i = cnt(3); i-- > 0;) { const a = rnd(TAU); drop(p.x, p.y + 0.1, p.z, Math.cos(a) * rnd(1, 2), rnd(2, 3.2), Math.sin(a) * rnd(1, 2), rnd(0.035, 0.055)); } return; }
      // 重摔：第二道环 + 皇冠状奶花 + 地上一滩 + 碎星
      jobs.push({ t: 0.07, x: p.x, y: p.y, z: p.z, f: () => ring(V, 0.2, 1.1 + heavy * 1.2, 0.42, WHITE, 0.75, 0.06) });
      puddle(p.x, p.y, p.z, 0.55 + heavy * 0.35, 1.5);
      const m = cnt(12 + 14 * heavy); for (let i = 0; i < m; i++) { const a = a0 + i / m * TAU, c = Math.cos(a), s = Math.sin(a), up = (i & 1 ? rnd(5.2, 6.6) : rnd(3, 4.2)) * (0.8 + heavy * 0.4), q = (i & 1 ? rnd(1.6, 2.2) : rnd(2.8, 4)) * (0.75 + heavy * 0.5); drop(p.x + c * 0.36, p.y + 0.12, p.z + s * 0.36, c * q, up, s * q, i % 3 ? rnd(0.06, 0.1) : rnd(0.12, 0.18)); }
      if (heavy > 0.25) for (let i = cnt(3 + 3 * heavy); i-- > 0;) { const a = rnd(TAU); addStar(p.x, p.y + 1.3, p.z, Math.cos(a) * rnd(1.4, 2.6), rnd(2.4, 4), Math.sin(a) * rnd(1.4, 2.6), rnd(0.1, 0.15), rnd(0.6, 0.85)); }
    },
    ledge(p, e, x, dust) {
      for (let i = cnt(5); i-- > 0;) puff(p.x + rnd(-0.3, 0.3), p.y + rnd(0.1, 0.5), p.z + rnd(-0.3, 0.3), rnd(-1, 1), rnd(-0.6, 0.3), rnd(-1, 1), rnd(0.06, 0.12), rnd(0.28, 0.42), dust);
      for (let i = cnt(4); i-- > 0;) { const a = rnd(TAU); drop(p.x + Math.cos(a) * 0.3, p.y + 1.35, p.z + Math.sin(a) * 0.3, Math.cos(a) * rnd(1, 1.8), rnd(1.6, 2.8), Math.sin(a) * rnd(1, 1.8), rnd(0.035, 0.05), [0.55, 0.85, 1], 0.7); } // 使劲儿的汗
    },
    bounce(p) {
      ring(p, 0.3, 1.7, 0.38, WHITE, 0.95); jobs.push({ t: 0.06, x: p.x, y: p.y, z: p.z, f: () => ring(V, 0.2, 1.15, 0.36, [1, 0.93, 0.75], 0.8, 0.08) });
      const a0 = rnd(TAU), n = cnt(16); for (let i = 0; i < n; i++) { const a = a0 + i / n * TAU, c = Math.cos(a), s = Math.sin(a), q = rnd(1.4, 3.4); foam(p.x + c * 0.4, p.y + 0.12, p.z + s * 0.4, c * q, rnd(1.4, 4.2), s * q, rnd(0.1, 0.24), rnd(0.5, 0.95)); }
      for (let i = cnt(12); i-- > 0;) { const a = rnd(TAU), q = rnd(0.6, 2.2); drop(p.x + Math.cos(a) * 0.3, p.y + 0.15, p.z + Math.sin(a) * 0.3, Math.cos(a) * q, rnd(4.5, 8), Math.sin(a) * q, rnd(0.045, 0.1)); }
      for (let i = cnt(5); i-- > 0;) { const a = rnd(TAU); addGlow(1, p.x + Math.cos(a) * 0.5, p.y + rnd(0.3, 0.8), p.z + Math.sin(a) * 0.5, 0.05, 0.015, 0.32, WHITE, 0.85, 0, 0.55, 0, 0, 6, 0); }
    },
    stomp(p) {
      burst(p.x, p.y + 0.05, p.z, 0.95, 0.22, [1.15, 0.55, 0.02]); ring(p, 0.25, 0.95, 0.28, WHITE, 0.85, 0.02);
      const n = Math.max(3, cnt(6)), a0 = rnd(TAU); FL.y -= 1.5; for (let i = 0; i < n; i++) { const a = a0 + i / n * TAU; addStar(p.x + Math.cos(a) * 0.35, p.y + 0.05, p.z + Math.sin(a) * 0.35, Math.cos(a) * 2.6, rnd(1.6, 2.6), Math.sin(a) * 2.6, rnd(0.1, 0.14), rnd(0.5, 0.7)); }
      for (let i = cnt(5); i-- > 0;) { const a = rnd(TAU); drop(p.x, p.y, p.z, Math.cos(a) * rnd(1.4, 2.4), rnd(1.5, 3), Math.sin(a) * rnd(1.4, 2.4), rnd(0.04, 0.07)); }
    },
    knock(p, e, x, dust) {
      const y = p.y + 0.75, vx = x.vx || 0, vz = x.vz || 0, l = Math.hypot(vx, vz), dx = l > 0.5 ? vx / l : 0, dz = l > 0.5 ? vz / l : 0;
      burst(p.x - dx * 0.4, y, p.z - dz * 0.4, 1.35, 0.26, [1.15, 0.45, 0.02]); addGlow(5, p.x, y, p.z, 0.8, 1.6, 0.2, [1, 0.8, 0.4], 0.8);
      for (let i = Math.max(4, cnt(9)); i-- > 0;) { const a = rnd(TAU), q = rnd(1.4, 3.6); addStar(p.x, y, p.z, Math.cos(a) * q + dx * 2.4, rnd(2.6, 5.6), Math.sin(a) * q + dz * 2.4, rnd(0.11, 0.2), rnd(0.75, 1.15)); }
      for (let i = cnt(9); i-- > 0;) { const a = rnd(TAU), q = rnd(1, 3); drop(p.x, y, p.z, Math.cos(a) * q + dx * 3, rnd(2, 5), Math.sin(a) * q + dz * 3, rnd(0.045, 0.1)); }
      for (let i = cnt(7); i-- > 0;) puff(p.x + rnd(-0.3, 0.3), y + rnd(-0.3, 0.3), p.z + rnd(-0.3, 0.3), rnd(-2, 2) - dx * 2, rnd(0, 1.5), rnd(-2, 2) - dz * 2, rnd(0.12, 0.2), rnd(0.35, 0.55), dust);
      for (let i = cnt(7); i-- > 0;) { const a = i / 7 * TAU + rnd(0.5), c = Math.cos(a), s = Math.sin(a), u = rnd(-0.3, 0.8); addGlow(1, p.x + c * 0.7, y + u * 0.6, p.z + s * 0.7, 0.06, 0.02, 0.22, [1, 0.9, 0.5], 1, c * 0.34, u * 0.3, s * 0.34, c * 7, u * 6, s * 7); }
    },
    crumble(p, e, x) { // 踩上去开始塌：边上簌簌掉渣
      const w = x.size?.[0] || 2, h = x.size?.[1] || 0.6, d = x.size?.[2] || 2;
      const shed = () => { for (let i = cnt(11); i-- > 0;) { const side = Math.random() < w / (w + d), X = side ? rnd(-w, w) / 2 : pick([-1, 1]) * w / 2, Z = side ? pick([-1, 1]) * d / 2 : rnd(-d, d) / 2, sz = rnd(0.07, 0.18); addPaper(1, V.x + X, V.y + rnd(-h, h * 0.8) / 2, V.z + Z, X * 0.5, rnd(-0.5, 1.2), Z * 0.5, sz, sz * rnd(0.7, 1.4), 0.02, pick(BOARD), rnd(0.7, 1), 0); if (i & 1) puff(V.x + X, V.y - h * 0.4, V.z + Z, X * 0.3, rnd(-1, 0), Z * 0.3, rnd(0.1, 0.18), rnd(0.4, 0.65), DUST_BY_MAT.cardboard); } };
      FL.y = -1e9; V.copy(p); shed(); for (const t of [0.14, 0.28, 0.42]) jobs.push({ t, x: p.x, y: p.y, z: p.z, air: true, f: shed });
    },
    break(p, e, x) {
      const w = x.size?.[0] || 2, h = x.size?.[1] || 0.8, d = x.size?.[2] || 2; FL.y = -1e9;
      for (let i = cnt(30); i-- > 0;) { const X = rnd(-w, w) / 2, Y = rnd(-h, h) / 2, Z = rnd(-d, d) / 2, big = Math.random() < 0.45, s = big ? rnd(0.32, 0.6) : rnd(0.12, 0.26); addPaper(1, p.x + X, p.y + Y, p.z + Z, X * rnd(1.2, 2.6) + rnd(-0.6, 0.6), rnd(0.6, 4) + Y * 2, Z * rnd(1.2, 2.6) + rnd(-0.6, 0.6), s, s * rnd(0.6, 1.1), big ? 0.045 : 0.03, pick(BOARD), rnd(0.9, 1.5), big ? 1.6 : 0); }
      for (let i = cnt(24); i-- > 0;) { const X = rnd(-w, w) / 2, Z = rnd(-d, d) / 2; puff(p.x + X, p.y + rnd(-h, h) / 2, p.z + Z, X * 2 + rnd(-0.6, 0.6), rnd(0, 1.6), Z * 2 + rnd(-0.6, 0.6), i % 3 ? rnd(0.1, 0.17) : rnd(0.2, 0.28), rnd(0.4, 0.9), DUST_BY_MAT.cardboard); }
      for (let i = cnt(8); i-- > 0;) { const a = rnd(TAU); drop(p.x, p.y, p.z, Math.cos(a) * rnd(1, 3), rnd(2, 5), Math.sin(a) * rnd(1, 3), rnd(0.05, 0.1)); }
    },
    plateOn(p, e, x) {
      const y = p.y + (x.size?.[1] || 0.2) / 2, r = Math.max(x.size?.[0] || 2, x.size?.[2] || 2) * 0.5, c = [0.03, 0.95, 0.16]; V.set(p.x, y, p.z);
      ring(V, r * 0.7, r * 1.7, 0.5, c, 1, 0.07); addGlow(3, p.x, y + 0.75, p.z, r * 0.9, r * 1.15, 0.6, c, 0.75, 0, 0.75, 0);
      for (let i = cnt(10); i-- > 0;) { const a = rnd(TAU); twinkle(p.x + Math.cos(a) * r, y + rnd(0.1, 0.5), p.z + Math.sin(a) * r, rnd(0.09, 0.2), rnd(0.4, 0.8), i & 1 ? c : [1.1, 0.8, 0.1], rnd(1, 2.6)); }
    },
    plateOff(p, e, x) { const y = p.y + (x.size?.[1] || 0.2) / 2, r = Math.max(x.size?.[0] || 2, x.size?.[2] || 2) * 0.5; V.set(p.x, y, p.z); ring(V, r * 1.4, r * 0.7, 0.4, [1.1, 0.24, 0.02], 0.9, 0.07); for (let i = cnt(5); i-- > 0;) { const a = rnd(TAU); puff(p.x + Math.cos(a) * r, y, p.z + Math.sin(a) * r, Math.cos(a), 0.6, Math.sin(a), rnd(0.08, 0.13), 0.4); } },
    checkpoint(p, e, x) {
      pillar(p, 5.5, 1.5, 1.1, [1.1, 0.56, 0.04], 0.85); ring(p, 0.4, 2.6, 0.55, [1.1, 0.6, 0.05], 1); jobs.push({ t: 0.12, x: p.x, y: p.y, z: p.z, f: () => ring(V, 0.4, 2.1, 0.5, WHITE, 0.8, 0.07) });
      for (const s of [-1, 1]) for (let i = cnt(46); i-- > 0;) { const a = rnd(-0.5, 0.5), v = rnd(4, 9.5); confetti(p.x + s * 1.3, p.y + 0.3, p.z + rnd(-0.2, 0.2), -s * Math.abs(Math.cos(a)) * v * 0.26 + rnd(-1.2, 1.2), v, Math.sin(a) * v * 0.5); }
      for (let i = cnt(6); i-- > 0;) { const a = rnd(TAU); addStar(p.x, p.y + 1.4, p.z, Math.cos(a) * rnd(1.2, 2.4), rnd(3.4, 5.4), Math.sin(a) * rnd(1.2, 2.4), rnd(0.13, 0.2), rnd(0.9, 1.3)); }
      for (let i = cnt(12); i-- > 0;) twinkle(p.x + rnd(-1.4, 1.4), p.y + rnd(0.2, 2.2), p.z + rnd(-1.4, 1.4), rnd(0.1, 0.22), rnd(0.5, 1.1), [1.1, 0.62, 0.05], rnd(0.4, 1.4));
    },
    taut(p) {
      addGlow(5, p.x, p.y, p.z, 0.5, 0.95, 0.16, [1, 0.6, 0.2], 0.9); burst(p.x, p.y, p.z, 0.62, 0.17, [1.2, 0.3, 0.01], 0.95);
      for (let i = cnt(20); i-- > 0;) { const a = rnd(TAU), u = rnd(-0.5, 1), q = rnd(2.5, 6.5), s = Math.sqrt(1 - u * u); spark(p.x, p.y, p.z, Math.cos(a) * s * q, u * q + 1, Math.sin(a) * s * q, rnd(0.045, 0.075), rnd(0.3, 0.6), Math.random() < 0.35 ? [1.2, 0.62, 0.05] : SPARK); }
    },
    respawn(p, e, x) {
      const c = col(x.color, [0.12, 0.55, 1.1]); pillar(p, 7, 0.95, 0.95, c, 1); pillar(p, 4.2, 0.45, 0.6, WHITE, 0.9); ring(p, 1.5, 0.35, 0.32, c, 0.9); jobs.push({ t: 0.26, x: p.x, y: p.y, z: p.z, f: () => ring(V, 0.3, 1.5, 0.45, WHITE, 0.95, 0.06) });
      for (let i = cnt(12); i-- > 0;) { const a = rnd(TAU), r = rnd(0.45, 0.8); foam(p.x + Math.cos(a) * r, p.y + rnd(0.1, 0.4), p.z + Math.sin(a) * r, -Math.sin(a) * 1.6, rnd(1.8, 4.6), Math.cos(a) * 1.6, rnd(0.05, 0.12), rnd(0.55, 1)); }
      for (let i = cnt(10); i-- > 0;) { const a = rnd(TAU), r = rnd(0.4, 0.9); twinkle(p.x + Math.cos(a) * r, p.y + rnd(0.2, 1.8), p.z + Math.sin(a) * r, rnd(0.09, 0.19), rnd(0.4, 0.9), c, rnd(0.8, 2.4)); }
    },
    reset(p, e, x, dust) { for (let i = cnt(14); i-- > 0;) { const a = rnd(TAU); puff(p.x + Math.cos(a) * 0.3, p.y + rnd(0.2, 1.3), p.z + Math.sin(a) * 0.3, Math.cos(a) * rnd(1, 2.4), rnd(0, 1.4), Math.sin(a) * rnd(1, 2.4), rnd(0.14, 0.26), rnd(0.35, 0.6), dust); } ring(p, 0.3, 1.2, 0.35, WHITE, 0.7); },
    dead(p) { // 摔成一滩：大奶花
      ring(p, 0.3, 2.2, 0.45, WHITE, 0.95); burst(p.x, p.y + 0.6, p.z, 1.5, 0.24, [0.06, 0.4, 1.1]); puddle(p.x, p.y, p.z, 0.95, 2);
      for (let i = cnt(34); i-- > 0;) { const a = rnd(TAU), q = rnd(0.8, 4.2); drop(p.x + Math.cos(a) * 0.2, p.y + 0.3, p.z + Math.sin(a) * 0.2, Math.cos(a) * q, rnd(3, 9), Math.sin(a) * q, rnd(0.06, 0.17)); }
    },
    finish(p) { // 大撒花 7 秒：礼炮轮流放 + 头顶落彩纸 + 喷奶
      H.checkpoint(p, {}, {}); const o = { x: p.x, y: p.y, z: p.z }; jobs.push({ t: 0, ...o, dur: 7, every: 0.34, f: (k) => {
        const a = k * 2.4, r = 2.4 + (k % 3) * 0.7, X = V.x + Math.cos(a) * r, Z = V.z + Math.sin(a) * r, c = pick(CONF); ring({ x: X, y: V.y, z: Z }, 0.15, 0.9, 0.3, c, 0.8); burst(X, V.y + 0.35, Z, 0.7, 0.18, c);
        for (let i = cnt(26); i-- > 0;) { const v = rnd(5.5, 11.5); confetti(X, V.y + 0.35, Z, -Math.cos(a) * rnd(0, 2.4) + rnd(-1.3, 1.3), v, -Math.sin(a) * rnd(0, 2.4) + rnd(-1.3, 1.3)); }
        for (let i = cnt(2); i-- > 0;) addStar(X, V.y + 0.6, Z, rnd(-1.6, 1.6), rnd(6, 8.5), rnd(-1.6, 1.6), rnd(0.15, 0.24), rnd(1.1, 1.5), pick([GOLD, CONF[0], CONF[2]]));
      } }, { t: 0, ...o, dur: 6.2, every: 0.07, f: () => { for (let i = cnt(2); i-- > 0;) confetti(V.x + rnd(-4.5, 4.5), V.y + rnd(5.5, 7), V.z + rnd(-4.5, 4.5), rnd(-0.6, 0.6), rnd(-1.5, 0), rnd(-0.6, 0.6)); if (Math.random() < 0.5 * mul) twinkle(V.x + rnd(-3.5, 3.5), V.y + rnd(0.5, 5), V.z + rnd(-3.5, 3.5), rnd(0.14, 0.32), rnd(0.4, 0.8), pick(CONF), 0.4); } },
      { t: 0.3, ...o, dur: 3.6, every: 0.05, f: (k) => { for (const s of [-1, 1]) for (let i = cnt(1); i-- > 0;) drop(V.x + s * 2.2, V.y + 0.2, V.z, -s * rnd(1.1, 1.9), rnd(8, 9.4), rnd(-0.5, 0.5), rnd(0.07, 0.14)); } });
    },
    wind(p, e, x) { // 登记风区，由 update 按体积匀速出线
      const size = e.size || x.size || [4, 4, 4], f = e.force || x.force || [6, 0, 0]; let w = null; for (const q of winds) if (Math.abs(q.x - p.x) + Math.abs(q.y - p.y) + Math.abs(q.z - p.z) < 0.5) { w = q; break; }
      if (!w) { w = { x: p.x, y: p.y, z: p.z, s: size, f, until: 0, acc: 1 }; winds.push(w); } w.s = size; w.f = f; w.until = time + 0.32;
    },
  };

  const box = [0, 0, 0], ex = { color: null, vx: 0, vz: 0, mat: null, size: null, force: null };
  const BY_SOLID = { break: 1, crumble: 1, plateOn: 1, plateOff: 1 };
  function event(e, pos, extra) {
    const fn = H[e.t]; if (!fn) return;
    const raw = extra && extra.lo && extra.hi; // extra 直接就是编译后的物体
    const cs = raw ? extra : (extra && extra.cs) || (L && e.id !== undefined ? L.byId.get(e.id) : null);
    ex.color = raw ? null : extra?.color || null; ex.vx = raw ? 0 : extra?.vx || 0; ex.vz = raw ? 0 : extra?.vz || 0; ex.mat = extra?.mat || (cs ? cs.mat : null); ex.size = raw ? null : extra?.size || null; ex.force = raw ? null : extra?.force || null;
    if (e.t === 'step' && pos && e.s >= 0 && e.s < 8) { const l = lastStep[e.s], dx = pos.x - l[0], dz = pos.z - l[1]; l[0] = pos.x; l[1] = pos.z; if (!ex.vx && !ex.vz && dx * dx + dz * dz < 6) { ex.vx = dx; ex.vz = dz; } } // 没给速度就拿上一步的位置估方向
    if (cs && BY_SOLID[e.t]) { const T = cs.TA || cs.T0; if (T) { P.set(T.x, T.y, T.z); pos = P; } if (cs.type === 'box') { box[0] = cs.hx * 2; box[1] = cs.hy * 2; box[2] = cs.hz * 2; } else { box[0] = box[2] = cs.r * 2; box[1] = (cs.hy || cs.r) * 2; } ex.size = ex.size || box; }
    if (!pos || !Number.isFinite(pos.x + pos.y + pos.z)) return;
    if (jobs.length > 60) jobs.length = 60;
    setFloor(pos, cs); V.copy(pos); fn(pos, e, ex, DUST_BY_MAT[ex.mat] || DUST);
  }
  const P = new THREE.Vector3(), lastStep = Array.from({ length: 8 }, () => [1e6, 0]);

  /* ---- 每帧 ---- */
  const env = (t) => { const a = t < 0.22 ? t / 0.22 : 1, b = t > 0.45 ? (t - 0.45) / 0.55 : 0; return a * (2 - a) * (1 - b * b * (3 - 2 * b)); };
  function updBlobs(dt) {
    const d = blob.d, M = mBlob.instanceMatrix.array, C = mBlob.instanceColor.array, F = mBlob.userData.fx.array;
    for (let i = 0; i < blob.n;) {
      const o = i * BS; let age = d[o + 6] += dt; const life = d[o + 7]; if (age >= life) { blob.kill(i); continue; }
      const kind = d[o + 9], drag = Math.exp(-d[o + 21] * dt); d[o + 4] -= d[o + 20] * dt; d[o + 3] *= drag; d[o + 4] *= drag; d[o + 5] *= drag; d[o] += d[o + 3] * dt; d[o + 1] += d[o + 4] * dt; d[o + 2] += d[o + 5] * dt;
      const x = d[o], z = d[o + 2]; let y = d[o + 1], s = d[o + 8]; const onF = d[o + 13] > -1e8 && x > d[o + 14] && x < d[o + 15] && z > d[o + 16] && z < d[o + 17];
      if (kind === 1 && onF && y < d[o + 13] + s * 0.5 && y > d[o + 13] - 0.6 && d[o + 4] < 0) { d[o + 9] = 3; d[o + 1] = y = d[o + 13]; d[o + 3] = d[o + 4] = d[o + 5] = d[o + 20] = 0; d[o + 6] = age = 0; d[o + 7] = 0.5 + d[o + 19] * 0.7; d[o + 8] = s *= 1.75; } // 奶滴落地 → 摊成一小滩
      const t = age / d[o + 7]; let sx = s, sy = s, sz = s, ux = 0, uy = 1, uz = 0, tail = 0; const k = d[o + 9];
      if (k === 3) { const g = Math.min(1, age / 0.09), q = t > 0.55 ? 1 - (t - 0.55) / 0.45 : 1; sx = sz = s * (0.55 + 0.45 * g * (2 - g)) * q; sy = s * (s > 0.35 ? 0.1 : 0.3) * (1.9 - 0.9 * g) * Math.sqrt(q); y = d[o + 13]; tail = -0.01 - d[o + 19]; }
      else if (k === 1) { const vx = d[o + 3], vy = d[o + 4], vz = d[o + 5], v = Math.sqrt(vx * vx + vy * vy + vz * vz) || 1; ux = vx / v; uy = vy / v; uz = vz / v; tail = Math.min(1, v / 5.5); const q = age < 0.05 ? age / 0.05 : t > 0.8 ? (1 - t) / 0.2 : 1; sx = sz = s * q * (1 - 0.12 * tail); sy = s * q * (1 + 0.12 * tail); }
      else if (k === 2) { const w = Math.sin(age * 17 + d[o + 19] * 9) * 0.09, q = t < 0.15 ? t / 0.15 : t > 0.82 ? Math.max(0, (1 - t) / 0.18) : 1; sx = sz = s * q * (1 + w); sy = s * q * (1 - w); if (onF && y < d[o + 13] + s * 0.7) y = d[o + 1] = d[o + 13] + s * 0.7; }
      else { sx = sy = sz = s * env(t) * (1 + t * 0.5); if (onF && y < d[o + 13] + sx * 0.55) y = d[o + 13] + sx * 0.55; }
      // 以 u 为 Y 轴的正交基
      let ax, ay, az; if (Math.abs(uy) > 0.95) { ax = 1; ay = 0; az = 0; } else { ax = 0; ay = 1; az = 0; } let bx = ay * uz - az * uy, by = az * ux - ax * uz, bz = ax * uy - ay * ux; const bl = Math.sqrt(bx * bx + by * by + bz * bz) || 1; bx /= bl; by /= bl; bz /= bl;
      const cx = by * uz - bz * uy, cy = bz * ux - bx * uz, cz = bx * uy - by * ux, m = i * 16;
      M[m] = bx * sx; M[m + 1] = by * sx; M[m + 2] = bz * sx; M[m + 3] = 0; M[m + 4] = ux * sy; M[m + 5] = uy * sy; M[m + 6] = uz * sy; M[m + 7] = 0; M[m + 8] = cx * sz; M[m + 9] = cy * sz; M[m + 10] = cz * sz; M[m + 11] = 0; M[m + 12] = x; M[m + 13] = y; M[m + 14] = z; M[m + 15] = 1;
      C[i * 3] = d[o + 10]; C[i * 3 + 1] = d[o + 11]; C[i * 3 + 2] = d[o + 12]; F[i * 2] = d[o + 18]; F[i * 2 + 1] = tail; i++;
    }
    flush(mBlob, blob.n);
  }
  function updPaper(dt) {
    const d = paper.d, M = mPaper.instanceMatrix.array, C = mPaper.instanceColor.array, F = mPaper.userData.fx.array;
    for (let i = 0; i < paper.n;) {
      const o = i * PS, age = d[o + 6] += dt, life = d[o + 7]; if (age >= life) { paper.kill(i); continue; }
      const conf = d[o + 19] === 0; let vx = d[o + 3], vy = d[o + 4], vz = d[o + 5];
      if (!d[o + 26]) {
        if (conf) { const k = Math.exp(-2.1 * dt), ph = d[o + 17]; vx = vx * k + Math.sin(age * 5 + ph) * 2.2 * dt; vz = vz * k + Math.cos(age * 4.3 + ph * 2) * 2.2 * dt; vy = (vy - 7.5 * dt) * (vy < 0 ? Math.exp(-4 * dt) : Math.exp(-1.1 * dt)); }
        else { vy -= 17 * dt; const k = Math.exp(-0.9 * dt); vx *= k; vz *= k; }
        d[o] += vx * dt; d[o + 1] += vy * dt; d[o + 2] += vz * dt; d[o + 3] = vx; d[o + 4] = vy; d[o + 5] = vz; d[o + 17] += d[o + 18] * dt;
        if (d[o + 1] < d[o + 20] + 0.02 && d[o + 1] > d[o + 20] - 0.5 && d[o] > d[o + 21] && d[o] < d[o + 22] && d[o + 2] > d[o + 23] && d[o + 2] < d[o + 24]) { d[o + 26] = 1; d[o + 1] = d[o + 20] + 0.02 + (i % 7) * 0.002; d[o + 14] = 1; d[o + 15] = d[o + 16] = 0; d[o + 7] = Math.min(life, age + 1.6); d[o + 25] *= 0.4; }
      }
      const t = age / d[o + 7], q = Math.min(1, age / 0.06) * (t > 0.82 ? (1 - t) / 0.18 : 1), w = d[o + 8] * q, h = d[o + 9] * q, th = d[o + 10] * q, m = i * 16; let ax = d[o + 14], ay = d[o + 15], az = d[o + 16];
      if (d[o + 26]) { // 躺平：法线朝上，保留随机朝向
        const c = Math.cos(d[o + 17]), s = Math.sin(d[o + 17]); M[m] = c * w; M[m + 1] = 0; M[m + 2] = s * w; M[m + 4] = -s * h; M[m + 5] = 0; M[m + 6] = c * h; M[m + 8] = 0; M[m + 9] = -th; M[m + 10] = 0;
      } else {
        const c = Math.cos(d[o + 17]), s = Math.sin(d[o + 17]), k = 1 - c;
        M[m] = (ax * ax * k + c) * w; M[m + 1] = (ax * ay * k + az * s) * w; M[m + 2] = (ax * az * k - ay * s) * w; M[m + 4] = (ax * ay * k - az * s) * h; M[m + 5] = (ay * ay * k + c) * h; M[m + 6] = (ay * az * k + ax * s) * h; M[m + 8] = (ax * az * k + ay * s) * th; M[m + 9] = (ay * az * k - ax * s) * th; M[m + 10] = (az * az * k + c) * th;
      }
      M[m + 3] = M[m + 7] = M[m + 11] = 0; M[m + 12] = d[o]; M[m + 13] = d[o + 1]; M[m + 14] = d[o + 2]; M[m + 15] = 1;
      C[i * 3] = d[o + 11]; C[i * 3 + 1] = d[o + 12]; C[i * 3 + 2] = d[o + 13]; F[i * 2] = conf ? 0.55 : 0.04; F[i * 2 + 1] = d[o + 25]; i++;
    }
    flush(mPaper, paper.n);
  }
  function updStars(dt) {
    const d = star.d, M = mStar.instanceMatrix.array, C = mStar.instanceColor.array;
    for (let i = 0; i < star.n;) {
      const o = i * SS, age = d[o + 6] += dt, life = d[o + 7]; if (age >= life) { star.kill(i); continue; }
      d[o + 4] -= 11 * dt; const k = Math.exp(-1.1 * dt); d[o + 3] *= k; d[o + 5] *= k; d[o] += d[o + 3] * dt; d[o + 1] += d[o + 4] * dt; d[o + 2] += d[o + 5] * dt; d[o + 10] += d[o + 11] * dt; d[o + 9] += dt * 2.4;
      if (d[o + 1] < d[o + 12] + d[o + 8] && d[o + 1] > d[o + 12] - 0.4 && d[o + 4] < 0) { d[o + 1] = d[o + 12] + d[o + 8]; d[o + 4] *= -0.55; }
      const t = age / life, a = Math.min(1, age / 0.12), s = d[o + 8] * (t > 0.7 ? 1 - ((t - 0.7) / 0.3) ** 2 : a * (2.4 - 1.4 * a)), cy = Math.cos(d[o + 9]), sy = Math.sin(d[o + 9]), cr = Math.cos(d[o + 10]), sr = Math.sin(d[o + 10]), m = i * 16;
      M[m] = cy * cr * s; M[m + 1] = sr * s; M[m + 2] = -sy * cr * s; M[m + 3] = 0; M[m + 4] = -cy * sr * s; M[m + 5] = cr * s; M[m + 6] = sy * sr * s; M[m + 7] = 0; M[m + 8] = sy * s; M[m + 9] = 0; M[m + 10] = cy * s; M[m + 11] = 0; M[m + 12] = d[o]; M[m + 13] = d[o + 1]; M[m + 14] = d[o + 2]; M[m + 15] = 1;
      C[i * 3] = d[o + 13]; C[i * 3 + 1] = d[o + 14]; C[i * 3 + 2] = d[o + 15]; i++;
    }
    flush(mStar, star.n);
  }
  function updGlow(dt) {
    const d = glow.d, A = gA.iPos.array, X = gA.iAxis.array, R = gA.iPar.array, C = gA.iCol.array;
    for (let i = 0; i < glow.n;) {
      const o = i * GS, age = d[o + 6] += dt, life = d[o + 7]; if (age >= life) { glow.kill(i); continue; }
      const t = age / life, kind = d[o + 10], e = 1 - (1 - t) * (1 - t) * (1 - t); d[o + 4] -= d[o + 19] * dt; d[o] += d[o + 3] * dt; d[o + 1] += d[o + 4] * dt; d[o + 2] += d[o + 5] * dt;
      let ax = d[o + 11], ay = d[o + 12], az = d[o + 13], s = d[o + 8] + (d[o + 9] - d[o + 8]) * e, al = d[o + 17];
      if (kind === 1) { if (d[o + 20]) { ax = d[o + 3] * d[o + 20]; ay = d[o + 4] * d[o + 20]; az = d[o + 5] * d[o + 20]; } al *= t > 0.5 ? (1 - t) * 2 : 1; }
      else if (kind === 0) al *= 1 - t * t; else if (kind === 2) al *= 1; else if (kind === 3) al *= t < 0.12 ? t / 0.12 : 1 - ((t - 0.12) / 0.88) ** 1.5; else if (kind === 5) al *= 1 - t;
      else if (kind === 6) { s *= Math.sin(Math.PI * Math.min(1, t)) * (0.8 + 0.2 * Math.sin(age * 30 + i)); }
      A[i * 3] = d[o]; A[i * 3 + 1] = d[o + 1]; A[i * 3 + 2] = d[o + 2]; X[i * 3] = ax; X[i * 3 + 1] = ay; X[i * 3 + 2] = az; R[i * 4] = s; R[i * 4 + 1] = kind; R[i * 4 + 2] = t; R[i * 4 + 3] = d[o + 18]; C[i * 4] = d[o + 14]; C[i * 4 + 1] = d[o + 15]; C[i * 4 + 2] = d[o + 16]; C[i * 4 + 3] = al; i++;
    }
    const n = glow.n; gg.instanceCount = n; mGlow.visible = n > 0; if (n) for (const k in gA) { const a = gA[k]; a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; }
  }
  function flush(m, n) { m.count = n; m.visible = n > 0; if (!n) return; for (const a of [m.instanceMatrix, m.instanceColor, m.userData.fx]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; } }

  function update(dt) {
    dt = Number.isFinite(dt) ? Math.min(Math.max(dt, 0), 0.1) : 0; time += dt;
    for (let i = 0; i < jobs.length;) { // 延时/持续发射
      const j = jobs[i]; j.t -= dt; let done = false;
      while (j.t <= 0) { V.set(j.x, j.y, j.z); setFloor(V, null); if (j.dur) { FL.x0 -= 3; FL.x1 += 3; FL.z0 -= 3; FL.z1 += 3; } else if (j.air) FL.y = -1e9; j.k = (j.k || 0) + 1; j.f(j.k); if (!j.dur || (j.dur -= j.every) <= 0) { done = true; break; } j.t += j.every; }
      if (done) { jobs[i] = jobs[jobs.length - 1]; jobs.pop(); } else i++;
    }
    for (let i = 0; i < winds.length;) {
      const w = winds[i]; if (time > w.until) { winds[i] = winds[winds.length - 1]; winds.pop(); continue; }
      const f = Math.hypot(w.f[0], w.f[1], w.f[2]) || 1, vol = Math.min(13, 4 + w.s[0] * w.s[1] * w.s[2] * 0.045); w.acc += dt * vol * mul * Math.min(1.5, 0.6 + f / 20);
      const dx = w.f[0] / f, dy = w.f[1] / f, dz = w.f[2] / f, along = Math.abs(dx) * w.s[0] + Math.abs(dy) * w.s[1] + Math.abs(dz) * w.s[2], hl = Math.min(2.6, Math.max(1.1, along * 0.38));
      while (w.acc >= 1) {
        w.acc--; const x = w.x + rnd(-0.5, 0.5) * w.s[0] * (1 - Math.abs(dx) * 0.6), y = w.y + rnd(-0.46, 0.46) * w.s[1] * (1 - Math.abs(dy) * 0.6), z = w.z + rnd(-0.5, 0.5) * w.s[2] * (1 - Math.abs(dz) * 0.6), sp = 1.2 + f * 0.09;
        addGlow(2, x, y, z, hl / 7 * 1.3, hl / 7 * 1.3, rnd(0.8, 1.15) * 10 / (8 + f * 0.4), WHITE, 0.85, dx * hl, dy * hl, dz * hl, dx * sp, dy * sp, dz * sp);
        if (Math.random() < 0.5) { const v = 5 + f * 0.35; addGlow(1, x - dx * hl, y + rnd(-0.4, 0.4), z + rnd(-0.4, 0.4), 0.022, 0.008, along / v * 0.8, WHITE, 0.55, dx * 0.5, dy * 0.5, dz * 0.5, dx * v, dy * v, dz * v); }
      } i++;
    }
    if (blob.n || mBlob.visible) updBlobs(dt); if (paper.n || mPaper.visible) updPaper(dt); if (star.n || mStar.visible) updStars(dt); if (glow.n || mGlow.visible) updGlow(dt);
  }
  return { event, update, setQuality,
    get count() { return blob.n + paper.n + star.n + glow.n; },
    clear() { blob.n = paper.n = star.n = glow.n = 0; jobs.length = winds.length = 0; for (const m of [mBlob, mPaper, mStar, mGlow]) m.visible = false; },
    dispose() { scene.remove(group); for (const m of [mBlob, mPaper, mStar, mGlow]) { m.geometry.dispose(); m.material.dispose(); m.dispose?.(); } } };
}
