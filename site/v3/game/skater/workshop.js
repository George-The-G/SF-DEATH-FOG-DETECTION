/* A skateboard as its owner knows it: deck, holes, trucks, bushings, wheels, each part in the units it is sold in. No DOM, deterministic.
     build = freshBuild('none')      a board to start from, by the shape of its deck
     specOf(build, lb)               the same board as skater/hardware.js mounts it and board_sim.js rides it; the rider's weight goes in here, because it is what the bushings carry
     pack(build) / unpack(numbers)   for a saved ride
     facts(build, lb)                what came of it: axle to axle, heights, the turn for a lean
   What a truck is measured by carries the names of the Riot Truck Database (https://riot-mfg.com/riot-truck-database/), so that a measured truck can be typed in. Kingpin to pivot is left out: it
   changes the load on the pivot cup, not the ride. The trucks are plain reverse kingpin ones, on one pivot: the turn follows from the lean by tan(steer) = sin(lean) tan(angle), and from nothing else.
   A build made here is an ordinary HardwareSpec to everything else, tools included. */
import { clamp } from '../core/dmath.js';
import { mountBoard, truckSteer, PRESETS, BUSHING_D } from './hardware.js';

const IN = 0.0254, MM = 0.001, LB = 0.45359237;
export const STOCK_LB = 200, WEIGHT = [130, 270]; // lb; past these ends the rider's muscles and inertia (biomech.js) no longer grow with him

