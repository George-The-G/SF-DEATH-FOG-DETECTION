/* A skateboard as its owner knows it: deck, trucks, bushings, wheels, each part in the units it is sold in. No DOM, deterministic.
     build = freshBuild('none')      a board to start from, by the shape of its deck
     specOf(build, lb)               the same board as skater/hardware.js mounts it and board_sim.js rides it; the rider's weight goes in here, because it is what the bushings carry
     pack(build) / unpack(numbers)   for a saved ride
     facts(build, lb)                what came of it: axle to axle, heights, the turn for a lean
   Two of a truck's lengths, `kpb` and `bpa`, are read as heights here. Riot's truck database (https://riot-mfg.com/riot-truck-database/) measures its numbers of that name along other lines, so a truck from there can't be typed in for these; nobody has measured ride heights (tools/gear-lab/TRUCK.md). The trucks are plain reverse kingpin ones, on one pivot: the turn follows from the lean by tan(steer) = sin(lean) tan(angle), and from nothing else.
   A build made here is an ordinary HardwareSpec to everything else, tools included. */
import { pow, clamp, sin, cos, tan, PI } from '../core/dmath.js';
import { mountBoard, truckSteer, PRESETS, BUSHING_D, gives, GIVES } from './hardware.js';
import { usualLine } from './deck_line.js';
import { deckShape, twistOf } from './deck_ride.js';
import { sectionOf, profileOf, kindOf, deepest } from './wheel_wear.js';
import { STRIPS } from './lip_load.js';

export const EIGHTH = 3.175; // mm, an eighth of an inch: risers
const IN = 0.0254, MM = 0.001, LB = 0.45359237;
export const STOCK_LB = 200, LIGHTEST = 60; // lb. There is no heaviest (George, 2026-12-29)

// @sec: what there is to set. [key, name, least, most, step, unit, say]. soon: drawn and kept, but no ride knows it yet, so it is not packed. When the simulation can tell what it does (tools/gear-test), wire it in specOf and take `soon` away
const num = (key, name, min, max, step, unit, say = '') => ({ key, name, min, max, step, unit, say }), pick = (key, name, list, say = '') => ({ key, name, list, say }), soon = (f, when) => ({ ...f, soon: true, ...(when && { when }) });
/** The ride came to know these after boards were already kept as numbers, so they are packed behind all others and older rides still load: first those of round 1, then 2, and so on, each in the order of the tables. A round that has reached beta is closed: what comes after it opens the next one. Round 1: the wheels' shape. Round 2: bushings one by one, cups, seats and pivots. Round 3: the deck's shape and the weights under it. */
const inch = (f) => ({ ...f, inches: true }); // kept in mm, said in inches, as bushings are sold (units.js has the rule for gear)
const late = (round, f, when) => ({ ...f, late: round, ...(when && { when }) });
export const DECK = [
  pick('shape', 'Shape', [['double', 'Double kick'], ['single', 'Single kick'], ['none', 'No kick']], 'Where the deck turns up: at both ends, only at the tail, or nowhere'),
  num('length', 'Length', 28, 42, 0.25, 'in', 'Nose and tail grow or shrink. The trucks stay where they are'), num('width', 'Width', 7.5, 10.5, 0.125, 'in', 'Across the deck, from rail to rail'),
  num('wb', 'Wheelbase', 15, 28, 0.125, 'in', 'Between the closest bolts of the two trucks. The deck keeps its length'),
  num('stiff', 'Stiffness', 0, 100, 5, '%', 'How little the deck twists between the trucks; 0 is plain maple'),
  late(4, num('flex', 'Flex', 0, 60, 1, 'mm', 'How far the middle goes down when 200 lb stands on it: 0 to 5 for downhill, 25 to 45 for a flexy cruiser')),
  late(3, num('concave', 'Concave', 0, 25, 0.5, 'mm', 'How far the rails stand above the middle')), late(3, pick('contour', 'Contour', [['radial', 'Radial'], ['tub', 'Tub'], ['w', 'W']], 'One even curve, a flat floor with steep rails, or a ridge along the middle')),
  late(3, num('rocker', 'Rocker', -15, 20, 0.5, 'mm', 'How deep the curve is at its lowest point. Below 0 it arches up: camber. The trucks sit on flat mounts, so their angle stays true')),
  late(3, num('rockAt', 'Lowest point', -14, 14, 0.25, 'way', 'Where the curve is deepest, from the middle between the trucks')), late(3, num('rockF', 'Reach to the nose', 2, 24, 0.25, 'in', 'From the lowest point ahead to where the curve ends. It may run on past the bolts')), late(3, num('rockR', 'Reach to the tail', 2, 24, 0.25, 'in', 'The same toward the tail. Make one side longer and the rocker is directional')),
  num('micro', 'Micro drop', 0, 15, 0.5, 'mm', 'A small step down from the trucks to where you stand'), late(3, num('dropLen', 'Drop length', 4, 26.5, 0.25, 'in', 'From one step to the other. The picture shows your feet, so it can be fitted to your stance')), late(3, num('dropAt', 'Drop place', -10, 10, 0.25, 'way', 'Its middle, from the middle between the trucks')), num('flush', 'Flush mount', 0, 8, 0.5, 'mm', 'How deep the baseplates sit in the wood'),
  num('footF', 'Front foot', -4, 10, 0.25, 'in', 'From the front truck\'s closest bolts back to the middle of your foot'), num('footR', 'Back foot', -4, 10, 0.25, 'in', 'From the back truck\'s closest bolts ahead to the middle of your foot'),
];
export const TRUCK = [
  num('angle', 'Baseplate angle', 10, 60, 1, '°', 'How steep the line is that the truck turns about. Steeper turns more for the same lean. Ride height stays. Wedges count too'),
  num('height', 'Ride height', 30, 85, 0.5, 'mm', 'Of the truck alone, from bolts to axle. Higher leans over more easily when you roll slowly. In a fast turn the road pushes a high board upright, so it wants more of your weight'),
  num('rake', 'Rake', -5, 15, 0.1, 'mm', 'How far the axle sits off the pivot line, toward the road. It does not change the turn for a lean'),
  num('hanger', 'Hanger width', 85, 190, 1, 'mm', 'The bar that carries the wheels, from end to end'),
  num('riser', 'Riser', 0, 4, 1, 'eighth', 'A pad between truck and deck. It lifts that end, like a taller truck'), // eighths of an inch
];
/* `height` above is what these add up to; moving it moves the baseplate's pivot */
export const MEASURES = [num('offset', 'Axle offset', -6, 22, 0.1, 'mm', 'From the middle of the bushings to the axle, along the pivot line'), num('kpb', 'Pivot axis to bushings', 20, 44, 0.1, 'mm', 'Along the kingpin, from the baseplate\'s pivot axis to the middle between the bushings'), num('bpa', 'Deck to pivot axis', 5, 45, 0.1, 'mm', 'From the face against the deck to that axis'), num('gap', 'Between bushings', 2, 14, 0.1, 'mm', 'How thick the hanger is where it sits between them'), pick('seat', 'Bushing seat', [['cb', 'Cup'], ['chamfer', 'Chamfer'], ['flat', 'Flat']], 'What the bushings rest in on the hanger'),
  num('kpo', 'Bolts to kingpin', -10, 45, 0.5, 'mm', 'Along the baseplate, from the closest bolts to where the kingpin meets it'), late(2, num('seatDepth', 'Seat depth', 0, 6, 0.5, 'mm', 'How deep the bushings sit in the hanger')),
  late(2, num('piv', 'Kingpin to pivot', 22, 60, 0.5, 'mm', 'Along the pivot line, from the bushings to the tip that sits in the pivot cup')), late(2, num('cupDepth', 'Pivot cup depth', 6, 16, 0.5, 'mm', 'How far that tip reaches into the cup')), late(2, num('cupDia', 'Pivot cup width', 14, 24, 0.5, 'mm', 'Across the urethane cup')), late(2, num('cupDuro', 'Pivot cup hardness', 75, 100, 1, 'A', 'Of the cup\'s urethane. A higher number is harder'))];
