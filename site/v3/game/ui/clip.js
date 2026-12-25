/* The screen a clip is watched on: play, scrub, trim, and make a video of it. Bare view (docs/DESIGN_LANGUAGE.md). Only the controls: open/cinema.js moves the film.
     on = { toggle(), seek(row), trim(a, b, row), make(), cancel(), share(), save(), close() }. */
const TICK = 60, LEAST = TICK; // the shortest clip that can be cut (rows)
export const clock = (rows) => { const s = Math.max(0, rows) / TICK; return `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`; };

export function createClipView({ doc = document, root = doc.body, on }) {
  const el = doc.createElement('div'); el.className = 'df-clip'; el.hidden = true; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Clip'); el.tabIndex = -1;
  el.innerHTML = `<div class="df-clip-top"><button type="button" data-a="close">Done</button><span></span></div>
    <div class="df-clip-low"><div class="df-clip-line"><button type="button" data-a="toggle" aria-label="Play"><svg viewBox="0 0 24 24" aria-hidden="true"><path/></svg></button>
    <div class="df-clip-track"><i class="all"></i><i class="cut"></i><b class="now"></b><button type="button" class="end" data-end="a" role="slider" aria-label="Start of the clip"></button><button type="button" class="end" data-end="b" role="slider" aria-label="End of the clip"></button></div><time></time></div>
    <p role="status"></p><div class="df-clip-acts"><button type="button" class="df-btn primary" data-a="make"></button><button type="button" class="df-btn" data-a="save">Save</button></div></div>`;
  root.appendChild(el);
  const $ = (q) => el.querySelector(q), track = $('.df-clip-track'), cut = $('.cut'), now = $('.now'), ends = { a: $('[data-end="a"]'), b: $('[data-end="b"]') }, main = $('[data-a="make"]'), extra = $('[data-a="save"]'), note = $('p'), time = $('time'), title = $('.df-clip-top span'), icon = $('path'), play = $('[data-a="toggle"]');
  let n = 1, a = 0, b = 0, state = 'idle', held = null, playing = null, shown = ''; const pc = (r) => `${(100 * r / Math.max(1, n - 1)).toFixed(3)}%`;
  let idleSaid = ''; const picked = () => (a > 0 || b < n - 1 ? `${clock(b - a + 1)} of it goes into the video` : '');
  function layout() {
    if (state === 'idle' && !idleSaid) note.textContent = picked();
    cut.style.left = pc(a); cut.style.right = `${(100 - 100 * b / Math.max(1, n - 1)).toFixed(3)}%`; ends.a.style.left = pc(a); ends.b.style.left = pc(b);
    for (const [k, v, lo, hi] of [['a', a, 0, b - LEAST], ['b', b, a + LEAST, n - 1]]) { const e = ends[k]; e.setAttribute('aria-valuemin', String(Math.round(lo / TICK))); e.setAttribute('aria-valuemax', String(Math.round(hi / TICK))); e.setAttribute('aria-valuenow', String(Math.round(v / TICK))); e.setAttribute('aria-valuetext', clock(v)); }
  }
  const least = () => Math.min(LEAST, n - 1);
  function move(end, row) { if (end === 'a') a = Math.max(0, Math.min(b - least(), Math.round(row))); else b = Math.min(n - 1, Math.max(a + least(), Math.round(row))); layout(); on.trim(a, b, end === 'a' ? a : b); }
  const rowAt = (x) => { const r = track.getBoundingClientRect(); return Math.max(0, Math.min(1, (x - r.left) / Math.max(1, r.width))) * (n - 1); };
  track.addEventListener('pointerdown', (e) => {
    if (state === 'making') return; e.preventDefault(); track.setPointerCapture(e.pointerId); const r = track.getBoundingClientRect(), x = e.clientX - r.left, at = (v) => r.width * v / Math.max(1, n - 1), da = Math.abs(x - at(a)), db = Math.abs(x - at(b));
    held = Math.min(da, db) < 24 ? (da < db || (da === db && x < at(a)) ? 'a' : 'b') : 'now'; if (held === 'now') on.seek(rowAt(e.clientX)); else ends[held].focus({ preventScroll: true });
  });
  track.addEventListener('pointermove', (e) => { if (!held) return; const r = rowAt(e.clientX); if (held === 'now') on.seek(r); else move(held, r); });
  for (const t of ['pointerup', 'pointercancel']) track.addEventListener(t, () => { held = null; });
  el.addEventListener('click', (e) => { const q = e.target.closest('[data-a]'); if (!q) return; const k = q.dataset.a; if (k === 'make') { if (state === 'making') on.cancel(); else if (state === 'ready') on.share(); else on.make(); } else on[k](); });
  const key = (e) => {
    if (el.hidden || e.defaultPrevented) return; const end = doc.activeElement && doc.activeElement.dataset && doc.activeElement.dataset.end, d = { ArrowLeft: -1, ArrowRight: 1 }[e.code];
    if (e.code === 'Escape') { e.preventDefault(); on.close(); } else if (state === 'making') return;
    else if (d) { e.preventDefault(); if (end) move(end, (end === 'a' ? a : b) + d * TICK / 4); else on.seek(null, d * TICK); } else if (e.code === 'Space' && !(doc.activeElement && doc.activeElement.dataset && doc.activeElement.dataset.a)) { e.preventDefault(); on.toggle(); }
  };
  doc.defaultView.addEventListener('keydown', key);
  return {
    show(clip) { n = clip.n; a = clip.a; b = clip.b; title.textContent = clip.place || ''; el.hidden = false; playing = null; shown = ''; layout(); this.state('idle'); el.focus({ preventScroll: true }); },
    hide() { el.hidden = true; held = null; },
    /// idle: a video can be made. making: said = how far. ready: it can be shared (or only saved, on a device that cannot share files).
    state(s, { said = '', share = true, both = true, can = true } = {}) {
      state = s; el.dataset.state = s; idleSaid = s === 'idle' ? said : ''; note.textContent = said || (s === 'idle' ? picked() : ''); main.hidden = s === 'idle' && !can; main.textContent = s === 'making' ? 'Cancel' : s === 'ready' ? (share ? 'Share video' : 'Save video') : 'Make video'; extra.hidden = !(s === 'ready' && share && both); main.classList.toggle('primary', s !== 'making');
    },
    /// Every frame.
    frame(row, on1) { now.style.left = pc(row); const s = `${clock(row)} / ${clock(n)}`; if (s !== shown) time.textContent = shown = s; if (on1 !== playing) { playing = on1; icon.setAttribute('d', on1 ? 'M6 4h4v16H6zM14 4h4v16h-4z' : 'M6 3.5v17L20 12z'); play.setAttribute('aria-label', on1 ? 'Pause' : 'Play'); } },
    get open() { return !el.hidden; }, get held() { return held !== null; },
    destroy() { doc.defaultView.removeEventListener('keydown', key); el.remove(); },
  };
}
