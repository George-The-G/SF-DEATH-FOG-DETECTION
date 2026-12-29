/* What the bushing model is checked against: textbook answers, a maker's load figures, and how makers and riders rank bushings and washers. None of it sets a number in the model. */
import { ring, solid, floor } from './solid.mjs';
import { youngOf } from './urethane.mjs';
const { PI, log } = Math;

/** A truck to compare things on: both bushings barrels between large flat washers, nut half a turn past finger tight. */
export const USUAL = { gap: 8, seat: 'cb', seatDepth: 2, nut: 4, bs: { duro: 87, shape: 'barrel', dia: 25.4, high: 15, reb: 75, washer: 'large_flat', cupH: 4, wall: 12 }, rs: { duro: 87, shape: 'barrel', dia: 25.4, high: 15, reb: 75, washer: 'large_flat', cupH: 4, wall: 12 } };
/** Bushings George knows, with what makers print [MEASURED]; rebound is a guess everywhere. */
export const BUSHINGS = {
  hardcore: { name: 'Powell Peralta Hardcore barrel, with its hard insert', shape: 'barrel', dia: 25.4, high: 15.5, insert: true, reb: 75, duros: [85, 88, 90, 93, 95, 97], source: 'https://vandemlongboardshop.co.uk/products/powell-peralta-bushings-hardcore-barrel (height, hardnesses); diameter a guess' },
  seismic: { name: 'Seismic Defcon barrel', shape: 'barrel', dia: 25.4, high: 15, reb: 88, duros: [73, 77, 81, 84, 87, 90, 93, 97], source: 'https://seismicskate.com/?p=10837 (all sizes; also 16.5 and 19 mm high)' },
  venom_hpf: { name: 'Venom HPF barrel', shape: 'barrel', dia: 25.4, high: 15, reb: 78, duros: [78, 81, 85, 87, 90, 93, 97], source: 'https://stokedrideshop.com/products/venom-bushings (hardnesses); sizes a guess' },
  venom_shr: { name: 'Venom SHR barrel', shape: 'barrel', dia: 25.4, high: 15, reb: 88, duros: [80, 83, 86, 88, 91, 94, 98], source: 'the same page (hardnesses); sizes a guess' },
};

const glued = (R, H, pose) => solid(ring({ H, outer: () => R, inner: 0.3, fillet: 0, nr: 5, nz: 8, nc: 8 }), { glued: true, parts: [], mooney: 0 }).go(pose);
export const KNOWN = [
  ...[[10, 10], [10, 5]].map(([R, H]) => { const S = R / 2 / H; return { says: `stiffness of a disc stuck to two plates, shape factor ${S} (Gent, Lindley)`, run: () => ({ got: glued(R, H, { squeeze: 0.005 * H, shift: 0, tilt: 0 }).Fz / (PI * R * R) / 0.005, want: 1 + 2 * S * S }) }; }),
  { says: 'the same disc tilted, shape factor 1 (Gent, Meinecke)', run: () => ({ got: (-glued(10, 5, { squeeze: 0, shift: -0.0125, tilt: 0.005 }).M * 5) / ((PI * 1e4) / 4) / 0.005, want: 1 + 2 / 3 }) },
  { says: 'a ring squeezed by a fifth between slippery plates, over E area', run: () => { const s = solid(ring({ H: 15, outer: () => 12.7, inner: 4.95, fillet: 0 }), { parts: [{ surface: floor(30), seat: false }, { surface: floor(30), seat: true }], mu: 0, mooney: 0 }), l = 0.8; return { got: s.go({ squeeze: 3, shift: 0, tilt: 0 }).Fz / (PI * (12.7 ** 2 - 4.95 ** 2)), want: (1 / l ** 2 - l) / 3 }; } },
];
const pad = (D, H, share, glue) => solid(ring({ H, outer: () => D / 2, inner: 0.03, fillet: 0, nr: 6, nz: 6 }), glue ? { glued: true, parts: [] } : { parts: [{ surface: floor(300), seat: false }, { surface: floor(300), seat: true }] }).go({ squeeze: share * H, shift: 0, tilt: 0 }, { biggest: 0.03 * H }).Fz / (PI * D * D / 4);
/** Load figures of Gallagher Corp., https://gallaghercorp.com/?p=135; square pads, here as round ones of the same shape factor. */
export const PADS = [['90A pad, shape factor 2, squeezed 17 %', 90, 8, 1, 0.17, 2000], ['95A pad, shape factor 0.5, squeezed 13 %', 95, 4, 2, 0.13, 700]].map(([says, duro, D, H, share, psi]) => ({ says, psi, run: () => { const E = youngOf(duro) / 6895; return { free: E * pad(D, H, share, false), glued: E * pad(D, H, share, true) }; } }));

