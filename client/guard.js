// 兜底：显卡掉线、浏览器禁用 3D、页面崩溃后的自动恢复，以及把报错告诉主机（写进主机的 日志.txt）。
const ls = { get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }, del(k) { try { localStorage.removeItem(k); } catch {} } };
export const local = ls; let gpu = '', sent = 0;
export function report(msg) { if (sent++ > 8) return; try { fetch('/report', { method: 'POST', body: `${msg} | ${gpu} | ${navigator.userAgent}`.slice(0, 900), keepalive: true }).catch(() => {}); } catch {} }
addEventListener('error', e => report('报错 ' + (e.error?.stack || e.message || '').slice(0, 400))); addEventListener('unhandledrejection', e => report('报错 ' + String(e.reason?.stack || e.reason).slice(0, 400)));
export function fatal(title, lines) {
  let d = document.getElementById('fatal'); if (!d) { d = document.createElement('div'); d.id = 'fatal'; document.body.append(d); }
  d.style.cssText = 'position:fixed;inset:0;z-index:99;display:grid;place-items:center;background:#5bb9f3;font:700 18px/1.7 "HarmonyOS Sans SC","Microsoft YaHei","PingFang SC",sans-serif;color:#14161b;padding:24px';
  const box = document.createElement('div'); box.style.cssText = 'background:#fbfbf9;border:3px solid #14161b;padding:28px 34px;max-width:640px'; const h = document.createElement('h1'); h.textContent = title; h.style.cssText = 'font-size:30px;margin:0 0 12px'; box.append(h);
  const ol = document.createElement('ol'); ol.style.cssText = 'margin:0 0 18px;padding-left:1.4em'; for (const t of lines) { const li = document.createElement('li'); li.textContent = t; ol.append(li); } box.append(ol);
  const b = document.createElement('button'); b.textContent = '再试一次'; b.style.cssText = 'font:inherit;font-size:20px;background:#d92b1a;color:#fff;border:0;padding:10px 26px;cursor:pointer'; b.onclick = () => { calm(); location.reload(); }; box.append(b); d.replaceChildren(box);
}
export const NO3D = ['先把 Chrome 的所有窗口都关掉再重开（Mac 要按 Cmd+Q 彻底退出），再打开这个地址。', '还不行：在地址栏打开 chrome://settings/system，把「图形加速」打开，重启浏览器。', '再不行就换 Edge 打开。座位和进度都给你留着，不着急。'];
// 各标签页共用 localStorage。只清理本页的标记，避免误踢另一个还在玩的窗口。
const owner = Math.random().toString(36).slice(2);
let active = null, ctrl = false, hidden = false, channel;
const seat = () => active ? active.name + '（' + (active.slot + 1) + ' 号位）' : '';
try {
  channel = new BroadcastChannel('ytn-play');
  channel.onmessage = ({data}) => {
    if (active && !hidden && data?.check === owner) channel.postMessage({playing: owner});
  };
} catch { /* 部分浏览器限制页面间通信。 */ }

export async function lastCrash() {
  const a = ls.get('ytn-alive');
  if (!a || Date.now() - a.t >= 15 * 60e3) return null;
  if (channel && a.owner) {
    const playing = await new Promise(resolve => {
      const done = value => {
        clearTimeout(timer);
        channel.removeEventListener('message', reply);
        resolve(value);
      };
      const reply = ({data}) => { if (data?.playing === a.owner) done(true); };
      const timer = setTimeout(() => done(false), 350);
      channel.addEventListener('message', reply);
      channel.postMessage({check: a.owner});
    });
    if (playing) return null;
  }
  if (ls.get('ytn-alive')?.t !== a.t) return null;
  ls.del('ytn-alive');
  return a;
}
export function arm(name, slot, token) {
  active = { name, slot, token };
  beat();
}
export function beat() {
  if (active && !hidden) ls.set('ytn-alive', { owner, name: active.name, t: Date.now() });
}
function clearHeartbeat() {
  if (ls.get('ytn-alive')?.owner === owner) ls.del('ytn-alive');
}
export function calm() {
  active = null;
  clearHeartbeat();
  if (ls.get('ytn-rejoin')?.owner === owner) ls.del('ytn-rejoin');
}
for (const k of ['keydown','keyup']) addEventListener(k, e => { ctrl = e.ctrlKey || e.metaKey; }, true);
addEventListener('blur', () => { ctrl = false; });
addEventListener('beforeunload', e => {
  if (!active || hidden) return;
  report('尝试关页或刷新 ' + seat() + '，按着 Ctrl/Cmd：' + (ctrl ? '是' : '否'));
  ctrl = false;
  e.preventDefault();
  e.returnValue = '1';
});
// 点取消不会触发 pagehide。确认离开或刷新才给这局留一次回座机会。
addEventListener('pagehide', () => {
  hidden = true;
  clearHeartbeat();
  if (!active) return;
  try {
    if (!active.token || localStorage.getItem('ytn-token') !== active.token) return;
    ls.set('ytn-rejoin', { owner, t: Date.now(), name: active.name });
    report('对局页面已离开 ' + seat());
  } catch { /* 禁用站点存储时仍可用原名手动进房。 */ }
});
addEventListener('pageshow', e => {
  hidden = false;
  if (e.persisted && active) {
    if (ls.get('ytn-rejoin')?.owner === owner) ls.del('ytn-rejoin');
    beat();
  }
});
export function watchContext(canvas, renderer, getName, setLow) {
  try { const g = renderer.getContext(), e = g.getExtension('WEBGL_debug_renderer_info'); gpu = String(e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : g.getParameter(g.RENDERER)); } catch {}
  canvas.addEventListener('webglcontextlost', ev => { ev.preventDefault(); report('显卡掉线'); setLow(); const now = Date.now(), r = (ls.get('ytn-lost') || []).filter(t => now - t < 5 * 60e3); r.push(now); ls.set('ytn-lost', r);
    if (r.length > 3) return fatal('你的显卡先躺平了', NO3D);
    const n = getName();
    setTimeout(() => {
      if (n && n !== getName()) return;
      calm();
      if (n) ls.set('ytn-rejoin', { t: Date.now(), name: n });
      location.reload();
    }, 900);
  });
  return gpu;
}
export function takeRejoin() { const r = ls.get('ytn-rejoin'); ls.del('ytn-rejoin'); return r && Date.now() - r.t < 60e3 ? r : null; }
