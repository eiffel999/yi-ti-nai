// 全局常量：服务器、客户端、关卡校验共用。改手感只改这里。
export const TICK_RATE = 60;
export const DT = 1 / TICK_RATE;
export const MAX_PLAYERS = 4;

// 输入按键位
export const BTN = { JUMP: 1, ANCHOR: 2, REEL: 4, RESET: 8 };

export const C = {
  R: 0.42,            // 玩家胶囊半径
  H: 1.5,             // 玩家胶囊总高（pos 是脚底中心）
  MID: 0.72,          // 铁链拴在离脚底多高
  SPEED: 5.6,         // 跑速 m/s
  ACC_GROUND: 55, ACC_ICE: 7, ACC_AIR: 20, AIR_LATERAL: 2.2,
  GRAV: 24, FALL_MUL: 1.2, VMAX_FALL: 30,
  JUMP: 9.2,          // 跳高约 1.76 m
  COYOTE: 7, BUFFER: 8, // tick
  CHAIN: 5.0,         // 铁链长度（拴点到拴点）
  CHAIN_MIN: 1.45,    // 收链最短
  REEL_SPEED: 2.4, REEL_BACK: 4.0,
  W_GROUND: 0.4,      // 站着的人在铁链约束里的“轻重”（空中=1，蹲地=0）
  DRAG: 0.45,         // 每吊一个人，站着的人被拖动的速度系数
  BELT_GRIP: 0.2,     // 蹲在传送带上只会以带速的 20% 慢慢滑
  LEDGE: 0.5,         // 差这么多米以内自动“蹭”上平台边
  STUN: 22,
};

// 四种口味（槽位 0-3）。颜色供角色/界面共用。
export const FLAVORS = [
  { id: 'plain',  name: '老纯',   flavor: '纯牛奶', main: '#f4f7fb', accent: '#2f6fed' },
  { id: 'berry',  name: '莓完',   flavor: '草莓奶', main: '#ffb3c7', accent: '#e8336d' },
  { id: 'choco',  name: '巧大力', flavor: '巧克力奶', main: '#8a5a3c', accent: '#3d2115' },
  { id: 'matcha', name: '抹了茶', flavor: '抹茶奶', main: '#b9d79a', accent: '#3f7d3a' },
];
