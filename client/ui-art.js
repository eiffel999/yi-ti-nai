// 界面用的全部图形：字标、奶盒、铁链、点阵喷码数字、条形码、表情。都是代码画的 SVG，没有外部素材。
import { FLAVORS } from '/shared/constants.js';

export const INK = '#14161b', PAPER = '#fafbf8', STEEL = '#cdd6e0';
const n = v => Math.round(v * 100) / 100;

/** 颜色往黑/白混：k<0 变暗，k>0 变亮 */
export function shade(hex, k) {
  const v = parseInt(hex.slice(1), 16), t = k < 0 ? 0 : 255, a = Math.abs(k);
  const f = c => Math.round(c + (t - c) * a).toString(16).padStart(2, '0');
  return '#' + f(v >> 16) + f((v >> 8) & 255) + f(v & 255);
}

// ───────── 铁链：沿下垂的曲线排链环，一环正面一环侧面
export function chain(x1, y1, x2, y2, sag, size = 1) {
  const cx = (x1 + x2) / 2, cy = (y1 + y2) / 2 + sag * 2, N = 80, pts = [];
  for (let i = 0; i <= N; i++) { const t = i / N, u = 1 - t; pts.push([u * u * x1 + 2 * u * t * cx + t * t * x2, u * u * y1 + 2 * u * t * cy + t * t * y2]); }
  let len = 0; const acc = [0];
  for (let i = 1; i <= N; i++) { len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); acc.push(len); }
  const count = Math.max(2, Math.round(len / (13 * size))), step = len / count; let ring = '', bar = '';
  for (let k = 0; k < count; k++) {
    const d = (k + .5) * step; let i = 1; while (i < N && acc[i] < d) i++;
    const f = (d - acc[i - 1]) / (acc[i] - acc[i - 1] || 1), a = pts[i - 1], b = pts[i];
    const tr = `translate(${n(a[0] + (b[0] - a[0]) * f)} ${n(a[1] + (b[1] - a[1]) * f)}) rotate(${n(Math.atan2(b[1] - a[1], b[0] - a[0]) * 57.2958)}) scale(${n(size)})`;
    if (k % 2) bar += `<rect x="-9" y="-2.6" width="18" height="5.2" rx="2.6" transform="${tr}" fill="${STEEL}" stroke="${INK}" stroke-width="2.4"/>`;
    else ring += `<g transform="${tr}" fill="none"><rect x="-9.5" y="-5.5" width="19" height="11" rx="5.5" stroke="${INK}" stroke-width="7.4"/><rect x="-9.5" y="-5.5" width="19" height="11" rx="5.5" stroke="${STEEL}" stroke-width="2.9"/></g>`;
  }
  return ring + bar;
}

// ───────── 奶盒小人的脸。中心在 (0,0)，大约 56×34
const FACES = {
  plain: c => `<circle cx="-15" cy="-6" r="4.6"/><circle cx="15" cy="-6" r="4.6"/><path d="M-8 11H8" stroke="${c}" stroke-width="4.4"/>`,
  berry: c => `<path d="M-21 -5q6 -7 12 0" fill="none" stroke="${c}" stroke-width="4.4"/><circle cx="15" cy="-6" r="4.8"/><path d="M-6 9q9 7 16 -3" fill="none" stroke="${c}" stroke-width="4.4"/><path d="M-27 6h7M21 6h7" stroke="#e8336d" stroke-width="4.4"/>`,
  choco: c => `<path d="M-24 -17l14 6M24 -17l-14 6" stroke="${c}" stroke-width="5"/><circle cx="-14" cy="-3" r="4.4"/><circle cx="14" cy="-3" r="4.4"/><path d="M-9 13q9 -8 18 0" fill="none" stroke="${c}" stroke-width="4.4"/>`,
  matcha: c => `<path d="M-22 -8h13M9 -8h13" stroke="${c}" stroke-width="4.4"/><path d="M-19.500 -6a4 4 0 0 0 8 0zM11.500 -6a4 4 0 0 0 8 0z"/><circle cx="0" cy="11" r="3.600"/>`,
  scream: c => `<g fill="#fff" stroke="${INK}" stroke-width="3.2"><circle cx="-15" cy="-8" r="9.500"/><circle cx="15" cy="-8" r="9.500"/></g><circle cx="-14" cy="-6" r="2.800" fill="${INK}"/><circle cx="14" cy="-6" r="2.800" fill="${INK}"/><path d="M-9 7h18l-2 15h-14z" fill="${INK}"/><path d="M-5.500 17h11l-.6 5h-9.800z" fill="#e8336d"/>`,
};
const faceInk = s => FLAVORS[s].id === 'choco' ? '#ffeedd' : INK;
export function face(slot, mood) { const c = faceInk(slot); return `<g fill="${c}">${FACES[mood || FLAVORS[slot].id](c)}</g>`; }

