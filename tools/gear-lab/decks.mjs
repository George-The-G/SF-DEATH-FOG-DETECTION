/* Decks to try the deck model on, and what is said of decks, as questions to it. Sizes in the page's units: length, width, wb in inches, the rest in mm.
   [MEASURED] what a maker prints. How each is built inside is a layup of deck.mjs [GUESS: makers name the materials, not the plies' thickness]. */
import { freshBuild } from '../../site/v3/game/skater/workshop.js';
import { LAYUPS, strip as cut, STRIPS } from './deck.mjs';
const SHOP = 'https://longboardsusa.com/products/';
export const DECKS = {
  usual: { name: 'A 34 in race deck', shape: 'none', length: 34, width: 9.25, wb: 21, stiff: 70, concave: 12 },
  none: { ...freshBuild('none'), name: 'The page\'s start, no kick' },
  single: { ...freshBuild('single'), name: 'The page\'s start, single kick' },
  double: { ...freshBuild('double'), name: 'The page\'s start, double kick' },
  genome: { name: 'Seismic Genome 34 in', shape: 'none', length: 34, width: 9.25, wb: 25.5, layup: 'race', concave: 16.2, rocker: 6.3, flush: 5, mount: [2, 0], weighs: 2.0, source: 'https://seismicskate.com/?p=10181' },
  simplex: { name: 'Rocket Simplex 30.7 in', shape: 'none', length: 30.7, width: 8.85, wb: 20, layup: 'race', concave: 9, rocker: 4, weighs: 1.2, source: `${SHOP}rocket-simplex-downhill-freeride-30-longboard-deck` },
  schenk: { name: 'Rocket Domination Schenk 35.8 in', shape: 'none', length: 35.82, width: 9.84, wb: 23.6, layup: 'race', concave: 15, micro: 10, source: `${SHOP}rocket-domination-schenk-pro-35-82-downhill-freeride-longboard-deck` },
  hades: { name: 'Rocket Mini Hades 31.1 in', shape: 'none', length: 31.1, width: 9, wb: 22.6, layup: 'race', concave: 14, rocker: 15, source: `${SHOP}rocket-mini-hades-31-1-downhill-freeride-longboard-deck` },
  maple: { name: 'Plain 7-ply maple, sizes of `usual`', shape: 'none', length: 34, width: 9.25, wb: 21, layup: 'maple7', concave: 12 },
  carver: { name: 'Loaded Vanguard 38 in, its layup guessed', shape: 'none', length: 38, width: 8.5, wb: 31.5, layup: 'flexy', concave: 5, rocker: -15, weighs: [1.2, 1.7], source: 'https://www.loadedboards.com/products/vanguard-longboard-deck' },
};
const like = (o) => ({ ...DECKS.usual, ...o }), both = (s) => s.feet[0], tail = (s) => s.feet[1];
/* s(build): stance() of it. from: who says so. Nothing in the model was fitted to any of these. */
export const SAID = [
  { says: 'A deck that sinks under you makes both trucks steeper: it turns more when loaded', from: 'riders', ask: (s) => { const q = s(DECKS.carver); return q.steeper.every((v, k) => v - q.base[k] > 1); } },
  { says: 'Concave makes a deck stiffer', from: 'makers', ask: (s) => s(like({ concave: 18 })).sink[0] < 0.75 * s(like({ concave: 6 })).sink[0] },
  { says: 'Carbon cloth at 45 degrees holds against twist far more than against bending', from: 'makers', ask: (s) => { const a = s(DECKS.maple), b = s({ ...DECKS.maple, layup: 'race' }); return b.torsion / a.torsion > 3 * (a.sink[0] / b.sink[0]); } },
  { says: 'Concave locks the feet in: pressing on a rail and pushing that way holds more than on a flat deck', from: 'riders', ask: (s) => { const a = s(like({ concave: 0 })), b = s(like({ concave: 14 })); return [0, 1].every((k) => b.feet[k].toeward > 1.05 * a.feet[k].toeward); } },
  { says: 'A W holds the feet better than an even curve', from: 'makers', ask: (s) => [0, 1].every((k) => s(like({ contour: 'w' })).feet[k].flat > 1.01 * s(like({})).feet[k].flat) },
  { says: 'A tub holds the feet better than an even curve', from: 'makers', ask: (s) => [0, 1].every((k) => s(like({ contour: 'tub' })).feet[k].flat > 1.01 * s(like({})).feet[k].flat) },
  { says: 'A micro drop gives the back foot something to push back against', from: 'makers', ask: (s) => tail(s(like({ micro: 10 }))).behind > 1.1 * tail(s(like({}))).behind },
  { says: 'A lower deck, by drop or flush mount, brings the feet closer to the axles by about that much', from: 'geometry', ask: (s) => Math.abs(s(like({})).heights[0] - s(like({ flush: 5 })).heights[0] - 5) < 0.5 },
  { says: 'Its maple bends like the strips cut from used decks, within a quarter', from: 'measured', ask: () => { const m = cut(LAYUPS.maple7.plies()); return ['flat', 'edge'].every((k) => Math.abs(m[k] / STRIPS[k] - 1) < 0.25); } },
  { says: 'Decks weigh what the scale says, within a fifth (Genome, Simplex, Vanguard)', from: 'measured', ask: (s) => ['genome', 'simplex', 'carver'].every((n) => { const [a, b] = [DECKS[n].weighs].flat().concat(DECKS[n].weighs).flat(), m = s(DECKS[n]).mass; return m > 0.8 * a && m < 1.2 * b; }) },
];
