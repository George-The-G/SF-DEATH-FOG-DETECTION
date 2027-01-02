/* Every menu with a controller. One navigation for all pages: what you are on is filled (a slider or a field gets a frame), the cross and the left stick move it by where things stand on the screen, LB and RB jump from section to section (or turn the
   tabs, and then LT and RT jump), A presses, B goes back, the right stick reads on. Over a map the left stick moves the map and A picks what is under the mark in the middle; the cross leads into the buttons around it.
   What is played has its own controls (../game/ui/pad.js); while one rides, the cross up leads into what stands on the screen, such as a finished run ("strip").
     const nav = padNav(window), off = nav.layer({ ... });     the open layer with the highest z has the controller; of equals the one added last
       el: its element, or a function that gives it; open(): is it up? Left out: while el is seen
       zones: selectors of its sections, the innermost counts; ordered: LB and RB follow that list, not the page. tabs: selector of its tabs
       first: selector of where one begins; items: selector of more things to press; again(): where to go on when what was pressed is gone
       back(): B; menu(): the Menu button, else as B; keys: { X, Y: [what it does, f, may()] }, and A, which then presses nothing; press(el), side(el, d) -> true when that was all
       map: { on(), pan(x, y), turn(x, y), zoom(d), pick(x, y), mid() -> [x, y] }: px, and steps of the map's zoom, since the last picture; what: 'Choose'
       lift: px (or a function) the line of buttons stands above the bottom; left(): stands it at the left instead; room(): its width in px, so that it breaks into lines beside what else is there
       over: true: also while frames lie on the page (../party.js)
       turn(x): the right stick to a side, on a page without a map
       look: { turn(x, y), zoom(d) }: on a page over a picture, the right stick and the triggers move the picture
       strip: true: only after the cross up, for a few seconds; pads(gamepad): whose buttons count
   Rules: docs/DESIGN_LANGUAGE.md, "With a controller". Tests: tests_js/game/padnav.test.mjs. */
import { touched, pressed, stick, PADS, noEcho, padBusy } from '../game/ui/pad.js';

export const WAYS = { up: 12, down: 13, left: 14, right: 15 };
const AGAIN = [380, 105], SLIDE = [300, 55], REST = 350, STRIP = 6000, EDGE = 700; // ms until a held way repeats and between repeats, the same on a slider; ms a slider rests before it says it is done; ms a strip stays without a press; ms the trigger is held at the end of a map before it leads out
const ITEMS = 'button, a[href], input, select, textarea, summary, [role="button"], [role="tab"], [role="slider"]';
const CHOICE = '.df-cards, .df-ward-picks, .df-ward-colours, .seg, .pt-of, .pt-tabs, .ow-layers, #shapes, [role="tablist"], [role="listbox"]', CHOSEN = '[aria-selected="true"], [aria-pressed="true"], [aria-current="true"], .sel, .on';
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), out = (v, a, b) => Math.max(a - v, v - b, 0);

/** Where a step leads: list = [{ x0, y0, x1, y1, zone, roll: what it scrolls in, w0, w1: how wide its line is, for choices at the right end of one }], i = where one is, way, aim = the x one came down with. The own section comes first. -> index, -1 for nowhere. */
export function stepTo(list, i, way, aim = null) {
  const a = list[i], flat = way === 'left' || way === 'right', s = way === 'down' || way === 'right' ? 1 : -1; if (!a) return -1;
  const x = aim ?? aimOf(a), y = (a.y0 + a.y1) / 2; let best = -1, least = Infinity;
  for (const ring of [0, 1, 2]) { // the own section, then the rest of the list that scrolls under it, also what is out of sight there, then everything else
    const own = ring === 0; list.forEach((b, k) => {
      if (k === i || (b.zone === a.zone ? 0 : a.roll && b.roll === a.roll ? 1 : 2) !== ring) return;
      const [a0, a1, b0, b1] = flat ? [a.x0, a.x1, b.x0, b.x1] : [a.y0, a.y1, b.y0, b.y1], slack = Math.min(a1 - a0, b1 - b0) * .4, gap = s > 0 ? b0 - a1 : a0 - b1; if (gap < -slack) return;
      const off = flat ? Math.max(0, b.y0 - a.y1, a.y0 - b.y1) : own ? out(x, b.x0, b.x1) : out(x, b.w0 ?? b.x0, b.w1 ?? b.x1), near = Math.max(0, gap); if (flat && (own ? off > 0 : off > near * 1.2 + 12)) return;
      const score = near + off * (flat ? 3 : own ? 1.2 : 1.6) + .02 * Math.abs(flat ? (b.y0 + b.y1) / 2 - y : aimOf(b) - x); if (score < least) { least = score; best = k; }
    });
    if (best >= 0) return best;
  }
  return -1;
}
/** What one aims with: near the left end of wide things, for that is where the lettering begins. */
export const aimOf = (b) => b.x0 + Math.min((b.x1 - b.x0) / 2, 60);
/** Nothing further up or down: the thing at the other end of the screen, not one in the own row. -> index */
export function endOf(list, i, way) {
  const a = list[i], s = way === 'down' ? 1 : -1; let best = way === 'down' ? 0 : list.length - 1, y = Infinity;
  list.forEach((b, k) => { const at = s > 0 ? b.y0 : -b.y1; if (k !== i && (b.y1 <= a.y0 + 1 || b.y0 >= a.y1 - 1) && at < y - 1) { y = at; best = k; } }); return best;
}
/** A slider's next value: its own smallest step, or, held, a fortieth of its way. */
export function slideTo({ min, max, step, value }, d, held = true) { const lo = +(min || 0), hi = max === '' || max === undefined ? 100 : +max, own = +step > 0 ? +step : 0, by = Math.max(own, own ? (held ? Math.ceil((hi - lo) / 40 / own - 1e-9) * own : 0) : (hi - lo) / 48); return clamp(+value + d * by, lo, hi); }

