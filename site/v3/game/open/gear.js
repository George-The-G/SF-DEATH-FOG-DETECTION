/* What the skater page offers (wardrobe.js): clothes and helmet, the board and how it is set up, and the skater. One table, TABS, says everything: what a row is called, what can be
   chosen, what it starts as, and so what a kept choice may be. No DOM. Where the choices go:
     wearOf   the drawing: colours and `kit`, read by render/entities.js
     rideOf   the ride: plain numbers on body.s (skater/player.js), saved and replayed with it
     styleOf  the way he moves: fields of STYLE in render/pose.js. Drawing only
   lookOf   what the others online are told of it, and cleanLook what the relay lets through (docs/game/NETWORK.md); wornOf makes the drawing of it on their side
   jacket, deck, stance and wheels were there before the page and are kept where they were, in `look` (me.js); two of them are won with stars.
   Everything starts as the skater was drawn and rode before there was a page. */
import { SETUPS } from '../skater/setups.js';
import { PRESETS, applySliders } from '../skater/hardware.js';
import { facts } from '../skater/workshop.js';

const PAINT = [['black', 'Black', 0x1c1f26], ['grey', 'Grey', 0x7d8590], ['white', 'White', 0xf2f2f2], ['navy', 'Navy', 0x1d2b52], ['blue', 'Blue', 0x2f5fb8], ['teal', 'Teal', 0x2fae9f], ['green', 'Green', 0x3f8f4b], ['yellow', 'Yellow', 0xf2c531], ['orange', 'Orange', 0xff7a2f], ['red', 'Red', 0xd03a34], ['pink', 'Pink', 0xf07ab5], ['purple', 'Purple', 0x7a55d6]];
const some = (...ids) => ids.map((id) => PAINT.find((q) => q[0] === id));
const NONE = ['none', 'None', null];
const SKIN = [['s1', 'Skin 1', 0xf6d3b8], ['s2', 'Skin 2', 0xe2a77a], ['s3', 'Skin 3', 0xc68655], ['s4', 'Skin 4', 0x9a5f3a], ['s5', 'Skin 5', 0x6e4128], ['s6', 'Skin 6', 0x472a1c]];
const HAIR = [['black', 'Black', 0x17130f], ['brown', 'Brown', 0x4a2f1c], ['ginger', 'Ginger', 0xa84f20], ['blond', 'Blond', 0xd9b36a], ['grey', 'Grey', 0xa9a9a9], ['blue', 'Blue', 0x3a7be0], ['pink', 'Pink', 0xff5ec8], ['green', 'Green', 0x4fd07a]];
/** Boards by number, as in s.ride of skater/player.js. trucks: where the Trucks slider goes when one is picked. */
export const BOARDS = [['plain', 'Cruiser', 0.3, 'Long and calm, kicks at both ends'], ['kick', 'Freeride', SETUPS.kick.trucks, 'Shorter, comes round more easily'], ['race', 'Race', SETUPS.race.trucks, 'Shortest, steers from the front']];

/* the top and the deck: [id, name, colour, stars needed] */
export const JACKETS = [['orange', 'Orange', 0xff7a2f, 0], ['teal', 'Teal', 0x35c7b8, 0], ['rose', 'Rose', 0xe0527a, 0], ['violet', 'Violet', 0x8d6cf0, 5], ['lime', 'Lime', 0x9be04a, 12], ['ice', 'Ice', 0xcfefff, 25], ['gold', 'Gold', 0xffc83d, 45]];
export const DECKS = [['maple', 'Maple', 0xefe6cf, 0], ['red', 'Red', 0xe0403a, 0], ['blue', 'Blue', 0x3a7be0, 3], ['green', 'Green', 0x37c26b, 8], ['pink', 'Hot pink', 0xff5ec8, 18], ['cyan', 'Neon', 0x5ef2ff, 35]];

