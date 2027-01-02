/* Parts of a board by themselves: one deck, one truck, the bushings of one truck, one set of wheels. Ready-made ones to start from, and any a player keeps under a name of his own, to put on any board. No DOM.
     take(kind, build, end) -> the part as it sits on a board, plain numbers; putOn(kind, build, end, part) -> another build with it on. end: 'front' or 'rear', for trucks and bushings
   READY = { kind: [[id, name, part, real]] }; real: true for one that can be bought. Real trucks: skater/real_trucks.js, real wheels: skater/real_wheels.js, where each number comes from too. What a part leaves out is as on the board one starts from, so a line needs only what was measured.
   Not in a part, because it belongs to the board or to him: risers (they go by the wheels), where his feet stand, weights under the deck, how worn the wheels are. */
import { DECK, TRUCK, MEASURES, STACK, BUSHING, WHEELS, freshBuild, buildOf, cleanBuild, cleanName } from '../skater/workshop.js';
import { PRESETS } from '../skater/hardware.js';
import { REAL_TRUCKS } from '../skater/real_trucks.js';
import { REAL_WHEELS } from '../skater/real_wheels.js';

const keys = (list, ...not) => list.map((f) => f.key).filter((k) => !not.includes(k)), only = (o, l) => Object.fromEntries(l.filter((k) => o?.[k] !== undefined).map((k) => [k, o[k]]));
const DECKS = keys(DECK, 'footF', 'footR'), TRUCKS = keys([...TRUCK, ...MEASURES], 'height', 'riser'), STACKS = keys(STACK), RUBBER = keys(BUSHING), ROUND = keys(WHEELS);
/** Each kind: what one is called, and the same with "this" before it. */
export const KINDS = { deck: ['Deck', 'deck'], trucks: ['Truck', 'truck'], bushings: ['Bushings', 'bushings'], wheels: ['Wheels', 'wheels'] };
const KIND = {
  deck: [(b) => only(b, DECKS), (b, e, p) => Object.assign(b, only(p, DECKS))],
  trucks: [(b, e) => only(b[e], TRUCKS), (b, e, p) => Object.assign(b[e], only(p, TRUCKS))],
  bushings: [(b, e) => ({ ...only(b[e], STACKS), bs: only(b[e].bs, RUBBER), rs: only(b[e].rs, RUBBER) }), (b, e, p) => { Object.assign(b[e], only(p, STACKS)); for (const s of ['bs', 'rs']) Object.assign(b[e][s], only(p?.[s], RUBBER)); }],
  wheels: [(b) => only(b.wheels, ROUND), (b, e, p) => Object.assign(b.wheels, only(p, ROUND))],
};
export const take = (kind, b, end = 'front') => KIND[kind][0](b, end);
export function putOn(kind, build, end, part) { const b = cleanBuild(build); KIND[kind][1](b, end, part); return cleanBuild(b); }
/** Whatever was kept or written down, made a whole part: every number there, and within what the workshop allows. */
export const cleanPart = (kind, p) => take(kind, putOn(kind, freshBuild(kind === 'deck' ? p?.shape : 'none'), 'front', p && typeof p === 'object' ? p : {}));
export const samePart = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/* ready-made: the parts of the boards one starts from, so that a new board says which parts it has, and those of the other race board */
const START = { double: freshBuild('double'), single: freshBuild('single'), none: freshBuild('none'), other: buildOf(PRESETS.adrien_ap1, 'none') }, of = (kind, id, name, from, end) => [id, name, cleanPart(kind, take(kind, START[from], end))];
START.other.front.kpo = START.other.rear.kpo = START.none.front.kpo; // where its kingpin really sits, as on every board from here
const pair = (kind) => [of(kind, 'cruiser-f', 'Cruiser front', 'double', 'front'), of(kind, 'cruiser-r', 'Cruiser back', 'double', 'rear'), of(kind, 'freeride-f', 'Freeride front', 'single', 'front'), of(kind, 'freeride-r', 'Freeride back', 'single', 'rear'), of(kind, 'race-f', 'Race front', 'none', 'front'), of(kind, 'race-r', 'Race back', 'none', 'rear')];
export const READY = {
  deck: [of('deck', 'cruiser', 'Cruiser', 'double'), of('deck', 'freeride', 'Freeride', 'single'), of('deck', 'race', 'Race', 'none'), of('deck', 'race-long', 'Race, long', 'other')],
  trucks: [...pair('trucks'), of('trucks', 'race-wide', 'Race front, wide', 'other', 'front'), ...REAL_TRUCKS.map(([id, name, part]) => [id, name, cleanPart('trucks', part), true])],
  bushings: pair('bushings'),
  wheels: [of('wheels', 'cruiser', 'Cruiser', 'double'), of('wheels', 'freeride', 'Freeride', 'single'), of('wheels', 'race', 'Race', 'none'), of('wheels', 'race-soft', 'Race, soft', 'other'), ...REAL_WHEELS.map(([id, name, part]) => [id, name, cleanPart('wheels', part), true])],
};

/** One off the shelf put on. A real truck comes without a riser: its height says all, and the race board's own pad under the back one would tip the board forward. */
export function putReady(kind, build, end, id) { const [, , part, real] = READY[kind].find((q) => q[0] === id), b = putOn(kind, build, end, part); if (real && kind === 'trucks') b[end].riser = 0; return b; }

/** How many of each kind one can keep. */
export const MOST_PARTS = 24;
const list = (kind, o) => { const seen = new Set(); return (Array.isArray(o) ? o : []).map((q) => ({ name: cleanName(q?.name), part: q?.part })).filter((q) => q.name && q.part && typeof q.part === 'object' && !seen.has(q.name) && seen.add(q.name)).slice(0, MOST_PARTS).map((q) => ({ name: q.name, part: cleanPart(kind, q.part) })); };
/** The parts he kept, of any age or damaged: { deck: [{ name, part }], trucks, bushings, wheels }. */
export const cleanParts = (o) => Object.fromEntries(Object.keys(KINDS).map((k) => [k, list(k, o?.[k])]));
