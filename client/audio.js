// 声音总入口。全部声音由代码合成：Web Worker 里离线算好样本，这里只负责播放。
// createAudio() → { unlock(), play(name,{pos,gain,rate,mat,delay}), setListener(pos,yaw), setZone(mood), setIntensity(0..1), setVolumes({master,music,sfx}), stopMusic(), finale() }
// - unlock()：在用户第一次点击/按键里调用；之前调用的 setZone/setVolumes/setIntensity 会记住，解锁后生效。
// - setListener(pos,yaw)：每帧调用，yaw 与玩家相同约定（0 = 看向 +Z）。传镜头朝向即可。
// - setZone(mood)：可以每帧调用，只在变化时起作用，在下一条小节线上换曲。认 title、z1..z5、区段 mood 名；null = 停。
// - play('step',{mat})：脚步随材质变化。名字见 audio/sfx.js；口味嗓音 laugh1..4 butt1..4 dead1..4 taunt1..4 scream1..4 oof1..4（编号 = 槽位 + 1）。
// - finale()：停掉当前音乐，播“锵锵”加 12 秒号角，返回总秒数；之后要换到别的段（或先 stopMusic 再 setZone）音乐才会继续。
// - 三个音量都是 0..1，全 1 就是调好的平衡。
import { Engine, moodToSong } from './audio/engine.js';
import { allKeys, songKeys, renderKey } from './audio/bank.js';
export { Engine, moodToSong };

/** 样本仓库：优先用 Worker，不行就在主线程空闲时一颗颗算 */
export function createBank({ worker = true } = {}) {
  const map = new Map(), keys = allKeys(); let W = null, q = null, done = 0;
  const put = (k, r) => { done++; if (!r.data) return; const b = new AudioBuffer({ length: r.data.length, numberOfChannels: 1, sampleRate: r.sr }); b.copyToChannel(r.data, 0); map.set(k, { buf: b, loop: r.loop }); };
  const slice = () => { const t = performance.now(); while (q.length && performance.now() - t < 6) { const k = q.shift(); if (!map.has(k)) put(k, renderKey(k)); } if (q.length) setTimeout(slice, 12); };
  const local = () => { if (q) return; W = null; q = keys.filter(k => !map.has(k)); slice(); };
  if (worker) {
    try { W = new Worker(new URL('./audio/worker.js', import.meta.url), { type: 'module' }); let hello = false; W.onmessage = e => { hello = true; if (e.data.k) { put(e.data.k, e.data); if (done >= keys.length) { W.terminate(); W = null; } } }; W.onerror = () => { if (W) W.terminate(); local(); }; W.postMessage({ list: keys }); setTimeout(() => { if (!hello && W) { W.terminate(); local(); } }, 6000); } catch { local(); }
  } else if (worker === false) q = [];
  return { get: k => map.get(k), sync: list => { for (const k of list) if (!map.has(k)) put(k, renderKey(k)); }, want: list => { if (W) W.postMessage({ want: list }); else if (q) { const s = new Set(list); q = [...q.filter(k => s.has(k)), ...q.filter(k => !s.has(k))]; } }, get progress() { return Math.min(1, map.size / keys.length); }, keys };
}

export function createAudio() {
  const bank = createBank(); let eng = null, timer = 0, zone, inten = 0.3, vol = {}, lp = null, ly = 0;
  const loop = () => { if (!eng || eng.ctx.state !== 'running') return; if (eng.ambPend && bank.get('a:' + eng.ambPend)) { const a = eng.ambPend; eng.ambPend = null; if (a === eng.want) eng.ambience(a); } eng.tick(document.hidden ? 1.6 : 0.32); };
  const nudge = () => { if (eng && eng.ctx.state !== 'running') eng.ctx.resume().catch(() => {}); };
  function unlock() {
    if (!eng) {
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return Promise.resolve(false); let ctx; try { ctx = new AC({ latencyHint: 'interactive', sampleRate: 48000 }); } catch { ctx = new AC(); }
      eng = new Engine(ctx, bank); eng.onWant = id => bank.want(songKeys(id)); eng.setVolumes(vol); eng.inten = inten; if (lp) eng.setListener(lp, ly); if (zone !== undefined) eng.setZone(zone);
      timer = setInterval(loop, 60); for (const ev of ['pointerdown', 'keydown', 'touchend']) window.addEventListener(ev, nudge, { passive: true }); document.addEventListener('visibilitychange', () => { nudge(); loop(); });
    }
    return Promise.race([eng.ctx.resume().then(() => true, () => false), new Promise(r => setTimeout(r, 400, false))]);
  }
  return {
    unlock,
    play: (name, o) => !!eng && eng.ctx.state === 'running' && eng.play(name, o),
    setListener(p, yaw) { if (eng) eng.setListener(p, yaw); else { lp = { x: p.x, y: p.y, z: p.z }; ly = yaw; } },
    setZone(m) { zone = m; if (eng) eng.setZone(m); },
    setIntensity(x) { inten = x; if (eng) eng.setIntensity(x); },
    setVolumes(v) { vol = { ...vol, ...v }; if (eng) eng.setVolumes(vol); },
    stopMusic() { zone = undefined; if (eng) eng.stopMusic(); },
    finale() { return eng ? eng.finale() : 0; },
    get progress() { return bank.progress; }, get engine() { return eng; },
    dispose() { clearInterval(timer); if (eng) eng.ctx.close(); eng = null; },
  };
}
