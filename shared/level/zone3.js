// z3 搅拌塔：绕着一口巨型搅拌罐盘旋而上，罐顶是牛奶池大桨，再往上是空中吊舱、公交桨、检修廊。
// 角度约定：0°=起点方向(+z)，角度增大=逆时针往上绕(+x→-z→-x)。r 是离搅拌轴的距离。
import { plat, disc, box } from './helpers.js';
const CZ = -7, D = Math.PI / 180;                                   // 搅拌轴在 (0, *, -7)
const P = (deg, r) => [Math.sin(deg * D) * r, CZ + Math.cos(deg * D) * r];
const ring = (id, deg, r, top, w, d, o = {}) => { const [x, z] = P(deg, r); return plat(id, x, top, z, w, d, { h: 0.4, rot: [0, deg, 0], ...o }); }; // w 沿圆周，d 沿半径
const gearAt = (id, deg, r, top, rad, speed, o = {}) => { const [x, z] = P(deg, r); return disc(id, x, top, z, rad, { spin: { axis: 'y', speed }, ...o }); };
const pad = (id, deg, r, top, t, out, bounce) => { const [x, z] = P(deg, r), c = Math.cos(deg * D), k = Math.sin(deg * D); return disc(id, x + c * t + k * out, top, z - k * t + c * out, 1.5, { h: 0.5, mat: 'foam', bounce }); }; // 嵌在 ring 平台上的奶泡弹床：t 沿圆周、out 沿半径偏移
const polar = (deg, r, y, ex) => { const [x, z] = P(deg, r); return { pos: [x, y, z], ...ex }; };
const strut = (deg, r0, y0, r1, y1, rad = 0.12) => { const a = P(deg, r0), b = P(deg, r1); return { kind: 'pipe', pos: [a[0], y0, a[1]], to: [b[0] - a[0], y1 - y0, b[1] - a[1]], r: rad }; }; // to 是相对 pos 的偏移
const walk = (deg, r) => { const [x, z] = P(deg, r); return [x, z - CZ]; }; // 罐顶圆台上的行走点

// —— 空中吊舱：八个圆台首尾相接绕轴公转，慢；错过一个，下一个 4 秒就到，也能在相邻吊舱之间跳
const PODS = 8, POD_R = 8.8, PW = -11, podSolids = [];
for (let i = 0; i < PODS; i++) {
  const phase = i / PODS, orbit = r => ({ radius: r, speed: PW, phase });
  podSolids.push(disc('pod' + i, 0, 13.4, CZ, 2.0, { h: 0.45, mat: 'paint', color: ['#ff8fb0', '#ffd34d', '#7fd1ff', '#a6df7c'][i % 4], orbit: orbit(POD_R) }));
  podSolids.push(box('podrod' + i, [0, 14.55, CZ], [0.14, 2.4, 0.14], { mat: 'steel', ghost: true, orbit: orbit(10.85) }));
}
// 吊舱导轨（纯装饰，16 段拼成圆）
const rail = []; for (let k = 0; k < 20; k++) { const a = P(k * 18, 10.85), b = P(k * 18 + 18, 10.85); rail.push({ kind: 'pipe', pos: [a[0], 15.8, a[1]], to: [b[0] - a[0], 0, b[1] - a[1]], r: 0.1 }); }

const GLOVE = 345;                                                  // “惊喜”拳套的方位，往罐心捅
const FX = 2.4, FZ = -15.9;                                         // 小摩天轮的中心