/** 一盒奶（屋顶盒，三面都看得见）。slot=null 画成刀模虚线的空位 */
export function carton(slot, { mood, label = true, cls = '' } = {}) {
  const P = { front: '6,66 90,66 90,190 6,190', side: '90,66 120,54 120,176 90,190', roof: '6,66 90,66 105,34 21,34', tri: '90,66 120,54 105,34', fin: '21,34 105,34 105,15 21,15' };
  const open = `<svg class="carton ${cls}" viewBox="0 0 126 196" aria-hidden="true">`;
  if (slot == null) return open + `<g fill="none" stroke="currentColor" stroke-width="2.6" stroke-dasharray="7 6">${Object.values(P).map(p => `<polygon points="${p}"/>`).join('')}</g></svg>`;
  const f = FLAVORS[slot], m = f.main, a = f.accent, side = shade(m, -.17), hi = shade(m, .35);
  return open + `<g stroke="${INK}" stroke-width="3.4" stroke-linejoin="round">
<polygon points="${P.side}" fill="${side}"/><polygon points="${P.tri}" fill="${shade(a, -.28)}"/><polygon points="${P.roof}" fill="${a}"/><polygon points="${P.fin}" fill="${hi}"/><polygon points="${P.front}" fill="${m}"/></g>
<path d="M29 18v13M37 18v13M45 18v13M53 18v13M61 18v13M69 18v13M77 18v13M85 18v13M93 18v13" stroke="${INK}" stroke-opacity=".32" stroke-width="1.800"/>
<path d="M7.700 146q10 -10 21 -2t21 0t20 -1t18.600 -2V188.300H7.700z" fill="${a}"/><path d="M91.700 141l26.600 -11v45l-26.600 12.400z" fill="${shade(a, -.28)}"/>
<path d="M90 66L112 60 105 34" fill="none" stroke="${INK}" stroke-opacity=".5" stroke-width="1.800"/>
<g transform="translate(48 106)">${face(slot, mood)}</g>${label ? `<text x="48" y="174" text-anchor="middle" class="ct-t" fill="#fff">${f.name}</text>` : ''}</svg>`;
}

/** 小图标版奶盒（HUD、选口味用） */
export function miniCarton(slot) {
  const f = FLAVORS[slot];
  return `<svg class="mini" viewBox="0 0 22 26" aria-hidden="true"><g stroke="${INK}" stroke-width="2" stroke-linejoin="round"><path d="M5 2h12v4H5z" fill="${f.main}"/><path d="M5 6h12l3 6H2z" fill="${f.accent}"/><path d="M2 12h18v12H2z" fill="${f.main}"/></g><path d="M3 19h16v4H3z" fill="${f.accent}"/></svg>`;
}