export const STACK = [num('nut', 'Kingpin nut', 0, 16, 1, 'turn', 'How far past finger tight. It squeezes the bushings before you lean on them'), pick('tall', 'Bushing height', [['standard', 'Standard'], ['tall', 'Tall']], 'How long both bushings are, along the kingpin')];
const cupped = (q) => q.washer.includes('cup');
export const BUSHING = [
  num('duro', 'Hardness', 70, 100, 1, 'A', 'Of the urethane. A higher number is harder'), pick('shape', 'Shape', [['cone', 'Cone'], ['barrel', 'Barrel'], ['fatcone', 'Fat cone'], ['chubby', 'Chubby'], ['eliminator', 'Stepped']], 'How the rubber is cut, as the picture shows it'),
  inch(num('dia', 'Diameter', 20, 28, 0.5, 'mm', 'How wide the rubber is')), num('reb', 'Rebound', 20, 95, 1, '%', 'How much of a squeeze the rubber gives back'), inch(late(2, num('high', 'Height', 10, 22, 0.5, 'mm', 'Along the kingpin, this bushing alone'))),
  pick('washer', 'Washer', [['small_flat', 'Small flat'], ['large_flat', 'Large flat'], ['cup', 'Cup'], ['large_cup', 'Large cup']], 'The metal plate at its end. A cup holds the edge of the bushing in'),
  late(2, num('cupH', 'Cup height', 1, 8, 0.5, 'mm', 'How far the washer\'s wall reaches over the bushing'), cupped), late(2, num('wall', 'Cup wall angle', 0, 45, 1, '°', 'How far the wall leans out: 0 stands straight up'), cupped),
];
/** Cores to start from (mm): [id, name, size, width, surface, middle]. The big ones have the sizes a maker prints for race and freeride wheels (tools/gear-lab/core_shapes.mjs); forms are drawn from what such cores look like. On top of each at least LEAST_RING of urethane. */
export const CORES = [['small', 'Small', 34, 28, 'flat', 'closed'], ['square', 'Freestyle', 37, 37, 'flat', 'closed'], ['race', 'Race', 46, 44, 'valley', 'closed'], ['wide', 'Wide race', 53, 46, 'valley', 'closed'], ['open', 'Big spoked', 57, 37, 'flat', 'spokes8']], LEAST_RING = 8, SPOKES_FROM = 38;
export const WHEELS = [
  num('dia', 'Diameter', 58, 85, 0.5, 'mm', 'How tall the wheel is'), num('patch', 'Contact patch', 28, 75, 1, 'mm', 'How wide the part is that touches the road'), num('duro', 'Hardness', 72, 92, 1, 'A', 'Of the urethane. A higher number is harder'),
  late(1, num('width', 'Width', 30, 75, 1, 'mm', 'The whole wheel, lip to lip')), pick('lip', 'Lips', [['square', 'Square'], ['thin_square', 'Thin square'], ['beveled', 'Beveled'], ['round', 'Round']], 'The edge of the running surface, from sharp to rounded off'), late(1, num('lipR', 'Edge radius', 0, 12, 0.5, 'mm', 'How round the edge is: 0 is sharp')), num('core', 'Set', -100, 100, 5, 'set', 'Where the core sits. Offset is nearer the inner lip, inset nearer the outer one'), num('reb', 'Rebound', 40, 95, 1, '%', 'How much of a squeeze the urethane gives back'),
  late(1, num('coreDia', 'Core size', 28, 58, 1, 'mm', 'Across the core, where the urethane begins')), late(1, num('coreW', 'Core width', 18, 48, 1, 'mm', 'How much of the wheel\'s width stands on the core')), late(9, pick('face', 'Core surface', [['flat', 'Flat'], ['valley', 'Valley'], ['grooves', 'Grooves']], 'Where the urethane is bonded on: even, hollow in the middle, or with three grooves')), late(9, pick('disc', 'Core middle', [['closed', 'Closed'], ['spokes8', '8 spokes'], ['spokes5', '5 spokes'], ['spokes3', '3 spokes']], 'What stands between the bearing and the outside of the core'), (w) => w.coreDia >= SPOKES_FROM), late(5, pick('skin', 'Surface', [['stone', 'Stone ground'], ['mold', 'Mold release']], 'Cut to size, or with the shiny skin of the mold still on. It goes in the first slides and comes back with new wheels')),
];
/** What the rides have done to the wheels, wheel by wheel (front left, front right, rear left, rear right): build.worn = [{ in, out, flat, skin, grit }], mm gone at the inner and the outer edge, how deep the flat is, how much of the mold's skin is off, and how coarse the roads have sanded it (0 smooth, 1 pitted). `sets`: which of all the sets of wheels its owner ever had, so that a ride on the last set can't wear down the new one, nor one board's another's. Nobody sets these by hand (open/garage.js). */
export const FLAT_KEYS = ['flat2', 'at2', 'flat3', 'at3', 'flat4', 'at4', 'flat5', 'at5'];
export const WORN = [late(6, num('in', 'Gone at the inner edge', 0, 32, 0.1, 'mm')), late(6, num('out', 'Gone at the outer edge', 0, 32, 0.1, 'mm')), late(6, num('flat', 'Flat spot', 0, 6, 0.1, 'mm')), late(6, num('skin', 'Skin gone', 0, 1, 0.01, '')), late(6, num('grit', 'How coarse the road left it', 0, 1, 0.01, '')), ...Array.from({ length: STRIPS }, (_, i) => late(7, num(`s${i}`, `Gone off strip ${i + 1}`, 0, 32, 0.1, 'mm'))), ...FLAT_KEYS.map((k) => late(8, k[0] === 'f' ? num(k, `Flat spot ${k[4]}`, 0, 6, 0.1, 'mm') : num(k, `Where flat spot ${k[2]} is, from the first`, -180, 180, 1, '°')))], SETS = late(6, num('sets', 'Set of wheels', 1, 999999, 1, ''));
export const STRIP_KEYS = Array.from({ length: STRIPS }, (_, i) => `s${i}`);
export const newWheels = () => Array.from({ length: 4 }, () => ({ in: 0, out: 0, flat: 0, skin: 0, grit: 0, ...Object.fromEntries([...STRIP_KEYS, ...FLAT_KEYS].map((k) => [k, 0])) }));
/** Weights bolted under the deck, up to MOST_WEIGHTS: build.weights = [{ lb, behind, below }], as tools/gear-lab/mass.mjs reads them. Packed as MOST_WEIGHTS places, each empty one 0, 0, 0. */
export const WEIGHT = [late(3, num('lb', 'How heavy', 0.25, 6, 0.25, ' lb', 'This one weight alone')), late(3, num('behind', 'Behind the front truck', -10, 40, 0.25, 'in', 'From the front truck\'s closest bolts back to the middle of the weight. Below 0 it sits ahead of them')), late(3, num('below', 'Below the deck', 1, 70, 1, 'mm', 'From the underside of the deck to the middle of the weight. The dashed line is the one the deck leans about: riders like to hang the weight under it'))], MOST_WEIGHTS = 4;
const SIDES = ['bs', 'rs'], ENDS = ['front', 'rear'], TRUE = [...TRUCK.filter((f) => f.key !== 'height'), ...MEASURES, ...STACK];
/** Every number of a build: [the part's path, field]; and those the ride knows, in the order they are packed. */
const FIELDS = [...DECK.map((f) => [[], f]), ...ENDS.flatMap((e) => [...TRUE.map((f) => [[e], f]), ...SIDES.flatMap((b) => BUSHING.map((f) => [[e, b], f]))]), ...WHEELS.map((f) => [['wheels'], f]), [[], SETS], ...newWheels().flatMap((_, i) => WORN.map((f) => [['worn', i], f]))], HUNG = Array.from({ length: MOST_WEIGHTS }, (_, i) => WEIGHT.map((f) => [['weights', i], f])).flat(), ALL = [...FIELDS, ...HUNG], ROUNDS = [0, ...new Set(ALL.map(([, f]) => f.late || 0).filter(Boolean))].sort((x, y) => x - y).map((n) => ALL.filter(([, f]) => !f.soon && (f.late || 0) === n)), RIDDEN = ROUNDS.flat();
/** How many numbers a board is, and how many it was before each round of `late` ones: all of these load. */
export const PACKED = RIDDEN.length, KEPT = ROUNDS.map((_, i) => ROUNDS.slice(0, i + 1).flat().length);
const at = (o, path) => path.reduce((q, k) => (q && typeof q === 'object' ? q[k] : undefined), o);