export default {
  id: 'z3', name: '搅拌塔', subtitle: '转晕了别吐，会被当成酸奶', mood: 'mix', exit: [0, 24, CZ],
  solids: [
    plat('start', 0, 0, 0, 8, 8, { h: 1 }),
    // —— 搅拌罐本体
    { id: 'neck', type: 'cyl', pos: [0, 1.6, CZ], size: [2.7, 4.2], mat: 'concrete' },
    { id: 'tank', type: 'cyl', pos: [0, 6.45, CZ], size: [5.2, 5.7], mat: 'steel', noLedge: true },
    { id: 'band1', type: 'cyl', pos: [0, 4.5, CZ], size: [5.28, 0.35], mat: 'paint', color: '#ff8fb0', ghost: true },
    { id: 'band2', type: 'cyl', pos: [0, 8.0, CZ], size: [5.28, 0.35], mat: 'paint', color: '#ff8fb0', ghost: true },

    // —— 一、绕罐底：齿轮亮相（慢、低、大）
    ring('step1', 65, 8.2, 1.15, 3.4, 3.4),
    gearAt('gear1', 107, 8.3, 2.4, 2.2, 22, { mat: 'gold' }),
    gearAt('gear2', 151, 8.7, 3.65, 2.4, -36, { mat: 'gold' }),
    ring('rest1', 204, 7.6, 4.9, 7.4, 5),
    // 奶泡弹床亮相：直接长在休息台上，弹歪了还落回台子；没轮到的人站旁边，铁链够得着
    pad('foam1', 204, 7.6, 5.3, 2.1, 0.6, 14),
    ring('tray', 243, 9, 3.6, 5.4, 4.4, { mat: 'rubber', h: 0.3 }),
    ring('cat1', 250, 9.0, 7.45, 4.0, 3.2),
    ring('cat2', 291, 9.0, 8.65, 3.6, 3.0),

    // —— 二、罐顶牛奶池：白色区域 = 大桨扫得到，外圈铁板 = 安全
    disc('deck', 0, 9.8, CZ, 6.7, { mat: 'steel' }),
    { id: 'pool', type: 'cyl', pos: [0, 9.81, CZ], size: [4.4, 0.06], mat: 'milk', ghost: true },
    { id: 'shaft', type: 'cyl', pos: [0, 16.4, CZ], size: [0.5, 13.2], mat: 'steel', noLedge: true },
    box('paddle', [0, 10.2, CZ], [8.6, 0.45, 0.55], { mat: 'hazard', spin: { axis: 'y', speed: 40 }, knock: 7 }),
    ring('rest2', 340, 8.4, 9.8, 6, 3.8),                          // 存档阳台，在大桨外面
    ring('btn', 356, 9.6, 9.92, 1.1, 1.1, { h: 0.12, mat: 'neon', color: '#ff3b3b', plate: { need: 1 } }),
    ring('glove', GLOVE, 11.2, 11.05, 1.5, 1.5, { h: 1.15, mat: 'rubber', color: '#ff4d4d', knock: 8, noLedge: true, drive: { plate: 'btn', to: [-Math.sin(GLOVE * D) * 3, 0, -Math.cos(GLOVE * D) * 3], time: 0.35, back: 0.3 } }),
    ring('block1', 38, 5.75, 12.2, 0.9, 2.5, { h: 2.4, mat: 'paint', color: '#5aa9e6', noLedge: true }), // 挡住外圈，逼你下奶池
    ring('grate', 64, 5.55, 9.92, 1.5, 1.9, { h: 0.12, mat: 'hazard' }),
    ring('pump1', 87, 5.55, 11.0, 2.4, 2.0, { h: 1.2, mat: 'paint', color: '#5aa9e6' }),
    ring('pump2', 124, 5.55, 12.2, 4.2, 2.0, { h: 2.4, mat: 'paint', color: '#3f8fd0' }), // 吊舱候车台

    // —— 三、空中吊舱 → 公交桨
    ...podSolids,
    ring('brush', 178, 10.0, 15.8, 0.35, 1.4, { h: 2.3, mat: 'rubber', color: '#ff8f3d', noLedge: true }), // 只刷外半圈，往里挤就没事
    ring('inner1', 228, 5.4, 14.6, 4.4, 2.3),
    box('busblade', [0, 15.6, CZ], [7.8, 0.4, 3.0], { mat: 'gold', spin: { axis: 'y', speed: 24 } }),
    ring('rest3', 350, 7.4, 17.0, 7.4, 5),

    // —— 四、弹床接转盘、检修廊长桨、小摩天轮
    pad('foam2', 350, 7.4, 17.4, 2.1, 0.6, 14),
    gearAt('gear3', 41, 9.4, 19.5, 2.4, 40, { mat: 'gold' }),
    ring('net', 96, 8.4, 17.0, 7, 4, { h: 0.3, mat: 'rubber' }),
    ring('netstep', 66, 11.4, 18.3, 2.2, 2.2),
    ring('gallery', 97, 6.9, 20.7, 7.6, 2.4),
    ring('dock', 121, 9.7, 20.7, 3.6, 2.8),                          // 桨够不着的候车台
    box('longarm', [0, 21.1, CZ], [14.6, 0.45, 0.55], { mat: 'hazard', spin: { axis: 'y', speed: 26 }, knock: 7 }),
    plat('ferris0', FX, 21.8, FZ, 2.8, 2.6, { h: 0.35, mat: 'paint', color: '#ffd34d', orbit: { radius: 1.9, speed: 32, phase: 0, plane: 'xy' } }),
    plat('ferris1', FX, 21.8, FZ, 2.8, 2.6, { h: 0.35, mat: 'paint', color: '#7fd1ff', orbit: { radius: 1.9, speed: 32, phase: 0.5, plane: 'xy' } }),
    ring('last', 209, 8.5, 22.9, 4.2, 3.6),

    // —— 塔身结构：四根立柱 + 三圈梁 + 两侧辅罐
    ...[[13, -17.4], [-13, -17.4], [13, 3.6], [-13, 3.6]].map(([x, z], i) => box('col' + i, [x, 11.5, z], [0.9, 24, 0.9], { mat: 'concrete', noLedge: true })),
    ...[8.4, 17.4, 23].flatMap((y, k) => [
      box('beamN' + k, [0, k === 2 ? 19.2 : y, -17.6], [26, 0.45, 0.45], { mat: 'paint', color: '#f2b632', noLedge: true }),
      box('beamE' + k, [13, y, -6.6], [0.45, 0.45, 20], { mat: 'paint', color: '#f2b632', noLedge: true }),
      box('beamW' + k, [-13, y, -6.6], [0.45, 0.45, 20], { mat: 'paint', color: '#f2b632', noLedge: true })]),
    ...[[13.6, 4, -10], [-13.6, 5, -4], [13.6, 18.5, 0.6], [-13.6, 19, -11]].map(([x, y, z], i) => ({ id: 'aux' + i, type: 'cyl', pos: [x, y, z], size: [1.9, 6.5], mat: i % 2 ? 'milk' : 'steel', noLedge: true })),
  ],
  winds: [],
  checkpoints: [{ pos: [...(p => [p[0], 9.8, p[1]])(P(340, 8.6))], r: 3, name: '牛奶池边' }],
  route: [
    { on: 'start' }, { on: 'step1' }, { on: 'gear1' }, { on: 'gear2' }, { on: 'rest1' }, { on: 'foam1' }, { on: 'cat1' }, { on: 'cat2' },
    { on: 'rest2' }, { on: 'deck', at: walk(350, 5.2) }, { on: 'deck', at: walk(38, 3.3) }, { on: 'deck', at: walk(49, 4.4) }, { on: 'grate' }, { on: 'pump1' }, { on: 'pump2' },
    { on: 'pod0' }, { on: 'inner1' }, { on: 'busblade' }, { on: 'rest3' }, { on: 'foam2' }, { on: 'gear3' },
    { on: 'gallery' }, { on: 'gallery', at: [3.0, 0] }, { on: 'dock' }, { on: 'ferris0' }, { on: 'last' },
  ],
  deco: [
    // 托架：每块平台都挂在罐身或立柱上
    strut(65, 6.6, 0.7, 2.7, -0.2), strut(195, 6, 4.5, 2.7, 2.6), strut(213, 6, 4.5, 2.7, 2.6), strut(250, 7.6, 7, 5.2, 5.6), strut(291, 7.6, 8.2, 5.2, 6.6), strut(243, 7, 3.3, 2.7, 1.8),
    strut(340, 7, 9.4, 5.2, 7.6), strut(228, 5.4, 14.2, 0.5, 12.6), strut(340, 6, 16.6, 0.5, 14.6), strut(0, 6, 16.6, 0.5, 14.6), strut(96, 7, 16.7, 0.5, 15.4), strut(97, 6.4, 20.4, 0.5, 18.8), strut(209, 7.2, 22.5, 0.5, 20.9),
    strut(107, 8.3, 1.7, 2.7, 0.6, 0.2), strut(151, 8.4, 2.8, 2.7, 1.4, 0.2), strut(41, 9.4, 19, 0.5, 17.6, 0.2),
    ...rail,
    // 辅罐接主罐的大管子，走在没人的角度
    { kind: 'pipe', pos: [11.8, 7.2, -10], to: [-7, 0, 1.6], r: 0.28 }, { kind: 'pipe', pos: [-11.8, 2.4, -4], to: [9.3, 0, -2], r: 0.28 },
    { kind: 'pipe', pos: [13.6, 21.8, 0.6], to: [0, 2.6, 0], r: 0.3 }, { kind: 'pipe', pos: [-13.6, 22.3, -11], to: [0, 2, 0], r: 0.3 },
    // 墙边大齿轮
    { kind: 'gear', pos: [12.4, 12.6, -13], rot: [0, 90, 0], r: 2.4 }, { kind: 'gear', pos: [12.4, 12.6, -8.9], rot: [0, 90, 0], r: 1.6 },
    { kind: 'gear', pos: [-12.4, 13.2, -1], rot: [0, 90, 0], r: 2.2 }, { kind: 'gear', pos: [-12.4, 13.2, -4.8], rot: [0, 90, 0], r: 1.5 },
    { kind: 'gear', pos: [-4, 6, -17], r: 2.0 }, { kind: 'gear', pos: [-0.6, 6.6, -17], r: 1.4 },
    // 告示
    { kind: 'sign', pos: [-3.6, 1.7, -3.9], text: '搅拌重地\n闲奶免进', w: 2.2, h: 1.3, style: 'warn' },
    { kind: 'sign', ...polar(359, 10.4, 11.5), rot: [0, 179, 0], text: '千万别按', w: 2.2, h: 0.9, style: 'neon' },
    { kind: 'sign', ...polar(38, 4.42, 11.1), rot: [0, 218, 0], text: '此路不通\n请下奶池', w: 1.0, h: 0.9, style: 'warn' },
    { kind: 'sign', ...polar(160, 10.6, 17.6), rot: [0, 340, 0], text: '请往里挤', w: 2.4, h: 1.0, style: 'warn' },
    { kind: 'sign', ...polar(192, 10.2, 6.6), rot: [0, 12, 0], text: '连续搅拌 9999 天\n无一奶幸免', w: 3.4, h: 1.4, style: 'info' },
    { kind: 'sign', ...polar(345, 9.8, 18.5), rot: [0, 165, 0], text: '本车无人售票', w: 2.2, h: 0.9, style: 'paper' },
    { kind: 'sign', ...polar(121, 11.0, 22.2), rot: [0, 301, 0], text: '避桨处\n限站一奶', w: 1.8, h: 1.0, style: 'info' },
    // 灯、风口、桶
    ...[[62, 11.5, 5.5], [143, 11, 8], [222, 11.3, 10], [300, 11.5, 12.6], [20, 11.8, 19.5], [110, 11.4, 23], [200, 9, 25]].map(([a, r, y]) => ({ kind: 'lamp', ...polar(a, r, y) })),
    { kind: 'vent', pos: [12.7, 10, -14.8], rot: [0, 90, 0] }, { kind: 'vent', pos: [-12.7, 9.6, -9], rot: [0, 90, 0] }, { kind: 'vent', pos: [5, 20, -17], rot: [0, 0, 0] },
    { kind: 'fan', pos: [-7.5, 13, -17], r: 1.5 }, { kind: 'fan', pos: [7.5, 13, -17], r: 1.5 },
    { kind: 'barrel', ...polar(190, 9.8, 4.7) }, { kind: 'barrel', ...polar(206, 9.8, 4.7) }, { kind: 'cone', ...polar(333, 9.5, 17) }, { kind: 'cone', pos: [3.5, 0, 3.5] }, { kind: 'cone', pos: [-3.5, 0, 3.5] },
    { kind: 'cable', pos: [13, 23, -16.8], to: [-13, 2, 9.8] }, { kind: 'cable', pos: [-13, 23, 3.6], to: [13, 2, -10.6] },
  ],
  hints: [
    { pos: [0, 1, 0], size: [8, 3, 8], text: '抬头看，你们就是下一批原料' },
    { ...polar(107, 8.3, 3.4), size: [4.6, 2.6, 4.6], text: '站着不动也算在上班' },
    { ...polar(218, 8.5, 6.2), size: [4, 2.8, 4], text: '弹的是你，飞的是四个' },
    { ...polar(340, 8.4, 10.8), size: [5.6, 2.4, 4], text: '写着别按，那肯定是好东西' },
    { pos: [0, 10.6, CZ], size: [9.5, 1.6, 9.5], text: '看脚下，桨可不看你' },
    { ...polar(121, 5.55, 13.1), size: [4.6, 2.2, 4.6], text: '上车不等人，但铁链等' },
    { ...polar(228, 5.4, 15.6), size: [4.6, 2.2, 4.8], text: '刚才抽你的那种桨，现在是公交' },
    { ...polar(345, 7.4, 18), size: [5.4, 2.4, 5.4], text: '一起弹是默契，分开弹是溜溜球' },
    { ...polar(97, 6.9, 21.8), size: [5, 2.4, 8.4], text: '跳早了挨打，跳晚了也挨打' },
    { ...polar(209, 8.5, 23.8), size: [4.8, 2.2, 4.6], text: '再转两圈你们就是黄油了' },
  ],
};
