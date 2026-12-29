// z4 码垛仓：右货架上去，后墙过道横穿，左货架回来；中间是一座奶箱山，头顶是天车吊钩。
// 塌箱都坐在兜底木板上方，摔下去只丢一两步。
import { plat, box } from './helpers.js';
const CARD = { h: 1.1, mat: 'cardboard' };
/** 会塌的纸箱 */
const carton = (id, x, top, z, delay, respawn, o = {}) => plat(id, x, top, z, 2.7, 2.7, { ...CARD, crumble: { delay, respawn }, ...o });
/** 吊台：swing 平台，吊索由世界渲染按 arm 自动画 */
const hook = (id, x, top, z, w, d, axis, amp, period, phase, pivotY) => box(id, [x, top - 0.15, z], [w, 0.3, d], { mat: 'wood', swing: { axis, amp, period, phase, arm: pivotY - top + 0.15 } });
const RACK_Y = [1.2, 4.2, 7.2, 10.2, 13.2, 16.2, 19.2, 22.2]; // 背景货架层高 3 米，跳不上去，不会抄近路
const rack = (s, i) => [
  ...RACK_Y.map((y, k) => plat(`rack${i}_${k}`, 13.2 * s, y, 7, 2.4, 16, { h: 0.2, mat: 'paint', color: i ? '#ff9d3c' : '#3f7fd6', noLedge: true })),
  ...[-0.9, 4.4, 9.6, 14.9].map((z, k) => box(`post${i}_${k}`, [12.1 * s, 11, z], [0.22, 23, 0.22], { mat: 'paint', color: i ? '#ff9d3c' : '#3f7fd6', ghost: true })),
];
// 奶箱山：四层托盘
const mountain = [[0.2, 0, 5.4, 4.8, 4], [0, 3.1, 5.0, 4.5, -5], [0.3, 6.2, 5.2, 4.4, 3], [0.1, 9.3, 4.8, 4.2, -3]].flatMap(([x, y, w, d, a], k) => [
  plat('pal_' + k, x, y + 0.3, 8, w + 0.4, d + 0.4, { h: 0.3, mat: 'wood', rot: [0, a, 0], noLedge: true }),
  plat('mt_' + k, x, y + 3.1, 8, w, d, { h: 2.8, mat: 'cardboard', rot: [0, a, 0], noLedge: k < 3 })]);
const SC = [-5.2, 21.1, 13.6], SA = 4;                              // 摆箱最低点中心、绳长

