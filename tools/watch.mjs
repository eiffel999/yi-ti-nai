// 直播模式：node tools/watch.mjs [端口=7790] [存档点序号]
// 浏览器打开 http://localhost:7790/?dev=观众&nolock&auto 就能看四个机器人联机爬塔；按 WASD/空格等随时接管 1 号位，松手 2 秒后机器人接回去。
if (process.argv[3]) process.env.YTN_CP = process.argv[3];
const { default: http } = await import('node:http'); const { fileURLToPath } = await import('node:url'); const { WebSocketServer } = await import('ws'); const { serveStatic } = await import('../server/static.mjs'); const { Room } = await import('../server/room.mjs'); const { Net } = await import('../client/net.js'); const { compileLevel } = await import('../shared/sim.js'); const { TeamBot } = await import('./team-bot.mjs'); const { default: level } = await import('../shared/level1.js');
const port = +process.argv[2] || 7790, root = fileURLToPath(new URL('..', import.meta.url)), Z = { mx: 0, mz: 0, b: 0 };
const room = new Room(level, {}), srv = http.createServer((q, r) => { if (q.url === '/') return r.writeHead(302, { Location: '/?dev=%E8%A7%82%E4%BC%97&nolock&auto' }).end(); serveStatic(root, q, r); }).listen(port, '127.0.0.1', () => console.log('直播开了 http://localhost:' + port));
new WebSocketServer({ server: srv, path: '/ws', perMessageDeflate: false }).on('connection', c => room.connect(c));
const L = compileLevel(level); let bot = new TeamBot(compileLevel(level), { seed: 5 }), ins = [], bots = [], seen = -1, last = performance.now(), doneAt = 0;
const seat = () => { bots = [1, 2, 3].map(i => { const n = new Net(L, { close: () => {} }); n.connect(`ws://127.0.0.1:${port}/ws`, { name: ['', '机器莓', '机器巧', '机器茶'][i], slot: i }); return n; }); };
setInterval(() => {
  const now = performance.now(), dt = (now - last) / 1000; last = now; const viewer = room.seats[0]?.conn;
  if (viewer && !bots.length) seat(); if (viewer && bots.length && room.phase === 'lobby' && room.online().length === 4) { bot = new TeamBot(compileLevel(level), { seed: Math.floor(now) % 97 + 1 }); room.start(); }
  if (!room.s) return; if (room.s.fin) { doneAt ||= now; if (now - doneAt > 20000) { doneAt = 0; bot = new TeamBot(compileLevel(level), { seed: Math.floor(now) % 97 + 1 }); room.start(); } }
  if (room.s.tick !== seen) { seen = room.s.tick; try { ins = bot.act(room.s); } catch (e) { console.log('机器人出错', e.message); } const v = ins[0] || Z; if (viewer) room.send(viewer, { t: 'auto', v: [v.mx, v.mz, v.b] }); }
  for (const n of bots) n.update(dt, () => ins[n.slot] || Z);
}, 6);
