/** What a skater does on foot, as data. The rig (rig.js) blends these with the same joints and springs as riding; walk.js places the feet.
    To add a move, add a shape or two to SHAPES and a line to MOVES. How to: docs/game/ANIMATION.md, "On foot". No DOM, no three.js.

    A shape is written once, in metres and degrees: hips [ahead, up, side], chest from the hips [ahead, up, side], turn of [hips, chest],
    hand a and hand b from the chest [out, up, ahead], and look (where the head turns). Side a is the front hand and foot on the board, side b the back ones; side b
    carries the board. Side and turn are positive toward b. '~name' is the same shape with a and b swapped. */
const shape = (hips, chest, turn, a, b, look = 0) => ({ hips, chest, turn, a, b, look });
export const SHAPES = {
  // walking: the longest reach, foot a ahead and landing, and the moment foot b swings past it
  reach: shape([0.01, 0.885, -0.01], [0.05, 0.47, 0], [7, -7], [0.05, -0.50, -0.17], [0.05, -0.47, 0.21]),
  pass: shape([0.02, 0.92, -0.025], [0.05, 0.47, 0.01], [0, 0], [0.04, -0.53, 0.02], [0.04, -0.52, 0.04]),
  // the frames between them (`more` in MOVES): foot a takes the weight and the knee gives; then foot a pushes off, up on its toes
  load: shape([0.0, 0.862, -0.025], [0.065, 0.467, 0.01], [4, -4], [0.05, -0.51, -0.12], [0.05, -0.49, 0.16]),
  pushOff: shape([0.02, 0.925, -0.015], [0.045, 0.472, 0], [-4, 4], [0.04, -0.505, 0.12], [0.05, -0.51, -0.07]),
  // jogging: tipped forward, elbows bent
  jogReach: shape([0.02, 0.84, -0.01], [0.12, 0.46, 0], [10, -11], [0.07, -0.30, -0.10], [0.05, -0.20, 0.27]),
  jogPass: shape([0.03, 0.80, -0.02], [0.12, 0.46, 0.01], [0, 0], [0.07, -0.30, 0.10], [0.07, -0.30, 0.10]),
  jogLoad: shape([0.02, 0.815, -0.02], [0.13, 0.455, 0.01], [6, -7], [0.07, -0.31, -0.01], [0.06, -0.25, 0.20]),
  jogDrive: shape([0.04, 0.845, -0.01], [0.13, 0.46, 0], [-6, 7], [0.06, -0.25, 0.20], [0.07, -0.31, -0.02]),
  // standing about
  stand: shape([0.0, 0.94, 0], [0.01, 0.48, 0], [0, 0], [0.04, -0.53, 0.04], [0.04, -0.52, 0.04]),
  breathe: shape([0.0, 0.94, 0], [0.015, 0.485, 0], [0, 2], [0.05, -0.52, 0.05], [0.04, -0.52, 0.04]),
  restA: shape([0.0, 0.93, -0.06], [0.0, 0.48, 0.035], [-6, 3], [0.05, -0.52, 0.05], [0.05, -0.52, 0.05], 12), // the weight on one leg
  restB: shape([0.0, 0.93, 0.06], [0.0, 0.48, -0.035], [6, -3], [0.05, -0.52, 0.04], [0.05, -0.52, 0.06], -14),
  peek: shape([0.05, 0.885, -0.03], [0.10, 0.47, -0.04], [-14, -30], [0.04, -0.51, 0.05], [0.05, -0.51, 0.0], -42), // leaning out to look up the street
  onHip: shape([0.0, 0.93, -0.05], [0.0, 0.48, 0.03], [-4, 0], [0.07, -0.40, 0.07], [0.05, -0.52, 0.05], 20),
  scratch: shape([0.0, 0.92, 0], [0.03, 0.475, 0], [0, 4], [0.02, 0.17, 0.12], [0.04, -0.52, 0.05], -8),
  phone: shape([-0.01, 0.93, 0.03], [0.05, 0.472, -0.01], [2, 4], [-0.07, -0.17, 0.27], [0.04, -0.52, 0.05], 10),
  phoneFar: shape([0.0, 0.93, 0.03], [0.02, 0.48, -0.01], [0, -6], [0.02, -0.10, 0.34], [0.04, -0.52, 0.05], -30), // holding it up to see where the bus is
  stretchUp: shape([0.01, 0.955, 0], [-0.01, 0.485, 0], [0, 2], [0.07, 0.44, 0.06], [0.06, -0.51, 0.02]),
  stretchOver: shape([0.0, 0.94, -0.05], [0.0, 0.465, 0.13], [0, 0], [-0.03, 0.46, 0.03], [0.06, -0.50, 0.03]),
  // talking: a hand that says something, and listening with a tilt
  tell: shape([0.0, 0.92, -0.03], [0.02, 0.48, 0.02], [0, 6], [0.05, -0.27, 0.28], [0.04, -0.52, 0.05], 8),
  tellWide: shape([0.0, 0.92, -0.03], [0.03, 0.48, 0.01], [0, 14], [0.20, -0.20, 0.24], [0.04, -0.52, 0.05], -6),
  point: shape([0.01, 0.93, -0.02], [0.04, 0.478, 0], [-4, -14], [0.10, -0.05, 0.47], [0.04, -0.52, 0.04], -26),
  laughIn: shape([-0.04, 0.905, 0.0], [0.11, 0.46, 0], [0, 4], [-0.08, -0.30, 0.20], [0.05, -0.52, 0.07], 6),
  laughBack: shape([0.01, 0.93, 0.0], [-0.03, 0.48, 0.01], [0, 0], [-0.04, -0.29, 0.20], [0.05, -0.52, 0.04], -4),
  listen: shape([-0.02, 0.93, 0.06], [-0.01, 0.48, -0.03], [5, -4], [0.02, -0.40, 0.12], [0.05, -0.52, 0.05], -10),
  // sitting on the kerb, arms over the knees
  sit: shape([-0.05, 0.30, 0], [0.17, 0.43, 0], [0, 0], [-0.02, -0.22, 0.34], [-0.02, -0.23, 0.33]),
  sitBack: shape([-0.05, 0.30, 0], [0.10, 0.46, 0.02], [0, 8], [-0.03, -0.25, 0.32], [0.0, -0.25, 0.31], 35),
  waveIn: shape([0.0, 0.94, 0], [0.0, 0.48, 0], [0, -4], [0.10, 0.28, 0.14], [0.04, -0.52, 0.04]),
  waveOut: shape([0.0, 0.94, 0], [0.0, 0.48, 0], [0, 4], [0.28, 0.22, 0.14], [0.04, -0.52, 0.04]),
};

