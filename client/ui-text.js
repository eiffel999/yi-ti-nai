// 界面文案：操作说明、摔落嘲讽、通关称号。改词只改这里。

export const EMOTES = [
  { id: 1, label: '笑死' },
  { id: 2, label: '撅一个' },
  { id: 3, label: '装死' },
  { id: 4, label: '你过来' },
];

// [项目, 键鼠, 手柄]；方括号里的画成键帽
export const CONTROLS = [
  ['走', '[W][A][S][D]', '左摇杆'],
  ['看', '鼠标', '右摇杆'],
  ['跳', '[空格]', '[A]'],
  ['蹲地赖着', '[C] 或 [Shift]', '[B] [LT]'],
  ['收链拉人', '[E] 或 鼠标左键', '[X] [RT]'],
  ['发表情', '[1][2][3][4]', '十字键'],
  ['聊天', '[回车]', ''],
  ['全队回存档点', '按住 [R]', '按住 [Y]'],
  ['歇一口', '[Esc]', '[Start]'],
];
export const CONTROLS_NOTE = '按住 C 或 Shift 蹲稳。Ctrl + W 会关闭标签页，误触时点「取消」。';
export const ALLERGEN = '致敏提示：本品含有队友，可能引起强烈不适。';

export const NAMES = ['隔壁老奶', '全脂战士', '脱脂青年', '临期特价', '常温保存', '摇匀再喝', '开盖没中', '买一送一'];

// 按摔落高度分五档：<5、<12、<25、<50、更高
export const TAUNTS = [
  [5, ['小场面，就当热身', '这也能滑？地都替你尴尬', '台阶先动的手', '摔得不高，丢人不低', '就这点高度，奶都懒得洒', '脚：这活我不干了', '轻轻一摔，全队都看见了']],
  [12, ['白干，恭喜', '谁先滑的？自己举手', '刚才那一步，叫自信', '链子没断，友情快了', '一个人失误，四个人旅游', '你不是掉下来，是想它了', '质量问题，建议退货', '跳之前是不是说了“看我的”']],
  [25, ['白干', '刚爬过的路，再爬一遍更熟', '这一层你们办月卡了？', '重力：又见面了', '摇匀了，可以喝了', '一失足，成了一提奶昔', '要不坐电梯？哦，没有', '从哪来的，回哪去了']],
  [50, ['掉的时间够发条朋友圈', '这一摔，够写八百字检讨', '上来十分钟，下去两秒钟', '包装完好，心态漏了', '刚才谁说“稳的”，请奶茶', '别看我，我只是个计数器', '建议先吵完再爬', '楼下的平台：回来啦？']],
  [Infinity, ['恭喜，喜提返厂', '这不叫摔，这叫航线', '退货直达，全程包邮', '高度清零，友情待定', '一条龙服务，直达楼底', '存档点看了都想报警', '今晚就到这？不，再来', '掉了这么久，风景看全了吧']],
];

// 通关称号。val 越大越配；why 用这个人自己的数据说话
const s = v => Math.round(v || 0);
export const AWARDS = [
  { t: '最重的拖油瓶', k: 'hangSec', hi: 1, min: 8, why: p => `吊在别人身上 ${s(p.hangSec)} 秒，一声谢谢没说` },
  { t: '赖着不走奖', k: 'anchorSec', hi: 1, min: 8, why: p => `蹲地上赖了 ${s(p.anchorSec)} 秒，地都捂热了` },
  { t: '人形起重机', k: 'reelCount', hi: 1, min: 5, why: p => `收链 ${s(p.reelCount)} 次，建议考个吊车证` },
  { t: '自由落体冠军', k: 'falls', hi: 1, min: 2, why: p => `摔了 ${s(p.falls)} 次，重力亲自颁奖` },
  { t: '弹簧成精', k: 'jumps', hi: 1, min: 40, why: p => `跳了 ${s(p.jumps)} 下，路是走的不是蹦的` },
  { t: '稳如老奶', k: 'falls', hi: 0, min: 0, why: p => p.falls ? `全程只摔 ${s(p.falls)} 次，腿是焊上去的` : '一次没摔，腿是焊上去的' },
  { t: '人形秤砣', k: 'jumps', hi: 0, min: 0, why: p => `只跳了 ${s(p.jumps)} 下，剩下全靠队友搬` },
  { t: '一毛不拔奖', k: 'reelCount', hi: 0, min: 0, why: p => p.reelCount ? `就收了 ${s(p.reelCount)} 次链，拉人是不可能拉人的` : '一次链没收，拉人是不可能拉人的' },
  { t: '脚底抹油奖', k: 'anchorSec', hi: 0, min: 0, why: p => `只蹲过 ${s(p.anchorSec)} 秒，让你稳住你偏不` },
  { t: '从不求人奖', k: 'hangSec', hi: 0, min: 0, why: p => `只吊过 ${s(p.hangSec)} 秒，自己的命自己拎` },
];

/** 给每人发一个不重样的称号：看谁的哪项数据最突出 */
export function giveAwards(players) {
  if (players.length === 1) return [{ t: '孤品', why: `一个人凑不成一提，摔了 ${s(players[0].falls)} 次也没人笑你` }];
  const cand = [];
  AWARDS.forEach((a, ai) => {
    const v = players.map(p => +p[a.k] || 0), hi = Math.max(...v), lo = Math.min(...v), span = hi - lo;
    players.forEach((p, pi) => {
      if (a.hi && v[pi] < a.min) return;
      const rel = span ? (a.hi ? v[pi] - lo : hi - v[pi]) / span : .1;
      const gap = hi ? span / hi : 0; // 差距越悬殊越值得拿出来说
      cand.push([rel * (.6 + .4 * gap) + (a.hi ? .22 : 0) - ai * .004, pi, ai]);
    });
  });
  cand.sort((x, y) => y[0] - x[0]);
  const out = Array(players.length).fill(null), used = new Set();
  for (const [, pi, ai] of cand) if (!out[pi] && !used.has(ai)) { used.add(ai); out[pi] = { t: AWARDS[ai].t, why: AWARDS[ai].why(players[pi]) }; }
  return out;
}
