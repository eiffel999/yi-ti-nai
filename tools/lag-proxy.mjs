// 模拟异地网络：node tools/lag-proxy.mjs <监听端口> <目标端口> <单程延迟ms> <抖动ms>
import net from 'node:net'; const [lp, tp, lag, jit] = process.argv.slice(2).map(Number);
export function lagProxy(lp, tp, lag, jit) { const pipe = (a, b) => { let last = 0; a.on('data', d => { const at = Math.max(last, performance.now() + lag + Math.random() * jit); last = at; setTimeout(() => b.writable && b.write(d), at - performance.now()); }); a.on('close', () => setTimeout(() => b.destroy(), lag)); a.on('error', () => {}); };
  return net.createServer(c => { const s = net.connect(tp, '127.0.0.1'); c.setNoDelay(); s.setNoDelay(); pipe(c, s); pipe(s, c); }).listen(lp, '127.0.0.1'); }
if (process.argv[1]?.endsWith('lag-proxy.mjs')) lagProxy(lp, tp, lag || 0, jit || 0);
