/* Trucks to compare the model by, turned into the tuning page's fields (mm, degrees).
   [MEASURED] by Riot Manufacturing on real parts, in inches: https://riot-mfg.com/riot-truck-database/ , read 2026-12-29. Hanger: kp kingpin to pivot, len and dia of the pivot, off axle offset, rake (mm), gap between bushings, bias, hole across the kingpin hole, deep seat depth (mean of the two). Baseplate: to kingpin to the mouth of the pivot cavity, pa bushing face to pivot line, cav width of the cavity.
     What `to` and `pa` mean follows from Riot's own fit calculator: insertion = kp + len - to, both along the pivot line; room for the lower bushing = pa + bias - gap / 2, along the kingpin.
     The 7.4 printed as pa of the ZM-1 55 is read as 0.74.
   [GUESS] Height. Riot doesn't measure where the pivot line lies above the deck. The live game takes `pa` as a height and `to` as a length along the kingpin, which they are not; the same is done here (bpa, kpb) so that heights agree with the game until a truck is measured. They come out near 60 mm.
   [GUESS] kpo (bolts to kingpin), cupDuro of stock cups, nut, which bushings are in. Seat depth of the Paris: Riot gives a chamfer and 0; 1 mm is taken, since a chamfer centers. Every pivot is taken as a round-ended pin. */
