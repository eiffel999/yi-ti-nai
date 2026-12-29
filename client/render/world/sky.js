// 天空穹顶（黎明→日出）、云海、远处城市。
import * as THREE from 'three';
import { Builder, spec, rng, mix } from './kit.js';
import { FOG_VERT, FOG_FRAG } from './materials.js';

export const SUN_DIR = new THREE.Vector3(-0.42, 0.2, -0.88).normalize();

export function buildSky({ U, solidMat, roofY, quality, layersOK = true }) {
  const group = new THREE.Group(); void layersOK;
  const S = { uDawn: { value: 0 }, uVeil: { value: 1 }, uVeilC: { value: new THREE.Color() }, uSun: { value: SUN_DIR.clone() }, uT: U.uTime };
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: false, uniforms: S, vertexShader: 'varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*(position*50.),1.); gl_Position=p; }',
    fragmentShader: `varying vec3 vD; uniform float uDawn,uVeil,uT; uniform vec3 uVeilC,uSun;
float h21(vec2 p){ p=fract(p*vec2(123.34,345.45)); p+=dot(p,p+34.345); return fract(p.x*p.y); }
float ns(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
void main(){ vec3 d=normalize(vD); float y=d.y, sd=max(0.,dot(d,normalize(vec3(uSun.x,uSun.y*mix(-.2,1.,uDawn),uSun.z)))), az=max(0.,dot(normalize(vec3(d.x,0.001,d.z)),normalize(vec3(uSun.x,0.,uSun.z))));
 vec3 z0=mix(vec3(.05,.05,.24),vec3(.05,.24,.78),uDawn), m0=mix(vec3(.30,.15,.50),vec3(.30,.42,.92),uDawn), h0=mix(vec3(1.05,.30,.20),vec3(1.30,.52,.16),uDawn), h1=mix(vec3(.55,.26,.55),vec3(.95,.48,.55),uDawn);
 vec3 hz=mix(h1,h0,pow(az,1.6)); vec3 c=mix(hz,m0,smoothstep(.0,.34,y)); c=mix(c,z0,smoothstep(.22,.95,y)); c=mix(c,hz*1.02,smoothstep(.02,-.12,y));
 float st=(1.-uDawn)*smoothstep(.25,.7,y); vec2 q=d.xz/(y+.35)*42.; float s0=h21(floor(q)); c+=st*step(.982,s0)*smoothstep(.45,.05,length(fract(q)-.5))*vec3(.9,.9,1.)*(.6+.4*sin(uT*2.+s0*90.));
 if(y>.02){ vec2 w=d.xz/(y+.12); float n=ns(w*vec2(1.1,3.2)+uT*.01)*.6+ns(w*vec2(2.6,7.)+4.)*.3+ns(w*vec2(6.,14.))*.1; float k=smoothstep(.52,.78,n)*smoothstep(.02,.12,y)*smoothstep(.75,.25,y); c=mix(c,mix(vec3(.95,.40,.48),vec3(1.30,.66,.50),uDawn)*(.8+.6*pow(az,3.)),k*.75); }
 c+=pow(sd,6.)*vec3(.55,.22,.05)*(.4+.6*uDawn)+pow(sd,60.)*vec3(.9,.5,.2)*uDawn+smoothstep(.9986,.9991,sd)*vec3(9.,6.2,3.4)*uDawn;
 c=mix(c,uVeilC,uVeil); gl_FragColor=vec4(c,1.);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}` })); dome.frustumCulled = false; dome.renderOrder = -100; group.add(dome);

  // 云海：一团团棉花糖
  const R = rng(77), n = quality === 'low' ? 110 : quality === 'mid' ? 170 : 240, cg = new THREE.IcosahedronGeometry(1, quality === 'high' ? 3 : 2), im = new THREE.InstancedMesh(cg, new THREE.ShaderMaterial({
    uniforms: Object.assign({ uSunD: S.uSun, uDawn: S.uDawn }, U), vertexShader: `varying vec3 vN; varying float vD; varying float vH; uniform float uTime; ${FOG_VERT}
void main(){ vec4 p=instanceMatrix*vec4(position,1.); float ph=instanceMatrix[3].x*.1+instanceMatrix[3].z*.07; p.y+=sin(uTime*.25+ph)*.5; vec4 w=modelMatrix*p; vN=normalize(mat3(instanceMatrix)*(position/vec3(dot(instanceMatrix[0].xyz,instanceMatrix[0].xyz),dot(instanceMatrix[1].xyz,instanceMatrix[1].xyz),dot(instanceMatrix[2].xyz,instanceMatrix[2].xyz)))); vH=position.y; vFogC=zoneFog(1e4); vec4 mv=viewMatrix*w; vD=length(mv.xyz); gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `varying vec3 vN; varying float vD; varying float vH; uniform vec3 uSunD; uniform float uDawn; ${FOG_FRAG}
void main(){ vec3 n=normalize(vN); float l=dot(n,normalize(uSunD+vec3(0,.35,0)))*.5+.5; vec3 sh=mix(vec3(.26,.19,.50),vec3(.46,.34,.72),uDawn), li=mix(vec3(1.,.46,.44),vec3(1.25,.76,.56),uDawn); vec3 c=mix(sh,li,smoothstep(.2,.95,l)); c=mix(sh*.9,c,smoothstep(-.7,.35,vH)); c=mix(c,vFogC,fogK(vD)*.9); gl_FragColor=vec4(c,1.);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}` }), n);
  const M = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(); for (let i = 0; i < n; i++) { const a = R() * Math.PI * 2, d = 60 + Math.pow(R(), 0.75) * 300, k = 7 + d * 0.075 * (0.6 + R() * 0.8); p.set(Math.cos(a) * d, roofY - 13 - R() * 7 + (R() < 0.12 ? 7 : 0), Math.sin(a) * d); s.set(k * 1.5, k * (0.5 + R() * 0.22), k * 1.3); im.setMatrixAt(i, M.compose(p, q, s)); } im.frustumCulled = false; group.add(im);
  // 云底托一层，免得看穿
  const b = new Builder(); b.at(0, roofY - 16, 0, 0, () => b.plane(1400, 1400, spec('milk', '#e8b4cf', { t: 60, ro: 1 }), { nx: 8, ny: 8 }), 1, -90);
  // 城市剪影
  const C = rng(5), cols = ['#a78ce6', '#8f8ae6', '#e6a0cc', '#e39ab0', '#8b97e8'];
  for (let i = 0; i < 92; i++) { const a = (i / 92) * Math.PI * 2 + C() * 0.05, d = 120 + C() * 150, w = 9 + C() * 12, h = 14 + Math.pow(C(), 2) * 46, dp = 9 + C() * 9, x = Math.cos(a) * d, z = Math.sin(a) * d; b.at(x, roofY - 18, z, C() * 90, () => { const c = cols[Math.floor(C() * 5)], sd = spec('city', c, { t: 16, ro: 0.8, em: 0.12 }), tp = spec('plain', mix(c, '#ffffff', 0.25), { ro: 0.8 }); b.box(w, h, dp, { side: sd, top: tp, seg: 0, y: h / 2, faces: 'tnsew' }); const k = C(); if (k < 0.35) b.box(w * 0.6, h * 0.24, dp * 0.6, { side: sd, top: tp, seg: 0, y: h * 1.12, faces: 'tnsew' }); else if (k < 0.55) { b.lathe([[0, h + 7], [w * 0.36, h + 1.5], [w * 0.4, h - 0.2]], tp, { seg: 12 }); } else if (k < 0.75) b.tube([[0, h, 0], [0, h + 9, 0]], 0.28, tp, { seg: 5 }); }); }
  const far = new THREE.Mesh(b.build(), solidMat); far.frustumCulled = false; group.add(far);
  return { group, uniforms: S, setVisible(outside) { im.visible = far.visible = outside; }, dispose() { group.traverse(o => { if (o.isMesh) { o.geometry.dispose(); if (o.material !== solidMat) o.material.dispose(); } }); im.dispose(); } };
}
