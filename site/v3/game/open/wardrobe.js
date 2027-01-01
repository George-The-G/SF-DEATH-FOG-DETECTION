/* The skater page: who you are, what you ride and how you skate, beside a picture of it: you on Look, the board on Board, you riding on Skater. What there is to choose is the table in gear.js; the picture is studio.js.
     page = createWardrobe({ THREE, renderer, me, F, doc, root, summary, nickname, onClose }); page.open(back); every frame while page.on: page.frame(dt); back() is called after Done
   Look: docs/DESIGN_LANGUAGE.md, "Skater page"; CSS: .df-ward in ui/game.css. */
import { TABS } from './gear.js';
import { JACKETS, DECKS, STANCES } from './me.js';
import { createStudio } from './studio.js';
import { effectOf } from './effects.js';
import { createBench } from './bench.js';
import { createRack } from './rack.js';
import { MENU_ICONS } from '../../icons.js';
import { padNav } from '../../ui/padnav.js';
import { reachable } from '../ui/pad.js';
import { keepRows, tidy } from '../ui/rows.js';
import { prose } from '../core/units.js';

const WON = { jacket: JACKETS, deck: DECKS }, FULL = 'deathfog.skater.full', css = (c) => `#${c.toString(16).padStart(6, '0')}`;

export function createWardrobe({ THREE, renderer, me, F, doc, root, summary = () => '', nickname = null, onClose = () => {}, make = createStudio, wearOption = false }) {
  const win = doc.defaultView, el = doc.createElement('section'); el.className = 'df-ward'; el.hidden = true; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'Your skater');
  el.innerHTML = `<div class="df-ward-view"><h2>Your skater</h2><p></p><svg aria-hidden="true"></svg><div class="df-ward-does" data-strip role="group" aria-label="What it does"></div></div><div class="df-ward-side"><div class="df-ward-head"><div class="df-ward-tabs" role="tablist">${TABS.map((t) => `<button type="button" role="tab" id="df-ward-${t.id}" data-tab="${t.id}" aria-controls="df-ward-rows">${t.name}</button>`).join('')}</div><div class="df-ward-parts" role="group" aria-label="Part"></div><button type="button" class="df-ward-full" data-full></button></div><div class="df-ward-rows" id="df-ward-rows" role="tabpanel"></div><div class="df-ward-foot"><button type="button" class="df-btn primary" data-done>Done</button></div></div>`;
  root.appendChild(el); const [view, rows, tag, over, title, strip, parts] = ['.df-ward-view', '.df-ward-rows', 'p', '.df-ward-view > svg', 'h2', '.df-ward-does', '.df-ward-parts'].map((q) => el.querySelector(q));
  const placeOf = (q) => { const f = q && rows.querySelector(q); return f ? f.getBoundingClientRect().top : null; }; // what he pressed stays under his finger when the page is drawn again, also where a line above it came or went
  const foot = el.querySelector('.df-ward-foot'), DONE = foot.innerHTML, bench = F?.sim2 && me.garage ? createBench({ garage: me.garage, wearOption, gear: () => ({ skill: me.chosen('skill'), strength: me.chosen('strength') }), redraw: (focus, scroll) => { const y = rows.scrollTop, was = placeOf(focus); draw(); rows.scrollTop = scroll ? 0 : y; if (!scroll && was !== null) { const now = placeOf(focus); if (now !== null) rows.scrollTop += now - was; } const to = bench.asked(); if (to) rows.querySelector(`[data-does="${to}"]`)?.scrollIntoView({ block: 'start' }); (el.querySelector(focus) || stops()[0])?.focus({ preventScroll: true }); } }) : null; // the realistic skater's boards, on the Board tab
  let store = null; try { store = win.localStorage; } catch { /* blocked */ }
  const rack = F?.cloth ? createRack({ get: me.chosen, choose: me.choose, stars: () => me.stars(), F, storage: store, clip: win.navigator?.clipboard, redraw: (focus, top) => { const was = placeOf(focus); draw(); if (top) rows.scrollTop = 0; else if (was !== null && placeOf(focus) !== null) rows.scrollTop += placeOf(focus) - was; const f = el.querySelector(focus); if (/data-row/.test(focus)) f?.scrollIntoView({ block: 'center' }); (/data-row/.test(focus) ? f?.querySelector('button, input') : f || stops()[0])?.focus({ preventScroll: true }); } }) : null, racked = () => !!rack && tab === 'look'; // clothes of cloth: the editor stands in for the rows of Look
  let studio = null, tab = TABS[0].id, back = null, on = false; const free = { x: 0, y: 0, w: 1, h: 1 };

  /* the settings over the whole page, without the picture of him. Remembered on this device */
  /* what he does just now to show the setting that was touched last, in the line under the title */
  const say = () => { const r = studio?.doing, name = r && TABS.flatMap((t) => t.rows).find((q) => q.key === shows)?.name, t = r ? `${name}: ${r}` : line; if (tag.textContent !== t) tag.textContent = t; };
  let shows = null, line = '', about = ''; const show = (e) => { const k = e.target.closest?.('.df-ward-row')?.dataset.row; if (k && tab === 'skater') { shows = k; studio?.demo(k); } };
  let full = false; const wide = el.querySelector('[data-full]');
  function setFull(v) { full = v; el.classList.toggle('full', v); wide.innerHTML = MENU_ICONS[v ? 'less' : 'more']; wide.title = v ? 'Show picture' : 'Hide picture'; wide.setAttribute('aria-label', wide.title); }
  try { setFull(win.localStorage.getItem(FULL) === '1'); } catch { setFull(false); }

  // @sec: rows
  const get = me.chosen, gear = () => new Proxy({}, { get: (_, k) => get(k) }), stars = () => me.stars();
  const built = () => !!(bench && me.garage.riding);
  const shown = (r) => !((r.own || r.bolts) && built()) && /* bolts: on a board of his own he sets it from the bolts, on its Ride page */ (!r.only || F?.[r.only]) && (!r.own || !F?.sim2 || get('setup') === 'own') && (!r.when || r.when(gear()));
  const pick = (r, list) => `<div class="df-ward-picks" role="group" aria-label="${r.name}">${list.filter((q) => !q[3] || F?.[q[3]]).map(([id, name]) => `<button type="button" data-key="${r.key}" data-v="${id}" aria-pressed="${get(r.key) === id && !(r.key === 'setup' && built())}">${name}</button>`).join('')}</div>`;
  const colours = (r) => { const have = stars(); return `<div class="df-ward-colours" role="group" aria-label="${r.name}">${(WON[r.key] || r.list).map(([id, name, c, need = 0]) => { const no = need > have; return `<button type="button" data-key="${r.key}" data-v="${id}" aria-pressed="${get(r.key) === id}" aria-label="${name}${no ? `, needs ${need} stars` : ''}" title="${name}"${no ? ' disabled' : ''}><i class="${c === null ? 'none' : ''}"${c === null ? '' : ` style="background:${css(c)}"`}></i>${no ? `<small>★${need}</small>` : ''}</button>`; }).join('')}</div>`; };
  const range = (r) => `<div class="df-wheels"><small>${r.ends[0]}</small><input type="range" data-key="${r.key}" min="0" max="100" step="5" value="${Math.round(get(r.key) * 100)}" aria-label="${r.name}, from ${r.ends[0].toLowerCase()} to ${r.ends[1].toLowerCase()}"><small>${r.ends[1]}</small></div>`;
  const nameOf = (r) => { if (r.kind !== 'color') return ''; const q = (WON[r.key] || r.list).find((c) => c[0] === get(r.key)); return q && r.key !== 'skin' ? q[1] : ''; };
  const one = (r) => `${r.head ? `<h4>${r.head}</h4>` : ''}<div class="df-ward-row ${r.kind}" data-row="${r.key}"><h3>${r.name}<small>${nameOf(r)}</small></h3>${r.kind === 'range' ? range(r) : r.kind === 'color' ? colours(r) : pick(r, r.list || STANCES.map(([id, name]) => [id, name]))}${r.say ? `<p>${r.say(gear())}</p>` : ''}${F?.sim2 && effectOf(`gear.${r.key}`) ? `<p class="does">${prose(effectOf(`gear.${r.key}`))}</p>` : ''}</div>${r.then && bench ? bench[r.then]() : ''}`;
  /* nickname = { get(), set(v) -> as kept, max }: what the others online see over your head, or null where nobody else can be met */
  const called = () => (nickname ? `<label class="df-nick"><span>Your name</span><input type="text" data-name maxlength="${nickname.max}" placeholder="Shown to others online" autocomplete="nickname" autocapitalize="words" spellcheck="false" enterkeyhint="done"></label>` : '');
  const keepName = () => { const f = el.querySelector('[data-name]'); if (f) f.value = nickname.set(f.value); };
  function draw(focus) {
    keepName();
    const t = TABS.find((q) => q.id === tab), top = rows.scrollTop; for (const b of el.querySelectorAll('[data-tab]')) { const sel = b.dataset.tab === tab; b.setAttribute('aria-selected', String(sel)); b.tabIndex = sel ? 0 : -1; }
    rows.setAttribute('aria-labelledby', `df-ward-${tab}`); const mine = bench && t.id === 'board'; rows.innerHTML = (t === TABS[0] && (!rack || rack.part === 'outfit') ? called() : '') + (mine ? bench.html() : '') + (mine && bench.busy ? '' : racked() ? rack.html() : t.rows.filter(shown).map(one).join('')); bench?.into(el); foot.innerHTML = (mine && bench.foot()) || DONE; const at = mine ? bench.called : ''; title.textContent = at || 'Your skater'; line = at ? '' : about; strip.innerHTML = at ? bench.strip() : ''; parts.innerHTML = at ? bench.tabs() : ''; el.classList.toggle('parts', !!at); el.classList.toggle('bench', !!(mine && bench.busy)); const f = el.querySelector('[data-name]'); if (f) f.value = nickname.get(); tidy(rows); rows.scrollTop = top; if (focus) el.querySelector(focus)?.focus({ preventScroll: true });
  }
  function turnTo(id, focus) { if (id !== tab) bench?.home(); tab = id; rows.scrollTop = 0; draw(focus && `[data-tab="${id}"]`); studio?.show(id); }
  function choose(key, v) { const q = `[data-key="${key}"][data-v="${v}"]`, was = placeOf(q); if (!me.choose(key, v)) return; draw(q); const now = placeOf(q); if (was !== null && now !== null) rows.scrollTop += now - was; }

  el.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; if (racked() && rack.click(b)) return; if (bench?.click(b)) return; if (b.dataset.tab) turnTo(b.dataset.tab, true); else if (b.dataset.key) choose(b.dataset.key, b.dataset.v); else if ('full' in b.dataset) { setFull(!full); try { win.localStorage.setItem(FULL, full ? '1' : '0'); } catch { /* storage blocked */ } } else if ('done' in b.dataset) close(true); });
  for (const n of ['click', 'focusin', 'input']) el.addEventListener(n, show, true); // before the row is drawn again
  el.addEventListener('toggle', (e) => bench?.toggled(e.target), true);
  el.addEventListener('input', (e) => { if (racked() && rack.input(e.target, false)) return; if (bench?.input(e.target, false)) return; const k = e.target.dataset.key; if (!k) return; me.choose(k, e.target.value / 100); const r = TABS.flatMap((t) => t.rows).find((q) => q.key === k), p = r?.say && e.target.closest('.df-ward-row')?.querySelector('p'); if (p) p.textContent = r.say(gear()); }); // not drawn again: the handle stays under the finger

  el.addEventListener('change', (e) => { if (bench?.input(e.target, true)) return; if (e.target.dataset.name !== undefined) keepName(); });

  // @sec: turning him round, keys and gamepad
  let finger = null, two = null; const apart = () => Math.hypot(finger.x - two.x, finger.y - two.y);
  /* what the picture has to say about a measure: lines and words that follow the board. Drawn twice, dark under light, so that they are seen on anything */
  let drawn = ''; const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  function lay(m) { const path = (cls, l) => l.map((d) => `<path class="under" d="${d}"/>`).join('') + l.map((d) => `<path class="${cls}" d="${d}"/>`).join(''), html = path('dash', m.dashes) + path('thin', m.thin) + path('line', m.lines) + m.words.map((w) => `<text x="${w.x + (w.mid ? 0 : 10)}" y="${w.y + 5 + (w.dy || 0)}"${w.mid ? ' text-anchor="middle"' : ''}>${esc(w.say)}</text>`).join(''); if (html !== drawn) over.innerHTML = drawn = html; }
  view.addEventListener('pointerdown', (e) => { if (strip.contains(e.target)) return; if (two || (finger && !bench && !rack)) return; const q = { id: e.pointerId, x: e.clientX, y: e.clientY, tap: performance.now(), far: 0 }; if (finger) { two = q; q.far = finger.far = 99; } else finger = q; view.setPointerCapture?.(e.pointerId); });
  /* a mouse over him names the part and lights it up; over a row, the part it changes */
  const point = (e) => { if (!racked() || finger || e.pointerType !== 'mouse') return; line = rack.hover(studio?.pick?.(e.clientX, e.clientY)) || about; view.style.cursor = line === about ? '' : 'pointer'; };
  view.addEventListener('pointermove', point); view.addEventListener('pointerleave', () => { if (rack) { rack.hover(null); if (tab === 'look') line = about; } }); rows.addEventListener('pointerover', (e) => { if (racked() && e.pointerType === 'mouse') rack.over(e.target); }); rows.addEventListener('pointerleave', () => rack?.over(null));
  view.addEventListener('pointermove', (e) => { const q = [finger, two].find((o) => o?.id === e.pointerId); if (!q) return; if (two) { const was = apart(); q.x = e.clientX; q.y = e.clientY; studio?.zoom?.(apart() / Math.max(20, was)); return; } finger.far += Math.abs(e.clientX - finger.x) + Math.abs(e.clientY - finger.y); if ((!bench && !rack) || finger.far >= 8) studio?.turn((e.clientX - finger.x) * 0.011, (e.clientY - finger.y) * 0.006); finger.x = e.clientX; finger.y = e.clientY; });
  for (const n of ['pointerup', 'pointercancel']) view.addEventListener(n, (e) => {
    if (two && e.pointerId === two.id) { two = null; return; } if (!finger || e.pointerId !== finger.id) return; const q = finger; finger = two; two = null;
    if (n === 'pointerup' && q.far < 8 && performance.now() - q.tap < 500 && racked()) { rack.tap(studio?.pick?.(e.clientX, e.clientY)); return; }
    if (n === 'pointerup' && q.far < 8 && performance.now() - q.tap < 500 && bench && tab === 'board') { const w = studio?.pick?.(e.clientX, e.clientY); if (w) bench.tap(w); }
  });
  view.addEventListener('wheel', (e) => { if (!bench && !rack) return; e.preventDefault(); studio?.zoom?.(Math.exp(-Math.max(-200, Math.min(200, e.deltaY)) * 0.0015)); }, { passive: false });
  const stops = () => [...el.querySelectorAll('button:not(:disabled), input, summary, a[href]')].filter(reachable);
  const move = (d) => { const f = stops(), i = f.indexOf(doc.activeElement); f[(i + d + f.length) % f.length].focus(); };
  const side = (d) => { const a = doc.activeElement; if (a?.dataset?.tab) { const i = TABS.findIndex((t) => t.id === tab); turnTo(TABS[(i + d + TABS.length) % TABS.length].id, true); } else if (a?.dataset?.b && a.type === 'range') { a.value = +a.value + d * a.step; bench.input(a, true); } else if (a?.type === 'range') { a.value = +a.value + d * 5; a.dispatchEvent(new win.Event('input', { bubbles: true })); } else move(d); };
  const onKey = (e) => {
    if (!on) return; if (e.target?.type === 'text' && e.code !== 'Tab') { e.stopPropagation(); if (racked() && rack.key(e)) return; if (bench?.key(e)) return; if (!e.isComposing && e.keyCode !== 229 && (e.key === 'Enter' || e.key === 'Escape')) { e.preventDefault(); keepName(); e.target.blur(); } return; } // every other key is typing
    if (e.code === 'Escape' && !e.repeat) { e.preventDefault(); close(true); return; } const sideways = e.code === 'ArrowRight' ? 1 : e.code === 'ArrowLeft' ? -1 : 0;
    if (sideways && e.target.type !== 'range') { e.preventDefault(); side(sideways); } else if (e.code === 'Tab') { const f = stops(), last = e.shiftKey ? f[0] : f[f.length - 1]; if (doc.activeElement === last || !el.contains(doc.activeElement)) { e.preventDefault(); (e.shiftKey ? f[f.length - 1] : f[0]).focus(); } } // nothing behind the page can be reached
    e.stopPropagation(); // the game behind it hears nothing
  };
  win.addEventListener('keydown', onKey, true);
  const why = () => win.document.activeElement?.closest('.df-ward-row')?.querySelector('.df-why'), shelved = () => el.querySelector('[data-do="shelf"][aria-expanded="true"]');
  const offPad = padNav(win).layer({ el, z: 30, left: () => !full && innerWidth > innerHeight, lift: () => (full ? 76 : 0), tabs: '[data-tab]', again: (m) => (/data-do=(shape|tune|bench)\b/.test(m.key) ? el.querySelector('.df-ward-parts [data-do="part"]') : null), /* a board opened: at its parts */ back: () => { const s = shelved(); if (s?.getClientRects().length) s.click(); else close(true); }, turn: (x) => studio?.turn(x * 2.6, 0), keys: { X: [() => (full ? 'Show picture' : 'Hide picture'), () => wide.click()], Y: ['What it does', () => why()?.click(), () => !!why()] }, not: '.range button[data-by], .df-why', /* the slider itself and Y do their work */ zones: ['.df-ward-tabs', '.df-ward-parts', '.df-ward-does', '.df-ward-row', '.df-ward-foot', '.df-nick', '.df-shelf', '.df-rack-bar', '.df-rack > *', 'details'] });

  const offRows = keepRows(rows);
  function close(told) { if (!on) return; if (el.contains(doc.activeElement)) doc.activeElement.blur(); keepName(); bench?.home(); bench?.end(); rows.innerHTML = strip.innerHTML = ''; on = false; finger = two = null; lay({ dashes: [], thin: [], lines: [], words: [] }); el.hidden = true; studio?.dispose(); studio = null; onClose(); const f = back; back = null; if (told && f) f(); }
  return {
    get on() { return on; }, get studio() { return studio; }, el,
    open(done, id = TABS[0].id) { if (on) close(false); on = true; back = done; tag.textContent = line = about = summary(); studio = make({ THREE, renderer, me, F, still: !!win.matchMedia?.('(prefers-reduced-motion: reduce)').matches }); el.hidden = false; turnTo(id, true); },
    close: () => close(false),
    /// He is drawn when the page has finished drawing this frame: the page that holds the game draws its city after this.
    frame(dt) {
      if (!on || full) return; const r = view.getBoundingClientRect(); free.x = r.left; free.y = r.top; free.w = r.width; free.h = r.height; if (r.width < 700) { const d = tag.getBoundingClientRect().bottom - r.top; free.y += d; free.h -= d; } free.h -= strip.offsetHeight; // under the title, where he would stand behind it
      const s = studio; s.bench = bench ? bench.at : null; s.rack = racked() ? rack : null; say();
      queueMicrotask(() => { if (on && !full && studio === s) { s.frame(dt, free); if (s.marks) lay(s.marks); } });
    },
    destroy() { close(false); offPad(); offRows(); win.removeEventListener('keydown', onKey, true); el.remove(); },
  };
}
