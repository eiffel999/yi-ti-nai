// 拼装：区段 i+1 的原点 = 区段 i 的 exit。物体 id 自动加前缀 z1_、z2_…
import { plat, box } from './helpers.js';
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const SHAFT = 22; // 竖井半宽：四周有隐形墙，掉下去总是落回下面
export function assemble(zones, meta = {}) {
  const L = { ...meta, solids: [], winds: [], checkpoints: [], deco: [], hints: [], route: [], zones: [], spawn: [0, 0, 0] };
  let o = [0, 0, 0];
  zones.forEach((z, k) => {
    const pre = z.id + '_';
    for (const s of z.solids) L.solids.push({ ...s, id: pre + s.id, pos: add(s.pos, o), zone: k, ...(s.drive ? { drive: { ...s.drive, plate: pre + s.drive.plate } } : {}) });
    for (const w of z.winds || []) L.winds.push({ ...w, pos: add(w.pos, o), zone: k });
    if (k > 0) L.checkpoints.push({ pos: o.slice(), r: 5, name: z.name, zone: k });
    for (const c of z.checkpoints || []) L.checkpoints.push({ ...c, pos: add(c.pos, o), zone: k });
    for (const d of z.deco || []) L.deco.push({ ...d, pos: add(d.pos, o), zone: k });
    for (const h of z.hints || []) L.hints.push({ ...h, pos: add(h.pos, o), zone: k });
    for (const r of z.route) L.route.push({ ...r, on: pre + r.on });
    if (z.finish) L.finish = { ...z.finish, pos: add(z.finish.pos, o) };
    const y0 = o[1]; L.zones.push({ id: z.id, name: z.name, subtitle: z.subtitle || '', mood: z.mood || z.id, origin: o.slice(), y0, y1: y0 + z.exit[1] });
    o = add(o, z.exit);
  });
  L.checkpoints.sort((a, b) => a.pos[1] - b.pos[1]);
  L.top = o[1];
  const H = L.top + 60, t = SHAFT, w = 2;
  L.solids.push(plat('ground', 0, -0.02, 0, t * 2 + 6, t * 2 + 6, { h: 2, mat: 'concrete' }));
  [[t + w / 2, 0, w, t * 2 + 4], [-t - w / 2, 0, w, t * 2 + 4], [0, t + w / 2, t * 2 + 4, w], [0, -t - w / 2, t * 2 + 4, w]].forEach(([x, z, sx, sz], i) => L.solids.push(box('wall' + i, [x, H / 2 - 5, z], [sx, H, sz], { mat: 'invisible', noLedge: true })));
  return L;
}
/** 单独测一个区段用：自动补上 exit 平台 */
export function soloZone(z) {
  const L = assemble([z], { id: z.id, name: z.name });
  if (!z.finish) { L.solids.push(plat('exit', z.exit[0], z.exit[1], z.exit[2], 8, 8)); L.route.push({ on: 'exit' }); }
  return L;
}
