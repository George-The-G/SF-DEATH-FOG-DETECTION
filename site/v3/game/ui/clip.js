/* The screen a clip is watched on: play, scrub, trim, and make a video of it. Bare view (docs/DESIGN_LANGUAGE.md). Only the controls: open/cinema.js moves the film.
     on = { toggle(), seek(row), trim(a, b, row), tries(all), camera({ zoom | size | mm | follow | free | view | from }), make(), cancel(), share(), save(), close() }. */
import { createNav, padHere, reachable } from './pad.js';
import { SIZES, MMS, FREE } from '../render/lens.js';
const TICK = 60, LEAST = TICK; export const VIDEO_MOST = 120 * TICK; // the shortest clip that can be cut, and the longest that is made into a video (rows): it is put together in memory
export const clock = (rows) => { const s = Math.max(0, rows) / TICK; return `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`; };

/* a slider runs 0 to 100; lenses and sizes go by equal steps in how things look, not in the number */
const along = ([lo, hi], v) => Math.round(100 * Math.log(v / lo) / Math.log(hi / lo)), upTo = ([lo, hi], p) => lo * (hi / lo) ** (p / 100);
const pair = (key, name, a, b) => `<div class="df-clip-pick" role="group" aria-label="${name}"><span>${name}</span><button type="button" data-cam="${key}" data-v="${a[0]}">${a[1]}</button><button type="button" data-cam="${key}" data-v="${b[0]}">${b[1]}</button></div>`;
const slide = (key, name, lo, hi, most) => `<label class="df-wheels"><span>${name}</span><small>${lo}</small><input type="range" data-cam="${key}" min="0" max="${most}" step="1"><small>${hi}</small><output></output></label>`;

