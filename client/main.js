// 主程序：把联机、物理、渲染、声音、界面接到一起。
import * as THREE from 'three';
import { build as buildCarton } from './render/looks/index.js'; import skins from './skins/list.js';
import { compileLevel, linksOf, linkPath } from '../shared/sim.js'; import { C, FLAVORS, MAX_PLAYERS, BTN } from '../shared/constants.js'; import level from '../shared/level1.js';
import { Net } from './net.js'; import { createInput } from './input.js'; import { createFollowCam } from './camera.js';
import { createRenderer } from './render/renderer.js'; import { createWorld } from './render/world.js'; import { createCharacter } from './render/character.js'; import { createChain } from './render/chain.js'; import { createFx } from './render/fx.js';
import { fatal, NO3D, report, local, lastCrash, arm, beat, calm, watchContext, takeRejoin } from './guard.js'; import { createAudio } from './audio.js'; import { createUI } from './ui.js';

const Q = new URLSearchParams(location.search), $ = id => document.getElementById(id), canvas = $('game'), L = compileLevel(level);
const store = { get(k) { try { return localStorage.getItem('ytn-' + k); } catch { return null; } }, set(k, v) { try { localStorage.setItem('ytn-' + k, v); } catch {} }, del(k) { try { localStorage.removeItem('ytn-' + k); } catch {} } };
let ui, screen = 'title', names = {}, pings = [], host = -1, best = 0, lastGround = 0, peak = 0, zone = -1, finished = false, playing = false, myName = '', wantClose = false, retry = 0, chatOpen = false, wheel = false;
const settings = () => ui?.getSettings?.() || {};
const audio = createAudio(); const V = () => new THREE.Vector3();
// 先检查旧页面是否还活着，再让用户操作进房表单。
const ticket = takeRejoin(), crash = ticket ? null : await lastCrash(), rejoin = ticket || crash;
let selectedModel = 'carton';
const models = Array(MAX_PLAYERS).fill('carton');

ui = createUI({ on: {
  join: ({ name, slot, model = selectedModel }) => { audio.unlock(); selectedModel = model; connect(name, slot); }, start: o => net.tx({ t: 'start', ...o }), opts: o => net.tx({ t: 'opts', ...o }), leave: () => leave(), emote: id => net.tx({ t: 'emote', id }), chat: x => { net.tx({ t: 'chat', x }); }, chatClosed: () => { chatOpen = false; if (screen === 'game') input.lock(); },
  settings: applySettings, resume: () => { setScreen('game'); input.lock(); }, restart: () => net.tx({ t: 'restart' }), toLobby: () => net.tx({ t: 'toLobby' }),
} });
const setLow = () => local.set('ytn-low', 1);
if (crash) { setLow(); report('上次对局未正常结束，尝试低画质恢复'); }
let q0 = Q.get('q') || (local.get('ytn-low') ? 'low' : settings().quality) || 'mid', R;
try { R = createRenderer(canvas, q0); } catch (e) { report('打不开 3D：' + e.message); fatal('浏览器把 3D 关掉了', NO3D); throw e; }
const gpu = watchContext(canvas, R.renderer, () => playing || screen === 'lobby' ? myName : '', setLow);
if (!Q.get('q') && !local.get('ytn-tuned') && /Intel|UHD|Iris|SwiftShader|Basic Render/i.test(gpu)) { q0 = 'low'; setLow(); R.setQuality('low'); } local.set('ytn-tuned', 1);
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.1, 600);
const world = createWorld({ scene, camera, renderer: R.renderer, L, quality: q0 }), fx = createFx({ scene, quality: q0, L }), cam = createFollowCam(camera, L);
const chars = new Array(MAX_PLAYERS).fill(null), chains = new Map(), rp = Array.from({ length: MAX_PLAYERS }, V), prevV = Array.from({ length: MAX_PLAYERS }, () => ({ step: 0, taut: 0, reel: 0, hang: 0 })), cd = Array.from({ length: MAX_PLAYERS }, V), ten = [0, 0, 0, 0], hang = [0, 0, 0, 0];
const live = new Set(), draw = [], chainCtx = { tick: 0, s: null }; const pa = V(), pb = V(), pv = V(), focus = V(), ev = V(), tmp = V();
const resize = () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); R.resize(innerWidth, innerHeight); }; addEventListener('resize', resize); resize();
let slowT = 0, slowN = 0, curQ = q0;
function applySettings(s, boot) { const o = { ...settings(), ...s }; if (boot) o.quality = curQ; else if (o.quality !== curQ) { curQ = o.quality; if (curQ !== 'low') local.del('ytn-low'); } else delete o.quality; audio.setVolumes({ master: o.master ?? 0.8, music: o.music ?? 0.6, sfx: o.sfx ?? 0.9 }); if (o.quality) { R.setQuality(o.quality); world.setQuality(o.quality); fx.setQuality?.(o.quality); resize(); } }
applySettings(settings(), true);

