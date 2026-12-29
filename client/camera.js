// 第三人称跟随镜头，带遮挡回避（直接用物理里的物体判断）。
import * as THREE from 'three'; import { solidTransform, crumbleGone } from '../shared/sim.js';
export function createFollowCam(camera, L) {
  const t = new THREE.Vector3(), d = new THREE.Vector3(); let dist = 7.5, ty = null, roll = 0, shake = 0; const list = [], T = new Map();
  function inside(x, y, z, pad) { for (const cs of list) { const q = T.get(cs), m = q.m, dx = x - q.x, dy = y - q.y, dz = z - q.z, lx = m[0] * dx + m[3] * dy + m[6] * dz, ly = m[1] * dx + m[4] * dy + m[7] * dz, lz = m[2] * dx + m[5] * dy + m[8] * dz;
    if (cs.type === 'box' ? Math.abs(lx) < cs.hx + pad && Math.abs(ly) < cs.hy + pad && Math.abs(lz) < cs.hz + pad : cs.type === 'cyl' ? Math.hypot(lx, lz) < cs.r + pad && Math.abs(ly) < cs.hy + pad : Math.hypot(lx, ly, lz) < cs.r + pad) return true; } return false; }
  return { shake(v) { shake = Math.min(0.5, shake + v); }, snap() { ty = null; },
    update(dt, p, yaw, pitch, s, tick, far = 8.2) {
      if (ty === null || Math.abs(ty - p.y) > 9) ty = p.y; ty += (p.y - ty) * (1 - Math.exp(-dt * 14)); t.set(p.x, ty + 1.55, p.z);
      const cp = Math.cos(pitch); d.set(-Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp);
      list.length = 0; T.clear(); for (const cs of L.solids) { if (cs.ghost || cs.mat === 'glass' || cs.hi[1] < t.y - far || cs.lo[1] > t.y + far || cs.hi[0] < t.x - far || cs.lo[0] > t.x + far || cs.hi[2] < t.z - far || cs.lo[2] > t.z + far || crumbleGone(cs, s)) continue; list.push(cs); T.set(cs, cs.dyn ? solidTransform(cs, tick, cs.drive ? s.dr[cs.di] : 0) : cs.T0); }
      let free = far; for (let r = 0.5; r <= far; r += 0.22) if (inside(t.x + d.x * r, t.y + d.y * r, t.z + d.z * r, 0.22)) { free = Math.max(0.9, r - 0.3); break; }
      dist += (free - dist) * (1 - Math.exp(-dt * (free < dist ? 26 : 5))); shake *= Math.exp(-dt * 7);
      camera.position.set(t.x + d.x * dist, t.y + d.y * dist, t.z + d.z * dist); camera.lookAt(t.x, t.y, t.z);
      if (shake > 0.002) { const n = performance.now() * 0.05; camera.position.x += Math.sin(n * 1.3) * shake * 0.3; camera.position.y += Math.sin(n * 1.7) * shake * 0.3; camera.rotateZ(Math.sin(n) * shake * 0.03); }
      return dist;
    } };
}