/** v made something this field can be; `or` when it is nothing of the kind. */
export const fit = (f, v, or) => { if (f.list) return f.list.some((q) => q[0] === v) ? v : or; return typeof v === 'number' && Number.isFinite(v) ? clamp(v, f.min, f.max) : or; };
export const NAME_MAX = 28;
export const cleanName = (v) => String(v ?? '').replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX);

// @sec: from and to a mounted board
const round = (v, step) => Math.round(v / step) * step, r2 = (v) => Math.round(v * 100) / 100;
const ROUND = { square: 1.5, thin_square: 2.5, beveled: 5, round: 9 };
/** How wide a wheel is with such lips, and how round their edge. */
export const lipped = (w) => ({ width: Math.min(75, Math.round(w.patch + 1.4 * ROUND[w.lip])), lipR: ROUND[w.lip] });
export const HIGH = { standard: 14, tall: 17 }; // mm, bushings as they are sold
/** Only the short ones run on bearings: what a truck of this kingpin to cup length (mm) carries for that. */
const ballOf = (kpb) => (kpb < 35 ? { pivot: 'ball', guide: 'ball' } : {});
/** The pivot of a truck whose kingpin stands `to` mm from the mouth of its cup, along the pivot line: the tip reaches 12.5 mm in on cast trucks, 8.5 on the short precision ones (Riot's measurements, tools/gear-lab/TRUCK.md). The short ones run on bearings: `pivot` and `guide` 'ball' tell the truck model there so. The ride takes such a pivot as the usual one, which already counts as a bearing (bench_trucks.js). */
const cupOf = (to) => { const deep = to < 35 ? 8.5 : 12.5; return { piv: Math.round((to + deep) * 2) / 2, cupDepth: deep, cupDia: 17.8 }; };
/** A ready-made board (PRESETS) taken apart. */
export function buildOf(spec, shape) {
  const side = (b) => ({ duro: b.duroA, shape: b.shape, dia: (b.diameter ?? BUSHING_D) / MM, reb: r2(b.rebound * 100), washer: b.washer, cupH: 4, wall: 12 });
  const truck = (t) => ({ angle: t.angleDeg + (t.wedgeDeg || 0), rake: r2(t.rake / MM), hanger: r2(t.hangerWidth / MM), riser: round((t.riser || 0) / MM / EIGHTH, 1), offset: r2(t.axleOffset / MM), kpb: r2(t.kpToBp / MM), bpa: r2(t.bpToPa / MM + (t.riser || 0) / MM - EIGHTH * round((t.riser || 0) / MM / EIGHTH, 1)), gap: r2(t.distBetweenBushings / MM), seat: t.seat, kpo: r2((t.innerBoltToKp ?? 0.026) / MM), seatDepth: 2, ...cupOf(r2(t.kpToBp / MM)), cupDuro: 90, ...ballOf(r2(t.kpToBp / MM)), nut: round(t.preload / 0.02, 1), tall: t.bushingHeight, bs: { ...side(t.bs), high: HIGH[t.bushingHeight] }, rs: { ...side(t.rs), high: HIGH[t.bushingHeight] } });
  const w = spec.wheels, d = spec.deck;
  return { name: '', shape, length: round(d.length / IN, 0.25), width: round(d.widthMid / IN, 0.125), wb: r2(d.wheelbaseInner / IN), micro: r2((d.dropHeight || 0) / MM), flush: 0, flex: 0, concave: r2((d.concaveDepth ?? 0.012) / MM), contour: 'radial', rocker: 0, ...usualLine(r2(d.wheelbaseInner / IN)), footF: 2, footR: 1, stiff: round(clamp((d.torsionStiff - 400) / 15, 0, 100), 5), front: truck(spec.front), rear: truck(spec.rear), wheels: { dia: r2(w.diameter / MM), patch: r2(w.contactPatch / MM), duro: w.duroA, lip: w.lipProfile, core: w.coreOffsetPct, reb: r2(w.rebound * 100), ...lipped({ patch: w.contactPatch / MM, lip: w.lipProfile }), coreDia: 34, coreW: 28, face: 'flat', disc: 'closed', skin: 'stone' }, sets: 1, worn: newWheels(), weights: [] };
}
/* the board one starts from, by its shape, and how firmly its bushings hold the rider it was set up for (165 lb on the first two): the measure for every other weight (bushingsFor) */
const RAW = { double: buildOf(PRESETS.cruiser, 'double'), single: buildOf(PRESETS.freeride, 'single'), none: buildOf(PRESETS.ryan_zm1, 'none') }; for (const k in RAW) RAW[k].front.kpo = RAW[k].rear.kpo = 26; // as every board from here had it
/** Where the kingpin meets the baseplate, from the closest bolts (mm): -3 to 7 on trucks measured whole (tools/gear-lab/TRUCK.md). Boards built before `v` 2 had 26, a guess that put the axles 1.8 in too far apart. */
const KPO = 3, OLD_KPO = 26, V = 3;
/** Length and wheelbase (in) of the two decks with kicks one starts from. Makers drill them 22 to 25 in apart on 36 in with one kick, and 24.5 to 26 on 39 with two (sources: docs/game/SKATING.md); until `v` 3 it was 24.5 on 35.75 and 26.5 on 37.75, with the holes right beside the kicks. */
const DRILLED = { single: { length: 36, wb: 24, was: [35.75, 24.5] }, double: { length: 39, wb: 25.25, was: [37.75, 26.5] } };
for (const k in DRILLED) Object.assign(RAW[k], { length: DRILLED[k].length, wb: DRILLED[k].wb, ...usualLine(DRILLED[k].wb) });
const FOR = { double: 165, single: 165, none: STOCK_LB }, START = {}, HOLD = {};
/** A ready-made board for the picture: its trucks sit where real ones do. */
export const pictureOf = (spec, shape) => { const b = buildOf(spec, shape); b.front.kpo = b.rear.kpo = KPO; return b; };
/** The shape of deck each ready-made board has. */
export const SHAPE_OF = { ryan_zm1: 'none', adrien_ap1: 'none', freeride: 'single', cruiser: 'double' };
export const freshBuild = (shape = 'none') => structuredClone(Object.hasOwn(START, shape) ? START[shape] : START.none || RAW.none);
// @sec: a deck of any length
/** Length and wheelbase are set by themselves (George, 2026-12-30): what the length has more than the wheelbase is nose and tail.
    PAST_BOLT: from a truck's closest bolt to where the wood may turn up (mm). ENDS_AT: from the closest bolts to the end of the wood at nose and tail, on the board one starts from; with one kick the tail is the longer end, 5.5 in of wood behind the last bolts, 2 to 2.5 before the first. LEAST: the shortest they can be, a baseplate and a rim round it, and the bend of a kick where there is one. */