/** keys: [when, shape]. A `stride` move runs on the distance walked, 0 to 1 over two steps, from foot a landing; the others run on seconds and last `time`.
    loop: goes round. pick: one of these at a time, a different order for each person. fast: the same move at a run. Any move but a stride may be played while walking:
    the feet keep walking and the body does the move.
    more: the keys, or the choice of moves, for a rig that draws every key frame (createRig(true) in rig.js). Without it they are left out. */
export const MOVES = { __proto__: null, // only the names below are moves
  walk: { stride: true, loop: true, keys: [[0, 'reach'], [0.25, 'pass'], [0.5, '~reach'], [0.75, '~pass']], more: [[0, 'reach'], [0.11, 'load'], [0.25, 'pass'], [0.39, 'pushOff'], [0.5, '~reach'], [0.61, '~load'], [0.75, '~pass'], [0.89, '~pushOff']], fast: 'jog', still: 'stand' },
  jog: { stride: true, loop: true, keys: [[0, 'jogReach'], [0.22, 'jogPass'], [0.5, '~jogReach'], [0.72, '~jogPass']], more: [[0, 'jogReach'], [0.10, 'jogLoad'], [0.22, 'jogPass'], [0.36, 'jogDrive'], [0.5, '~jogReach'], [0.60, '~jogLoad'], [0.72, '~jogPass'], [0.86, '~jogDrive']] },
  stand: { loop: true, time: 4, keys: [[0, 'stand'], [2, 'breathe']] },
  rest: { time: 6, keys: [[0, 'stand'], [1, 'restA'], [5, 'restA'], [6, 'stand']] },
  shift: { time: 7, keys: [[0, 'stand'], [0.9, 'restB'], [3.4, 'restB'], [4.3, 'restA'], [6.2, 'restA'], [7, 'stand']] },
  look: { time: 4.5, keys: [[0, 'stand'], [0.8, 'peek'], [2.8, 'peek'], [3.6, 'stand'], [4.5, 'stand']] },
  hip: { time: 6, keys: [[0, 'stand'], [0.8, 'onHip'], [5.2, 'onHip'], [6, 'stand']] },
  scratch: { time: 2.8, keys: [[0, 'stand'], [0.6, 'scratch'], [1.9, 'scratch'], [2.8, 'stand']] },
  wave: { time: 2, keys: [[0, 'stand'], [0.35, 'waveIn'], [0.65, 'waveOut'], [0.95, 'waveIn'], [1.25, 'waveOut'], [1.5, 'waveIn'], [2, 'stand']] },
  phone: { time: 8, keys: [[0, 'stand'], [0.8, 'phone'], [4, 'phone'], [4.7, 'phoneFar'], [6, 'phoneFar'], [6.7, 'phone'], [8, 'stand']] },
  stretch: { time: 4.6, keys: [[0, 'stand'], [0.9, 'stretchUp'], [1.8, 'stretchOver'], [2.8, 'stretchOver'], [3.4, 'stretchUp'], [4.6, 'stand']] },
  point: { time: 3.2, keys: [[0, 'stand'], [0.5, 'tell'], [0.9, 'point'], [2.0, 'point'], [2.5, 'tell'], [3.2, 'stand']] },
  laugh: { time: 2.6, keys: [[0, 'stand'], [0.4, 'laughBack'], [0.75, 'laughIn'], [1.05, 'laughBack'], [1.4, 'laughIn'], [1.8, 'laughBack'], [2.6, 'stand']] },
  talk: { loop: true, pick: ['tell', 'listen', 'tell', 'rest', 'listen', 'shift'], more: ['tell', 'listen', 'point', 'rest', 'laugh', 'listen', 'tell', 'shift'], hold: ['arm', 'stood'] },
  tell: { time: 5, keys: [[0, 'stand'], [0.5, 'tell'], [1.1, 'tellWide'], [1.6, 'tell'], [2.3, 'tell'], [2.8, 'tellWide'], [3.5, 'tell'], [5, 'stand']] },
  listen: { time: 5, keys: [[0, 'stand'], [0.8, 'listen'], [4.2, 'listen'], [5, 'stand']] },
  sit: { loop: true, time: 11, keys: [[0, 'sit'], [4, 'sit'], [5, 'sitBack'], [8.5, 'sitBack'], [9.5, 'sit']], feet: [0.40, 0.14], hold: ['beside'] },
  wait: { loop: true, pick: ['rest', 'look', 'shift', 'stand', 'hip', 'look', 'scratch'], more: ['rest', 'look', 'phone', 'shift', 'stand', 'hip', 'stretch', 'look', 'scratch'], hold: ['arm', 'stood'] },
};
/* feet: [ahead of the hips, half the width between them], when not simply under the body. hold: which of HOLDS, one per person. */
/** Where the board is while its rider is on foot, against the hand that holds it. Everything is [ahead, up, out]. nose: the way the nose points; grip: the way the top of
    the deck faces; at: the middle of the board from the hand; hand: where the hand goes from the chest [out, up, ahead]; swing: how much of the arm's swing is left. */
export const HOLDS = {
  arm: { nose: [1, 0.14, 0], grip: [0, 0, -1], at: [-0.07, 0.10, 0.03], hand: [0.09, -0.50, 0.03], swing: 0.25 },     // flat against the hip, under the arm
  truck: { nose: [0.28, 0.96, 0], grip: [0, 0, 1], at: [-0.075, -0.26, 0.05], hand: [0.11, -0.47, 0.05], swing: 0.4 }, // by the front truck, tail down by the calf
  beside: { nose: [1, 0, 0], grip: [0, 1, 0], body: [0.12, 0.10, 0.46], hand: [0.0, -0.23, 0.33], swing: 1 },          // on the ground next to its rider: `body` is from between the feet instead of from the hand
  stood: { nose: [-0.1, 0.99, 0], grip: [0.99, 0.1, 0], at: [0.04, -0.42, 0], hand: [0.13, -0.50, 0.13], swing: 0 },  // on its tail, a hand on the nose
};
export const CARRY = ['arm', 'truck']; // how people carry it when the move does not say; each keeps to one
