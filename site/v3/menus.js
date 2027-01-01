/* Shorter menus (beta; George, 2026-12-25). Fog joins one short "Map" menu, and the night and time range open from the clock.
   It moves the elements the page already has, so what each one does is unchanged. ?beta=1&feat=-menus keeps the old menus. */
import { isMetric, setUnits, onUnits } from './game/core/units.js';
import { deskButtons } from './desk.js';
const $ = (id) => document.getElementById(id);
const make = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
const two = (name, sub) => `<i class="bx-tt"><b>${name}</b><small>${sub}</small></i>`;

/** setSheet(open) and picture(choice) are app.js's, chosen the choice in force for the three performance switches. oneFog: the fog menu is the short one (clouds and quality), so its two settings move here and its button goes. engine: which renderer draws (gpu/index.js), null where there is no choice. split(): to the split screen, or null. */
export async function tidy({ setSheet, picture, chosen, oneFog, engine, split }) {
  const sheet = $('sheet'), colour = $('bx-g-color'), map = $('bx-g-map'), time = $('bx-g-play'), gear = $('gear');
  if (!sheet || !colour || !map || !time || !gear || document.body.classList.contains('tidy')) return;
  await new Promise((done) => { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = new URL('ui/menus.css', import.meta.url).href; l.onload = l.onerror = done; document.head.appendChild(l); });

  /* street colour: the choices alone; a choice this run has no data for is dimmed, without the words that did not fit */
  colour.querySelector('.bx-gh').firstChild.textContent = 'Street colour';
  const sun = colour.querySelector('[data-c="sun"]'); if (sun) sun.textContent = 'Sunshine';
  colour.querySelector('.tgs').classList.add('tm-gone'); // lighting by the sun: always on

  /* fog, how much of it, and the street weather. District and city streets follow the street weather; buildings are always drawn */
  const list = map.querySelector('.tgs'); list.classList.add('bx-one'); map.querySelector('.bx-gh').classList.add('tm-gone');
  for (const id of ['bldtoggle', 'disttoggle', 'citytoggle']) if ($(id)) $(id).closest('label').classList.add('tm-gone');
  for (const [id, name, sub] of [['fogtoggle', 'Fog', 'Clouds over the city'], ['wettoggle', 'Street weather', 'Off shows plain roads']]) { const label = $(id).closest('label'); label.classList.add('bx-tall'); $(id).nextElementSibling.innerHTML = two(name, sub); }
  const dens = $('fogdens') && $('fogdens').closest('.dens');
  if (oneFog && dens) {
    dens.querySelector('label').textContent = 'Amount'; $('fogtoggle').closest('label').after(dens); document.body.classList.add('tm-onefog');
    const dim = () => dens.classList.toggle('off', !$('fogtoggle').checked); $('fogtoggle').addEventListener('change', dim); dim();
  }

  /* one choice for how sharp the picture is, in place of the fog menu's quality and the three performance switches */
  const quality = make('<label class="tm-row"><span>Picture quality</span><select id="tm-picture"><option value="auto">Automatic</option><option value="sharp">Sharpest</option><option value="saver">Save battery</option></select></label>');
  const fogSel = oneFog ? document.querySelector('#foglab .look select') : null, choice = quality.querySelector('select');
  /* it sets the fog's quality and the switches together. Where what is in force differs between them it says Custom, so that every choice, Automatic too, is a change that sets both */
  const now = !fogSel || fogSel.value === chosen ? chosen : 'custom';
  if (now === 'custom') choice.prepend(make('<option value="custom" disabled>Custom</option>'));
  choice.value = now;
  choice.onchange = () => { choice.querySelector('[value="custom"]')?.remove(); if (fogSel) { fogSel.value = choice.value; fogSel.dispatchEvent(new Event('change')); } picture(choice.value); };

  /* the new way of drawing or the one before (beta): the page starts again with it */
  const drawn = engine && make('<label class="tm-row"><span>Graphics</span><select id="tm-engine"><option value="new">New (WebGPU)</option><option value="old">Classic</option></select></label>');
  if (drawn) { const s = drawn.querySelector('select'); s.value = engine.get(); s.onchange = () => engine.set(s.value); }

  /* what is set rather than looked at, under Settings, as while skating */
  const set = make('<details class="tm-more"><summary class="tm-row"><span>Settings</span><small>Units, picture, speed test</small></summary></details>');
  /* what is looked at now and then */
  const more = make('<details class="tm-more"><summary class="tm-row"><span>More</span><small>Stations, data</small></summary></details>');
  const bench = $('pf-bench');
  /* metric or imperial, for places, runs and weather; gear keeps its own units (game/core/units.js) */
  const units = make('<label class="tm-row"><span>Units</span><select id="tm-units"><option value="imperial">Imperial</option><option value="metric">Metric</option></select></label>'), unit = units.querySelector('select');
  unit.value = isMetric() ? 'metric' : 'imperial'; unit.onchange = () => setUnits(unit.value);
  onUnits(() => { unit.value = isMetric() ? 'metric' : 'imperial'; }); // also set while skating
  for (const x of [units, quality, drawn, bench, bench && bench.nextElementSibling]) if (x) set.appendChild(x);
  for (const x of [$('bx-g-obs'), $('bx-g-data'), colour.querySelector('.bx-hint')]) if (x) more.appendChild(x);
  sheet.append(colour, map, set, more, ...deskButtons('tm-row', split ? [{ id: 'split', label: 'Split screen', go: split }] : []), time); // the last ones in the program for the computer only

  /* the night, from the clock: tonight and one past night, the rest a tap further */
  const select = $('night'), nights = make('<div class="tm-nights"></div>'); let all = false;
  time.querySelector('.bx-gh').textContent = 'Time'; time.querySelector('.bx-gh').after(nights);
  const draw = () => {
    const opts = select.disabled ? [] : [...select.options], live = opts.find((o) => o.value === 'live'), past = opts.filter((o) => o !== live);
    const first = past.find((o) => o.value === select.value) || past.find((o) => /fog/i.test(o.text)) || past[0];
    const shown = [live, ...(all ? past : [first])].filter(Boolean);
    nights.textContent = '';
    for (const o of shown) {
      const [name, ...rest] = o.text.replace(/\s*\*$/, '').split(', '), on = o.value === select.value;
      const words = o === live ? 'Live forecast' : [rest.join(', ').replace(/^./, (c) => c.toUpperCase()), o.text.endsWith('*') ? 'wind direction approximate' : ''].filter(Boolean).join(' · ');
      const b = make(`<button type="button" class="tm-row"${on ? ' aria-current="true"' : ''}><span></span><i>${on ? '✓' : '›'}</i></button>`);
      b.firstElementChild.textContent = o === live ? 'Tonight' : name; b.firstElementChild.appendChild(make('<small></small>')).textContent = words;
      b.onclick = () => { if (!on) { select.value = o.value; select.dispatchEvent(new Event('change')); } setSheet(false); };
      nights.appendChild(b);
    }
    if (!all && past.length > 1) { const b = make(`<button type="button" class="tm-row"><span>Earlier nights<small>${past.length - 1} more</small></span><i>›</i></button>`); b.onclick = () => { all = true; draw(); }; nights.appendChild(b); }
  };
  new MutationObserver(draw).observe(select, { childList: true, subtree: true }); // the past nights arrive after the page

  /* one panel, two faces: the View switch shows the map's, the clock shows the time's */
  const view = (v) => { sheet.dataset.view = v; };
  const open = (v) => {
    const same = !sheet.hidden && sheet.dataset.view === v;
    view(v); if (v === 'time') { all = false; draw(); }
    setSheet(!same); gear.classList.toggle('on', v === 'map' && !same); if (!same) sheet.scrollTop = 0;
  };
  view('map');
  gear.querySelector('span').textContent = 'View'; gear.title = 'View'; gear.setAttribute('aria-label', 'View: what the map shows'); gear.onclick = () => open('map');
  const clock = $('clock').parentElement; clock.setAttribute('role', 'button'); clock.tabIndex = 0; clock.setAttribute('aria-label', 'Night and time range');
  clock.addEventListener('click', () => open('time'));
  clock.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); open('time'); } });
  /* the wetness key and the station line open the map's face */
  $('legend').addEventListener('click', (e) => { if (!sheet.hidden && sheet.dataset.view === 'time') { e.stopImmediatePropagation(); view('map'); gear.classList.add('on'); } else view('map'); }, true);
  if ($('bx-r0')) $('bx-r0').addEventListener('click', () => { view('map'); more.open = true; }, true);
  $('sheettab').addEventListener('click', () => view('map'), true);
  document.body.classList.add('tidy');
}