export const PAST_BOLT = 70;
const ENDS_AT = Object.fromEntries(Object.entries(RAW).map(([k, b]) => { const both = (b.length - b.wb) * 25.4, nose = k === 'single' ? 0.36 * both : both / 2; return [k, { nose, tail: both - nose }]; })), LEAST = { none: { nose: 80, tail: 80 }, single: { nose: 80, tail: 115 }, double: { nose: 115, tail: 115 } };
/** The least a deck of this shape is longer than its wheelbase (in). */
const least = (b) => (LEAST[b.shape].nose + LEAST[b.shape].tail) / 25.4;
/** The shortest deck (in) that holds its trucks. */
export const shortest = (b) => b.wb + least(b);
/** From the closest bolts to the end of the wood, in mm. What a deck has more than the one that one starts from is shared out evenly; what it has less is taken from each end by what it can spare. */
export function beyond(b) {
  const both = (b.length - b.wb) * 25.4, t = ENDS_AT[b.shape], m = LEAST[b.shape], more = both - t.nose - t.tail; if (more >= 0) return { nose: t.nose + more / 2, tail: t.tail + more / 2 };
  const k = (both - m.nose - m.tail) / (t.nose + t.tail - m.nose - m.tail); return { nose: m.nose + k * (t.nose - m.nose), tail: m.tail + k * (t.tail - m.tail) };
}
/** And to where it is flat: from there on nose and tail turn up, where the shape has kicks. */
export const flatTo = (past) => Math.min(past - 45, PAST_BOLT);
const LEN = DECK.find((f) => f.key === 'length'), WB = DECK.find((f) => f.key === 'wb'), up = (v, step) => Math.ceil(v / step - 1e-6) * step, down = (v, step) => Math.floor(v / step + 1e-6) * step;
/** The deck's settings as far as the others leave them room: a deck holds its trucks, trucks stay on the deck, and a micro drop stays between them. */
export const deckFields = (b) => DECK.map((f) => {
  const by = { length: () => ({ min: Math.max(f.min, up(shortest(b), f.step)) }), wb: () => ({ max: Math.max(f.min, Math.min(f.max, down(b.length - least(b), f.step))) }), dropLen: () => ({ max: Math.min(f.max, down(b.wb - 1.5, f.step)) }), dropAt: () => { const far = down(Math.max(0, (b.wb - 1.5 - dropLen(b)) / 2), f.step); return { min: -far, max: far }; } }[f.key]; return by ? { ...f, ...by() } : f; });
