/* The Board tab of the skater page for the realistic skater: your boards, New board, and the workbench where one is put together part by part. What a board is: skater/workshop.js; what is kept: garage.js.
     bench = createBench({ garage, redraw }); bench.html() for the tab, bench.foot() for the page's foot (null: its own); bench.click(button), bench.input(field, done) from the page, true when it was theirs
   redraw(focus) draws the tab again. While a slider moves nothing is drawn again but what depends on it (fresh), so the handle stays under the finger.
   The pictures are to scale, made from the numbers the ride goes by: the board from the side, and the way it rolls round when it leans. CSS: .df-bench in ui/game.css. */
import { DECK, TRUCK, MEASURES, STACK, BUSHING, WHEELS, LIGHTEST, NAME_MAX, EIGHTH, facts, heightOf, withHeight, bushingsFor, fit, cleanBuild } from '../skater/workshop.js';

const RISER = TRUCK.find((f) => f.key === 'riser'); // sits between deck and truck, so it is set with the deck
const PARTS = [['deck', 'Deck'], ['trucks', 'Trucks'], ['bushings', 'Bushings'], ['wheels', 'Wheels']], END = { front: 'Front', rear: 'Back' }, SIDE = { bs: ['Boardside bushing', 'Next to the deck'], rs: ['Roadside bushing', 'Under the nut'] };
const SHAPES = [['double', 'Double kick', 'Cruising and tricks'], ['single', 'Single kick', 'Freeride'], ['none', 'No kick', 'Downhill and race']];
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]), n1 = (v, d = 1) => String(+v.toFixed(d));
const PART8 = ['', '⅛', '¼', '⅜', '½', '⅝', '¾', '⅞'];
/** A number as riders say it. */
export function said(f, v) {
  if (f.unit === 'eighth') return v ? `${PART8[v]} in` : 'None';
  if (f.unit === 'turn') return v ? `${Math.floor(v / 8) || ''}${PART8[v % 8]} turn${v > 8 ? 's' : ''}` : 'Finger tight'; if (f.unit === 'hole') return ['Inner', 'Second', 'Third', 'Outer'][v];
  return `${n1(v, 3)}${f.unit === 'in' || f.unit === 'mm' ? ` ${f.unit}` : f.unit}`;
}
const firm = (h) => (h < 1 ? 'Too soft' : h < 1.6 ? 'Very loose' : h < 2.2 ? 'Loose' : h < 4.5 ? 'Medium' : h < 7 ? 'Tight' : 'Very tight');
const metres = (r) => (r > 99 ? 'straight on' : `${r.toFixed(r < 10 ? 2 : 1)} m`);
/** One line about a board. */
export const about = (b) => `${facts(b).axles.toFixed(1)} in · ${n1(b.front.angle, 0)}/${n1(b.rear.angle, 0)}° · ${n1(b.wheels.dia)} mm`;

