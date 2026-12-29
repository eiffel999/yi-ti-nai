// 额外角色（四盒原版奶之外的皮肤）。默认没有，加一个只要两步：
// 1. 在 skins/ 下建个文件夹，放模型（接口见 ../render/looks/README.md）和四张立绘（对应座位 0~3，透明底 PNG）；
// 2. 在顶上 import，再往数组里加一行：
//    import { build } from './cheese/cheese.js';
//    { id: 'cheese', name: '奶酪', build, art: seat => `/skins/cheese/${seat}.png` },
// id 只能用小写字母、数字和减号。请只提交你自己原创、或者拿到授权的角色。
export default [];