const dropLen = (b) => Math.min(b.dropLen, down(b.wb - 1.5, 0.25));
/** The deck as it is drawn: a micro drop that a shorter wheelbase has no room for is as long as it can be there, and has its own length again when there is room. */
export function lineOf(b) { const f = deckFields(b), one = (k) => fit(f.find((q) => q.key === k), b[k], 0); return { ...b, dropLen: one('dropLen'), dropAt: one('dropAt') }; }
/* for boards from before, and when another shape needs more wood: long enough for its trucks, and where no deck is, the trucks closer together */
const roomy = (b) => { if (shortest(b) - LEN.max > 0.02) b.wb = Math.max(WB.min, r2(LEN.max - least(b))); if (shortest(b) - b.length > 0.02) b.length = Math.min(LEN.max, up(shortest(b) - 0.02, 0.25)); return b; };
/** One number of the deck changed, in place. */
export function setDeck(b, key, v) { b[key] = fit(deckFields(b).find((f) => f.key === key), v, b[key]); return roomy(b); }

/** Steel, 100 mm along the deck and 80 mm across: how thick it is (mm). */
export const plateOf = (lb) => (lb * LB) / (7850 * 0.1 * 0.08) / MM;
/** The three fields of a weight as far as this deck and the plate itself let it go. */
export function weightFields(b, w) { const { nose, tail } = beyond(b); return WEIGHT.map((f) => (f.key === 'behind' ? { ...f, min: Math.ceil((2 - nose / 25.4) * 4) / 4, max: Math.floor((b.wb + tail / 25.4 - 2) * 4) / 4 } : f.key === 'below' ? { ...f, min: Math.ceil(plateOf(w.lb) / 2) } : f)); }
/** The weights where they really sit: one that a shorter deck has no room for moves in to its end, and goes back when there is room again. */
/** The biggest core a wheel has room for (mm): LEAST_RING of urethane on top, 1 mm of wheel to each side. */
export const coreRoom = (w) => ({ coreDia: Math.min(WHEELS.find((f) => f.key === 'coreDia').max, Math.floor(w.dia - 2 * LEAST_RING)), coreW: Math.min(WHEELS.find((f) => f.key === 'coreW').max, Math.floor(Math.max(w.width, w.patch) - 2)) });
/** WHEELS with the core's sliders ending where this wheel does. One saved with a bigger core keeps it: cleanBuild never changes a core, or his worn wheels would count as other ones. */
export function wheelFields(w) { const room = coreRoom(w); return WHEELS.map((f) => (f.key in room ? { ...f, max: Math.max(f.min, room[f.key], w[f.key]) } : f)); }
export const weightsOf = (b) => b.weights.map((w) => Object.fromEntries(weightFields(b, w).map((f) => [f.key, fit(f, w[f.key], f.min)])));