// @sec: pictures
const P = (...a) => a.map((v) => v.toFixed(1)).join(' ');
/** The board from the side, nose to the right, in mm: every line of the trucks where its measure puts it. part: drawn strong. */
export function sideView(b, part, end) {
  const { hw } = facts(b), IN = 25.4, L = (b.length * IN) / 2, on = (p, e) => (p === part && (!e || e === end) ? ' class="on"' : ''), kick = 0.34 * (L - Math.min(L - 60, 300)) + 26;
  const tail = b.shape === 'none' ? '' : ` L${P(-L, -kick)}`, nose = b.shape === 'double' ? `L${P(L, -kick)}` : '';
  const deck = `<path data-part="deck"${on('deck')} d="M${P(-L, 0)}${tail ? ` M${P(-L, -kick)} L${P(-L + 95, 0)}` : ''} ${tail ? '' : `L${P(-L, 0)}`} L${P(L - (nose ? 95 : 0), 0)} ${nose}" stroke-width="11"/>`;
  const truck = (e, dir) => {
    const t = b[e], pad = t.riser * EIGHTH, m = hw[e], a = (t.angle * Math.PI) / 180, s = Math.sin(a), c = Math.cos(a), x0 = dir * 1000 * (dir > 0 ? hw.lf : hw.lr) - dir * m.dxAxle * 1000, at = (x, y) => [x0 + dir * x, 6 + y], line = (p, q, w) => `<path d="M${P(...at(...p))} L${P(...at(...q))}" stroke-width="${w}"/>`;
    const kp = [26, pad + t.bpa], hub = [kp[0] + t.kpb * s, kp[1] + t.kpb * c], along = (k) => [hub[0] + k * s, hub[1] + k * c], axle = [m.dxAxle * 1000, m.rideHeight * 1000], tall = t.tall === 'tall' ? 17 : 14;
    const cup = [hub[0] - 25 * c, hub[1] + 25 * s], far = [hub[0] - 60 * c, hub[1] + 60 * s], near = [hub[0] + 45 * c, hub[1] - 45 * s];
    const stack = (q, from, way) => { const w = q.dia / 2, thin = q.shape === 'cone' ? 0.62 : q.shape === 'eliminator' ? 0.8 : q.shape === 'fatcone' ? 0.8 : 1, A = along(from), B = along(from + way * tall), o = (p, k) => [p[0] + k * c, p[1] - k * s]; return `<path class="fill" d="M${P(...at(...o(A, w)))} L${P(...at(...o(B, w * thin)))} L${P(...at(...o(B, -w * thin)))} L${P(...at(...o(A, -w)))} Z"/>`; };
    const r = (b.wheels.dia / 2), [ax, ay] = at(...axle), foot = t.gap / 2 + tall + 9;
    return `<g data-part="wheels"${on('wheels')}><circle cx="${ax.toFixed(1)}" cy="${ay.toFixed(1)}" r="${r}"/></g>`
      + `<g data-part="trucks" data-end="${e}"${on('trucks', e)}>${pad ? `<path class="pad" d="M${P(...at(-8, pad / 2))} L${P(...at(62, pad / 2))}" stroke-width="${pad}"/>` : ''}${line([-8, pad + 3], [62, pad + 3], 6)}${line([-2, pad + 5], cup, 7)}${line(cup, hub, 8)}${line(hub, axle, 6)}<path class="axis" d="M${P(...at(...far))} L${P(...at(...near))}"/><circle class="dot" cx="${ax.toFixed(1)}" cy="${ay.toFixed(1)}" r="4.5"/></g>`
      + `<g data-part="bushings" data-end="${e}"${on('bushings', e)}>${stack(t.bs, -t.gap / 2, -1)}${stack(t.rs, t.gap / 2, 1)}${line(along(-Math.min(t.kpb, tall + t.gap / 2 + 3)), along(foot), 3)}${line(...[-7, 7].map((k) => { const p = along(foot - 3); return [p[0] + k * c, p[1] - k * s]; }), 6)}</g>`;
  };
  const low = 6 + 1000 * Math.max(hw.front.rideHeight, hw.rear.rideHeight) + b.wheels.dia / 2, wide = 2 * Math.max(L, 1000 * hw.lf + 50, 1000 * hw.lr + 50) + 24;
  /* at work on a truck: that one, near */
  const near = part === 'trucks' || part === 'bushings', cx = near && (end === 'front' ? 1000 * hw.lf : -1000 * hw.lr) - (end === 'front' ? 6 : -6);
  return `<svg class="${near ? 'near' : ''}" viewBox="${near ? P(cx - 125, -14, 250, low + 20) : P(-wide / 2, -kick - 12, wide, low + kick + 18)}" role="img" aria-label="Your board from the side, to scale">${truck('rear', -1)}${truck('front', 1)}${deck}</svg>`;
}
/** Seen from above: a quarter of the circle it rolls round, and of the one before the change. */
function turnView(r, was) {
  const top = Math.min(40, Math.max(r, was)), k = 150 / top, arc = (q, cls) => { const R = Math.min(400, q * k), a = Math.min(Math.PI / 2, 230 / R); return `<path class="${cls}" d="M10 158 A${P(R, R)} 0 0 1 ${P(10 + R * (1 - Math.cos(a)), 158 - R * Math.sin(a))}"/>`; };
  const m = [0.5, 1, 2, 5, 10].find((q) => q * k > 34) || 20;
  return `<svg viewBox="0 0 300 166" role="img" aria-label="The way it rolls round">${Math.abs(was - r) > 0.005 ? arc(was, 'was') : ''}${arc(r, 'now')}<path class="axis" d="M${P(286 - m * k, 156)} H286"/><text x="286" y="148" text-anchor="end">${m} m</text></svg>`;
}
const outline = (shape) => `<svg viewBox="0 0 120 34" aria-hidden="true"><path d="${{ double: 'M4 8 L22 17 H98 L116 8', single: 'M4 8 L22 17 H116', none: 'M6 17 H114' }[shape]}" stroke-width="4"/><circle cx="30" cy="26" r="6"/><circle cx="90" cy="26" r="6"/></svg>`;

