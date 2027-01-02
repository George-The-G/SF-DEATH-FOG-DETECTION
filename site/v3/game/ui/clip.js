/* The screen a clip is watched on: play, scrub, trim, and make a video of it. The picture itself is for the finger: it turns the camera around the skater, two zoom, and a tap takes the controls away and brings them back. Bare view (docs/DESIGN_LANGUAGE.md). Only the controls: open/cinema.js moves the film.
     on = { toggle(), seek(row), trim(a, b, row), tries(all), camera({ zoom | size | mm | follow | free | view | from }), orbit(a, b), zoom(f), make(), slice(), cancel(), share(), save(), close() }. */
import { padNav } from '../../ui/padnav.js';
import { SIZES, MMS, FREE } from '../render/lens.js';
import { createTimeBar } from './timebar.js';
import { createHands } from './hands.js';
const LOOK = 2.2, TICK = 60, LEAST = TICK; export const VIDEO_MOST = 120 * TICK; // the shortest clip that can be cut, and the longest that is made into a video (rows): it is put together in memory
export const clock = (rows) => { const s = Math.max(0, rows) / TICK; return `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`; };

/* a slider runs 0 to 100; lenses and sizes go by equal steps in how things look, not in the number */
const along = ([lo, hi], v) => Math.round(100 * Math.log(v / lo) / Math.log(hi / lo)), upTo = ([lo, hi], p) => lo * (hi / lo) ** (p / 100);
const pick = (key, name, ...all) => `<div class="df-clip-pick" role="group" aria-label="${name}"><span>${name}</span>${all.map(([v, said]) => `<button type="button" data-cam="${key}" data-v="${v}">${said}</button>`).join('')}</div>`;
const slide = (key, name, lo, hi, most) => `<label class="df-wheels"><span>${name}</span><small>${lo}</small><input type="range" data-cam="${key}" min="0" max="${most}" step="1"><small>${hi}</small><output></output></label>`;