const IN = 25.4, side = (duro, shape = 'barrel', washer = 'large_flat', dia = 24, high = 14) => ({ duro, shape, washer, dia, high, reb: 65 });
const riot = (name, angle, hanger, h, b, more) => ({ name, angle, hanger, rake: h.rake, offset: h.off * IN, gap: h.gap * IN, bias: h.bias * IN, piv: (h.kp + h.len) * IN, kpb: b.to * IN, bpa: b.pa * IN, kpo: 26, nut: 8, ...(h.hole && { hole: h.hole * IN, cupDia: b.cav * IN, cupWall: (b.cav - h.dia) / 2 * IN, cupDepth: (h.kp + h.len - b.to) * IN, cupDuro: 92 }), seat: h.deep ? 'cb' : 'flat', seatDepth: (h.deep ?? 0) * IN, bs: side(87), rs: side(85, 'barrel', 'small_flat'), ...more });
const zm = { kp: 0.913, gap: 0.405, bias: 0 }, zmMore = { pivot: 'ball', guide: 'ball' };
export const TRUCKS = {
  caliber44: riot('Caliber II, 44 degrees, 168 mm', 44, 168, { kp: 1.52, len: 0.53, dia: 0.502, off: 0.712, rake: 0, gap: 0.195, bias: -0.03, hole: 0.695, deep: 0.0625 }, { to: 1.562, pa: 0.725, cav: 0.7 }),
  caliber3: riot('Caliber III raked, 44 degrees, 156 mm', 44, 156, { kp: 1.513, len: 0.55, dia: 0.503, off: 0.655, rake: 4.9, gap: 0.195, bias: -0.025, hole: 0.665, deep: 0.06 }, { to: 1.576, pa: 0.835, cav: 0.7 }),
  paris50: riot('Paris V3, 50 degrees, 165 mm', 50, 165, { kp: 1.557, len: 0.535, dia: 0.495, off: 0.719, rake: 3.4, gap: 0.15, bias: -0.02, hole: 0.55 }, { to: 1.6, pa: 0.755, cav: 0.7 }, { seat: 'chamfer', seatDepth: 1, bs: side(85), rs: side(82, 'cone', 'small_flat') }),
  bear50: riot('Bear Grizzly Gen 6, 50 degrees, 130 mm', 50, 130.5, { kp: 1.409, len: 0.535, dia: 0.51, off: 0.841, rake: 3.76, gap: 0.148, bias: 0, hole: 0.664, deep: 0.1 }, { to: 1.463, pa: 0.703, cav: 0.68 }, { seat: 'chamfer' }),
  zm55: riot('Rogue ZM-1 front, 55 degrees, 99 mm', 55, 98.6, { ...zm, len: 0.41, off: 0.577, rake: 12 }, { to: 0.986, pa: 0.74 }, { ...zmMore, bs: side(78, 'barrel', 'small_flat', 24, 17), rs: side(78, 'cone', 'small_flat', 24, 17) }),
  zm20: riot('Rogue ZM-1 rear, 20 degrees, 99 mm', 20, 98.5, { ...zm, len: 0.42, off: -0.075, rake: 0.471 }, { to: 0.992, pa: 0.783 }, { ...zmMore, riser: 2.7, bs: side(97, 'barrel', 'small_flat', 24, 17), rs: side(93, 'barrel', 'large_cup', 24, 17) }), // [GUESS] 8.5 mm of riser, as on the race board in the live game
};
/** What the model must do. Two are geometry. The rest say that the model isn't broken, not that its sizes are right: harder is stiffer because stiffness was put in. ask(get, TRUCKS, withField): get(spec, options) is a truck's summary. */
const by = (get, T, set, field, lo, hi, of = 'caliber44') => [get(set(T[of], field, lo)), get(set(T[of], field, hi))];
export const CLAIMS = [
  { from: 'geometry', says: 'On bearings, with very soft bushings and almost no load, the turn for a lean is that of a perfect axis, within 2 percent', ask: (get, T) => [T.zm55, T.zm20, { ...T.caliber44, pivot: 'ball', guide: 'ball' }].every((q) => { const s = get({ ...q, bias: 0, nut: 0, bs: { ...q.bs, duro: 40 }, rs: { ...q.rs, duro: 40 } }, { load: 0.3 }); return Math.abs(s.turn / s.ideal - 1) < 0.02; }) },
  { from: 'geometry', says: 'Rake does not change the turn for a lean when nothing gives, and it changes the height', ask: (get, T, set) => { const [a, b] = [0, 12].map((v) => get(set(T.caliber44, 'rake', v), { load: 20 })); return Math.abs(a.turn / b.turn - 1) < 0.03 && b.height - a.height > 7; } },
  { from: 'maker', says: 'A steeper baseplate turns more for the same lean, and takes more effort for each degree of lean', ask: (get, T, set) => { const [a, b] = by(get, T, set, 'angle', 40, 50); return b.turn > 1.2 * a.turn && b.spring > a.spring; } },
  { from: 'maker', says: 'A harder pivot cup makes steering more accurate (Riot)', ask: (get, T, set) => { const [a, b] = by(get, T, set, 'cupDuro', 78, 97); return b.play < a.play && Math.abs(b.give) < Math.abs(a.give); } },
  { from: 'maker', says: 'A worn cup gives the truck play', ask: (get, T, set) => { const [a, b] = by(get, T, set, 'cupPlay', 0, 0.5); return b.play > 1.2 * a.play; } },
  { from: 'rider', says: 'Precision trucks on bearings have far less play than cast ones', ask: (get, T) => get(T.zm55).play < 0.2 * get(T.paris50).play },
  { from: 'rider', says: 'A riser puts off wheel bite', ask: (get, T, set) => { const [a, b] = by(get, T, set, 'riser', 0, 3); return b.bite > a.bite + 1; } },
  { from: 'rider', says: 'Bigger wheels bite sooner', ask: (get, T, set) => { const [a, b] = by(get, T, set, 'deck.wheelDia', 65, 80); return b.bite < a.bite - 1; } },
  { from: 'rider', says: 'Tightening the nut stiffens the truck', ask: (get, T, set) => { const [a, b] = by(get, T, set, 'nut', 0, 16); return b.spring > a.spring && b.hold10 > a.hold10; } },
  { from: 'rider', says: 'Harder bushings resist lean more', ask: (get, T, set) => { const [a, b] = by(get, T, set, 'bs.duro', 78, 95); return b.spring > a.spring; } },
  { from: 'rider', says: 'Deeper seats feel tighter: less play', ask: (get, T, set) => { const [a, b] = by(get, T, set, 'seatDepth', 0.5, 4); return b.play < a.play; } },
];