const LOOK = `.pn-ring { position: fixed; left: 0; top: 0; z-index: 2147483600; pointer-events: none; border-radius: 5px; box-shadow: 0 0 0 4px var(--ui-at, #ffc21a), 0 0 0 7px rgba(9, 15, 30, .85); }
/* where one is, is filled: a colour no button has of its own. What is switched on has a dark line along its foot */
body[data-ui-pad-at="fill"] :is(:focus, .seat-at) { background: var(--ui-at, #ffc21a) !important; color: rgb(var(--ui-deep, 9, 15, 30)) !important; text-shadow: none !important; box-shadow: none !important; opacity: 1 !important; }
body[data-ui-pad-at="fill"] :is(:focus, .seat-at) :not(option) { color: inherit !important; text-shadow: none !important; } body[data-ui-pad-at="fill"] :is(:focus, .seat-at) svg { filter: none !important; }
body[data-ui-pad-at="fill"] :is(:focus, .seat-at):is([aria-selected="true"], [aria-pressed="true"], [aria-current="true"], .sel, .on) { box-shadow: inset 0 -4px rgb(var(--ui-deep, 9, 15, 30)) !important; }
body[data-ui-pad-at] input[type="range"]:is(:focus, .seat-at) { accent-color: var(--ui-at, #ffc21a); }
.pn-ring[hidden], .pn-mark[hidden], .pn-hint[hidden] { display: none; }
body[data-ui-pad="on"], body[data-ui-pad="on"] * { cursor: none !important; }
body[data-ui-pad="on"] :focus, body[data-ui-pad="on"] .seat-at { outline: none !important; }
.pn-mark { position: fixed; left: 0; top: 0; z-index: 60; width: 26px; height: 26px; margin: -13px 0 0 -13px; pointer-events: none; border-radius: 50%; box-shadow: inset 0 0 0 2px #fff, 0 0 0 1.5px rgba(9, 15, 30, .7); }
.pn-mark::after { content: ''; position: absolute; left: 11px; top: 11px; width: 4px; height: 4px; border-radius: 50%; background: #fff; box-shadow: 0 0 0 1.5px rgba(9, 15, 30, .7); }
.pn-hint { position: fixed; z-index: 2147483500; right: max(14px, env(safe-area-inset-right, 0px)); bottom: max(10px, env(safe-area-inset-bottom, 0px)); display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 4px 14px; max-width: min(46vw, 640px); pointer-events: none; color: var(--ui-ink, #fff); font: 500 15px/1.3 var(--ui-font, system-ui, sans-serif); text-shadow: var(--ui-halo, 0 0 4px #000); }
.pn-hint.left { right: auto; left: max(14px, env(safe-area-inset-left, 0px)); justify-content: flex-start; max-width: min(34vw, 640px); }
.pn-hint span { display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; } .pn-hint kbd { min-width: 22px; height: 22px; padding: 0 6px; border-radius: 11px; box-shadow: inset 0 0 0 1.5px currentColor; background: rgba(9, 15, 30, .55); font: 600 13px/22px var(--ui-font, system-ui, sans-serif); text-align: center; text-shadow: none; }
.pn-box { position: fixed; inset: 0; z-index: 2147483000; display: grid; place-content: center; background: rgba(9, 15, 30, .72); color: var(--ui-ink, #fff); font: 500 17px/1.35 var(--ui-font, system-ui, sans-serif); }
.pn-box > div { width: min(620px, 92vw); max-height: 86vh; overflow: auto; padding: 20px; background: rgb(var(--ui-deep, 9, 15, 30)); box-shadow: inset 0 0 0 1px var(--ui-line, rgba(255, 255, 255, .34)); }
.pn-box h2 { margin: 0 0 12px; font-size: 20px; font-weight: 600; } .pn-box output { display: block; min-height: 44px; margin-bottom: 14px; padding: 8px 2px; border-bottom: 1.5px solid currentColor; font-size: 24px; white-space: pre-wrap; overflow-wrap: anywhere; } .pn-box output::after { content: '|'; opacity: .6; }
.pn-row { display: flex; gap: 6px; justify-content: center; margin-bottom: 6px; } .pn-box button { flex: 1 1 0; min-width: 0; min-height: 46px; padding: 0 6px; border: 0; border-radius: 2px; background: rgba(255, 255, 255, .09); color: inherit; font: inherit; cursor: pointer; } .pn-list button { display: block; width: 100%; padding: 0 14px; margin-bottom: 6px; text-align: left; } .pn-list button[aria-pressed="true"] { box-shadow: inset 0 0 0 2px currentColor; }`;

