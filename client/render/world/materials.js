// 配色 + 三种材质：主材质(纹理数组)、贴纸(图集)、光晕(加色)。所有物体共用，靠顶点属性区分。
import * as THREE from 'three';
import { spec, mix } from './kit.js';

/* ---------- 每段的性格 ---------- */
export const PAL = {
  z1: { top: '#eef8ff', body: '#3f93e4', trim: '#1c5fd0', wall: '#86bde6', wall2: '#4a93d2', beam: '#e9f6ff', accent: '#ff6b4a', accent2: '#ffd23f', dark: '#234f86', fog: '#8fc6ea', sky: '#e2f3ff', gnd: '#5b9cd2', sun: '#f2f8ff', sunI: 2.5, hemi: 1.0, env: 0.55, fogN: 16, fogF: 58, glow: '#9fe4ff' },
  z2: { top: '#fffaf0', body: '#2b84f3', trim: '#1257cf', wall: '#fff3dc', wall2: '#3d93f5', beam: '#fff8e8', accent: '#ffc62e', accent2: '#ff6f4e', dark: '#2a4b86', fog: '#f6e9cb', sky: '#fff4dd', gnd: '#c9b58c', sun: '#fff6e4', sunI: 2.6, hemi: 0.95, env: 0.5, fogN: 18, fogF: 62, glow: '#ffe9a8' },
  z3: { top: '#fff4e6', body: '#ff7fa6', trim: '#e2316f', wall: '#f3a3ba', wall2: '#ffe1c4', beam: '#ffeedd', accent: '#e58a4b', accent2: '#5fd3c4', dark: '#8c2f55', fog: '#f3b3c1', sky: '#ffe6e6', gnd: '#cf7d8d', sun: '#fff0e2', sunI: 2.5, hemi: 0.95, env: 0.6, fogN: 18, fogF: 62, glow: '#ffc2a0' },
  z4: { top: '#ffe9c4', body: '#f4842a', trim: '#d9480f', wall: '#c79762', wall2: '#8a5b36', beam: '#ef7d22', accent: '#ff7a1a', accent2: '#27b0a0', dark: '#4d2f1d', fog: '#d2a26a', sky: '#ffe3b8', gnd: '#94683f', sun: '#ffeccb', sunI: 2.7, hemi: 0.85, env: 0.45, fogN: 18, fogF: 60, glow: '#ffc46b' },
  z5: { top: '#fff5ea', body: '#2fb3b0', trim: '#ff5f4f', wall: '#efe3ee', wall2: '#8b7fc7', beam: '#fff3e6', accent: '#ff6b57', accent2: '#ffcf4a', dark: '#4a4380', fog: '#ffb088', sky: '#ffdcc9', gnd: '#a596cf', sun: '#ffd9ae', sunI: 3.0, hemi: 0.9, env: 0.6, fogN: 60, fogF: 420, glow: '#ffd08a' },
};
export const palOf = (z, i = 0) => PAL[z?.id] || PAL['z' + Math.min(5, i + 1)] || PAL.z1;

