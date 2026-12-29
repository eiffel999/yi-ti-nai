// 后台线程：把样本一颗颗算好寄回主线程，不卡画面。
import { renderKey } from './bank.js';
let q = [], busy = false;
const loop = () => {
  const t0 = performance.now(); while (q.length && performance.now() - t0 < 30) { const k = q.shift(); try { const r = renderKey(k); postMessage({ k, ...r }, [r.data.buffer]); } catch (e) { postMessage({ k, err: String(e) }); } }
  if (q.length) setTimeout(loop, 0); else busy = false;
};
onmessage = e => { const { list, want } = e.data; if (list) q.push(...list); if (want) { const w = new Set(want); q = [...q.filter(k => w.has(k)), ...q.filter(k => !w.has(k))]; } if (!busy) { busy = true; loop(); } };
postMessage({ hello: 1 });
