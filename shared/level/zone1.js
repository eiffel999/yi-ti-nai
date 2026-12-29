// z1 冷库（高 18）。坐标原点 = 起点平台顶面中心，也是竖井中心。
// 路线：地面木箱 → 货架 → 集装箱（收链课）→ 冰面（滑一跤课）→ 冷风（蹲地课）→ 独木梁 → 冰罐 → 纸箱塔 → 出口。
// 俯视是一圈大弧：+z → -x → -z → +x → 回到 (6,18,-6)。二层钢平台（deck*）铺在后半程下面，专门接人。
import { plat, disc, box } from './helpers.js';

/* —— 本文件用的小零件 —— */
const post = (id, x, z, y0, y1, s = 0.3, o = {}) => box(id, [x, (y0 + y1) / 2, z], [s, y1 - y0, s], { mat: 'steel', color: '#7f93a8', noLedge: true, ...o });
const posts = (id, pts, y0, y1, s, o) => pts.map(([x, z], i) => post(id + i, x, z, y0, y1, s, o));
/** 货架：四根立柱 + 若干层板，tops 是各层顶面高度，up 是立柱高出最上层多少 */
const rack = (id, x, z, w, d, tops, o = {}) => {
  const hx = w / 2 + 0.1, hz = d / 2 - 0.2, y1 = tops[tops.length - 1] - 0.2 + (o.up ?? 0);
  return [
    ...tops.map((t, i) => plat(`${id}_b${i}`, x, t, z, w, d, { h: 0.2, mat: 'paint', color: o.board || '#ff8a3d' })),
    ...posts(id + '_p', [[x - hx, z - hz], [x + hx, z - hz], [x - hx, z + hz], [x + hx, z + hz]], 0, y1, 0.2, { mat: 'paint', color: '#2f6fb5' }),
  ];
};
/** 一摞箱子：从 y0 往上码，layers=[[宽,高,深,歪几度,材质,颜色]]，最上面一箱用 id 本名 */
const pile = (id, x, z, y0, layers) => { let y = y0; return layers.map(([w, h, d, ry = 0, mat = 'cardboard', color], i) => { const c = [x, y + h / 2, z]; y += h; return box(i === layers.length - 1 ? id : `${id}_${i}`, c, [w, h, d], { mat, rot: [0, ry, 0], ...(color ? { color } : {}) }); }); };

const ICE = { h: 0.35, mat: 'ice', ice: true };
const RAIL = { mat: 'glass', noLedge: true };