/* m(truck changes, changes to both bushings)(degrees) is the moment that rights the hanger there */
const pct = (a, b) => `${(100 * (a / b - 1)).toFixed(0)} %`, stiffer = (x, y, deg) => ({ ok: x(deg) > 1.02 * y(deg), how: `${pct(x(deg), y(deg))} at ${deg} degrees` });
/** Points of durometer that change the stiffness by a factor, around 87A. */
const points = (k) => log(k) / log(youngOf(88) / youngOf(86)) * 2;
export const REPORTS = [
  { says: 'A barrel holds more than a cone', from: 'Riptide guide, eridehero, motionboardshop', ask: (m) => stiffer(m(), m({}, { shape: 'cone' }), 10) },
  { says: 'A fat cone holds more than a cone', from: 'Riptide guide', ask: (m) => stiffer(m({}, { shape: 'fatcone' }), m({}, { shape: 'cone' }), 10) },
  { says: 'A fat cone holds more than a barrel', from: 'Riptide guide', ask: (m) => stiffer(m({}, { shape: 'fatcone' }), m(), 10) },
  { says: 'A chubby holds more than a fat cone and a barrel', from: 'Riptide guide', ask: (m) => { const c = m({}, { shape: 'chubby' }); return { ok: c(10) > 1.02 * m()(10) && c(10) > m({}, { shape: 'fatcone' })(10), how: `${pct(c(10), m()(10))} on the barrel at 10 degrees` }; } },
  { says: 'A tall barrel holds more than a usual one', from: 'Riptide guide', ask: (m) => stiffer(m({}, { high: 19 }), m(), 10) },
  { says: 'A stepped bushing holds more than a barrel', from: 'eridehero, motionboardshop', ask: (m) => stiffer(m({}, { shape: 'eliminator' }), m(), 10) },
  { says: 'A cupped washer holds more than a flat one', from: 'motionboardshop, vandem, Riptide guide', ask: (m) => stiffer(m({}, { washer: 'large_cup' }), m(), 15) },
  { says: 'A cup holds more the further you lean ("more restriction late in the turn")', from: 'vandem', ask: (m) => { const c = m({}, { washer: 'large_cup' }), a = c(5) / m()(5), b = c(15) / m()(15); return { ok: b > a + 0.01, how: `${pct(a, 1)} at 5 degrees, ${pct(b, 1)} at 15` }; } },
  { says: 'The taller the cup, the more it holds', from: 'vandem: shallow cone cups against deep barrel cups', ask: (m) => stiffer(m({}, { washer: 'large_cup', cupH: 7 }), m({}, { washer: 'large_cup', cupH: 2 }), 15) },
  { says: 'A small flat washer holds less than a large one', from: 'Riptide guide', ask: (m) => stiffer(m(), m({}, { washer: 'small_flat' }), 10) },
  { says: 'A moderate seat feels like bushings about 2 points harder than no seat, a very deep one like 4', from: 'heelside.net', ask: (m) => { const none = m({ seat: 'flat' })(10), a = points(m({ seatDepth: 2 })(10) / none), b = points(m({ seatDepth: 5 })(10) / none); return { ok: a > 0.5 && a < 4 && b > 2 && b < 8 && b > a, how: `${a.toFixed(1)} points at 2 mm deep, ${b.toFixed(1)} at 5 mm` }; } },
  { says: 'A tighter nut firms up the middle more than the end of the lean', from: 'riders in general', ask: (m) => { const a = m({ nut: 8 })(2) / m({ nut: 0 })(2), b = m({ nut: 8 })(20) / m({ nut: 0 })(20); return { ok: a > 1.05 && a > b, how: `${pct(a, 1)} at 2 degrees, ${pct(b, 1)} at 20, one turn` }; } },
  { says: 'A hard insert firms up the middle ("better return to center, less slop")', from: 'maker of the Hardcore bushings', ask: (m) => stiffer(m({}, { insert: true }), m(), 2) },
];
