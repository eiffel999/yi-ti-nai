// 乐谱：全部原创。五段共用一个动机“爬爬爬爬—拽！”（1 3 2 4 | 5 低5）：四盒奶一格一格往上蹭，然后被铁链一把拽回去。
// 记谱法（类简谱）：一小节按空格分成等长的格子；1-7 音级，' 高八度，, 低八度，# b 临时升降，. 休止，- 延长，(a b) 把一格再等分，
//   后缀 * 短促，! 加重，~ 从下面滑上来，\ 整个音往下出溜八度。和弦行用 “级数+性质”，a/b = 半小节换一次。
// 伴奏写花样：低音 R 根 3 5 7 和弦音 o 高八度根 L 滑向下一个和弦；和弦 x；琶音 0 1 2…；鼓 x X o(轻)。
const MODE = { major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10] };
const QUAL = { '': [0, 4, 7], m: [0, 3, 7], 7: [0, 4, 7, 10], m7: [0, 3, 7, 10], M7: [0, 4, 7, 11], o: [0, 3, 6], sus: [0, 5, 7] };
const MAJ = MODE.major, acc = s => s === '#' ? 1 : s === 'b' ? -1 : 0;

// 主旋律（大调版），标题/灌装线/通关共用骨架
const THEME = "1 3 2 4 5 - 5,* .|6 - #4 5 - 3 . .|1 3 2 4 5 - 1'* .|7 - 2' 7 5 - . .|1 3 2 4 5 - 5,* .|6 - #4 5 - 3 . .|4 . 4 3 2 . 7, .|1 - 5,* . 1* . . .";

