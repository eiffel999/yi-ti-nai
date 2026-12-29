// 《一提奶》主机。node server/server.mjs [端口]
import http from 'node:http'; import os from 'node:os'; import { fileURLToPath } from 'node:url'; import { spawn } from 'node:child_process';
import { appendFileSync, readFileSync, writeFileSync, renameSync } from 'node:fs'; import { join } from 'node:path';
import { WebSocketServer } from 'ws'; import { serveStatic } from './static.mjs'; import { Room } from './room.mjs'; import level1 from '../shared/level1.js';
const args = process.argv.slice(2), port = +(args.find(a => /^\d+$/.test(a)) || process.env.PORT || 7777), root = fileURLToPath(new URL('..', import.meta.url));

const VPN = /uu|radmin|zerotier|tailscale|easytier|oray|蒲公英|pgy|hamachi|leigod|wintun|n2n|vnt|wireguard|openvpn|tap/i;
function addresses() {
  const r = []; for (const [name, list] of Object.entries(os.networkInterfaces())) for (const a of list) {
    if (a.family !== 'IPv4' || a.internal || /^(169\.254|198\.1[89])\./.test(a.address) || /cfw|clash|meta|vmware|vethernet|virtualbox/i.test(name)) continue;
    const vpn = VPN.test(name) || /^(26|25|100)\./.test(a.address); r.push({ url: `http://${a.address}:${port}`, label: (vpn ? '虚拟局域网' : /wlan|wi-?fi/i.test(name) ? '同一个 Wi-Fi' : '网卡') + '：' + name, vpn });
  } return r.sort((a, b) => b.vpn - a.vpn);
}
const logFile = join(root, '日志.txt'), saveFile = join(root, '存档.json');
const log = (...a) => { const x = a.map(v => v instanceof Error ? v.stack : String(v)).join(' '); console.log(x); try { appendFileSync(logFile, new Date().toLocaleString('zh-CN') + '  ' + x + '\r\n'); } catch {} };
process.on('uncaughtException', e => log('主机出错（已扛住）', e)); process.on('unhandledRejection', e => log('主机出错（已扛住）', e));
let sv = {}; try { sv = JSON.parse(readFileSync(saveFile, 'utf8')) || {}; } catch {} const lastCp = sv.cp ?? -1, live = Array.isArray(sv.live?.st) && sv.live.st.length === 6 && Array.isArray(sv.live.names) ? sv.live : null;
const room = new Room(level1, { addresses, log, lastCp, live, save: o => { const x = JSON.stringify({ ...o, at: new Date().toLocaleString('zh-CN') }); try { writeFileSync(saveFile + '.tmp', x); renameSync(saveFile + '.tmp', saveFile); } catch { try { writeFileSync(saveFile, x); } catch {} } } });
let reports = 0; const onReport = (q, r) => { let b = ''; q.on('data', d => { b += d; if (b.length > 2000) q.destroy(); }); q.on('end', () => { if (reports++ < 300) log('[' + (q.socket.remoteAddress || '').replace('::ffff:', '') + '] ' + b.replace(/[\r\n]+/g, ' / ')); r.writeHead(204).end(); }); };
const srv = http.createServer((q, r) => { if (q.method === 'POST' && q.url === '/report') return onReport(q, r); if (q.method !== 'GET' && q.method !== 'HEAD') return r.writeHead(405).end(); if (q.url === '/health') return r.writeHead(200, { 'Content-Type': 'application/json' }).end('{"game":"yi-ti-nai"}'); serveStatic(root, q, r); });
const wss = new WebSocketServer({ server: srv, path: '/ws', maxPayload: 8192, perMessageDeflate: false });
wss.on('error', () => {}); // 端口被占时由下面 srv 的 error 统一处理
wss.on('connection', (c, q) => { const f = a => (a || '').replace('::ffff:', ''); c.local = f(q.socket.remoteAddress) === f(q.socket.localAddress); room.connect(c); });
const openUrl = () => { if (!args.includes('--open')) return; const u = `http://localhost:${port}`, [c, a] = { win32: ['cmd', ['/c', 'start', '', u]], darwin: ['open', [u]] }[process.platform] || ['xdg-open', [u]]; const p = spawn(c, a, { detached: true, stdio: 'ignore' }); p.on('error', () => {}); p.unref(); };
srv.on('error', async e => {
  if (e.code !== 'EADDRINUSE') { console.error('主机启动失败：', e.message); process.exit(1); }
  const mine = await fetch(`http://127.0.0.1:${port}/health`).then(r => r.json()).then(j => j.game === 'yi-ti-nai').catch(() => false);
  console.log(mine ? '主机已经开着了，直接打开游戏。' : `端口 ${port} 被别的程序占了，换一个：node server/server.mjs 7778`); if (mine) openUrl(); process.exit(mine ? 0 : 1);
});
srv.listen(port, '0.0.0.0', () => { log('—— 主机启动 ——');
  console.log('\n  《一提奶》主机已开。这个黑窗口别关，关了大家都得掉。\n\n  你自己打开：  http://localhost:' + port + '\n\n  发给同学（浏览器打开，挑你们虚拟局域网那一条）：');
  const a = addresses(); a.forEach(x => console.log('    ' + x.url + '   ' + x.label)); if (!a.length) console.log('    （没找到可用网卡，先把虚拟局域网连上）'); console.log(''); openUrl();
});