/* rows. kind: 'pick' (words), 'color' (patches), 'range' (0 to 1, ends: a word for each end). from: what it starts as. old: kept in `look`. when: shown only then. only: with that part of the game (F), and so the fourth word of a choice. own: not while the realistic skater rides a real board, which has its own. say: a line under it. head: a heading above it. then: 'weight', the workshop's own row for it comes after this one (bench.js) */
const FIT = [['baggy', 'Baggy'], ['relaxed', 'Relaxed'], ['fitted', 'Fitted']], EDGE = [['open', 'Open'], ['rib', 'Ribbed'], ['elastic', 'Elastic'], ['cord', 'Cinched']], clothed = (g) => g.top !== 'suit', by = (at, o) => (g) => o[g[at]] ?? o.else; // how clothes sit, and what holds their edges (render/garments.js)
export const TABS = [
  /* usual: what a row is while nobody has chosen (null): as the garment itself is cut. Lengths are 0 to 1, see ENDS in render/garments.js */
  { id: 'look', name: 'Look', rows: [
    { key: 'helmet', name: 'Helmet', kind: 'pick', from: 'half', list: [['half', 'Open'], ['full', 'Full face'], ['beanie', 'Beanie'], ['cap', 'Cap'], ['none', 'None']] },
    { key: 'hat', name: 'Helmet colour', kind: 'color', from: 'navy', list: PAINT, when: (g) => g.helmet !== 'none' },
    { key: 'hair', name: 'Hair', kind: 'color', from: 'brown', list: HAIR, when: (g) => g.helmet === 'none' },
    { key: 'glasses', name: 'Glasses', kind: 'pick', from: 'none', list: [['none', 'None'], ['shades', 'Shades']], when: (g) => g.helmet !== 'full' },
    { key: 'skin', name: 'Skin', kind: 'color', from: 's2', list: SKIN },
    { key: 'top', name: 'Top', kind: 'pick', from: 'hoodie', list: [['hoodie', 'Hoodie'], ['tee', 'T-shirt'], ['shell', 'Windbreaker', null, 'cloth'], ['open', 'Open jacket', null, 'cloth'], ['suit', 'Race leathers']], head: 'Clothes' },
    { key: 'fit', name: 'Top fit', kind: 'pick', from: 'baggy', only: 'cloth', list: FIT, when: clothed, say: () => 'Closer clothes flap less' },
    { key: 'neck', name: 'Neckline', kind: 'pick', from: null, usual: by('top', { hoodie: 'hood', shell: 'collar', else: 'crew' }), only: 'cloth', list: [['hood', 'Hood'], ['collar', 'Collar'], ['crew', 'Crew'], ['vee', 'V-neck'], ['scoop', 'Scoop']], when: clothed },
    { key: 'toplen', name: 'Top length', kind: 'range', from: null, usual: (g) => (g.hem === 'raw' ? 0.2 : by('top', { hoodie: 0.7, tee: 0.75, open: 0.75, else: 0.7 })(g)), only: 'cloth', ends: ['Cropped', 'Long'], when: clothed },
    { key: 'sleeves', name: 'Sleeve length', kind: 'range', from: null, usual: by('top', { tee: 0.2, else: 1 }), only: 'cloth', ends: ['None', 'Full'], when: clothed },
    { key: 'cuffs', name: 'Cuffs', kind: 'pick', from: 'open', only: 'cloth', list: EDGE, when: clothed, say: (g) => ({ open: 'Hang free and flap', rib: 'A knitted band, close to the wrist', elastic: 'Held tight, the sleeve billows above', cord: 'Held tight, and the cloth beyond it flaps' })[g.cuffs] },
    { key: 'hem', name: 'Bottom edge', kind: 'pick', from: 'open', only: 'cloth', list: [...EDGE, ['raw', 'Crop top']], when: clothed, say: (g) => (g.hem === 'raw' ? 'Cut off with scissors, badly. Length says how high' : '') },
    { key: 'jacket', name: 'Top colour', kind: 'color', from: 'orange', old: true, list: JACKETS },
    { key: 'legs', name: 'Bottoms', kind: 'pick', from: 'long', list: [['long', 'Trousers'], ['shorts', 'Shorts']], when: (g) => g.top !== 'suit' },
    { key: 'legfit', name: 'Bottoms fit', kind: 'pick', from: 'baggy', only: 'cloth', list: FIT, when: clothed },
    { key: 'rise', name: 'Waistline', kind: 'range', from: null, usual: () => 0.4, only: 'cloth', ends: ['Low', 'High'], when: clothed },
    { key: 'leglen', name: 'Leg length', kind: 'range', from: null, usual: by('legs', { shorts: 0.3, else: 1 }), only: 'cloth', ends: ['Short', 'Full'], when: clothed },
    { key: 'shape', name: 'Leg shape', kind: 'range', from: null, usual: () => 0.5, only: 'cloth', ends: ['Tapered', 'Flared'], when: clothed },
    { key: 'ankles', name: 'Leg ends', kind: 'pick', from: 'open', only: 'cloth', list: EDGE, when: clothed },
    { key: 'pants', name: 'Bottoms colour', kind: 'color', from: 'blue', list: PAINT, when: (g) => g.top !== 'suit' },
    { key: 'fabric', name: 'Fabric', kind: 'pick', from: 'medium', only: 'cloth', list: [['medium', 'Medium'], ['heavy', 'Heavy'], ['extra', 'Extra heavy']], when: (g) => g.top !== 'suit', say: () => 'Heavier hangs thicker and swings more slowly' },
    { key: 'shoes', name: 'Shoes', kind: 'color', from: 'white', list: PAINT },
    { key: 'gloves', name: 'Slide gloves', kind: 'color', from: 'black', list: [NONE, ...some('black', 'white', 'red', 'orange', 'yellow', 'green', 'blue')], head: 'Gloves and pads' },
    { key: 'pads', name: 'Knee pads', kind: 'color', from: 'none', list: [NONE, ...some('black', 'white', 'red', 'orange', 'yellow', 'green', 'blue')] },
  ] },
  { id: 'board', name: 'Board', rows: [
    { key: 'setup', name: 'Ready-made boards', kind: 'pick', from: 'ryan_zm1', only: 'sim2', list: [['ryan_zm1', 'Race ZM-1'], ['adrien_ap1', 'Race AP1'], ['freeride', 'Freeride'], ['cruiser', 'Cruiser'], ['own', 'Sliders']], say: (g) => (g.setup === 'own' ? '' : 'Set up like real ones, but for now they ride with the axles 1.8 in further apart than drawn') },
    { key: 'board', name: 'Board', kind: 'pick', own: true, from: 'plain', list: BOARDS.map(([id, name]) => [id, name]), say: (g) => BOARDS.find((b) => b[0] === g.board)[3] },
    { key: 'trucks', name: 'Trucks', kind: 'range', own: true, from: 0.3, ends: ['Loose', 'Tight'], say: () => 'Loose answers a small lean. Tight wants more of your weight. Get low to steady either' },
    { key: 'rebound', name: 'Bushings', kind: 'range', own: true, from: 0.5, ends: ['Dead', 'Lively'], say: () => 'Lively ones stand the board up again by themselves' },
    { key: 'wheels', name: 'Wheels', kind: 'range', own: true, old: true, ends: ['Grippy', 'Slidy'] },
    { key: 'deck', name: 'Deck colour', kind: 'color', from: 'maple', old: true, list: DECKS, head: 'Colours' },
    { key: 'wheelColor', name: 'Wheel colour', kind: 'color', from: 'white', list: PAINT },
    { key: 'truckColor', name: 'Truck colour', kind: 'color', from: 'grey', list: some('grey', 'black', 'white', 'yellow', 'red', 'blue', 'purple') },
  ] },
  { id: 'skater', name: 'Skater', rows: [
    { key: 'height', then: 'weight', name: 'Height', kind: 'range', from: 0.65, ends: ['Short', 'Tall'], say: (g) => `${feetOf(g)}. How tall you look; the ride stays the same` },
    { key: 'strength', name: 'Strength', kind: 'range', from: 0.5, ends: ['Light', 'Strong'], say: () => 'How hard you throw the board into a slide, and from one side to the other' },
    { key: 'skill', name: 'Skill', kind: 'range', from: 0.55, ends: ['New', 'Expert'], say: () => 'How practised you are' },
    { key: 'push', name: 'Top push speed', kind: 'range', from: 0.5, ends: ['10 mph', '30 mph'], only: 'sim2', say: (g) => `Pushing takes you up to ${Math.round(pushMph(g))} mph. Hills take you faster` },
    { key: 'tension', name: 'Tension', kind: 'range', from: 0.5, ends: ['Loose', 'Locked in'], only: 'sim2', say: () => 'How much your arms and legs swing before they settle; back and neck stay firm. You tense and loosen by yourself around it' },
    { key: 'stance', name: 'Stance', kind: 'pick', old: true, head: 'Feet', say: () => 'Goofy has the right foot in front, regular the left' },
    { key: 'width', name: 'Feet apart', kind: 'range', bolts: true, from: 1, ends: ['Narrow', 'Wide'], say: () => 'How far apart you stand on the deck' },
    { key: 'front', name: 'Front foot', kind: 'range', from: 0.5, ends: ['Forward', 'Across'], say: () => 'Which way it points: along the board or across it' },
    { key: 'back', name: 'Back foot', kind: 'range', from: 0.5, ends: ['Angled', 'Across'], say: () => 'Which way it points: a little ahead or straight across' },
    { key: 'arms', name: 'Arms', kind: 'range', from: 0.5, ends: ['Quiet', 'Wild'], say: () => 'How much they swing and reach out', head: 'Style' },
    { key: 'wind', name: 'In the wind', kind: 'range', from: 0.5, ends: ['Relaxed', 'Tucked'], say: () => 'How far you fold and pull your arms in at speed' },
    { key: 'graze', name: 'Near miss', kind: 'range', from: 0.35, only: 'sim2', ends: ['Never', 'Always'], say: (g) => (g.graze < 0.005 ? 'Keeps his hands to himself' : `Passing close to a car, a bus or a wall, his hand glides along it ${g.graze > 0.995 ? 'every time' : `about ${Math.round(g.graze * 100)} % of the time`}. Only how it looks`) },
    { key: 'kick', name: 'Slide entry', kind: 'range', from: 0.65, ends: ['Smooth', 'Hard'], say: () => 'How sharply your body moves into a slide. Only how it looks' },
  ] },
];
const ROWS = TABS.flatMap((t) => t.rows), NEW = ROWS.filter((r) => !r.old), row = (key) => ROWS.find((r) => r.key === key);
export const FRESH = Object.fromEntries(NEW.map((r) => [r.key, r.from]));