export const SONGS = {
  /* 标题：小型铜管乐队一本正经地走正步 */
  title: {
    vol: 1, bpm: 112, beats: 4, key: 60, mode: 'major', wet: 0.16,
    band: {
      bass: { inst: 'tuba', role: 'bass', pat: 'R* . . . 5* . . .|R* . . . 5* . . .|R* . . . 5* . . .|R* . 3* . 5* . L* .', lo: 34, gain: -4 },
      harm: { inst: 'pizz', role: 'harm', chord: 'x', pat: '. . x . . . x .', lo: 55, gain: -8, pan: 0.25 },
      shaker: { drum: 'shaker', pat: 'o . x . o . x .', gain: -15, pan: -0.3 },
      wood: { drum: 'wood', pat: '. . . . . . . .|. . . . . . x x|. . . . . . . .|. . . x . x . .', gain: -11, pan: 0.35 },
      kick: { drum: 'kick', pat: 'x . . . x . . .', gain: -2, int: [0.3, 0.6] },
      snare: { drum: 'snare', pat: '. . x . . . x .|. . x . . . x (o o)', gain: -8, int: [0.4, 0.75] },
      hat: { drum: 'hat', pat: 'o x o x o x o x', gain: -14, pan: 0.2, int: [0.5, 0.85] },
      crash: { drum: 'crash', pat: 'x|.|.|.|.|.|.|.', gain: -11, int: [0.3, 0.6] },
    },
    sections: {
      A: { chords: '1 4/1 1 57 1 4/1 57 1', tracks: { mel: { alt: [['whistle', 1], ['clar', 0]], role: 'mel', notes: THEME, gain: -2 },
        ans: { inst: 'bassoon', role: 'harm', oct: -1, gain: -6, pan: -0.25, notes: ". . . . . . . .|. . . . . . (5, 6,) 7,|. . . . . . . .|. . . . . . 4* 2*|. . . . . . . .|. . . . . . (5, 6,) 7,|. . . . . . . .|. . . . . 5,* 1* ." } } },
      B: { chords: '4 1 57 1 4 1 27 57', tracks: { mel: { alt: [['clar', 0], ['whistle', 1]], role: 'mel', gain: -2, notes: "6 - - 5 4 - 6 -|5 - - 3 1 - . .|2 - - 3 4 - 2 -|3 - 5 - . (5 5) 5* .|6 - - 5 4 - 6 -|5 - - 3 1' - . .|1' 7 6 #5 6 - #4 -|5 - (5 6) 7 5* . 5,* ." },
        ans: { inst: 'xylo', role: 'harm', oct: 1, gain: -7, pan: -0.25, notes: ". . . . . . . .|. . . . . . (3 4) 5*|. . . . . . . .|. . . . . . . (1' 1')|. . . . . . . .|. . . . . . (5 4) 3*|. . . . . . . .|. . . . . . . ." } } },
      A2: { chords: '1 4/1 1 57 1 4/1 57 1', tracks: { mel: { inst: 'whistle', oct: 1, role: 'mel', gain: -3, notes: "(1 1) 3 (2 2) 4 5 - 5,* .|6 (6 7) #4 5 - 3 . .|(1 1) 3 (2 2) 4 5 - 1'* .|7 - 2' 7 5 (5 6) 5* .|1 3 2 4 5 - 5,* .|6 - #4 5 - 3 1'* .|4 . 4 3 2 . 7, .|1 - 5,* . 1* . . ." },
        ans: { inst: 'xylo', role: 'dbl', oct: 1, gain: -7, pan: -0.25, notes: "1* 3* 2* 4* 5* . 5,* .|6* . #4* 5* . 3* . .|1* 3* 2* 4* 5* . 1'* .|7* . 2'* 7* 5* . . .|1* 3* 2* 4* 5* . 5,* .|6* . #4* 5* . 3* 1'* .|4* . 4* 3* 2* . 7,* .|1* . 5,* . 1* . 1'* ." } } },
      C: { chords: '1 1 4 4 57 57 1 1', tracks: { mel: { inst: 'tuba', oct: -2, role: 'mel', gain: 0, notes: "1 3 2 4 5 - 5,* .|. . . . . . . .|4 6 5 7 1' - 1* .|. . . . . . . .|5 - #4 5 7 - 5 -|4 - 3 4 2 - 5, -|1 3 2 4 5 - 3 -|1* . 5,* . 1* . . ." }, bass: null,
        ans: { inst: 'xylo', role: 'mel', oct: 1, gain: -4, pan: -0.2, notes: ". . . . . . . .|. . (1' 1') 5 3* . 5* .|. . . . . . . .|. . (1' 1') 6 4* . 6* .|. . . . . . . .|. . . . . . (5 6) 7*|. . . . . . . .|. . . . . . (1' 1') 1'*" } } },
    },
    order: ['A', 'B', 'A2', 'C'],
  },

  /* 冷库：钟琴慢悠悠，冷气垫底，时不时牙齿打架，大号在远处打个寒战 */
  cold: {
    vol: 1.5, bpm: 84, beats: 4, key: 57, mode: 'minor', wet: 0.42,
    band: {
      pad: { inst: 'ice', role: 'harm', chord: 'x', pat: 'x - - - - - - -', lo: 57, gain: -14 },
      bass: { inst: 'pizz', role: 'bass', pat: 'R . . . . 5 . .|R . . . . . 5 .', lo: 40, gain: -4 },
      arp: { inst: 'celesta', role: 'harm', arp: true, pat: '. . 1 . 2 . 3 .|. . 2 . 3 . 1 .', lo: 64, gain: -11, pan: -0.35 },
      teeth: { drum: 'teeth', pat: '.|.|.|. . . . . x . .|.|.|.|. . . x . . . .', gain: -10, pan: 0.4 },
      brush: { drum: 'brush', pat: '. . x . . . x .', gain: -10, pan: 0.15, int: [0.25, 0.6] },
      kick: { drum: 'kick', pat: 'x . . . . x . .', gain: -3, int: [0.35, 0.7] },
      hat: { drum: 'shaker', pat: 'x o x o x o x o', gain: -14, pan: -0.2, int: [0.45, 0.8] },
      wood: { drum: 'woodlo', pat: '. . . x . . . .|. . . x . . x .', gain: -9, pan: 0.3, int: [0.5, 0.85] },
    },
    sections: {
      A: { chords: '1m 6 1m 5m 1m 4m 5m 1m', tracks: { mel: { inst: 'glock', oct: 2, role: 'mel', gain: -2, notes: "1 3 2 4 5 - 5, -|6 - #4 5 - 3 - .|1 3 2 4 5 - 1' -|7 - 2' 7 5 - - .|1 3 2 4 5 - 5, -|6 - 4 - 6 - 1' -|7 - 5 - 4 - 2 -|1 - - - . . (1' 1') 1'*" },
        boo: { inst: 'tuba', oct: -1, role: 'harm', gain: -5, pan: -0.2, notes: ".|. . . . . . . 5,*|.|. . . . . . 5,* .|.|.|.|. . . . 5,* 1,* . ." } } },
      B: { chords: '3 3 4m 5 6 7 1m/5 1m', tracks: { mel: { alt: [['whistle', 1], ['clar', 1]], role: 'mel', gain: -3, notes: "5 - - - 3 - 4 -|5 - - - 7 - 5 -|4 - - - 6 - 4 -|5 - - - - - . .|1' - - 7 6 - 5 -|4 - - 3 2 - 4 -|3 - 2 - 1 - #7, -|1 - - - - - . ." },
        boo: { inst: 'glock', oct: 2, role: 'harm', gain: -7, pan: 0.3, notes: ".|. . . . . . (5 7) 5|.|. . . . (5 5) (5 5) 5* .|.|.|.|. . . . (1' 1') (1' 1') 1'* ." } } },
      A2: { chords: '1m 6 1m 5m 1m 4m 5m 1m', tracks: { mel: { inst: 'bassoon', oct: -1, role: 'mel', gain: -1, notes: "1 3 2 4 5 - 5,* .|6 - #4 5 - 3 . .|1 3 2 4 5 - 1'* .|7 - 2' 7 5 - . .|1 3 2 4 5 - 5,* .|6 - 4 - 6 - 1' -|7 - 5 - 4 - 2 -|1 - - - 5,* 1* . ." },
        boo: { inst: 'glock', oct: 2, role: 'mel', gain: -5, pan: 0.3, notes: ". . . . . . 5* 5*|. . . . . . 3* 1'*|. . . . . . . 1'*|. . . . . . (7 7) 7*|. . . . . . 5* 5*|.|.|. . . . . . (1' 1') 1'*" } } },
    },
    order: ['A', 'B', 'A2'],
  },

  /* 灌装线：压盖机打拍子，瓶子叮当，木琴像流水线一样卡着点；中间机器会卡壳 */
  fill: {
    bpm: 124, beats: 4, key: 55, mode: 'major', wet: 0.12,
    band: {
      bass: { inst: 'tuba', role: 'bass', pat: 'R* R* . R* 5* . R* .|R* R* . R* 5* . L* .', lo: 34, gain: -6 },
      arp: { inst: 'marimba', role: 'harm', arp: true, pat: '0 2 1 2 0 2 1 2 0 2 1 2 0 3 1 2', lo: 55, gain: -15, pan: 0.3 },
      stamp: { drum: 'stamp', pat: 'x . . . . . . .', gain: -8, pan: -0.1 },
      clank: { drum: 'clank', pat: '. . . . x . . .', gain: -13, pan: -0.3 },
      clink: { drum: 'clink', pat: '. . x . . x . .|. . x . . x . x', gain: -16, pan: 0.4 },
      hiss: { drum: 'hiss', pat: '. . . . . . x .', gain: -17, pan: -0.4 },
      kick: { drum: 'kick', pat: 'x . x . x . x .', gain: -4, int: [0.3, 0.6] },
      snare: { drum: 'snare', pat: '. . x . . . x .', gain: -10, int: [0.45, 0.75] },
      hat: { drum: 'hat', pat: 'x o x o x o x o x o x o x x x o', gain: -16, pan: 0.2, int: [0.4, 0.8] },
      crash: { drum: 'crash', pat: 'x|.|.|.|.|.|.|.', gain: -14, int: [0.4, 0.7] },
    },
    sections: {
      A: { chords: '1 1 1 57 1 4/1 57 1', tracks: { mel: { inst: 'xylo', oct: 1, role: 'mel', gain: 2, notes: "(1 1) 3 (2 2) 4 5* . 5,* .|6 - #4 5* . 3* . .|(1 1) 3 (2 2) 4 5* . 1'* .|7* . 2' 7 5* . . .|(1 1) 3 (2 2) 4 5* . 5,* .|6 - #4 5* . 3* . .|4* . (4 4) 3 2* . 7,* .|1* . 5,* . 1* . . ." },
        ctr: { inst: 'clar', oct: 0, role: 'harm', gain: -9, pan: -0.25, notes: "3 - - - - - . .|4 - - - 3 - . .|3 - - - 5 - . .|4 - - - 2 - . .|3 - - - - - . .|4 - - - 3 - . .|2 - - - 4 - . .|3* . 2* . 3* . . ." } } },
      B: { chords: '4 4 1 1 2m 2m 57 57', tracks: { mel: { alt: [['clar', 1], ['whistle', 1]], role: 'mel', gain: 1, notes: "4 - 6 1' - 6 4 .|6 - 1' 2' - 1' - .|3 - 5 1' - 5 3 .|5 - 1' 3' - 1' - .|2 - 4 6 - 4 2 .|4 - 6 1' - 6 - .|7 6 5 4 3 2 7, 2|5* . 5* . 5,* . . ." },
        ctr: { inst: 'xylo', oct: 1, role: 'harm', gain: -7, pan: -0.25, notes: ".|. . . . . . (1' 1') 6|.|. . . . . . (1' 1') 5|.|. . . . . . (6 6) 4|.|. . . . . . (5 6) 7" } } },
      A2: { chords: '1 1 1 57 1 4/1 57 1', tracks: { mel: { inst: 'whistle', oct: 1, role: 'mel', gain: 0, notes: THEME },
        ctr: { inst: 'xylo', oct: 1, role: 'dbl', gain: -3, pan: -0.2, notes: "(1 1) (3 3) (2 2) (4 4) 5* . 5,* .|(6 6) 6 #4 5* . 3* . .|(1 1) (3 3) (2 2) (4 4) 5* . 1'* .|(7 7) 7 2' 7 5* . . .|(1 1) (3 3) (2 2) (4 4) 5* . 5,* .|(6 6) 6 #4 5* . 3* . .|4* . (4 4) 3 2* . 7,* .|1* . 5,* . 1* . . ." } } },
      J: { chords: '1 1 57 57', tracks: { mel: { inst: 'xylo', oct: 1, role: 'mel', gain: 2, notes: "(1 1) 3 (2 2) 4 5* . 5* .|5* . 5* . (5 5) (5 5) (5 5) 5*|.|. . . . (2 2) (2 2) 5* ." }, bass: { pat: 'R* . . . . . . .|.|.|. . . . R* . R* .' }, arp: null,
        ctr: { inst: 'whistle', oct: 1, role: 'mel', gain: -1, pan: 0, notes: ".|.|. 5'\\ - - - - - .|." }, stamp: { pat: 'x . . . . . . .|.|.|. . . . x . x .' }, clank: { pat: '. . . . x . . .|. . . . . . . .|. . . . . . . x|x . x . . . . .' }, clink: { pat: '.|.|. . . . . . x x|.' }, hiss: { pat: '.|. . . . . . x .|.|.' }, kick: null, snare: { pat: '.|.|.|. . . . x x x (x x)' }, hat: null } },
    },
    order: ['A', 'B', 'A2', 'J'],
  },

  /* 搅拌塔：圆舞曲，手风琴“蹦恰恰”，钢片琴绕着耳朵转 */
  mix: {
    vol: -1, bpm: 156, beats: 3, key: 53, mode: 'major', wet: 0.24,
    band: {
      bass: { inst: 'tuba', role: 'bass', pat: 'R - . . . .|5 - . . . .', lo: 33, gain: -4 },
      harm: { inst: 'accord', role: 'harm', chord: 'x', pat: '. . x* . x* .', lo: 57, gain: -11, pan: 0.2 },
      brush: { drum: 'brush', pat: '. . x . o .', gain: -15, pan: -0.2 },
      swirl: { inst: 'celesta', role: 'harm', arp: true, pat: '0 1 2 3 4 5 6 5 4 3 2 1', lo: 65, gain: -15, spin: 0.21, int: [0.35, 0.8] },
      kick: { drum: 'kick', pat: 'x . . . . .', gain: -2, int: [0.3, 0.6] },
      snare: { drum: 'snare', pat: '. . x . x .|. . x . x (o o)', gain: -9, int: [0.45, 0.75] },
      tamb: { drum: 'tamb', pat: '. . x . x .', gain: -12, pan: 0.35, int: [0.5, 0.85] },
      crash: { drum: 'crash', pat: 'x|.|.|.|.|.|.|.|.|.|.|.|.|.|.|.', gain: -12, int: [0.4, 0.7] },
    },
    sections: {
      A: { chords: '1 1 4 1 2m 2m 57 57 1 1 17 4 4m 1 57 1', tracks: { mel: { alt: [['clar', 1], ['whistle', 1]], role: 'mel', gain: 1, notes: "1 3 2 4 5 -|5, - 5 - 5* .|6 - - #4 5 -|3 - - - - .|2 4 3 5 6 -|6, - 6 - 6* .|7 - - 6 5 -|2 - - - - .|1 3 2 4 5 -|5, - 5 - 1' -|b7 - - 6 5 -|6 - - - 4 -|4 - b6 - 1' -|5 - - 3 1 -|2 - 5 - 7, -|1 - - - . ." } } },
      B: { chords: '6m 3m 4 1 2m 6m 57 57 6m 3m 4 1 2m 4m 57 1', tracks: { mel: { inst: 'accord', oct: 1, role: 'mel', gain: 1, notes: "3' - - 2' 1' -|7 - 1' - 7 -|1' - - 7 6 -|5 - 6 - 5 -|6 - - 5 4 -|3 - 4 - 3 -|2 3 4 #4 5 6|7 - - - . .|3' - - 2' 1' -|7 - 1' - 7 -|1' - - 7 6 -|5 - 1' - 3' -|6 - - 5 4 -|b6 - - 5 4 -|5 4 3 2 1 7,|1 - - - . ." },
        harm: { inst: 'pizz', gain: -9 }, swirl: null, swirl2: { inst: 'celesta', role: 'harm', arp: true, pat: '0 1 2 3 4 5 6 5 4 3 2 1', lo: 65, gain: -13, spin: 0.21 } } },
      A2: { chords: '1 1 4 1 2m 2m 57 57 1 1 17 4 4m 1 57 1', tracks: { mel: { inst: 'whistle', oct: 1, role: 'mel', gain: 0, notes: "1 3 2 4 5 -|5, - 5 - 5* .|6 - (6 7) #4 5 -|3 - - - - .|2 4 3 5 6 -|6, - 6 - 6* .|7 - - 6 5 -|2 - - - - .|1 3 2 4 5 -|5, - 5 - 1' -|b7 - - 6 5 -|6 - - - 4 -|4 - b6 - 1' -|5 - - 3 1 -|2 - 5 - 7, -|1 - - - . ." },
        dbl: { inst: 'glock', oct: 2, role: 'dbl', gain: -8, pan: -0.3, notes: "1 3 2 4 5 -|. . 5 . 5 .|6 - - #4 5 -|3 . (5 5) 5 5* .|2 4 3 5 6 -|. . 6 . 6 .|7 - - 6 5 -|2 . (5 5) 5 5* .|1 3 2 4 5 -|. . 5 . 1' -|b7 - - 6 5 -|6 - - - 4 -|4 - b6 - 1' -|5 - - 3 1 -|2 - 5 - 7, -|1 . 5 . 1' ." } } },
      C: { chords: '1 #1o 2m 57 1 #1o 2m 57 3m 6m 2m 57 1 57 1 1', tracks: { mel: { inst: 'bassoon', oct: 0, role: 'mel', gain: 2, notes: "5 - - 3 1 -|5 - - 3 #1 -|4 - - 2 6, -|5, - 6, - 7, -|5 - - 3 1 -|5 - - 3 #1 -|4 - 6 - 4 -|2 - - - - .|7 - - 5 3 -|1' - - 6 3 -|6 - - 4 2 -|5 - 4 - 2 -|3 - 5 - 1' -|7 - 4 - 2 -|1 - - 5, 1 -|1 - . . . ." },
        dbl: { inst: 'xylo', oct: 1, role: 'harm', gain: -8, pan: -0.3, notes: ". . 5* . 5* .|. . 5* . 5* .|. . 6* . 6* .|. . 5* . 7* .|. . 5* . 5* .|. . 5* . 5* .|. . 6* . 6* .|2 3 4 5 6 7|. . 7* . 7* .|. . 6* . 6* .|. . 6* . 6* .|. . 5* . 7* .|. . 5* . 5* .|. . 7* . 7* .|. . 5* . 5* .|1 2 3 5 1'* ." } } },
    },
    order: ['A', 'B', 'A2', 'C'],
  },

  /* 码垛仓：踮着脚偷东西。拨弦低音 + 大管 + 响指，中途会突然“定住”，然后若无其事地吹口哨 */
  pallet: {
    vol: 1.5, bpm: 96, beats: 4, key: 50, mode: 'minor', swing: 0.64, wet: 0.2,
    band: {
      bass: { inst: 'pizz', role: 'bass', pat: 'R . . 5* . . R* .|R . . 5* . . L* .', lo: 36, gain: -5 },
      harm: { inst: 'pizz', role: 'harm', chord: 'x', pat: '. . . x* . . . .|. . . x* . x* . .', lo: 57, gain: -11, pan: 0.3 },
      snap: { drum: 'snap', pat: '. . x . . . x .', gain: -10, pan: -0.25 },
      tick: { drum: 'wood', pat: 'x . . . o . . .|x . . . o . . o', gain: -16, pan: 0.4 },
      kick: { drum: 'kick', pat: 'x . . x . . . .|x . . x . . x .', gain: -2, int: [0.3, 0.6] },
      brush: { drum: 'brush', pat: 'o . x o o . x o', gain: -10, pan: 0.15, int: [0.35, 0.7] },
      hat: { drum: 'hat', pat: 'x . x x x . x x', gain: -15, pan: -0.15, int: [0.55, 0.85] },
    },
    sections: {
      A: { chords: '1m 1m 4m 4m 1m 5/1m 57 1m', tracks: { mel: { alt: [['bassoon', 0], ['clar', 1]], role: 'mel', gain: 1, notes: "1* . 3* 2* . 4* 5 .|5,* . . . (6 5) #4 . .|4* . 6* 5* . 7* 1' .|4* . . . (3 2) 1 . .|5* . b5* 4* . #3* 4 .|2* . 3* 2* . #7,* 1 .|5,* . #7,* 2* . 4* 3 .|1* . . . . . 5,* 1*" } } },
      B: { chords: '1m 4m 57 1m 6 4m 2o 57', tracks: { mel: { inst: 'pizz', oct: 1, role: 'mel', gain: 2, notes: "1* . 2* . 3* . #3* .|4* . #4* . 5 - . .|5* . #4* . 4* . 2* .|3* . . . (5 #4) 5* . .|6* . 5* . 4* . 3* .|4* . 3* . 2* . 1* .|2* . 4* . 6* . 4* .|5 - - - . . . ." },
        dbl: { inst: 'xylo', oct: 2, role: 'dbl', gain: -7, pan: -0.3, notes: "1* . 2* . 3* . #3* .|4* . #4* . 5 - . .|5* . #4* . 4* . 2* .|3* . . . (5 #4) 5* . .|6* . 5* . 4* . 3* .|4* . 3* . 2* . 1* .|2* . 4* . 6* . 4* .|5* . . (5 5) 5* . . ." }, harm: null } },
      A2: { chords: '1m 1m 4m 4m 1m 5/1m 57 1m', tracks: { mel: { inst: 'clar', oct: 1, role: 'mel', gain: 0, notes: "1* . 3* 2* . 4* 5 .|5,* . . . (6 5) #4 . .|4* . 6* 5* . 7* 1' .|4* . . . (3 2) 1 . .|5* . b5* 4* . #3* 4 .|2* . 3* 2* . #7,* 1 .|5,* . #7,* 2* . 4* 3 .|1* . . . . . 5,* 1*" },
        dbl: { inst: 'bassoon', oct: 0, role: 'harm', gain: -4, pan: -0.25, notes: ".|. . 5,* . . . (5 #4) 4*|.|. . 4,* . . . (3 2) 1*|.|.|.|. . 5,* 1* . . . ." } } },
      F: { chords: '1m 1m 57 57', tracks: { mel: { inst: 'whistle', oct: 2, role: 'mel', gain: 0, notes: ".|. . . . . . (5, #7,) 2|5 - #4 5 6 5 4 2|#7, - 2 - 5,* . . ." }, dbl: { inst: 'tuba', oct: -1, role: 'mel', gain: 2, notes: "1!* . . . . . . .|.|.|. . . . 5,* . 5,* ." }, bass: { pat: 'R* . . . . . . .|.|R* . . . 5* . . .|R* . . . . . . .' }, harm: { pat: 'x* . . . . . . .|.|. . x* . . . x* .|. . x* . . . . .' }, snap: { pat: '.|.|. . x . . . x .|. . x . . . . .' }, tick: { pat: '. . . . x . . .|x . . . x . . .|.|.' }, kick: { pat: 'x . . . . . . .|.|.|.' }, brush: { pat: '.|.|o . x o o . x o|o . x . . . . .' }, hat: null } },
    },
    order: ['A', 'B', 'A2', 'F'],
  },

  /* 屋顶：天亮了，动机放慢一倍变成进行曲，铜管 + 弦乐 + 小军鼓，最后整体升一个大二度 */
  roof: {
    bpm: 138, beats: 4, key: 62, mode: 'major', wet: 0.26,
    band: {
      bass: { inst: 'tuba', role: 'bass', pat: 'R . 5* . R . 5* .|R . 5* . R . L* .', lo: 34, gain: -5 },
      pad: { inst: 'strings', role: 'harm', chord: 'x', pat: 'x - - - - - - -', lo: 59, gain: -14, pan: -0.15 },
      arp: { inst: 'pizz', role: 'harm', arp: true, pat: '0 2 1 2 3 2 1 2', lo: 62, gain: -13, pan: 0.35 },
      tamb: { drum: 'tamb', pat: '. . x . . . x .', gain: -15, pan: 0.3 },
      crash: { drum: 'crash', pat: 'x|.|.|.|.|.|.|.', gain: -12 },
      kick: { drum: 'kick', pat: 'x . . . x . . .|x . . . x . x .', gain: -1, int: [0.25, 0.55] },
      snare: { drum: 'snare', pat: 'x . o o x . o . x . o o x . x x|x . o o x . o . x x x x x . x .', gain: -9, int: [0.3, 0.65] },
      timp: { drum: 'timp', pat: 'x . . . . . . .|.|.|. . . . . . x x', gain: -3, int: [0.4, 0.75] },
      glo: { inst: 'glock', role: 'harm', arp: true, pat: '3 . . 4 . . 5 .', lo: 74, gain: -15, pan: -0.35, int: [0.55, 0.9] },
    },
    sections: {
      A: { chords: '1/57 1 4/1 5 6m/2m 1 b7 5 1/57 1 4/1 5 4 5 1 1', tracks: { mel: { inst: 'brass', oct: 0, role: 'mel', gain: 1, notes: "1 - 3 - 2 - 4 -|5 - - - 5, - - .|6 - - #4 5 - 3 -|2 - - - - . 5, -|1 - 3 - 2 - 4 -|5 - - - 1' - - .|b7 - - 6 5 - 4 -|5 - - - - - . .|1 - 3 - 2 - 4 -|5 - - - 5, - - .|6 - - #4 5 - 3 -|2 - - - 5 - 5 -|6 - - 5 6 - 1' -|2' - - 1' 7 - 5 -|1' - - - - - 5 -|1' - - - - - . ." } } },
      B: { chords: '6m 5 4 1 2m7 5 1 57', tracks: { mel: { inst: 'whistle', oct: 1, role: 'mel', gain: 1, notes: "3' - - - 2' - 1' -|2' - - - 7 - 5 -|1' - - - 7 - 6 -|5 - - - 3 - 5 -|6 - 1' - 3' - 2' -|1' - 7 - 5 - 7 -|1' - - - - - 5 -|5 - (5 6) 7 2' - . ." },
        dbl: { inst: 'brass', oct: 0, role: 'harm', gain: -9, pan: -0.25, notes: "1 - - - 3 - 6 -|5 - - - 2 - 7, -|4 - - - 6 - 4 -|3 - - - 1 - 3 -|4 - - - 6 - 4 -|5 - 4 - 2 - 5 -|3 - - - - - 1 -|7, - - - 5 - . ." } } },
      A2: { shift: 2, chords: '1/57 1 4/1 5 6m/2m 1 b7 5 1/57 1 4/1 5 4 5 1 1', tracks: { mel: { inst: 'brass', oct: 0, role: 'mel', gain: 1, notes: "1 - 3 - 2 - 4 -|5 - - - 5, - - .|6 - - #4 5 - 3 -|2 - - - - . 5, -|1 - 3 - 2 - 4 -|5 - - - 1' - - .|b7 - - 6 5 - 4 -|5 - - - - - . .|1 - 3 - 2 - 4 -|5 - - - 5, - - .|6 - - #4 5 - 3 -|2 - - - 5 - 5 -|6 - - 5 6 - 1' -|2' - - 1' 7 - 5 -|1' - - - - - 5 -|1' - - - - - . ." },
        dbl: { inst: 'whistle', oct: 1, role: 'dbl', gain: -5, pan: 0.15, notes: "1 - 3 - 2 - 4 -|5 - - - - - - .|6 - - #4 5 - 3 -|2 - - - - - . .|1 - 3 - 2 - 4 -|5 - - - 1' - - .|b7 - - 6 5 - 4 -|5 - - - (5 6) 7 2' .|1 - 3 - 2 - 4 -|5 - - - - - - .|6 - - #4 5 - 3 -|2 - - - 5 - 5 -|6 - - 5 6 - 1' -|2' - - 1' 7 - 5 -|1' - - - 3' - 2' -|1' - - - - - . ." } } },
      C: { chords: '1/57 1 4/1 5 1/57 4 57 57', tracks: { mel: { inst: 'tuba', oct: -2, role: 'mel', gain: 2, notes: "1* . 3* . 2* . 4* .|5* . . . 5,* . . .|6 - - #4 5 - 3 -|2* . . . . . 5,* .|1* . 3* . 2* . 4* .|6* . . . 1'* . . .|5 - 4 - 2 - 7, -|5, - - - . . 5,* 5,*" }, bass: null, snare: { pat: '.|.|.|.|.|.|o . o . o . o . x . x . x . x .|x x x x x x x x X x x x X X X X' },
        dbl: { inst: 'glock', oct: 1, role: 'harm', gain: -4, pan: -0.25, notes: ".|. . (5 5) 5 . . (1' 1') 1'|.|. . (2' 2') 7 5* . . .|.|. . (4 4) 6 . . (1' 1') 4'|.|. . . . (5 6) (7 1') 2'* ." }, crash: { pat: '.|.|.|.|.|.|.|.' }, kick: { pat: 'x . . . . . . .' } } },
    },
    order: ['A', 'B', 'A2', 'C'],
  },

  /* 通关小号角：12 秒，最后大号补一句“嘟—噗” */
  finale: {
    bpm: 120, beats: 4, key: 62, mode: 'major', wet: 0.3, once: true,
    band: {
      bass: { inst: 'tuba', role: 'bass', pat: 'R . 5* . R . 5* .|R . 5* . R . L* .|R . 5* . R . 5* .|R . 5* . R* . 5* .|R - - - - - . .|. . 5* . R* . . .', lo: 34, gain: -4 },
      pad: { inst: 'strings', role: 'harm', chord: 'x', pat: 'x - - - - - - -|x - - - - - - -|x - - - - - - -|x - - - - - - -|x - - - - - - -|.', lo: 59, gain: -11 },
      snare: { drum: 'snare', pat: 'x . x x x . x . x . x x x . x .|x . x x x . x . x . x x x . x .|x . x x x . x . x . x x x . x .|x x x x x x x x x x x x X X X X|x|.', gain: -10, pan: 0.1 },
      kick: { drum: 'kick', pat: 'x . . . x . . .|x . . . x . . .|x . . . x . . .|x . . . x . x .|x|. . . . x . . .', gain: -4 },
      timp: { drum: 'timp', pat: 'x|.|x|. . . . x x x x x x x x x x x x|X|. . . . x . . .', gain: -4 },
      crash: { drum: 'crash', pat: 'x|.|x|.|X|.', gain: -10 },
      tamb: { drum: 'tamb', pat: '. . x . . . x .|. . x . . . x .|. . x . . . x .|x x x x x x x x|x|.', gain: -14, pan: 0.35 },
    },
    sections: { A: { chords: '1 4/1 1 57 1 1', tracks: {
      mel: { inst: 'brass', oct: 0, role: 'mel', gain: 2, notes: "1 3 2 4 5 - 5,* .|6 - #4 5 - 3 . .|1 3 2 4 5 - 1' -|2' - 7 - 5 - 7 -|1' - - - - - - -|- . . . . . . ." },
      dbl: { inst: 'brass', oct: 0, role: 'harm', gain: -6, pan: -0.3, notes: "5, 1 7, 2 3 - 5,* .|4 - 2 3 - 1 . .|5, 1 7, 2 3 - 5 -|7 - 5 - 4 - 5 -|5 - - - - - - -|- . . . . . . ." },
      glo: { inst: 'glock', oct: 1, role: 'dbl', gain: -7, pan: 0.3, notes: "1 3 2 4 5 - 5, .|6 - #4 5 - 3 . .|1 3 2 4 5 - 1' -|(2 3) (4 5) (6 7) (1' 2') (3' 4') (5' 6') 7' .|1' 3' 5' 3' 1' 3' 5' 1''|. . . . . . . ." },
      wh: { inst: 'whistle', oct: 1, role: 'harm', gain: -7, pan: 0.1, notes: ".|.|. . . . . . 3' -|4' - 2' - 7 - 2' -|3' - - - - - - -|- . . . . . 1'* ." },
    } } },
    order: ['A'],
  },
};