// ───────── 字标：“一”“提”“奶”三个字的笔画自己排的，100×100 网格，粗细 13
const GLYPH = {
  yi: `<path d="M-1 51H66L83 33L103 55L95 73H-1z" fill="#2f6fed" stroke="none"/><g fill="${INK}" stroke="none"><circle cx="33" cy="20" r="6.500"/><circle cx="63" cy="20" r="6.500"/></g>`, // “一”就是老纯那张面瘫嘴
  ti: `<path d="M0 24H37M0 65L37 53"/><path d="M20 1V92H3" /><path d="M49 7H92V44H49zM49 25.500H92" stroke-width="10"/><path d="M41 57H100" stroke-width="12"/><path d="M72 58V92M72 74H95" stroke-width="12"/><path d="M54 66L41 99" stroke-width="12"/><path d="M47 83Q55 93 74 93H100" stroke-width="12"/>`,
  nai: `<path d="M0 30H47"/><path d="M20 1L9 55L42 96" /><path d="M39 27Q34 70 1 95"/><path d="M50 9H92L83 44H97Q97 76 90 93H74" /><path d="M66 9Q67 66 45 98"/>`,
};
function letterBox(x, y, rot, slot, glyph, ink) {
  const f = FLAVORS[slot], m = f.main, a = f.accent;
  return `<g transform="translate(${x} ${y}) rotate(${rot} 80 80)"><g stroke="${INK}" stroke-width="6" stroke-linejoin="round">
<path d="M152 0L184 -13V146L152 162z" fill="${shade(m, -.2)}"/><path d="M152 0L184 -13L168 -38z" fill="${shade(a, -.3)}"/><path d="M0 0H152L168 -38H16z" fill="${a}"/><path d="M16 -38H168V-62H16z" fill="${shade(m, .4)}"/><path d="M0 0H152V162H0z" fill="${m}"/></g>
<path d="M26 -58v16M37 -58v16M48 -58v16M59 -58v16M115 -58v16M126 -58v16M137 -58v16M148 -58v16M158 -58v16" stroke="${INK}" stroke-opacity=".35" stroke-width="2.600"/>
<g transform="translate(15 20) scale(1.22)" fill="none" stroke="${ink}" stroke-width="13" stroke-linejoin="miter" stroke-miterlimit="3">${GLYPH[glyph]}</g></g>`;
}
/** 《一提奶》字标：三盒站着，第四盒掉下去了，还挂在链子上 */
export function logo(cls = '') {
  const last = FLAVORS[3];
  return `<svg class="logo ${cls}" viewBox="-8 -76 800 306" role="img" aria-label="一提奶">
${letterBox(4, 14, -3, 0, 'yi', FLAVORS[0].accent)}${letterBox(204, 2, 2, 1, 'ti', INK)}${letterBox(408, 16, -2, 2, 'nai', '#fff')}
<g transform="translate(676 62) rotate(17) scale(.94)"><g stroke="${INK}" stroke-width="6" stroke-linejoin="round"><path d="M84 0L106 -9V94L84 106z" fill="${shade(last.main, -.2)}"/><path d="M84 0L106 -9L95 -27z" fill="${shade(last.accent, -.3)}"/><path d="M0 0H84L95 -27H11z" fill="${last.accent}"/><path d="M11 -27H95V-44H11z" fill="${shade(last.main, .4)}"/><path d="M0 0H84V106H0z" fill="${last.main}"/></g><g transform="translate(42 47) scale(1.18)">${face(3, 'scream')}</g></g>
${chain(92, -36, 298, -46, 24, 1.25)}${chain(298, -46, 500, -36, 24, 1.25)}${chain(500, -36, 744, 38, 16, 1.25)}
</svg>`;
}
/** 小号横排字标，放大厅角落 */
export function logoSmall() {
  const g = (k, x) => `<g transform="translate(${x} 0)">${GLYPH[k]}</g>`;
  return `<svg class="logo-s" viewBox="-6 -6 352 112" role="img" aria-label="一提奶"><g fill="none" stroke="currentColor" stroke-width="13" stroke-miterlimit="3"><path d="M0 42H68L83 26L102 46L95 62H0z" fill="currentColor" stroke="none"/>${g('ti', 120)}${g('nai', 240)}</g></svg>`;
}

