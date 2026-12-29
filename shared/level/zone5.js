// z5 屋顶：风、招牌、冷却塔、日出。路线绕天台逆时针转一圈多，最后坐吊篮慢慢升到三轮车跟前。
// 起点在中间；东南→南→西→北→东→回到中间上空。所有高度都是“顶面高度”。
import { plat, disc, box } from './helpers.js';

const G = { ghost: true }; // 只看得见、不挡路
/** 大风扇外框（有碰撞，不在路线上），中间的扇叶由同位置的装饰 fan 负责。dir='x'|'z' 是风的轴向 */
const fanFrame = (id, x, y, z, r, dir) => {
  const w = r * 2 + 1.1, sz = (a, b, c) => dir === 'x' ? [a, b, c] : [c, b, a], off = (k) => dir === 'x' ? [x, y, z + k] : [x + k, y, z];
  return [
    box(id + '_t', [x, y + r + 0.35, z], sz(0.9, 0.4, w), { mat: 'hazard' }), box(id + '_b', [x, y - r - 0.35, z], sz(0.9, 0.4, w), { mat: 'hazard' }),
    box(id + '_l', off(-r - 0.35), sz(0.8, r * 2 + 0.3, 0.4), { mat: 'paint', color: '#f2b632' }), box(id + '_r', off(r + 0.35), sz(0.8, r * 2 + 0.3, 0.4), { mat: 'paint', color: '#f2b632' }),
  ];
};
/** 立柱：从 y0 撑到 y1，纯看 */
const post = (id, x, y0, y1, z, w = 0.35, o = {}) => box(id, [x, (y0 + y1) / 2, z], [w, y1 - y0, w], { mat: 'steel', ...G, ...o });
/** 招牌大字底座：上面能站人 */
const letter = (id, y, z, color) => plat(id, -12.2, y, z, 2, 2, { h: 1.7, mat: 'paint', color });

const F = 22, FX = -0.5, FZ = 2.6; // 终点平台：顶面高度、中心
const TX = 2.6, TZ = 5.1;          // 三轮车停的位置