/* ---------- 编译：文字谱 → 事件 ---------- */
const split = s => s.trim().match(/\([^)]*\)|\S+/g) || [];
/** 一小节文字 → [{t,d,tok}]，t/d 以小节为 1 */
function parseBar(str, carry) {
  const out = [], toks = split(str), n = toks.length;
  const put = (list, t0, w) => { const k = list.length; list.forEach((tok, i) => { const t = t0 + i * w / k; if (tok[0] === '(') return put(split(tok.slice(1, -1)), t, w / k); if (tok === '.') { carry.e = null; return; } if (tok === '-') { if (carry.e) carry.e.d += w / k; return; } const e = { t, d: w / k, tok }; carry.e = e; out.push(e); }); };
  put(toks, 0, 1); return { ev: out, n };
}
export function parseChord(sym, mode) {
  const m = /^([#b]?)([1-7])(.*)$/.exec(sym); if (!m || !QUAL[m[3]]) throw new Error('和弦写错：' + sym);
  return { root: MODE[mode][m[2] - 1] + acc(m[1]), iv: QUAL[m[3]], sym };
}
const degree = (tok, key, mode) => {
  const m = /^([#b]?)([1-7])([',]*)([*!~\\]*)$/.exec(tok); if (!m) throw new Error('音符写错：' + tok);
  let o = 0; for (const c of m[3]) o += c === "'" ? 12 : -12; return { midi: key + MODE[mode][m[2] - 1] + acc(m[1]) + o, chroma: !!m[1], stac: m[4].includes('*'), acc: m[4].includes('!'), slide: m[4].includes('~'), fall: m[4].includes('\\') };
};
const place = (pc, lo) => lo + (((pc - lo) % 12) + 12) % 12;

/** 把一首曲子编译成 {bars:[{sec,start,ev:[…]}], tracks:{名字:{gain,pan,…}}}；ev.t/d 单位是拍 */
export function compile(id) {
  const S = SONGS[id], B = S.beats, bars = [], tracks = {}, swing = S.swing || 0.5;
  const warp = t => { const b = Math.floor(t + 1e-6), f = t - b; return swing === 0.5 ? t : b + (f < 0.5 ? f * swing / 0.5 : swing + (f - 0.5) * (1 - swing) / 0.5); };
  const starts = [];
  for (const sid of S.order) {
    const sec = S.sections[sid], key = S.key + (sec.shift || 0), ch = sec.chords.trim().split(/\s+/).map(c => c.split('/').map(x => parseChord(x, S.mode))), N = ch.length, first = bars.length; starts.push(first);
    for (let i = 0; i < N; i++) bars.push({ sec: sid, start: i === 0, key, chords: ch[i], ev: [] });
    const at = (i, u) => { const c = ch[((i % N) + N) % N]; return c[Math.min(c.length - 1, Math.floor(u * c.length + 1e-6))]; };
    const names = new Set([...Object.keys(S.band), ...Object.keys(sec.tracks)]);
    for (const name of names) {
      const over = sec.tracks[name], base = S.band[name]; if (over === null) continue; const T = { ...(base || {}), ...(over || {}) };
      const tk = tracks[name] || (tracks[name] = { name, gain: base ? base.gain : T.gain, pan: T.pan || 0, int: base ? base.int || null : T.int || null, spin: T.spin || 0, role: T.role || 'perc' });
      const rel = Math.pow(10, (T.gain - tk.gain) / 20), src = (T.notes || T.pat).split('|'), carry = { e: null }; if (T.notes && src.length !== N) throw new Error(`${id}.${sid}.${name} 小节数 ${src.length}≠${N}`);
      const alt = T.alt || (T.inst ? [[T.inst, T.oct || 0]] : null);
      for (let i = 0; i < N; i++) {
        let line = src[i % src.length]; if (T.chord && ch[i].length === 2 && /^\s*x( -)+\s*$/.test(line)) { const q = split(line); q[q.length / 2] = 'x'; line = q.join(' '); } // 小节中间换和弦：长音垫子跟着换
        const { ev, n } = parseBar(line, carry); if (n !== 1 && n % B && (n * 2) % B) throw new Error(`${id}.${sid}.${name} 第 ${i + 1} 小节 ${n} 格`); if (T.notes && n !== 1 && n !== B * 2) throw new Error(`${id}.${sid}.${name} 第 ${i + 1} 小节 ${n} 格`);
        for (const e of ev) {
          const beat = e.t * B, c = at(i, e.t), down = Math.abs(beat % 1) < 1e-6, o = { src: e, t: warp(beat), name, role: tk.role, vel: rel * (down ? 1 : 0.88) * (beat < 0.01 ? 1.08 : 1) };
          const push = x => bars[first + i].ev.push(x);
          if (T.drum) { push({ ...o, drum: T.drum, vel: o.vel * (e.tok === 'X' ? 1.3 : e.tok === 'o' ? 0.55 : 1) }); continue; }
          const stac = e.tok.includes('*'), body = e.tok.replace('*', '');
          if (T.notes) { const g = degree(e.tok, key, S.mode); push({ ...o, alt, midi: g.midi, stac: g.stac, slide: g.slide, fall: g.fall, chroma: g.chroma, vel: o.vel * (g.acc ? 1.35 : 1) }); }
          else if (T.arp) { const pc = c.iv.map(x => place(key + c.root + x, T.lo)).sort((a, b) => a - b), k = +body; push({ ...o, alt, midi: pc[k % pc.length] + 12 * Math.floor(k / pc.length), stac }); }
          else if (T.chord) { const iv = c.iv.length > 3 ? [c.iv[0], c.iv[1], c.iv[3]] : c.iv; iv.map(x => place(key + c.root + x, T.lo)).sort((a, b) => a - b).forEach((m, k) => push({ ...o, alt, midi: m, stac, vel: o.vel * 0.62, strum: k * 0.006 })); }
          else { // 低音
            const root = place(key + c.root, T.lo); let m = root; if (body === 'o') m += 12; else if (body === 'L') { const nx = i === N - 1 ? parseChord(S.sections[S.order[(starts.length) % S.order.length]].chords.trim().split(/\s+/)[0].split('/')[0], S.mode) : at(i + 1, 0), r2 = place(key + nx.root, T.lo); m = r2 === root ? root - 5 : r2 - 1; if (m < T.lo - 5) m += 12; } else if (body !== 'R') { const q = body === '3' ? c.iv[1] : body === '5' ? c.iv[2] : c.iv[3] ?? c.iv[2]; m = root + q; if (m > T.lo + 12) m -= 12; }
            push({ ...o, alt, midi: m, stac, lead: body === 'L' }); }
        }
      }
    }
  }
  // 时值要等延音线都连完再算
  for (const b of bars) { for (const e of b.ev) { const d = e.src.d * B; e.d = e.stac ? Math.min(0.24, d * 0.55) : d; delete e.src; } b.ev.sort((x, y) => x.t - y.t); }
  return { id, vol: Math.pow(10, (S.vol || 0) / 20), bpm: S.bpm, beats: B, key: S.key, mode: S.mode, wet: S.wet, once: !!S.once, bars, tracks: Object.values(tracks) };
}
/** 用到的全部样本键（给加载器） */
export function keysOf(song, noteKey) {
  const K = new Set(); for (const b of song.bars) for (const e of b.ev) { if (e.drum) K.add('d:' + e.drum); else for (const [inst, oct] of e.alt) K.add(noteKey(inst, e.midi + 12 * oct)); } return [...K];
}
export const scaleOf = mode => MODE[mode] || MAJ;
