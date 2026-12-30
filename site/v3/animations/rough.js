/* The tabs Bracing, Trucks and deck, and Rough road (`R.show(part)`: 'grip', 'gear' or 'wheels'; in Bracing "before" has BRACE of slide_sense.js off, as he rode until 2026-12-30): the ride before and the new one beside each other, on the same bumps under the same thumb. Both are the game's own body and board (skater/player2.js); "before" is the same code with the short bumps
   and the wheel's shape taken out (`plain`), on today's trucks, deck and ankles, so only wheels and road differ; for trucks and deck with the firm ankles that hid the gear in speed wobble (`firm`): beta's ride before that (tests_js/game/rough_page.test.mjs).
     const R = createRough(); R.reset(); R.step(dt); R.a / R.b = { body, pose, ... } left and right; R.set is what the page's sliders change. No DOM. */
import { CALM } from '../game/skater/board_sim.js';
import { createBody, dress } from '../game/skater/player2.js';
import { specOf, freshBuild, lipped, setDeck, setAngle, shortest, heightOf, withHeight } from '../game/skater/workshop.js';
import { createPave } from '../game/world/pave.js';
import { newThumb } from '../game/ui/hand.js';
import { BRACE } from '../game/skater/slide_sense.js';

const TICK = 1 / 60, DEG = 180 / Math.PI;
export const ROADS = { bad: ['Bad pavement', 0.034], dirt: ['Dirt', 0.062], good: ['Good pavement', 0.02] }; // name, how steep: about what keeps his speed
export const RIDES = { straight: 'Straight', carves: 'Carves', slides: 'Slides', steer: 'You steer' };
export const PACES = { full: 'Full speed', slow: '5 times slower' };
export const FAST = { straight: 'Straight', carves: 'Carves', slides: 'Slides', fast: 'Wobble', steer: 'You steer' }; // on the Trucks and deck tab
export const PARTS = {
  grip: { title: 'Bracing for the grip', drawer: 'Bracing', stock: 'Before', yours: 'With bracing', rides: ['slides', 'steer'] },
  gear: { title: 'Trucks and deck', drawer: 'Trucks and deck', stock: 'Start board', yours: 'Your board' },
  wheels: { title: 'Rough road', drawer: 'Wheels and board', stock: 'Start wheels', yours: 'Your wheels' } };