/** Is v something this row can be? Numbers are brought into range; anything unknown becomes what the row starts as. */
export function allowed(key, v) { const r = row(key); if (r.usual && (v === null || v === undefined)) return null; if (r.kind === 'range') return typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : r.from; return r.list.some((q) => q[0] === v) ? v : r.from; }
/** What a row shows: what was chosen, or how the garment is cut. */
export const shownAs = (g, r) => g[r.key] ?? (r.usual ? r.usual(g) : r.from);
/** Another garment comes as it is cut: what is let go of then. */
export const RECUT = { top: ['neck', 'toplen', 'sleeves'], legs: ['leglen', 'shape', 'rise'] };
/** What was kept, made whole: any age, damaged or missing. */
export const gearOf = (o) => Object.fromEntries(NEW.map((r) => [r.key, allowed(r.key, o ? o[r.key] : undefined)]));

const hex = (key, id) => row(key).list.find((q) => q[0] === id)[2];
/* how tall he is. The figure everybody has is 5'10", at 0.65 on the slider: what was kept before this was his own height still gives that */
const inchesOf = ({ height: h }) => (h < 0.65 ? 58 + (12 * h) / 0.65 : 70 + (8 * (h - 0.65)) / 0.35);
const feetOf = (g) => { const n = Math.round(inchesOf(g)); return `${Math.floor(n / 12)}'${n % 12}"`; };
/** For the drawing: { tall, pants, hat, skin, kit }. tall: his size, 1 for the usual (render/tall.js). The colours are those every skater has; kit only the player's own has. */
export function wearOf(g) {
  const hair = hex('hair', g.hair);
  return { tall: inchesOf(g) / 70, pants: hex('pants', g.pants), hat: g.helmet === 'none' ? hair : hex('hat', g.hat), skin: hex('skin', g.skin),
    kit: { helmet: g.helmet, hair, glasses: g.glasses, top: g.top, legs: g.legs, fabric: g.fabric, fit: g.fit, cuffs: g.cuffs, hem: g.hem, legfit: g.legfit, ankles: g.ankles, neck: g.neck, toplen: g.toplen, sleeves: g.sleeves, rise: g.rise, leglen: g.leglen, shape: g.shape, gloves: hex('gloves', g.gloves), pads: hex('pads', g.pads), shoes: hex('shoes', g.shoes), board: g.board, wheels: hex('wheelColor', g.wheelColor), trucks: hex('truckColor', g.truckColor) } };
}
/** The board that is drawn for each real one. */
export const DRAWN = { ryan_zm1: 'race', adrien_ap1: 'race', freeride: 'kick', cruiser: 'plain' };
/** And for each shape of deck in the workshop. */
export const DRAWN_AS = { none: 'race', single: 'kick', double: 'plain' };
/** A board from the workshop for the drawing (render/kit.js), in metres: deck, where the axles are from its middle, wheels, half the track, and tan of each truck's angle: how much its axle steers for a lean. */
export function builtOf(b, lb) {
  const { hw } = facts(b, lb), end = (t, x) => ({ x, half: t.trackWidth / 2, steer: t.tanTheta });
  return { long: b.length * 0.0254, wide: b.width * 0.0254, front: end(hw.front, hw.lf), rear: end(hw.rear, hw.lr), wheel: [hw.wheel.diameter, hw.wheel.patch] };
}
/** Which real board he rides (PRESETS in skater/hardware.js), null for his own. Only with sim2. */
export const setupOf = (g) => ({ preset: g.setup === 'own' ? null : g.setup });
const pushMph = (g) => 10 + 20 * g.push;
/** For the ride: numbers on body.s. Strength is a factor, 1 in the middle, and from half to twice that (opt.body in skater/slide.js). */
export const rideOf = (g) => ({ trucks: g.trucks, rebound: g.rebound, ride: BOARDS.findIndex((b) => b[0] === g.board), strength: 0.5 * 4 ** g.strength, pushTop: pushMph(g) * 0.44704, skill: g.skill, arms: g.arms, damp: g.tension < 0.5 ? 0.6 + 0.8 * g.tension : 2.6 ** (2 * g.tension - 1) }); // 1 in the middle: the body the controller learned to ride
/** With others everyone rides the same board (or the ready-made or own one they picked, which is handed in with the run), as strong as the next and in the same clothes, so that the relay can ride a run again: app.js and server/relay/check.mjs set it. */
export const TOGETHER = Object.freeze({ slick: 0.4, strength: 1, trucks: 0.3, rebound: 0.5, ride: 0, pushTop: rideOf(FRESH).pushTop, skill: rideOf(FRESH).skill, arms: rideOf(FRESH).arms, damp: 1 }); // everything of rideOf but the stance: what is left out keeps the value from before he went online, and the check refuses his run
const HW_BY_BOARD = { plain: PRESETS.cruiser, kick: PRESETS.freeride, race: PRESETS.ryan_zm1 };
/** Map simple Board tab selections & sliders cleanly onto a full physical HardwareSpec for sim2.js (real gear presets supported via g.realPreset). */
export function hardwareForGear(g, wheelSlick = null) {
  const base = (g?.realPreset && PRESETS[g.realPreset]) || HW_BY_BOARD[g?.board] || PRESETS.cruiser;
  const slick = wheelSlick != null ? wheelSlick : (typeof g?.wheels === 'number' ? g.wheels : null);
  return applySliders(base, { trucks: g?.trucks ?? null, rebound: g?.rebound ?? null, slick });
}
/** Map rider clothing & helmet (`kit` from wearOf) onto realistic aerodynamic drag endpoints { tuckCdA, standCdA } (m^2).
    Race leathers + full-face aero helmet tuck cleaner (~0.175 m^2) and brake less (~0.78 m^2) than a baggy hoodie (~0.255 / 1.14 m^2). */
