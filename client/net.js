// 联机客户端：本地预测 + 服务器快照回滚重算 + 误差平滑。不碰 DOM，Node 里也能跑（测试用）。
import { step, cloneState, unpackState } from '../shared/sim.js';
import { DT, TICK_RATE, MAX_PLAYERS } from '../shared/constants.js';
const OWN = new Set(['jump', 'land', 'ledge', 'bounce']), ZERO = { mx: 0, mz: 0, b: 0 };

export class Net {
  constructor(L, on = {}) {
    this.L = L; this.on = on; this.slot = -1; this.ws = null; this.rtt = 60; this.cur = null; this.prev = null; this.acc = 0;
    this.mine = new Map(); this.others = new Array(MAX_PLAYERS).fill(ZERO); this.out = []; this.off = Array.from({ length: MAX_PLAYERS }, () => ({ x: 0, y: 0, z: 0 }));
    this.margin = 4; this.lastSnap = 0; this.stats = { snaps: 0, corr: 0, big: 0, resync: 0 }; this.now = () => performance.now();
  }
  connect(url, hello) {
    // 旧连接的 close 可能晚于新连接的 open，不能让它清掉新心跳或覆盖新快照。
    const old = this.ws;
    clearInterval(this.pt);
    const ws = this.ws = new WebSocket(url);
    old?.close();
    this.lastSnap = this.now();
    this.seen = 0;
    this.rtt = 60;
    const timeout = setTimeout(() => { if (this.ws === ws && ws.readyState === 0) this.lose(); }, 6000);
    ws.onopen = () => {
      clearTimeout(timeout);
      if (this.ws !== ws) return;
      this.tx({ t: 'join', ...hello });
      this.ping();
      this.pt = setInterval(() => this.ping(), 1000);
    };
    ws.onmessage = e => { if (this.ws === ws) this.rx(JSON.parse(e.data)); };
    ws.onclose = e => {
      clearTimeout(timeout);
      if (this.ws !== ws) return;
      clearInterval(this.pt);
      this.ws = null;
      this.on.close?.(e.code);
    };
    ws.onerror = () => {};
  }
  lose() { const w = this.ws; if (!w) return; this.ws = null; clearInterval(this.pt); try { w.close(); } catch {} this.on.close?.(4002); } // 线路死了：不等浏览器慢慢超时，直接断开重连
  close() { const w = this.ws; this.ws = null; clearInterval(this.pt); if (w) { try { w.send('{"t":"leave"}'); } catch {} w.close(); } }
  tx(m) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(m)); }
  ping() { this.tx({ t: 'ping', c: this.now(), r: Math.round(this.rtt) }); }
  rx(m) {
    if (m.t === 's') { if (this.pend) m.ev = this.pend.ev.concat(m.ev); this.pend = m; this.lastSnap = this.now(); return; } // 只留最新快照，事件攒着；update() 里统一处理
    if (m.t === 'pong') { const r = this.now() - m.c; this.rtt = this.rtt * 0.7 + r * 0.3; if (!this.seen) { this.rtt = r; this.seen = 1; } return; }
    if (m.t === 'hi') this.slot = m.slot;
    if (m.t === 'go') { this.pend = null; this.reset(unpackState(m.st)); }
    this.on[m.t]?.(m);
  }
  lead() { return Math.ceil(this.rtt / 1000 * TICK_RATE) + 3; }
  reset(s) { // 从服务器状态重新起步
    this.mine.clear(); this.out.length = 0; this.others.fill(ZERO); const to = s.tick + this.lead(); this.cur = s; this.prev = cloneState(s);
    while (this.cur.tick < to) step(this.L, this.cur, [ZERO, ZERO, ZERO, ZERO]); this.prev = cloneState(this.cur); this.acc = 0; for (const o of this.off) o.x = o.y = o.z = 0; this.margin = 4; this.t0 = this.cur.tick; this.lastSnap = this.now();
  }
  inputs(k, snapK) { const a = []; for (let i = 0; i < MAX_PLAYERS; i++) a.push(i === this.slot ? this.mine.get(k) || ZERO : k - snapK > 20 ? ZERO : this.others[i]); return a; }
  snapshot(m) {
    this.stats.snaps++; if (!this.cur) return;
    const s = unpackState(m.st), target = this.cur.tick; this.others = m.in.map(v => ({ mx: v[0], mz: v[1], b: v[2] })); this.snapK = s.tick;
    if (s.tick + m.m >= (this.t0 || 0)) this.margin = this.margin * 0.85 + m.m * 0.15; // 重置后，等服务器收到新输入再采信
    if (this.mine.size > 400) for (const k of this.mine.keys()) if (k < s.tick - 60) this.mine.delete(k);
    if (target < s.tick || target - s.tick > this.lead() + 40) { this.stats.resync++; (this.stats.why ||= []).push([target - s.tick, Math.round(this.gap || 0), +this.margin.toFixed(1)]); const mine = this.mine; this.reset(s); this.mine = mine; }
    else {
      const old = this.cur, tele = s.falls !== old.falls || s.fin !== old.fin; let prev = null;
      while (s.tick < target) { if (s.tick === target - 1) prev = cloneState(s); step(this.L, s, this.inputs(s.tick + 1, this.snapK)); }
      for (let i = 0; i < MAX_PLAYERS; i++) { const a = old.players[i], b = s.players[i], o = this.off[i]; if (!a.on || !b.on || tele) { o.x = o.y = o.z = 0; continue; }
        o.x += a.x - b.x; o.y += a.y - b.y; o.z += a.z - b.z; const d = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z); if (i === this.slot) { this.stats.corr = Math.max(this.stats.corr * 0.995, d); if (d > 0.5) this.stats.big++; } if (Math.hypot(o.x, o.y, o.z) > 4) o.x = o.y = o.z = 0; }
      this.cur = s; this.prev = prev || cloneState(s);
    }
    for (const e of m.ev) if (!(e.s === this.slot && OWN.has(e.t))) this.on.event?.(e);
  }
  /** 每帧调用：dt 秒，sample() 返回当前输入 {mx,mz,b} */
  update(dt, sample) {
    if (this.pend) { const m = this.pend; this.pend = null; this.snapshot(m); }
    if (!this.cur) return; const err = this.margin - 3.5, rate = 1 + Math.max(-0.06, Math.min(0.12, -err * 0.02)); // 输入太晚到就走快一点点
    this.gap = dt * 1000; this.acc += Math.min(dt, 0.25) * rate; let n = 0;
    while (this.acc >= DT && n < 20) {
      this.acc -= DT; n++; const k = this.cur.tick + 1, inp = sample(); this.mine.set(k, inp); this.out.push([k, inp.mx, inp.mz, inp.b]);
      if (n === 1 || this.acc < DT) this.prev = cloneState(this.cur);
      const ev = []; step(this.L, this.cur, this.inputs(k, this.snapK || k), ev); for (const e of ev) if (e.s === this.slot && OWN.has(e.t)) this.on.event?.(e);
    }
    if (this.out.length) { this.tx({ t: 'in', a: this.out }); this.out = []; }
    const f = Math.exp(-dt * 11); for (const o of this.off) { o.x *= f; o.y *= f; o.z *= f; }
  }
  /** 渲染用位置（插值 + 误差平滑），写进 out */
  pos(i, out) { const a = this.prev.players[i], b = this.cur.players[i], o = this.off[i], k = Math.min(1, this.acc / DT); const far = Math.abs(a.x - b.x) + Math.abs(a.y - b.y) + Math.abs(a.z - b.z) > 3; const u = far ? 1 : k; out.x = a.x + (b.x - a.x) * u + o.x; out.y = a.y + (b.y - a.y) * u + o.y; out.z = a.z + (b.z - a.z) * u + o.z; return out; }
  tickF() { return this.cur.tick - 1 + Math.min(1, this.acc / DT); }
  silence() { return this.now() - this.lastSnap; }
}
