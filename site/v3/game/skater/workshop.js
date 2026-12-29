/* A skateboard as its owner knows it: deck, holes, trucks, bushings, wheels, each part in the units it is sold in. No DOM, deterministic.
     build = freshBuild('none')      a board to start from, by the shape of its deck
     specOf(build, lb)               the same board as skater/hardware.js mounts it and board_sim.js rides it; the rider's weight goes in here, because it is what the bushings carry
     pack(build) / unpack(numbers)   for a saved ride
     facts(build, lb)                what came of it: axle to axle, heights, the turn for a lean
   What a truck is measured by carries the names of the Riot Truck Database (https://riot-mfg.com/riot-truck-database/), so that a measured truck can be typed in. Kingpin to pivot is left out: it
   changes the load on the pivot cup, not the ride. The trucks are plain reverse kingpin ones, on one pivot: the turn follows from the lean by tan(steer) = sin(lean) tan(angle), and from nothing else.
   A build made here is an ordinary HardwareSpec to everything else, tools included. */
import { clamp, sin, cos, tan, PI } from '../core/dmath.js';
import { mountBoard, truckSteer, PRESETS, BUSHING_D } from './hardware.js';

export const EIGHTH = 3.175; // mm, an eighth of an inch: risers
const IN = 0.0254, MM = 0.001, LB = 0.45359237;
export const STOCK_LB = 200, LIGHTEST = 60; // lb. There is no heaviest (George, 2026-12-29)

// @sec: what there is to set. [key, name, least, most, step, unit, say]
const num = (key, name, min, max, step, unit, say = '') => ({ key, name, min, max, step, unit, say }), pick = (key, name, list, say = '') => ({ key, name, list, say });
export const DECK = [
  pick('shape', 'Shape', [['double', 'Double kick'], ['single', 'Single kick'], ['none', 'No kick']], 'Where the deck turns up: at both ends, only at the tail, or nowhere'),
  num('length', 'Length', 28, 42, 0.25, 'in', 'The middle grows or shrinks and the trucks go with it. Nose and tail keep their shape'), num('width', 'Width', 7.5, 10.5, 0.125, 'in', 'Across the deck, from rail to rail'),
  num('wb', 'Wheelbase, inner holes', 15, 28, 0.25, 'in', 'Between the closest bolts, with both trucks on their inner holes. The deck grows when they need the room'),
  num('holesF', 'Front truck, holes', 0, 3, 1, 'hole', 'Which of the four sets of holes it is bolted to. Each further out is half an inch'), num('holesR', 'Back truck, holes', 0, 3, 1, 'hole', 'One truck further out than the other puts you nearer the other one'),
  num('stiff', 'Stiffness', 0, 100, 5, '%', 'How little the deck twists between the trucks'),
];
export const TRUCK = [
  num('angle', 'Baseplate angle', 10, 60, 1, '°', 'How steep the line is that the truck turns about. Steeper turns more for the same lean. Wedges count too'),
  num('height', 'Ride height', 30, 85, 0.5, 'mm', 'Of the truck alone, from bolts to axle. Higher leans over more easily when you roll slowly. In a fast turn the road pushes a high board upright, so it wants more of your weight'),
  num('rake', 'Rake', -5, 15, 0.1, 'mm', 'How far the axle sits off the pivot line, toward the road. It does not change the turn for a lean'),
  num('hanger', 'Hanger width', 85, 190, 1, 'mm', 'The bar that carries the wheels, from end to end'),
  num('riser', 'Riser', 0, 4, 1, 'eighth', 'A pad between truck and deck. It lifts that end, like a taller truck'), // eighths of an inch
];
/* `height` above is what these add up to; moving it moves the baseplate's pivot */
export const MEASURES = [num('offset', 'Axle offset', -6, 22, 0.1, 'mm', 'From the middle of the bushings to the axle, along the pivot line'), num('kpb', 'Kingpin to baseplate', 20, 44, 0.1, 'mm', 'Along the kingpin, from the baseplate\'s pivot axis to the middle between the bushings'), num('bpa', 'Baseplate to pivot axis', 5, 45, 0.1, 'mm', 'From the face against the deck to that axis'), num('gap', 'Between bushings', 2, 14, 0.1, 'mm', 'How thick the hanger is where it sits between them'), pick('seat', 'Bushing seat', [['cb', 'Cup'], ['chamfer', 'Chamfer'], ['flat', 'Flat']], 'What the bushings rest in on the hanger')];
export const STACK = [num('nut', 'Kingpin nut', 0, 16, 1, 'turn', 'How far past finger tight. It squeezes the bushings before you lean on them'), pick('tall', 'Bushing height', [['standard', 'Standard'], ['tall', 'Tall']], 'How long both bushings are, along the kingpin')];
export const BUSHING = [
  num('duro', 'Hardness', 70, 100, 1, 'A', 'Of the urethane. A higher number is harder'), pick('shape', 'Shape', [['cone', 'Cone'], ['barrel', 'Barrel'], ['fatcone', 'Fat cone'], ['chubby', 'Chubby'], ['eliminator', 'Stepped']], 'How the rubber is cut, as the picture shows it'),
  num('dia', 'Diameter', 20, 28, 0.5, 'mm', 'How wide the rubber is'), num('reb', 'Rebound', 20, 95, 1, '%', 'How much of a squeeze the rubber gives back'),
  pick('washer', 'Washer', [['small_flat', 'Small flat'], ['large_flat', 'Large flat'], ['cup', 'Cup'], ['large_cup', 'Large cup']], 'The metal plate at its end. A cup holds the edge of the bushing in'),
];
export const WHEELS = [
  num('dia', 'Diameter', 58, 85, 0.5, 'mm', 'How tall the wheel is'), num('patch', 'Contact patch', 28, 75, 1, 'mm', 'How wide the part is that touches the road'), num('duro', 'Hardness', 72, 92, 1, 'A', 'Of the urethane. A higher number is harder'),
  pick('lip', 'Lips', [['square', 'Square'], ['thin_square', 'Thin square'], ['beveled', 'Beveled'], ['round', 'Round']], 'The edge of the tread, from sharp to rounded off'), num('core', 'Core', 0, 100, 5, '%', 'Where the hub sits: 0 in the middle of the wheel, 100 at its inner edge'), num('reb', 'Rebound', 40, 95, 1, '%', 'How much of a squeeze the urethane gives back'),
];
const SIDES = ['bs', 'rs'], ENDS = ['front', 'rear'], TRUE = [...TRUCK.filter((f) => f.key !== 'height'), ...MEASURES, ...STACK];
/** Every number of a build, in the order it is packed: [the part's path, field]. */
const FIELDS = [...DECK.map((f) => [[], f]), ...ENDS.flatMap((e) => [...TRUE.map((f) => [[e], f]), ...SIDES.flatMap((b) => BUSHING.map((f) => [[e, b], f]))]), ...WHEELS.map((f) => [['wheels'], f])];
export const PACKED = FIELDS.length;
const at = (o, path) => path.reduce((q, k) => (q && typeof q === 'object' ? q[k] : undefined), o);