export function aeroForOutfit(kit) {
  if (!kit) return { tuckCdA: 0.21, standCdA: 0.94 };
  let tuck = 0.215, stand = 0.95;
  if (kit.top === 'suit') { tuck -= 0.032; stand -= 0.14; }
  else if (kit.top === 'hoodie' || kit.top === 'shell' || kit.top === 'open') { tuck += 0.030; stand += 0.15; }
  if (kit.top !== 'suit') {
    if (kit.legs === 'shorts') { tuck -= 0.006; stand -= 0.04; }
    else if (kit.legs === 'long') { tuck += 0.008; stand += 0.04; }
  }
  if (kit.helmet === 'full') { tuck -= 0.008; stand -= 0.03; }
  else if (kit.helmet === 'beanie' || kit.helmet === 'cap') { tuck += 0.005; stand += 0.02; }
  return { tuckCdA: tuck, standCdA: stand };
}
const mix = (a, b, v) => a + (b - a) * v;
/** For the way he moves. Past these ends joints bend further than they do in the fastest slides of the figure everybody has (tests_js/game/gear.test.mjs). */
export const styleOf = (g) => ({ nerve: 1.5 * 0.17 ** g.skill, loose: g.arms - Math.max(0, g.arms - 0.5) * 0.4, ride: 0.8715, slip: 2 * g.wind, bow: Math.min(36, 48 * g.wind), kick: 1.5 * g.kick, graze: g.graze, feet: mix(0.2, 0.26, g.width), front: mix(30, 60, g.front), back: mix(70, 95, g.back) });