// @sec: where he stands
/** m from the middle between the trucks to each foot: where a skater without a board of his own stands (LEGS.at in biomech.js), and how far off it, forward or back, he has practised to ride (spikes/controller/practice.mjs). */
export const STAND = { usual: 0.26, off: 0.07 };
/** The two foot places as far as he can ride them on this wheelbase. What was set beyond stays set, and counts again when the trucks have moved. */
export const footFields = (b) => ['footF', 'footR'].map((k) => { const f = DECK.find((q) => q.key === k), at1 = (m) => (b.wb / 2 - m / IN) / f.step; return { ...f, min: Math.max(f.min, Math.ceil(at1(STAND.usual + STAND.off)) * f.step), max: Math.min(f.max, Math.floor(at1(STAND.usual - STAND.off)) * f.step) }; });
/** How far in from the bolts he really stands, in inches: [front, back]. */
export const footIn = (b) => footFields(b).map((f) => fit(f, b[f.key], f.max));
/** The same for the ride, m: half the distance between his feet, and how far ahead of the middle between the trucks he stands. */
export function feetOf(b) { const [f, r] = footIn(b); return { half: ((b.wb - f - r) / 2) * IN, mid: ((r - f) / 2) * IN }; }

/** Whatever was kept, made a whole board: missing or damaged parts come from the board one starts with. A deck too short for its trucks grows until they fit; its wheelbase stays. Rocker and micro drop lie between the trucks where a board says nothing else. Boards once had four sets of holes for each truck, half an inch apart: what was chosen there is now in the wheelbase. */
export function cleanBuild(o) {
  const b = freshBuild(o?.shape); b.name = cleanName(o?.name);
  for (const [path, f] of FIELDS) at(b, path)[f.key] = fit(f, at(o, path)?.[f.key], at(b, path)[f.key]);
  if (o && typeof o === 'object') { const u = usualLine(b.wb); for (const k in u) if (!(k in o)) b[k] = u[k]; }
  const d = DRILLED[b.shape]; if (o && !(o.v >= 3) && d && b.length === d.was[0] && b.wb === d.was[1]) { b.length = d.length; b.wb = d.wb; Object.assign(b, usualLine(b.wb)); }
  if (!(o?.v >= 2)) for (const e of ENDS) if (o?.[e]?.kpo === OLD_KPO) b[e].kpo = KPO;
  if (o?.wheels && !('width' in o.wheels)) Object.assign(b.wheels, lipped(b.wheels)); for (const e of ENDS) if (o?.[e]?.bs && !('high' in o[e].bs)) b[e].bs.high = b[e].rs.high = HIGH[b[e].tall];
  for (const e of ENDS) if (o?.[e] && typeof o[e] === 'object' && !('piv' in o[e])) Object.assign(b[e], cupOf(b[e].kpb));
  for (const e of ENDS) if (b[e].piv === 52 && b[e].cupDepth === 10 && b[e].cupDia === 18) Object.assign(b[e], cupOf(b[e].kpb)); // for its first day every truck had these
  b.weights = (Array.isArray(o?.weights) ? o.weights : []).filter((w) => w && typeof w === 'object').slice(0, MOST_WEIGHTS).map((w) => Object.fromEntries(WEIGHT.map((f, i) => [f.key, fit(f, w[f.key], [3, 4, 30][i])])));
  const out = (k) => (o && [1, 2, 3].includes(o[k]) ? o[k] / 2 : 0), more = out('holesF') + out('holesR'); if (more) b.wb = Math.min(WB.max, b.wb + more); return roomy(b);
}
export const pack = (b) => RIDDEN.map(([path, f]) => { const v = at(b, path)?.[f.key] ?? 0; return f.list ? f.list.findIndex((q) => q[0] === v) : v; });
/** A board kept before some of its numbers were ridden gets them as cleanBuild fills in what an old board lacks. */
export function unpack(a) {
  let b = freshBuild('none'); b.weights = HUNG.length ? Array.from({ length: MOST_WEIGHTS }, () => ({})) : []; RIDDEN.forEach(([path, f], i) => { if (i < a.length) at(b, path)[f.key] = f.list ? (f.list[a[i]] || f.list[0])[0] : a[i]; else delete at(b, path)[f.key]; }); b.weights = b.weights.filter((w) => w.lb > 0); if (a.length < PACKED) b = cleanBuild({ ...b, v: 3 });
  for (const e of ENDS) { delete b[e].pivot; delete b[e].guide; Object.assign(b[e], ballOf(b[e].kpb)); } return b;
}

/** A board of his own and his weight as plain numbers, [lb or 0, 1 with a board, the board]: what a ride keeps and what a run is handed in with. Either may be missing; null: neither. */
/* The second number: 0 no board, 1 a board, 2 a board whose wheels don't wear (open/garage.js `fresh`), so that whoever replays the ride leaves them new too. */
export const packOwn = (mine) => (mine && (mine.build || mine.lb) ? [mine.lb || 0, mine.build ? (mine.fresh ? 2 : 1) : 0, ...(mine.build ? pack(cleanBuild(mine.build)) : new Array(PACKED).fill(0))].map((v) => v || 0) : null); // || 0: no -0, which JSON does not keep
const WEARS = new Set(RIDDEN.flatMap(([path], i) => (path[0] === 'worn' ? [i + 2] : []))), SET_AT = 2 + RIDDEN.findIndex(([, f]) => f === SETS);
/** Two of packOwn's: are they the same board under the same rider, however worn the wheels? And which set of wheels one has. */
export const sameBut = (a, b) => a.length === b.length && a.every((v, i) => v === b[i] || WEARS.has(i)), setIn = (a) => a[SET_AT] ?? 1;
/** Is this what packOwn makes of a board and a weight the workshop allows? For numbers from somebody else (server/relay/check.mjs). There is no heaviest rider. Only today's length: an older one comes from an older page, whose ride is another one, and it is told to reload. Old saved rides come in through player2.load. */
export function soundOwn(a) {
  if (!Array.isArray(a) || a.length !== PACKED + 2 || !a.every(Number.isFinite) || (a[0] !== 0 && a[0] < LIGHTEST) || ![0, 1, 2].includes(a[1])) return false;
  const b = packOwn({ lb: a[0], build: a[1] ? unpack(a.slice(2)) : null, fresh: a[1] === 2 }); return !!b && b.every((v, i) => v === a[i]);
}