/** 某段某材质 → 一套面材质 {top, side, trim, bot}。color 覆盖主色 */
export function matSet(mat, p, color) {
  const tr = spec('plain', color ? mix(color, '#1a1030', 0.18) : p.trim, { ro: 0.32 }), S = (l, c, o) => spec(l, c, o);
  const body = color || p.body;
  switch (mat) {
    case 'ice': return { top: S('ice', '#f4fcff', { t: 3, ro: 0.06 }), side: S('ice', color || '#9fd6f6', { t: 3, ro: 0.1 }), trim: S('plain', '#ffffff', { ro: 0.3 }), bot: S('ice', '#6fb6e6', { t: 3 }) };
    case 'cardboard': return { top: S('cardTop', color || '#ffffff', { t: 1.5, fit: true, ro: 0.85 }), side: S('cardSide', color || '#ffffff', { t: 1.5, fit: true, ro: 0.85 }), trim: S('plain', color ? mix(color, '#fff2d8', 0.35) : '#f6d49a', { ro: 0.7 }), bot: S('cardTop', '#b98d5c', { t: 1.5, fit: true, ro: 0.9 }) };
    case 'crate': { const c = color || (p === PAL.z2 ? '#ff5f4a' : p === PAL.z4 ? '#27b0a0' : p.body); return { top: S('crateTop', mix(c, '#ffffff', 0.45), { t: 1, fit: true, ro: 0.45 }), side: S('crate', c, { t: 1.4, fit: true, fitV: 1, ro: 0.42 }), trim: S('plain', mix(c, '#ffffff', 0.25), { ro: 0.35 }), bot: S('crateTop', mix(c, '#000000', 0.3), { t: 1, fit: true }) }; }
    case 'hazard': return { top: S('tread', color || '#ffd75a', { t: 1, ro: 0.45 }), side: S('hazard', '#ffffff', { t: 1, ro: 0.42 }), trim: S('hazard', '#ffffff', { t: 0.8, ro: 0.42 }), bot: S('plain', '#8a7320', {}) };
    case 'concrete': return { top: S('concrete', color || mix(p.top, '#d9dbe0', 0.45), { t: 4, ro: 0.8 }), side: S('concrete', color || mix(p.wall, '#b9bcc6', 0.5), { t: 4, ro: 0.85 }), trim: S('plain', color ? mix(color, '#ffffff', 0.4) : mix(p.top, '#ffffff', 0.5), { ro: 0.6 }), bot: S('concrete', '#8d9099', { t: 4, ro: 0.9 }) };
    case 'wood': return { top: S('wood', color || '#ffffff', { t: 1.4, fit: true, ro: 0.62 }), side: S('wood', color || '#e6bd8c', { t: 1.4, fit: true, fitV: 1, ro: 0.7 }), trim: S('plain', color ? mix(color, '#ffffff', 0.3) : '#f7cf97', { ro: 0.5 }), bot: S('wood', '#a87b4b', { t: 1.4, ro: 0.8 }) };
    case 'rubber': { const c = color || '#5a6473'; return { top: S('rubber', mix(c, '#ffffff', 0.18), { t: 1, fit: true, ro: 0.75 }), side: S('plain', c, { ro: 0.7 }), trim: S('plain', color ? mix(c, '#ffffff', 0.5) : p.accent2, { ro: 0.5 }), bot: S('plain', mix(c, '#000000', 0.3), { ro: 0.8 }) }; }
    case 'milk': return { top: S('milk', color || '#ffffff', { t: 4, ro: 0.16 }), side: S('milk', color || '#fff7f2', { t: 4, ro: 0.2 }), trim: S('plain', '#ffffff', { ro: 0.18 }), bot: S('milk', '#e9d9e2', { t: 4, ro: 0.3 }) };
    case 'foam': if (p === PAL.z1 && !color) return { top: S('milk', '#ffffff', { t: 3, ro: 0.85 }), side: S('milk', '#e6f3ff', { t: 3, ro: 0.85 }), trim: S('milk', '#ffffff', { t: 3, ro: 0.8 }), bot: S('milk', '#b9dbf5', { t: 3, ro: 0.9 }) }; return { top: S('foam', color || '#fffaf6', { t: 1.6, ro: 0.38 }), side: S('foam', color || '#fff2f6', { t: 1.6, ro: 0.4 }), trim: S('foam', '#ffffff', { t: 1.6, ro: 0.35 }), bot: S('foam', '#f6dbe4', { t: 1.6 }) };
    case 'paint': return { top: S('plain', color ? mix(color, '#ffffff', 0.3) : p.top, { ro: 0.38 }), side: S('plain', body, { ro: 0.34 }), trim: S('plain', color ? mix(color, '#ffffff', 0.62) : p.trim, { ro: 0.3 }), bot: S('plain', mix(body, '#101030', 0.3), { ro: 0.6 }) };
    case 'pipe': { const c = color || p.accent; return { top: S('brushed', mix(c, '#ffffff', 0.35), { t: 1, ro: 0.35, me: 0.15 }), side: S('brushed', c, { t: 1, ro: 0.3, me: 0.2 }), trim: S('plain', mix(c, '#ffffff', 0.6), { ro: 0.3, me: 0.1 }), bot: S('brushed', mix(c, '#000000', 0.3), { ro: 0.5 }) }; }
    case 'neon': { const c = color || p.accent2; return { top: S('plain', mix(c, '#ffffff', 0.35), { em: 0.9, ro: 0.5 }), side: S('plain', c, { em: 1.5, ro: 0.4 }), trim: S('plain', mix(c, '#ffffff', 0.7), { em: 1.5, ro: 0.4 }), bot: S('plain', c, { em: 1 }) }; }
    case 'gold': return { top: S('tread', '#ffe08a', { t: 1, ro: 0.28, me: 0.55 }), side: S('brushed', color || '#ffbf2e', { t: 1, ro: 0.22, me: 0.75 }), trim: S('plain', '#fff0b0', { ro: 0.2, me: 0.6 }), bot: S('brushed', '#b97d10', { ro: 0.4, me: 0.6 }) };
    case 'glass': return { top: S('plain', color || mix(p.sky, '#8fd8ff', 0.5), { ro: 0.05, a: 0.34 }), side: S('plain', color || mix(p.sky, '#6fc6f5', 0.6), { ro: 0.05, a: 0.42 }), trim: S('plain', color ? mix(color, '#ffffff', 0.4) : '#f4fdff', { ro: 0.25 }), bot: S('plain', '#9fd6f0', { ro: 0.1, a: 0.3 }) };
    case 'belt': return { top: S('belt', '#ffffff', { t: 1, ro: 0.7 }), side: S('plain', body, { ro: 0.34 }), trim: S('plain', color ? mix(color, '#ffffff', 0.4) : p.trim, { ro: 0.32 }), bot: S('plain', p.dark, { ro: 0.7 }) };
    default: { const cold = p === PAL.z1; return { top: S(cold ? 'frost' : 'tread', color ? mix(color, '#ffffff', 0.62) : p.top, { t: cold ? 2 : 1, ro: 0.42 }), side: S('panel', body, { t: 2, fit: true, fitV: 1, ro: 0.36 }), trim: tr, bot: S('plain', mix(body, p.dark, 0.6), { ro: 0.6 }) }; }
  }
}

