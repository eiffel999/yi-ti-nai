// 渲染器与后期：low 直出(像素比 1、无阴影)；mid 直出+阴影；high = MSAA 半浮点 → 泛光 → ACES + 轻调色 + 暗角。
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

class GradePass extends Pass { // 色调映射 + 调色 + 暗角 + 抖动，一趟做完
  constructor() {
    super(); this.material = new THREE.RawShaderMaterial({ uniforms: { tDiffuse: { value: null }, toneMappingExposure: { value: 1 }, uT: { value: 0 } },
      vertexShader: 'precision highp float; attribute vec3 position; attribute vec2 uv; uniform mat4 modelViewMatrix,projectionMatrix; varying vec2 v; void main(){ v=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `precision highp float; uniform sampler2D tDiffuse; varying vec2 v;
#include <tonemapping_pars_fragment>
#include <colorspace_pars_fragment>
void main(){ vec3 c=max(texture2D(tDiffuse,v).rgb,vec3(0.)); c=ACESFilmicToneMapping(c); c=sRGBTransferOETF(vec4(c,1.)).rgb;
 float l=dot(c,vec3(.299,.587,.114)); c=mix(vec3(l),c,1.18); c=mix(c,c*c*(3.-2.*c),.16); c+=(1.-l)*vec3(.006,.002,.014); c*=mix(vec3(1.),vec3(1.015,1.,.985),smoothstep(.4,1.,l));
 vec2 q=v-.5; c*=1.-dot(q,q)*.34; c+=(fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5)/255.; gl_FragColor=vec4(c,1.); }` });
    this.q = new FullScreenQuad(this.material);
  }
  render(r, w, rd) { this.material.uniforms.tDiffuse.value = rd.texture; this.material.uniforms.toneMappingExposure.value = r.toneMappingExposure; r.setRenderTarget(this.renderToScreen ? null : w); this.q.render(r); }
  dispose() { this.material.dispose(); this.q.dispose(); }
}

export function createRenderer(canvas, quality = 'mid') {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', stencil: false });
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMappingExposure = 1.0; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.info.autoReset = false;
  let q = quality, W = 1, H = 1, comp = null, rp = null, bloom = null;
  const ratio = () => { const d = globalThis.devicePixelRatio || 1; return q === 'low' ? 1 : q === 'mid' ? Math.min(d, 1.25) : Math.min(d, 1.75); };
  const drop = () => { if (!comp) return; comp.passes.forEach(p => p.dispose && p.dispose()); comp.dispose(); comp = null; };
  function apply() {
    renderer.shadowMap.enabled = q !== 'low'; renderer.setPixelRatio(ratio()); renderer.setSize(W, H, false); drop();
    if (q === 'high') {
      const pr = ratio(), rt = new THREE.WebGLRenderTarget(W * pr, H * pr, { type: THREE.HalfFloatType, samples: 4 }); comp = new EffectComposer(renderer, rt); comp.setPixelRatio(pr); comp.setSize(W, H);
      rp = new RenderPass(new THREE.Scene(), new THREE.PerspectiveCamera()); bloom = new UnrealBloomPass(new THREE.Vector2(W * pr / 2, H * pr / 2), 0.32, 0.6, 1.7); comp.addPass(rp); comp.addPass(bloom); comp.addPass(new GradePass());
    }
  }
  apply();
  return {
    renderer,
    render(scene, camera) { renderer.info.reset(); if (comp) { rp.scene = scene; rp.camera = camera; comp.render(); } else renderer.render(scene, camera); },
    resize(w, h) { W = Math.max(1, w | 0); H = Math.max(1, h | 0); apply(); },
    setQuality(n) { if (n !== q) { q = n; apply(); } },
    dispose() { drop(); renderer.dispose(); },
  };
}
