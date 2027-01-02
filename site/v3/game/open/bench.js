/* The Board tab of the skater page for the realistic skater: your boards, New board, and the workbench where one is put together part by part. What a board is: skater/workshop.js; what is kept: garage.js.
     bench = createBench({ garage, redraw }); bench.html() for the tab, bench.foot() for the page's foot (null: its own); bench.click(button), bench.input(field, done) from the page, true when it was theirs
   redraw(focus) draws the tab again. While a slider moves nothing is drawn again but what depends on it (fresh), so the handle stays under the finger.
   The picture of it is the board itself, in 3D (studio.js): bench.at says what to show there, bench.tap() is a tap on it. CSS: .df-bench in ui/game.css. */
import { effectOf } from './effects.js';
import { turnAt, mostLean } from '../skater/turning.js';
import { createTryout } from './tryout.js';
import { turnDrawing, leanDrawing, slideDrawing, wobbleDrawing } from './drawings.js';
import { PART_ICONS } from '../../icons.js';
import { DECK, TRUCK, MEASURES, STACK, BUSHING, WHEELS, LIGHTEST, NAME_MAX, facts, setDeck, setAngle, deckFields, lineOf, footFields, footIn, feetOf, heightOf, withHeight, bushingsFor, fit, cleanBuild, cleanName, lipped, HIGH, weightFields, weightsOf, plateOf, wornOf, MOST_WEIGHTS, CORES, LEAST_RING, coreRoom, wheelFields } from '../skater/workshop.js';
import { KINDS, READY, take, putOn, putReady, samePart } from './parts.js';
import { isMetric, mph, mphNum, short, prose, weightNum, weightToLb, weightUnit } from '../core/units.js';