/* ---------- 着色器补丁 ---------- */
export function makeUniforms() {
  return { uAtlas: { value: null }, uSticker: { value: null }, uTime: { value: 0 }, uFog: { value: new THREE.Vector4(16, 50, 1, 30) }, uFogC: { value: Array.from({ length: 5 }, () => new THREE.Color()) }, uFogY: { value: [0, 1e5, 1e5, 1e5, 1e5] }, uFocus: { value: new THREE.Vector4(0, 0, -5, 0) }, uFocusY: { value: -1e5 }, uSunV: { value: new THREE.Vector3(0, 1, 0) }, uRim: { value: new THREE.Color('#ffffff') } };
}
export const FOG_VERT = `
uniform vec3 uFogC[5]; uniform float uFogY[5]; uniform vec4 uFog; varying vec3 vFogC; varying float vFogV;
void shaftFade(vec3 w){ vFogV=max(abs(w.x),abs(w.z))<31.?smoothstep(uFog.w*.66,uFog.w*.95,abs(w.y-cameraPosition.y)):0.; } // 竖井里上下看不远：正好把剔掉的楼层藏进雾里
vec3 zoneFog(float y){ vec3 c=uFogC[0]; for(int i=1;i<5;i++) c=mix(c,uFogC[i],smoothstep(uFogY[i]-5.,uFogY[i]+4.,y)); return c; }`;
export const FOG_FRAG = `uniform vec4 uFog; varying vec3 vFogC; varying float vFogV; float fogK(float d){ float q=max(0.,d-uFog.x)/uFog.y; return max(vFogV,(1.-exp(-pow(q,1.35)*1.9))*uFog.z); }`;

