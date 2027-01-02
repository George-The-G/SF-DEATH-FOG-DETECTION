/* San Francisco's map menus: the View panel (ui/mapview.js, the same as on every level's map), with Settings behind its last row. The page's first menus (index.html, beta_ui.js, app.js, foglab.js) stay in the page unseen and hold what is chosen:
   a part here reads one of their elements and presses it, so what each one does is as it was. ?feat=-menus keeps the old menus. */
import { onUnits } from './game/core/units.js';
import { deskActs } from './desk.js';
import { createMapView } from './ui/mapview.js';
import { esc } from './ui/parts.js';
const $ = (id) => document.getElementById(id);
const sheetOf = (href) => new Promise((done) => { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = new URL(href, import.meta.url).href; l.onload = l.onerror = done; document.head.appendChild(l); });
const fire = (e, type) => e.dispatchEvent(new Event(type, { bubbles: true }));
const flip = (id, on) => { const b = $(id); if (b && b.checked !== on) { b.checked = on; fire(b, 'change'); } };

/** setSheet(open) and setPicture(choice) are app.js's, chosen() the choice in force for the three performance switches. oneFog: the fog menu is the short one (clouds and quality). engine: which renderer draws (gpu/index.js), null where there is no choice. split(): to the split screen, or null.
    life = { on(), set(v) }: skaters and traffic on the map; game() -> a promise of the game behind the map (game/app.js), null where there is none. Gives { picture: { get, set } }: how sharp the picture is, for the Settings page. */