/** away(): is he online, where boards of one's own stay at home? */
export function createBench({ garage, redraw, away = () => false }) {
  let view = 'boards', part = 'trucks', end = 'front', lean = 10, open = false, doubt = '', root = null; // view: 'boards' | 'new' | 'bench'. doubt: what a second tap confirms
  const B = () => garage.bench.build;

  // @sec: rows
  const LEAN = { key: 'lean', name: 'Lean', min: 2, max: 20, step: 1, unit: '°' }, LB = { key: 'lb', name: 'Your weight', min: LIGHTEST, max: Infinity, step: 5, unit: ' lb' };
  const holder = (path) => path.split('.').filter(Boolean).reduce((o, k) => o[k], B());
  const get = (path, key) => (key === 'lean' ? lean : key === 'lb' ? garage.lb : key === 'height' ? heightOf(holder(path)) : holder(path)[key]);
  const id = (path, f) => `data-b="${f.key}" data-at="${path}"`;
  const value = (path, f) => { const v = get(path, f.key); if (f === LEAN && leans() < v) return `${leans()}°, the bushings stop it there`; return said(f, f.key === 'height' ? Math.round(v * 10) / 10 : v); };
  const range = (path, f, live = '') => `<div class="df-ward-row range"><h3>${f.name}<output data-out="${path}|${f.key}">${value(path, f)}</output></h3><div class="df-bench-set"><button type="button" ${id(path, f)} data-by="-1" aria-label="${f.name}, less">−</button><input type="range" ${id(path, f)} min="${f.min}" max="${f.max}" step="${f.step}" value="${get(path, f.key)}" aria-label="${f.name}" aria-valuetext="${value(path, f)}"><button type="button" ${id(path, f)} data-by="1" aria-label="${f.name}, more">+</button></div>${f.say ? `<p>${f.say}</p>` : ''}${live}</div>`;
  const pick = (path, f) => `<div class="df-ward-row pick"><h3>${f.name}</h3><div class="df-ward-picks" role="group" aria-label="${f.name}">${f.list.map(([v, name]) => `<button type="button" ${id(path, f)} data-v="${v}" aria-pressed="${get(path, f.key) === v}">${name}</button>`).join('')}</div>${f.say ? `<p>${f.say}</p>` : ''}</div>`;
  const rows = (path, list) => list.map((f) => (f.list ? pick(path, f) : range(path, f))).join('');
  const act = (name, words, more = '') => `<button type="button" class="df-btn" data-do="${name}"${more}>${words}</button>`;
  const ends = () => `<div class="df-ward-picks" role="group" aria-label="Which truck">${Object.entries(END).map(([e, name]) => `<button type="button" data-do="end" data-v="${e}" aria-pressed="${end === e}">${name}</button>`).join('')}<button type="button" class="quiet" data-do="same">Same at the ${end === 'front' ? 'back' : 'front'}</button></div>`;

  // @sec: what comes of it
  const beside = (now, was, f) => `<b>${f(now)}</b>${f(now) === f(was) ? '' : `<small>was ${f(was)}</small>`}`;
  /* as far as the bushings let it go */
  const leans = () => Math.min(lean, Math.floor(facts(B(), garage.lb).most));
  function warned() {
    const a = facts(B(), garage.lb), b = B(), notes = [];
    if (a.axles < 20) notes.push('A very short wheelbase. It turns in fast and slides out sooner.');
    if (Math.max(...a.heights) > 75) notes.push('Trucks this tall fight you in a turn and swing sooner at speed.');
    if (a.hold < 1.3) notes.push('These bushings are too soft to hold the board up. It will flop over and wobble.');
    if (b.rear.angle > b.front.angle) notes.push('It steers from the back. That gets unstable at speed.');
    return notes.map((t) => `<p class="note">${t}</p>`).join('');
  }
  function sums() {
    const a = facts(B(), garage.lb), w = facts(garage.bench.was, garage.lb), cell = (name, now, was, f) => `<div><span>${name}</span>${beside(now, was, f)}</div>`;
    return `<div class="df-bench-sums">${cell('Axle to axle', a.axles, w.axles, (v) => `${v.toFixed(1)} in`)}${cell(`Turns round at ${leans()}°`, a.turn(leans()), w.turn(leans()), metres)}${cell('Front steers', a.front, w.front, (v) => `${Math.round(v * 100)}%`)}${cell('Under you', a.hold, w.hold, firm)}</div>`;
  }
  const circle = () => turnView(facts(B(), garage.lb).turn(leans()), facts(garage.bench.was, garage.lb).turn(leans()));
  function fresh(but) {
    if (!root) return; const put = (q, html) => { const e = root.querySelector(q); if (e) e.innerHTML = html; };
    put('[data-draw]', sideView(B(), part, end)); put('[data-sums]', sums()); put('[data-notes]', warned()); put('[data-circle]', circle());
    const lb = root.querySelector('input[data-b="lb"]'); if (lb && lb !== but) lb.value = garage.lb;
    for (const o of root.querySelectorAll('[data-out]')) { const [path, key] = o.dataset.out.split('|'), f = field(path, key); o.textContent = value(path, f); const i = root.querySelector(`input[data-b="${key}"][data-at="${path}"]`); if (i) { i.setAttribute('aria-valuetext', value(path, f)); if (i !== but) i.value = get(path, key); } }
    const save = root.querySelector('[data-do="save"]'); if (save) save.disabled = !garage.dirty;
  }
  const field = (path, key) => (key === 'lean' ? LEAN : key === 'lb' ? LB : (path === 'wheels' ? WHEELS : path === '' ? DECK : path.includes('.') ? BUSHING : [...TRUCK, ...MEASURES, ...STACK]).find((f) => f.key === key));
  function set(path, key, v) {
    if (key === 'lean') { lean = v; return; } if (key === 'lb') { garage.setWeight(v); return; }
    const b = cleanBuild(B()), o = path.split('.').filter(Boolean).reduce((q, k) => q[k], b), f = field(path, key), to = fit(f, v, get(path, key));
    if (key === 'height') o.bpa = withHeight(o, to); else o[key] = typeof to === 'number' ? Math.round(to * 100) / 100 : to; garage.put(b);
  }

  // @sec: views
  /* typed, with no upper end: a slider would have to name a heaviest */
  const weight = () => `<div class="df-ward-row"><h3>${LB.name}</h3><div class="df-bench-set lb"><button type="button" ${id('', LB)} data-by="-1" aria-label="Your weight, less">−</button><label><input type="text" inputmode="numeric" ${id('', LB)} value="${garage.lb}" maxlength="4" autocomplete="off" enterkeyhint="done" aria-label="Your weight in pounds"><span>lb</span></label><button type="button" ${id('', LB)} data-by="1" aria-label="Your weight, more">+</button></div></div>`;
  const card = (name, line, on, id1, more) => `<div class="df-bench-card${on ? ' on' : ''}"><button type="button" data-do="ride" data-v="${id1}" aria-pressed="${on}"><strong>${esc(name)}</strong><small>${line}</small></button>${more}</div>`;
  const boards = () => {
    const q = garage.bench, loose = q && garage.dirty ? card(q.build.name || 'New board', `${about(q.build)} · Not saved`, garage.on === 'bench', 'bench', '<button type="button" data-do="bench">Tune</button>') : '';
    return `<div class="df-bench"><div class="df-ward-row"><h3>Your boards</h3>${away() ? AWAY : ''}${loose}${garage.boards.filter((b) => !(loose && q.of === b.id && garage.on === 'bench')).map((b) => card(b.name, about(b), garage.on === b.id, b.id, `<button type="button" data-do="tune" data-v="${b.id}" aria-label="Tune ${esc(b.name)}">${doubt === `tune${b.id}` ? 'Drop the unsaved one?' : 'Tune'}</button>`)).join('')}${act('new', 'New board', garage.full ? ' disabled' : '')}${garage.full ? '<p>No room for more. Delete one first.</p>' : garage.boards.length || loose ? '' : '<p>Build your own from the deck up: trucks, bushings, wheels.</p>'}</div>${weight()}</div>`;
  };
  const AWAY = '<p>Online everybody rides the same board, so yours and your weight stay at home until you are on your own again.</p>';
  const start = () => `<div class="df-bench"><div class="df-ward-row"><h3>Pick a shape</h3>${garage.dirty ? '<p>This takes the place of the board you have not saved.</p>' : ''}<div class="df-bench-shapes">${SHAPES.map(([v, name, say]) => `<button type="button" data-do="shape" data-v="${v}">${outline(v)}<strong>${name}</strong><small>${say}</small></button>`).join('')}</div></div></div>`;
  function bench() {
    const q = garage.bench, b = q.build, about1 = { deck: () => rows('', DECK) + ['front', 'rear'].map((e) => range(e, { ...RISER, name: `${END[e]} riser`, say: e === 'rear' ? RISER.say : '' })).join(''), wheels: () => rows('wheels', WHEELS),
      trucks: () => `${ends()}${rows(end, TRUCK.filter((f) => f !== RISER))}${range('', LEAN, `<div class="df-bench-circle" data-circle>${circle()}</div>`)}<details${open ? ' open' : ''}><summary>All measurements</summary><p>Named as in the Riot Truck Database, so you can type in a truck that was measured. They add up to the ride height.</p>${rows(end, MEASURES)}</details>`,
      bushings: () => `${weight()}${act('fit', 'Set bushings for my weight')}${ends()}${rows(end, STACK)}${Object.entries(SIDE).map(([s, [name, where]]) => `<h4>${name}<small>${where}</small></h4>${rows(`${end}.${s}`, BUSHING)}`).join('')}` };
    return `<div class="df-bench on"><div class="df-bench-draw" data-draw>${sideView(b, part, end)}</div><div class="df-bench-top"><div data-sums>${sums()}</div><div class="df-bench-parts" role="group" aria-label="Part">${PARTS.map(([p, name]) => `<button type="button" data-do="part" data-v="${p}" aria-pressed="${part === p}">${name}</button>`).join('')}</div></div><div data-notes>${warned()}</div>${about1[part]()}`
      + `<h4>This board</h4><label class="df-nick"><span>Name</span><input type="text" data-b="name" maxlength="${NAME_MAX}" value="${esc(b.name)}" autocomplete="off" spellcheck="false" enterkeyhint="done"></label><div class="df-bench-acts">${act('undo', 'Undo changes')}${q.of ? act('copy', 'Save as new', garage.full ? ' disabled' : '') : ''}${act('delete', doubt === 'delete' ? 'Tap again to delete' : q.of ? 'Delete' : 'Throw away')}</div></div>`;
  }
  const DO = {
    new() { view = 'new'; }, shape(v) { garage.begin(v); view = 'bench'; part = 'trucks'; end = 'front'; }, tune(v) { if (garage.dirty) { if (garage.bench.of === v) { DO.bench(); return false; } if (doubt !== `tune${v}`) { doubt = `tune${v}`; return true; } } garage.tune(v); view = 'bench'; return false; },
    bench() { garage.ride('bench'); view = 'bench'; }, ride(v) { garage.ride(v); }, boards() { if (!garage.dirty && garage.bench) garage.drop(); view = 'boards'; }, part(v) { part = v; }, end(v) { end = v; },
    same() { const b = cleanBuild(B()), to = end === 'front' ? 'rear' : 'front'; for (const f of part === 'trucks' ? [...TRUCK.filter((q) => q.key !== 'height' && q !== RISER), ...MEASURES] : STACK) b[to][f.key] = b[end][f.key]; if (part === 'bushings') for (const s in SIDE) b[to][s] = { ...b[end][s] }; garage.put(b); end = to; },
    fit() { garage.put(bushingsFor(B(), garage.lb)); }, undo() { garage.back(); }, save() { if (garage.save()) view = 'boards'; }, copy() { if (garage.save(true)) view = 'boards'; },
    delete() { if (doubt !== 'delete') { doubt = 'delete'; return true; } if (garage.bench.of) garage.remove(garage.bench.of); else garage.drop(); view = 'boards'; return false; },
  };
  return {
    get busy() { return view !== 'boards'; },
    /// What is in hand on the bench, for the picture: { part, end, lean in degrees }, null when nothing is.
    get at() { return view === 'bench' ? { part, end, lean: leans() } : null; },
    /// Has it been drawn into this element? Then it can keep it fresh.
    into(el) { root = el; },
    html() { if (view === 'bench' && !garage.bench) view = 'boards'; return view === 'bench' ? bench() : view === 'new' ? start() : boards(); },
    foot: () => (view === 'boards' ? null : `${act('boards', 'Your boards')}${view === 'bench' ? `<button type="button" class="df-btn primary" data-do="save"${garage.dirty ? '' : ' disabled'}>Save board</button>` : ''}`),
    /// Back to the list, when the page or the tab is left. What is on the bench stays there.
    home() { if (view !== 'boards') DO.boards(); doubt = ''; },
    click(b) {
      const d = b.dataset; if (d.do) { if (DO[d.do](d.v) !== true) doubt = ''; redraw(`[data-do="${d.do}"]${d.v ? `[data-v="${d.v}"]` : ''}`, ['part', 'end'].includes(d.do) ? 'part' : ['same', 'fit', 'undo', 'delete', 'ride'].includes(d.do) || doubt ? '' : 'top'); return true; }
      if (!d.b) return false; const f = field(d.at, d.b);
      if (d.v !== undefined) { set(d.at, d.b, d.v); redraw(`[data-b="${d.b}"][data-at="${d.at}"][data-v="${d.v}"]`); return true; }
      const v = get(d.at, d.b) + d.by * f.step; set(d.at, d.b, Math.min(f.max, Math.max(f.min, Math.round(v / f.step) * f.step))); if (garage.bench) fresh(); else redraw(`[data-b="${d.b}"][data-by="${d.by}"]`); return true;
    },
    /// done: the finger is off, or the field was left.
    input(i, done) {
      if (!i.dataset.b) return false; if (i.dataset.b === 'name') { if (done) { const b = cleanBuild({ ...B(), name: i.value }); garage.put(b); i.value = b.name; fresh(); } return true; }
      if (i.dataset.b === 'lb') { if (!done) return true; const v = Math.round(+i.value.replace(/[^\d.]/g, '')); if (v) garage.setWeight(v); i.value = garage.lb; if (view === 'bench') fresh(); return true; }
      set(i.dataset.at, i.dataset.b, +i.value); fresh(done ? null : i); return true;
    },
    toggled(e) { if (e.matches('.df-bench details')) open = e.open; },
  };
}
