/* The moves to watch on moves.html, as strokes of a thumb (site/v3/game/ui/hand.js). v: m/s at the start, ticks: how long to watch, note: what the picture of the thumb does not say. No DOM, so that the tests can ride them. */
import { NEW_LESSONS } from '../../site/v3/game/ui/lessons.js';

const lesson = (id, from, more) => ({ ...NEW_LESSONS.find((q) => q.id === id), from, ...more });
const low = { from: 120, at: 'deck', path: [[0, 0], [0, 1, 320]], hold: 180 }; // into a tuck, which is kept for a moment after the thumb lifts
const trick = (id, more = {}) => ({ v: 6.5, ticks: 175, strokes: [low, lesson(id, 700)], ...more }), push = (from, px, ms, foot = 1) => ({ from, at: 'side', foot, path: [[0, 0], [0, -px, ms]] });
const STAGED = 'The fall is staged';
export const WATCH = {
  Push: { v: 0, ticks: 330, strokes: [push(400, 60, 90), push(1650, 125, 240), push(3000, 195, 430)] },
  'Mongo push': { v: 0, ticks: 330, strokes: [push(400, 90, 160, -1), push(1700, 125, 240, -1), push(3000, 195, 430, -1)] },
  Ollie: trick('ollie'), 'Ollie 180': trick('spin'), Kickflip: trick('kickflip'), Heelflip: trick('heelflip'), 'Shove-it': trick('shuvit'), '360 flip': trick('treflip'), Impossible: trick('impossible'),
  ...Object.fromEntries([['Melon', 1, []], ['Stalefish', 1, [[45, 0, 90]]], ['Indy', -1, []], ['Nose grab', -1, [[0, 60, 90]]], ['Tail grab', 1, [[0, -60, 90]]]].map(([k, side, to]) => [k, { v: 13, ticks: 230, strokes: [
    { from: 300, at: 'deck', flips: true, path: [[0, 0], [0, 0.8, 300], [1.05 * side, 0.8, 110], [1.05 * side, 0.8, 1000], [0, 0.6, 260], [0, 0, 250]], hold: 100 }, { from: 1050, at: 'other', flips: true, path: [[0, 0], [0, 0, 60], ...to.map(([x, y, ms]) => [x * side, y, ms])], hold: 650 }] }])),
  Pivot: { v: 2.4, ticks: 210, strokes: [{ from: 500, at: 'deck', path: [[0, 0], [0.95, -0.7, 220]], hold: 1500 }] },
  Manual: { v: 6, ticks: 230, note: 'No thumb move for this yet' },
  'Run it out': trick('ollie', { v: 5, ticks: 260, bad: 1, note: STAGED }), 'Knee slide': trick('ollie', { v: 10, ticks: 400, bad: 1, note: STAGED }),
  'Sit down': { v: 11, ticks: 400, bad: 2, note: STAGED, strokes: [{ from: 450, at: 'deck', path: [[0, 0], [1.2, -0.15, 120]], hold: 1100 }] },
};