/* ---------- 联机 ---------- */
const net = new Net(L, {
  hi: m => { store.set('token', m.token); setModel(m.slot, selectedModel); retry = 0; ui.setConnection('ok'); report('进房 ' + myName + '（' + (m.slot + 1) + ' 号位）'); },
  lobby: m => {
    host = m.host;
    for (const p of m.players) if (p) {
      names[p.slot] = p.name;
      // 已经开着的旧主机不回传模型，至少保留自己的选择。
      p.model ??= p.slot === m.you ? selectedModel : 'carton';
      setModel(p.slot, p.model);
    }
    ui.setLobby({ ...m, isHost: m.you === m.host });
    if (m.phase === 'lobby') { playing = false; finished = false; setScreen('lobby'); }
  },
  go: () => begin(), event: onEvent, auto: m => { auto = { mx: m.v[0], mz: m.v[1], b: m.v[2] }; }, pings: m => { pings = m.p; ui.setPing(Math.round(net.rtt)); }, emote: m => { chars[m.s]?.emote(m.id); audio.play(['', 'laugh', 'butt', 'dead', 'taunt'][m.id] + (m.s + 1), { pos: rp[m.s] }); },
  chat: m => ui.chat(m.n, FLAVORS[m.s].accent, m.x), who: m => { if (m.s !== net.slot) { ui.toast(m.on ? `${m.n} 被锁进来了` : `${m.n} 挣脱了（掉线）`, m.on ? 'join' : 'leave'); audio.play(m.on ? 'join' : 'leave'); } },
  fin: m => finish(m), full: () => { wantClose = true; playing = false; ui.toast('这一提已经满四盒了', 'warn'); setScreen('title'); },
  close: code => {
    if (wantClose || code === 4001) {
      wantClose = true; playing = false; setScreen('title');
      if (code === 4001) ui.toast('你在别的窗口登录了', 'warn');
      return;
    }
    if (playing && !retry) report('网页仍在，连接断开 ' + myName + '（' + (net.slot + 1) + ' 号位） 代码 ' + code);
    ui.setConnection('lost');
    setScreen('disconnected');
    if (retry++ < 400) setTimeout(() => { if (!net.ws && !wantClose) connect(myName); }, Math.min(3000, 500 * retry));
  },
});
function connect(name, slot) { wantClose = false; myName = name; net.connect(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`, { name, slot: slot ?? undefined, model: selectedModel, token: store.get('token') }); }
function setModel(slot, model) {
  if (models[slot] === model) return;
  const flavor = FLAVORS[slot];
  const next = createCharacter({ slot, name: names[slot] || flavor.name, flavor, build: skins.find(s => s.id === model)?.build || buildCarton });
  next.root.visible = false;
  scene.add(next.root);
  pool[slot].dispose();
  pool[slot] = next;
  chars[slot] = null;
  models[slot] = model;
}
function leave() { calm(); wantClose = true; store.del('token'); net.close(); playing = false; net.cur = null; clearActors(); setScreen('title'); }
function setScreen(s) { if (screen !== s) { screen = s; ui.show(s); } input.st.enabled = s === 'game' && !chatOpen; if (s !== 'game') input.unlock(); if (s === 'title' || s === 'lobby') { calm(); zone = -1; audio.setZone('title'); } }
function clearActors() { for (let i = 0; i < MAX_PLAYERS; i++) if (chars[i]) { chars[i].root.visible = false; chars[i] = null; } for (const c of chains.values()) c.dispose(); chains.clear(); }
function begin() {
  audio.stopMusic(); windT = -99; playing = true; finished = false; zone = -1; best = 0; peak = lastGround = L.spawn[1];
  cam.snap(); clearActors(); ui.hint(null); setScreen('game');
  if (!net.cur.fin) {
    arm(myName, net.slot, store.get('token'));
    ui.toast('按住 C 或 Shift 蹲稳，别用 Ctrl。', 'info');
  }
  if (!Q.has('nolock')) input.lock();
}
function finish(m) { calm(); finished = true; ui.finish({ timeMs: m.ms, falls: m.falls, players: m.players.map(p=>({...p,model:models[p.slot]})) }); audio.finale(); for (const c of chars) c?.emote(5); setTimeout(() => { if (finished) setScreen('finish'); }, 4500); }

/* ---------- 输入 ---------- */
let lastWarning = -Infinity;
const input = createInput(canvas, { settings, onModifier: meta => {
  if (performance.now() - lastWarning < 3000) return;
  lastWarning = performance.now();
  ui.toast('先松开 ' + (meta ? 'Cmd' : 'Ctrl') + ' 再按 W，蹲稳用 C 或 Shift。', 'warn');
}, onLockChange: l => { if (!l && screen === 'game' && !chatOpen && !Q.has('nolock')) setScreen('pause'); }, onKey: (c, e) => {
  if (screen === 'pause' && c === 'Escape' && !e) { setScreen('game'); return; } if (screen !== 'game') return;
  if (/^Digit[1-4]$/.test(c)) { net.tx({ t: 'emote', id: +c[5] }); if (wheel) ui.emoteWheel(wheel = false); } else if (c === 'Enter') { e?.preventDefault(); chatOpen = true; input.st.enabled = false; input.unlock(); ui.openChat?.(); } else if (c === 'Escape') { setScreen('pause'); } else if (c === 'KeyQ') ui.emoteWheel(wheel = !wheel);
} });
let auto = null, manualAt = -1e9; // 直播模式（tools/watch.mjs）：机器人代打，有按键就让位
let sampler = () => { const v = input.sample(); if (!auto || !Q.has('auto')) return v; const now = performance.now(); if (v.mx || v.mz || v.b) manualAt = now; return now - manualAt < 2000 ? v : auto; };
function autoCam(dt) { if (!auto || !Q.has('auto') || input.st.locked || performance.now() - manualAt < 2000) return; let x = 0, z = 0, n = 0; for (const p of net.cur.players) if (p.on) { x += p.vx; z += p.vz; n++; } if (Math.hypot(x, z) < 2) return; let d = Math.atan2(x, z) - input.st.yaw; d -= Math.PI * 2 * Math.round(d / Math.PI / 2); input.st.yaw += d * Math.min(1, dt * 0.7); }

/* ---------- 事件 → 声音/特效 ---------- */
function onEvent(e) {
  if (!net.cur) return; const me = e.s === net.slot, cs = e.id && L.byId.get(e.id); if (e.s !== undefined && e.t !== 'break') ev.copy(rp[e.s]); else if (cs) ev.set(...cs.pos); else ev.copy(focus);
  fx.event(e, ev, cs); const near = { pos: ev.clone() };
  switch (e.t) {
    case 'jump': audio.play('jump', near); break; case 'ledge': audio.play('ledge', near); break; case 'bounce': audio.play('bounce', near); if (me) cam.shake(0.06); break;
    case 'land': audio.play(e.v > 14 ? 'landHard' : 'land', { ...near, gain: Math.min(1, 0.35 + e.v / 22) }); if (e.v > 14) { audio.play('oof' + (e.s + 1), near); if (me) cam.shake(Math.min(0.45, e.v / 55)); } break;
    case 'stomp': audio.play('stomp', near); audio.play('oof' + (e.o + 1), near); break; case 'knock': audio.play('knock', near); audio.play('scream' + (e.s + 1), near); if (me) cam.shake(0.35); break;
    case 'checkpoint': audio.play('checkpoint'); ui.toast('存档点：' + (L.checkpoints[e.i].name || '歇会儿'), 'good'); break;
    case 'reset': case 'dead': audio.play(e.t); ui.toast(e.t === 'dead' ? '全军覆没，一提重来' : '回存档点', 'warn'); cam.snap(); for (let i = 0; i < 4; i++) if (net.cur.players[i].on) fx.event({ t: 'respawn', s: i }, tmp.copy(net.cur.players[i])); break;
    case 'finish': break; /* finale() 自带通关音 */ default: audio.play(e.t, near);
  }
}

/* ---------- 每帧 ---------- */
let stall = 0, beatT = 0, last = performance.now(), windT = -99, sceneT = 0;
function actors(dt, s) {
  const links = linksOf(s); ten.fill(0); hang.fill(0); chainCtx.tick = net.tickF(); chainCtx.s = s;
  for (let i = 0; i < MAX_PLAYERS; i++) { const p = s.players[i]; if (!p.on) { if (chars[i]) { chars[i].root.visible = false; chars[i] = null; } continue; } if (!chars[i]) { chars[i] = pool[i]; chars[i].setName(names[i] || FLAVORS[i].name); chars[i].root.visible = true; } net.pos(i, rp[i]); }
  live.clear(); draw.length = 0;
  for (const l of links) {
    const a = s.players[l.a], b = s.players[l.b], path = linkPath(L, s, a, b), len = s.len[l.i], tt = Math.max(0, Math.min(1, (path.d - len + 0.35) / 0.35)); const key = l.a * 4 + l.b; live.add(key);
    if (path.e) pv.set(path.x, path.y, path.z); let c = chains.get(key); if (!c) { chains.set(key, c = createChain({ scene, L })); c.pv = V(); } c.job = { a: l.a, b: l.b, len, e: path.e, reel: !!(a.reel || b.reel) }; c.pv.copy(pv); draw.push(c); pa.copy(rp[l.a]); pa.y += C.MID; pb.copy(rp[l.b]); pb.y += C.MID;
    const k = prevV[l.a]; if (tt > 0.95 && !k.taut) { k.taut = 1; if (k.tq > 0.6) { audio.play('chainTaut', { pos: pa, gain: 0.7 }); fx.event({ t: 'taut' }, c.mid || tmp.copy(pa).lerp(pb, 0.5)); } k.tq = 0; } else if (tt < 0.5) k.taut = 0; k.tq = (k.tq || 0) + dt;
    for (const [me, mate, q, r] of [[l.a, l.b, pa, pb], [l.b, l.a, pb, pa]]) if (tt >= ten[me]) { ten[me] = tt; cd[me].copy(path.e ? pv : r).sub(q).normalize(); const m = s.players[me]; if (!m.gr && tt > 0.7 && s.players[mate].y > m.y + 0.8) hang[me] = 1; }
  }
  for (let i = 0; i < MAX_PLAYERS; i++) { const p = s.players[i], ch = chars[i]; if (!p.on || !ch) continue; const r = rp[i], k = prevV[i];
    ch.update(dt, { x: r.x, y: r.y, z: r.z, yaw: p.yaw, vx: p.vx, vy: p.vy, vz: p.vz, gr: p.gr, anc: p.anc, reel: p.reel, stun: p.stun, hanging: !!hang[i], tension: ten[i], chainDir: cd[i] });
    const sp = Math.hypot(p.vx, p.vz); if (p.gr && sp > 1.5) { k.step += sp * dt; if (k.step > 1.25) { k.step = 0; const g = p.gid >= 0 ? L.solids[p.gid] : null; audio.play('step', { pos: r, mat: g?.mat, gain: i === net.slot ? 0.5 : 0.35 }); fx.event({ t: 'step', s: i }, r, g); } }
    if (p.anc && !k.anc) audio.play('anchor', { pos: r, gain: 0.7 }); k.anc = p.anc; if (p.reel && ten[i] > 0.3) { k.reel += dt; if (k.reel > 0.13) { k.reel = 0; audio.play('chainReel', { pos: r, gain: 0.6 }); } }
    if (p.vy < -17 && !p.gr && !k.scream) { k.scream = 1; audio.play('scream' + (i + 1), { pos: r }); } else if (p.gr) k.scream = 0; }
}
function drawChains(dt) { // 角色摆好之后再画链子，拴点才对得上
  for (const c of draw) { const j = c.job; chars[j.a].getAnchor(pa); chars[j.b].getAnchor(pb); c.update(dt, pa, pb, j.len, j.e ? c.pv : null, j.reel, chainCtx); }
  for (const [k, c] of chains) if (!live.has(k)) { c.dispose(); chains.delete(k); }
}
function hud(s, me) {
  const y = rp[net.slot].y; best = Math.max(best, y); const p = s.players[net.slot];
  if (p.gr) { const drop = peak - p.y; if (drop > 4) ui.fall(Math.round(drop)); peak = p.y; } else if (p.y > peak) peak = p.y;
  const z = L.level.zones.findIndex((q, i) => y < q.y1 - 0.5 || i === L.level.zones.length - 1); if (z !== zone) { const up = z > zone; zone = z; const q = L.level.zones[z]; audio.setZone(q.mood); if (up) ui.zoneTitle(q.name, q.subtitle); }
  let h = null; for (const q of L.level.hints) if (Math.abs(p.x - q.pos[0]) < q.size[0] / 2 && Math.abs(p.y + 0.5 - q.pos[1]) < q.size[1] / 2 && Math.abs(p.z - q.pos[2]) < q.size[2] / 2) { h = q.text; break; } ui.hint(h);
  ui.setHud({ height: y, top: L.level.top, best, timeMs: (s.fin || s.tick) * 1000 / 60, zoneName: L.level.zones[z].name, falls: s.falls, cpName: s.cp >= 0 ? L.checkpoints[s.cp].name : '', tension: ten[net.slot], sourGap: s.sour ? y - s.sy : null, zones: L.level.zones, sourY: s.sour ? s.sy : null,
    players: s.players.map((q, i) => q.on ? { slot: i, name: names[i], y: rp[i].y, ping: pings[i], anc: q.anc, hang: hang[i] } : null).filter(Boolean) });
  for (const w of L.winds) if (Math.abs(p.y - w.pos[1]) < w.size[1] / 2 + 14 && (!w.period || ((s.tick / 60 / w.period + (w.phase || 0)) % 1) < (w.duty ?? 0.5))) { fx.event({ t: 'wind', size: w.size, force: w.force }, tmp.set(...w.pos)); if (Math.abs(p.x - w.pos[0]) < w.size[0] / 2 && Math.abs(p.y + 0.7 - w.pos[1]) < w.size[1] / 2 && Math.abs(p.z - w.pos[2]) < w.size[2] / 2 && s.tick - windT > 50) { windT = s.tick; audio.play('wind', { pos: rp[net.slot] }); } }
  ui.resetHold(Math.min(1, s.rst / 60)); audio.setIntensity(Math.min(1, ten[net.slot] * 0.4 + (hang.some(Boolean) ? 0.4 : 0) + (Math.abs(p.vy) > 12 ? 0.3 : 0)));
}
function frame(now) {
  requestAnimationFrame(frame); const raw = Math.max(0, (now - last) / 1000), dt = Math.min(0.1, raw); last = now; sceneT += dt; input.pollPad(dt);
  if (playing && net.cur) {
    net.update(raw, () => sampler()); const s = net.cur; actors(dt, s); drawChains(dt); focus.copy(rp[net.slot]); hud(s);
    autoCam(dt); cam.update(dt, focus, input.st.yaw, input.st.pitch, s, net.tickF()); world.update(dt, { tick: net.tickF(), s, focus, zone }); audio.setListener(camera.position, input.st.yaw);
    const q = net.silence(); stall = q > 12000 && raw < 0.5 && net.ws ? stall + 1 : 0; if (stall > 40) { stall = 0; report('12 秒没收到主机消息，自动重连'); net.lose(); }
    if (now - beatT > 3000) { beatT = now; beat(); }
    if (curQ !== 'low' && document.hasFocus() && raw < 1) { slowT += raw; slowN++; if (slowT > 8) { if (slowN / slowT < 26) { report('只有 ' + (slowN / slowT).toFixed(0) + ' 帧，自动降画质'); curQ = 'low'; setLow(); R.setQuality('low'); world.setQuality('low'); fx.setQuality?.('low'); resize(); ui.toast('电脑喘不过气了，画质帮你调低', 'info'); } slowT = slowN = 0; } }
    if (net.ws) ui.setConnection(q > 1500 ? 'lost' : q > 350 || net.rtt > 220 ? 'lag' : 'ok');
  } else { // 标题/大厅：镜头绕着竖井慢慢转
    const a = sceneT * 0.06, y = 5 + (Math.sin(sceneT * 0.05) * 0.5 + 0.5) * 14; focus.set(0, y, 0); camera.position.set(Math.sin(a) * 15, y + 5, Math.cos(a) * 15); camera.lookAt(0, y, 0); world.update(dt, { tick: sceneT * 60, s: idle, focus, zone: 0 });
  }
  fx.update(dt); R.render(scene, camera);
}
import { createState } from '../shared/sim.js'; const idle = createState(L);
// 预热：角色先建好、材质先编译，免得开局卡一下
const pool = FLAVORS.map((flavor, slot) => { const c = createCharacter({ slot, name: flavor.name, flavor }); scene.add(c.root); c.root.position.set(slot * 1.4 - 2, 0, 0); return c; });
{ const a = createChain({ scene, L }); a.update(0.016, pa.set(-2, 0.5, 0), pb.set(1, 0.5, 0), 4, null, false, { tick: 0, s: idle }); camera.position.set(0, 3, 9); camera.lookAt(0, 1, 0); focus.set(0, 0, 0); world.update(0.016, { tick: 0, s: idle, focus, zone: 0 }); try { world.warmup?.(R.renderer, camera); } catch (e) { console.warn('预热失败，不影响游玩', e); } R.render(scene, camera); a.dispose(); for (const c of pool) c.root.visible = false; }
setScreen('title'); ui.show('title'); requestAnimationFrame(frame); window.__ready = true;
if (rejoin?.name && !Q.has('dev')) ui.offerResume?.(rejoin.name);
if (Q.has('dev')) { window.__g = { net, L, input, ui, audio, world, fx, camera, R, rp, chars, chains, hang, ten, setSampler: f => sampler = f || (() => input.sample()), go: n => connect(n, null), BTN, scene }; if (Q.get('dev')) { myName = Q.get('dev'); connect(myName, null); } }
