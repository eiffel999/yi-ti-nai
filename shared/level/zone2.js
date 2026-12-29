// z2 灌装线（高 22）。start = z1 的出口。
// 下面所有 x,z 都以“竖井中心”为原点来写，cx()/P()/B() 会换算成本段局部坐标（局部 = 竖井坐标 - (6,-6)）。
// 路线：顺行传送带 → 逆行传送带 → 压盖机 → 存档 → 推杆（有护垫）→ 两台反着动的压盖机 → 歇脚 → 剔除口（逆行 + 两根推杆，没护栏）→ 侧移带 → 顶楼压盖机 → 出口。
// 掉落兜底：右侧 lowA/lowB（接前三分之一）、左侧 left（接中段）、废品回收台 scrap（接最后一段），都能走回路线。
import { plat, disc, box } from './helpers.js';

const OX = 6, OZ = -6, cx = ([x, y, z]) => [x - OX, y, z - OZ];
const P = (id, x, top, z, w, d, o) => plat(id, x - OX, top, z - OZ, w, d, o);
const B = (id, pos, size, o) => box(id, cx(pos), size, o);
const Cyl = (id, x, y0, y1, z, r, o = {}) => ({ id, type: 'cyl', pos: cx([x, (y0 + y1) / 2, z]), size: [r, y1 - y0], mat: 'steel', ...o });
const post = (id, x, z, y0, y1, s = 0.3, o = {}) => B(id, [x, (y0 + y1) / 2, z], [s, y1 - y0, s], { mat: 'steel', color: '#8c97a3', noLedge: true, ...o });
const D = (kind, pos, o = {}) => ({ kind, pos: cx(pos), ...o });

const BELT = { h: 0.45, mat: 'belt' }, RAIL = { mat: 'steel', color: '#c9d3dc', noLedge: true }, PAD = { mat: 'foam', color: '#ffd9e2', noLedge: true };
const DECK = { h: 0.3, mat: 'steel', color: '#aab7c4' }, RED = '#ff5a4d', TEAL = '#25b3a7', YEL = '#ffc531';

/** 压盖机：会升降的台面 + 跟着动的活塞杆 + 固定油缸。lo/hi 是台面最低/最高顶面，floor 是油缸落脚的高度 */
const press = (id, x, z, lo, hi, floor, w, m) => {
  const move = { to: [0, hi - lo, 0], ...m }, rod = hi - lo + 0.25;
  return [
    P(id, x, lo, z, w, w, { h: 0.5, mat: 'hazard', move }),
    { id: id + '_rod', type: 'cyl', pos: cx([x, lo - 0.5 - rod / 2, z]), size: [0.34, rod], mat: 'steel', move },
    Cyl(id + '_cyl', x, floor + 0.4, lo - 0.6, z, 0.62, { mat: 'paint', color: TEAL }),
    Cyl(id + '_base', x, floor, floor + 0.4, z, 1.1, { mat: 'paint', color: '#1b7f77' }),
  ];
};
/** 推杆：推头前脸停在 z0，往 dir(±1) 方向伸出 reach 米；推杆缩回去时藏在后面的箱体里 */
const pusher = (id, x, top, z0, dir, reach, m, knock = 7) => {
  const move = { to: [0, 0, dir * reach], ...m };
  return [
    B(id, [x, top + 0.62, z0 - dir * 0.3], [1.5, 1.1, 0.6], { mat: 'paint', color: RED, knock, noLedge: true, move }),
    B(id + '_arm', [x, top + 0.62, z0 - dir * (0.6 + reach / 2)], [0.45, 0.45, reach], { mat: 'steel', ghost: true, move }),
  ];
};
/** 一排玻璃瓶装奶 */
const bottles = (id, x, y, z, n, dx, dz) => Array.from({ length: n }, (_, i) => Cyl(id + i, x + dx * i, y, y + 0.9, z + dz * i, 0.26, { mat: 'milk' }));

// 中央灌装转盘：一圈奶瓶绕着大罐慢慢转（背景，偶尔有人掉上去会被带着兜圈）
const TX = -2.5, TZ = 1, carousel = Array.from({ length: 10 }, (_, i) => ({ id: 'bot' + i, type: 'cyl', pos: cx([TX, 5.2, TZ]), size: [0.36, 1.2], mat: 'milk', orbit: { radius: 3.15, speed: 14, phase: i / 10 } }));