const RISER = TRUCK.find((f) => f.key === 'riser'); // sits between deck and truck, so it is set with the deck
/* What stands open is what is changed most: the part itself, off a shelf, and two or three numbers. All the rest is one tap further, under Fine tuning, in groups. Each group says how it stands. [id, name, its fields, that line] */
const SOFT = BUSHING.filter((f) => f.key !== 'duro'), of = (list, ...keys) => keys.map((k) => list.find((f) => f.key === k)), mm = (v) => `${n1(v)} mm`, MORE = {
  outline: ['Shape', of(DECK, 'shape'), (b) => nameIn(DECK, 'shape', b.shape)],
  contour: ['Contour', of(DECK, 'concave', 'contour'), (b) => (b.concave ? `${nameIn(DECK, 'contour', b.contour)} ${mm(b.concave)}` : 'Flat')],
  rocker: ['Rocker or camber', of(DECK, 'rocker', 'rockAt', 'rockF', 'rockR'), (b) => (b.rocker ? `${b.rocker > 0 ? 'Rocker' : 'Camber'} ${mm(Math.abs(b.rocker))} · ${n1(b.rockF + b.rockR, 2)} in long` : 'None')],
  flex: ['Flex', of(DECK, 'flex', 'stiff'), (b) => (b.flex ? `${mm(b.flex)} in the middle` : 'Stiff')],
  micro: ['Micro drop', of(DECK, 'micro', 'dropLen', 'dropAt'), (b) => (b.micro ? `${mm(b.micro)} · ${n1(lineOf(b).dropLen, 2)} in long` : 'None')],
  mount: ['Mounting', of(DECK, 'flush'), (b) => [b.flush && `Flush ${mm(b.flush)}`, (b.front.riser || b.rear.riser) && 'risers'].filter(Boolean).join(' · ') || 'On top'],
  weights: ['Weights under the deck', [], (b) => (b.weights.length ? `${b.weights.length > 1 ? `${b.weights.length} · ` : ''}${n1(b.weights.reduce((n, w) => n + w.lb, 0) * (isMetric() ? 0.45359237 : 1), isMetric() ? 1 : 2)} ${weightUnit()}` : 'None')],
  base: ['Baseplate and hanger', of(MEASURES, 'kpo', 'kpb', 'bpa', 'offset', 'gap', 'seat', 'seatDepth'), (b, e) => `${nameIn(MEASURES, 'seat', b[e].seat)} seat`],
  pivot: ['Pivot cup', of(MEASURES, 'piv', 'cupDepth', 'cupDia', 'cupDuro'), (b, e) => `${b[e].cupDuro}A`],
  bs: ['Boardside bushing', SOFT, (b, e) => rubber(b[e].bs)], rs: ['Roadside bushing', SOFT, (b, e) => rubber(b[e].rs)], height: ['Height', of(STACK, 'tall'), (b, e) => nameIn(STACK, 'tall', b[e].tall)], ends: ['Rake', of(TRUCK, 'rake'), (b, e) => mm(b[e].rake)],
  edge: ['Width and lips', of(WHEELS, 'width', 'lip', 'lipR'), (b) => `${n1(b.wheels.width)} mm · ${nameIn(WHEELS, 'lip', b.wheels.lip).toLowerCase()}`],
  urethane: ['Urethane', of(WHEELS, 'reb', 'skin'), (b) => `${n1(b.wheels.reb)}% · ${nameIn(WHEELS, 'skin', b.wheels.skin).toLowerCase()}`],
  wear: ['Wear', [], (b) => { const w = wornOf(b); return w.worn ? `Worn to ${w.dia.toFixed(1)} mm` : 'Like new'; }],
  core: ['Core', of(WHEELS, 'coreDia', 'coreW', 'core', 'face', 'disc'), (b) => `${coreIn(b.wheels) ? `${coreIn(b.wheels)[1]} · ` : ''}${n1(b.wheels.coreDia)} x ${n1(b.wheels.coreW)} mm`],
};
/* which of the ready made cores a wheel has */
const coreIn = (w) => CORES.find(([, , dia, wide, face, disc]) => w.coreDia === dia && w.coreW === wide && w.face === face && w.disc === disc);
const nameIn = (list, key, v) => list.find((f) => f.key === key).list.find((q) => q[0] === v)[1], rubber = (q) => `${nameIn(BUSHING, 'shape', q.shape)} · ${(q.dia / 25.4).toFixed(2)} in`;
/* a part in a few words, under its name on the shelf */
const BRIEF = { deck: (p) => `${n1(p.length, 2)} x ${n1(p.width, 3)} in · ${n1(p.wb, 2)} wheelbase`, trucks: (p) => `${n1(p.angle, 0)}° · ${n1(p.hanger, 0)} mm`, bushings: (p) => `${p.bs.duro}A / ${p.rs.duro}A`, wheels: (p) => `${n1(p.dia)} mm · ${n1(p.duro)}A` };
/* parts one can buy: the head of their shelf, and what is known of them and what isn't */
const REAL = { trucks: ['Real trucks', 'Put on with a baseplate angle they are sold with, and no riser. Most ride heights are estimates, and the bushings stay yours.'], wheels: ['Real wheels', 'Size, hardness and contact patch as the makers or shops print them. Rebound is an estimate, and so are most cores.'] };
const PARTS = [['deck', 'Deck'], ['trucks', 'Trucks'], ['bushings', 'Bushings'], ['wheels', 'Wheels'], ['ride', 'Ride']], END = { front: 'Front', rear: 'Back' };
/* what leads to another page, which begins at its top. Whatever else is pressed leaves him where he was */
const AWAY = ['part', 'ride1'];
const SHAPES = [['double', 'Double kick', 'Cruising and tricks'], ['single', 'Single kick', 'Freeride'], ['none', 'No kick', 'Downhill and race']];
/* whose measurements the trucks of a new board start from, by what each of them measured (tools/gear-lab/TRUCK.md) */
const link = (to, name) => `<a href="${to}" target="_blank" rel="noopener">${name}</a>`;
const CREDIT = `<p class="credit">Truck measurements: ${link('https://riot-mfg.com/riot-truck-database/', 'Riot Truck Database')}, by Riot and the riders who measured for it. Ride heights, and how far the axle sits from the bolts: checked against whole trucks measured by ${link('https://nelsonlongboards.com/blogs/blog/15600437-4-truck-specs-that-manufacturers-dont-bother-telling-you-the-longboard-truck-showdown-part-2', 'Nelson Longboards')}, and a LiteRey by ${link('https://stokedrideshop.com/blogs/product-reviews/product-thrash-rey-precision-lite-reys', 'Stoked')}.</p>`;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]), n1 = (v, d = 1) => String(+v.toFixed(d));
const PART8 = ['', '⅛', '¼', '⅜', '½', '⅝', '¾', '⅞'];
/** A number as riders say it. */
export function said(f, v) {
  if (f.list) return f.list.find((q) => q[0] === v)[1];
  if (f.unit === 'set') return v ? `${v > 0 ? 'Offset' : 'Inset'} ${Math.abs(v)}%` : 'Center'; if (f.unit === 'way') return v ? `${n1(Math.abs(v), 2)} in to the ${v > 0 ? 'nose' : 'tail'}` : 'In the middle'; if (f.unit === 'eighth') return v ? `${PART8[v]} in` : 'None';
  if (f.unit === 'turn') return v ? `${Math.floor(v / 8) || ''}${PART8[v % 8]} turn${v > 8 ? 's' : ''}` : 'Finger tight';
  if (f.inches) return `${(v / 25.4).toFixed(2)} in`;
  return `${n1(v, 3)}${f.unit === 'in' || f.unit === 'mm' ? ` ${f.unit}` : f.unit}`;
}
const tell = (what, does, soon, shut = false) => { const h = shut ? ' hidden' : ''; return (what ? `<p${h}>${what}</p>` : '') + (soon ? '<p><i>Not in the ride yet</i></p>' : '') + (does ? `<p class="does"${h}>${does}</p>` : ''); };
const firm = (h) => (h < 1 ? 'Too soft' : h < 1.6 ? 'Very loose' : h < 2.2 ? 'Loose' : h < 4.5 ? 'Medium' : h < 7 ? 'Tight' : 'Very tight');
const metres = (r) => (r > 99 ? 'straight on' : short(r, (r < 10 ? 2 : 1) - (isMetric() ? 0 : 1)));
/* the four things a board is compared by, as numbers of the ride: [id, name, the least difference that is said, a share of it for the turn] */
const DOES = [['turn', 'Turn', 0.03], ['lean', 'Lean', 0.7], ['slide', 'Slide', 0.03], ['wobble', 'Wobble', 5]], MPH = 0.44704;
/* what a slide that slows him by so many g needs to bring him from 30 mph to 15 */
const skid = (g) => (g > 0 ? (900 - 225) * MPH * MPH / (2 * 9.81 * g) : 0);
/* what the rides have made of his wheels, as riders say it */
const KIND = { new: 'Like new', lips: 'The lips are going. The contact patch gets wider', sharp: 'Past the lips. Smaller, with a sharp edge that runs back to the core', thin: 'Little urethane left. It gets icier with every mm, and lets go sooner', core: 'The core is coming through. Hardly any grip where it touches', cored: 'Cored. Only plastic is left, and it does not hold' };
const PLACE = ['Front left', 'Front right', 'Back left', 'Back right'], flats = (w) => w.flats.map((l, i) => [l.map((f) => f[0]).sort((a, b) => b - a), PLACE[i].toLowerCase()]).filter(([l]) => l.length);
export function wearTold(b) {
  const w = wornOf(b); if (!w.worn) return `<p>${KIND.new}. Slides wear them down, and a slide near 90° burns flat spots.</p>`; const f = flats(w);
  return `<p><b>${w.dia.toFixed(1)} mm</b> across, ${n1(b.wheels.dia)} new. Contact patch <b>${w.wide.toFixed(0)} mm</b>, ${n1(b.wheels.patch)} new. ${w.left > 0.05 ? `${w.left.toFixed(1)} mm of urethane left` : 'No urethane left'}.</p><p>${KIND[w.kind]}.${w.kind === 'cored' ? '' : w.grit > 0.5 ? ' Rough roads have left the surface coarse.' : w.grit > 0.1 ? ' The surface is finely sanded.' : ''}</p>`
    + (f.length ? `<p>Flat spots: ${f.map(([l, p]) => `${p} ${l.map((v) => v.toFixed(1)).join(' + ')} mm`).join(', ')}. They thump, make the wheel hop at speed so that it holds less in hard turns, and catch sooner in the next slide.</p>` : '') + `<p>Worn off each wheel: ${PLACE.map((p, i) => `${i ? p.toLowerCase() : p} ${w.gone[i].toFixed(1)}`).join(', ')} mm.</p>`;
}
/** One line about a board. */
export const about = (b) => { const w = wornOf(b), size = n1(b.wheels.dia); return `${facts(b).axles.toFixed(1)} in · ${n1(b.front.angle, 0)}/${n1(b.rear.angle, 0)}° · ${w.worn ? `${size} mm worn to ${w.dia.toFixed(1)}${flats(w).length ? ', flat spotted' : ''}` : `${size} mm`}`; };