/** What a wheel's shape does, for hardware.js. centerOut: from the hanger's end to the middle of the wheel (m), half the core and what the core sits off the wheel's middle.
    flex, down: how much the wheel gives sideways and straight down, times the usual: a deep ring of urethane more, a wide core less, a valley or spokes a little more. deep: how deep that ring is, times the usual.
    Fitted to wheels solved in 3D (tools/gear-lab/tables/core_sizes.json, within 3 % on average and 11 % at worst; tests_js/game/cores.test.mjs). Where the core sits moves both by 5 % at most and is left out. What a wheel wider or narrower than usual does by itself is [ASSUMED].
    The usual wheel of its size has the core below and is as wide as its contact and lips make it, so a wheel left alone rides as before. */
/* a form's share more give, down and sideways, on a 46 mm core, and how fast that grows with the core's size */
export const FORM = { flat: [0, 0, 0], valley: [0.053, 0.038, 2], grooves: [0.015, 0.007, 2], closed: [0, 0, 0], spokes8: [0.08, 0.078, 3.5], spokes5: [0.085, 0.092, 3.5], spokes3: [0.094, 0.118, 3.5] };
const formed = (w, k) => [w.face, w.coreDia >= SPOKES_FROM ? w.disc : 'closed'].reduce((n, f) => n * (1 + (FORM[f] ?? FORM.flat)[k] * pow(w.coreDia / 46, (FORM[f] ?? FORM.flat)[2])), 1);
const CORE = { coreDia: 34, coreW: 28 };
export function wheelShape(w) {
  const wide = Math.max(w.width, w.patch), usual = lipped(w).width, ring = (core) => Math.max(5, (w.dia - core) / 2), deep = ring(w.coreDia) / ring(CORE.coreDia), core = Math.min(w.coreW, wide - 2), r = ring(w.coreDia), r0 = ring(CORE.coreDia), vol = (d, c, l) => { const inner = Math.min(d - 10, c); return (d * d - inner * inner) * l; };
  return { centerOut: (core + w.core / 100 * (wide - core)) / 2 * MM, deep, ring: r * MM, flex: gives(GIVES.side, r, core) / gives(GIVES.side, r0, CORE.coreW) * (usual + CORE.coreW) / (wide + CORE.coreW) * formed(w, 1), down: gives(GIVES.down, r, core) / gives(GIVES.down, r0, CORE.coreW) * formed(w, 0), lipR: w.lipR, heavy: vol(w.dia, w.coreDia, wide) / vol(w.dia, CORE.coreDia, usual) };
}
/** The board as hardware.js mounts it. Weights of the parts come from their size, fitted to the ready-made ones. */
export function specOf(b, lb = STOCK_LB) {
  const side = (q) => ({ duroA: q.duro, shape: q.shape, washer: q.washer, rebound: q.reb / 100, diameter: q.dia * MM });
  const truck = (t) => ({ type: 'RKP', lossy: true, angleDeg: t.angle, wedgeDeg: 0, hangerWidth: t.hanger * MM, rake: t.rake * MM, axleOffset: t.offset * MM, kpToBp: t.kpb * MM, bpToPa: t.bpa * MM, innerBoltToKp: t.kpo * MM, riser: t.riser * EIGHTH * MM, support: t.seat === 'flat' ? 'dual_spherical' : 'standard', seat: t.seat, bushingHeight: t.tall, distBetweenBushings: t.gap * MM, mass: 0.3 + t.hanger * MM, maxLeanDeg: 23, bs: side(t.bs), rs: side(t.rs), preload: t.nut * 0.02, bench: { angle: t.angle, rake: t.rake, offset: t.offset, gap: t.gap, seat: t.seat, seatDepth: t.seatDepth, nut: t.nut, piv: t.piv, cupDepth: t.cupDepth, cupDia: t.cupDia, cupDuro: t.cupDuro, ball: !!ballOf(t.kpb).pivot, bs: { ...t.bs }, rs: { ...t.rs } } });
  const feet = feetOf(b), ride = deckShape(lineOf(b), { feet, ends: beyond(b), weights: weightsOf(b), lb: LB }), w = b.wheels, wide = b.width * IN, d = w.dia * MM, { heavy, ...shape } = wheelShape(w);
  return {
    id: 'own', name: b.name || 'My board', riderMass: lb * LB, gripMass: STOCK_LB * LB,
    deck: { length: b.length * IN, widthFront: wide, widthMid: wide, widthRear: wide, wheelbaseInner: b.wb * IN, mountBias: 0, dropHeight: -(ride.high[0] + ride.high[1]) / 2, ride, mass: 0.00581 * b.length * b.width, torsionStiff: twistOf(b), concaveDepth: b.concave * MM, kickTail: b.shape === 'none' ? 0 : 0.13 },
    front: truck(b.front), rear: truck(b.rear),
    wheels: { name: '', diameter: d, contactPatch: w.patch * MM, duroA: w.duro, coreOffsetPct: w.core, lipProfile: w.lip, rebound: w.reb / 100, massEach: 0.045 + 575 * 0.785 * d * d * w.patch * MM * heavy, ...shape, urethane: null, skin: w.skin === 'mold', section: sectionOf(w), worn: b.worn.map((q) => [q.in * MM, q.out * MM, q.flat * MM, q.skin, q.grit, ...STRIP_KEYS.map((k) => q[k] * MM), ...FLAT_KEYS.map((k) => q[k] * (k[0] === 'f' ? MM : PI / 180))]) },
    bearings: { crrBase: 0.0011, spacerAlignment: 1.0 }, feet,
  };
}

