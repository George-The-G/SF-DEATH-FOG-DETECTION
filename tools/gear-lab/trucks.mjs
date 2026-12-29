/* Trucks to compare the model by, in the tuning page's fields (mm, degrees).
   [MEASURED] angle, hanger, rake, offset, kpb, bpa, gap, piv: from Riot's truck database, as the live game's ready-made boards carry them (site/v3/game/skater/hardware.js).
   [MEASURED] cupDia, cupWall, cupDepth of the Caliber and Paris: pivot cups by calliper, https://stokedrideshop.com/blogs/other/the-ultimate-guide-to-pivot-cups (from there: Caliber II 12.8 / 18 / 16.3 inside, outside, depth; Paris 12.8 / 18.3 / 15.2).
   [GUESS] kpo (bolts to kingpin), seatDepth, cupDuro of stock cups, nut, and which bushings are in. */
const side = (duro, shape = 'barrel', washer = 'large_flat', dia = 24, high = 14) => ({ duro, shape, washer, dia, high, reb: 65 });
export const TRUCKS = {
  caliber44: { name: 'Caliber II style, 44 degrees, 165 mm', angle: 44, hanger: 165, rake: 3.4, offset: 17.5, kpb: 39.6, bpa: 19.6, gap: 4.95, piv: 39.4, seat: 'chamfer', seatDepth: 2, kpo: 27, cupDia: 18, cupWall: 2.6, cupDepth: 16.3, cupDuro: 92, nut: 1, bs: side(87), rs: side(85, 'barrel', 'small_flat') },
  paris50: { name: 'Paris V3 style, 50 degrees, 165 mm', angle: 50, hanger: 165, rake: 3.4, offset: 18.3, kpb: 40.6, bpa: 19.2, gap: 3.8, piv: 39.5, seat: 'chamfer', seatDepth: 2, kpo: 27, cupDia: 18.3, cupWall: 2.75, cupDepth: 15.2, cupDuro: 90, nut: 1, bs: side(85), rs: side(82, 'cone', 'small_flat') },
  zm55: { name: 'Rogue ZM-1 front, 55 degrees, 100 mm', angle: 55, hanger: 100, rake: 12, offset: 14.7, kpb: 25, bpa: 18.8, gap: 10.3, piv: 23.2, pivot: 'ball', guide: 'ball', seat: 'flat', kpo: 26, nut: 1, bs: side(78, 'barrel', 'small_flat', 24, 17), rs: side(78, 'cone', 'small_flat', 24, 17) },
  zm20: { name: 'Rogue ZM-1 rear, 20 degrees, 110 mm', angle: 20, hanger: 110, rake: 0.5, offset: -1.9, kpb: 25.2, bpa: 19.9, gap: 10.3, piv: 23.2, pivot: 'ball', guide: 'ball', seat: 'flat', kpo: 26, nut: 1, bs: side(97, 'barrel', 'small_flat', 24, 17), rs: side(93, 'barrel', 'large_cup', 24, 17) },
};
/** What the model must do. ask(get, TRUCKS, withField): get(spec, options) is a truck's summary. */
const by = (get, T, set, field, lo, hi, of = 'caliber44') => [get(set(T[of], field, lo)), get(set(T[of], field, hi))];
export const CLAIMS = [
  { from: 'geometry', says: 'On bearings, with very soft bushings and almost no load, the turn for a lean is that of a perfect axis, within 2 percent', ask: (get, T) => [T.zm55, T.zm20, { ...T.caliber44, pivot: 'ball', guide: 'ball' }].every((q) => { const s = get({ ...q, nut: 0, bs: { ...q.bs, duro: 40 }, rs: { ...q.rs, duro: 40 } }, { load: 1 }); return Math.abs(s.turn / s.ideal - 1) < 0.02; }) },
  { from: 'geometry', says: 'Rake does not change the turn for a lean when nothing gives, and it changes the height', ask: (get, T, set) => { const [a, b] = [0, 12].map((v) => get(set(T.caliber44, 'rake', v), { load: 20 })); return Math.abs(a.turn / b.turn - 1) < 0.03 && b.height - a.height > 7; } },
  { from: 'maker', says: 'A steeper baseplate turns more for the same lean, and takes more effort for each degree of lean', ask: (get, T, set) => { const [a, b] = by(get, T, set, 'angle', 40, 50); return b.turn > 1.2 * a.turn && b.spring > a.spring; } },
  { from: 'maker', says: 'A harder pivot cup makes steering more accurate (Riot)', ask: (get, T, set) => { const [a, b] = by(get, T, set, 'cupDuro', 78, 97); return b.play < a.play && Math.abs(b.give) < Math.abs(a.give); } },
  { from: 'maker', says: 'A worn cup gives the truck play', ask: (get, T, set) => { const [a, b] = by(get, T, set, 'cupPlay', 0, 0.5); return b.play > 1.2 * a.play; } },
  { from: 'rider', says: 'Precision trucks on bearings have far less play than cast ones', ask: (get, T) => get(T.zm55).play < 0.2 * get(T.paris50).play },
  { from: 'rider', says: 'A riser puts off wheel bite', ask: (get, T, set) => { const [a, b] = by(get, T, set, 'riser', 0, 3); return b.bite > a.bite + 1; } },
  { from: 'rider', says: 'Bigger wheels bite sooner', ask: (get, T, set) => { const [a, b] = by(get, T, set, 'deck.wheelDia', 65, 80); return b.bite < a.bite - 1; } },
  { from: 'rider', says: 'Tightening the nut stiffens the truck', ask: (get, T, set) => { const [a, b] = by(get, T, set, 'nut', 0, 3); return b.spring > a.spring && b.hold10 > a.hold10; } },
  { from: 'rider', says: 'Harder bushings resist lean more', ask: (get, T, set) => { const [a, b] = by(get, T, set, 'bs.duro', 78, 95); return b.spring > a.spring; } },
  { from: 'rider', says: 'Deeper seats feel tighter: less play', ask: (get, T, set) => { const [a, b] = by(get, T, set, 'seatDepth', 0.5, 4); return b.play < a.play; } },
];