/** 断掉的链子 */
export const brokenChain = () => `<svg class="broken" viewBox="0 0 420 110" aria-hidden="true">${chain(6, 20, 178, 62, 14, 1.7)}${chain(414, 20, 246, 66, 14, 1.7)}<g stroke="#e2311d" stroke-width="7" stroke-linecap="square"><path d="M212 18v22M190 30l9 13M234 30l-9 13"/></g></svg>`;

// ───────── 5×7 点阵喷码字（生产日期那种）
const DM = {
  0: '01110 10001 10011 10101 11001 10001 01110', 1: '00100 01100 00100 00100 00100 00100 01110', 2: '01110 10001 00001 00110 01000 10000 11111',
  3: '11110 00001 00001 01110 00001 00001 11110', 4: '00010 00110 01010 10010 11111 00010 00010', 5: '11111 10000 11110 00001 00001 10001 01110',
  6: '00110 01000 10000 11110 10001 10001 01110', 7: '11111 00001 00010 00100 01000 01000 01000', 8: '01110 10001 10001 01110 10001 10001 01110',
  9: '01110 10001 10001 01111 00001 00010 01100', ':': '0 1 1 0 1 1 0', '.': '0 0 0 0 0 1 1', '-': '000 000 000 111 000 000 000', '/': '001 001 010 010 010 100 100',
};
const DMID = c => 'dm' + c.charCodeAt(0), DMW = c => (DM[c] ? DM[c].indexOf(' ') : 3) + 1;
/** 点阵字符的 <symbol> 定义，整页放一份 */
export function dotSprites() {
  let s = '<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>';
  for (const c in DM) {
    let d = ''; DM[c].split(' ').forEach((row, y) => { for (let x = 0; x < row.length; x++) if (row[x] === '1') d += `M${n(x - .06)} ${y + .5}a.56 .56 0 1 0 1.120 0a.56 .56 0 1 0 -1.120 0`; });
    s += `<symbol id="${DMID(c)}" viewBox="0 0 ${DMW(c)} 7" preserveAspectRatio="xMinYMid meet" overflow="visible"><path d="${d}" fill="currentColor"/></symbol>`;
  }
  return s + '</defs></svg>';
}
const NS = 'http://www.w3.org/2000/svg';
/** 点阵读数：set(字符串) 只改变了的那几位 */
export function dotText(el) {
  const cells = []; let last = '';
  el.classList.add('dm');
  return {
    el, set(str) {
      if (str === last) return; last = str; el.setAttribute('aria-label', str);
      for (let i = 0; i < Math.max(str.length, cells.length); i++) {
        let c = cells[i]; const ch = str[i] || '';
        if (!c) { const svg = document.createElementNS(NS, 'svg'), use = document.createElementNS(NS, 'use'); svg.appendChild(use); el.appendChild(svg); c = cells[i] = { svg, use, ch: '' }; }
        if (c.ch === ch) continue;
        const w = ch ? DMW(ch) : 0; if (c.w !== w) { c.w = w; c.svg.style.width = w / 7 + 'em'; c.svg.setAttribute('viewBox', `0 0 ${w || 1} 7`); }
        c.ch = ch; if (DM[ch]) c.use.setAttribute('href', '#' + DMID(ch)); else c.use.removeAttribute('href');
      }
    },
  };
}

/** 假条形码（按字符串生成，扫不出东西） */
export function barcode(seed, w = 120, h = 34) {
  let x = 0, s = 7, d = ''; for (const c of seed) s = (s * 31 + c.charCodeAt(0)) >>> 0;
  while (x < w) { s = (Math.imul(s, 1103515245) + 12345) >>> 0; const b = 1 + (s >>> 16) % 3, g = 1 + (s >>> 20) % 3; if (x + b <= w) d += `M${x} 0h${b}v${h}h-${b}z`; x += b + g; }
  return `<svg class="barcode" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true"><path d="${d}" fill="currentColor"/></svg>`;
}

