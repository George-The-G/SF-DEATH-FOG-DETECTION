/* What the skater page offers (ui/wardrobe.js): clothes and helmet, the board and how it is set up, and the skater. One table, TABS, says everything: what a row is called, what can be
   chosen, what it starts as, and so what a kept choice may be. No DOM. Where the choices go:
     wearOf   the drawing: colours and `kit`, read by render/entities.js
     rideOf   the ride: plain numbers on body.s (skater/player.js), saved and replayed with it
     styleOf  the way he moves: fields of STYLE in render/pose.js. Drawing only
   jacket, deck, stance and wheels were there before the page and are kept where they were, in `look` (me.js); two of them are won with stars.
   Everything starts as the skater was drawn and rode before there was a page. */
import { SETUPS } from '../skater/setups.js';

const PAINT = [['black', 'Black', 0x1c1f26], ['grey', 'Grey', 0x7d8590], ['white', 'White', 0xf2f2f2], ['navy', 'Navy', 0x1d2b52], ['blue', 'Blue', 0x2f5fb8], ['teal', 'Teal', 0x2fae9f], ['green', 'Green', 0x3f8f4b], ['yellow', 'Yellow', 0xf2c531], ['orange', 'Orange', 0xff7a2f], ['red', 'Red', 0xd03a34], ['pink', 'Pink', 0xf07ab5], ['purple', 'Purple', 0x7a55d6]];
const some = (...ids) => ids.map((id) => PAINT.find((q) => q[0] === id));
const NONE = ['none', 'None', null];
const SKIN = [['s1', 'Skin 1', 0xf6d3b8], ['s2', 'Skin 2', 0xe2a77a], ['s3', 'Skin 3', 0xc68655], ['s4', 'Skin 4', 0x9a5f3a], ['s5', 'Skin 5', 0x6e4128], ['s6', 'Skin 6', 0x472a1c]];
const HAIR = [['black', 'Black', 0x17130f], ['brown', 'Brown', 0x4a2f1c], ['ginger', 'Ginger', 0xa84f20], ['blond', 'Blond', 0xd9b36a], ['grey', 'Grey', 0xa9a9a9], ['blue', 'Blue', 0x3a7be0], ['pink', 'Pink', 0xff5ec8], ['green', 'Green', 0x4fd07a]];
/** Boards by number, as in s.ride of skater/player.js. trucks: where the Trucks slider goes when one is picked. */
export const BOARDS = [['plain', 'Cruiser', 0.3, 'Long and calm, kicks at both ends'], ['kick', 'Freeride', SETUPS.kick.trucks, 'Shorter, comes round more easily'], ['race', 'Race', SETUPS.race.trucks, 'Shortest, steers from the front']];

