/* A made-up thumb on the glass, through the game itself (ui/hand.js and skater/player2.js), down an even hill. What a player would see, not what he practises. */
import { createBody } from '../../site/v3/game/skater/player2.js';
import { newThumb } from '../../site/v3/game/ui/hand.js';
import { createThumb } from '../../site/v3/game/ui/thumb.js';
import { WEIGHTS } from '../../site/v3/game/skater/slide_weights.js';
import { freshBuild } from '../../site/v3/game/skater/workshop.js';
import { rng, reserve } from './practice.mjs';

const DEG = 180 / Math.PI, MS = 1000 / 60, BOARDS = ['ryan_zm1', 'freeride', 'cruiser'];
const hill = (g) => { const ny = 1 / Math.sqrt(1 + g * g); return { minute: 0, surface(x, z, a, b, o) { o.y = -x * g; o.nx = g * ny; o.ny = ny; o.nz = 0; o.wet = 0; o.onRoad = true; o.edge = 0; o.node = 0; return o; },
  collide(x, z, r, o) { o.x = x; o.z = z; o.nx = o.nz = o.hits = 0; o.wedged = false; return o; }, nearestRoad: (x, z) => ({ x, z: 0, tx: 1, tz: 0, edge: 0 }) }; };
/** Every ride after this has these weights, here only: the game's file stays as it is. */
export function wear(weights) { WEIGHTS.length = weights.length; for (let i = 0; i < weights.length; i++) WEIGHTS[i] = weights[i]; }

/** 'linked': four slides side to side. 'low': one slide with the hand down, half of them in switch. Would he have fallen, did the board pass 95 degrees, how many of the slides came. */
export function thumbRide(seed, mode) {
  const r = rng(seed * 4241 + 7), R = (a, b) => a + (b - a) * r(), b = createBody(hill(R(0.03, 0.12)), 'skater'), board = BOARDS[seed % 3], switched = mode === 'low' && Math.floor(seed / 3) % 2 > 0;
  b.setPreset(board); b.s.skill = R(0.2, 1); b.s.strength = R(0.7, 1.3); b.place(0, 0, 0, R(8, 20)); if (switched) { b.sim.s.psi = Math.PI; b.sim.s.fakie = true; }
  const th = newThumb(); th.size(390, 844, 590, 1); th.stance = 1; let d = r() < 0.5 ? 1 : -1, t = 300; const y = 700 - (mode === 'low' ? R(60, 95) : R(-110, 90)), moves = [[100, -d * 20, 200]]; // ms, px to the side, ms it takes
  for (let i = 0; i < (mode === 'linked' ? 4 : 1); i++) { moves.push([t += R(200, 500), d * R(75, 125), R(60, 130)]); t += R(400, 1100); d = -d; }
  const came = moves.slice(1).map(() => 0); let lost = 0, fell = false, past = false, up = false; th.down(1, 195, y, 0);
  for (let T = MS; T < t + 2800; T += MS) {
    if (T < t + 300) { let dx = 0; for (const [a, to, ms] of moves) dx += (to - dx) * Math.min(1, Math.max(0, (T - a) / ms)); th.move(1, 195 + dx, y, T); } else if (!up) { th.up(1, T); up = true; }
    th.feel(b.s.air > 0, b.s.on); const i = th.read(T); b.step({ steer: i.steer, thr: i.thr, btn: i.btn, intent: { ...th.intent(T, b.s.speed) } }, {});
    const s = b.sim.s, w = b.sim.bio.s, a = s.slide * DEG; if (Math.abs(a) > 95) past = true;
    let now = -1; for (let k = 1; k < moves.length; k++) if (T >= moves[k][0]) now = k; if (now > 0 && a * Math.sign(moves[now][1]) > 20) came[now - 1] = 1;
    lost = Math.max(Math.abs(w.tipLat), Math.abs(w.tipLon)) > 1 && s.speed > 0.1 ? lost + 1 : 0; if (lost > 12) fell = true; // falls are off in the game: this is where nothing he could do would bring him back
  }
  return { fell, past, came: came.reduce((p, q) => p + q, 0) / came.length, split: switched && board === 'ryan_zm1' }; // switch on split trucks is not trained for and counted apart
}

/** The same as something to practise on (mix 'thumb' in train.mjs): one to four slides side to side with the thumb as a player has it, half on a board of his own, a third with a hand on the board, and what it cost him. What was practised with a plain
    made-up intent alone (practice.mjs) made him lose more slides here, most as the board came back under him at speed (2027-01-02). */