// @sec: what came of it
/** How worn a board's wheels are, mm: { kind: of the one that is worn most (kindOf in wheel_wear.js), dia, wide: the four on average, gone: [4] of the radius, flat: [4], the deepest, flats: [4] of all of them, [mm, place in degrees], left: urethane over the core, grit: how coarse their surface is, 0 to 1, worn: is there anything to tell }. */
export const flatsIn = (q) => [[q.flat, 0], [q.flat2, q.at2], [q.flat3, q.at3], [q.flat4, q.at4], [q.flat5, q.at5]].filter(([f]) => f > 0.05);
export function wornOf(b) {
  const S = sectionOf(b.wheels), P = b.worn.map((q) => profileOf(S, Math.min(q.in * MM, deepest(S)), Math.min(q.out * MM, deepest(S)), STRIP_KEYS.map((k) => q[k] * MM))), most = P.reduce((a, p) => (p.gone > a.gone ? p : a)), mean = (f) => P.reduce((n, p) => n + f(p), 0) / 4 / MM;
  return { kind: kindOf(S, most), dia: 2 * mean((p) => p.radius), wide: mean((p) => p.wide), gone: P.map((p) => p.gone / MM), flat: b.worn.map((q) => Math.max(...flatsIn(q).map((f) => f[0]), 0)), flats: b.worn.map(flatsIn), left: mean((p) => p.ring), grit: b.worn.reduce((n, q) => n + q.grit, 0) / 4, worn: P.some((p) => p.gone > 0.05 * MM) || b.worn.some((q) => flatsIn(q).length > 0) };
}
/** Radius (m) a mounted board rolls round with its deck leaning by phi (rad): both axles point at one middle. */
export function turnRadius(hw, phi) {
  const f = truckSteer(hw.front, phi), r = truckSteer(hw.rear, phi), t = tan(f.delta) + tan(r.delta); return t > 1e-6 ? hw.wheelbaseAxle / t : Infinity;
}
const DEG = PI / 180;
/** For the page: lengths in inches and mm as riders say them. hold: how many times over the bushings carry you upright with your feet still: under 1 the board flops over to one side. */
export function facts(b, lb = STOCK_LB) {
  const hw = mountBoard(specOf(b, lb)), N = (lb * LB + hw.mass) * 9.81, share = hw.lr / hw.wheelbaseAxle, tip = N * (share * hw.front.leverArm + (1 - share) * hw.rear.leverArm);
  return { hw, axles: hw.wheelbaseAxle / IN, heights: [hw.front.rideHeight / MM, hw.rear.rideHeight / MM], deck: hw.deck.deckHeight / MM, turn: (deg) => turnRadius(hw, deg * DEG), front: hw.frontSteerShare, hold: (hw.front.bush.k1 + hw.rear.bush.k1) / Math.max(1, tip), most: Math.min(hw.front.bush.maxLeanRad, hw.rear.bush.maxLeanRad) / DEG, weightFront: share };
}
/** Ride height of one truck in mm, without its riser, and the same truck with another one: the pivot in its baseplate moves. */
export const heightOf = (t) => { const a = t.angle * DEG; return t.bpa + t.kpb * cos(a) + t.offset * sin(a) + t.rake * cos(a); };
export const withHeight = (t, h) => clamp(r2(t.bpa + h - heightOf(t)), 5, 45);
/** Another baseplate angle on a truck, in place: its ride height stays `high`, because the pivot moves in the baseplate (George, 2026-12-30). Where the baseplate has no room for that the angle stops. */
export function setAngle(t, angle, high = heightOf(t)) {
  const ok = (a) => { const q = { ...t, angle: a }; q.bpa = withHeight(q, high); return Math.abs(heightOf(q) - high) < 0.02 && q; }, way = Math.sign(t.angle - angle); let a = angle, q = ok(a); while (!q && way && (t.angle - a) * way > 0) { a += way; q = ok(a); }
  if (q) Object.assign(t, q); return t;
}
/** Bushings for a weight: all four harder or softer by the same amount, and wider or narrower where that is not enough, until they hold this rider as the board one starts from holds 200 lb. */
export function bushingsFor(b, lb) {
  const goal = HOLD[b.shape]; let best = b, miss = Infinity;
  const tryOut = (d, w) => { const q = structuredClone(b); for (const e of ENDS) for (const s of SIDES) { q[e][s].duro = clamp(b[e][s].duro + d, 70, 100); q[e][s].dia = clamp(b[e][s].dia + w, 20, 28); }
    const m = Math.abs(facts(q, lb).hold - goal) + 1e-4 * Math.abs(d); if (m < miss) { miss = m; best = q; } };
  for (let d = -30; d <= 30; d++) tryOut(d, 0);
  if (miss > 0.04 * goal) for (let w = -8; w <= 8; w += 0.5) tryOut(facts(b, lb).hold < goal ? 30 : -30, w);
  return best;
}
for (const k in RAW) HOLD[k] = facts(RAW[k], FOR[k]).hold;
HOLD.double = HOLD.single; RAW.double.rear.angle = 44; RAW.single.front.angle = 50; RAW.single.rear.angle = 38; /* a tamer back truck keeps them calm after a slide; it is what riders put there too */ for (const k in RAW) { START[k] = structuredClone(FOR[k] === STOCK_LB ? RAW[k] : bushingsFor(RAW[k], STOCK_LB)); START[k].front.kpo = START[k].rear.kpo = KPO; START[k].v = V; } // the double kick's own were so soft that hard turns at 40 mph threw him

