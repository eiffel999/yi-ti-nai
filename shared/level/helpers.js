// 关卡小工具。坐标：y 向上，单位米。plat 按“顶面高度”摆放，最顺手。
/** 平台：x,z 中心；top 顶面高度；w,d 长宽；o 里放 h 厚度、mat 材质和任意机关属性 */
export const plat = (id, x, top, z, w, d, o = {}) => { const { h = 0.5, ...r } = o; return { id, type: 'box', pos: [x, top - h / 2, z], size: [w, h, d], mat: 'steel', ...r }; };
/** 圆台：r 半径 */
export const disc = (id, x, top, z, r, o = {}) => { const { h = 0.5, ...q } = o; return { id, type: 'cyl', pos: [x, top - h / 2, z], size: [r, h], mat: 'steel', ...q }; };
/** 任意盒子，pos 是中心 */
export const box = (id, pos, size, o = {}) => ({ id, type: 'box', pos, size, mat: 'steel', ...o });