export default {
  id: 'z1', name: '冷库', subtitle: '零下十八度，心更凉', mood: 'cold', exit: [6, 18, -6],
  solids: [
    plat('start', 0, 0, 0, 8, 8, { h: 1, mat: 'concrete' }),

    // ① 跳：两摞箱子上货架
    box('crate1', [0, 0.5, 6.3], [3.4, 1, 3], { mat: 'crate' }),
    ...pile('crate2', -1.2, 10.2, 0, [[3.6, 1.05, 3.6, 0, 'crate'], [3.4, 1.05, 3.4, 0, 'crate']]),
    plat('shelfA', -7.2, 3.2, 11, 6.5, 4, { h: 0.3, mat: 'paint', color: '#ff8a3d' }),
    plat('shelfA_low', -7.2, 1.5, 11, 5.94, 3.8, { h: 0.2, mat: 'paint', color: '#ff8a3d' }),
    ...posts('shelfA_p', [[-10.3, 9.15], [-4.1, 9.15], [-10.3, 12.85], [-4.1, 12.85]], 0, 2.9, 0.24, { mat: 'paint', color: '#2f6fb5' }),
    box('shelfA_g1', [-8.6, 2.0, 11.6], [1.6, 1, 1.6], { mat: 'cardboard' }),
    box('shelfA_g2', [-6.2, 1.95, 11.4], [1.8, 0.9, 1.8], { mat: 'foam' }),
    box('shelfA_back', [-7.2, 3.75, 13.07], [6.5, 1.1, 0.14], { mat: 'paint', color: '#2f6fb5', noLedge: true }),

    // ② 收链：集装箱高 2.5 米，直接跳不上去；小垫箱一次只站得下一个人
    ...pile('stepbox', -9.5, 7.7, 0, [[1.7, 1.5, 1.7, 0, 'crate'], [1.5, 1.5, 1.5, 9, 'cardboard'], [1.4, 1.4, 1.4, 0, 'crate']]),
    box('contB_low', [-13.3, 1.4, 8.2], [5, 2.8, 5], { mat: 'paint', color: '#3fa7c9' }),
    box('contB', [-13.3, 4.25, 8.2], [5, 2.9, 5], { mat: 'paint', color: '#f2f6fa' }),

    // ③ 冰面：第一块有玻璃护栏，随便滑
    box('chest', [-14.2, 3.15, 1.9], [3.7, 6.3, 5.3], { mat: 'paint', color: '#dfeaf2' }),
    plat('iceA', -14.2, 6.7, 1.9, 4, 5.6, { ...ICE, h: 0.4 }),
    box('iceA_r1', [-16.27, 6.9, 1.9], [0.14, 1.2, 5.6], RAIL),
    box('iceA_r2', [-12.13, 6.9, 1.9], [0.14, 1.2, 5.6], RAIL),
    plat('padC', -13.8, 7.8, -4.1, 3.8, 3.6, { h: 0.4, mat: 'wood' }),
    ...rack('rackC', -13.8, -4.1, 3.4, 3.4, [2.6, 5.2], { up: 2.4 }),
    box('rackC_g1', [-13.9, 3.3, -4.3], [2.2, 1.4, 2], { mat: 'cardboard' }),
    box('rackC_g2', [-13.4, 5.8, -4.0], [1.8, 1.2, 1.8], { mat: 'foam' }),

    // 歇脚台 + 存档
    plat('restD', -10.5, 8.9, -10.2, 6, 5.6, { h: 0.5, mat: 'steel' }),
    ...posts('restD_p', [[-13.2, -12.7], [-7.8, -12.7], [-13.2, -7.7], [-7.8, -7.7]], 0, 8.4, 0.4),
    box('restD_back', [-10.5, 9.15, -13.07], [6, 1.5, 0.14], { mat: 'hazard', noLedge: true }),

    // ④ 冷风第一次亮相：风往护栏那边吹，吹不下去
    plat('windice1', -3.2, 9.6, -11.4, 6, 4, ICE),
    box('windice1_rail', [-3.2, 9.95, -9.33], [6, 1.5, 0.14], RAIL),
    box('blower1', [-3.2, 11.2, -16.6], [4.6, 2.8, 1.6], { mat: 'paint', color: '#dfeaf2' }),
    ...posts('windice1_p', [[-5.9, -13.1], [-0.5, -13.1], [-5.9, -9.7], [-0.5, -9.7]], 7.2, 9.25, 0.22),
    plat('padE', 2.6, 10.7, -12.2, 3.2, 3.6, { h: 0.4, mat: 'wood' }),
    ...posts('padE_p', [[1.2, -13.8], [4.0, -13.8], [1.2, -10.6], [4.0, -10.6]], 7.2, 10.3, 0.24),

    // ⑤ 冷风认真版：没有护栏。蹲下就吹不动
    plat('windice2', 8, 11.6, -11.6, 5.5, 3.6, ICE),
    box('blower2', [8, 13.2, -16.6], [4.6, 2.8, 1.6], { mat: 'paint', color: '#dfeaf2' }),
    ...posts('windice2_p', [[5.5, -13.1], [5.5, -10.1], [9.4, -13.1], [9.4, -10.1]], 7.2, 11.25, 0.22),
    ...pile('stackF', 13.8, -8.4, 8.4, [[3.7, 1.4, 3.7, 0, 'crate'], [3.5, 1.4, 3.5, 5, 'cardboard'], [3.6, 1.4, 3.6, 0, 'crate']]),

    // ⑥ 独木梁：四个人排队过，前面的一停后面全停
    plat('beam', 13.3, 13.5, -2.2, 1.25, 6.4, { h: 0.35, mat: 'hazard', rot: [0, -6, 0] }),
    post('beam_p0', 13.55, -4.6, 8.4, 13.15, 0.4), post('beam_p1', 13.07, 0, 8.4, 13.15, 0.4),

    // ⑦ 冰罐顶（圆冰面，没护栏）→ 纸箱塔 → 出口
    disc('iceC', 10.6, 14.5, 4.4, 2.4, ICE),
    { id: 'tankC', type: 'cyl', pos: [10.6, 11.775, 4.4], size: [2.1, 4.75], mat: 'paint', color: '#8fd3e8' },
    ...pile('padG', 4.4, 6.5, 9.4, [[3.7, 1.6, 3.7, 0, 'cardboard'], [3.4, 1.6, 3.4, -6, 'cardboard', '#d9a066'], [3.5, 1.5, 3.5, 4, 'foam'], [3.6, 1.5, 3.6, 0, 'cardboard']]),
    plat('padH', 2.3, 16.8, 1.6, 3, 3, { h: 0.45, mat: 'wood' }),
    post('padH_p0', 1.9, 2.8, 9.4, 16.35, 0.24), post('padH_p1', 3.5, 2.8, 9.4, 16.35, 0.24),

    // —— 二层钢平台：接住后半程掉下来的人，顺着能走回歇脚台 ——
    plat('deck1', 1.7, 7.2, -9.8, 16, 10.4, { h: 0.3, mat: 'steel', color: '#9fb3c6' }),
    plat('deck2', 13.9, 8.4, -4.6, 7.4, 12.8, { h: 0.3, mat: 'steel', color: '#9fb3c6' }),
    plat('deck3', 7.5, 9.4, 5.9, 12, 7.4, { h: 0.3, mat: 'steel', color: '#9fb3c6' }),
    box('back1', [-5.3, 7.75, -7.6], [1.7, 1.1, 1.7], { mat: 'crate' }),
    ...posts('deck1_p', [[-5.9, -5], [-5.9, -14.6], [4.9, -5], [1.7, -14.6], [9.3, -5], [9.3, -14.6]], 0, 6.9, 0.4),
    ...posts('deck2_p', [[17.2, -10.6], [17.2, 1.4], [10.6, -10.6], [10.6, 1.4]], 0, 8.1, 0.4),
    ...posts('deck3_p', [[1.9, 9.2], [13.1, 9.2], [13.1, 2.6], [5.2, 2.6]], 0, 9.1, 0.4),
    box('deck1_rail', [1.7, 7.5, -15.07], [16, 1.4, 0.14], { mat: 'hazard', noLedge: true }),
    box('deck2_rail', [17.67, 8.7, -4.6], [0.14, 1.4, 12.8], { mat: 'hazard', noLedge: true }),
    box('deck1_g1', [7.6, 7.75, -6.2], [1.8, 1.1, 1.8], { mat: 'cardboard', rot: [0, 12, 0] }),
    box('deck1_g2', [-0.4, 7.7, -6.0], [2.2, 1, 1.6], { mat: 'foam' }),
    box('deck2_g1', [15.9, 9.0, -0.4], [1.8, 1.2, 1.8], { mat: 'crate', rot: [0, -8, 0] }),
    box('deck3_g1', [7.6, 9.95, 8.4], [2, 1.1, 1.8], { mat: 'cardboard' }),

    // —— 一层：真冷库该有的货架和冻货，随便爬 ——
    ...rack('rackR', 9, 14.4, 8, 2.6, [1.2, 3.4, 5.6], { up: 0.9 }),
    box('rackR_g1', [6.7, 1.75, 14.4], [2, 1.1, 1.8], { mat: 'cardboard' }), box('rackR_g2', [10.8, 1.7, 14.4], [2.6, 1, 1.8], { mat: 'foam' }),
    box('rackR_g3', [8.2, 4.0, 14.4], [2.4, 1.2, 1.8], { mat: 'cardboard' }), box('rackR_g4', [11.6, 3.9, 14.4], [1.6, 1, 1.6], { mat: 'crate' }), box('rackR_g5', [6.9, 6.2, 14.4], [2.2, 1.2, 1.8], { mat: 'foam' }),
    box('rackR_step', [4.0, 0.6, 14.4], [1.6, 1.2, 1.8], { mat: 'crate' }),
    ...rack('rackS', 16.2, 7.6, 2.6, 7, [1.2, 3.4, 5.6], { up: 0.9 }),
    box('rackS_g1', [16.2, 1.8, 9.4], [1.8, 1.2, 2.2], { mat: 'cardboard' }), box('rackS_g2', [16.2, 3.95, 6], [1.8, 1.1, 2], { mat: 'foam' }), box('rackS_g3', [16.2, 6.2, 8.4], [1.8, 1.2, 2.6], { mat: 'cardboard' }),
    ...rack('rackT', 2.5, -16.6, 9, 2, [1.2, 3.4, 5.6], { up: 0.6 }),
    box('rackT_g1', [0.2, 1.8, -16.6], [2.4, 1.2, 1.5], { mat: 'cardboard' }), box('rackT_g2', [4.6, 3.95, -16.6], [2.6, 1.1, 1.5], { mat: 'foam' }), box('rackT_g3', [0.8, 3.9, -16.6], [1.6, 1, 1.5], { mat: 'cardboard' }),
    box('floor_g1', [-7.6, 0.6, 3.2], [2.4, 1.2, 2.4], { mat: 'crate', rot: [0, 14, 0] }), box('floor_g2', [-7.5, 1.7, 3.1], [1.8, 1, 1.8], { mat: 'cardboard', rot: [0, -8, 0] }),
    box('floor_g3', [-8.6, 0.5, -2.4], [3.4, 1, 1.7], { mat: 'paint', color: '#eef5fa' }), box('floor_g3_lid', [-8.6, 1.08, -2.4], [3.2, 0.16, 1.5], { mat: 'glass' }),
    box('floor_g4', [8.2, 0.55, -1.6], [2.2, 1.1, 2.2], { mat: 'foam', rot: [0, 20, 0] }), box('floor_g5', [13.4, 0.6, -3.4], [2.6, 1.2, 2.6], { mat: 'crate' }), box('floor_g6', [13.3, 1.75, -3.5], [2, 1.1, 2], { mat: 'cardboard', rot: [0, 10, 0] }),
    plat('floor_ice', 9.6, 0.12, 6, 5.4, 5, { h: 0.14, mat: 'ice', ice: true }),
  ],

  // 冰面上站着会被吹走，蹲下不动
  winds: [
    { pos: [-3.2, 11, -11.6], size: [6, 3, 8], force: [0, 0, 20], period: 5, phase: 0, duty: 0.3 },
    { pos: [8, 13, -11.6], size: [5.5, 3, 8], force: [0, 0, 18], period: 4.8, phase: 0.4, duty: 0.27 },
  ],
  checkpoints: [{ pos: [-10.5, 8.9, -10.2], r: 3.2, name: '冷库二层' }],

  route: [
    { on: 'start' }, { on: 'crate1' }, { on: 'crate2' }, { on: 'shelfA' }, { on: 'stepbox' }, { on: 'contB' },
    { on: 'iceA' }, { on: 'padC' }, { on: 'restD' }, { on: 'windice1' }, { on: 'padE' }, { on: 'windice2' },
    { on: 'stackF' }, { on: 'beam', at: [0, -2.7] }, { on: 'beam', at: [0, 2.7] }, { on: 'iceC' }, { on: 'padG' }, { on: 'padH' },
  ],

  hints: [
    { pos: [0, 1.5, 0], size: [8, 3, 8], text: '四盒奶一条链。谁先跑，谁挨骂。' },
    { pos: [-0.6, 2.6, 8.3], size: [5, 3.4, 7.4], text: '跳啊，等快递员来搬你吗？' },
    { pos: [-7.2, 4.8, 11], size: [6.5, 3.2, 4], text: '太高？先上一个，剩下的按住收链，薅上去。' },
    { pos: [-13.3, 7.2, 8.2], size: [5, 3, 5], text: '在上面的蹲住！站着只会一起下楼。' },
    { pos: [-14.2, 8.2, 1.9], size: [4, 3, 5.6], text: '冰面：你停了，鞋没停。' },
    { pos: [-10.5, 10.4, -10.2], size: [6, 3, 5.6], text: '存上了。歇会儿，互相甩个锅。' },
    { pos: [-3.2, 11.1, -11.4], size: [6, 3, 4], text: '来风就蹲。站着的都是风筝。' },
    { pos: [8, 13.1, -11.6], size: [5.5, 3, 3.6], text: '这次没栏杆了，蹲不蹲随你。' },
    { pos: [13.3, 15, -2.2], size: [3, 3, 6.6], text: '一个一个过，后面的别发癫。' },
    { pos: [2.3, 18.3, 1.6], size: [3, 3, 3], text: '上面就是灌装线，暖和，但是会打人。' },
  ],

  deco: [
    // 墙上的字
    { kind: 'fridgeDoor', pos: [0, 0, 21.6], rot: [0, 180, 0], scale: 1.2 },
    { kind: 'sign', pos: [0, 6.6, 21.5], rot: [0, 180, 0], text: '冷库重地 闲奶免进', w: 7, h: 1.4, style: 'neon' },
    { kind: 'sign', pos: [-7.2, 7.4, 21.5], rot: [0, 180, 0], text: '安全生产 0 天', w: 4.2, h: 1.6, style: 'info' },
    { kind: 'sign', pos: [-21.5, 8.6, 2], rot: [0, 90, 0], text: '小心地滑 已滑 4 盒', w: 4.6, h: 1.8, style: 'warn' },
    { kind: 'sign', pos: [-10.5, 11.6, -21.5], text: '休息区 禁止躺平', w: 4.4, h: 1.5, style: 'info' },
    { kind: 'sign', pos: [2.6, 14.4, -21.5], text: '风大 请抱紧室友', w: 5, h: 1.6, style: 'warn' },
    { kind: 'sign', pos: [21.5, 15.6, -2], rot: [0, -90, 0], text: '限行一盒', w: 3.4, h: 1.6, style: 'warn' },
    { kind: 'sign', pos: [21.5, 5, 7.6], rot: [0, -90, 0], text: '保质期内 请勿摆烂', w: 5, h: 1.6, style: 'paper' },
    // 靠墙大货架
    { kind: 'shelf', pos: [-20.4, 0, 6], rot: [0, 90, 0], w: 10, h: 7, d: 2 }, { kind: 'shelf', pos: [-20.4, 0, -8], rot: [0, 90, 0], w: 12, h: 9, d: 2 },
    { kind: 'shelf', pos: [-12, 0, -20.4], w: 12, h: 7, d: 2 }, { kind: 'shelf', pos: [13, 0, -20.4], w: 12, h: 9, d: 2 },
    { kind: 'shelf', pos: [20.4, 0, -8], rot: [0, 90, 0], w: 12, h: 7, d: 2 }, { kind: 'shelf', pos: [12, 0, 20.4], w: 13, h: 8, d: 2 }, { kind: 'shelf', pos: [-13, 0, 20.4], w: 12, h: 8, d: 2 },
    // 冷风机
    { kind: 'fan', pos: [-3.2, 11.2, -15.72], r: 1.15 }, { kind: 'fan', pos: [8, 13.2, -15.72], r: 1.15 },
    { kind: 'icicle', pos: [-3.2, 9.8, -16.2], n: 6 }, { kind: 'icicle', pos: [8, 11.8, -16.2], n: 6 },
    { kind: 'pipe', pos: [-3.2, 12.6, -16.8], to: [0, 5, -4.4], r: 0.22 }, { kind: 'pipe', pos: [8, 14.6, -16.8], to: [0, 3, -4.4], r: 0.22 },
    // 冰溜子挂在冰面和平台边沿下面
    { kind: 'icicle', pos: [-12.2, 6.3, 3.4], rot: [0, 90, 0], n: 5 }, { kind: 'icicle', pos: [-12.2, 6.3, 0.2], rot: [0, 90, 0], n: 5 },
    { kind: 'icicle', pos: [-3.2, 9.25, -9.6], n: 7 }, { kind: 'icicle', pos: [8, 11.25, -9.9], n: 6 }, { kind: 'icicle', pos: [10.6, 14.15, 2.2], n: 5 },
    { kind: 'icicle', pos: [1.7, 6.9, -4.7], n: 9 }, { kind: 'icicle', pos: [7, 9.1, 2.3], n: 8 },
    // 管道、风口
    { kind: 'pipe', pos: [-21.3, 0, 13], to: [0, 18, 0], r: 0.35 }, { kind: 'pipe', pos: [-21.3, 0, 14.2], to: [0, 18, 0], r: 0.25 },
    { kind: 'pipe', pos: [21.3, 0, 13], to: [0, 18, 0], r: 0.35 }, { kind: 'pipe', pos: [21.3, 12, 13], to: [0, 0, -30], r: 0.3 },
    { kind: 'pipe', pos: [-21.3, 13.5, 13], to: [0, 0, -30], r: 0.3 }, { kind: 'pipe', pos: [12.7, 11, 4.4], to: [8.6, 1, 0], r: 0.28 },
    { kind: 'vent', pos: [-21.4, 14.6, -4], rot: [0, 90, 0] }, { kind: 'vent', pos: [21.4, 14.6, 6], rot: [0, -90, 0] }, { kind: 'vent', pos: [-6, 14.4, 21.4], rot: [0, 180, 0] },
    // 灯
    { kind: 'lamp', pos: [-5.2, 0, 5.4], rot: [0, 90, 0] }, { kind: 'lamp', pos: [-15.5, 5.7, 10.4], rot: [0, 135, 0] }, { kind: 'lamp', pos: [-13.2, 8.9, -12.6], rot: [0, 45, 0] },
    { kind: 'lamp', pos: [5.5, 6.8, -9] }, { kind: 'lamp', pos: [13.9, 8, -4] }, { kind: 'lamp', pos: [8, 9, 6.5] },
    // 杂物
    { kind: 'barrel', pos: [-5.6, 0, -1.2] }, { kind: 'barrel', pos: [-6.2, 0, -0.2] }, { kind: 'barrel', pos: [6.4, 0, 1.6] },
    { kind: 'boxPile', pos: [-15.6, 0, 14.6], n: 7 }, { kind: 'boxPile', pos: [-15.6, 0, -15.4], n: 6 }, { kind: 'boxPile', pos: [15.6, 0, 14.8], n: 6 },
    { kind: 'crateStack', pos: [-17.6, 0, 11.6], n: 4 }, { kind: 'crateStack', pos: [15.4, 0, -15.2], n: 5 }, { kind: 'crateStack', pos: [6.4, 0, 18.2], n: 3 },
    { kind: 'cone', pos: [5.6, 0, 3.4] }, { kind: 'cone', pos: [5.4, 0, 8.4] }, { kind: 'cone', pos: [12.9, 0, 3.0] }, { kind: 'cone', pos: [16.6, 8.4, -10.4] },
    { kind: 'barrel', pos: [16.6, 8.4, 1] }, { kind: 'barrel', pos: [2.4, 9.4, 9.0] }, { kind: 'barrel', pos: [8.6, 7.2, -14.2] }, { kind: 'cone', pos: [-9, 8.9, -12.4] },
  ],
};