/** v made something this field can be; `or` when it is nothing of the kind. */
export const fit = (f, v, or) => { if (f.list) return f.list.some((q) => q[0] === v) ? v : or; return typeof v === 'number' && Number.isFinite(v) ? clamp(v, f.min, f.max) : or; };
export const NAME_MAX = 28;
export const cleanName = (v) => String(v ?? '').replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX);

// @sec: from and to a mounted board
const round = (v, step) => Math.round(v / step) * step, r2 = (v) => Math.round(v * 100) / 100;
/** A ready-made board (PRESETS) taken apart. */
export function buildOf(spec, shape) {
  const side = (b) => ({ duro: b.duroA, shape: b.shape, dia: (b.diameter ?? BUSHING_D) / MM, reb: r2(b.rebound * 100), washer: b.washer });
  const truck = (t) => ({ angle: t.angleDeg + (t.wedgeDeg || 0), rake: r2(t.rake / MM), hanger: r2(t.hangerWidth / MM), riser: round((t.riser || 0) / MM / EIGHTH, 1), offset: r2(t.axleOffset / MM), kpb: r2(t.kpToBp / MM), bpa: r2(t.bpToPa / MM + (t.riser || 0) / MM - EIGHTH * round((t.riser || 0) / MM / EIGHTH, 1)), gap: r2(t.distBetweenBushings / MM), seat: t.seat, nut: round(t.preload / 0.02, 1), tall: t.bushingHeight, bs: side(t.bs), rs: side(t.rs) });
  const w = spec.wheels, d = spec.deck;
  return { name: '', shape, length: round(d.length / IN, 0.25), width: round(d.widthMid / IN, 0.125), wb: r2(d.wheelbaseInner / IN), holesF: 0, holesR: 0, stiff: round(clamp((d.torsionStiff - 400) / 15, 0, 100), 5), front: truck(spec.front), rear: truck(spec.rear), wheels: { dia: r2(w.diameter / MM), patch: r2(w.contactPatch / MM), duro: w.duroA, lip: w.lipProfile, core: w.coreOffsetPct, reb: r2(w.rebound * 100) } };
}
/* the board one starts from, by its shape, and how firmly its bushings hold the rider it was set up for (165 lb on the first two): the measure for every other weight (bushingsFor) */
const RAW = { double: buildOf(PRESETS.cruiser, 'double'), single: buildOf(PRESETS.freeride, 'single'), none: buildOf(PRESETS.ryan_zm1, 'none') }, FOR = { double: 165, single: 165, none: STOCK_LB }, START = {}, HOLD = {};
/** The shape of deck each ready-made board has. */
export const SHAPE_OF = { ryan_zm1: 'none', adrien_ap1: 'none', freeride: 'single', cruiser: 'double' };
export const freshBuild = (shape = 'none') => structuredClone(Object.hasOwn(START, shape) ? START[shape] : START.none || RAW.none);
// @sec: a deck of any length
/** From the outer bolt to where the wood is flat no more, and how long nose and tail are (mm): the same for every length, as on the board one starts from. */
export const PAST_BOLT = 70, TIP = Object.fromEntries(Object.entries(RAW).map(([k, b]) => [k, ((b.length - b.wb) * 25.4) / 2 - PAST_BOLT]));
/** The shortest deck (in) that has its trucks on the flat between nose and tail. */
export const shortest = (b) => b.wb + Math.max(b.holesF, b.holesR) + (2 * (PAST_BOLT + TIP[b.shape])) / 25.4;
const LEN = DECK.find((f) => f.key === 'length'), WB = DECK.find((f) => f.key === 'wb'), over = (b, n) => shortest(b) - n > 0.02;
/* long enough for its trucks, and where no deck is, the trucks closer together */
const roomy = (b) => { if (over(b, LEN.max)) b.wb = Math.max(WB.min, r2(b.wb - (shortest(b) - LEN.max))); if (over(b, b.length)) b.length = Math.min(LEN.max, Math.ceil((shortest(b) - 0.02) * 4) / 4); return b; };
/** One number of the deck changed, in place, and what follows from it: a longer deck is longer in the middle, so its trucks move apart with it, and holes near the ends make the deck longer.
    rest: how much longer than its wheelbase the deck was when he took hold of the slider, so that sliding there and back ends where it began. */
