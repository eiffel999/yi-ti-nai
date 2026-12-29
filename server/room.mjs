// 房间：大厅、权威物理循环、快照广播、统计。一台主机一个房间。
import { randomBytes } from 'node:crypto';
import { compileLevel, createState, addPlayer, removePlayer, step, packState, unpackState, linksOf, linkPath, respawnTeam } from '../shared/sim.js';
import { MAX_PLAYERS, TICK_RATE, FLAVORS, BTN } from '../shared/constants.js';

const TICK_MS = 1000 / TICK_RATE, SNAP_EVERY = 2, ZERO = { mx: 0, mz: 0, b: 0 };
const int = (v, a, b) => Math.max(a, Math.min(b, Math.trunc(+v) || 0));
const clean = (v, n) => String(v ?? '').replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e]/g, '').trim().slice(0, n);
const newStat = () => ({ jumps: 0, falls: 0, anchor: 0, reel: 0, hang: 0, reeling: 0, peak: 0 });

export class Room {
  constructor(level, { log = console.log, addresses = () => [], save = () => {}, lastCp = -1, live = null } = {}) {
    this.L = compileLevel(level); this.log = log; this.addresses = addresses;
    this.seats = new Array(MAX_PLAYERS).fill(null); // {token,name,conn,slot,ping,q:Map,last,lastTick,stat}
    this.phase = 'lobby'; this.save = save; this.lastCp = int(lastCp, -1, this.L.checkpoints.length - 1); this.opts = { checkpoints: true, sour: false, from: live ? -2 : this.lastCp }; this.live = live; this.cps = this.L.checkpoints.map((c, i) => ({ i, name: c.name || '歇脚点', y: Math.round(c.pos[1]) })); this.host = -1;
    this.beat = setInterval(() => { if (this.timer) this.persist(); this.sweep(); }, 2000); this.beat.unref?.(); this.s = null; this.evs = []; this.timer = null;
  }
  persist() { // 实时存档：整局状态写盘，主机关了重开也能从原地接着爬
    const s = this.s; if (s && this.phase === 'game' && !s.fin && s.players.some(p => p.on)) this.live = { st: packState(s), opts: { checkpoints: this.opts.checkpoints, sour: this.opts.sour }, names: this.seats.map(p => p?.name || null), y: Math.round(Math.max(...s.players.filter(p => p.on).map(p => p.y))), ms: Math.round(s.tick * TICK_MS) };
    this.save({ cp: this.lastCp, live: this.live });
  }
  parseOpts(m) { return { checkpoints: m.checkpoints !== false, sour: !!m.sour, from: m.from == null ? this.opts.from : int(m.from, this.live ? -2 : -1, this.cps.length - 1) }; }
  sweep() { // 心跳：网络断了但没告别的人，9 秒后清掉座位，免得占着位置拖累全队
    const now = Date.now(); for (const p of this.online()) { if (now - p.conn.seen > 9000) { this.log(`! ${p.name} 9 秒没动静，按掉线处理`); p.conn.terminate(); this.drop(p.conn); } else try { p.conn.ping(); } catch {} }
  }
  send(c, m) { if (c && c.readyState === 1) c.send(typeof m === 'string' ? m : JSON.stringify(m)); }
  all(m) { const x = JSON.stringify(m); for (const p of this.seats) if (p?.conn) this.send(p.conn, x); }
  online() { return this.seats.filter(p => p?.conn); }
  lobby() {
    if (!(this.seats[this.host]?.conn)) this.host = this.seats.findIndex(p => p?.conn);
    const players = this.seats.map(p => p?.conn ? { slot: p.slot, name: p.name, model: p.model, ping: p.ping, host: p.slot === this.host } : null), addresses = this.addresses();
    for (const p of this.online()) this.send(p.conn, { t: 'lobby', you: p.slot, host: this.host, players, opts: this.opts, phase: this.phase, addresses, cps: this.cps, lastCp: this.lastCp, live: this.live && { y: this.live.y, ms: this.live.ms } });
  }
  connect(conn) {
    conn.seat = null; conn.seen = Date.now(); conn.on('pong', () => { conn.seen = Date.now(); }); let budget = 0, stamp = Date.now();
    conn.on('message', (d, bin) => {
      const now = conn.seen = Date.now(); if (now - stamp > 1000) { stamp = now; budget = 0; } if (++budget > 1500) return; // 网络卡完会一口气涌来，多的丢掉就好，别踢人
      let m; try { m = JSON.parse(d); } catch { return; } if (m && typeof m === 'object') try { this.onMsg(conn, m); } catch (e) { this.log('消息处理出错', e); }
    });
    conn.on('close', (code) => { if (conn.seat) this.log(`  （${conn.seat.name} 断开，代码 ${code}）`); this.drop(conn); }); conn.on('error', () => {});
  }
  onMsg(conn, m) {
    const p = conn.seat;
    if (m.t === 'ping') { if (p) p.ping = int(m.r, 0, 9999); return this.send(conn, { t: 'pong', c: m.c, k: this.s?.tick || 0 }); }
    if (m.t === 'join') return p ? 0 : this.join(conn, m);
    if (!p) return;
    if (m.t === 'in') { if (!Array.isArray(m.a) || !this.s) return;
      for (const a of m.a.slice(0, 40)) { if (!Array.isArray(a)) continue; const k = int(a[0], 0, 1e9), v = { mx: int(a[1], -127, 127), mz: int(a[2], -127, 127), b: int(a[3], 0, 15) };
        if (k > this.s.tick + 180) continue; if (k > p.lastTick) p.lastTick = k; if (k > this.s.tick) p.q.set(k, v); else { p.late++; if (k >= p.lk) { p.last = v; p.lk = k; } } }
      return; }
    if (m.t === 'emote') { const now = Date.now(); if (now - (p.et || 0) < 350) return; p.et = now; return this.all({ t: 'emote', s: p.slot, id: int(m.id, 1, 5) }); }
    if (m.t === 'chat') { const now = Date.now(), x = clean(m.x, 60); if (!x || now - (p.ct || 0) < 400) return; p.ct = now; return this.all({ t: 'chat', s: p.slot, n: p.name, x }); }
    if (m.t === 'leave') { this.drop(conn, true); return conn.close(1000, 'leave'); }
    if (p.slot !== this.host) return;
    if (m.t === 'opts' && this.phase === 'lobby') { this.opts = this.parseOpts(m); return this.lobby(); }
    if (m.t === 'start' && this.phase === 'lobby') { this.opts = this.parseOpts(m); return this.start(this.opts.from); }
    if (m.t === 'restart' && this.phase !== 'lobby') return this.start();
    if (m.t === 'toLobby' && this.phase !== 'lobby') { this.persist(); this.stop(); this.phase = 'lobby'; this.s = null; this.opts.from = this.live ? -2 : this.lastCp; return this.lobby(); }
  }
  join(conn, m) {
    let slot = this.seats.findIndex(p => p && m.token && p.token === m.token); // 断线重连：回到原座位
    if (slot >= 0 && this.seats[slot].conn) { const old = this.seats[slot].conn; old.seat = null; this.seats[slot].conn = null; old.close(4001, '别处登录'); if (this.s?.players[slot].on) removePlayer(this.s, slot); }
    const nm = clean(m.name, 10); if (slot < 0 && nm && this.phase !== 'lobby') slot = this.seats.findIndex(p => p && !p.conn && p.name === nm); // 换了浏览器也能按名字认回座位
    if (slot < 0) { const w = int(m.slot ?? -1, -1, 3); if (w >= 0 && !this.seats[w]?.conn) slot = w; }
    if (slot < 0 && nm && this.phase === 'lobby' && this.live) slot = this.live.names.findIndex((n, i) => n === nm && !this.seats[i]);
    if (slot < 0) slot = this.seats.findIndex(p => !p); if (slot < 0) slot = this.seats.findIndex(p => !p.conn);
    if (slot < 0) { this.send(conn, { t: 'full' }); return conn.close(4000, 'full'); }
    const old = this.seats[slot], same = old && (old.token === m.token || (this.phase !== 'lobby' && old.name === nm));
    const p = this.seats[slot] = { slot, token: same ? old.token : randomBytes(12).toString('hex'), name: clean(m.name, 10) || FLAVORS[slot].name, conn, ping: 0, q: new Map(), last: ZERO, lk: -1, lastTick: 0, late: 0, stat: same ? old.stat : newStat() };
    p.model = typeof m.model === 'string' && /^[a-z0-9-]{1,16}$/.test(m.model) ? m.model : 'carton';
    conn.seat = p; if (conn.local || this.host < 0 || !this.seats[this.host]?.conn) this.host = slot;
    this.send(conn, { t: 'hi', slot, token: p.token }); this.log(`+ ${p.name} 进来了（${slot + 1} 号位）`);
    if (this.s) { addPlayer(this.L, this.s, slot); this.send(conn, { t: 'go', opts: this.opts, st: packState(this.s), join: 1 }); if (!this.timer) this.loop(); }
    this.lobby(); this.all({ t: 'who', s: slot, n: p.name, on: 1 });
  }
  drop(conn, forget) {
    const p = conn.seat; if (!p) return; conn.seat = null; if (p.conn !== conn) return; p.conn = null; p.q.clear(); p.last = ZERO;
    if (this.s?.players[p.slot].on) removePlayer(this.s, p.slot);
    this.log(`- ${p.name} 走了`); this.all({ t: 'who', s: p.slot, n: p.name, on: 0 });
    if (forget || this.phase === 'lobby') this.seats[p.slot] = null;
    if (!this.online().length) { this.stop(); if (this.phase !== 'lobby') { this.log('人都走光了，进度给你们留着，重连就能接着爬'); } }
    this.lobby();
  }
  start(from = -1) {
    this.stop(); const R = from === -2 && this.live; if (R) this.opts = { ...R.opts, from: -2 }; this.s = R ? unpackState(R.st) : createState(this.L, this.opts); this.phase = 'game'; this.evs = [];
    for (let i = 0; i < MAX_PLAYERS; i++) { const p = this.seats[i]; if (p && !p.conn) this.seats[i] = null; else if (p) { p.q.clear(); p.last = ZERO; p.lk = -1; p.lastTick = 0; p.late = 0; p.stat = newStat(); if (!R) this.s.players[i].on = 1; else if (!this.s.players[i].on) addPlayer(this.L, this.s, i); } }
    if (R) { for (let i = 0; i < MAX_PLAYERS; i++) if (this.s.players[i].on && !this.seats[i]) removePlayer(this.s, i); this.s.rst = 0; this.all({ t: 'go', opts: this.opts, st: packState(this.s) }); this.lobby(); this.loop(); return this.log(`接着爬！从 ${R.y} 米继续`); }
    if (this.opts.checkpoints && from >= 0) this.s.cp = from;
    if (process.env.YTN_CP) this.s.cp = +process.env.YTN_CP; // 测试用：从第几个存档点开始
    respawnTeam(this.L, this.s); this.s.falls = 0; if (this.s.cp >= 0) this.s.sy = this.L.checkpoints[this.s.cp].pos[1] - 14;
    if (process.env.YTN_FIN) this.s.players.forEach((p, i) => { const f = this.L.finish.pos; p.x = f[0] + i - 1.5; p.y = f[1] + 1; p.z = f[2]; }); // 测试用：直接站到终点
    this.all({ t: 'go', opts: this.opts, st: packState(this.s) }); this.lobby(); this.loop(); this.log('开爬！');
  }
  stop() { clearTimeout(this.timer); this.timer = null; }
  loop() {
    this.stop(); let next = performance.now();
    const run = () => {
      const now = performance.now(); if (now - next > 500) next = now - TICK_MS; // 电脑睡眠/卡顿后不追帧
      while (next <= now) { this.tick(); next += TICK_MS; if (!this.s) return; }
      this.timer = setTimeout(run, 2);
    }; run();
  }
  tick() {
    const s = this.s, k = s.tick + 1, ins = [];
    for (let i = 0; i < MAX_PLAYERS; i++) { const p = this.seats[i]; if (!p?.conn) { ins.push(ZERO); continue; }
      const v = p.q.get(k); if (v) { p.last = v; p.lk = k; p.q.delete(k); } else if (k - p.lk > 40) p.last = ZERO; ins.push(p.last); }
    const ev = []; step(this.L, s, ins, ev);
    for (const e of ev) { e.k = s.tick; this.evs.push(e); if (e.t === 'checkpoint') { this.lastCp = e.i; this.persist(); this.log('存档点：' + this.cps[e.i].name); } if (e.t === 'finish') { this.lastCp = -1; this.live = null; this.save({ cp: -1, live: null }); } }
    this.stats(ins, ev);
    if (s.fin && this.phase === 'game') { this.phase = 'finished'; this.all({ t: 'fin', ms: Math.round(s.fin * TICK_MS), falls: s.falls, players: this.seats.filter(Boolean).map(p => ({ slot: p.slot, name: p.name, jumps: p.stat.jumps, falls: p.stat.falls, anchorSec: Math.round(p.stat.anchor / TICK_RATE), reelCount: p.stat.reel, hangSec: Math.round(p.stat.hang / TICK_RATE) })) }); this.log('通关！用时 ' + (s.fin / TICK_RATE).toFixed(1) + ' 秒'); }
    if (s.tick % SNAP_EVERY === 0) {
      const st = JSON.stringify(packState(s)), io = JSON.stringify(ins.map(v => [v.mx, v.mz, v.b])), evs = JSON.stringify(this.evs); this.evs = [];
      for (const p of this.online()) if (p.conn.bufferedAmount < 60000) this.send(p.conn, `{"t":"s","m":${p.lastTick - s.tick},"st":${st},"in":${io},"ev":${evs}}`);
    }
    if (s.tick % 60 === 0) { this.all({ t: 'pings', p: this.seats.map(p => p?.conn ? p.ping : -1) }); for (const p of this.online()) for (const q of p.q.keys()) if (q <= s.tick) p.q.delete(q); }
  }
  stats(ins, ev) {
    const s = this.s, taut = new Set(); if (s.tick % 6 === 0) for (const l of linksOf(s)) { const a = s.players[l.a], b = s.players[l.b]; if (linkPath(this.L, s, a, b).d > s.len[l.i] - 0.1) { taut.add(a.y < b.y ? l.a : l.b); } }
    for (const e of ev) if (e.t === 'jump' && this.seats[e.s]) this.seats[e.s].stat.jumps++;
    for (let i = 0; i < MAX_PLAYERS; i++) { const p = this.seats[i], q = s.players[i]; if (!p || !q.on || s.fin) continue; const t = p.stat;
      if (q.anc) t.anchor++; if (q.reel && !t.reeling) t.reel++; t.reeling = q.reel; if (!q.gr && taut.has(i)) t.hang += 6;
      if (q.gr) { if (t.peak - q.y > 5) t.falls++; t.peak = q.y; } }
  }
}