export function thumbPractice(seed, weights) {
  wear(weights); const r = rng(seed * 5869 + 41), R = (a, b) => a + (b - a) * r(), b = createBody(hill(R(0.03, 0.12)), 'skater'), own = r() < 0.5, k = Math.floor(r() * 3), hold = r() < 0.33 ? Math.floor(r() * 5) : -1;
  b.setPreset(...(own ? [null, { build: freshBuild(['none', 'single', 'double'][k]), lb: R(130, 230) }] : [BOARDS[k]])); b.s.skill = R(0.2, 1); b.s.strength = R(0.7, 1.3); b.place(0, 0, 0, R(8, 21)); if (r() < 0.25 && (own || k)) { b.sim.s.psi = Math.PI; b.sim.s.fakie = true; }
  const th = newThumb(); th.size(390, 844, 590, 1); th.stance = b.s.stance = r() < 0.5 ? 1 : -1; th.follow = true; let d = r() < 0.5 ? 1 : -1, t = 300; const y = 700 - R(-110, 95), moves = [[100, -d * 20, 200]], n = 1 + Math.floor(r() * 4);
  for (let i = 0; i < n; i++) { moves.push([t += R(200, 500), d * R(75, 125), R(60, 130)]); t += R(400, 1100); d = -d; }
  const came = moves.slice(1).map(() => 0); let cost = 0, lost = 0, fell = false, up = false, ticks = 0; th.down(1, 195, y, 0);
  for (let T = MS; T < t + 1900; T += MS) {
    ticks++; if (T < t + 300) { let dx = 0; for (const [a, to, ms] of moves) dx += (to - dx) * Math.min(1, Math.max(0, (T - a) / ms)); th.move(1, 195 + dx, y, T); } else if (!up) { th.up(1, T); up = true; }
    th.feel(b.s.air > 0, b.s.on, b.sim.s.round || 0, b.sim.s.slide || 0); const i = th.read(T), grabs = hold >= 0 && T > 620 && T < t + 300; b.step({ steer: i.steer, thr: i.thr, btn: i.btn | (grabs ? 128 | (hold === 4 ? 8 : hold) : 0), intent: th.intent(T, b.s.speed) }, {});
    const s = b.sim.s, w = b.sim.bio.s, a = s.slide * DEG; if (s.speed > 4) cost += 3 * reserve(w); lost = Math.max(Math.abs(w.tipLat), Math.abs(w.tipLon)) > 1 && s.speed > 4 ? lost + 1 : 0; if (lost > 6) cost += 8; if (lost > 12) fell = true; // a fall costs more than any number of close calls: fewer close calls had been bought with falls
    let now = -1; for (let q = 1; q < moves.length; q++) if (T >= moves[q][0]) now = q; if (now > 0) came[now - 1] = Math.max(came[now - 1], a * Math.sign(moves[now][1]));
  }
  for (const c of came) cost += 60 * Math.min(1, Math.max(0, (32 - c) / 16)); // a firm swipe is meant as a slide
  return { cost: cost / (ticks / 100) / 5, fell };
}

/** Plain carves side to side, no slide asked for: is he past his balance for a moment, and does the board let go. 144 of them, by number. */
export const CARVES = 144;
export function carve(n) {
  const at = (list, every) => list[Math.floor(n / every) % list.length], px = at([60, 75, 90], 1), over = at([250, 350, 500], 3), board = at([null, ...BOARDS], 9), v = at([7, 9.8, 13, 17], 36), b = createBody(hill(0.06), 'skater');
  if (board) b.setPreset(board); b.s.skill = 0.55; b.place(0, 0, 0, v); const th = Object.assign(createThumb({ rise: true }), { letGo: true, steady: true, travel: 1 }); th.size(400, 753, 558, 1); th.down(1, 200, 690, 0); let lost = 0, slid = false;
  for (let t = MS; t < 4800; t += MS) {
    let dx = 0; for (const [a, to] of [[300, -px], [1500, px], [2700, -px], [3900, px]]) dx += (to - dx) * Math.min(1, Math.max(0, (t - a) / over));
    th.feel(false, b.s.state === 2); th.move(1, 200 + dx, 690, t); const i = th.read(t); b.step({ steer: i.steer, thr: i.thr, btn: i.btn, intent: th.intent(t, b.s.speed) }, {});
    const m = b.sim.bio.s; if (Math.max(Math.abs(m.tipLat), Math.abs(m.tipLon)) > 0.93) lost++; if (Math.abs(b.s.slide) * DEG > 17) slid = true;
  }
  return { lost: lost > 0, slid };
}