export async function tidy({ setSheet, setPicture, chosen, oneFog, engine, split, life = null, game = null, camera = null, drawn = undefined }) {
  const colour = $('bx-color'), gear = $('gear'), select = $('night'), dens = $('fogdens'); if (!colour || !gear || document.body.classList.contains('tidy')) return null;
  await sheetOf('ui/menus.css');

  /* one choice for how sharp the picture is, in place of the fog menu's quality and the three performance switches. Where what is in force differs between them it is 'custom' */
  const fogSel = oneFog ? document.querySelector('#foglab .look select') : null; let sharp = !fogSel || fogSel.value === chosen() ? chosen() : 'custom';
  const picture = { get: () => sharp, set(v) { sharp = v; if (fogSel) { fogSel.value = v; fogSel.dispatchEvent(new Event('change')); } setPicture(v); } };

  /* every night there is: tonight, and those that passed. What a night was like stands at the right */
  const nights = () => {
    const opts = select.disabled ? [] : [...select.options], live = opts.find((o) => o.value === 'live'), past = opts.filter((o) => o !== live), first = past.find((o) => o.value === select.value) || past.find((o) => /fog/i.test(o.text)) || past[0];
    const one = (o) => { const [name, ...rest] = o.text.replace(/\s*\*$/, '').split(', '), on = o.value === select.value; return { t: 'row', id: `night:${o.value}`, cls: 'slim', label: o === live ? 'Tonight' : name, value: o === live ? 'Live forecast' : rest.join(', ').replace(/^./, (c) => c.toUpperCase()), attrs: `data-part="night:${o.value}" aria-pressed="${on}"` }; };
    return [live && one(live), first && one(first), past.length > 1 && { t: 'fold', id: 'nights', label: 'Earlier nights', value: `${past.length - 1} more`, of: past.filter((o) => o !== first).map(one) }];
  };
  /* the choices of a group of buttons the page has: words, which one is on, what cannot be had in this run */
  const group = (g, names = {}) => [...g.children].filter((b) => b.tagName === 'BUTTON').map((b) => ({ id: b.dataset.c || b.dataset.r, name: names[b.dataset.c || b.dataset.r] || b.textContent.trim(), off: b.disabled, on: b.classList.contains('on') }));
  const COLOUR = { slick: 'Wet', sun: 'Sunshine', ts: 'Road heat' }, check = (id, label, sub) => $(id) && !$(id).disabled && { t: 'switch', id, label, sub, on: $(id).checked };
  const colours = () => { const all = group(colour, COLOUR); return { t: 'pick', id: 'colour', label: 'Street colour', sel: $('wettoggle').checked ? all.find((q) => q.on)?.id : 'off', of: [{ id: 'off', name: 'Plain' }, ...all] }; };
  const range = () => { const g = $('range'); if (!g) return null; const all = group(g); return { t: 'pick', id: 'range', label: 'Time range', sel: all.find((q) => q.on)?.id, of: all.map((q) => ({ ...q, name: q.id === 'all' ? 'All' : q.name })) }; };
  const fogWords = (v) => `${v}%`, extras = () => [check('bx-stn', 'Weather stations'), check('bx-sat', 'Satellite low cloud'), ...[...document.querySelectorAll('#bx-g-data .bx-av')].map((e) => ({ t: 'html', html: `<p class="pt-has"><span>${esc(e.querySelector('.t').textContent)}</span><small>${esc(e.querySelector('small').textContent)}</small></p>` })), { t: 'note', label: 'Press and hold a street for its details.' }].filter(Boolean);
  const view = createMapView({ camera, drawn,
    parts: () => [
      { t: 'switch', id: 'fogtoggle', label: 'Fog', sub: 'Clouds over the city', on: $('fogtoggle').checked },
      dens && { t: 'slide', id: 'fog', label: 'How much', min: +dens.min, max: +dens.max, value: +dens.value, words: fogWords(dens.value), off: !$('fogtoggle').checked },
      colours(), ...(extras().length ? [{ t: 'fold', id: 'data', label: 'Measured', value: 'Stations, satellite, what is known', of: extras() }] : []),
      { t: 'head', label: 'Time' }, ...nights(), range(),
      { t: 'head', label: 'On the map' }, life && { t: 'switch', id: 'life', label: 'Skaters and traffic', on: life.on() }, check('figtoggle', 'Constellation lines', 'Off shows them after a longer stop'),
      { t: 'head', label: 'More' }, split && { t: 'row', id: 'split', label: 'Split screen', sub: '2 to 4 players, a controller each' }, { t: 'row', id: 'settings', label: 'Settings', value: coming ? 'Loading' : '' }, ...deskActs(window).map((d) => ({ t: 'row', id: d.id, label: d.label })),
    ],
    set(id, v) {
      if (id === 'colour') { if (v === 'off') flip('wettoggle', false); else { flip('wettoggle', true); colour.querySelector(`[data-c="${v}"]`).click(); } } else if (id === 'range') $('range').querySelector(`[data-r="${v}"]`).click();
      else if (id === 'life') life.set(v); else if (id === 'fog') fogSet(v); else flip(id, v);
    },
    slide: (id, v) => { if (id === 'fog') { fogSet(v); return fogWords(v); } return ''; },
    act(id) {
      if (id.startsWith('night:')) { const v = id.slice(6); if (v !== select.value) { select.value = v; fire(select, 'change'); } return true; }
      if (id === 'split') split(); else if (id === 'settings') { settings(); return false; } else deskActs(window).find((d) => d.id === id)?.go(); return true;
    },
    changed: (on) => { gear.setAttribute('aria-expanded', String(on)); if (on) setSheet(false); },
  });
  const fogSet = (v) => { dens.value = v; fire(dens, 'input'); fire(dens, 'change'); };
  /* the one Settings page (game/ui/settings.js), as in Pause; back() is the View panel again. Without the game behind the map it has what the map itself can set */
  let alone = null, coming = false; const settings = async () => {
    if (coming) return; coming = true; view.redraw(); try { await page(); } finally { coming = false; view.redraw(); }
  }, page = async () => { // the View panel stays until the page is there; shut meanwhile, nothing more comes up
    const back = (m) => () => { m.hide(); view.open('settings'); }, g = game && await game().catch(() => null); if (!view.on) return; if (g?.showSettings) { view.close(true); g.showSettings(() => view.open('settings')); return; }
    if (!alone) { const [m] = await Promise.all([import('./game/ui/menu.js'), sheetOf('game/ui/game.css')]); alone = m.createMenu({ graphics: picture, engine, bench: () => $('pf-bench')?.click() }); } if (!view.on) return; view.close(true); alone.showSettings(back(alone));
  };
  new MutationObserver(view.redraw).observe(select, { childList: true, subtree: true }); onUnits(view.redraw); // the past nights arrive after the page

  gear.querySelector('span').textContent = 'View'; gear.title = 'View'; gear.dataset.view = ''; gear.setAttribute('aria-label', 'View: weather, time, what the map shows, Settings'); gear.onclick = () => view.toggle();
  const clock = $('clock').parentElement, later = () => view.toggle(`night:${select.value}`); clock.dataset.view = ''; clock.setAttribute('role', 'button'); clock.tabIndex = 0; clock.setAttribute('aria-label', 'Night and time range');
  clock.addEventListener('click', later); clock.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); later(); } });
  /* the wetness key and the line of the stations lead there too */
  const only = (id, at) => { const b = $(id); if (b) { b.dataset.view = ''; b.addEventListener('click', (e) => { e.stopImmediatePropagation(); view.toggle(at); }, true); } }; only('legend', 'colour'); only('bx-r0', 'data');
  document.body.classList.add('tidy'); document.body.classList.toggle('one-fog', !!oneFog); return { picture, view };
}
