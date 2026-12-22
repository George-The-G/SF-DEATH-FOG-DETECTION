/* Stand-ins for menu, HUD, controls and sound: plain text and the keyboard. */
import { BTN } from '../core/const.js';

const el = (doc, root, css) => { const d = doc.createElement('div'); d.style.cssText = 'position:absolute;font:16px system-ui;color:#fff;' + css; root.appendChild(d); return d; };

export function createInput({ win, root, onPause }) {
  const keys = new Set(), out = { steer: 0, thr: 0, btn: 0 }; let on = false, tap = 0;
  const B = { Space: BTN.JUMP, KeyJ: BTN.TRICK, KeyK: BTN.GRAB, KeyL: BTN.SLIDE, ShiftLeft: BTN.BOOST, KeyR: BTN.RESPAWN, KeyH: BTN.HORN };
  const kd = (e) => { if (!on) return; if (e.code === 'Escape' || e.code === 'KeyP') { onPause(); return; } keys.add(e.code); tap |= B[e.code] || 0; if (/^(Arrow|Space)/.test(e.code)) e.preventDefault(); };
  const ku = (e) => keys.delete(e.code), clear = () => keys.clear();
  win.addEventListener('keydown', kd); win.addEventListener('keyup', ku); win.addEventListener('blur', clear);
  const has = (a, b) => (keys.has(a) || keys.has(b) ? 127 : 0); void root;
  return {
    read() { out.steer = has('ArrowRight', 'KeyD') - has('ArrowLeft', 'KeyA'); out.thr = has('ArrowUp', 'KeyW') - has('ArrowDown', 'KeyS'); out.btn = tap; tap = 0; for (const k of keys) out.btn |= B[k] || 0; return out; },
    show(v) { on = v; if (!v) { keys.clear(); tap = 0; } }, reset: clear, destroy() { win.removeEventListener('keydown', kd); win.removeEventListener('keyup', ku); win.removeEventListener('blur', clear); },
  };
}

export function createMenu({ doc, root, modes, routes, onStart, onResume, onRestart, onQuit }) {
  const d = el(doc, root, 'inset:0;background:#0b1020cc;display:grid;place-content:center;gap:12px;text-align:center'); d.id = 'stub-menu'; d.hidden = true;
  const draw = (title, items, sub = '') => { d.replaceChildren(); d.hidden = false; d.style.display = 'grid'; const h = doc.createElement('h1'); h.textContent = title; const p = doc.createElement('p'); p.textContent = sub; d.append(h, p); for (const [t, f] of items) { const b = doc.createElement('button'); b.textContent = t; b.style.cssText = 'font:inherit;padding:12px 24px'; b.onclick = f; d.append(b); } };
  return {
    showTitle() { draw('Death Fog', modes.flatMap((m) => (routes.length ? routes : [{ id: '', name: '' }]).map((r) => [`${m.name}: ${r.name}`, () => onStart({ modeId: m.id, routeId: r.id })]))); },
    showPause() { draw('Paused', [['Resume', onResume], ['Restart', onRestart], ['Quit', onQuit]]); },
    showFinish(r) { draw(r.title || 'Finished', [['Again', onRestart], ['Menu', onQuit]], `${(r.timeMs / 1000).toFixed(1)} s, ${r.score} points`); },
    hide() { d.hidden = true; d.style.display = 'none'; }, destroy() { d.remove(); },
  };
}

export function createHud({ doc, root }) {
  const d = el(doc, root, 'left:16px;top:16px;white-space:pre;text-shadow:0 1px 3px #000;pointer-events:none'); d.id = 'stub-hud'; let msg = '', till = 0;
  return {
    update(s) { const t = `${(s.speed * 2.237).toFixed(0)} mph   ${s.score || 0} pts` + (s.timeMs !== undefined ? `   ${(s.timeMs / 1000).toFixed(1)} s   ${Math.round((s.progress || 0) * 100)}%` : '') + `\n${s.wrongWay ? 'Wrong way' : s.goal || (till-- > 0 ? msg : '')}`; if (t !== d.textContent) d.textContent = t; },
    event(type) { if (type !== 'push') { msg = type.replace('_', ' '); till = 60; } }, toast(t) { msg = t; till = 180; }, show(v) { d.hidden = !v; }, destroy() { d.remove(); },
  };
}

export function createAudio() { let m = false; return { unlock() {}, update() {}, event() {}, play() {}, setMuted(v) { m = v; }, muted: () => m, suspend() {}, resume() {}, destroy() {} }; }
