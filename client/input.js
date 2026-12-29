// 键鼠 + 手柄输入。产出物理用的 {mx,mz,b}（世界坐标方向）。
import { BTN } from '../shared/constants.js';
export function createInput(canvas, { onKey, onLockChange, onModifier, settings }) {
  const down = new Set(), st = { yaw: Math.PI, pitch: 0.32, locked: false, enabled: false, mouseReel: false, pad: null, padPrev: 0 };
  const typing = () => { const a = document.activeElement; return a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT'); };
  addEventListener('keydown', e => {
    if (typing() || !st.enabled) return;
    // 浏览器可能在网页之前就处理 Ctrl/Cmd+W。不要让这些组合键参与游戏。
    if (e.ctrlKey || e.metaKey) {
      if (!e.repeat && /^(Control|Meta)(Left|Right)$/.test(e.code)) onModifier?.(e.metaKey);
      if (/^(Key[WASDERCQ]|Space|Digit[1-4])$/.test(e.code)) e.preventDefault();
      return;
    }
    if (['Space', 'Tab', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault();
    if (!e.repeat) { down.add(e.code); onKey?.(e.code, e); }
  });
  function reset() { down.clear(); st.mouseReel = false; }
  addEventListener('keyup', e => down.delete(e.code));
  addEventListener('blur', reset);
  // 离开页面的确认框可能吞掉松键事件，即使玩家选择了取消。
  addEventListener('beforeunload', reset);
  document.addEventListener('visibilitychange', () => { if (document.hidden) reset(); });
  document.addEventListener('pointerlockchange', () => { st.locked = document.pointerLockElement === canvas; if (!st.locked) { st.mouseReel = false; } onLockChange?.(st.locked); });
  canvas.addEventListener('mousedown', e => { if (!st.enabled) return; if (!st.locked) return api.lock(); if (e.button === 0) st.mouseReel = true; }); addEventListener('mouseup', () => st.mouseReel = false); canvas.addEventListener('contextmenu', e => e.preventDefault());
  addEventListener('mousemove', e => { if (!st.locked || !st.enabled) return; if (Math.abs(e.movementX) > 500 || Math.abs(e.movementY) > 500) return; const { sens = 1, invertY } = settings(); look(e.movementX * 0.0023 * sens, e.movementY * 0.0021 * sens * (invertY ? -1 : 1)); });
  function look(dx, dy) { st.yaw -= dx; st.pitch = Math.max(-1.1, Math.min(1.35, st.pitch + dy)); }
  const dz = v => Math.abs(v) < 0.16 ? 0 : (v - Math.sign(v) * 0.16) / 0.84;
  const api = {
    st, look, down, reset, lock() { try { const r = canvas.requestPointerLock(); r?.catch?.(() => {}); } catch {} }, unlock() { reset(); if (document.pointerLockElement) document.exitPointerLock(); },
    pollPad(dt) { const g = [...(navigator.getGamepads?.() || [])].find(p => p?.connected && p.mapping === 'standard'); st.pad = g || null; if (!g || !st.enabled) return; const { sens = 1, invertY } = settings(); look(dz(g.axes[2]) * 2.8 * sens * dt, dz(g.axes[3]) * 2.0 * sens * dt * (invertY ? -1 : 1));
      const bits = g.buttons.reduce((a, b, i) => a | (b.pressed ? 1 << i : 0), 0), hit = bits & ~st.padPrev; st.padPrev = bits; for (const [i, c] of [[12, 'Digit1'], [15, 'Digit2'], [13, 'Digit3'], [14, 'Digit4'], [9, 'Escape']]) if (hit & (1 << i)) onKey?.(c, null); },
    sample() {
      if (!st.enabled) return { mx: 0, mz: 0, b: 0 }; const h = c => down.has(c); let f = 0, r = 0, b = 0;
      if (h('KeyW') || h('ArrowUp')) f++; if (h('KeyS') || h('ArrowDown')) f--; if (h('KeyD') || h('ArrowRight')) r++; if (h('KeyA') || h('ArrowLeft')) r--;
      if (h('Space')) b |= BTN.JUMP; if (h('ShiftLeft') || h('ShiftRight') || h('KeyC')) b |= BTN.ANCHOR; if (h('KeyE') || st.mouseReel) b |= BTN.REEL; if (h('KeyR')) b |= BTN.RESET;
      const g = st.pad; if (g) { r += dz(g.axes[0]); f -= dz(g.axes[1]); const p = i => g.buttons[i]?.pressed; if (p(0)) b |= BTN.JUMP; if (p(1) || p(6) || p(4)) b |= BTN.ANCHOR; if (p(2) || p(7) || p(5)) b |= BTN.REEL; if (p(3)) b |= BTN.RESET; }
      const l = Math.hypot(f, r); if (l > 1) { f /= l; r /= l; } const s = Math.sin(st.yaw), c = Math.cos(st.yaw); // 镜头朝向 = (sin yaw, cos yaw)
      return { mx: Math.round((s * f - c * r) * 127), mz: Math.round((c * f + s * r) * 127), b };
    },
  }; return api;
}
