// 播放引擎：总线、音序器、音效播放。上下文可以是真的 AudioContext，也可以是 OfflineAudioContext（测试页用）。
import { INST, noteKey } from './instruments.js';
import { SFX, VOICE_DEF, stepGroup } from './sfx.js';
import { song, songKeys, hasAmb } from './bank.js';

const db = x => Math.pow(10, x / 20), clamp = (x, a, b) => x < a ? a : x > b ? b : x, sm = u => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); };
const MUSIC = 0.92, SFXG = 1.9; // 总平衡：音乐垫在音效下面

/** mood 名 → 曲子。关卡作者起的名字先查表，再按关键词猜，最后回退标题曲 */
const ALIAS = { title: 'title', menu: 'title', lobby: 'title', z1: 'cold', z2: 'fill', z3: 'mix', z4: 'pallet', z5: 'roof', cold: 'cold', fill: 'fill', mix: 'mix', pallet: 'pallet', roof: 'roof', factory: 'fill', warehouse: 'pallet', dawn: 'roof' };
const GUESS = [[/cold|ice|freez|fridge|frost|冷|冰/i, 'cold'], [/fill|line|belt|bottl|machine|factory|convey|assembl|灌|线/i, 'fill'], [/mix|stir|swirl|whirl|tower|cream|foam|spin|gear|blend|搅|塔/i, 'mix'], [/pallet|stack|box|carton|cardboard|crate|ware|storage|sneak|depot|码|仓|箱/i, 'pallet'], [/roof|sky|sun|dawn|morning|open|top|wind|顶|日出/i, 'roof']];
export function moodToSong(m) { if (m == null) return null; const k = String(m).toLowerCase(); if (ALIAS[k]) return ALIAS[k]; for (const [re, id] of GUESS) if (re.test(k)) return id; return 'title'; }

export class Engine {
  /** bank.get(key) → {buf:AudioBuffer, loop?} 或 undefined（还没算好） */
  constructor(ctx, bank) {
    this.ctx = ctx; this.bank = bank; this.vol = { master: 1, music: 1, sfx: 1 }; this.inten = 0.3; this.want = null; this.deck = null; this.pos = {}; this.pass = {}; this.last = {}; this.live = {}; this.nLive = 0; this.rr = {}; this.lx = this.ly = this.lz = 0; this.rx = -1; this.rz = 0; this.fin = false; this.hold = null; this.amb = null; this.stats = { notes: 0, late: 0 };
    const G = (g, to) => { const n = ctx.createGain(); n.gain.value = g; if (to) n.connect(to); return n; };
    // 限幅：先压缩后软削波，保证不破音。Chrome 的压缩器自带补偿增益，后面用 post 抵掉。
    const clip = ctx.createWaveShaper(), N = 2049, cv = new Float32Array(N); for (let i = 0; i < N; i++) { const x = (i / (N - 1) * 2 - 1) * 1.5, a = Math.abs(x); cv[i] = Math.sign(x) * (a < 0.7 ? a : 0.7 + 0.27 * Math.tanh((a - 0.7) / 0.27)); } clip.curve = cv; clip.connect(ctx.destination);
    const pre = G(1 / 1.5, clip), lim = ctx.createDynamicsCompressor(); lim.threshold.value = -7; lim.knee.value = 5; lim.ratio.value = 14; lim.attack.value = 0.002; lim.release.value = 0.16;
    this.post = G(db(-3.4), pre); lim.connect(this.post); this.master = G(1, lim);
    this.musicVol = G(MUSIC, this.master); this.duckG = G(1, this.musicVol); this.music = G(1, this.duckG);
    this.sfxVol = G(SFXG, this.master); const sc = ctx.createDynamicsCompressor(); sc.threshold.value = -14; sc.knee.value = 10; sc.ratio.value = 3.5; sc.attack.value = 0.004; sc.release.value = 0.14; this.sfxPost = G(db(-4.2), this.sfxVol); sc.connect(this.sfxPost); this.sfx = G(1, sc);
    this.revIn = G(1); this.revIn.channelCount = 1; this.revIn.channelCountMode = 'explicit'; this.mSend = G(MUSIC, this.revIn); this.mSendD = G(1, this.mSend); this.sSend = G(SFXG, this.revIn); this.revOut = G(0.9, this.master); this.hasRev = false;
  }
  sample(key) { return this.bank.get(key); }
  /** 单声道卷积 + 右声道错开 11ms：一半的开销换来差不多的宽度 */
  ensureReverb() { if (this.hasRev) return; const s = this.sample('ir'); if (!s) return; const c = this.ctx.createConvolver(); c.buffer = s.buf; this.revIn.connect(c); const mg = this.ctx.createChannelMerger(2), dl = this.ctx.createDelay(0.05); dl.delayTime.value = 0.0113; c.connect(mg, 0, 0); c.connect(dl); dl.connect(mg, 0, 1); mg.connect(this.revOut); this.hasRev = true; }
  ready(id) { const s = song(id); if (s.ok) return true; for (const k of songKeys(id)) if (!this.bank.get(k)) return false; return (s.ok = !this.bank.temp); }
  setVolumes(v) { Object.assign(this.vol, v); const c = x => Math.pow(clamp(x, 0, 1), 1.6), t = this.ctx.currentTime, S = (n, g) => n.gain.setTargetAtTime(g, t, 0.03), V = this.vol; S(this.master, c(V.master)); S(this.revOut, 0.9 * c(V.master)); S(this.musicVol, MUSIC * c(V.music)); S(this.mSend, MUSIC * c(V.music)); S(this.sfxVol, SFXG * c(V.sfx)); S(this.sSend, SFXG * c(V.sfx)); }
  setListener(p, yaw) { this.lx = p.x; this.ly = p.y; this.lz = p.z; this.rx = -Math.cos(yaw); this.rz = Math.sin(yaw); }

