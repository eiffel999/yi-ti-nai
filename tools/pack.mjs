// 打包：npm run pack → 生成 dist/一提奶/（自带 node 运行环境，拷到任何 Windows 电脑都能开房）
import { copyFileSync, mkdirSync, rmSync, existsSync, writeFileSync, readFileSync, readdirSync, statSync } from 'node:fs'; import { join } from 'node:path'; import { fileURLToPath } from 'node:url';
// Node 的 cpSync 在中文路径下会直接崩溃，这里自己递归复制
const cpSync = (a, b, o = {}) => { if (o.filter && !o.filter(a)) return; if (statSync(a).isDirectory()) { mkdirSync(b, { recursive: true }); for (const n of readdirSync(a)) cpSync(join(a, n), join(b, n), o); } else copyFileSync(a, b); };
const root = fileURLToPath(new URL('..', import.meta.url)), out = join(root, process.argv[2] || 'dist/一提奶'), mark = join(out, '.yi-ti-nai-pack');
if (existsSync(out)) { if (!existsSync(mark)) { console.error('已有同名文件夹但不是本脚本生成的，先挪走它'); process.exit(1); } rmSync(out, { recursive: true }); }
mkdirSync(join(out, 'runtime'), { recursive: true }); writeFileSync(mark, '');
cpSync(join(root, 'shared'), join(out, 'shared'), { recursive: true }); cpSync(join(root, 'server'), join(out, 'server'), { recursive: true });
cpSync(join(root, 'client'), join(out, 'client'), { recursive: true, filter: s => !/[\\/]client[\\/]dev([\\/]|$)/.test(s) && !s.endsWith('.md') });
mkdirSync(join(out, 'node_modules')); cpSync(join(root, 'node_modules', 'ws'), join(out, 'node_modules', 'ws'), { recursive: true });
cpSync(process.execPath, join(out, 'runtime', 'node.exe')); for (const f of ['开房间.bat', '怎么玩.txt', 'LICENSE']) cpSync(join(root, f), join(out, f));
writeFileSync(join(out, 'package.json'), JSON.stringify({ name: 'yi-ti-nai', version: JSON.parse(readFileSync(join(root, 'package.json'))).version, private: true, type: 'module' }, null, 2));
cpSync(join(root, 'tools', 'LICENSE-node.txt'), join(out, 'runtime', 'LICENSE-node.txt'));
const size = d => readdirSync(d, { withFileTypes: true }).reduce((a, e) => a + (e.isDirectory() ? size(join(d, e.name)) : statSync(join(d, e.name)).size), 0); console.log('打包完成', out, (size(out) / 1048576).toFixed(0) + ' MB');