/** 蓝白交界的奶浪，带几滴往下淌的 */
export const milkWave = () => `<svg class="wave" viewBox="0 0 600 70" preserveAspectRatio="none" aria-hidden="true"><path d="M0 70V34C40 8 78 6 118 26S196 52 240 34 318 -4 372 14 452 56 500 42 566 14 600 22V70z" fill="${PAPER}"/></svg>`;
/** 重复的液面波纹（酸奶） */
export const sourWave = () => `<svg class="swave" viewBox="0 0 400 20" preserveAspectRatio="none" aria-hidden="true"><path d="M0 20V9Q25 -3 50 9T100 9T150 9T200 9T250 9T300 9T350 9T400 9V20z" fill="currentColor"/><path d="M0 9Q25 -3 50 9T100 9T150 9T200 9T250 9T300 9T350 9T400 9" fill="none" stroke="${INK}" stroke-width="2.500" vector-effect="non-scaling-stroke"/></svg>`;

// ───────── 四个表情
const EM = {
  1: `<path d="M-22 -8l12 5 -12 5M22 -8l-12 5 12 5" fill="none" stroke="${INK}" stroke-width="5"/><path d="M-16 8h32q-2 17 -16 17t-16 -17z" fill="${INK}"/><path d="M-9 20q9 -6 18 0 -4 5 -9 5t-9 -5z" fill="#e8336d"/>`,
  2: `<path d="M-27 12C-30 -12 -14 -22 0 -10C14 -22 30 -12 27 12C24 27 6 27 0 15C-6 27 -24 27 -27 12z" fill="#ffb3c7" stroke="${INK}" stroke-width="4.500" stroke-linejoin="round"/><path d="M0 -9V14" stroke="${INK}" stroke-width="4"/><path d="M-19 4h7M12 4h7" stroke="#e8336d" stroke-width="4.500"/><path d="M-22 -23l-4 -5M22 -23l4 -5M0 -21v-7" stroke="${INK}" stroke-width="3.500"/>`,
  3: `<path d="M-23 -13l12 12M-11 -13l-12 12M23 -13l-12 12M11 -13l12 12" stroke="${INK}" stroke-width="5"/><path d="M-13 10H13" stroke="${INK}" stroke-width="5"/><path d="M1 11h10v8q-5 7 -10 0z" fill="#e8336d" stroke="${INK}" stroke-width="3"/>`,
  4: `<path d="M-24 -4h14" stroke="${INK}" stroke-width="5"/><path d="M7 -19q8 -7 17 0" fill="none" stroke="${INK}" stroke-width="5"/><circle cx="15" cy="-5" r="5.500" fill="${INK}"/><path d="M-13 9q14 11 27 -4" fill="none" stroke="${INK}" stroke-width="5"/><path d="M9 11l9 -5" stroke="${INK}" stroke-width="4"/>`,
};
export const emoteFace = id => `<svg class="em" viewBox="-34 -30 68 62" aria-hidden="true">${EM[id]}</svg>`;

/** 包装箱上那种“向上 / 怕摔”小标 */
export const boxMarks = () => `<svg class="marks" viewBox="0 0 92 28" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="2.600"><path d="M2 2h24v24H2zM34 2h24v24H34zM66 2h24v24H66z"/><path d="M10 20V8M6 12l4 -5 4 5M19 20V8M15 12l4 -5 4 5"/><path d="M41 7h10l-1 8q-1 3 -4 3t-4 -3zM46 18v4M42 22h8"/><path d="M71 9.500h6v4h-6zM79 15h6v4h-6z"/><path d="M77 11.500q5 0 5 3.500"/></g></svg>`;
