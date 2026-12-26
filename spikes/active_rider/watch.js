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
  // the other thumb rests there before the slide, and says which grab by where it is moved
  ...Object.fromEntries([['Melon', 1, []], ['Stalefish', 1, [[45, 0, 150]]], ['Indy', -1, [[-45, 0, 150]]], ['Nose grab', -1, [[0, 60, 150]]], ['Tail grab', 1, [[0, -60, 150]]]].map(([k, side, to]) => [k, { v: 13, ticks: 240, strokes: [
    { from: 300, at: 'deck', flips: true, path: [[0, 0], [0, 0.8, 300], [0, 0.8, 500], [1.05 * side, 0.8, 110], [1.05 * side, 0.8, 1100], [0, 0.6, 260], [0, 0, 250]], hold: 100 }, { from: 650, at: 'other', flips: true, side, path: [[0, 0], [0, 0, 700], ...to.map(([x, y, ms]) => [x, y, ms])], hold: to.length ? 900 : 1050 }] }])),
  Pivot: { v: 2.4, ticks: 210, strokes: [{ from: 500, at: 'deck', path: [[0, 0], [0.95, -0.7, 220]], hold: 1500 }] },
  Manual: { v: 6, ticks: 230, note: 'No thumb move for this yet' },
  'Run it out': trick('ollie', { v: 5, ticks: 260, bad: 1, note: STAGED }), 'Knee slide': trick('ollie', { v: 10, ticks: 400, bad: 1, note: STAGED }),
  'Sit down': { v: 11, ticks: 400, bad: 2, note: STAGED, strokes: [{ from: 450, at: 'deck', path: [[0, 0], [1.2, -0.15, 120]], hold: 1100 }] },
};

/* what to do, step by step: [ms from which it is the one, words]. Sides are for a goofy rider's heels and toes, which a slide to the right and to the left are; a regular rider's are the other way round */
const trickHow = (last) => [[120, 'Slide your thumb forward: he crouches'], [440, 'Lift it'], [690, last]];
const grabHow = (edge, move) => [[300, 'Thumb forward, so he is low'], [650, 'Rest your other thumb anywhere on the screen'], [1100, `Quick swipe to ${edge}, and stay there`], ...(move ? [[1350, move]] : [[1350, 'Keep it still']]), [2250, 'Lift the other thumb, then ease back']];
export const HOW = {
  Push: [[0, 'Swipe down at the side of the screen, on the side of his back foot'], [1600, 'A longer swipe is a bigger push'], [2950, 'All the way down: the biggest push, drawn out']],
  'Mongo push': [[0, 'Swipe down on the other side: his front foot pushes'], [1650, 'A longer swipe is a bigger push']],
  Ollie: trickHow('Flick straight up over the line and let go'), 'Ollie 180': trickHow('Flick up over the line, then hold to a side'), Kickflip: trickHow('Flick up and to a side, over the line, and let go'), Heelflip: trickHow('Flick up and to the other side, and let go'),
  'Shove-it': trickHow('Flick flat to a side, above the line, and let go'), '360 flip': trickHow('Flick flat to the other side, above the line, and let go'), Impossible: trickHow('Flick up and straight back down, and let go'),
  Melon: grabHow('his heelside'), Stalefish: grabHow('his heelside', 'Move the other thumb right'), Indy: grabHow('his toeside', 'Move the other thumb left'), 'Nose grab': grabHow('his toeside', 'Move the other thumb up'), 'Tail grab': grabHow('his heelside', 'Move the other thumb down'),
  Pivot: [[0, 'Roll slowly'], [480, 'Thumb back and out to a side, and hold: the nose comes up and he swings round']],
  Manual: [[0, 'There is no thumb move for this yet']],
  'Run it out': [[0, 'A bad landing at low speed: he steps off and runs. Nothing to do']], 'Knee slide': [[0, 'A bad landing at speed: he goes down on his knee pads. Nothing to do']], 'Sit down': [[0, 'A heelside slide that gets away: he sits down into the hill. Nothing to do']],
};