  /* ---------- 音乐 ---------- */
  level(tr) { return tr.int ? sm((this.inten - tr.int[0]) / (tr.int[1] - tr.int[0])) : 1; }
  setIntensity(x) { x = clamp(+x || 0, 0, 1); if (Math.abs(x - this.inten) < 0.02 && x !== 0 && x !== 1) return; if (x === this.inten) return; this.inten = x; const d = this.deck; if (d) for (const n in d.tr) { const T = d.tr[n]; if (T.def.int) T.g.gain.setTargetAtTime(T.base * this.level(T.def), this.ctx.currentTime, 0.45); } }
  makeDeck(id, t0, solo) {
    const ctx = this.ctx, S = song(id), out = ctx.createGain(), wet = ctx.createGain(), tr = {}, osc = []; out.gain.value = S.vol; wet.gain.value = S.wet; out.connect(this.music); out.connect(wet); wet.connect(this.mSendD);
    for (const def of S.tracks) { const g = ctx.createGain(), p = ctx.createStereoPanner(), base = db(def.gain); g.gain.value = base * this.level(def); p.pan.value = clamp(def.pan * 1.7, -0.8, 0.8); if (def.spin) { const o = ctx.createOscillator(), k = ctx.createGain(); o.frequency.value = def.spin; k.gain.value = 0.7; o.connect(k); k.connect(p.pan); o.start(t0); osc.push(o); } g.connect(p); p.connect(out); tr[def.name] = { g, base, def }; }
    return { id, S, out, wet, tr, osc, i: 0, played: 0, solo, bar: 60 / S.bpm * S.beats, beat: 60 / S.bpm };
  }
  killDeck(d, t, tau) { d.out.gain.setValueAtTime(d.S.vol, t); d.out.gain.setTargetAtTime(0, t, tau); d.dead = t + tau * 6 + 0.3; for (const o of d.osc) o.stop(d.dead); (this.dying || (this.dying = [])).push(d); }
  note(e, t, d, dst, inst, midi, vel) {
    const I = INST[inst], key = noteKey(inst, midi), s = this.sample(key); if (!s) return; const ctx = this.ctx, src = ctx.createBufferSource(), g = ctx.createGain(), rate = Math.pow(2, (midi - +key.slice(key.lastIndexOf(':') + 1)) / 12);
    src.buffer = s.buf; const pr = src.playbackRate; pr.value = rate; g.gain.value = vel;
    if (e.fall) { pr.setValueAtTime(rate, t); pr.exponentialRampToValueAtTime(rate * 0.45, t + d); } else if (e.slide) { pr.setValueAtTime(rate * 0.89, t); pr.exponentialRampToValueAtTime(rate, t + 0.09); }
    let end; if (I.ring) end = t + s.buf.duration / rate; else { if (s.loop) { src.loop = true; src.loopStart = s.loop[0]; src.loopEnd = s.loop[1]; } const off = t + Math.max(0.05, d - I.rel * 0.7); g.gain.setValueAtTime(vel, t); g.gain.setTargetAtTime(0, off, I.rel); end = off + I.rel * 7; }
    src.connect(g); g.connect(dst); src.start(t); src.stop(end); this.stats.notes++;
  }
  /** 把一小节一次排好；鼓声要不要进由紧张度决定，所以新声部总是从小节线进来 */
  bar(d, t) {
    const S = d.S, b = S.bars[d.i], pass = this.pass[d.id] || 0;
    for (const e of b.ev) {
      const T = d.tr[e.name]; if (d.solo && !d.solo(e, T.def)) continue; if (T.def.int && this.level(T.def) < 0.03) continue;
      const v = e.vel * (0.94 + 0.12 * Math.random()), at = t + e.t * d.beat + (e.strum || 0) + (e.t > 0.01 ? Math.random() * 0.006 : 0);
      if (e.drum) { const s = this.sample('d:' + e.drum); if (!s) continue; const src = this.ctx.createBufferSource(), g = this.ctx.createGain(); src.buffer = s.buf; src.playbackRate.value = 0.98 + 0.04 * Math.random(); g.gain.value = v; src.connect(g); g.connect(T.g); src.start(at); this.stats.notes++; continue; }
      const [inst, oct] = e.alt[pass % e.alt.length]; this.note(e, at, e.d * d.beat, T.g, inst, e.midi + 12 * oct, v);
    }
    d.played++; if (++d.i >= S.bars.length) { d.i = 0; this.pass[d.id] = pass + 1; if (S.once) d.done = true; }
  }
  hit(name, t, g) { const s = this.sample('d:' + name); if (!s) return; const src = this.ctx.createBufferSource(), v = this.ctx.createGain(); src.buffer = s.buf; v.gain.value = g; src.connect(v); v.connect(this.music); const now = this.ctx.currentTime; if (name === 'swell') { const st = t - s.buf.duration; src.start(Math.max(now, st), Math.max(0, now - st)); } else src.start(t); }
  begin(id, t, solo) { const S = song(id), d = this.makeDeck(id, t, solo); let p = this.pos[id] || 0; if (p) { while (p < S.bars.length && !S.bars[p].start) p++; p %= S.bars.length; } d.i = p; this.next = t; return (this.deck = d); }
  setZone(m) { const id = moodToSong(m); if (id === this.want) return; this.want = id; if (this.onWant && id) this.onWant(id); this.ambience(id); }
  /** 每 60ms 叫一次；look = 提前多少秒排谱 */
  tick(look = 0.32) {
    const now = this.ctx.currentTime; this.ensureReverb();
    if (this.dying) { for (const d of this.dying) if (now > d.dead) { d.out.disconnect(); d.wet.disconnect(); d.gone = 1; } this.dying = this.dying.filter(d => !d.gone); }
    if (this.fin) { // 正在放（或刚放完）通关号角：同一段里不再起音乐，换段才继续
      if (this.want === this.hold) { if (this.deck && this.deck.done && now > this.next + 1.5) { this.killDeck(this.deck, now, 0.3); this.deck = null; } if (this.deck && !this.deck.done) this.pump(now, look, true); return; }
      this.fin = false; if (this.deck) { this.killDeck(this.deck, now + 0.02, 0.25); this.deck = null; }
    }
    if (!this.deck) { if (this.want && this.ready(this.want)) this.begin(this.want, now + 0.1); else return; }
    this.pump(now, look, false);
  }
  pump(now, look, fin) {
    if (this.next < now - 0.02) { this.stats.late++; this.next = now + 0.06; } // 页面卡住过：从现在重新对齐
    while (this.next < now + look && !this.deck.done) {
      const d = this.deck; if (!fin && !this.want) { this.pos[d.id] = d.i; this.killDeck(d, this.next, 0.25); this.deck = null; return; }
      if (!fin && this.want !== d.id && d.played >= 2 && this.ready(this.want)) { // 在小节线上换段：倒放镲推进去，新曲子重拍起
        const T = this.next; this.pos[d.id] = d.id === 'title' ? 0 : d.i; this.killDeck(d, T, 0.14); this.hit('swell', T, 0.16); this.hit(this.want === 'cold' ? 'tri' : 'crash', T, 0.14); this.begin(this.want, T);
      }
      this.bar(this.deck, this.next); this.next += this.deck.bar;
    }
  }
  stopMusic(tau = 0.25) { const t = this.ctx.currentTime + 0.01; this.want = null; this.fin = false; if (this.deck) { this.killDeck(this.deck, t, tau); this.deck = null; } this.ambience(null); }
  finale() {
    const t = this.ctx.currentTime; if (this.deck) this.killDeck(this.deck, t + 0.01, 0.1); this.deck = null; this.fin = true; this.hold = this.want; this.play('finish'); // 先“锵锵锵锵—”一声，再进号角
    this.pos.finale = 0; const T = t + 1.15; for (const n of [this.duckG, this.mSendD]) { n.gain.cancelScheduledValues(t); n.gain.setTargetAtTime(1, T - 0.25, 0.04); } this.begin('finale', T); return 1.15 + song('finale').bars.length * this.deck.bar;
  }
  duck(depth, hold = 0.5) { const t = this.ctx.currentTime; for (const n of [this.duckG, this.mSendD]) { const g = n.gain; g.cancelScheduledValues(t); g.setTargetAtTime(depth, t, 0.03); g.setTargetAtTime(1, t + hold, 0.35); } }
  ambience(id) {
    const t = this.ctx.currentTime; if (this.amb && this.amb.id === id) return; if (this.amb && this.amb.src) { this.amb.g.gain.setTargetAtTime(0, t, 0.8); this.amb.src.stop(t + 5); } this.amb = null;
    if (!id || !hasAmb(id)) return; const s = this.sample('a:' + id); if (!s) { this.ambPend = id; return; } const src = this.ctx.createBufferSource(), g = this.ctx.createGain(); src.buffer = s.buf; src.loop = true; src.loopStart = 0; src.loopEnd = s.loop[1]; g.gain.value = 0; g.gain.setTargetAtTime(0.17, t, 1); src.connect(g); g.connect(this.sfxVol); src.start(); this.amb = { id, src, g };
  }