export function createClipView({ doc = document, root = doc.body, cams = false /* the Camera button */, on }) {
  const el = doc.createElement('div'); el.className = cams ? 'df-clip cams' : 'df-clip'; el.hidden = true; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Clip'); el.tabIndex = -1;
  el.innerHTML = `<div class="df-clip-top"><button type="button" data-a="close">Done</button><span></span></div>
    <div class="df-clip-low"><div class="df-clip-pick df-clip-tries" role="group" aria-label="Show" hidden><span>Show</span><button type="button" data-tries="">Best take</button><button type="button" data-tries="all">Every try</button></div>${cams ? `<div class="df-clip-cam" id="df-clip-cam" hidden>${pair('from', 'Filmer', ['ahead', 'Ahead'], ['behind', 'Behind'])}${pair('zoom', 'Zoom', ['auto', 'Auto'], ['fixed', 'Fixed'])}${slide('lens', 'Lens', 'Wide', 'Long', 100)}${pair('follow', 'Follow skater', ['on', 'On'], ['off', 'Off'])}${slide('free', 'Movement', 'Locked', 'Free', FREE)}</div>${pair('view', 'View', ['film', 'Film'], ['third', 'Third person'])}` : ''}<div class="df-clip-line"><button type="button" data-a="toggle" aria-label="Play"><svg viewBox="0 0 24 24" aria-hidden="true"><path/></svg></button>
    <div class="df-clip-track"><i class="all"></i><i class="cut"></i><b class="now"></b><button type="button" class="end" data-end="a" role="slider" aria-label="Start of the clip"></button><button type="button" class="end" data-end="b" role="slider" aria-label="End of the clip"></button></div><time></time></div>
    <p role="status"></p><div class="df-clip-acts"><button type="button" class="df-btn primary" data-a="make"></button><button type="button" class="df-btn" data-a="save">Save</button>${cams ? '<button type="button" class="df-btn" data-a="cam" aria-expanded="false" aria-controls="df-clip-cam">Camera</button>' : ''}</div></div>`;
  root.appendChild(el);
  const $ = (q) => el.querySelector(q), track = $('.df-clip-track'), cut = $('.cut'), now = $('.now'), ends = { a: $('[data-end="a"]'), b: $('[data-end="b"]') }, main = $('[data-a="make"]'), extra = $('[data-a="save"]'), note = $('p'), time = $('time'), title = $('.df-clip-top span'), icon = $('path'), play = $('[data-a="toggle"]');
  let n = 1, a = 0, b = 0, state = 'idle', held = null, playing = null, shown = ''; const pc = (r) => `${(100 * r / Math.max(1, n - 1)).toFixed(3)}%`;
  const low = $('.df-clip-low'), panel = $('.df-clip-cam'), camBtn = $('[data-a="cam"]'), lensIn = $('input[data-cam="lens"]'), freeIn = $('input[data-cam="free"]'); let cam = null;
  const openCam = (yes) => { if (!cams) return; panel.hidden = !yes; camBtn.setAttribute('aria-expanded', String(yes)); };
  if (cams) low.addEventListener('click', (e) => { const q = e.target.closest('button[data-cam]'); if (q) on.camera({ [q.dataset.cam]: q.dataset.cam === 'follow' ? q.dataset.v === 'on' : q.dataset.v }); });
  if (cams) panel.addEventListener('input', (e) => { const v = +e.target.value; on.camera(e.target === freeIn ? { free: v } : cam.zoom === 'fixed' ? { mm: upTo(MMS, v) } : { size: upTo(SIZES, v) }); });
  const tries = $('.df-clip-tries'); tries.addEventListener('click', (e) => { const q = e.target.closest('button'); if (q && state !== 'making' && q.getAttribute('aria-pressed') !== 'true') on.tries(!!q.dataset.tries); });
  let named = '', idleSaid = '', can1 = true, own = false; const over = () => b - a + 1 > VIDEO_MOST, picked = () => (can1 && over() ? 'A video can be 2 minutes long. Drag the ends to choose which.' : a > 0 || b < n - 1 ? `${clock(b - a + 1)} of it goes into the video` : '');
  function layout() {
    if (state === 'idle' && !idleSaid) note.textContent = picked(); main.disabled = state === 'idle' && over();
    cut.style.left = pc(a); cut.style.right = `${(100 - 100 * b / Math.max(1, n - 1)).toFixed(3)}%`; ends.a.style.left = pc(a); ends.b.style.left = pc(b);
    for (const [k, v, lo, hi] of [['a', a, 0, b - LEAST], ['b', b, a + LEAST, n - 1]]) { const e = ends[k]; e.setAttribute('aria-valuemin', String(Math.round(lo / TICK))); e.setAttribute('aria-valuemax', String(Math.round(hi / TICK))); e.setAttribute('aria-valuenow', String(Math.round(v / TICK))); e.setAttribute('aria-valuetext', clock(v)); }
  }
  const least = () => Math.min(LEAST, n - 1);
  function move(end, row) { if (can1) idleSaid = ''; if (end === 'a') a = Math.max(0, Math.min(b - least(), Math.round(row))); else b = Math.min(n - 1, Math.max(a + least(), Math.round(row))); layout(); on.trim(a, b, end === 'a' ? a : b); }
  const rowAt = (x) => { const r = track.getBoundingClientRect(); return Math.max(0, Math.min(1, (x - r.left) / Math.max(1, r.width))) * (n - 1); };
  track.addEventListener('pointerdown', (e) => {
    if (state === 'making') return; e.preventDefault(); track.setPointerCapture(e.pointerId); const r = track.getBoundingClientRect(), x = e.clientX - r.left, at = (v) => r.width * v / Math.max(1, n - 1), da = Math.abs(x - at(a)), db = Math.abs(x - at(b));
    held = Math.min(da, db) < 24 ? (da < db || (da === db && x < at(a)) ? 'a' : 'b') : 'now'; if (held === 'now') on.seek(rowAt(e.clientX)); else ends[held].focus({ preventScroll: true });
  });
  track.addEventListener('pointermove', (e) => { if (!held) return; const r = rowAt(e.clientX); if (held === 'now') on.seek(r); else move(held, r); });
  for (const t of ['pointerup', 'pointercancel']) track.addEventListener(t, () => { held = null; });
  el.addEventListener('click', (e) => { const q = e.target.closest('[data-a]'); if (!q) return; const k = q.dataset.a; if (k === 'make') { if (state === 'making') on.cancel(); else if (state === 'ready') on.share(); else on.make(); } else if (k === 'cam') openCam(panel.hidden); else on[k](); });
  const back = () => { if (!cams || panel.hidden) on.close(); else openCam(false); };
  const sideways = (d) => { const end = doc.activeElement?.dataset?.end; if (end) move(end, (end === 'a' ? a : b) + d * TICK / 4); else on.seek(null, d * TICK); }; // on an end it moves that, else the film
  const key = (e) => {
    if (el.hidden || e.defaultPrevented) return; const d = { ArrowLeft: -1, ArrowRight: 1 }[e.code];
    if (e.target?.type === 'range' && e.code !== 'Escape') return; // the arrow keys are the slider's
    if (e.code === 'Escape') { e.preventDefault(); back(); } else if (state === 'making') return;
    else if (d) { e.preventDefault(); sideways(d); } else if (e.code === 'Space' && !(doc.activeElement && doc.activeElement.dataset && (doc.activeElement.dataset.a || doc.activeElement.dataset.cam))) { e.preventDefault(); on.toggle(); }
  };
  /* a controller: up and down go through the buttons, left and right are the arrow keys, A presses, or plays where nothing is chosen */
  const nav = createNav(doc.defaultView, doc, { again: true });
  function pad() {
    if (el.hidden || !padHere(doc)) return; const n = nav.read(doc.defaultView.performance.now()), at = el.contains(doc.activeElement) && doc.activeElement !== el ? doc.activeElement : null;
    if (n.back) { back(); return; }
    if (n.move) { const f = [...el.querySelectorAll('button, input')].filter(reachable), i = f.indexOf(at); f[i < 0 ? (n.move > 0 ? 0 : f.length - 1) : (i + n.move + f.length) % f.length]?.focus(); }
    else if (n.side && at?.type === 'range') { at.value = +at.value + n.side * 5; at.dispatchEvent(new doc.defaultView.Event('input', { bubbles: true })); } else if (n.side && state !== 'making') sideways(n.side);
    if (n.press) { if (at && !at.dataset.end && at.type !== 'range') at.click(); else if (state !== 'making') on.toggle(); }
  }
  doc.defaultView.addEventListener('keydown', key);
  return {
    show(clip) { n = clip.n; a = clip.a; b = clip.b; own = !!clip.own; title.textContent = named = own ? `Your ride, ${clip.place}` : clip.who ? `${clip.who}, ${clip.place}` : clip.place || ''; tries.hidden = !clip.back; for (const q of tries.querySelectorAll('button')) q.setAttribute('aria-pressed', String(!!q.dataset.tries === !!clip.all)); el.classList.toggle('own', own); el.hidden = false; playing = null; shown = ''; layout(); openCam(false); this.state('idle'); nav.arm(); el.focus({ preventScroll: true }); },
    hide() { el.hidden = true; held = null; },
    /// The camera's choices (render/lens.js CAM).
    camera(c) {
      if (!cams) return;
      cam = c; const fixed = c.zoom === 'fixed', is = { zoom: c.zoom, follow: c.follow ? 'on' : 'off', view: c.view, from: c.from }; panel.querySelector('[data-cam="from"]').parentNode.hidden = !own || c.view === 'third'; for (const q of low.querySelectorAll('button[data-cam]')) q.setAttribute('aria-pressed', String(is[q.dataset.cam] === q.dataset.v));
      const put = (input, v, said) => { if (+input.value !== v) input.value = v; input.setAttribute('aria-valuetext', said); input.parentNode.querySelector('output').textContent = said; };
      put(lensIn, fixed ? along(MMS, c.mm) : along(SIZES, c.size), fixed ? `${Math.round(c.mm)} mm` : `${Math.round(c.size * 100)}%`); put(freeIn, c.free, `${c.free}°`); freeIn.disabled = !c.follow;
    },
    /// idle: a video can be made. making: said = how far. ready: it can be shared (or only saved, on a device that cannot share files).
    state(s, { said = '', share = true, both = true, can = true } = {}) {
      state = s; el.dataset.state = s; can1 = can; idleSaid = s === 'idle' && !(can && over()) ? said : ''; note.textContent = s === 'idle' && can && over() ? (said ? `${said}${said.endsWith('.') ? '' : '.'} ${picked()}` : picked()) : said || (s === 'idle' ? picked() : ''); main.hidden = s === 'idle' && !can; main.textContent = s === 'making' ? 'Cancel' : s === 'ready' ? (share ? 'Share video' : 'Save video') : 'Make video'; if (s === 'making') openCam(false); if (cams) camBtn.hidden = s === 'making'; extra.hidden = !(s === 'ready' && share && both); main.disabled = s === 'idle' && over(); main.classList.toggle('primary', s !== 'making');
    },
    /// Every frame. what: which try this is, in place of the name.
    frame(row, on1, what = '') { pad(); const head = what || named; if (title.textContent !== head) title.textContent = head; now.style.left = pc(row); const s = `${clock(row)} / ${clock(n)}`; if (s !== shown) time.textContent = shown = s; if (on1 !== playing) { playing = on1; icon.setAttribute('d', on1 ? 'M6 4h4v16H6zM14 4h4v16h-4z' : 'M6 3.5v17L20 12z'); play.setAttribute('aria-label', on1 ? 'Pause' : 'Play'); } },
    get open() { return !el.hidden; }, get held() { return held !== null; },
    destroy() { doc.defaultView.removeEventListener('keydown', key); el.remove(); },
  };
}