export function setDeck(b, key, v, rest = b.length - b.wb) {
  b[key] = v; if (key === 'length') b.wb = r2(clamp(v - rest, WB.min, WB.max));
  if (key === 'holesF' || key === 'holesR') while (b[key] > 0 && over(b, LEN.max)) b[key]--; return roomy(b);
}

/** Whatever was kept, made a whole board: missing or damaged parts come from the board one starts with. A deck kept from before nose and tail had their length grows until its trucks fit; its wheelbase stays. */
export function cleanBuild(o) {
  const b = freshBuild(o?.shape); b.name = cleanName(o?.name);
  for (const [path, f] of FIELDS) at(b, path)[f.key] = fit(f, at(o, path)?.[f.key], at(b, path)[f.key]);
  return roomy(b);
}
export const pack = (b) => FIELDS.map(([path, f]) => { const v = at(b, path)[f.key]; return f.list ? f.list.findIndex((q) => q[0] === v) : v; });
export function unpack(a) { const b = freshBuild('none'); FIELDS.forEach(([path, f], i) => { at(b, path)[f.key] = f.list ? (f.list[a[i]] || f.list[0])[0] : a[i]; }); return b; }

/** The board as hardware.js mounts it. Weights of the parts come from their size, fitted to the ready-made ones. */
export function specOf(b, lb = STOCK_LB) {
  const side = (q) => ({ duroA: q.duro, shape: q.shape, washer: q.washer, rebound: q.reb / 100, diameter: q.dia * MM });
  const truck = (t) => ({ type: 'RKP', lossy: true, angleDeg: t.angle, wedgeDeg: 0, hangerWidth: t.hanger * MM, rake: t.rake * MM, axleOffset: t.offset * MM, kpToBp: t.kpb * MM, bpToPa: t.bpa * MM, innerBoltToKp: 26 * MM, riser: t.riser * EIGHTH * MM, support: t.seat === 'flat' ? 'dual_spherical' : 'standard', seat: t.seat, bushingHeight: t.tall, distBetweenBushings: t.gap * MM, mass: 0.3 + t.hanger * MM, maxLeanDeg: 23, bs: side(t.bs), rs: side(t.rs), preload: t.nut * 0.02 });
  const w = b.wheels, wide = b.width * IN, d = w.dia * MM;
  return {
    id: 'own', name: b.name || 'My board', riderMass: lb * LB, gripMass: STOCK_LB * LB, leverArms: true,
    // half an inch a hole. He stands in the middle of the deck, so a truck further out is further from him
    deck: { length: b.length * IN, widthFront: wide, widthMid: wide, widthRear: wide, wheelbaseInner: (b.wb + 0.5 * (b.holesF + b.holesR)) * IN, mountBias: 0.25 * (b.holesR - b.holesF) * IN, dropHeight: b.shape === 'none' ? 0.005 : 0, mass: 0.00581 * b.length * b.width, torsionStiff: 400 + 15 * b.stiff, concaveDepth: 0.012, kickTail: b.shape === 'none' ? 0 : 0.13 },
    front: truck(b.front), rear: truck(b.rear),
    wheels: { name: '', diameter: d, contactPatch: w.patch * MM, duroA: w.duro, coreOffsetPct: w.core, lipProfile: w.lip, rebound: w.reb / 100, massEach: 0.045 + 575 * 0.785 * d * d * w.patch * MM, urethane: null },
    bearings: { crrBase: 0.0011, spacerAlignment: 1.0 },
  };
}

// @sec: what came of it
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
HOLD.double = HOLD.single; RAW.double.rear.angle = 44; RAW.single.front.angle = 50; RAW.single.rear.angle = 38; /* a tamer back truck keeps them calm after a slide; it is what riders put there too */ for (const k in RAW) START[k] = FOR[k] === STOCK_LB ? RAW[k] : bushingsFor(RAW[k], STOCK_LB); // the double kick's own were so soft that hard turns at 40 mph threw him