export const WHEEL = [['dia', 'Size', 58, 85, 1, 'mm'], ['duro', 'Hardness', 72, 92, 1, 'A'], ['lipR', 'Edge radius', 0, 12, 0.5, 'mm'], ['core', 'Core: in to offset', -100, 100, 5, ''], ['patch', 'Contact patch', 28, 75, 1, 'mm'], ['width', 'Width', 30, 75, 1, 'mm'], ['coreDia', 'Core size', 28, 50, 1, 'mm'], ['coreW', 'Core width', 18, 45, 1, 'mm']];
/** How fast he goes on the Trucks and deck tab unless the page says otherwise, mph: slow enough to see the deck lean, fast enough to slide. */
const PACE = { straight: 22, carves: 9, slides: 25, fast: 46, steer: 14 }, GLIDE = { slides: 27, steer: 27 };
export const SECONDS = 20;
const ENDS = ['front', 'rear'], both = (f) => [(b) => f(b.front), (b, v) => { for (const e of ENDS) f(b[e], v); }], bush = (side, key) => both((t, v) => (v === undefined ? t[side][key] : (t[side][key] = v)));
const deck = (key) => [(b) => b[key], (b, v) => setDeck(b, key, v)], weight = () => ({ lb: 3, behind: 4, below: 30 });
/** What the Trucks and deck tab turns, by card: [key, name, least, most, step, unit, read it from a build, put it there]. Put in this order, as the board page does it. */
export const GEAR = {
  'Trucks and bushings': [['angleF', 'Front baseplate', 20, 60, 1, '\u00b0', (b) => b.front.angle, (b, v) => setAngle(b.front, v)], ['angleR', 'Rear baseplate', 10, 60, 1, '\u00b0', (b) => b.rear.angle, (b, v) => setAngle(b.rear, v)],
    ['height', 'Ride height', 40, 80, 1, 'mm', (b) => Math.round(heightOf(b.front)), (b, v) => { for (const e of ENDS) b[e].bpa = withHeight(b[e], v); }],
    ['duroB', 'Boardside bushing', 70, 100, 1, 'A', ...bush('bs', 'duro')], ['duroR', 'Roadside bushing', 70, 100, 1, 'A', ...bush('rs', 'duro')], ['high', 'Bushing height', 10, 22, 0.5, 'mm', (b) => b.front.bs.high, (b, v) => { for (const e of ENDS) b[e].bs.high = b[e].rs.high = v; }], ['reb', 'Bushing rebound', 20, 95, 1, '%', (b) => b.front.bs.reb, (b, v) => { for (const e of ENDS) b[e].bs.reb = b[e].rs.reb = v; }]],
  Deck: [['wb', 'Wheelbase', 15, 28, 0.25, 'in', (b) => b.wb, (b, v) => { b.length = Math.min(42, Math.max(b.length, shortest({ ...b, wb: v }))); setDeck(b, 'wb', v); }], ['rocker', 'Rocker', -15, 20, 0.5, 'mm', ...deck('rocker')], ['concave', 'Concave', 0, 25, 0.5, 'mm', ...deck('concave')], ['micro', 'Micro drop', 0, 15, 0.5, 'mm', ...deck('micro')], ['footF', 'Front foot back', -4, 10, 0.25, 'in', ...deck('footF')], ['footR', 'Back foot ahead', -4, 10, 0.25, 'in', ...deck('footR')]],
  'Weight under the deck': [['lb', 'How heavy', 0, 6, 0.25, 'lb', (b) => b.weights[0]?.lb ?? 0, (b, v) => { b.weights = v ? [{ ...weight(), lb: v }] : []; }], ['behind', 'Behind front truck', -4, 30, 0.5, 'in', (b) => b.weights[0]?.behind ?? weight().behind, (b, v) => { if (b.weights[0]) b.weights[0].behind = v; }]],
};
/** What the page compares: how he shakes, leans or slides, by what he is doing. */
export const MEASURED = { shake: ['shake', 'shakes', '\u00b0/s'], lean: ['lean', 'leans', '\u00b0'], slide: ['slide angle', 'slides at', '\u00b0'], legs: ['height', 'height', ' cm'] };

/** An endless street of one kind. */
export function street(kind, grade, fine = true) {
  const ny = 1 / Math.sqrt(1 + grade * grade), w = { minute: 0, collide: (x, z, r, o) => Object.assign(o, { x, z, nx: 0, nz: 0, hits: 0, wedged: false }), nearestRoad: (x) => ({ x, z: 0, tx: 1, tz: 0, edge: 0 }),
    surface: (x, z, dx, dz, o) => Object.assign(o, { y: -x * grade, nx: grade * ny, ny, nz: 0, wet: 0, onRoad: true, edge: 0, node: 0, s: x + 5e4 }) };
  if (kind !== 'good') createPave(w, { v: 1, streets: { 0: [[0, 1e5, kind]] } });
  if (!fine) { const all = w.surface; w.surface = (...a) => Object.assign(all(...a), { fine: 0 }); } return w;
}
/** The board as the old ride knew it: no shape but the lips, the wheels where they were, and a rough road that costs every wheel the same. */
export function plain(build, lb) {
  const b = structuredClone(build), usual = freshBuild(b.shape).wheels; Object.assign(b.wheels, { coreDia: usual.coreDia, coreW: usual.coreW }, lipped(b.wheels)); const q = specOf(b, lb);
  for (const k of ['centerOut', 'flex', 'deep', 'lipR']) delete q.wheels[k]; return q;
}

/** Runs `step` with the ankles as firm as they were for every board before gear counted in speed wobble. */
function firm(body, step) { const { own, ownFull } = CALM; CALM.own = CALM.ankles / (body.sim.bio.cfg.mass / 90.7); CALM.ownFull = CALM.full; try { step(); } finally { CALM.own = own; CALM.ownFull = ownFull; } }
/** A hill that about keeps this speed, standing. */
const steepFor = (mph) => 0.012 + 0.000054 * mph * mph;