// @sec: what there is to set. [key, name, least, most, step, unit, say]
const num = (key, name, min, max, step, unit, say = '') => ({ key, name, min, max, step, unit, say }), pick = (key, name, list, say = '') => ({ key, name, list, say });
export const DECK = [
  pick('shape', 'Shape', [['double', 'Double kick'], ['single', 'Single kick'], ['none', 'No kick']]),
  num('length', 'Length', 28, 42, 0.25, 'in'), num('width', 'Width', 7.5, 10.5, 0.125, 'in', 'A wider deck gives your feet more leverage'),
  num('wb', 'Wheelbase, inner holes', 15, 28, 0.25, 'in', 'Between the closest bolts, with both trucks on their inner holes'),
  num('holesF', 'Front truck, holes', 0, 3, 1, 'hole', 'Each set of holes further out is half an inch'), num('holesR', 'Back truck, holes', 0, 3, 1, 'hole', 'One truck further out than the other puts you nearer the other one'),
  num('stiff', 'Stiffness', 0, 100, 5, '%', 'How little the deck twists between the trucks'),
];
export const TRUCK = [
  num('angle', 'Baseplate angle', 10, 60, 1, '°', 'More turns more for the same lean. Wedges count too'),
  num('height', 'Ride height', 30, 85, 0.5, 'mm', 'Bolts to axle. Higher tips over into a lean more easily'),
  num('rake', 'Rake', -5, 15, 0.1, 'mm', 'How far the axle sits off the pivot line, toward the road. It does not change the turn for a lean, but how hard the board leans in and stands up again'),
  num('hanger', 'Hanger width', 85, 190, 1, 'mm', 'Narrow is quicker from edge to edge and lifts a wheel sooner'),
  num('riser', 'Riser', 0, 13, 0.5, 'mm'),
];
/* `height` above is what these add up to; moving it moves the baseplate's pivot */
export const MEASURES = [num('offset', 'Axle offset', -6, 22, 0.1, 'mm', 'Along the pivot line'), num('kpb', 'Kingpin to baseplate', 20, 44, 0.1, 'mm'), num('bpa', 'Baseplate to pivot axis', 5, 45, 0.1, 'mm'), num('gap', 'Between bushings', 2, 14, 0.1, 'mm'), pick('seat', 'Bushing seat', [['cb', 'Cup'], ['chamfer', 'Chamfer'], ['flat', 'Flat']])];
export const STACK = [num('nut', 'Kingpin nut', 0, 16, 1, 'turn', 'Tighter squeezes the bushings before you lean on them'), pick('tall', 'Bushing height', [['standard', 'Standard'], ['tall', 'Tall']])];
export const BUSHING = [
  num('duro', 'Hardness', 70, 100, 1, 'A'), pick('shape', 'Shape', [['cone', 'Cone'], ['barrel', 'Barrel'], ['fatcone', 'Fat cone'], ['chubby', 'Chubby'], ['eliminator', 'Stepped']]),
  num('dia', 'Diameter', 20, 28, 0.5, 'mm', 'Wider is much stiffer and stops the lean sooner'), num('reb', 'Rebound', 20, 95, 1, '%', 'High springs you back up, low swallows wobbles'),
  pick('washer', 'Washer', [['small_flat', 'Small flat'], ['large_flat', 'Large flat'], ['cup', 'Cup'], ['large_cup', 'Large cup']]),
];
export const WHEELS = [
  num('dia', 'Diameter', 58, 85, 0.5, 'mm'), num('patch', 'Contact patch', 28, 75, 1, 'mm'), num('duro', 'Hardness', 72, 92, 1, 'A', 'Softer grips more and rolls slower'),
  pick('lip', 'Lips', [['square', 'Square'], ['thin_square', 'Thin square'], ['beveled', 'Beveled'], ['round', 'Round']]), num('core', 'Core', 0, 100, 5, '%', '0 in the middle, 100 at the inner edge'), num('reb', 'Rebound', 40, 95, 1, '%'),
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
  const truck = (t) => ({ angle: t.angleDeg + (t.wedgeDeg || 0), rake: r2(t.rake / MM), hanger: r2(t.hangerWidth / MM), riser: r2((t.riser || 0) / MM), offset: r2(t.axleOffset / MM), kpb: r2(t.kpToBp / MM), bpa: r2(t.bpToPa / MM), gap: r2(t.distBetweenBushings / MM), seat: t.seat, nut: round(t.preload / 0.02, 1), tall: t.bushingHeight, bs: side(t.bs), rs: side(t.rs) });
  const w = spec.wheels, d = spec.deck;
  return { name: '', shape, length: round(d.length / IN, 0.25), width: round(d.widthMid / IN, 0.125), wb: r2(d.wheelbaseInner / IN), holesF: 0, holesR: 0, stiff: round(clamp((d.torsionStiff - 400) / 15, 0, 100), 5), front: truck(spec.front), rear: truck(spec.rear), wheels: { dia: r2(w.diameter / MM), patch: r2(w.contactPatch / MM), duro: w.duroA, lip: w.lipProfile, core: w.coreOffsetPct, reb: r2(w.rebound * 100) } };
}
/* the board one starts from, by its shape, and how firmly its bushings hold the rider it was set up for (165 lb on the first two): the measure for every other weight (bushingsFor) */
const RAW = { double: buildOf(PRESETS.cruiser, 'double'), single: buildOf(PRESETS.freeride, 'single'), none: buildOf(PRESETS.ryan_zm1, 'none') }, FOR = { double: 165, single: 165, none: STOCK_LB }, START = {}, HOLD = {};
/** The shape of deck each ready-made board has. */
export const SHAPE_OF = { ryan_zm1: 'none', adrien_ap1: 'none', freeride: 'single', cruiser: 'double' };
export const freshBuild = (shape = 'none') => structuredClone(START[shape] || START.none || RAW.none);
/** Whatever was kept, made a whole board: missing or damaged parts come from the board one starts with. */
export function cleanBuild(o) {
  const b = freshBuild(o?.shape); b.name = cleanName(o?.name);
  for (const [path, f] of FIELDS) at(b, path)[f.key] = fit(f, at(o, path)?.[f.key], at(b, path)[f.key]);
  return b;
}
export const pack = (b) => FIELDS.map(([path, f]) => { const v = at(b, path)[f.key]; return f.list ? f.list.findIndex((q) => q[0] === v) : v; });
export function unpack(a) { const b = freshBuild('none'); FIELDS.forEach(([path, f], i) => { at(b, path)[f.key] = f.list ? (f.list[a[i]] || f.list[0])[0] : a[i]; }); return b; }

