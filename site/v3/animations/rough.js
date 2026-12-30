/* Rough road: the ride before and the new one beside each other, on the same bumps under the same thumb. Both are the game's own body and board (skater/player2.js); "before" is the same code with the short bumps
   and the wheel's shape taken out (`plain`), which gives the old ride to the last digit where a wheel is of the usual shape (tests_js/game/rough_page.test.mjs).
     const R = createRough(); R.reset(); R.step(dt); R.a / R.b = { body, pose, ... } left and right; R.set is what the page's sliders change. No DOM. */
import { createBody, dress } from '../game/skater/player2.js';
import { specOf, freshBuild, lipped } from '../game/skater/workshop.js';
import { createPave } from '../game/world/pave.js';
import { newThumb } from '../game/ui/hand.js';

const TICK = 1 / 60, DEG = 180 / Math.PI;
export const ROADS = { bad: ['Bad pavement', 0.034], dirt: ['Dirt', 0.062], good: ['Good pavement', 0.02] }; // name, how steep: about what keeps his speed
export const RIDES = { straight: 'Straight', carves: 'Carves', slides: 'Slides', steer: 'You steer' };
export const AGAINST = { before: 'The old ride', stock: 'Start wheels' };
export const WHEEL = [['dia', 'Size', 58, 85, 1, 'mm'], ['duro', 'Hardness', 72, 92, 1, 'A'], ['lipR', 'Edge radius', 0, 12, 0.5, 'mm'], ['core', 'Core: in to offset', -100, 100, 5, ''], ['patch', 'Contact patch', 28, 75, 1, 'mm'], ['width', 'Width', 30, 75, 1, 'mm'], ['coreDia', 'Core size', 28, 50, 1, 'mm'], ['coreW', 'Core width', 18, 45, 1, 'mm']];
export const SECONDS = 20;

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

export function createRough() {
  const set = { road: 'bad', ride: 'straight', against: 'before', shape: 'single', lb: 180, mph: 22, hanger: 0, wheels: {} };
  const buildOf = (own) => { const b = freshBuild(set.shape); if (own) { Object.assign(b.wheels, set.wheels); if ('patch' in set.wheels && !('width' in set.wheels)) b.wheels.width = Math.min(75, b.wheels.patch + 4); b.wheels.width = Math.max(b.wheels.width, b.wheels.patch); } if (set.hanger) b.front.hanger = b.rear.hanger = set.hanger; return b; };
  const R = { set, a: null, b: null, t: 0, active: false, grade: 0, now: () => buildOf(true).wheels, build: () => buildOf(true) };
  function rider(old, own) {
    const grade = ROADS[set.road][1], body = createBody(street(set.road, grade, !old)), build = buildOf(own); body.setPreset(null, { build, lb: set.lb }); body.place(0, 0, 0, set.mph / 2.23694); body.s.stance = 1;
    if (old) { body.sim.setHardware(plain(build, set.lb)); body.sim.hw.wheel.onRough = 1; }
    const th = newThumb(); th.stance = 1; th.size(390, 844, 590, 1); return { body, th, pose: {}, log: [], slow: 0, shake: 0, mph: set.mph };
  }
  let owed = 0, held = null;
  R.reset = () => { R.grade = ROADS[set.road][1]; R.a = set.against === 'before' ? rider(true, true) : rider(false, false); R.b = rider(false, true); R.t = owed = 0; if (held) press(held.x, held.y); };
  const both = (f) => { f(R.a); f(R.b); }, press = (x, y) => both((q) => q.th.down(1, x, y, R.t * 1000));
  /** The thumb on the page, px from the middle of its pad. */
  R.down = (x, y) => { held = { x: 195 + x, y: 690 + y }; press(held.x, held.y); };
  R.move = (x, y) => { if (!held) return; held = { x: 195 + x, y: 690 + y }; both((q) => q.th.move(1, held.x, held.y, R.t * 1000)); };
  R.up = () => { if (!held) return; held = null; both((q) => q.th.up(1, R.t * 1000)); };
  /** Where the made-up thumb is at t s, px from the middle, or null: no thumb. */
  const thumbAt = (t) => { if (set.ride === 'carves') return [34 * Math.sin(2 * Math.PI * t / 2.4), 0]; if (set.ride !== 'slides') return null;
    const n = Math.floor(t / 4), q = (t % 4) * 1000, side = n % 2 ? -1 : 1, f = Math.min(1, Math.max(0, (q - 900) / 90)), o = q < 2100 ? f : f * Math.max(0, 1 - (q - 2100) / 200); return [side * (95 * o - 20 * Math.min(1, q / 300) * (1 - f)), 0]; };
  let drawn = false;
  function tick() {
    R.t += TICK; const ms = R.t * 1000, p = set.ride === 'steer' ? null : thumbAt(R.t);
    if (p) { both((q) => { if (!drawn || !q.on) { q.th.down(1, 195, 690, ms); q.on = true; } q.th.move(1, 195 + p[0], 690 + p[1], ms); }); drawn = true; } else drawn = false;
    both((q) => {
      const s = q.body.s, bs = q.body.sim.s; let i = { steer: 0, thr: 0, btn: 0 }; q.th.feel(s.air > 0, s.on); if (p || set.ride === 'steer') { const k = q.th.read(ms); i = { steer: k.steer, thr: k.thr, btn: k.btn, intent: q.th.intent(ms, bs.speed) }; }
      q.body.step(i, {}, () => {}); q.mean = (q.mean ?? bs.r) + (bs.r - (q.mean ?? bs.r)) * 0.12; const quick = (bs.r - q.mean) * DEG; q.log.push(quick); if (q.log.length > 240) q.log.shift();
      if (R.t > 0.7) { q.sum = (q.sum || 0) + quick * quick; q.n = (q.n || 0) + 1; q.shake = Math.sqrt(q.sum / q.n); } q.mph = bs.speed * 2.23694;
    });
  }
  R.step = (dt) => { if (!R.a) R.reset(); owed += Math.min(0.1, Math.max(0, dt)); while (owed >= TICK - 1e-9) { owed -= TICK; tick(); } if (set.ride === 'steer' && Math.min(R.a.mph, R.b.mph) < 2) R.reset(); };
  /** One of the two as render/entities.js draws him, at the place the page gives him. */
  R.draw = (q, id, z, colors) => { const s = q.body.s, own = q.pose.ownBody, style = q.pose.ownStyle; Object.assign(q.pose, s); q.pose.ownBody = own; q.pose.ownStyle = style; if (q.pose.figure) dress(q.pose, null); return Object.assign(q.pose, colors, { id, x: 0, z, y: s.y + s.x * R.grade }); };
  return R;
}