  /* ---------- 音效 ---------- */
  def(name) { return SFX[name] || (this.vd && this.vd[name]) || (() => { const m = /^(laugh|butt|dead|taunt|scream|oof)([1-4])$/.exec(name); if (!m) return null; (this.vd || (this.vd = {}))[name] = { ...VOICE_DEF(m[1]), voice: `v:${m[1]}:${m[2]}` }; return this.vd[name]; })(); }
  play(name, o) {
    if (name === 'step') name = 'step_' + stepGroup(o && o.mat); else if (name.startsWith('step:') || name.startsWith('step_')) name = 'step_' + stepGroup(name.slice(5));
    const d = this.def(name); if (!d) return false; const ctx = this.ctx, now = ctx.currentTime; if (now - (this.last[name] ?? -9) < d.gap) return false;
    let g = d.gain * (o && o.gain !== undefined ? o.gain : 1), pan = 0; const p = o && o.pos;
    if (p && !d.ui) { const dx = p.x - this.lx, dy = p.y - this.ly, dz = p.z - this.lz, D = Math.sqrt(dx * dx + dy * dy + dz * dz), ref = d.ref || 8; if (D > ref) g *= ref / (ref + 1.3 * (D - ref)) * clamp((60 - D) / 20, 0, 1); pan = clamp((dx * this.rx + dz * this.rz) / Math.max(D, 3), -1, 1) * 0.7; }
    if (g < 0.012) return false; const L = this.live[name] || (this.live[name] = []);
    if (L.length >= d.poly) { if (d.poly > 1) return false; const x = L.shift(); x.g.gain.cancelScheduledValues(now); x.g.gain.setTargetAtTime(0, now, 0.012); x.src.stop(now + 0.1); } if (this.nLive > 26 && (d.gain < 0.4)) return false;
    let k = 0; if (d.n > 1) { k = Math.floor(Math.random() * d.n); if (k === this.rr[name]) k = (k + 1) % d.n; this.rr[name] = k; }
    const s = this.sample(d.voice || `s:${name}:${k}`); if (!s) return false; this.last[name] = now;
    let rate = (o && o.rate || 1) * (1 + (Math.random() * 2 - 1) * d.j); if (d.key) { const key = this.deck ? this.deck.S.bars[Math.max(0, this.deck.i - 1)].key : 60; let sh = ((key % 12) + 12) % 12; if (sh > 6) sh -= 12; rate *= Math.pow(2, sh / 12); }
    const src = ctx.createBufferSource(), v = ctx.createGain(), pn = ctx.createStereoPanner(); src.buffer = s.buf; src.playbackRate.value = rate; v.gain.value = g; pn.pan.value = pan; src.connect(v); v.connect(pn); pn.connect(this.sfx); const w = d.wet ?? 0.1; let ws = null; if (w) { ws = ctx.createGain(); ws.gain.value = w; pn.connect(ws); ws.connect(this.sSend); }
    const me = { src, g: v }; L.push(me); this.nLive++; src.onended = () => { this.nLive--; const i = L.indexOf(me); if (i >= 0) L.splice(i, 1); pn.disconnect(); if (ws) ws.disconnect(); }; src.start(now + (o && o.delay || 0)); if (d.duck) this.duck(d.duck, Math.min(1.2, s.buf.duration * 0.7)); return true;
  }
}