function patch(m, U, o) {
  m.fog = false; m.dithering = true; m.vertexColors = true;
  m.onBeforeCompile = (s) => {
    for (const k in U) s.uniforms[k] = U[k];
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
attribute vec4 aMat; attribute float aScroll; uniform float uTime; flat varying vec4 vMat; flat varying float vSoft; varying vec2 vTUv; varying float vWY;${FOG_VERT}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
vec4 wp0=vec4(transformed,1.);
#ifdef USE_BATCHING
wp0=batchingMatrix*wp0;
#endif
#ifdef USE_INSTANCING
wp0=instanceMatrix*wp0;
#endif
wp0=modelMatrix*wp0; vWY=wp0.y; vFogC=zoneFog(wp0.y); shaftFade(wp0.xyz);
float ly=floor(aMat.x*255.+.5); vSoft=step(127.5,ly); vMat=vec4(ly-128.*vSoft,aMat.yz,aMat.w*4.); vTUv=vec2(uv.x,uv.y-fract(aScroll*uTime));`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
precision highp sampler2DArray; uniform sampler2DArray uAtlas; uniform sampler2D uSticker; flat varying vec4 vMat; flat varying float vSoft; varying vec2 vTUv; varying float vWY; uniform vec4 uFocus; uniform float uFocusY; uniform vec3 uSunV; uniform vec3 uRim;${FOG_FRAG}`)
      .replace('#include <map_fragment>', `
float softA=1.;
{ // 挡在镜头和主角之间的东西打孔淡出；没有碰撞的装饰贴到镜头前(约 2.6 米内)也溶掉
  vec3 P=-vViewPosition; float LL=dot(uFocus.xyz,uFocus.xyz), t=dot(P,uFocus.xyz)/LL, keep=1.;
  if(uFocus.w>0. && t>0. && t<.95 && vWY>uFocusY){ float R=(.35+1.25*(1.-t))*(1.+vSoft*.35), d=length(P-uFocus.xyz*t); if(d<R) keep=smoothstep(R*.45,R,d)*.9+.06; }
  if(vSoft>.5) keep=min(keep,smoothstep(1.3,2.9,length(P)));
  if(keep<1.){ ${o.sticker ? 'softA=keep;' : 'float n=fract(52.9829189*fract(dot(floor(gl_FragCoord.xy),vec2(.06711056,.00583715)))); if(n>=keep) discard;'} }
}
${o.sticker ? `vec4 tx=texture2D(uSticker,vTUv); if(tx.a<.004) discard; tx.rgb=sRGBTransferEOTF(vec4(min(tx.rgb/tx.a,vec3(1.)),1.)).rgb; diffuseColor*=tx; diffuseColor.a*=softA; float hgt=.5;`
        : `vec4 tx=texture(uAtlas,vec3(vTUv,vMat.x)); diffuseColor.rgb*=tx.rgb; float hgt=tx.a;`}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=clamp(vMat.y+(.5-hgt)*.35,.04,1.);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=vMat.z;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=diffuseColor.rgb*vMat.w;')
      .replace('#include <normal_fragment_maps>', o.bump && !o.sticker ? `
{ vec2 dx=dFdx(vTUv), dy=dFdy(vTUv); float far=smoothstep(40.,12.,length(vViewPosition));
  if(far>0.){ float hx=texture(uAtlas,vec3(vTUv+dx,vMat.x)).a-hgt, hy=texture(uAtlas,vec3(vTUv+dy,vMat.x)).a-hgt; vec3 sp=-vViewPosition, sx=dFdx(sp), sy=dFdy(sp);
    vec3 R1=cross(sy,normal), R2=cross(normal,sx); float det=dot(sx,R1); vec3 gr=sign(det)*(hx*R1+hy*R2)*.045*far, nn=abs(det)*normal-gr; float q=dot(nn,nn); if(q>1e-24&&q<1e12) normal=nn/sqrt(q); } }` : '')
      .replace('#include <opaque_fragment>', `
float ndv=saturate(dot(normal,normalize(vViewPosition)));
if(vMat.x==${o.ice}.){ float f=pow(1.-ndv,2.2); outgoingLight+=vec3(.35,.68,.95)*f*.75+vec3(.05,.12,.18)*(1.-hgt); }
${o.low ? `vec3 hv=normalize(uSunV+normalize(vViewPosition)); outgoingLight+=pow(saturate(dot(normal,hv)),mix(90.,8.,vMat.y))*(1.-vMat.y)*.55*uRim; outgoingLight+=pow(1.-ndv,3.)*.22*uRim*(diffuseColor.rgb+.15);` : `outgoingLight+=pow(1.-ndv,3.5)*.16*uRim*(diffuseColor.rgb+.2);`}
outgoingLight=mix(outgoingLight,vFogC,fogK(length(vViewPosition)));
#include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'toy' + JSON.stringify(o);
  return m;
}

export function makeMaterials(U, quality, iceLayer) {
  const low = quality === 'low', M = low ? THREE.MeshLambertMaterial : THREE.MeshStandardMaterial, o = { low, bump: !low, ice: iceLayer };
  const solid = patch(new M({ color: 0xffffff }), U, { ...o });
  const wall = solid;
  const glass = patch(new M({ color: 0xffffff, transparent: true, depthWrite: false }), U, { ...o, bump: false });
  const sticker = patch(new M({ color: 0xffffff, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), U, { ...o, sticker: true, bump: false });
  const glow = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: U, vertexColors: true,
    vertexShader: `attribute vec4 aMat; varying vec2 vU; varying vec4 vC;varying float vD;${FOG_VERT}
void main(){ vU=uv; vC=color; vC.rgb*=aMat.w*4.; vec4 p=vec4(position,1.);
#ifdef USE_INSTANCING
p=instanceMatrix*p;
#endif
vec4 w=modelMatrix*p; vFogC=zoneFog(w.y); shaftFade(w.xyz); vec4 mv=viewMatrix*w; vD=length(mv.xyz); gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `uniform sampler2D uSticker; varying vec2 vU; varying vec4 vC; varying float vD;${FOG_FRAG}
void main(){ float a=texture2D(uSticker,vU).a*vC.a*(1.-fogK(vD))*smoothstep(.6,3.,vD); gl_FragColor=vec4(vC.rgb*a,1.);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}` });
  return { solid, wall, glass, sticker, glow, all: [solid, glass, sticker, glow] };
}

/** 摄影棚式环境反射：几块柔光箱 + 上亮下暗 */
export function makeEnv(renderer) {
  const s = new THREE.Scene(), m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, vertexShader: 'varying vec3 d; void main(){ d=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: `varying vec3 d;
float bx(vec3 n,vec3 c,vec3 u,vec3 v,vec2 h){ float k=dot(n,c); if(k<=0.) return 0.; vec3 q=n/k-c; vec2 e=abs(vec2(dot(q,u),dot(q,v)))-h; return smoothstep(.06,-.02,max(e.x,e.y)); }
void main(){ vec3 n=normalize(d); float y=n.y; vec3 c=mix(vec3(.42,.42,.46),vec3(.95,.97,1.),smoothstep(-.2,.9,y)); c=mix(c,vec3(.3,.28,.29),smoothstep(0.,-.8,y));
c+=5.*bx(n,vec3(0,1,0),vec3(1,0,0),vec3(0,0,1),vec2(.42,.42)); c+=3.2*bx(n,normalize(vec3(1.,.55,.5)),normalize(vec3(-.5,0,1.)),vec3(0,1,0),vec2(.22,.5)); c+=2.2*bx(n,normalize(vec3(-1.,.35,-.6)),normalize(vec3(.6,0,-1.)),vec3(0,1,0),vec2(.18,.6)); c+=1.4*bx(n,normalize(vec3(-.3,.3,1.)),vec3(1,0,0),vec3(0,1,0),vec2(.5,.16));
gl_FragColor=vec4(c,1.); }` });
  const b = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 24), m); s.add(b); const pg = new THREE.PMREMGenerator(renderer), rt = pg.fromScene(s, 0.02, 0.1, 40); pg.dispose(); m.dispose(); b.geometry.dispose(); return rt;
}