export function createClipView({ doc = document, root = doc.body, cams = false /* the Camera button */, on }) {
  const el = doc.createElement('div'); el.className = cams ? 'df-clip cams' : 'df-clip'; el.hidden = true; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Clip'); el.tabIndex = -1;
  el.innerHTML = `<div class="df-clip-top"><button type="button" data-a="close">Done</button><span></span></div>
    <div class="df-clip-low"><div class="df-clip-pick df-clip-tries" role="group" aria-label="Show" hidden><span>Show</span><button type="button" data-tries="">Best take</button><button type="button" data-tries="all">Every try</button></div>${cams ? `<div class="df-clip-cam" id="df-clip-cam" hidden>${pick('from', 'Filmer', ['ahead', 'Ahead'], ['behind', 'Behind'])}${pick('zoom', 'Zoom', ['auto', 'Auto'], ['fixed', 'Fixed'])}${slide('lens', 'Lens', 'Wide', 'Long', 100)}${pick('follow', 'Follow skater', ['on', 'On'], ['off', 'Off'])}${slide('free', 'Movement', 'Locked', 'Free', FREE)}</div>${pick('view', 'View', ['film', 'Film'], ['third', 'Third person'], ['orbit', 'Orbit'])}` : ''}<div class="df-clip-line"><button type="button" data-a="toggle" aria-label="Play"><svg viewBox="0 0 24 24" aria-hidden="true"><path/></svg></button><time></time>${cams ? '<button type="button" class="df-back-whole" data-a="cam" aria-expanded="false" aria-controls="df-clip-cam">Camera</button>' : '<span></span>'}</div>
    <p role="status"></p><div class="df-clip-acts"><button type="button" class="df-btn primary" data-a="make"></button><button type="button" class="df-btn" data-a="save">Save</button><button type="button" class="df-btn" data-a="again">Make again</button><button type="button" class="df-btn" data-a="slice" hidden>Cut a slice</button></div></div>`;
  const bar = createTimeBar({ doc, label: 'Where in the clip', ends: true, on: { to: (f) => { if (state !== 'making') on.seek(f * (n - 1)); }, step: (s) => { if (state !== 'making') on.seek(null, s * TICK); }, end: (k, f) => { if (state !== 'making') move(k, f * (n - 1)); } } });
  root.appendChild(el); el.querySelector('.df-clip-line').after(bar.el);
  const $ = (q) => el.querySelector(q), { ends } = bar, main = $('[data-a="make"]'), extra = $('[data-a="save"]'), again = $('[data-a="again"]'), piece = $('[data-a="slice"]'), note = $('p'), time = $('time'), title = $('.df-clip-top span'), icon = $('path'), play = $('[data-a="toggle"]');
  let n = 1, a = 0, b = 0, state = 'idle', playing = null, shown = '', bare = false, low = 0, looked = true; const part = (r) => r / Math.max(1, n - 1); // bare: the controls are away; low: the part of the screen they cover from below; looked: has the picture been turned, or is that still to be told
  const lowEl = $('.df-clip-low'), panel = $('.df-clip-cam'), camBtn = $('[data-a="cam"]'), lensIn = $('input[data-cam="lens"]'), freeIn = $('input[data-cam="free"]'); let cam = null;
  const openCam = (yes) => { if (!cams) return; panel.hidden = !yes; camBtn.setAttribute('aria-expanded', String(yes)); measure(); };
  const measure = () => { low = bare || el.hidden ? 0 : Math.min(0.5, Math.max(0, 1 - lowEl.getBoundingClientRect().top / Math.max(1, doc.defaultView.innerHeight))); };
  const strip = (yes) => { if (bare === yes) return; bare = yes; el.classList.toggle('bare', yes); for (const q of [lowEl, $('.df-clip-top')]) q.inert = yes; if (yes) el.focus({ preventScroll: true }); measure(); };
  const hands = createHands(el, { one: 'orbit', skip: 'button, .df-clip-low', on: { orbit: (x, y) => { if (!cams || state === 'making') return; on.orbit(x, y); told(); }, zoom: (f) => { if (!cams || state === 'making') return; on.zoom(f); told(); }, step: (s) => { if (state !== 'making') on.seek(null, s * TICK); }, tap: () => { if (state !== 'making') strip(!bare); } } });
  const told = () => { if (looked) return; looked = true; if (state === 'idle') { if (can1) idleSaid = ''; layout(); } };
  if (cams) lowEl.addEventListener('click', (e) => { const q = e.target.closest('button[data-cam]'); if (q) on.camera({ [q.dataset.cam]: q.dataset.cam === 'follow' ? q.dataset.v === 'on' : q.dataset.v }); });
  if (cams) panel.addEventListener('input', (e) => { const v = +e.target.value; on.camera(e.target === freeIn ? { free: v } : cam.zoom === 'fixed' ? { mm: upTo(MMS, v) } : { size: upTo(SIZES, v) }); });
  const tries = $('.df-clip-tries'); tries.addEventListener('click', (e) => { const q = e.target.closest('button'); if (q && state !== 'making' && q.getAttribute('aria-pressed') !== 'true') on.tries(!!q.dataset.tries); });
  let cuts = false, named = '', idleSaid = '', can1 = true, own = false; const over = () => b - a + 1 > VIDEO_MOST, picked = () => (can1 && over() ? 'A video can be 2 minutes long. Drag the ends to choose which.' : a > 0 || b < n - 1 ? `${clock(b - a + 1)} of it goes into the video` : cams && !looked ? 'Drag to look around, pinch to get closer' : '');
  function layout() {
    if (state === 'idle' && !idleSaid) note.textContent = picked(); main.disabled = state === 'idle' && over();
    bar.cut(part(a), part(b));
    for (const [k, v, lo, hi] of [['a', a, 0, b - LEAST], ['b', b, a + LEAST, n - 1]]) { const e = ends[k]; e.setAttribute('aria-valuemin', String(Math.round(lo / TICK))); e.setAttribute('aria-valuemax', String(Math.round(hi / TICK))); e.setAttribute('aria-valuenow', String(Math.round(v / TICK))); e.setAttribute('aria-valuetext', clock(v)); }
  }
  const least = () => Math.min(LEAST, n - 1);
  function move(end, row) { if (can1) idleSaid = ''; if (end === 'a') a = Math.max(0, Math.min(b - least(), Math.round(row))); else b = Math.min(n - 1, Math.max(a + least(), Math.round(row))); layout(); on.trim(a, b, end === 'a' ? a : b); }
  el.addEventListener('click', (e) => { const q = e.target.closest('[data-a]'); if (!q) return; const k = q.dataset.a; if (k === 'make') { if (state === 'making') on.cancel(); else if (state === 'ready') on.share(); else on.make(); } else if (k === 'again') on.make(); else if (k === 'cam') openCam(panel.hidden); else on[k](); });
  const back = () => { if (bare) strip(false); else if (!cams || panel.hidden) on.close(); else openCam(false); };
  const sideways = (d) => { const end = doc.activeElement?.dataset?.end; if (end) move(end, (end === 'a' ? a : b) + d * TICK / 4); else on.seek(null, d * TICK); }; // on an end it moves that, else the film
  const key = (e) => {
    if (el.hidden || e.defaultPrevented) return; if (e.code === 'KeyH' && !e.ctrlKey && !e.metaKey && !e.altKey && state !== 'making') { strip(!bare); return; } const d = { ArrowLeft: -1, ArrowRight: 1 }[e.code];
    if (e.target?.type === 'range' && e.code !== 'Escape') return; // the arrow keys are the slider's
    if (e.code === 'Escape') { e.preventDefault(); back(); } else if (state === 'making') return;
    else if (d) { e.preventDefault(); sideways(d); } else if (e.code === 'Space' && !(doc.activeElement && doc.activeElement.dataset && (doc.activeElement.dataset.a || doc.activeElement.dataset.cam || doc.activeElement.dataset.step))) { e.preventDefault(); on.toggle(); }
  };
  /* a controller: from button to button, and on Play and the ends of the clip left and right move the film (../../ui/padnav.js) */
  const offPad = padNav(doc.defaultView).layer({ el, z: 25, first: '[data-a="toggle"]', back, zones: ['.df-clip-top', '.df-clip-tries', '.df-clip-cam', '.df-clip-pick', '.df-clip-line', '.df-back-row', '.df-clip-acts'],
    look: cams ? { turn: (x, y) => { if (state === 'making') return; on.orbit(x * LOOK, y * LOOK); told(); }, zoom: (z) => { if (state === 'making') return; on.zoom(Math.exp(-z * 1.6)); told(); } } : null, open: () => !el.hidden, lift: () => (low ? low * doc.defaultView.innerHeight + 6 : 0) /* over the controls, not on them */, keys: { A: ['Play or pause', () => on.toggle(), () => bare && state !== 'making'], Y: [() => (bare ? 'Show controls' : 'Hide controls'), () => strip(!bare), () => state !== 'making'] },
    side: (e, d) => { if (e.dataset.a !== 'toggle' && !e.dataset.end && e !== bar.bar) return false; if (state !== 'making') { if (e.dataset.end) sideways(d); else on.seek(null, d * TICK); } return true; }, press: (e) => { if (!e.dataset.end && e !== bar.bar) return false; if (state !== 'making') on.toggle(); return true; } });
  doc.defaultView.addEventListener('keydown', key); doc.defaultView.addEventListener('resize', measure); const removeSize = () => doc.defaultView.removeEventListener('resize', measure);
  return {
    /// slices: a few seconds of it can be cut out for the form check page (open/slice.js).
    show(clip, slices = false) { cuts = slices; n = clip.n; a = clip.a; b = clip.b; own = !!clip.own; title.textContent = named = own ? `Your ride, ${clip.place}` : clip.who ? `${clip.who}, ${clip.place}` : clip.place || ''; tries.hidden = !clip.back; for (const q of tries.querySelectorAll('button')) q.setAttribute('aria-pressed', String(!!q.dataset.tries === !!clip.all)); el.classList.toggle('own', own); el.hidden = false; playing = null; shown = ''; looked = clip.cam?.view === 'orbit'; strip(false); layout(); openCam(false); this.state('idle'); el.focus({ preventScroll: true }); },
    hide() { strip(false); el.hidden = true; bar.drop(); hands.clear(); low = 0; },
    /// The camera's choices (render/lens.js CAM).
    camera(c) {
      if (!cams) return;
      cam = c; const fixed = c.zoom === 'fixed', is = { zoom: c.zoom, follow: c.follow ? 'on' : 'off', view: c.view, from: c.from }; const orbit = c.view === 'orbit'; for (const [k, v] of [['from', !own || c.view !== 'film'], ['follow', orbit], ['free', orbit]]) panel.querySelector(`[data-cam="${k}"]`).parentNode.hidden = v; for (const q of lowEl.querySelectorAll('button[data-cam]')) q.setAttribute('aria-pressed', String(is[q.dataset.cam] === q.dataset.v));
      const put = (input, v, said) => { if (+input.value !== v) input.value = v; input.setAttribute('aria-valuetext', said); input.parentNode.querySelector('output').textContent = said; };
      put(lensIn, fixed ? along(MMS, c.mm) : along(SIZES, c.size), fixed ? `${Math.round(c.mm)} mm` : `${Math.round(c.size * 100)}%`); put(freeIn, c.free, `${c.free}°`); freeIn.disabled = !c.follow; measure();
    },
    /// idle: a video can be made. making: said = how far. ready: it can be shared (or only saved, on a device that cannot share files).
    state(s, { said = '', share = true, both = true, can = true, again: anew = false /* it was made from somewhere else */ } = {}) {
      state = s; el.dataset.state = s; can1 = can; idleSaid = s === 'idle' && !(can && over()) ? said : ''; note.textContent = s === 'idle' && can && said && cams && !looked && !over() ? `${said}${said.endsWith('.') ? '' : '.'} Drag to look around` : s === 'idle' && can && over() ? (said ? `${said}${said.endsWith('.') ? '' : '.'} ${picked()}` : picked()) : said || (s === 'idle' ? picked() : ''); main.hidden = s === 'idle' && !can; main.textContent = s === 'making' ? 'Cancel' : s === 'ready' ? (share ? 'Share video' : 'Save video') : 'Make video'; if (s === 'making') openCam(false); if (cams) camBtn.hidden = s === 'making'; extra.hidden = !(s === 'ready' && share && both); again.hidden = !(s === 'ready' && anew); piece.hidden = !cuts || s !== 'idle'; main.disabled = s === 'idle' && over(); main.classList.toggle('primary', s !== 'making'); if (s === 'making') strip(false); measure();
    },
    /// Every frame. what: which try this is, in place of the name.
    frame(row, on1, what = '', dt = 0) { bar.frame(dt); const head = what || named; if (title.textContent !== head) title.textContent = head; bar.set(part(row)); const s = `${clock(row)} / ${clock(n)}`; if (s !== shown) { time.textContent = shown = s; bar.bar.setAttribute('aria-valuemin', '0'); bar.bar.setAttribute('aria-valuemax', String(Math.round(n / TICK))); bar.bar.setAttribute('aria-valuenow', String(Math.round(row / TICK))); bar.bar.setAttribute('aria-valuetext', s); } if (on1 !== playing) { playing = on1; icon.setAttribute('d', on1 ? 'M6 4h4v16H6zM14 4h4v16h-4z' : 'M6 3.5v17L20 12z'); play.setAttribute('aria-label', on1 ? 'Pause' : 'Play'); } },
    get open() { return !el.hidden; }, get held() { return bar.held; }, /** The part of the screen that is covered from below. */ get low() { return low; },
    destroy() { offPad(); removeSize(); doc.defaultView.removeEventListener('keydown', key); el.remove(); },
  };
}