export default {
  id: 'z5', name: '屋顶', subtitle: '风很大，脑子很轻', mood: 'dawn', exit: [FX, F, FZ],
  solids: [
    plat('start', 0, 0, 0, 8, 8, { h: 1, mat: 'concrete' }),
    // —— 1. 空调外机：热身
    plat('ac1', 6.9, 1.1, 0.6, 3.2, 3.2, { h: 1.3, mat: 'steel', rot: [0, 6, 0] }),
    plat('ac2', 8.8, 2.3, -4, 3.2, 3.4, { h: 1.3, mat: 'steel', rot: [0, -5, 0] }),
    // —— 2. 结霜的天台 + 一号风扇（往前吹，蹲地能扛住）
    plat('frost', 6, 3.4, -10, 8, 6, { h: 0.7, mat: 'ice', ice: true }),
    box('curbA', [2.2, 3.75, -8.1], [0.4, 0.7, 2.2], { mat: 'hazard' }), box('curbB', [2.2, 3.75, -12.5], [0.4, 0.7, 1], { mat: 'hazard' }),
    ...fanFrame('fan1', 11, 5.5, -10, 1.6, 'x'),
    // —— 3. 窄梁 ×2，中间有一阵一阵的侧风；下面的大风管接人
    plat('beamA', -1.6, 4.4, -10.5, 4.2, 1.1, { h: 0.4, mat: 'hazard' }),
    plat('beamB', -8.1, 5, -10.5, 4.2, 1.1, { h: 0.4, mat: 'hazard' }),
    plat('duct', -4.8, 2.7, -9, 10.4, 4, { h: 0.9, mat: 'pipe' }),
    ...fanFrame('fan2', -4.85, 6.4, -15.2, 1.6, 'z'),
    // —— 4. 歇脚台 → “退不退”三个大字（答案在上面的存档台）
    plat('rest1', -11, 6.1, -6, 5.4, 5.4, { h: 0.6, mat: 'wood' }),
    letter('zi1', 7.2, -0.4, '#ff5a5f'), letter('zi2', 8.2, 3.6, '#ffb400'), letter('zi3', 9.2, 7.6, '#ff5a5f'),
    plat('signBase', -11.8, 4.5, 3.4, 4.4, 11, { h: 0.5, mat: 'concrete' }),
    post('zp1', -12.2, 4.5, 5.6, -0.4, 0.5), post('zp2', -12.2, 4.5, 6.6, 3.6, 0.5), post('zp3', -12.2, 4.5, 7.6, 7.6, 0.5),
    // —— 5. 半山腰存档
    plat('rest2', -11.3, 10.2, 12.5, 5, 4.8, { h: 0.6, mat: 'wood' }),
    // —— 6. 冷却塔：上升气流，不蹲地就起飞
    disc('cool', -4.6, 11.3, 11.8, 3, { h: 4.6, mat: 'concrete' }),
    disc('coolRing', -4.6, 8.6, 11.8, 4, { h: 0.5, mat: 'steel' }),
    disc('coolGrill', -4.6, 11.32, 11.8, 2.2, { h: 0.05, mat: 'neon', color: '#8df0ff', ...G }),
    // —— 7. 水塔 + 转个不停的风向标（跳大绳）
    disc('water', 2.8, 14.6, 10.8, 3.4, { h: 0.5, mat: 'wood' }),
    disc('waterBody', 2.8, 14.1, 10.8, 3.36, { h: 3.4, // 和塔顶一样粗：被风托着时能贴着塔壁滑上去，不会卡在檐下
      mat: 'paint', color: '#5bb7e8' }),
    disc('vanePole', 2.8, 16.8, 10.8, 0.14, { h: 2.2, mat: 'steel' }),
    box('vane', [2.8, 15.05, 10.8], [3, 0.36, 0.36], { mat: 'hazard', spin: { axis: 'y', speed: 70 }, knock: 6, noLedge: true }),
    box('vaneTop', [2.8, 16.9, 10.8], [1.8, 0.5, 0.12], { mat: 'gold', spin: { axis: 'y', speed: 70 }, ...G }),
    // —— 8. 顺风大跳
    plat('tail', 11.8, 14.9, 8.8, 3.6, 3.6, { h: 0.5, mat: 'foam', color: '#ffd9a0' }),
    // —— 9. 高处窄梁 + 侧风；下面检修平台接人
    plat('beamC', 12, 16, 2.6, 1.1, 4.6, { h: 0.4, mat: 'hazard' }),
    plat('service', 11.2, 13.4, 1, 5, 8.4, { h: 0.5, mat: 'steel' }),
    ...fanFrame('fan4', 16.6, 18.2, -0.6, 1.4, 'x'),
    plat('rest3', 11.6, 17, -3.6, 4, 3.8, { h: 0.6, mat: 'wood' }),
    // —— 10. 慢下来：吊篮日出观光，然后走到三轮车旁边
    plat('gondola', 6, 17.2, -5.2, 4, 4, { h: 0.3, mat: 'paint', color: '#ff8f6b', move: { to: [0, 3, 0], period: 9, pause: 2.5 } }),
    plat('awning', 5.4, 15.3, -5.4, 6.2, 5, { h: 0.3, mat: 'foam', color: '#ffb3c7' }),
    plat('last', 0.8, 21.1, -5.6, 3.6, 3.4, { h: 0.5, mat: 'crate' }),
    plat('finish', FX, F, FZ, 12, 10, { h: 0.6, mat: 'concrete' }),
    disc('mat', FX, F + 0.02, FZ, 2.2, { h: 0.04, mat: 'paint', color: '#ff5a5f', ...G }),

    // —— 送奶三轮车（车厢能站人，其余只看）
    box('cargo', [TX + 0.7, F + 1.2, TZ], [2.3, 1.3, 1.6], { mat: 'milk' }),
    box('cargoStripe', [TX + 0.7, F + 1.2, TZ], [2.34, 0.36, 1.64], { mat: 'paint', color: '#2f6fed', ...G }),
    box('trikeBed', [TX + 0.4, F + 0.5, TZ], [3, 0.14, 1.3], { mat: 'steel', ...G }),
    box('trikeFrame', [TX - 1.4, F + 0.75, TZ], [1.9, 0.14, 0.14], { mat: 'paint', color: '#2f6fed', rot: [0, 0, -12], ...G }),
    box('trikeFork', [TX - 2.25, F + 0.95, TZ], [0.14, 1.3, 0.14], { mat: 'paint', color: '#2f6fed', rot: [0, 0, -14], ...G }),
    box('trikeBar', [TX - 2.05, F + 1.6, TZ], [0.14, 0.14, 1.1], { mat: 'rubber', ...G }),
    box('trikeSeat', [TX - 0.95, F + 1.2, TZ], [0.6, 0.16, 0.42], { mat: 'rubber', ...G }), post('trikeSeatPost', TX - 0.95, F + 0.65, F + 1.15, TZ, 0.1),
    ...[[TX - 2.4, 0], [TX + 0.9, 0.86], [TX + 0.9, -0.86]].flatMap(([x, dz], i) => [
      { id: 'wheel' + i, type: 'cyl', pos: [x, F + 0.46, TZ + dz], size: [0.46, 0.16], rot: [90, 0, 0], mat: 'rubber', ...G },
      { id: 'wheelCap' + i, type: 'cyl', pos: [x, F + 0.46, TZ + dz], size: [0.2, 0.2], rot: [90, 0, 0], mat: 'gold', ...G }]),
    // 车厢顶上早就坐好的一排“前辈”空奶盒
    ...[-0.6, 0, 0.6].map((d, i) => box('elder' + i, [TX + 0.7 + d, F + 2.15, TZ - 0.2], [0.42, 0.6, 0.42], { mat: 'milk', color: ['#ffb3c7', '#b9d79a', '#8a5a3c'][i], rot: [0, 12 * (i - 1), 0], ...G })),

    // —— 支撑结构（只看）
    post('pF1', 9, -3, 2.7, -12.4), post('pF2', 3, -3, 2.7, -12.4), post('pR1', -13, 0, 5.5, -8), post('pR2', -13, 0, 5.5, -4),
    post('pR3', -13.2, 0, 9.6, 14.4), post('pR4', -9.4, 0, 9.6, 14.4),
    ...[[1, 9], [4.6, 9], [1, 12.6], [4.6, 12.6]].map(([x, z], i) => post('wt' + i, x, 4, 11, z, 0.3, { mat: 'wood' })),
    post('ropeA', 4.2, 17.4, 25.5, -7, 0.07, { mat: 'rubber' }), post('ropeB', 7.8, 17.4, 25.5, -7, 0.07, { mat: 'rubber' }),
    box('davit', [6, 25.5, -7.2], [5, 0.3, 0.3], { mat: 'hazard', ...G }),
    ...[-6.2, 5.2].flatMap((x, i) => [box('rail' + i, [x, F + 0.95, 2.6], [0.1, 0.1, 9.6], { mat: 'steel', ...G }), box('railb' + i, [x, F + 0.5, 2.6], [0.08, 0.08, 9.6], { mat: 'steel', ...G })]),
  ],
  winds: [
    { pos: [6, 5, -10], size: [8, 3.4, 6], force: [-20, 0, 0], period: 5, phase: 0, duty: 0.32 },         // 一号：推着你在冰上跑
    { pos: [-4.85, 6.4, -10.5], size: [4.8, 4, 7], force: [0, 0, 13], period: 4.4, phase: 0.3, duty: 0.42 }, // 二号：窄梁侧风，把你吹到风管上
    { pos: [-12.2, 9.8, 3.6], size: [4, 6.4, 11], force: [0, 0, -28], period: 5.5, phase: 0.1, duty: 0.4 }, // 招牌顶风：等它喘口气
    { pos: [-3.8, 13.7, 11.8], size: [7.4, 5.4, 6], force: [0, 32, 0], period: 6, phase: 0, duty: 0.6 },   // 冷却塔：直接起飞
    { pos: [7.6, 16.6, 10], size: [5.2, 4.6, 7], force: [15, 0, 0], period: 5, phase: 0.2, duty: 0.65 },     // 顺风大跳
    { pos: [12, 18, 0], size: [5, 4.4, 6], force: [-13, 0, 0], period: 4.4, phase: 0, duty: 0.4 },          // 高处侧风
  ],
  checkpoints: [{ pos: [-11.3, 10.2, 12.5], r: 2.6, name: '不退款平台' }],
  route: [
    { on: 'start' }, { on: 'ac1' }, { on: 'ac2' }, { on: 'frost' }, { on: 'beamA' }, { on: 'beamB' }, { on: 'rest1' },
    { on: 'zi1' }, { on: 'zi2' }, { on: 'zi3' }, { on: 'rest2' }, { on: 'cool', boost: true }, { on: 'water', boost: true },
    { on: 'tail' }, { on: 'beamC' }, { on: 'rest3' }, { on: 'gondola' }, { on: 'last' }, { on: 'finish' },
  ],
  hints: [
    { pos: [0, 1.5, 0], size: [8, 3, 8], text: '到屋顶了。风有点大，发型先放弃吧' },
    { pos: [6, 5, -10], size: [8, 3.2, 6], text: '地上结霜，风还推你。蹲下！蹲下就是一块砖' },
    { pos: [-1.6, 5.8, -10.5], size: [4.2, 2.8, 2], text: '等风停了再跳。它也要喘气' },
    { pos: [-12.2, 8.6, 1.6], size: [3, 3.6, 7], text: '“退不退”？都爬到这了还问' },
    { pos: [-4.6, 13.4, 11.8], size: [6, 4.2, 6], text: '三个人飞，一个人蹲：恭喜，你在放风筝' },
    { pos: [2.8, 16, 10.8], size: [6.8, 2.8, 6.8], text: '风向标不长眼。预备——跳大绳！' },
    { pos: [11.6, 18.4, -3.6], size: [4, 2.8, 3.8], text: '人齐了再上吊篮。没齐也行，挂着看日出' },
    { pos: [6, 19.4, -5.2], size: [4, 5.6, 4], text: '慢一点。这段是送你们的' },
    { pos: [FX, F + 1.5, FZ], size: [12, 3, 10], text: '谁把三轮车骑上来的？？' },
  ],
  finish: { pos: [FX, F + 2.5, FZ], size: [12, 5.6, 10] },
  deco: [
    // 起点
    { kind: 'vent', pos: [-3, 0, 3], scale: 1 }, { kind: 'cone', pos: [3.4, 0, -3.4] }, { kind: 'cone', pos: [3.5, 0, 3.4] },
    { kind: 'sign', pos: [-3.4, 1.4, -3.4], rot: [0, 45, 0], text: '天台重地 奶盒免进', w: 2, h: 1, style: 'warn' },
    { kind: 'lamp', pos: [-3.6, 0, 0] }, { kind: 'pipe', pos: [-3.7, 0.2, -3.2], to: [0, 0, 5.6], r: 0.14 },
    { kind: 'sign', pos: [9.9, 2.9, 0.6], rot: [0, -90, 0], text: '上去就是自由', w: 2.2, h: 0.8, style: 'paper' },
    // 霜台
    { kind: 'fan', pos: [11, 5.5, -10], rot: [0, -90, 0], r: 1.5 }, { kind: 'fan', pos: [-4.85, 6.4, -15.2], r: 1.5 }, { kind: 'fan', pos: [16.6, 18.2, -0.6], rot: [0, -90, 0], r: 1.3 }, { kind: 'icicle', pos: [4, 2.7, -7], n: 7 }, { kind: 'icicle', pos: [8, 2.7, -7], n: 6 },
    { kind: 'sign', pos: [6, 5.4, -13.4], rot: [0, 0, 0], text: '地滑 风大 命硬', w: 3, h: 1, style: 'warn' },
    { kind: 'antenna', pos: [9.4, 3.4, -13.6] },
    // 窄梁
    { kind: 'cable', pos: [2, 8, -14.4], to: [-11.6, 1, 0] }, { kind: 'pipe', pos: [-9, 1.8, -12], to: [9.4, 0, 0], r: 0.3 },
    { kind: 'sign', pos: [-4.4, 3.2, -6.9], rot: [0, 0, 0], text: '接人专用风管', w: 2.4, h: 0.7, style: 'info' },
    // 歇脚台 1
    { kind: 'crateStack', pos: [-13, 6.1, -8], n: 3 }, { kind: 'lamp', pos: [-13.2, 6.1, -3.8] }, { kind: 'boxPile', pos: [-13, 6.1, -5.8], n: 3 },
    // 招牌：“退不退”正着倒着都通；朝里一面、朝来路一面各贴一次。背后一块大广告牌
    ...[['退', 6.4, -0.4], ['不', 7.4, 3.6], ['退', 8.4, 7.6]].flatMap(([c, y, z]) => [
      { kind: 'sign', pos: [-11.14, y, z], rot: [0, 90, 0], text: c, w: 1.7, h: 1.5, style: 'neon' }, { kind: 'sign', pos: [-12.2, y, z - 1.06], rot: [0, 180, 0], text: c, w: 1.7, h: 1.5, style: 'neon' }]),
    { kind: 'billboard', pos: [-15.4, 11.4, 2.4], rot: [0, 90, 0], text: '本厂牛奶 会自己上门', w: 9, h: 4.4 },
    { kind: 'fan', pos: [-15, 10.6, 11.2], rot: [0, 165, 0], r: 1.1 },
    // 存档台
    { kind: 'sign', pos: [-13.6, 11.5, 13], rot: [0, 90, 0], text: '答案：不退', w: 2.2, h: 0.8, style: 'paper' },
    { kind: 'barrel', pos: [-13.2, 10.2, 14.3] }, { kind: 'barrel', pos: [-12.2, 10.2, 14.4] }, { kind: 'lamp', pos: [-9.2, 10.2, 14.5] },
    // 冷却塔 / 水塔
    { kind: 'sign', pos: [-4.6, 9.8, 8.7], rot: [0, 180, 0], text: '小心上头', w: 2, h: 0.8, style: 'warn' },
    { kind: 'tank', pos: [-0.8, 8, 15.4], r: 1.1, h: 3.4 }, { kind: 'pipe', pos: [-1.8, 9.2, 13], to: [2, 2.6, -1], r: 0.2 },
    { kind: 'fan', pos: [-1.6, 17.4, 15.6], rot: [0, 108, 0], r: 1.5 },
    { kind: 'sign', pos: [2.8, 12.6, 7.8], rot: [0, 180, 0], text: '饮用水（不是奶）', w: 3, h: 0.9, style: 'info' },
    { kind: 'cable', pos: [2.8, 17, 10.8], to: [8.4, 1.4, 1] }, { kind: 'antenna', pos: [13.2, 14.9, 10.2] },
    { kind: 'sign', pos: [14, 16.4, 8.8], rot: [0, -90, 0], text: '顺风 冲！', w: 2, h: 0.9, style: 'neon' },
    // 高处窄梁一带
    { kind: 'vent', pos: [9.6, 13.4, 4] }, { kind: 'crateStack', pos: [13, 13.4, -2.4], n: 2 }, { kind: 'cone', pos: [9.2, 13.4, -2.6] },
    { kind: 'billboard', pos: [17.4, 21.6, -5.4], rot: [0, -90, 0], text: '明早七点 准时送达', w: 7, h: 3 },
    { kind: 'lamp', pos: [13.2, 17, -5.2] }, { kind: 'cone', pos: [13.2, 17, -2.1] },
    { kind: 'waterTower', pos: [-14, 15, -10], scale: 1 }, { kind: 'crane', pos: [15, 14, 15], rot: [0, 200, 0], scale: 0.8 },
    // 日出 + 终点
    { kind: 'cloud', pos: [15, 20, -15], scale: 1.6 }, { kind: 'cloud', pos: [-14, 19.5, -14], scale: 1.3 }, { kind: 'cloud', pos: [-15, 24, 8], scale: 1.8 },
    { kind: 'cloud', pos: [14, 25, 6], scale: 1.4 }, { kind: 'cloud', pos: [2, 26, -16], scale: 2 }, { kind: 'cloud', pos: [-3, 24.5, 16], scale: 1.5 },
    { kind: 'sign', pos: [TX + 0.7, F + 1.2, TZ - 0.9], rot: [0, 180, 0], text: '鲜奶到家', w: 1.8, h: 0.6, style: 'info' },
    { kind: 'sign', pos: [-4.6, F + 1.5, 6.8], rot: [0, 160, 0], text: '本车限载四盒', w: 2.4, h: 1, style: 'warn' },
    { kind: 'antenna', pos: [-5.8, F, 7] }, { kind: 'lamp', pos: [5, F, -1.9] }, { kind: 'lamp', pos: [-6, F, -1.9] },
    { kind: 'boxPile', pos: [5, F, 7], n: 4 }, { kind: 'cone', pos: [0.2, F, 6.6] }, { kind: 'cone', pos: [-0.8, F, 6.8] }, { kind: 'crateStack', pos: [-5.6, F, 4.6], n: 2 },
    { kind: 'cable', pos: [-6, F + 3.4, -1.9], to: [11, 0, 0] },
  ],
};