/* rows. kind: 'pick' (words), 'color' (patches), 'range' (0 to 1, ends: a word for each end). from: what it starts as. old: kept in `look`. when: shown only then. say: a line under it */
export const TABS = [
  { id: 'look', name: 'Look', rows: [
    { key: 'helmet', name: 'Helmet', kind: 'pick', from: 'half', list: [['half', 'Open'], ['full', 'Full face'], ['beanie', 'Beanie'], ['cap', 'Cap'], ['none', 'None']] },
    { key: 'hat', name: 'Helmet colour', kind: 'color', from: 'navy', list: PAINT, when: (g) => g.helmet !== 'none' },
    { key: 'hair', name: 'Hair', kind: 'color', from: 'brown', list: HAIR, when: (g) => g.helmet === 'none' },
    { key: 'glasses', name: 'Glasses', kind: 'pick', from: 'none', list: [['none', 'None'], ['shades', 'Shades']], when: (g) => g.helmet !== 'full' },
    { key: 'top', name: 'Top', kind: 'pick', from: 'hoodie', list: [['hoodie', 'Hoodie'], ['tee', 'T-shirt'], ['suit', 'Race leathers']] },
    { key: 'jacket', name: 'Top colour', kind: 'color', old: true },
    { key: 'legs', name: 'Bottoms', kind: 'pick', from: 'long', list: [['long', 'Trousers'], ['shorts', 'Shorts']], when: (g) => g.top !== 'suit' },
    { key: 'pants', name: 'Bottoms colour', kind: 'color', from: 'blue', list: PAINT, when: (g) => g.top !== 'suit' },
    { key: 'gloves', name: 'Slide gloves', kind: 'color', from: 'black', list: [NONE, ...some('black', 'white', 'red', 'orange', 'yellow', 'green', 'blue')] },
    { key: 'pads', name: 'Knee pads', kind: 'color', from: 'none', list: [NONE, ...some('black', 'white', 'red', 'orange', 'yellow', 'green', 'blue')] },
    { key: 'shoes', name: 'Shoes', kind: 'color', from: 'white', list: PAINT },
    { key: 'skin', name: 'Skin', kind: 'color', from: 's2', list: SKIN },
  ] },
  { id: 'board', name: 'Board', rows: [
    { key: 'board', name: 'Board', kind: 'pick', from: 'plain', list: BOARDS.map(([id, name]) => [id, name]), say: (g) => BOARDS.find((b) => b[0] === g.board)[3] },
    { key: 'trucks', name: 'Trucks', kind: 'range', from: 0.3, ends: ['Loose', 'Tight'], say: () => 'Loose turns in at once. Tight is steadier' },
    { key: 'rebound', name: 'Bushings', kind: 'range', from: 0.5, ends: ['Dead', 'Lively'], say: () => 'Lively ones stand the board up again by themselves' },
    { key: 'wheels', name: 'Wheels', kind: 'range', old: true, ends: ['Grippy', 'Slidy'] },
    { key: 'deck', name: 'Deck colour', kind: 'color', old: true },
    { key: 'wheelColor', name: 'Wheel colour', kind: 'color', from: 'white', list: PAINT },
    { key: 'truckColor', name: 'Truck colour', kind: 'color', from: 'grey', list: some('grey', 'black', 'white', 'yellow', 'red', 'blue', 'purple') },
  ] },
  { id: 'skater', name: 'Skater', rows: [
    { key: 'stance', name: 'Stance', kind: 'pick', old: true },
    { key: 'strength', name: 'Strength', kind: 'range', from: 0.5, ends: ['Light', 'Strong'], say: () => 'How hard the board and the body can be thrown about' },
    { key: 'skill', name: 'Skill', kind: 'range', from: 0.55, ends: ['New', 'Expert'], say: () => 'How soon the body settles, and sees a slide coming' },
    { key: 'arms', name: 'Arms', kind: 'range', from: 0.5, ends: ['Quiet', 'Wild'] },
  ] },
];
const ROWS = TABS.flatMap((t) => t.rows), NEW = ROWS.filter((r) => !r.old), row = (key) => ROWS.find((r) => r.key === key);
export const FRESH = Object.fromEntries(NEW.map((r) => [r.key, r.from]));

/** Is v something this row can be? Numbers are brought into range; anything unknown becomes what the row starts as. */
export function allowed(key, v) { const r = row(key); if (r.kind === 'range') return typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : r.from; return r.list.some((q) => q[0] === v) ? v : r.from; }
/** What was kept, made whole: any age, damaged or missing. */
export const gearOf = (o) => Object.fromEntries(NEW.map((r) => [r.key, allowed(r.key, o ? o[r.key] : undefined)]));

const hex = (key, id) => row(key).list.find((q) => q[0] === id)[2];
/** For the drawing: { pants, hat, skin, kit }. The colours are those every skater has; kit only the player's own has. */
export function wearOf(g) {
  const hair = hex('hair', g.hair);
  return { pants: hex('pants', g.pants), hat: g.helmet === 'none' ? hair : hex('hat', g.hat), skin: hex('skin', g.skin),
    kit: { helmet: g.helmet, hair, glasses: g.glasses, top: g.top, legs: g.legs, gloves: hex('gloves', g.gloves), pads: hex('pads', g.pads), shoes: hex('shoes', g.shoes), board: g.board, wheels: hex('wheelColor', g.wheelColor), trucks: hex('truckColor', g.truckColor) } };
}
/** For the ride: numbers on body.s. */
export const rideOf = (g) => ({ trucks: g.trucks, rebound: g.rebound, ride: BOARDS.findIndex((b) => b[0] === g.board), strength: g.strength });
/** For the way he moves. A better skater steadies sooner and is already on the way to the pose he is about to need. */
export const styleOf = (g) => ({ nerve: 1.5 * 0.17 ** g.skill, ahead: Math.min(1, g.skill / 0.55), loose: g.arms });