export default {
  id: 'z4', name: '码垛仓', subtitle: '轻拿轻放，说的不是你', mood: 'warehouse', exit: [0, 24, 7],
  solids: [
    plat('start', 0, 0, 0, 8, 8, { h: 1, mat: 'concrete' }),
    // —— 一、右货架：塌箱亮相（箱子就坐在托盘上，塌了只掉一米）
    plat('pal1', 6.9, 0, 0.6, 3.9, 3.9, { h: 0.25, mat: 'wood' }),
    carton('c1', 6.9, 1.15, 0.6, 1.6, 3),
    plat('rk1', 9.3, 2.3, 5.3, 3.6, 3.4, { mat: 'wood', h: 0.35 }),
    carton('c2', 9.3, 3.45, 10.0, 1.6, 3.5),
    carton('c3', 8.1, 4.6, 14.4, 1.6, 3.5),
    plat('low1', 8.9, 0.3, 11.6, 5, 8, { mat: 'wood', h: 0.35 }),    // 兜底木板 + 回去的小台阶
    plat('low1s', 7.2, 1.35, 8.0, 1.5, 1.5, { mat: 'crate', h: 1.0 }),

    // —— 二、称重台：满两盒才发车；叉车把托盘顶上来就不下去了
    plat('rest1', 2.4, 5.6, 14.6, 5.6, 5, { mat: 'steel' }),
    plat('scale', 3.5, 5.72, 15.8, 2.4, 1.9, { h: 0.12, mat: 'hazard', plate: { need: 2, latch: true } }),
    plat('lift', -3.6, 3.4, 14.6, 3.2, 3.2, { mat: 'hazard', h: 0.35, drive: { plate: 'scale', to: [0, 3.4, 0], time: 2.4 } }),
    ...[-4.9, -2.3].map((x, i) => box('mast' + i, [x, 5, 16.6], [0.25, 7, 0.25], { mat: 'steel', ghost: true })),
    // —— 三、吊钩亮相（慢、小幅），左货架塌箱连跳
    hook('hk1', -8.4, 7.95, 13.4, 3.2, 3.0, 'x', 9, 5.2, 0, 15.2),
    plat('rk2', -9.5, 9.1, 8.0, 3.6, 3.6, { mat: 'wood', h: 0.35 }),
    carton('c4', -9.4, 10.25, 3.4, 1.7, 3.5),
    carton('c5', -8.7, 11.4, -1.1, 1.6, 3.5),
    plat('low2', -9.2, 6.6, 0.9, 4.6, 8.4, { mat: 'wood', h: 0.35 }),
    plat('low2s', -7.1, 7.85, 4.4, 1.5, 1.5, { mat: 'crate', h: 1.2 }),
    plat('rest2', -3.1, 12.55, -2.2, 5.8, 5.4, { mat: 'steel' }),     // 存档台
    // —— 四、摆渡车：踩着它来，松脚它就走，踩的人得追车
    plat('call', -1.5, 12.67, -3.6, 2.0, 1.8, { h: 0.12, mat: 'neon', color: '#ffb020', plate: { need: 2 } }),
    plat('ferry', 6.6, 15.4, -1.7, 3.6, 3.6, { h: 0.35, mat: 'hazard', drive: { plate: 'call', to: [-4.2, -2.75, 0], time: 2.2, back: 0.42 } }),
    plat('rk3', 10.1, 16.5, 3.1, 3.4, 3.6, { mat: 'wood', h: 0.35 }),
    // —— 五、天车双吊钩（一个左右晃一个前后晃），底下有夹层兜着
    hook('hk2', 8.0, 17.7, 8.7, 3.0, 3.0, 'z', 13, 4.6, 0, 23.1),
    hook('hk3', 3.6, 18.9, 13.3, 3.0, 2.8, 'x', 14, 4.2, 0.35, 23.1),
    plat('mez', 6.4, 14.6, 11.6, 9, 5.6, { mat: 'wood', h: 0.35 }),
    plat('mezs', 10.9, 15.6, 6.8, 1.6, 1.6, { mat: 'crate', h: 1.0 }),
    // —— 六、过梁：两头安全，中间有大木箱荡来荡去
    plat('beam', -3.25, 20.1, 13.6, 6.5, 2.0, { mat: 'steel', h: 0.4 }),
    box('swingbox', SC, [1.4, 1.4, 1.4], { mat: 'crate', knock: 8, noLedge: true, swing: { axis: 'x', amp: 48, period: 5, phase: 0, arm: SA } }),
    plat('net4', -4.7, 15.6, 13.6, 8.2, 6, { mat: 'rubber', h: 0.3 }),
    plat('net4s', 0.4, 16.8, 15.3, 1.6, 1.6, { mat: 'crate', h: 0.8 }),
    plat('net4t', 1.1, 17.95, 17.0, 1.8, 1.6, { mat: 'crate', h: 0.8 }),
    // —— 七、收尾：两箱连塌，不许回头
    // 每排两箱并列：两人一条道，别四个人挤一箱
    plat('beamend', -8.4, 20.1, 13.6, 3.8, 3.6, { mat: 'steel', h: 0.4 }),
    ...[['a', -9.7], ['b', -7.1]].flatMap(([k, x]) => [carton('c6' + k, x, 21.2, 9.1, 1.5, 3.5, { size: [2.5, 1.1, 2.7] }), carton('c7' + k, x, 22.3, 4.9, 1.4, 3.5, { size: [2.5, 1.1, 2.7] })]),
    plat('low4', -8.5, 18.0, 6.7, 6, 7.4, { mat: 'wood', h: 0.35 }),
    plat('low4s', -11.1, 19.1, 12.2, 1.6, 1.6, { mat: 'crate', h: 0.8 }),
    plat('last', -5.4, 23.2, -0.1, 4.4, 3.8, { mat: 'wood', h: 0.4 }),

    // —— 仓库结构：奶箱山、两排大货架、天车大梁、承重横梁
    ...mountain,
    plat('plank', 0.2, 12.2, 3.2, 2.2, 4.0, { h: 0.25, mat: 'wood' }),
    ...rack(1, 0), ...rack(-1, 1),
    box('girder0', [6.5, 23.3, 13.3], [11.4, 0.5, 0.6], { mat: 'hazard', noLedge: true }),
    box('girder1', [8.4, 23.3, 8.7], [7.6, 0.5, 0.6], { mat: 'hazard', noLedge: true }),
    box('floorA', [0, -0.75, 5.0], [28, 0.5, 0.6], { mat: 'paint', color: '#f2b632', noLedge: true }),
    box('floorB', [0, -0.75, 14.6], [28, 0.5, 0.6], { mat: 'paint', color: '#f2b632', noLedge: true }),
    box('floorC', [-9.2, -0.75, -2.9], [9.8, 0.5, 0.6], { mat: 'paint', color: '#f2b632', noLedge: true }),
    ...[[2.4, 5.1, 16.6], [-9.2, 6.25, -2.9], [9.3, -0.05, 14.6]].map(([x, t, z], i) => box('stay' + i, [x, (t - 0.5) / 2, z], [0.35, t + 0.5, 0.35], { mat: 'steel', noLedge: true })),
  ],
  winds: [],
  checkpoints: [{ pos: [-3.4, 12.55, -2.0], r: 3, name: '叫车点' }],
  route: [
    { on: 'start' }, { on: 'c1' }, { on: 'rk1' }, { on: 'c2' }, { on: 'c3' }, { on: 'rest1' }, { on: 'lift' }, { on: 'hk1' }, { on: 'rk2' },
    { on: 'c4' }, { on: 'c5' }, { on: 'rest2' }, { on: 'ferry', boost: true }, { on: 'rk3', skipCheck: true }, // 验收时踏板恒为踩下、摆渡车停在下面，这一步机器人测不到
    { on: 'hk2' }, { on: 'hk3' }, { on: 'beam' }, { on: 'beamend' }, { on: 'c6a' }, { on: 'c7a' }, { on: 'last' },
  ],
  deco: [
    // 货架上的货（隔层错开放，省 draw call 靠世界渲染合并）
    ...RACK_Y.slice(0, 7).flatMap((y, k) => [1, -1].flatMap((s, i) => [0, 1, 2].map(j => ({ kind: (k + j + i) % 3 === 0 ? 'crateStack' : 'boxPile', pos: [13.2 * s, y, 1.4 + j * 5.3 + (k % 2) * 0.8], rot: [0, (k * 37 + j * 53) % 20 - 10, 0], n: 2 + (k + j) % 3 })))),
    // 摆渡车导轨、叉车
    { kind: 'pipe', pos: [2.4, 12.0, -3.7], to: [4.2, 2.75, 0], r: 0.1 }, { kind: 'pipe', pos: [2.4, 12.0, 0.3], to: [4.2, 2.75, 0], r: 0.1 },
    { kind: 'pipe', pos: [6.6, 14.75, -3.7], to: [4.4, 1.0, 3.6], r: 0.1 },
    // 托架
    { kind: 'pipe', pos: [9.3, 1.95, 5.3], to: [2.8, -1.4, 0], r: 0.1 }, { kind: 'pipe', pos: [-9.5, 8.75, 8], to: [-2.6, -1.5, 0], r: 0.1 }, { kind: 'pipe', pos: [10.1, 16.15, 3.1], to: [2, -1.4, 0], r: 0.1 },
    { kind: 'pipe', pos: [-3.1, 12.0, -4.6], to: [-9, 1.0, 3.7], r: 0.12 }, { kind: 'pipe', pos: [-9.3, 17.65, 6.7], to: [-2.8, -1.4, 0], r: 0.1 }, { kind: 'pipe', pos: [6.4, 14.25, 14.2], to: [5.7, 1.0, 0.6], r: 0.1 },
    { kind: 'pipe', pos: [-5.4, 22.8, -0.1], to: [-6.7, -1.2, 0], r: 0.12 }, { kind: 'pipe', pos: [-8.6, 15.4, 14.6], to: [-3.5, 1, 0.3], r: 0.12 },
    { kind: 'cable', pos: [-12, 23, 14.9], to: [24, 0, 0] }, { kind: 'cable', pos: [12, 23, -0.9], to: [-24, 0, 0] },
    { kind: 'crane', pos: [4.5, 24, 13.3], scale: 0.8 }, { kind: 'hook', pos: [11, 23, 8.7], len: 2.5 }, { kind: 'hook', pos: [11, 23, 13.3], len: 4 },
    // 告示
    { kind: 'sign', pos: [3.7, 1.8, 3.8], rot: [0, 200, 0], text: '轻拿轻放\n（奶除外）', w: 2.2, h: 1.2, style: 'warn' },
    { kind: 'sign', pos: [3.5, 7.7, 17.2], rot: [0, 180, 0], text: '满两盒才起重', w: 2.6, h: 0.9, style: 'info' },
    { kind: 'sign', pos: [-1.5, 14.6, -5.0], text: '踩住叫车 松脚发车', w: 3.2, h: 0.9, style: 'neon' },
    { kind: 'sign', pos: [-1.0, 21.9, 14.9], rot: [0, 180, 0], text: '小心高空抛箱', w: 2.2, h: 0.9, style: 'warn' },
    { kind: 'sign', pos: [0.2, 7.7, 5.55], rot: [0, 180, 0], text: '本箱已超重', w: 2.4, h: 1.0, style: 'paper' },
    { kind: 'sign', pos: [-11.6, 13.6, 0], rot: [0, 90, 0], text: '堆高不得超过\n您的自尊', w: 2.6, h: 1.3, style: 'info' },
    { kind: 'sign', pos: [-11.6, 23.0, 7.2], rot: [0, 90, 0], text: '禁止回头', w: 2.2, h: 0.9, style: 'neon' },
    // 灯和杂物
    ...[[0, 11.4, 14.6], [7.5, 9.5, 5], [-6, 16, 4], [5, 21, 1], [-8, 23.6, 11.5], [-2, 9.5, 2]].map(p => ({ kind: 'lamp', pos: p })),
    { kind: 'cone', pos: [3.4, 0, -3.4] }, { kind: 'cone', pos: [-3.4, 0, -3.4] }, { kind: 'cone', pos: [-0.1, 5.6, 16.8] }, { kind: 'barrel', pos: [-5.5, 12.55, -4.5] }, { kind: 'barrel', pos: [10.6, 14.6, 14.0] },
    { kind: 'boxPile', pos: [3.4, 14.6, 9.6], n: 3 }, { kind: 'vent', pos: [-11.8, 3, -3], rot: [0, 90, 0] }, { kind: 'fan', pos: [0, 18, -6], r: 1.4 }, { kind: 'conveyorLegs', pos: [6.9, -0.4, 0.6], h: 1.6 },
  ],
  hints: [
    { pos: [0, 1, 0], size: [8, 3, 8], text: '这里只有两种箱子：塌了的，和马上塌的' },
    { pos: [6.9, 2, 0.6], size: [3.6, 2.4, 3.6], text: '别回味了，快跳' },
    { pos: [9.3, 3.3, 5.3], size: [3.6, 2.4, 3.6], text: '你一落地，后面三个就没了' },
    { pos: [2.4, 6.7, 14.6], size: [5.6, 2.6, 5], text: '两盒一起上秤，谁也别装轻' },
    { pos: [-3.6, 7.8, 14.6], size: [3.4, 2.4, 3.4], text: '吊钩会晃，队友更会晃' },
    { pos: [-3.1, 13.6, -2.2], size: [6, 2.6, 5.6], text: '踩着它来，松脚它走，猜猜谁没上车' },
    { pos: [10.1, 17.5, 3.1], size: [3.6, 2.4, 3.8], text: '一起跳，或者一起荡' },
    { pos: [-2, 21, 13.6], size: [4.2, 2.4, 2.4], text: '大箱子过路，麻烦让一让脸' },
    { pos: [-8.4, 21, 13.6], size: [3.8, 2.4, 3.6], text: '从这儿开始，谁停谁背锅' },
    { pos: [-5.4, 24.2, -0.1], size: [4.4, 2.4, 3.8], text: '闻到没？是屋顶和自由的味道' },
  ],
};
