// 第一关《越库》：把 5 个区段首尾相接拼成一整座塔。区段用局部坐标，见 docs/CONTRACT.md
import z1 from './level/zone1.js'; import z2 from './level/zone2.js'; import z3 from './level/zone3.js'; import z4 from './level/zone4.js'; import z5 from './level/zone5.js';
import { assemble } from './level/assemble.js';
export const level1 = assemble([z1, z2, z3, z4, z5], { id: 'level1', name: '第一关 · 越库' });
export default level1;