/** The navigation of a page; one for each window. */
export function padNav(win = window) { return (win.__padNav ||= create(win)); }

function create(win) {
  noEcho(win); const doc = win.document, layers = [], was = new Map(), kept = new WeakMap(); let raf = 0, slot = -1, on = false, last = null, blocked = 0, then = 0, way = '', wayAt = 0, moved = null, movedT = 0, edge = 0, strip = 0, ui = null, told = '', mode = 'ui';
  const seen = (e) => !!e && !e.hidden && e.getClientRects().length > 0 && (e.checkVisibility?.({ visibilityProperty: true }) ?? true);
  const rootOf = (L) => (typeof L.el === 'function' ? L.el() : L.el) || null, up = (L) => (L.open ? !!L.open() : seen(rootOf(L)));
  const top = () => { let b = null; for (const L of layers) if ((!b || (L.z || 0) >= (b.z || 0)) && up(L)) b = L; return b; };

  // @sec: what there is on a screen
  const folded = (e) => { const f = e.closest('details:not([open])'); return !!f && !(e.tagName === 'SUMMARY' && e.parentElement === f && !f.parentElement?.closest('details:not([open])')); };
  const strange = (e) => e.tagName === 'A' && e.target === '_blank' && e.origin !== win.location.origin; // another site in a new window: from there a controller finds no way back
  const box = (e) => { let r = e.getBoundingClientRect(); if (e.tagName === 'INPUT' && /^(checkbox|radio|file)$/.test(e.type)) { const l = e.closest('label'); if (l) r = l.getBoundingClientRect(); } return r; };
  const can = (e) => !e.disabled && e.getAttribute('aria-disabled') !== 'true' && e.type !== 'hidden' && !e.closest('[hidden], [inert]') && !folded(e) && !strange(e) && (seen(e) || (e.tagName === 'INPUT' && seen(e.closest('label'))));
  const items = (L) => { const r = rootOf(L) || doc.body, q = L.only || (L.items ? `${ITEMS}, ${L.items}` : ITEMS); return [...r.querySelectorAll(q)].filter((e) => can(e) && !(L.not && e.closest(L.not))); };
  const zoneOf = (L, e) => (L.zones && e.closest(L.zones.join(','))) || rootOf(L);
  const boxes = (L, list) => list.map((e) => { const r = box(e), w = e.closest('.pt-pick')?.getBoundingClientRect(); return { e, w0: w?.left, w1: w?.right, x0: r.left, y0: r.top, x1: r.right, y1: r.bottom, zone: L.zones ? e.closest(L.zones.join(',')) || e : e.parentElement /* in no section: one of its own, or two such buttons would jump over the section between them */, roll: scroller(e) }; });
  /* a bar that sticks to the edge of a list lies over what scrolls under it. From the list it counts where it belongs, say after the last thing; from the bar, only what it leaves free counts */
  const barOf = (b) => { if (b.roll) for (let p = b.e; p && p !== b.roll; p = p.parentElement) if (win.getComputedStyle(p).position === 'sticky') return p; return null; };
  function laid(L, list, e) {
    const all = boxes(L, list), bars = new Map(all.map((b) => [b, barOf(b)])), here = all.find((b) => b.e === e), own = here && bars.get(here), home = new Map(); if (own) { const r = own.getBoundingClientRect(); return all.filter((b) => b.roll !== here.roll || bars.get(b) || b.y1 <= r.top + 2 || b.y0 >= r.bottom - 2).filter((b) => b.roll !== here.roll || bars.get(b) || !under(r, here.roll, b)); }
    for (const p of new Set(bars.values())) if (p) { const was0 = p.style.position, y = p.getBoundingClientRect().top; p.style.position = 'static'; home.set(p, p.getBoundingClientRect().top - y); p.style.position = was0; }
    for (const b of all) { const by = home.get(bars.get(b)) || 0; b.y0 += by; b.y1 += by; } return all;
  }
  /* beyond a bar, out of sight: below one at the bottom, above one at the top */
  const under = (r, roll, b) => { const s = roll.getBoundingClientRect(); return r.top + r.bottom > s.top + s.bottom ? b.y0 >= r.bottom - 2 : b.y1 <= r.top + 2; };
  const keyOf = (e) => [e.tagName, e.id, ...[...e.attributes].filter((a) => a.name.startsWith('data-')).map((a) => `${a.name}=${a.value}`), e.id || e.dataset?.id ? '' : e.getAttribute('aria-label') || (e.tagName === 'BUTTON' && !Object.keys(e.dataset).length ? e.textContent : '')].join('|');
  const mem = (L) => { let m = kept.get(L); if (!m) kept.set(L, m = { mode: L.map ? 'map' : 'ui', zones: new WeakMap() }); return m; };
  const at = (L) => { const a = doc.activeElement; if (!a || a === doc.body || !(rootOf(L) || doc.body).contains(a)) return null; return can(a) && (a.matches(ITEMS) || (L.items && a.matches(L.items))) && !(L.only && !a.matches(L.only)) && !(L.not && a.closest(L.not)) ? a : null; };

  // @sec: moving the ring
  function to(L, e, aim = null) {
    if (!e) return false; const m = mem(L); e.focus({ preventScroll: true }); if (doc.activeElement !== e && e.tabIndex < 0) { e.tabIndex = -1; e.focus({ preventScroll: true }); }
    const t = e.tagName === 'INPUT' && e.closest('label') ? e.closest('label') : e; t.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }); if (first(L, e)) scroller(e)?.scrollTo?.({ top: 0 }); // the heading over the first one shows too
    m.aim = aim; note(L, e); return true;
  }
  const first = (L, e) => { const s = scroller(e); if (!s) return false; const r = s.getBoundingClientRect(), q = box(e); return s.scrollTop > 0 && s.scrollTop + q.bottom - r.top < s.clientHeight * .8 && items(L).find((o) => s.contains(o)) === e; };
  function note(L, e) { const m = mem(L), r = box(e); m.e = e; m.key = keyOf(e); m.box = { x0: r.left, y0: r.top, x1: r.right, y1: r.bottom }; const z = zoneOf(L, e); if (z) m.zones.set(z, m.key); }
  /* where one is, or where to go on: the same thing drawn anew, what the page names, or what now stands nearest to it */
  function find(L) {
    const list = items(L); if (!list.length) return null; const m = mem(L);
    if (m.key && !m.fresh) { const same = list.find((e) => keyOf(e) === m.key), next = same || L.again?.(m); if (next && list.includes(next)) return next; }
    if (m.box && !m.fresh && !L.map && !L.strip) { const cx = aimOf(m.box), cy = (m.box.y0 + m.box.y1) / 2; return boxes(L, list).sort((a, b) => Math.hypot(aimOf(a) - cx, (a.y0 + a.y1) / 2 - cy) - Math.hypot(aimOf(b) - cx, (b.y0 + b.y1) / 2 - cy))[0].e; }
    const root = rootOf(L) || doc.body, named = [...(L.first ? root.querySelectorAll(L.first) : [])].find((e) => list.includes(e)); return named || list.find((e) => e.matches('.primary, .solid')) || list.find((e) => e.matches(CHOSEN)) || list[0];
  }
  /* into a row of choices: at the one that is chosen */
  function enter(L, list, e) {
    const z = e.closest(CHOICE); if (!z || (at(L) && z.contains(at(L)))) return e; const c = list.filter((q) => z.contains(q)), sel = c.filter((q) => q.matches(CHOSEN)); if (sel.length !== 1) return e;
    return z.getBoundingClientRect().height < box(sel[0]).height * 2.2 ? sel[0] : e;
  }
  function move(L, d, again = false) {
    const e = at(L); if (!e) { to(L, find(L)); return; } if ((d === 'left' || d === 'right') && sideways(L, e, d === 'right' ? 1 : -1, again)) return;
    const list = laid(L, items(L), e), i = list.findIndex((b) => b.e === e), m = mem(L), aim = m.aim ?? (list[i] ? aimOf(list[i]) : null), go = stepTo(list, i, d, aim), r = list[go]?.roll, k = r && r !== list[i].roll && (d === 'up' || d === 'down') ? list[d === 'down' ? 'findIndex' : 'findLastIndex']((b) => b.roll === r) : go; // into a list from above at its top, from below at its end, wherever it was scrolled to
    if (k < 0) { if ((d === 'up' || d === 'down') && !((scroller(e) || list.length < 3) && read(L, d === 'down' ? 160 : -160)) && !again && list.length > 2 && !L.map) to(L, list[endOf(list, i, d)].e); return; } /* nothing further: the page itself goes on, and at its end the other end follows */ to(L, enter(L, list.map((b) => b.e), list[k].e), d === 'up' || d === 'down' ? aim : null);
  }
  function sideways(L, e, d, again) {
    if (L.side?.(e, d)) return true; if (e.type !== 'range') return false; const v = slideTo(e, d, again); if (moved && moved !== e) settle(); e.value = v; moved = e; movedT = win.performance.now(); e.dispatchEvent(new win.Event('input', { bubbles: true })); return true;
  }
  const settle = () => { const e = moved; moved = null; if (e?.isConnected) e.dispatchEvent(new win.Event('change', { bubbles: true })); };
  function sections(L) {
    const list = items(L), z = new Map(); for (const e of list) { const k = zoneOf(L, e); if (!z.has(k)) z.set(k, []); z.get(k).push(e); }
    const all = [...z]; if (L.ordered) { const n = ([k]) => L.zones.findIndex((s) => k?.matches?.(s)); all.sort((a, b) => n(a) - n(b)); } return all;
  }
  function jump(L, d) {
    const all = sections(L); if (!all.length) return; const e = at(L), i = all.findIndex(([, l]) => l.includes(e)), [z, l] = all[i < 0 ? (d > 0 ? 0 : all.length - 1) : (i + d + all.length) % all.length], key = mem(L).zones.get(z);
    const one = l.filter((q) => q.matches(CHOSEN)); to(L, l.find((q) => keyOf(q) === key) || (one.length === 1 && one[0].closest(CHOICE) ? one[0] : l[0]));
  }
  const tabsOf = (L) => (L.tabs ? [...(rootOf(L) || doc).querySelectorAll(L.tabs)].filter((e) => seen(e) && !e.disabled) : []);
  function turnTab(L, d) { const t = tabsOf(L), i = t.findIndex((e) => e.matches(CHOSEN)); const e = t[(i + d + t.length) % t.length]; to(L, e); e.click(); }
  function scroller(e) { for (let p = e; p && p !== doc.documentElement; p = p.parentElement) if (p.scrollHeight > p.clientHeight + 4 && /auto|scroll/.test(win.getComputedStyle(p).overflowY)) return p; return null; }
  function read(L, dy) { const r = rootOf(L); const s = (at(L) && scroller(at(L))) || (r && [r, ...r.querySelectorAll('*')].find((p) => p.scrollHeight > p.clientHeight + 4 && /auto|scroll/.test(win.getComputedStyle(p).overflowY))); if (!s) return false; const was0 = s.scrollTop; s.scrollTop += dy; return Math.abs(s.scrollTop - was0) >= 1; }

  // @sec: pressing
  function press(L) {
    const e = at(L); if (!e) { to(L, find(L)); return; } note(L, e); mem(L).pressed = win.performance.now(); if (L.press?.(e)) return;
    if (e.tagName === 'SELECT') choose(e); else if (e.tagName === 'TEXTAREA' || (e.tagName === 'INPUT' && /^(text|search|url|email|tel|number|password)$/.test(e.type))) { if (!e.readOnly) write(e); }
    else if (e.type === 'range') return; else if (e.tagName === 'A' && e.target === '_blank') win.location.href = e.href; else e.click();
  }
  /* a list or letters over everything: Steam and a browser alone bring none for a controller */
  function sheet(html, L) {
    const el = doc.createElement('div'); el.className = 'pn-box'; el.setAttribute('role', 'dialog'); el.innerHTML = `<div>${html}</div>`; doc.body.append(el); const off = api.layer({ el, z: 1e6, ...L }); return { el, close() { off(); el.remove(); } };
  }
  const words = (e) => (e.getAttribute('aria-label') || e.closest('label')?.querySelector('span')?.textContent || e.placeholder || '').trim(), esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  function choose(e) {
    const all = [...e.options].filter((o) => !o.disabled && !o.hidden), s = sheet(`<h2>${esc(words(e))}</h2><div class="pn-list">${all.map((o, i) => `<button type="button" data-i="${i}" aria-pressed="${o.selected}">${esc(o.text)}</button>`).join('')}</div>`, { first: '[aria-pressed="true"]', back: () => shut() }), shut = () => { s.close(); if (e.isConnected) e.focus({ preventScroll: true }); };
    s.el.addEventListener('click', (ev) => { const b = ev.target.closest('button'); if (!b) return; const o = all[+b.dataset.i], same = o.selected; shut(); if (same) return; e.value = o.value; for (const t of ['input', 'change']) e.dispatchEvent(new win.Event(t, { bubbles: true })); });
  }
  const ROWS = ['1234567890', 'qwertyuiop', 'asdfghjkl', "zxcvbnm'-.,"];
  function write(e) {
    const before = e.value, most = e.maxLength > 0 ? e.maxLength : 200, plain = e.type === 'number', set = (v) => { e.value = v; e.dispatchEvent(new win.Event('input', { bubbles: true })); show(); }; let text = before, big = false;
    const s = sheet(`<h2>${esc(words(e))}</h2><output></output>${(plain ? ['1234567890.-'] : ROWS).map((r) => `<div class="pn-row">${[...r].map((c) => `<button type="button" data-c="${esc(c)}">${esc(c)}</button>`).join('')}</div>`).join('')}<div class="pn-row">${plain ? '' : '<button type="button" data-k="big" aria-pressed="false">Capitals</button><button type="button" data-k="space">Space</button>'}<button type="button" data-k="rub">Delete</button><button type="button" data-k="done">Done</button></div>`, {
      first: plain ? '[data-c="1"]' : '[data-c="g"]', back: () => shut(false), menu: () => shut(true), keys: { X: ['Delete', () => key('rub')], ...(plain ? {} : { Y: ['Space', () => key('space')] }) },
    }), said = s.el.querySelector('output');
    const caps = () => big || (/words|sentences/.test(e.getAttribute('autocapitalize') || '') && /(^|\s)$/.test(text));
    function show() { said.textContent = text; const up1 = caps(); for (const b of s.el.querySelectorAll('[data-c]')) b.textContent = up1 ? b.dataset.c.toUpperCase() : b.dataset.c; s.el.querySelector('[data-k="big"]')?.setAttribute('aria-pressed', String(big)); }
    function shut(keep) { s.close(); if (!e.isConnected) return; if (!keep && e.value !== before) { e.value = before; e.dispatchEvent(new win.Event('input', { bubbles: true })); } e.focus({ preventScroll: true }); if (!keep) return; e.dispatchEvent(new win.Event('change', { bubbles: true })); if (e.type === 'search' && e.form && text.trim()) e.form.requestSubmit(); }
    function key(k, c = '') { if (k === 'done') { shut(true); return; } if (k === 'big') { big = !big; show(); return; } if (k === 'rub') text = [...text].slice(0, -1).join(''); else if (text.length < most) text += k === 'space' ? ' ' : caps() ? c.toUpperCase() : c; set(text); }
    s.el.addEventListener('click', (ev) => { const b = ev.target.closest('button'); if (b) key(b.dataset.k, b.dataset.c); }); show();
  }

  // @sec: what one sees of it
  function dress() {
    if (ui) return; const css = doc.createElement('style'); css.textContent = LOOK; doc.head.append(css); ui = {}; for (const k of ['ring', 'mark', 'hint']) { ui[k] = doc.createElement('div'); ui[k].className = `pn-${k}`; ui[k].hidden = true; ui[k].setAttribute('aria-hidden', 'true'); }
  }
  /* a slider, a box to tick and a field keep their own look, in a thick frame */
  const filled = (e) => !e.matches('input, textarea');
  function draw(L, active) {
    if (!ui) return; for (const k of ['ring', 'mark', 'hint']) if (!ui[k].isConnected) doc.body.append(ui[k]);
    const map = active && L.map && mode === 'map' && L.map.on(), e = active && !map && (!L.strip || strip) ? at(L) : null; ui.mark.hidden = !map; ui.ring.hidden = !e; const at1 = e ? (filled(e) ? 'fill' : 'ring') : ''; if ((doc.body.dataset.uiPadAt || '') !== at1) { if (at1) doc.body.dataset.uiPadAt = at1; else delete doc.body.dataset.uiPadAt; }
    if (map) { const [x, y] = L.map.mid(); ui.mark.style.transform = `translate(${x}px, ${y}px)`; }
    if (e) { const r = box(e), s = ui.ring.style, p = filled(e) ? 0 : 4; s.transform = `translate(${r.left - p}px, ${r.top - p}px)`; s.width = `${r.width + 2 * p}px`; s.height = `${r.height + 2 * p}px`; }
    const say = active ? hints(L, e, map) : [], t = say.map((h) => h.join()).join(';'); ui.hint.hidden = !say.length; const lift = typeof L?.lift === 'function' ? L.lift() : L?.lift; ui.hint.style.bottom = lift ? `${lift}px` : ''; ui.hint.style.maxWidth = active && L.room ? `${Math.max(200, L.room())}px` : ''; ui.hint.classList.toggle('left', !!(active && L.left?.())); if (t !== told) { told = t; ui.hint.innerHTML = say.map(([k, w]) => `<span>${k.split(' ').map((q) => `<kbd>${q}</kbd>`).join('')}${esc(w)}</span>`).join(''); }
  }
  const own = (L, k) => { const q = L.keys?.[k]; return q && (!q[2] || q[2]()) ? q : null; };
  function hints(L, e, map) {
    if (L.strip) return strip ? [['A', 'Select'], ['B', 'Leave']] : L.calls?.() ? [['▲', 'Answer']] : [];
    const mine = own(L, 'A'), more = Object.entries(L.keys || {}).filter(([n, k]) => n !== 'A' && (!k[2] || k[2]())).map(([n, k]) => [n, typeof k[0] === 'function' ? k[0]() : k[0]]), tabs = tabsOf(L).length > 1;
    if (map) return [['A', L.map.what || 'Choose'], ...more, ['✚', 'Buttons'], ['LT RT', 'Zoom']];
    const slider = e?.type === 'range'; return [mine ? ['A', mine[0]] : slider ? ['◀ ▶', 'Change'] : ['A', e && e.tagName === 'SELECT' ? 'Open' : 'Select'], ...(L.back || L.map ? [['B', L.map ? 'Map' : 'Back']] : []), ...more, ...(L.look ? [['RS', 'Turn'], ['LT RT', 'Zoom']] : []), ...(tabs ? [['LB RB', 'Tabs']] : []), ...(sectionsMany(L) ? [[tabs ? 'LT RT' : 'LB RB', 'Sections']] : [])];
  }
  let manyAt = -1e9, many = false, manyOf = null; const sectionsMany = (L) => { const t = win.performance.now(); if (manyOf !== L || t - manyAt > 400) { manyAt = t; manyOf = L; many = sections(L).length > 1; } return many; };

  // @sec: once a picture
  /* the page before, or the page around this one, was used with a controller: then this one shows its ring at once */
  const USED = 'deathfog.pad', used = (v) => { try { if (v === undefined) return win.sessionStorage.getItem(USED) === '1'; win.sessionStorage.setItem(USED, v ? '1' : '0'); } catch { /* blocked */ } return false; };
  const use = (v) => { if (on === v) return; on = v; used(v); if (v) dress(); doc.body.dataset.uiPad = v ? 'on' : ''; if (!v) { hold(false); if (moved) settle(); } };
  const hold = (v) => { strip = v ? win.performance.now() : 0; if (v) doc.body.dataset.uiPadHold = ''; else delete doc.body.dataset.uiPadHold; };
  /* another page lies over this one, or this one waits unseen under another (overworld_lift.js, overworld_drop.js) */
  const asleep = () => { try { if (win.frameElement?.inert) return true; } catch { /* another site's frame */ } return [...doc.querySelectorAll('iframe')].some((f) => !f.inert && f.offsetWidth >= win.innerWidth * .9 && f.offsetHeight >= win.innerHeight * .9 && f.style.opacity !== '0'); };
  const pressT = []; // by button: which controller pressed it last, and when. One controller may show up as two (Steam's copy beside the real one): the same press a moment later is not a second one, except where several people press together (pads)
  function frame(now) {
    raf = win.requestAnimationFrame(frame); const dt = Math.min(.05, then ? (now - then) / 1000 : 0); then = now;
    let list = []; try { list = [...win.navigator.getGamepads()]; } catch { /* no controllers here */ }
    if (!on && !list.some(Boolean)) return; padBusy(win); // what comes from the mouse and the keys meanwhile is its echo
    let fresh = 0, held = 0, gp = null; const L = top(); for (const g of list) {
      if (!g || g.connected === false || g.mapping !== 'standard') continue; const down = touched(g), one = down & ~(was.get(g.index) || 0); if (!was.has(g.index) && !on && !L?.pads && used()) { slot = g.index; use(true); } was.set(g.index, down); if (L?.pads && !L.pads(g)) continue; let real = one; if (!L?.pads) for (let q = 0; q < 17; q++) if (one & (1 << q)) { const t = pressT[q]; if (t && t[0] !== g.index && now - t[1] < 80) real &= ~(1 << q); else pressT[q] = [g.index, now]; } if (real) { slot = g.index; use(true); } fresh |= real; held |= down; if (g.index === slot) gp = g;
    }
    if (on && slot >= 0 && !list[slot]) use(false);
    if (L !== last) { if (last && on) { if (moved) settle(); if (last.map) mem(last).mode = mode; } last = L; blocked = held; way = ''; if (strip) hold(false); if (L) { mode = L.map ? mem(L).mode : 'ui'; if (!L.map) mem(L).fresh = true; } } // what is held as a screen comes up means nothing in it
    blocked &= held; if (moved && now - movedT > REST) settle();
    if (!on || !L || !gp) { if (ui) draw(L, false); return; } if (!L.over && asleep()) { blocked = held; draw(L, false); return; }
    if (L.map && mode === 'map' && !L.map.on()) mode = 'ui'; // on a flight there are only buttons
    act(L, gp, fresh & ~blocked, held & ~blocked, now, dt); const N = top(); if (N === L) { const m = mem(L); if (mode === 'ui' && (!L.strip || strip) && !at(L)) { const e = find(L); if (e) to(L, e); else if (L.map) mode = 'map'; else if (L.strip) hold(false); } m.fresh = false; draw(L, true); }
  }
  function act(L, gp, fresh, held, now, dt) {
    const hit = (b) => !!(fresh & (1 << b)), is = (b) => !!(held & (1 << b)), [lx, ly] = stick(gp.axes[0], gp.axes[1]), [rx, ry] = stick(gp.axes[2], gp.axes[3]), free = (i) => !(blocked & (1 << (20 + i))), m = mem(L);
    if (L.strip) { if (!strip) { if (hit(WAYS.up) && items(L).length) { hold(true); way = 'up'; wayAt = now + AGAIN[0]; m.key = ''; to(L, find(L)); } return; } if (fresh) strip = now; if (now - strip > STRIP || hit(PADS.B) || hit(PADS.MENU)) { hold(false); at(L)?.blur(); return; } if (hit(PADS.A)) { press(L); hold(false); at(L)?.blur(); return; } }
    const map = L.map?.on() ? L.map : null, push = !L.strip && (free(0) || free(1)) && Math.hypot(lx, ly) > .1;
    if (map) {
      const px = win.innerHeight * dt; if (push) { if (mode !== 'map') { mode = 'map'; at(L)?.blur(); } map.pan(lx * px, -ly * px); } if (Math.hypot(rx, ry) > .05 && (free(2) || free(3))) map.turn(rx * px * .7, -ry * px * .7);
      const z = (is(PADS.RT) ? gp.buttons[PADS.RT].value : 0) - (is(PADS.LT) ? gp.buttons[PADS.LT].value : 0); if (z) { edge = z < 0 && map.end?.() ? edge + dt * 1000 : 0; if (!edge || edge > EDGE) map.zoom(z * dt); } else edge = 0; map.rest?.(!push && !z && Math.hypot(rx, ry) <= .05);
    } else if (L.look) { if (Math.hypot(rx, ry) > .05 && (free(2) || free(3))) L.look.turn(rx * dt, ry * dt); const z = (is(PADS.RT) ? gp.buttons[PADS.RT].value : 0) - (is(PADS.LT) ? gp.buttons[PADS.LT].value : 0); if (z) L.look.zoom(z * dt); } else if (!L.strip) { if (Math.abs(ry) > .05 && free(3)) read(L, -ry * 1000 * dt); if (L.turn && Math.abs(rx) > .05 && free(2)) L.turn(rx * dt); }
    let d = ['up', 'down', 'left', 'right'].find((k) => is(WAYS[k])) || ''; if (!d && !L.map && push && Math.hypot(lx, ly) > (way ? .4 : .55)) /* near the slant it stays with the way it has */ d = Math.abs(lx) > Math.abs(ly) * (way === 'left' || way === 'right' ? .8 : way ? 1.6 : 1.15) ? (lx > 0 ? 'right' : 'left') : ly > 0 ? 'up' : 'down';
    const bar = at(L)?.type === 'range' && (d === 'left' || d === 'right'), pace = bar ? SLIDE : AGAIN; if (d !== way) { way = d; wayAt = now + pace[0]; if (d) step(L, d); } else if (d && now >= wayAt) { wayAt = now + pace[1]; step(L, d, true); }
    if (hit(PADS.A)) { if (L.map && mode === 'map') { if (map) map.pick(...map.mid()); } else if (own(L, 'A')) own(L, 'A')[1](); else press(L); return; }
    if (hit(PADS.B)) { if (L.map && mode === 'ui' && map) { mode = 'map'; at(L)?.blur(); } else L.back?.(); return; } if (hit(PADS.MENU)) { (L.menu || L.back)?.(); return; }
    for (const k of ['X', 'Y']) if (hit(PADS[k]) && L.keys?.[k] && (!L.keys[k][2] || L.keys[k][2]())) { L.keys[k][1](); return; }
    const b = hit(PADS.RB) ? 1 : hit(PADS.LB) ? -1 : 0, t = L.map || L.look ? 0 : hit(PADS.RT) ? 1 : hit(PADS.LT) ? -1 : 0, tabs = tabsOf(L).length > 1; if (b && tabs) turnTab(L, b); else if (b || t) { mode = 'ui'; jump(L, b || t); }
  }
  function step(L, d, again) { if (L.map && mode === 'map') { mode = 'ui'; if (!at(L)) to(L, find(L)); return; } move(L, d, again); }

  /* the mouse takes over when it is really moved: a thumb that rests on the pad of a Steam Controller moves it a little all the time */
  let way0 = 0, way0T = 0; const far = (e) => { if (e.timeStamp - way0T > 300) { way0 = 0; way0T = e.timeStamp; } way0 += Math.hypot(e.movementX, e.movementY); return way0 > 40; };
  const away = (e) => { if (on && (e.type !== 'pointermove' || (e.pointerType === 'mouse' && far(e)))) use(false); };
  const start = () => { if (!raf) raf = win.requestAnimationFrame(frame); };
  const api = {
    layer(L) { layers.push(L); start(); return () => { const i = layers.indexOf(L); if (i >= 0) layers.splice(i, 1); }; },
    /** This controller has it now, as if it had pressed something (party.js, once a place is taken). */ take(i) { slot = i; use(true); },
    /** Is a controller what was used last? */ get on() { return on; },
    /** For the tests: what can be reached from here, and where one is. */
    look() { const L = top(); if (!L) return null; const list = boxes(L, items(L)); return { L, mode, list, at: at(L), zones: sections(L).length }; },
  };
  for (const t of ['pointerdown', 'pointermove', 'keydown']) win.addEventListener(t, (e) => { if (e.isTrusted) away(e); }, { capture: true, passive: true });
  return api;
}