/** The board as hardware.js mounts it. Weights of the parts come from their size, fitted to the ready-made ones. */
export function specOf(b, lb = STOCK_LB) {
  const side = (q) => ({ duroA: q.duro, shape: q.shape, washer: q.washer, rebound: q.reb / 100, diameter: q.dia * MM });
  const truck = (t) => ({ type: 'RKP', angleDeg: t.angle, wedgeDeg: 0, hangerWidth: t.hanger * MM, rake: t.rake * MM, axleOffset: t.offset * MM, kpToBp: t.kpb * MM, bpToPa: t.bpa * MM, innerBoltToKp: 26 * MM, riser: t.riser * MM, support: t.seat === 'flat' ? 'dual_spherical' : 'standard', seat: t.seat, bushingHeight: t.tall, distBetweenBushings: t.gap * MM, mass: 0.3 + t.hanger * MM, maxLeanDeg: 23, bs: side(t.bs), rs: side(t.rs), preload: t.nut * 0.02 });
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
  const f = truckSteer(hw.front, phi), r = truckSteer(hw.rear, phi), t = tanOf(f.delta) + tanOf(r.delta); return t > 1e-6 ? hw.wheelbaseAxle / t : Infinity;
}
const tanOf = (a) => Math.tan(a); // shown only, never ridden
const DEG = Math.PI / 180;
/** For the page: lengths in inches and mm as riders say them. hold: how many times over the bushings carry you upright with your feet still: under 1 the board flops over to one side. */
export function facts(b, lb = STOCK_LB) {
  const hw = mountBoard(specOf(b, lb)), N = (lb * LB + hw.mass) * 9.81, share = hw.lr / hw.wheelbaseAxle, tip = N * (share * hw.front.leverArm + (1 - share) * hw.rear.leverArm);
  return { hw, axles: hw.wheelbaseAxle / IN, heights: [hw.front.rideHeight / MM, hw.rear.rideHeight / MM], deck: hw.deck.deckHeight / MM, turn: (deg) => turnRadius(hw, deg * DEG), front: hw.frontSteerShare, hold: (hw.front.bush.k1 + hw.rear.bush.k1) / Math.max(1, tip), most: Math.min(hw.front.bush.maxLeanRad, hw.rear.bush.maxLeanRad) / DEG, weightFront: share };
}
/** Ride height of one truck in mm, and the same truck with another one: the pivot in its baseplate moves. */
export const heightOf = (t) => { const a = t.angle * DEG; return t.riser + t.bpa + t.kpb * Math.cos(a) + t.offset * Math.sin(a) + t.rake * Math.cos(a); };
export const withHeight = (t, h) => clamp(r2(t.bpa + h - heightOf(t)), 5, 45);
/** Bushings for a weight: all four harder or softer by the same amount, until they hold this rider as the board one starts from holds 200 lb. */
export function bushingsFor(b, lb) {
  const goal = HOLD[b.shape]; let best = b, miss = Infinity;
  for (let d = -30; d <= 30; d++) {
    const q = structuredClone(b); for (const e of ENDS) for (const s of SIDES) q[e][s].duro = clamp(b[e][s].duro + d, 70, 100);
    const m = Math.abs(facts(q, lb).hold - goal) + 1e-4 * Math.abs(d); if (m < miss) { miss = m; best = q; }
  }
  return best;
}
for (const k in RAW) HOLD[k] = facts(RAW[k], FOR[k]).hold;
HOLD.double = HOLD.single; RAW.double.rear.angle = 44; /* 50 and 50 swung out of slides in the tests; a tamer back truck is what riders put there too */ for (const k in RAW) START[k] = FOR[k] === STOCK_LB ? RAW[k] : bushingsFor(RAW[k], STOCK_LB); // the double kick's own were so soft that hard turns at 40 mph threw him