export default {
  id: 'z2', name: '灌装线', subtitle: '流水的奶，铁打的甩锅', mood: 'factory', exit: cx([0, 22, 0]),
  solids: [
    P('start', 6, 0, -6, 8, 8, { h: 0.6, mat: 'steel' }),

    // ① 传送带亮相：顺着走，三面有护栏，尽头有挡板
    P('belt1', 14.2, 0.9, -6, 6, 3.2, { ...BELT, belt: [1.5, 0] }),
    B('belt1_r1', [14.2, 1.1, -7.68], [6, 1.3, 0.14], RAIL), B('belt1_r2', [12.6, 1.1, -4.32], [2.8, 1.3, 0.14], RAIL),
    B('belt1_end', [17.32, 1.1, -6], [0.22, 1.3, 3.2], PAD),
    P('pad1', 16.6, 2, -1, 3.4, 3.4, { h: 0.4, mat: 'steel' }),

    // ② 逆行传送带：不跑就倒退
    P('belt2', 16.6, 2.9, 5.3, 3.2, 6.2, { ...BELT, belt: [0, -2] }),
    B('belt2_r1', [18.28, 3.1, 5.3], [0.14, 1.3, 6.2], RAIL),

    // ③ 第一台压盖机：又慢又大，上下 2.7 米
    ...press('pressA', 11.9, 9.6, 3.6, 6.3, 0.2, 3.6, { period: 5, pause: 1.5, phase: 0 }),
    P('padB', 6.2, 7.2, 9.8, 4, 3.6, { h: 0.4, mat: 'steel' }),

    // 歇脚 + 存档
    P('restC', -0.4, 8.3, 9.1, 6.2, 5.4, { h: 0.5, mat: 'steel' }),
    B('restC_back', [-0.4, 8.6, 11.87], [6.2, 1.6, 0.14], { mat: 'hazard', noLedge: true }),

    // ④ 推杆亮相：把你往泡沫护垫上按，按不下去
    P('beltC', -8, 9.2, 7.4, 6.4, 3.2, { ...BELT, belt: [-1.4, 0] }),
    B('beltC_pad', [-6.7, 9.6, 5.67], [3.8, 1.7, 0.26], PAD), B('beltC_end', [-11.32, 9.4, 7.4], [0.22, 1.3, 3.2], PAD),
    ...pusher('push1', -6.7, 9.2, 9.4, -1, 1.9, { period: 1.8, pause: 1.3, phase: 0 }, 6),
    B('push1_box', [-6.7, 9.8, 11.0], [2.2, 1.7, 1.8], { mat: 'paint', color: TEAL }),
    P('padD', -10.2, 10.3, 2.9, 3.4, 3.4, { h: 0.4, mat: 'steel' }),

    // ⑤ 两台压盖机一上一下：分两拨站就等着被铁链教育
    ...press('pressB1', -10, -1.9, 11, 13.2, 6.8, 3.2, { period: 4.4, pause: 1.2, phase: 0 }),
    ...press('pressB2', -9.2, -6.7, 12.7, 15.1, 6.8, 3.2, { period: 4.4, pause: 1.2, phase: 0.5 }),
    P('restE', -7.6, 16, -13, 6, 5.4, { h: 0.5, mat: 'steel' }),
    B('restE_back', [-7.6, 16.3, -15.77], [6, 1.6, 0.14], { mat: 'hazard', noLedge: true }),

    // ⑥ 剔除口：传送带往回倒，两根推杆轮流把“不合格品”踢进下面的废品台
    P('beltF', -0.2, 16.9, -13.4, 6.4, 3.4, { ...BELT, belt: [-1.3, 0] }),
    P('capF', 4.0, 16.9, -13.3, 2.0, 3.4, { h: 0.4, mat: 'steel' }), // 带子尽头的喘气台：推杆够不着，过来的人先在这儿蹲好
    ...pusher('kick1', -1.3, 16.9, -15.25, 1, 2.8, { period: 1.5, pause: 1.9, phase: 0 }, 7),
    ...pusher('kick2', 1.6, 16.9, -15.25, 1, 2.8, { period: 1.5, pause: 1.9, phase: 0.5 }, 7),
    B('kick_box', [0.3, 17.5, -17.65], [6.2, 1.9, 3.4], { mat: 'paint', color: TEAL }),
    P('padG', 6.9, 18, -13.1, 3.3, 3.3, { h: 0.4, mat: 'steel' }),

    // ⑦ 侧移带：一直把你往外送
    P('beltH', 9, 19.1, -7.7, 3.6, 4.4, { ...BELT, belt: [1.8, 0] }),
    P('padI', 11.4, 20.2, -2.2, 3.4, 3.4, { h: 0.4, mat: 'steel' }),
    // ⑧ 顶楼压盖机：四个人挤一台
    ...press('pressD', 7.9, 2.9, 19.8, 21.7, 12.4, 3.2, { period: 4, pause: 1.3, phase: 0.2 }),

    // —— 兜底平台 ——
    P('lowA', 15.7, 0.2, 3.8, 6.6, 16, DECK), P('lowB', 6.65, 0.2, 10.5, 11.5, 2.6, DECK), P('lowC', 11.3, 0.1, -0.5, 2, 2.6, { ...DECK, h: 0.25 }), P('lowD', 11.4, -1.1, -5.4, 2.6, 5.4, DECK),
    P('left', -8.6, 6.8, -2.4, 6.8, 15.2, DECK), P('left2', -6.1, 6.4, 7.6, 5.2, 4.4, DECK), B('left_step', [-6.2, 7.2, 4.2], [1.9, 0.8, 1.8], { mat: 'crate' }),
    P('scrap', 5, 12.4, -8.75, 18, 13.7, DECK), P('scrap2', 9.6, 12.4, 1.65, 8.8, 7, DECK),
    B('scrap_foam', [1.15, 12.6, -7.6], [5.4, 0.4, 4.6], { mat: 'foam', color: '#fff3c9' }),
    B('scrap_r1', [5, 12.75, -15.67], [18, 1.3, 0.14], { mat: 'hazard', noLedge: true }), B('scrap_r2', [14.07, 12.75, -5.2], [0.14, 1.3, 20.7], { mat: 'hazard', noLedge: true }),
    B('back1', [-2.95, 13, -5.4], [1.9, 1.2, 1.9], { mat: 'crate' }), B('back2', [-3.0, 13.6, -8.0], [1.9, 2.4, 1.9], { mat: 'crate' }),
    // 废品台上的倒霉蛋
    B('scrap_g1', [6.6, 12.95, -8.6], [2, 1.1, 1.8], { mat: 'cardboard', rot: [0, 16, 0] }), B('scrap_g2', [11.2, 13.0, -7.4], [2.2, 1.2, 2.2], { mat: 'crate' }), B('scrap_g3', [11.1, 14.1, -7.5], [1.6, 1, 1.6], { mat: 'cardboard', rot: [0, -12, 0] }),
    B('left_g1', [-7.0, 7.4, -5.6], [1.8, 1.2, 1.8], { mat: 'cardboard', rot: [0, 10, 0] }), B('low_g1', [17.6, 0.75, 9.6], [2, 1.1, 2], { mat: 'crate' }), B('low_g2', [5.2, 0.7, 10.6], [1.8, 1, 1.6], { mat: 'cardboard' }),

    // —— 中央灌装塔：大奶罐 + 转盘，立管一直顶到出口平台 ——
    Cyl('filler', TX, 6.1, 13.6, TZ, 2.2, { mat: 'milk' }), Cyl('filler_band', TX, 8.6, 9.2, TZ, 2.32, { mat: 'paint', color: RED, noLedge: true }), Cyl('filler_band2', TX, 11.8, 12.2, TZ, 2.32, { mat: 'paint', color: TEAL, noLedge: true }),
    Cyl('filler_neck', TX, 4.6, 6.1, TZ, 1.3, { mat: 'steel' }), Cyl('filler_plate', TX, 4.3, 4.6, TZ, 3.7, { mat: 'steel', color: '#c9d3dc' }), Cyl('filler_foot', TX, 3.1, 4.3, TZ, 1.6, { mat: 'paint', color: TEAL }),
    Cyl('filler_pipe', TX, 13.6, 21, TZ, 0.5, { mat: 'pipe' }),
    ...carousel,

    // —— 墙边的真家伙：支撑梁、瓶架、奶罐 ——
    B('beam1', [20.45, -0.05, 2], [2.9, 0.3, 0.4], { mat: 'steel' }), B('beam2', [20.45, -0.05, 9.5], [2.9, 0.3, 0.4], { mat: 'steel' }),
    B('beam3', [20.1, 1.75, -1], [3.6, 0.3, 0.4], { mat: 'steel' }), B('beam0', [19.66, 0.6, -6], [4.4, 0.3, 0.4], { mat: 'steel' }), B('beam4', [17.95, 12.25, -8], [7.7, 0.3, 0.4], { mat: 'steel' }), B('beam5', [17.95, 12.25, 3], [7.7, 0.3, 0.4], { mat: 'steel' }),
    post('restC_p1', -3.2, 11.6, 0.4, 7.8), post('restC_p2', 2.4, 11.6, 0.4, 7.8),
    post('padD_p1', -11.6, 1.5, 6.8, 9.9), post('padD_p2', -11.6, 4.3, 6.8, 9.9),
    post('padG_p1', 8.3, -11.9, 12.4, 17.6, 0.35), post('padG_p2', 5.5, -11.9, 12.4, 17.6, 0.35), post('padG_p3', 8.3, -14.3, 12.4, 17.6, 0.35), post('padG_p4', 5.5, -14.3, 12.4, 17.6, 0.35), post('beltF_p1', -3, -14.7, 12.4, 16.45), post('beltF_p2', 3.4, -14.7, 12.4, 16.45),
    post('beltH_p1', 10.5, -9.6, 12.4, 18.65), post('beltH_p2', 10.5, -5.8, 12.4, 18.65), post('padI_p1', 12.8, -3.6, 12.4, 19.8), post('padI_p2', 12.8, -0.8, 12.4, 19.8),
    B('scrap_g4', [12.9, 13.0, -10.1], [1.4, 1.2, 1.4], { mat: 'crate' }),
    P('ledgeR', 19.65, 6, -10, 4.5, 5, { h: 0.3, mat: 'concrete' }), ...bottles('br', 18.4, 6, -11.6, 4, 0, 1), ...bottles('bs', 19.4, 6, -11.6, 4, 0, 1),
    P('ledgeK', -1, 8.4, -18.7, 9, 6.4, { h: 0.3, mat: 'concrete' }), ...bottles('bk', -4.6, 8.4, -17.4, 8, 1, 0), ...bottles('bm', -4.6, 8.4, -18.6, 8, 1, 0),
    B('ledgeK_g', [2.5, 8.95, -16.25], [1.4, 1.1, 1.4], { mat: 'crate', rot: [0, 9, 0] }),
  ],

  checkpoints: [{ pos: cx([-0.4, 8.3, 9.1]), r: 3.2, name: '灌装车间' }],

  route: [
    { on: 'start' }, { on: 'belt1' }, { on: 'pad1' }, { on: 'belt2', at: [0, -2.4] }, { on: 'belt2', at: [0, 2.3] }, { on: 'pressA' }, { on: 'padB' }, { on: 'restC' },
    { on: 'beltC' }, { on: 'padD' }, { on: 'pressB1' }, { on: 'pressB2' }, { on: 'restE' },
    { on: 'beltF', at: [-2.4, 0] }, { on: 'capF' }, { on: 'padG' }, { on: 'beltH' }, { on: 'padI' }, { on: 'pressD' },
  ],

  hints: [
    { pos: cx([14.2, 2.4, -6]), size: [6, 3, 3.4], text: '传送带：终于有人推着你上进了。' },
    { pos: cx([16.6, 4.4, 5.3]), size: [3.4, 3, 6.2], text: '反着走的。停下来就是退步。' },
    { pos: cx([15.6, 4.6, 8]), size: [5, 3.4, 3], text: '压盖机：等它下来，一起上，别抢。' },
    { pos: cx([-0.4, 9.8, 9.1]), size: [6.2, 3, 5.4], text: '存上了。前面会打人，先选个替死鬼。' },
    { pos: cx([-8, 10.7, 7.4]), size: [6.4, 3, 3.2], text: '推杆不认人。等它缩回去再过。' },
    { pos: cx([-10.2, 11.8, 2.9]), size: [3.4, 3, 3.4], text: '两台压盖机从不同步，跟你们一样。' },
    { pos: cx([-7.6, 17.5, -13]), size: [6, 3, 5.4], text: '前方剔除口。不合格的会被踢，说的就是你。' },
    { pos: cx([3, 13.6, -6]), size: [13, 3.4, 9], text: '废品台。上面有人就收链，没人就爬箱子。' },
    { pos: cx([9, 20.6, -7.7]), size: [3.6, 3, 5], text: '它想把你送走。别答应。' },
    { pos: cx([11.4, 21.7, -2.2]), size: [3.4, 3, 3.4], text: '最后一台，四个人挤挤，别放屁。' },
  ],

  deco: [
    // 传送带的腿
    D('conveyorLegs', [14.2, 0.45, -6], { h: 0.9, w: 4.6 }), D('conveyorLegs', [16.6, 2.45, 5.3], { h: 2.25, w: 4.8, rot: [0, 90, 0] }),
    D('pipe', [-10.6, 8.6, 8.8], { to: [0, -4, 13], r: 0.16 }), D('pipe', [-5.4, 8.6, 8.8], { to: [0, -4, 13], r: 0.16 }),
    // 牌子
    D('sign', [21.5, 4.6, -6], { rot: [0, -90, 0], text: '一号灌装线', w: 6, h: 1.4, style: 'neon' }),
    D('sign', [21.5, 6.4, 5], { rot: [0, -90, 0], text: '逆行 罚酒三杯', w: 4.6, h: 1.6, style: 'warn' }),
    D('sign', [11.9, 9.6, 21.5], { rot: [0, 180, 0], text: '压盖机 限乘 4 盒', w: 5, h: 1.6, style: 'info' }),
    D('sign', [-0.4, 12.4, 21.5], { rot: [0, 180, 0], text: '今日合格率 0.4%', w: 5.4, h: 1.8, style: 'neon' }),
    D('sign', [-8, 13, 21.5], { rot: [0, 180, 0], text: '当心推杆 它记仇', w: 5, h: 1.6, style: 'warn' }),
    D('sign', [-21.5, 14.6, -4], { rot: [0, 90, 0], text: '此起彼伏 请勿吵架', w: 5.4, h: 1.6, style: 'warn' }),
    D('sign', [0.3, 19.3, -17.6], { text: '不合格品 剔除口', w: 5.6, h: 1.2, style: 'neon' }),
    D('sign', [13.95, 14.6, -4.4], { rot: [0, -90, 0], text: '废品回收 欢迎回家', w: 4.6, h: 1.3, style: 'paper' }),
    D('sign', [21.5, 20.6, 0], { rot: [0, -90, 0], text: '上楼请排队 别挤奶', w: 5, h: 1.6, style: 'info' }),
    // 奶罐与管道
    D('tank', [-18.8, 2, 8], { r: 2.2, h: 9 }), D('tank', [-18.8, 2, 2.6], { r: 2.2, h: 9 }), D('tank', [-18.8, 4, -13], { r: 2.4, h: 11 }), D('tank', [18.4, 13.4, -17.4], { r: 2.4, h: 7 }), D('tank', [17.6, 10, 17.6], { r: 2.6, h: 9 }),
    D('pipe', [-16.6, 8, 8], { to: [12, 0.6, -5.6], r: 0.25 }), D('pipe', [-16.6, 10.4, 2.6], { to: [11.9, 0.4, -1.2], r: 0.3 }),
    D('pipe', [-21.2, 0, -8], { to: [0, 22, 0], r: 0.35 }), D('pipe', [-21.2, 0, -9.1], { to: [0, 22, 0], r: 0.25 }), D('pipe', [21.2, 0, 13.4], { to: [0, 22, 0], r: 0.35 }), D('pipe', [9, 0, 21.2], { to: [0, 22, 0], r: 0.3 }), D('pipe', [-13, 0, 21.2], { to: [0, 22, 0], r: 0.35 }), D('pipe', [11, 0, -21.2], { to: [0, 22, 0], r: 0.3 }),
    D('pipe', [-21, 16.5, 16], { to: [0, 0, -32], r: 0.3 }), D('pipe', [-16, 18.6, 21], { to: [32, 0, 0], r: 0.3 }),
    // 托住平台的斜撑（拉到墙上）
    D('pipe', [4.4, -0.1, 11.7], { to: [0, -3.4, 10], r: 0.14 }), D('pipe', [11.6, -0.1, 11.7], { to: [0, -3.4, 10], r: 0.14 }),
    D('pipe', [4.4, 6.8, 11.4], { to: [0, 2.6, 10.4], r: 0.14 }), D('pipe', [8, 6.8, 11.4], { to: [0, 2.6, 10.4], r: 0.14 }),
    D('pipe', [-3.2, 7.8, 11.6], { to: [0, 3, 10.2], r: 0.16 }), D('pipe', [2.4, 7.8, 11.6], { to: [0, 3, 10.2], r: 0.16 }),
    D('pipe', [-11.8, 6.6, 4.6], { to: [-10, -3, 0], r: 0.16 }), D('pipe', [-11.8, 6.6, -2], { to: [-10, -3, 0], r: 0.16 }), D('pipe', [-11.8, 6.6, -8.4], { to: [-10, -3, 0], r: 0.16 }),
    D('pipe', [-10.4, 15.6, -15.4], { to: [0, 3.4, -6.4], r: 0.16 }), D('pipe', [-4.8, 15.6, -15.4], { to: [0, 3.4, -6.4], r: 0.16 }), D('pipe', [2.8, 16.5, -19.9], { to: [0, 0, -2], r: 0.2 }), D('pipe', [-2.2, 16.5, -19.9], { to: [0, 0, -2], r: 0.2 }),
    // 灯、风口、齿轮
    D('lamp', [14.2, 5.6, -6]), D('lamp', [13, 7.6, 4.6]), D('lamp', [2.4, 8.3, 11.5], { rot: [0, 200, 0] }), D('lamp', [-11.6, 6.8, -9.6], { rot: [0, 45, 0] }), D('lamp', [-10.3, 16, -15.4], { rot: [0, 45, 0] }), D('lamp', [13.6, 12.4, -15.2], { rot: [0, -45, 0] }), D('lamp', [4, 16, -6]), D('lamp', [0.4, 21.4, -14]),
    D('vent', [21.4, 9.6, -12], { rot: [0, -90, 0] }), D('vent', [-21.4, 19.4, 6], { rot: [0, 90, 0] }), D('vent', [6, 16.4, 21.4], { rot: [0, 180, 0] }),
    D('gear', [21.3, 16.6, 6], { r: 1.6, rot: [0, -90, 0] }), D('gear', [21.3, 18.4, 8.3], { r: 1.1, rot: [0, -90, 0] }), D('gear', [-14, 11.2, -21.3], { r: 1.8 }), D('gear', [-11.4, 12.9, -21.3], { r: 1.2 }),
    // 杂物
    D('barrel', [18.2, 0.2, 1.2]), D('barrel', [17.4, 0.2, 0.6]), D('boxPile', [14.2, 0.2, 10.8], { n: 4 }), D('cone', [9.4, 0, -9.4]), D('cone', [2.6, 0, -9.4]), D('barrel', [2.8, 0, -2.6]),
    D('barrel', [-11.4, 6.8, -0.2]), D('boxPile', [-6.2, 6.8, 0.2], { n: 4 }), D('cone', [-5.8, 6.8, -8.2]), D('crateStack', [-3.0, 8.3, 11.2], { n: 2 }), D('barrel', [1.3, 8.3, 11.3]),
    D('boxPile', [11.4, 12.4, 3.6], { n: 5 }), D('barrel', [11.6, 12.4, -0.6]), D('barrel', [11.6, 12.4, 0.4]), D('barrel', [5.0, 12.4, -10.2]), D('crateStack', [-8.7, 16, -15.2], { n: 2 }), D('cone', [-5.2, 16, -15.2]),
  ],
};