export function createBench({ garage, redraw, tryout: given, gear = () => ({}), wearOption = false }) { // gear(): his skill and strength, for the rides. wearOption: offer to have wheels that don't wear
  const worn = () => garage.shown(B());
  const tryout = given || createTryout({ done: () => fresh() });
  let view = 'boards', part = 'deck', end = 'front'; const plain = { lean: 10, mph: 5, front: 60 }, trial = { ...plain }; // front: about what your skater does in a turn // trial: what the turn is tried with
  let doubt = '', shown = '', root = null, held = null, high = null, rim = null, wish = null; const opened = new Set(garage.fine ? ['fine'] : []), asked = new Set(); let shelf = '', asking = null, last = {}; // asked: the settings he wants explained, `path|key`. shelf: the kind of part whose shelf is open. asking: { name } while a part is given its name. last: the part of his own he put on last, by where it sits
  // high: { path, mm } the ride height that a truck keeps while its baseplate angle is moved. rim: how much wider than its patch the wheel was before the patch was moved. wish: the core before the wheel was moved, and the room it had. view: 'boards' | 'new' | 'bench'. held: the setting that was touched last, { key, path }, for the picture. doubt: what a second tap confirms
  const B = () => garage.bench.build;

  // @sec: rows
  const TRIAL = [{ key: 'lean', name: 'Lean', min: 0.5, max: 20, step: 0.5, unit: '°', say: 'How far the deck is tipped' }, { key: 'mph', name: 'Speed', min: 2, max: 40, step: 1, unit: ' mph', say: 'The faster, the less lean the wheels hold' }, { key: 'front', name: 'Weight on your front foot', min: 10, max: 90, step: 5, unit: '%', say: 'In the game it is about 60%. More turns wider at speed, less lets go sooner' }], LB = { key: 'lb', name: 'Your weight', min: LIGHTEST, max: Infinity, step: 5, unit: ' lb' };
  const holder = (path) => path.split('.').filter(Boolean).reduce((o, k) => o[k], B());
  const nth = (path) => (path.startsWith('weights.') ? +path.slice(8) : -1);
  const get = (path, key) => (path === 'trial' ? trial[key] : key === 'lb' && !path ? garage.lb : nth(path) >= 0 ? weightsOf(B())[nth(path)][key] : key === 'height' ? heightOf(holder(path)) : path === '' && (key === 'dropLen' || key === 'dropAt') ? lineOf(B())[key] : path === '' && key === 'footF' ? footIn(B())[0] : path === '' && key === 'footR' ? footIn(B())[1] : holder(path)[key]);
  /* what it is, and what it was measured to do */
  const told = (path, f) => { const [e, side] = path.split('.'), of = path === '' ? 'deck' : path === 'wheels' ? path : nth(path) >= 0 ? 'weights' : side ? 'bushing' : TRUCK.some((q) => q.key === f.key) ? 'truck' : MEASURES.some((q) => q.key === f.key) ? 'measure' : 'stack', does = path === 'trial' || f === LB ? '' : effectOf(...(of === 'bushing' ? [`bushing.${f.key}.${side}`] : []), `${of}.${f.key}`); return [f.say && prose(f.say), f.quiet || f.soon ? '' : prose(does), f.soon && !f.quiet]; };
  /* the name of a setting, which opens what there is to say about it */
  const head = (path, f, out = '') => { const [what, does, soon] = told(path, f), k = `${path}|${f.key}`, on = asked.has(k); return [what || does ? `<h3><button type="button" class="df-why" data-do="why" data-v="${k}" aria-expanded="${on}" aria-label="${f.name}, what it does">${f.name}<i aria-hidden="true">i</i></button>${out}</h3>` : `<h3>${f.name}${out}</h3>`, tell(what, does, soon, !on)]; };
  const id = (path, f) => `data-b="${f.key}" data-at="${path}"`;
  const value = (path, f) => { const v = get(path, f.key); if (path === 'trial' && f.key === 'lean' && leans() < v) return `${leans()}°, the bushings stop it there`; if (path === 'trial' && f.key === 'mph') return mph(v); if (f.unit === ' lb') return isMetric() ? `${+(v * 0.45359237).toFixed(1)} kg` : said(f, v); return said(f, f.key === 'height' ? Math.round(v * 10) / 10 : v); };
  const range = (path, f) => { const [h, more] = head(path, f, `<output data-out="${path}|${f.key}">${value(path, f)}</output>`); return `<div class="df-ward-row range">${h}<div class="df-bench-set"><button type="button" ${id(path, f)} data-by="-1" aria-label="${f.name}, less">−</button><input type="range" ${id(path, f)} min="${f.min}" max="${f.max}" step="${f.step}" value="${get(path, f.key)}" aria-label="${f.name}" aria-valuetext="${value(path, f)}"><button type="button" ${id(path, f)} data-by="1" aria-label="${f.name}, more">+</button></div>${more}</div>`; };
  const pick = (path, f) => { const [h, more] = head(path, f); return `<div class="df-ward-row pick">${h}<div class="df-ward-picks" role="group" aria-label="${f.name}">${f.list.map(([v, name]) => `<button type="button" ${id(path, f)} data-v="${v}" aria-pressed="${get(path, f.key) === v}">${name}</button>`).join('')}</div>${more}</div>`; };
  const rows = (path, list) => list.filter((f) => !f.when || f.when(holder(path))).map((f) => (f.list ? pick(path, f) : range(path, f))).join('');
  const group = (g, html) => `<details data-g="${g}"${opened.has(g) ? ' open' : ''}><summary>${MORE[g][0]}<small data-sum="${g}">${MORE[g][2](garage.shown(B()), end)}</small></summary>${html}</details>`, more = (g, path) => group(g, rows(path, MORE[g][1]));
  const act = (name, words, more = '') => `<button type="button" class="df-btn" data-do="${name}"${more}>${words}</button>`;
  const ends = () => `<div class="df-ward-picks" role="group" aria-label="Which truck">${Object.entries(END).map(([e, name]) => `<button type="button" data-do="end" data-v="${e}" aria-pressed="${end === e}">${name}</button>`).join('')}<button type="button" class="quiet" data-do="same">Copy to ${end === 'front' ? 'back' : 'front'}</button></div>`;

  const fine = (html, ...has) => `<details class="fine" data-g="fine"${opened.has('fine') ? ' open' : ''}><summary>Fine tuning<small>${has.join(', ')}</small></summary>${html}</details>`;

  // @sec: the shelf
  /* the part itself: what is on now by its name, tapped open a shelf of others, his own first. All by kind (parts.js): the ids of PARTS but Ride */
  const spot = () => (part === 'trucks' || part === 'bushings' ? `${part}.${end}` : part), onNow = () => take(part, B(), end);
  const known = (p) => garage.parts(part).find((q) => samePart(q.part, p))?.name ?? READY[part].find((q) => samePart(q[2], p))?.[1];
  const onCard = (p, name = known(p)) => `<strong>${esc(name ?? 'Your own setup')}</strong><small>${BRIEF[part](p)}</small>`;
  /* after a slider: what the shelf says, without making its buttons anew, or the one in hand and a name half typed would be lost */
  function freshShelf() {
    const box = root.querySelector('[data-shelf]'); if (!box) return; const p = onNow(); box.querySelector('[data-do="shelf"]').innerHTML = onCard(p);
    for (const o of box.querySelectorAll('[data-do="putMine"], [data-do="putReady"]')) { const q = o.dataset.do === 'putMine' ? garage.parts(part).find((x) => x.name === o.dataset.v)?.part : READY[part].find((x) => x[0] === o.dataset.v)[2]; o.setAttribute('aria-pressed', String(samePart(q, p))); }
  }
  function shelved() {
    const p = onNow(), mine = garage.parts(part), name = known(p), open = shelf === part, it = KINDS[part][1], one1 = part === 'deck' || part === 'trucks';
    const one = (n, q, d, drop = '') => `<div class="df-rack-card"><button type="button" ${d} aria-pressed="${samePart(q, p)}"><span><b>${esc(n)}</b><small>${BRIEF[part](q)}</small></span></button>${drop}</div>`;
    const own = mine.map((q) => one(q.name, q.part, `data-do="putMine" data-v="${esc(q.name)}"`, `<button type="button" class="df-rack-drop" data-do="dropPart" data-v="${esc(q.name)}" aria-label="Delete ${esc(q.name)}">${doubt === `part${q.name}` ? 'Delete?' : '×'}</button>`)).join('');
    return `<h3>${KINDS[part][0]}</h3><div class="df-bench-card"><button type="button" data-do="shelf" aria-expanded="${open}">${onCard(p, name)}</button><button type="button" data-do="askPart">Save ${it}</button></div>`
      + (asking ? `<div class="df-rack-ask"><input type="text" data-b="part" maxlength="${NAME_MAX}" value="${esc(asking.name)}" placeholder="Name of ${one1 ? 'this' : 'these'} ${it}" aria-label="Name of ${one1 ? 'this' : 'these'} ${it}" autocomplete="off" spellcheck="false" enterkeyhint="done"><button type="button" data-do="keepPart">${keeps()}</button><button type="button" data-do="noPart">Cancel</button></div>${asking.say ? `<p role="status">${asking.say}</p>` : ''}` : '')
      + (open ? `<div class="df-shelf-all"><h5>Yours</h5>${own ? `<div class="df-shelf-own">${own}</div>` : `<p>Save ${one1 ? 'this' : 'these'} ${it} to use ${one1 ? 'it' : 'them'} on any board.</p>`}${[['Ready-made', READY[part].filter((q) => !q[3]), ''], [REAL[part]?.[0], READY[part].filter((q) => q[3]), `<p>${REAL[part]?.[1]}</p>`]].filter((g) => g[1].length).map(([head, list, say]) => `<h5>${head}</h5>${say}<div class="df-rack-cards">${list.map(([id1, n, q]) => one(n, q, `data-do="putReady" data-v="${id1}"`)).join('')}</div>`).join('')}</div>` : '');
  }
  const keeps = () => (garage.parts(part).some((q) => q.name === cleanName(asking.name)) ? 'Replace' : 'Save'), shelfRow = () => `<div class="df-ward-row df-shelf" data-shelf>${shelved()}</div>`;
  /* something off the shelf goes on. The line that is drawn over the picture belongs to a setting, and none was touched */
  const fitted = (b, name) => { garage.put(b); last[spot()] = name; };

  // @sec: what comes of it
  /* as far as the bushings let it go */
  const leans = (t = trial) => Math.min(t.lean, Math.floor(facts(B(), garage.lb).most * 2) / 2), rolled = new Map();
  /** The turn with what is tried on the Ride page, or with something else, remembered: the board from before the change is asked for again and again. */
  function turned(build, t0 = trial) {
    const how = { lean: (leans(t0) * Math.PI) / 180, v: t0.mph * MPH, front: t0.front / 100 }, k = JSON.stringify([{ ...build, name: '' }, garage.lb, how]); let t = rolled.get(k);
    if (!t) { t = turnAt(build, garage.lb, how); if (rolled.size > 30) rolled.clear(); rolled.set(k, t); } return t;
  }
  function holdsTo() { const how = { lean: (leans() * Math.PI) / 180, v: trial.mph * MPH, front: trial.front / 100 }, k = `most ${JSON.stringify([{ ...B(), name: '' }, garage.lb, how])}`; if (!rolled.has(k)) rolled.set(k, mostLean(B(), garage.lb, how)); return rolled.get(k); }
  /* the four of them: { now, was } as numbers, was null where nothing changed that one would notice, and both null while it is being ridden */
  function does(t0 = trial) {
    const q = garage.bench, now = turned(garage.shown(q.build), t0), was = turned(garage.shown(q.was), t0), a = tryout.of(garage.shown(q.build), garage.lb, 'now', gear()), z = tryout.of(garage.shown(q.was), garage.lb, 'was', gear()), far = (i, x, y) => x !== null && y !== null && Math.abs(x - y) >= DOES[i][2];
    const two = (i, key, to = (v) => v) => { const x = a ? a[key] : null, y = z ? z[key] : null; return { lost: a === false, now: x === null ? null : to(x), was: far(i, x, y) ? to(y) : null }; }, other = now.holds !== was.holds || (now.holds && Math.abs(now.radius / was.radius - 1) >= DOES[0][2]);
    return { turn: { now: now.radius, was: other ? was.radius : null, gives: now.gives }, lean: two(1, 'lean'), slide: two(2, 'slow', skid), wobble: two(3, 'wobble') };
  }
  const SAY = { turn: (v) => (v === Infinity ? 'Lets go' : metres(v)), lean: (v) => `${n1(v)}°`, slide: (v) => (v > 0 ? short(v) : 'None'), wobble: (v) => (v >= 100 ? 'Never' : mph(v)) };
  const DRAW = { turn: turnDrawing, lean: leanDrawing, slide: slideDrawing, wobble: wobbleDrawing }, said1 = (k, d) => (d.now === null ? (d.lost ? '–' : '…') : SAY[k](d.now));
  /* small, over the picture, whatever part he works on: always the same slow turn, whatever he tried on the Ride page */
  const strip = () => { const d = does(plain); return DOES.map(([k, name]) => `<button type="button" data-do="ride1" data-v="${k}" aria-label="${name} ${said1(k, d[k])}${d[k].was === null ? '' : `, was ${SAY[k](d[k].was)}`}">${DRAW[k](d[k].now, d[k].was, 74, 38)}<span>${name}</span><b>${said1(k, d[k])}</b><small>${d[k].was === null ? '' : `was ${SAY[k](d[k].was)}`}</small></button>`).join(''); };
  /* large, on the Ride page, each with what it means */
  function large(k) {
    const d = does()[k], v = d.now, w = 150, h = k === 'turn' ? 100 : 84, was = d.was === null ? '' : `<small>was ${SAY[k](d.was)}</small>`;
    const text = { turn: () => (v === Infinity ? `At ${mph(trial.mph)} the ${d.gives === 'front' ? 'front' : 'back'} wheels let go. It holds up to ${n1(Math.min(leans() - 0.1, Math.floor((holdsTo() * 1800) / Math.PI + 1e-6) / 10))}°.` : `At ${leans()}° and ${mph(trial.mph)} it turns round in ${short(2 * v, isMetric() ? 1 : 0)} of road.${trial.front === plain.front ? '' : ` With the usual ${plain.front}% in front: ${SAY.turn(turned(B(), { ...trial, front: plain.front }).radius).toLowerCase()}.`}`),
      lean: () => 'How far a half lean tips the deck in a slow turn. Seen from the front, twice as steep.', slide: () => `The marks of a slide from ${mph(30)} down to ${Math.round(mphNum(15))}, from above.`, wobble: () => (v >= 100 ? `It stays calm up to ${mph(100)}.` : 'From this speed it wobbles by itself, with your skill, if you do nothing.') }[k]();
    return `${DRAW[k](v, d.was, w, h, true)}<div><h3>${DOES.find((q) => q[0] === k)[1]}</h3><b>${said1(k, d)}</b>${was}<p>${v === null ? (d.lost ? 'Could not be ridden here.' : 'Riding it…') : text}</p></div>`;
  }
  function warned() {
    const a = facts(B(), garage.lb), b = B(), notes = [];
    if (a.axles < 20) notes.push('A very short wheelbase. It turns in fast and slides out sooner.');
    if (Math.max(...a.heights) > 75) notes.push('Trucks this tall fight you in a turn and swing sooner at speed.');
    if (feetOf(b).mid > 0.035) notes.push('Riding switch, you lose your balance more often in low slides when you stand this far forward.'); // tools/gear-test/README.md, "Where he stands"
    if (a.hold < 1.3) notes.push('These bushings are too soft to hold the board up. It will flop over and wobble.');
    if (b.rear.angle > b.front.angle) notes.push('It steers from the back. That gets unstable at speed.');
    const added = weightsOf(b); if (added.some((w) => w.below + plateOf(w.lb) / 2 > Math.min(...a.heights) + b.wheels.dia / 2 - 8)) notes.push('A weight this low drags on the road.');
    if (added.some((w) => [w.behind, b.wb - w.behind].some((v) => v < 2.4 && v > -5.3))) notes.push('A weight sits where a truck is.');
    return notes.map((t) => `<p class="note">${t}</p>`).join('');
  }
  /* a sum that belongs to the part he works on */
  function sums() {
    const a = facts(B(), garage.lb), w = facts(garage.bench.was, garage.lb), was = (now, then) => (now === then ? '' : ` <small>was ${then}</small>`), pc = (f) => `${Math.round(f.front * 100)}%`;
    return { deck: `<p>Axle to axle <b>${a.axles.toFixed(1)} in</b>${was(a.axles.toFixed(1), w.axles.toFixed(1))}</p>`, trucks: `<p>The front truck does <b>${pc(a)}</b> of the steering${was(pc(a), pc(w))}</p>`, bushings: `<p>Under ${weightNum(garage.lb)} ${weightUnit()} they feel <b>${firm(a.hold).toLowerCase()}</b>${was(firm(a.hold), firm(w.hold)).toLowerCase()}. Your weight is on the <button type="button" class="quiet" data-tab="skater">Skater tab</button></p>` }[part] || '';
  }
  const STANDS = { deck: (b) => `${n1(b.wb, 2)} in`, trucks: (b) => `${n1(b.front.angle, 0)}/${n1(b.rear.angle, 0)}°`, bushings: (b) => `${b.front.bs.duro}A`, wheels: (b) => `${n1(b.wheels.dia)} mm`, ride: () => 'Try it' };
  function fresh(but) {
    if (!root || view !== 'bench' || !garage.bench) return; const put = (q, html) => { const e = root.querySelector(q); if (e) e.innerHTML = html; };
    put('[data-sums]', sums()); put('[data-notes]', warned()); put('h2', esc(garage.bench.build.name || 'New board')); if (part !== 'ride') put('[data-strip]', strip()); for (const o of root.querySelectorAll('[data-does]')) o.innerHTML = large(o.dataset.does); for (const o of root.querySelectorAll('[data-stands]')) o.textContent = STANDS[o.dataset.stands](B());
    freshShelf(); put('[data-cores]', cores()); put('[data-middle]', middle()); put('[data-wear]', wearSays()); const shoe = root.querySelector('[data-do="reshoe"]'); if (shoe) shoe.disabled = !wornOf(worn()).worn;
    const lb = root.querySelector('input[data-b="lb"][data-at=""]'); if (lb && lb !== but) lb.value = weightNum(garage.lb);
    for (const o of root.querySelectorAll('[data-out]')) { const [path, key] = o.dataset.out.split('|'), f = field(path, key); o.textContent = value(path, f); const i = root.querySelector(`input[data-b="${key}"][data-at="${path}"]`); if (i) { i.setAttribute('aria-valuetext', value(path, f)); if (f.max !== undefined) { i.min = f.min; i.max = f.max; } if (i !== but) i.value = get(path, key); } }
    for (const o of root.querySelectorAll('[data-sum]')) o.textContent = MORE[o.dataset.sum][2](garage.shown(B()), end);
    const save = root.querySelector('[data-do="save"]'); if (save) save.disabled = !garage.dirty;
  }
  const field = (path, key) => (path === 'trial' ? TRIAL.find((f) => f.key === key) : key === 'lb' && !path ? LB : (nth(path) >= 0 ? weightFields(B(), B().weights[nth(path)]) : path === 'wheels' ? wheelFields(B().wheels) : path === '' ? [...footFields(B()), ...deckFields(B())] : path.includes('.') ? BUSHING : [...TRUCK, ...MEASURES, ...STACK]).find((f) => f.key === key));
  /* what follows from it: other lips are another edge, a wider tread a wider wheel, and tall bushings are tall */
  function along(o, key, was0) {
    const past = rim; rim = null; if (key === 'lip') { Object.assign(o, lipped(o)); o.width = Math.max(o.patch, o.width); }
    if (key === 'patch') { rim = past ?? was0.width - was0.patch; o.width = Math.min(WHEELS.find((f) => f.key === 'width').max, o.patch + rim); } if (key === 'width') o.width = Math.max(o.patch, o.width); // the ride knows only the patch, so the width gives way
    /* a core gives way to a smaller wheel, and comes back if the same move goes back. One that was too big before stays so by as much */
    if (!['dia', 'width', 'patch', 'lip'].includes(key)) wish = null; else { const now = coreRoom(o); wish ??= { coreDia: was0.coreDia, coreW: was0.coreW, room: coreRoom(was0) }; for (const k in now) o[k] = Math.max(WHEELS.find((f) => f.key === k).min, Math.min(wish[k], now[k] + Math.max(0, wish[k] - wish.room[k]))); }
    if (key === 'tall') o.bs.high = o.rs.high = HIGH[o.tall];
  }
  function set(path, key, v) {
    if (path === 'trial') { const f = field(path, key); trial[key] = Math.max(f.min, Math.min(f.max, v)); return; } if (key === 'lb' && !path) { garage.setWeight(v); return; }
    const b = cleanBuild(B()), o = path.split('.').filter(Boolean).reduce((q, k) => q[k], b), f = field(path, key), to = fit(f, v, get(path, key));
    if (key !== 'angle' || high?.path !== path) high = key === 'angle' ? { path, mm: heightOf(o) } : null;
    if (key === 'height') o.bpa = withHeight(o, to); else if (key === 'angle') setAngle(o, to, high.mm); else if (path === '') { rim = wish = null; setDeck(b, key, typeof to === 'number' ? Math.round(to * 1000) / 1000 : to); } else { const was = { ...o }; o[key] = typeof to === 'number' ? Math.round(to * 100) / 100 : to; along(o, key, was); } garage.put(b);
  }

  // @sec: views
  /* typed, with no upper end: a slider would have to name a heaviest */
  const weight = () => `<div class="df-ward-row"><h3>${LB.name}</h3><div class="df-bench-set lb"><button type="button" ${id('', LB)} data-by="-1" aria-label="Your weight, less">−</button><label><input type="text" inputmode="numeric" ${id('', LB)} value="${weightNum(garage.lb)}" maxlength="4" autocomplete="off" enterkeyhint="done" aria-label="Your weight in ${isMetric() ? 'kilograms' : 'pounds'}"><span>${weightUnit()}</span></label><button type="button" ${id('', LB)} data-by="1" aria-label="Your weight, more">+</button></div>${tell('With your gear on. Your bushings carry it', prose(effectOf('weight')))}</div>`;
  const wearSays = () => (garage.wears ? wearTold(B()) : '<p>Wear is off. Your wheels are always new.</p>');
  const wearPick = () => (wearOption ? `<div class="df-ward-row pick"><h3>Wheel wear</h3><div class="df-ward-picks" role="group" aria-label="Wheel wear">${[['on', 'On', garage.wears], ['off', 'Off, always new', !garage.wears]].map(([v, name, on]) => `<button type="button" data-do="wear" data-v="${v}" aria-pressed="${on}">${name}</button>`).join('')}</div><p>${garage.wears ? 'Slides wear your wheels down.' : 'What was worn is kept for when you turn wear on again.'} Only boards you build wear.</p></div>` : '');
  const card = (name, line, on, id1, more) => `<div class="df-bench-card${on ? ' on' : ''}"><button type="button" data-do="ride" data-v="${id1}" aria-pressed="${on}"><strong>${esc(name)}</strong><small>${line}</small></button>${more}</div>`;
  const boards = () => {
    const q = garage.bench, loose = q && garage.dirty ? card(q.build.name || 'New board', `${about(garage.shown(q.build))} · Not saved`, garage.on === 'bench', 'bench', '<button type="button" data-do="bench">Tune</button>') : '';
    return `<div class="df-bench"><div class="df-ward-row"><h3>Your boards</h3>${loose}${garage.boards.filter((b) => !(loose && q.of === b.id && garage.on === 'bench')).map((b) => card(b.name, about(garage.shown(b)), garage.on === b.id, b.id, `<button type="button" data-do="tune" data-v="${b.id}" aria-label="Tune ${esc(b.name)}">${doubt === `tune${b.id}` ? 'Drop the unsaved one?' : 'Tune'}</button>`)).join('')}${garage.riding && wornOf(garage.shown(garage.riding)).worn ? act('reshoe', 'Put on new wheels') : ''}${act('new', 'New board', garage.full ? ' disabled' : '')}${garage.full ? '<p>No room for more. Delete one first.</p>' : garage.boards.length || loose ? '' : '<p>Build your own from the deck up: trucks, bushings, wheels.</p>'}</div>${garage.boards.length || q ? wearPick() : ''}</div>`;
  };
  const start = () => `<div class="df-bench"><div class="df-ward-row"><h3>Pick a shape</h3>${garage.dirty ? '<p>This takes the place of the board you have not saved.</p>' : ''}<div class="df-bench-shapes">${SHAPES.map(([v, name, say]) => `<button type="button" data-do="shape" data-v="${v}"><strong>${name}</strong><small>${say}</small></button>`).join('')}</div></div></div>`;
  function bench() {
    const q = garage.bench, b = q.build, about1 = { deck: () => shelfRow() + rows('', of(deckFields(b), 'wb', 'length', 'width')) + fine(more('outline', '') + more('flex', '') + more('contour', '') + more('rocker', '') + group('micro', rows('', of(deckFields(b), 'micro', 'dropLen', 'dropAt'))) + group('mount', rows('', MORE.mount[1]) + ['front', 'rear'].map((e) => range(e, { ...RISER, name: `${END[e]} riser`, quiet: e === 'rear', say: e === 'front' ? RISER.say : '' })).join('')) + group('weights', weights()), 'Flex', 'rocker', 'weights'),
      wheels: () => shelfRow() + rows('wheels', of(WHEELS, 'dia', 'duro', 'patch')) + fine(more('edge', 'wheels') + more('urethane', 'wheels') + group('core', `<div class="df-ward-row pick" data-cores>${cores()}</div>${rows('wheels', MORE.core[1].filter((f) => f.key !== 'disc').map((f) => field('wheels', f.key)))}<div data-middle>${middle()}</div>`) + group('wear', `<div class="df-ward-row"><div data-wear>${wearSays()}</div>${act('reshoe', 'Put on new wheels', wornOf(worn()).worn ? '' : ' disabled')}</div>${wearPick()}`), 'Lips', 'core', 'wear'),
      trucks: () => ends() + shelfRow() + rows(end, of(TRUCK, 'angle', 'height', 'hanger')) + fine(`${more('ends', end)}${group('base', `<p>How the truck is built up. They add up to the ride height. Riot measures its numbers of similar names along other lines, so they can't be typed in here. The real trucks above have them worked out.</p>${rows(end, MORE.base[1])}`)}${more('pivot', end)}`, 'Rake', 'baseplate', 'pivot cup') + CREDIT,
      bushings: () => ends() + shelfRow() + act('fit', `Set bushings for ${weightNum(garage.lb)} ${weightUnit()}`) + [['bs', 'Boardside hardness'], ['rs', 'Roadside hardness']].map(([q, name]) => range(`${end}.${q}`, { ...BUSHING[0], name })).join('') + rows(end, of(STACK, 'nut')) + fine(more('bs', `${end}.bs`) + more('rs', `${end}.rs`) + more('height', end), 'Shape', 'size', 'washers'),
      ride: () => `<div class="df-does" data-does="turn">${large('turn')}</div>${TRIAL.map((f) => range('trial', f)).join('')}<h4>Where you stand</h4><div class="df-ward-row"><p>Counts in the turn above, and when you skate</p></div>${footFields(B()).map((f) => range('', f)).join('')}<h4>Slides and speed</h4>${['lean', 'slide', 'wobble'].map((k) => `<div class="df-does" data-does="${k}">${large(k)}</div>`).join('')}` };
    const to = PARTS[PARTS.findIndex((p) => p[0] === part) + 1];
    return `<div class="df-bench on"><div class="df-bench-sums" data-sums>${sums()}</div><div data-notes>${warned()}</div>${about1[part]()}${to ? act('part', `Next: ${to[1]}`, ` data-v="${to[0]}"`) : ''}`
      + `<h4>This board</h4><label class="df-nick"><span>Name</span><input type="text" data-b="name" maxlength="${NAME_MAX}" value="${esc(b.name)}" autocomplete="off" spellcheck="false" enterkeyhint="done"></label><div class="df-bench-acts">${act('undo', 'Undo changes')}${q.of ? act('copy', 'Save as new', garage.full ? ' disabled' : '') : ''}${act('delete', doubt === 'delete' ? 'Tap again to delete' : q.of ? 'Delete' : 'Throw away')}</div></div>`;
  }
  const cores = () => { const w = B().wheels, on = coreIn(w), room = coreRoom(w); return `<h3>Start from</h3><div class="df-ward-picks" role="group" aria-label="Core to start from">${CORES.map((c) => `<button type="button" data-do="core" data-v="${c[0]}" aria-pressed="${c === on}"${c[2] > room.coreDia || c[3] > room.coreW ? ' disabled' : ''}>${c[1]}</button>`).join('')}</div>${tell(`A big core makes the wheel firmer, a wide one holds up its lips. Each needs ${mm(LEAST_RING)} of urethane on top and a wheel a little wider than itself`)}`; }, middle = () => rows('wheels', of(WHEELS, 'disc'));
  /* what is said of each number stands under the first weight only */
  const weights = () => `<div class="df-ward-row">${tell(isMetric() ? 'Usually 0.5 to 2 kg, bolted on from below' : 'Usually 1 to 4 lb, bolted on from below')}</div>${B().weights.map((w, i) => `<h4>Weight ${i + 1}<button type="button" class="quiet" data-do="unload" data-v="${i}" aria-label="Take off weight ${i + 1}">Take off</button></h4>${weightFields(B(), w).map((f) => range(`weights.${i}`, { ...f, quiet: i > 0, say: i ? '' : f.say })).join('')}`).join('')}${act('load', 'Add a weight', B().weights.length >= MOST_WEIGHTS ? ' disabled' : '')}`;
  const touch = (o) => { const { b, at } = o.dataset; held = b === 'name' || (b === 'lb' && !at) ? null : { key: b, path: at }; };
  const DO = {
    why(v) { const [path, key] = v.split('|'); if (!asked.delete(v)) asked.add(v); if (path !== 'trial') held = { key, path }; },
    shelf() { shelf = shelf === part ? '' : part; asking = null; }, putReady(v) { fitted(putReady(part, B(), end, v), ''); }, putMine(v) { fitted(putOn(part, B(), end, garage.parts(part).find((q) => q.name === v).part), v); },
    askPart() { asking = { name: known(onNow()) === last[spot()] ? '' : last[spot()] || '' }; }, noPart() { asking = null; },
    keepPart() { const name = cleanName(asking.name), kept = garage.keepPart(part, end, name); if (kept) { last[spot()] = kept; asking = null; shelf = part; } else asking.say = name ? 'No room for more. Delete one first.' : 'Give it a name first.'; },
    dropPart(v) { if (doubt !== `part${v}`) { doubt = `part${v}`; return true; } garage.dropPart(part, v); return false; },
    new() { view = 'new'; }, shape(v) { last = {}; garage.begin(v); view = 'bench'; part = 'deck'; end = 'front'; }, tune(v) { if (garage.dirty) { if (garage.bench.of === v) { DO.bench(); return false; } if (doubt !== `tune${v}`) { doubt = `tune${v}`; return true; } } last = {}; garage.tune(v); view = 'bench'; return false; },
    bench() { garage.ride('bench'); view = 'bench'; }, ride(v) { garage.ride(v); }, boards() { if (!garage.dirty && garage.bench) garage.drop(); view = 'boards'; }, part(v) { part = v; }, ride1(v) { part = 'ride'; shown = v; }, end(v) { end = v; },
    same() { const b = cleanBuild(B()), to = end === 'front' ? 'rear' : 'front'; for (const f of part === 'trucks' ? [...TRUCK.filter((q) => q.key !== 'height' && q !== RISER), ...MEASURES] : STACK) b[to][f.key] = b[end][f.key]; if (part === 'bushings') for (const s of ['bs', 'rs']) b[to][s] = { ...b[end][s] }; garage.put(b); end = to; },
    load() { const b = cleanBuild(B()), n = b.weights.length; if (n >= MOST_WEIGHTS) return; b.weights.push({ lb: 2, behind: [4, 9, 14, 19, 24].find((x) => x === 4 || x < b.wb - 2.4 ? weightsOf(b).every((w) => Math.abs(w.behind - x) >= 4) : false) ?? 4, below: 30 }); garage.put(b); held = { key: 'behind', path: `weights.${n}` }; },
    unload(v) { const b = cleanBuild(B()); b.weights.splice(+v, 1); garage.put(b); },
    reshoe() { garage.reshoe(); }, wear(v) { garage.setWears(v === 'on'); }, core(v) { const b = cleanBuild(B()), [, , coreDia, coreW, face, disc] = CORES.find((c) => c[0] === v); Object.assign(b.wheels, { coreDia, coreW, face, disc }); garage.put(b); held = { key: 'face', path: 'wheels' }; }, fit() { garage.put(bushingsFor(B(), garage.lb)); }, undo() { garage.back(); }, save() { if (garage.save()) view = 'boards'; }, copy() { if (garage.save(true)) view = 'boards'; },
    delete() { if (doubt !== 'delete') { doubt = 'delete'; return true; } if (garage.bench.of) garage.remove(garage.bench.of); else garage.drop(); view = 'boards'; return false; },
  };
  return {
    get busy() { return view !== 'boards'; },
    /// What the picture shows: { shapes: true } while a shape is picked; at work { part, end, side, key, say, lean, was }: the setting that was touched last, if any, with its value in words, and the lean in degrees with the board from before the change; else null.
    get at() {
      if (view === 'new') return { shapes: true }; if (view !== 'bench' || !garage.bench) return null; const q = { part, end, side: null, key: null, say: '', lean: part === 'ride' ? leans() : 10, was: garage.bench.was, hard: [B()[end].bs.duro, B()[end].rs.duro] };
      if (part === 'ride' && !['footF', 'footR'].includes(held?.key)) { const now = turned(B()), was = turned(q.was); return { ...q, key: 'lean', say: SAY.turn(now.radius), turns: [now.radius, was.radius] }; }
      if (held) { const [e, side] = held.path.split('.'); q.key = nth(held.path) >= 0 && held.key === 'lb' ? 'heavy' : held.path === 'wheels' ? { dia: 'wheel', width: 'wheelW' }[held.key] || held.key : held.key; if (e in END) q.end = e; else if (held.key === 'footF') q.end = 'front'; else if (held.key === 'footR') q.end = 'rear'; q.side = side || null; q.say = held.key === 'shape' && !e ? '' : value(held.path, field(held.path, held.key)); }
      return q;
    },
    /// A tap on something in the picture: { part, end } or { shape }.
    tap(w) {
      if (w.shape) DO.shape(w.shape); else if (view === 'bench') { held = null; part = w.part; if (w.end) end = w.end; if (w.weight) opened.add('fine').add('weights'); } else if (view === 'boards' && garage.riding) { if (garage.on === 'bench') DO.bench(); else if (DO.tune(garage.on) === true) { redraw('[data-do="tune"]', ''); return; } part = w.part; if (w.end) end = w.end; } else return;
      doubt = ''; asking = null; redraw(view === 'bench' ? `[data-do="part"][data-v="${part}"]` : '', 'part');
    },
    /// While a board is on the bench: what it does, small, to stand over the picture (not on the Ride page, which has it large); and its parts, in the place of the page's own tabs. Else ''.
    strip: () => (view === 'bench' && part !== 'ride' ? strip() : ''),
    tabs: () => (view === 'bench' ? PARTS.map(([p, name]) => `<button type="button" data-do="part" data-v="${p}" aria-pressed="${part === p}">${PART_ICONS[p]}<span>${name}</span><small data-stands="${p}">${STANDS[p](B())}</small></button>`).join('') : ''),
    /// Its name, for the title of the page.
    get called() { return view === 'bench' && garage.bench ? garage.bench.build.name || 'New board' : ''; },
    /// The part of the Ride page he asked for by a tap on its small drawing, once.
    asked() { const k = shown; shown = ''; return k; },
    end: () => tryout.end(),
    /// The row with his weight, for the Skater tab.
    weight,
    /// Has it been drawn into this element? Then it can keep it fresh.
    into(el) { root = el; },
    html() { if (view === 'bench' && !garage.bench) view = 'boards'; return view === 'bench' ? bench() : view === 'new' ? start() : boards(); },
    foot: () => (view === 'boards' ? null : `${act('boards', 'Your boards')}${view === 'bench' ? `<button type="button" class="df-btn primary" data-do="save"${garage.dirty ? '' : ' disabled'}>Save board</button>` : ''}`),
    /// Back to the list, when the page or the tab is left. What is on the bench stays there.
    home() { held = high = rim = wish = asking = null; shelf = ''; last = {}; if (view !== 'boards') DO.boards(); doubt = ''; },
    click(b) {
      const d = b.dataset, before = view; if (d.do) { held = high = rim = wish = null; if (!['keepPart', 'dropPart'].includes(d.do)) asking = null; if (DO[d.do](d.v) !== true) doubt = ''; redraw(d.do === 'askPart' || (d.do === 'keepPart' && asking) ? '[data-b="part"]' : d.do === 'keepPart' || d.do === 'noPart' ? '[data-do="askPart"]' : `[data-do="${d.do}"]${d.v ? `[data-v="${d.v.replace(/["\\]/g, '\\$&')}"]` : ''}`, !doubt && (AWAY.includes(d.do) || view !== before) ? 'top' : ''); return true; }
      if (!d.b) return false; touch(b); const f = field(d.at, d.b);
      if (d.v !== undefined) { set(d.at, d.b, d.v); redraw(`[data-b="${d.b}"][data-at="${d.at}"][data-v="${d.v}"]`); return true; }
      if (d.b === 'lb' && !d.at && isMetric()) { garage.setWeight(weightToLb(weightNum(garage.lb) + d.by * 2)); if (garage.bench) fresh(); else redraw(`[data-b="lb"][data-by="${d.by}"]`); return true; }
      const v = get(d.at, d.b) + d.by * f.step; set(d.at, d.b, Math.min(f.max, Math.max(f.min, Math.round(v / f.step) * f.step))); if (garage.bench) fresh(); else redraw(`[data-b="${d.b}"][data-by="${d.by}"]`); return true;
    },
    /// done: the finger is off, or the field was left.
    input(i, done) {
      if (!i.dataset.b) return false; if (i.dataset.b === 'part') { if (asking) { asking.name = i.value; const ok = root?.querySelector('[data-do="keepPart"]'); if (ok) ok.textContent = keeps(); } return true; } touch(i); if (i.dataset.b === 'name') { if (done) { const b = cleanBuild({ ...B(), name: i.value }); garage.put(b); i.value = b.name; fresh(); } return true; }
      if (i.dataset.b === 'lb' && !i.dataset.at) { if (!done) return true; const v = Math.round(+i.value.replace(/[^\d.]/g, '')); if (v) garage.setWeight(weightToLb(v)); i.value = weightNum(garage.lb); if (view === 'bench') fresh(); return true; }
      set(i.dataset.at, i.dataset.b, +i.value); fresh(done ? null : i); return true;
    },
    /// Enter and Escape while a part is given its name.
    key(e) { if (!asking || e.target?.dataset?.b !== 'part') return false; if (e.isComposing || e.keyCode === 229 || !['Enter', 'Escape'].includes(e.key)) return false; e.preventDefault(); asking.name = e.target.value; this.click({ dataset: { do: e.key === 'Enter' ? 'keepPart' : 'noPart' } }); return true; },
    toggled(e) { const g = e.matches('.df-bench details') && e.dataset.g; if (g) opened[e.open ? 'add' : 'delete'](g); if (g === 'fine') garage.setFine(e.open); },
  };
}