export function createRough() {
  const sets = { gear: { part: 'gear', road: 'good', ride: 'fast', against: 'before', shape: 'double', lb: 200, mph: 0, gear: { angleR: 52 } /* 8 degrees steeper than it comes, which shows it best */ }, wheels: { road: 'bad', ride: 'straight', against: 'before', shape: 'single', lb: 180, mph: 22, hanger: 0, wheels: {} }, grip: { part: 'grip', road: 'good', ride: 'slides', against: 'before', shape: 'none', lb: 180, mph: 0, sink: BRACE.sink, legs: BRACE.legs, pace: 'full', hanger: 0, wheels: {} } }; sets.wheels.part = 'wheels'; let set = sets.wheels;
  const buildOf = (own) => { const b = freshBuild(set.shape); if (set.part === 'gear') { if (own) for (const list of Object.values(GEAR)) for (const [k, , , , , , , put] of list) if (k in set.gear) put(b, set.gear[k]); return b; } if (own) { Object.assign(b.wheels, set.wheels); if ('patch' in set.wheels && !('width' in set.wheels)) b.wheels.width = Math.min(75, b.wheels.patch + 4); b.wheels.width = Math.max(b.wheels.width, b.wheels.patch); } if (set.hanger) b.front.hanger = b.rear.hanger = set.hanger; return b; };
  const R = { get set() { return set; }, show(part) { set = sets[part]; R.a = R.b = null; }, measured: () => (set.part === 'grip' ? 'legs' : set.part === 'wheels' || set.ride === 'straight' || set.ride === 'fast' ? 'shake' : set.ride === 'slides' ? 'slide' : 'lean'), a: null, b: null, t: 0, active: false, grade: 0, mph: () => set.mph || (set.part === 'grip' ? GLIDE : PACE)[set.ride], now: () => buildOf(true).wheels, build: () => buildOf(true) };
  function rider(old, own) {
    const grade = R.grade, body = createBody(street(set.road, grade, !old || set.part !== 'wheels')), build = buildOf(own); body.setPreset(null, { build, lb: set.lb });
    if (old && set.part === 'wheels') { body.sim.setHardware(plain(build, set.lb)); body.sim.hw.wheel.onRough = 1; }
    body.place(0, 0, 0, R.mph() / 2.23694); body.s.stance = 1; // on the board he then rides
    const th = newThumb(); th.stance = 1; th.size(390, 844, 590, 1); return { body, firm: old && set.part === 'gear', th, pose: {}, log: [], slow: 0, shake: 0, value: 0, bends: [], bend: 0, mph: R.mph(), braces: set.part === 'grip' && !old, out: 0, grip: null };
  }
  let owed = 0, held = null;
  R.reset = () => { R.grade = ROADS[set.road][1] + (set.part === 'grip' ? 0.09 : set.part !== 'gear' ? 0 : set.ride === 'slides' ? 0.05 : set.ride === 'fast' ? steepFor(R.mph()) : 0); /* steeper, or he has no speed left for the next slide */ R.a = set.against === 'before' ? rider(true, true) : rider(false, false); R.b = rider(false, true); R.t = owed = 0; if (held) press(held.x, held.y); };
  const pair = (f) => { f(R.a); f(R.b); }, press = (x, y) => pair((q) => q.th.down(1, x, y, R.t * 1000));
  /** The thumb on the page, px from the middle of its pad. */
  R.down = (x, y) => { held = { x: 195 + x, y: 690 + y }; press(held.x, held.y); };
  R.move = (x, y) => { if (!held) return; held = { x: 195 + x, y: 690 + y }; pair((q) => q.th.move(1, held.x, held.y, R.t * 1000)); };
  R.up = () => { if (!held) return; held = null; pair((q) => q.th.up(1, R.t * 1000)); };
  /** Where the made-up thumb is at t s, px from the middle, or null: no thumb. */
  const thumbAt = (t) => { if (set.ride === 'carves') return set.part === 'gear' ? [55 * Math.sin(2 * Math.PI * t / 5), 0] : [34 * Math.sin(2 * Math.PI * t / 2.4), 0]; if (set.ride !== 'slides') return null;
    const short = set.part === 'grip', n = Math.floor(t / 4), q = (t % 4) * 1000, side = n % 2 ? -1 : 1, f = Math.min(1, Math.max(0, (q - 900) / 90)), end = short ? 1450 : 2100, o = q < end ? f : f * Math.max(0, 1 - (q - end) / 200); /* short slides, so that he has speed left when the wheels grip */ return [side * (95 * o - 20 * Math.min(1, q / 300) * (1 - f)), 0]; };
  let drawn = false;
  function tick() {
    const nudge = Math.floor((R.t + TICK + 3) / 4) > Math.floor((R.t + 3) / 4); R.t += TICK; const ms = R.t * 1000, p = set.ride === 'steer' ? null : thumbAt(R.t);
    if (p) { pair((q) => { if (!drawn || !q.on) { q.th.down(1, 195, 690, ms); q.on = true; } q.th.move(1, 195 + p[0], 690 + p[1], ms); }); drawn = true; } else drawn = false;
    pair((q) => {
      const s = q.body.s, bs = q.body.sim.s; let i = { steer: 0, thr: 0, btn: 0 }; q.th.feel(s.air > 0, s.on); if (p || set.ride === 'steer') { const k = q.th.read(ms); i = { steer: k.steer, thr: k.thr, btn: k.btn, intent: q.th.intent(ms, bs.speed) }; }
      if (set.ride === 'fast' && nudge) { bs.phiFV += 0.6; bs.phiRV += 0.6; bs.r += 0.15; } const was = { ...BRACE }; if (set.part === 'grip') Object.assign(BRACE, { on: q.braces, sink: set.sink, legs: set.legs, waist: set.legs * 0.4 }); try { if (q.firm) firm(q.body, () => q.body.step(i, {}, () => {})); else q.body.step(i, {}, () => {}); } finally { Object.assign(BRACE, was); }
      if (set.part === 'grip') { const across = Math.abs(bs.slide), r = q.body.sim.bio.s; if (across > 0.26) q.out++; else { if (q.out > 12 && bs.speed > 3) q.grip = { tense: r.tenseLegs, high: r.hCom }; q.out = 0; } } // how he stands at the moment the wheels hold again
      q.mean = (q.mean ?? bs.r) + (bs.r - (q.mean ?? bs.r)) * 0.12; const quick = (bs.r - q.mean) * DEG, what = R.measured(); q.log.push(what === 'shake' ? quick : what === 'legs' ? (q.body.sim.bio.s.hCom - 0.65) * 100 : what === 'slide' ? bs.slide * DEG : (bs.phiF + bs.phiR) / 2 * DEG); q.bends.push(Math.abs(q.mean) / Math.max(1, bs.speed)); if (q.log.length > 240) { q.log.shift(); q.bends.shift(); }
      if (R.t > 0.7) { q.sum = (q.sum || 0) + quick * quick; q.n = (q.n || 0) + 1; q.shake = Math.sqrt(q.sum / q.n); } q.value = what === 'shake' ? q.shake : q.log.reduce((m, v) => Math.max(m, Math.abs(v)), 0); /* the most of the last four seconds */ q.bend = Math.max(...q.bends); /* 1 over the radius of his tightest turn there, 1/m */ q.mph = bs.speed * 2.23694;
    });
  }
  R.step = (dt) => { if (!R.a) R.reset(); if (set.pace === 'slow' && set.ride !== 'steer') dt /= 5; owed += Math.min(0.1, Math.max(0, dt)); while (owed >= TICK - 1e-9) { owed -= TICK; tick(); } if (set.ride === 'steer' && Math.min(R.a.mph, R.b.mph) < 2) R.reset(); };
  /** One of the two as render/entities.js draws him, at the place the page gives him. */
  R.draw = (q, id, z, colors) => { const s = q.body.s, own = q.pose.ownBody, style = q.pose.ownStyle; Object.assign(q.pose, s); q.pose.ownBody = own; q.pose.ownStyle = style; if (q.pose.figure) dress(q.pose, null); return Object.assign(q.pose, colors, { id, x: 0, z, y: s.y + s.x * R.grade }); };
  return R;
}