/** While one rides: is the ring on something on the screen? Then A, B and the cross are not the skater's (input.js, rewind.js, street.js). */
export const padHeld = (doc) => doc.body?.dataset?.uiPadHold !== undefined;
/** f() once there is a controller, for pages that need nothing of this before: a browser shows one only after a button is pressed. */
export function whenPad(win, f) {
  let t = 0; const any = () => { try { return [...win.navigator.getGamepads()].some(Boolean); } catch { return false; } }, go = () => { if (t < 0) return; clearInterval(t); t = -1; f(); };
  if (any()) { go(); return; } win.addEventListener('gamepadconnected', go, { once: true }); if (win.matchMedia?.('(pointer: fine)').matches) t = setInterval(() => { if (any()) go(); }, 700);
}
/** The left stick and the triggers on a map with OrbitControls: San Francisco's (../app.js) and a level's (../game/open/aloft.js). Zooming goes as turns of a wheel, so that every way in and out of a map works with it too. */
export function orbitPad({ camera, controls, canvas, may, pick, moved = () => {}, what }) {
  let held = false; const grab = () => { if (!held) { held = true; controls.dispatchEvent({ type: 'start' }); } moved(); }, away = () => camera.position.distanceTo(controls.target);
  return {
    what, on: () => controls.enabled && may(), mid: () => [innerWidth / 2, innerHeight / 2], pick, end: () => away() >= controls.maxDistance * .985,
    pan(x, y) {
      grab(); const k = 2 * away() * Math.tan(camera.fov * Math.PI / 360) / innerHeight, e = camera.matrixWorld.elements, l = Math.hypot(e[0], e[2]) || 1, rx = e[0] / l, rz = e[2] / l, tilt = Math.max(.35, Math.abs(e[9])), dx = (rx * x - rz * y / tilt) * k, dz = (rz * x + rx * y / tilt) * k;
      for (const v of [camera.position, controls.target]) { v.x += dx; v.z += dz; }
    },
    turn(x, y) {
      grab(); const t = controls.target, p = camera.position, ox = p.x - t.x, oy = p.y - t.y, oz = p.z - t.z, r = Math.hypot(ox, oy, oz) || 1, a = Math.atan2(ox, oz) - x * .004, b = clamp(Math.acos(clamp(oy / r, -1, 1)) - y * .003, .02, controls.maxPolarAngle);
      p.set(t.x + r * Math.sin(b) * Math.sin(a), t.y + r * Math.cos(b), t.z + r * Math.sin(b) * Math.cos(a));
    },
    zoom(d) { grab(); const [x, y] = this.mid(); canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: -d * 2400, clientX: x, clientY: y, cancelable: true })); },
    rest(v) { if (v && held) { held = false; controls.dispatchEvent({ type: 'end' }); } },
  };
}