// @sec: seen by others online
/* everything that can be seen on somebody else. Left out: what only the ride feels, which is the same for everybody online, and the stance, which every pose says already */
const SEEN = ROWS.filter((r) => r.list || r.usual || TABS[2].rows.includes(r)).filter((r) => !['stance', 'strength', 'push', 'setup'].includes(r.key));
/** A look as it travels: only what differs from what everybody starts with, each a word or a number this table knows. Whatever else is in o is left out, so the relay runs it on what strangers send. Stars are not checked: they are kept on the device. */
export function cleanLook(o) {
  const out = {}; if (o && typeof o === 'object') for (const r of SEEN) { const v = allowed(r.key, o[r.key]) === null ? null : r.kind === 'range' ? Math.round(allowed(r.key, o[r.key]) * 100) / 100 : allowed(r.key, o[r.key]); if (v !== r.from) out[r.key] = v; }
  return out;
}
/** g: every choice by its key, those in `look` too. */
export const lookOf = cleanLook;
const worn = new WeakMap();
/** For the drawing of somebody else: { color, deck, tall, pants, hat, skin, kit, style }. The same object for the same look, for it is asked for every frame. */
export function wornOf(look) {
  let w = worn.get(look); if (!w) { const g = gearOf(look); worn.set(look, w = { color: hex('jacket', allowed('jacket', look.jacket)), deck: hex('deck', allowed('deck', look.deck)), ...wearOf(g), style: styleOf(g) }); }
  return w;
}
