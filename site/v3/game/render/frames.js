/** More key poses and key frames for the rider: what rig.js draws between, on top of its first POSES. Data only: no DOM, no three.js.
    On with createEntities({ morePoses: true }), which the page asks for on beta (`?beta=1&feat=-poses` leaves them out). Without it a body moves exactly as before.

    A pose is written as in rig.js: for a rider who may face either way, (along the way you travel, up, toward the toes). A foot may have two more numbers than there: how high
    its sole is, and whether it stands on the board (0 or 1), for feet that leave it. `look` turns the head, in degrees toward the toes.
    A track is a row of poses with the moment each is reached. The moment is seconds, or anything else that runs along: height, lean, balance, the share of a flip done.
    Between them every joint passes through smoothly and never swings past the two poses it is between. How to: docs/game/ANIMATION.md, "Key frames". */

/** One key pose: hips [along, up, toes], chest from the hips [along, up, toes], turn of the hips and chest, feet [along, toes, heel lift, yaw, knee],
    hands [out, up, forward] from the chest. l = leading limb, t = trailing limb. */
export const pose = (hip, chest, turn, l, t, hl, ht, more = {}) => ({ hip, chest, turn, l, t, hl, ht, ...more });
const FRONT = [0.25, 0, 0, 45, 0], BACK = [-0.24, 0, 0, 74, 0]; // the feet, just riding

export const FRAMES = {
  // @sec: rolling
  // small shifts of someone at ease on a board, and the heights between the ones in rig.js
  rollA: pose([0.03, 0.909, -0.05], [0.03, 0.463, 0.11], [57, 41], FRONT, BACK, [0.06, -0.34, 0.19], [0.06, -0.26, 0.18]),
  rollB: pose([0.01, 0.908, -0.07], [0.06, 0.455, 0.13], [62, 50], FRONT, BACK, [0.02, -0.27, 0.25], [0.07, -0.33, 0.20]),
  easy: pose([0.025, 0.945, -0.045], [0.01, 0.467, 0.09], [58, 45], FRONT, BACK, [0.05, -0.35, 0.18], [0.07, -0.34, 0.15]),
  soft: pose([0.0, 0.862, -0.09], [0.12, 0.435, 0.15], [57, 42], FRONT, BACK, [0.05, -0.27, 0.26], [0.07, -0.27, 0.21]),
  half: pose([-0.05, 0.735, -0.09], [0.29, 0.345, 0.15], [50, 31], FRONT, [-0.21, 0, 0.02, 64, 0.25], [0.04, -0.25, 0.27], [0.05, -0.24, 0.24]),
  // into the tuck the hands go round the hips on their way to the back, not through the body
  tuckIn: pose([-0.12, 0.61, -0.05], [0.41, 0.20, 0.10], [40, 20], [0.24, 0, 0, 45, 0], [-0.16, 0, 0.06, 48, 0.6], [0.14, -0.26, -0.04], [0.14, -0.24, -0.06]),
  // carving on the heels: sat back, chest up against it, front arm showing the way. On the toes: knees and hips pressed in, back heel up, chest open
  heelEdge: pose([0.02, 0.865, -0.10], [0.05, 0.45, 0.15], [58, 41], FRONT, [-0.24, 0, 0, 80, 0], [0.09, -0.26, 0.25], [0.10, -0.31, 0.14]),
  heelCarve: pose([0.0, 0.75, -0.19], [0.09, 0.42, 0.24], [54, 30], FRONT, [-0.24, 0, 0, 88, 0], [0.16, -0.15, 0.30], [0.22, -0.26, 0.04]),
  toeEdge: pose([0.03, 0.87, -0.01], [0.07, 0.46, 0.08], [62, 52], FRONT, [-0.24, 0, 0.03, 66, 0.12], [0.08, -0.28, 0.19], [0.14, -0.22, 0.11]),
  toeCarve: pose([0.05, 0.77, 0.07], [0.12, 0.45, 0.02], [66, 62], FRONT, [-0.25, 0, 0.07, 58, 0.32], [0.20, -0.25, 0.12], [0.30, -0.10, 0.0]),
  // a manual with the weight too far back, and one about to drop its nose
  manualBack: pose([-0.17, 0.89, -0.05], [0.15, 0.44, 0.13], [58, 44], [0.24, 0, 0, 45, 0], [-0.24, 0, 0, 78, 0], [0.30, 0.02, 0.26], [0.32, 0.05, 0.16]),
  manualNose: pose([-0.07, 0.86, -0.05], [-0.05, 0.47, 0.11], [66, 56], [0.24, 0, 0, 45, 0], [-0.24, 0, 0, 78, 0], [0.42, -0.06, 0.02], [0.46, 0.04, -0.06]),

  // @sec: sliding
  // the moment the wheels let go: hips already across, shoulders not yet
  heelTip: pose([0.04, 0.91, -0.13], [0.06, 0.46, 0.15], [66, 43], [0.26, 0, 0, 45, 0], [-0.26, 0, 0, 84, 0], [0.18, -0.18, 0.22], [0.22, -0.14, 0.10]),
  toeTip: pose([0.05, 0.91, -0.02], [0.10, 0.45, 0.11], [57, 47], [0.25, 0, 0.01, 45, 0], [-0.26, 0.02, 0.06, 58, 0.3], [0.18, -0.20, 0.20], [0.24, -0.14, 0.08]),
  // halfway down to a squat, and from the squat to a hand on the road
  heelHalf: pose([0.0, 0.65, -0.21], [0.10, 0.42, 0.22], [54, 42], [0.29, 0, 0, 45, 0], [-0.28, -0.01, 0.01, 90, 0.35], [0.24, -0.06, 0.24], [0.36, -0.10, 0.08]),
  toeHalf: pose([0.0, 0.67, -0.03], [0.21, 0.385, 0.20], [54, 42], [0.26, 0, 0.02, 45, 0.1], [-0.27, 0.03, 0.10, 45, 0.6], [0.20, -0.18, 0.23], [0.32, -0.04, 0.06]),
  heelDrop: pose([-0.05, 0.43, -0.23], [0.13, 0.35, 0.0], [38, 29], [0.30, 0, 0, 45, 0], [-0.28, -0.01, 0.03, 90, 0.6], [0.3, -0.4, 0.1], [0.44, 0.08, 0.06], { groundL: 0.6, at: [0.28, -0.60] }),
  toeDrop: pose([-0.07, 0.47, -0.01], [0.19, 0.31, 0.28], [52, 44], [0.27, 0, 0.03, 45, 0.1], [-0.255, 0.035, 0.11, 43, 0.75], [0.36, 0.02, 0.08], [0.1, -0.5, 0.1], { groundT: 0.6, at: [-0.06, 0.56] }),

  // @sec: in the air
  // an ollie: down with the back foot on the tail, the pop, the front foot dragging the board up, knees to the chest, legs opening, reaching for the road
  popReady: pose([-0.04, 0.64, -0.11], [0.17, 0.40, 0.18], [60, 44], [0.13, 0, 0, 50, 0], [-0.33, 0, 0.05, 80, 0], [0.14, -0.34, 0.08], [0.18, -0.30, -0.02]),
  pop: pose([-0.05, 0.99, -0.06], [0.06, 0.47, 0.09], [60, 47], [0.15, 0, 0.05, 40, 0], [-0.33, 0, 0.05, 78, 0], [0.32, 0.04, 0.18], [0.36, 0.08, 0.06]),
  drag: pose([-0.02, 0.88, -0.08], [0.08, 0.45, 0.14], [59, 48], [0.28, 0, 0.04, 38, 0], [-0.29, 0, 0.05, 76, 0], [0.42, 0.08, 0.10], [0.42, 0.12, 0.02]),
  level: pose([0.0, 0.69, -0.13], [0.14, 0.41, 0.21], [57, 46], [0.27, 0, 0.01, 42, 0], [-0.25, 0, 0.03, 74, 0], [0.44, -0.04, 0.12], [0.44, 0.06, 0.02]),
  open: pose([0.02, 0.86, -0.08], [0.10, 0.44, 0.14], [57, 43], FRONT, [-0.25, 0, 0.01, 74, 0], [0.38, -0.10, 0.18], [0.40, -0.04, 0.06]),
  meet: pose([0.02, 0.985, -0.04], [0.05, 0.465, 0.10], [58, 43], FRONT, [-0.25, 0, 0, 74, 0], [0.28, -0.19, 0.20], [0.32, -0.15, 0.08]),
  // carried off a crest: long and light, then folded over the board
  lift: pose([0.03, 0.95, -0.05], [0.08, 0.46, 0.10], [55, 40], FRONT, BACK, [0.24, -0.26, 0.18], [0.26, -0.22, 0.08]),
  float: pose([0.0, 0.72, -0.11], [0.19, 0.39, 0.18], [52, 36], FRONT, [-0.24, 0, 0.03, 72, 0.1], [0.46, 0.04, 0.10], [0.46, 0.10, -0.02]),
  spinTight: pose([0.0, 0.76, -0.08], [0.08, 0.44, 0.14], [60, 50], FRONT, BACK, [-0.05, -0.17, 0.25], [-0.04, -0.20, 0.24]), // arms in to go round faster
  // down again: the knees take it, then half way up
  absorb: pose([-0.03, 0.53, -0.14], [0.21, 0.35, 0.22], [55, 40], [0.26, 0, 0, 45, 0], [-0.25, 0, 0.01, 74, 0.1], [0.18, -0.26, 0.30], [0.26, -0.18, 0.18]),
  rebound: pose([0.0, 0.81, -0.09], [0.11, 0.43, 0.15], [58, 43], FRONT, BACK, [0.12, -0.28, 0.24], [0.16, -0.25, 0.16]),

  // flips. The front foot of a kickflip leaves over the heel edge, of a heelflip over the toe edge; a shove-it is scooped by the back foot; a 360 flip is both; an impossible goes round the back foot
  kickOut: pose([-0.02, 0.86, -0.04], [0.09, 0.45, 0.12], [58, 43], [0.38, -0.20, 0.0, 14, 0, 0.36, 0], [-0.23, 0.03, 0.06, 74, 0, 0.30, 0], [0.46, 0.06, 0.06], [0.44, 0.14, 0.0]),
  heelOut: pose([-0.02, 0.86, -0.12], [0.06, 0.45, 0.17], [54, 42], [0.36, 0.24, 0.0, 72, 0, 0.36, 0], [-0.23, -0.02, 0.05, 78, 0, 0.30, 0], [0.44, 0.10, 0.10], [0.46, 0.04, -0.04]),
  shoveOut: pose([0.03, 0.86, -0.08], [0.09, 0.45, 0.13], [66, 38], [0.22, 0.03, 0.02, 48, 0, 0.42, 0], [-0.34, -0.17, 0.02, 98, 0, 0.27, 0], [0.42, 0.10, 0.12], [0.48, 0.0, -0.08]),
  treOut: pose([0.03, 0.88, -0.06], [0.10, 0.45, 0.10], [68, 34], [0.37, -0.12, 0.0, 12, 0, 0.46, 0], [-0.28, -0.25, 0.0, 108, 0, 0.30, 0], [0.48, 0.14, 0.08], [0.50, 0.08, -0.10]),
  wrapOut: pose([-0.04, 0.96, -0.08], [0.09, 0.45, 0.13], [58, 50], [0.42, -0.04, 0.0, 22, 0, 0.56, 0], [-0.12, 0.06, 0.0, 84, 0, 0.36, 0], [0.44, 0.12, 0.10], [0.46, 0.16, 0.0]),
  hang: pose([0.0, 0.82, -0.09], [0.12, 0.43, 0.17], [58, 46], [0.28, -0.02, 0.01, 38, 0, 0.44, 0], [-0.23, 0.01, 0.04, 74, 0, 0.40, 0], [0.46, 0.04, 0.10], [0.46, 0.10, 0.02]), // feet up over the board while it turns
  wrapHang: pose([-0.02, 0.98, -0.08], [0.11, 0.44, 0.15], [58, 48], [0.36, -0.02, 0.0, 34, 0, 0.60, 0], [-0.20, 0.03, 0.02, 78, 0, 0.56, 0], [0.46, 0.06, 0.10], [0.46, 0.12, 0.02]),
  catch: pose([0.0, 0.76, -0.11], [0.14, 0.42, 0.19], [57, 45], [0.27, 0, 0.0, 44, 0, 0.17, 0.4], [-0.24, 0, 0.0, 74, 0, 0.15, 0.4], [0.40, -0.08, 0.14], [0.42, 0.0, 0.04]), // both feet meet it

  // grabs: taken, and then held long enough to show off, with the weight moved off one foot
  indy: pose([-0.02, 0.57, -0.15], [0.06, 0.35, 0.29], [58, 58], FRONT, BACK, [0.40, 0.20, 0.0], [0.1, -0.5, 0.1], { grabT: 1, rail: 1 }),
  indyOut: pose([-0.13, 0.60, -0.15], [0.10, 0.35, 0.27], [62, 66], [0.27, 0, 0.0, 40, 0], BACK, [0.38, 0.34, -0.06], [0.1, -0.5, 0.1], { grabT: 1, rail: 1, look: -10 }),
  melon: pose([-0.035, 0.63, -0.075], [0.095, 0.39, 0.07], [56, 60], [0.25, 0, 0, 42, 0.09], [-0.24, 0, 0, 74, 0.16], [0.1, -0.5, -0.1], [0.42, 0.18, 0.02], { grabL: 1, rail: -1 }),
  melonOut: pose([-0.105, 0.60, -0.065], [0.175, 0.41, 0.065], [34, 68], [0.26, 0, 0.0, 42, 0], [-0.24, 0, 0, 74, 0.16], [0.1, -0.5, -0.1], [0.36, 0.36, -0.04], { grabL: 1, rail: -1 }),
  nose: pose([0.03, 0.58, -0.13], [0.27, 0.33, 0.14], [44, 32], FRONT, BACK, [0.1, -0.5, 0.1], [0.46, 0.20, -0.04], { grabL: 1 }),
  noseOut: pose([-0.06, 0.66, -0.12], [0.34, 0.28, 0.12], [38, 24], [0.24, 0, 0.0, 40, 0], [-0.26, 0, 0.05, 66, 0], [0.1, -0.5, 0.1], [0.38, 0.36, -0.08], { grabL: 1 }),
  tail: pose([-0.085, 0.565, -0.165], [0.035, 0.345, 0.26], [63, 82], [0.25, 0, 0, 42, 0.12], [-0.24, 0, 0, 74, 0.32], [0.44, 0.18, 0.06], [0.1, -0.5, 0.1], { grabT: 1 }),
  tailOut: pose([-0.14, 0.665, -0.155], [-0.01, 0.45, 0.22], [73, 82], [0.28, 0, -0.01, 35, 0], [-0.24, 0, 0, 74, 0.21], [0.36, 0.36, 0.02], [0.1, -0.5, 0.1], { grabT: 1 }),

  // @sec: standing and falling
  // one foot on the road, waiting to push: breathing, looking up and down the street, the weight on the other leg, pulling the gloves tight
  stopBreath: pose([0.02, 0.965, 0.05], [0.015, 0.487, 0.035], [42, 36], [0.18, 0, 0, 48, 0], [-0.07, 0.25, 0, 44, 0], [0.11, -0.49, 0.13], [0.11, -0.49, 0.09], { offT: 1 }),
  stopLook: pose([0.03, 0.955, 0.07], [0.02, 0.48, 0.02], [44, 52], [0.18, 0, 0, 48, 0], [-0.07, 0.25, 0, 44, 0], [0.10, -0.50, 0.12], [0.12, -0.48, 0.10], { offT: 1, look: 62 }),
  stopBack: pose([0.01, 0.95, 0.08], [0.0, 0.48, 0.02], [46, 66], [0.18, 0, 0, 48, 0], [-0.07, 0.25, 0, 44, 0], [0.09, -0.48, 0.16], [0.14, -0.49, 0.06], { offT: 1, look: 112 }),
  stopShift: pose([-0.03, 0.925, 0.14], [0.03, 0.478, -0.04], [48, 40], [0.19, 0, 0.02, 48, 0], [-0.07, 0.25, 0, 44, 0], [0.10, -0.38, 0.12], [0.12, -0.49, 0.06], { offT: 1, look: -8 }),
  stopGloves: pose([0.0, 0.95, 0.09], [0.05, 0.475, 0.02], [44, 38], [0.18, 0, 0, 48, 0], [-0.07, 0.25, 0, 44, 0], [-0.09, -0.24, 0.29], [-0.10, -0.21, 0.27], { offT: 1, look: 24 }),
  stopGlove: pose([0.0, 0.95, 0.09], [0.05, 0.475, 0.02], [44, 34], [0.18, 0, 0, 48, 0], [-0.07, 0.25, 0, 44, 0], [-0.06, -0.20, 0.31], [-0.03, -0.27, 0.24], { offT: 1, look: 22 }),
  // stopping a car: the palm pushed out and eased, the finger jabbed upward
  palmOut: pose([0.06, 0.965, 0.04], [0.05, 0.477, 0], [8, -4], [0.18, -0.02, 0, 20, 0], [-0.08, 0.24, 0, 10, 0], [0.0, 0.12, 0.54], [0.12, -0.49, 0.02], { offT: 1 }),
  palmIn: pose([0.03, 0.97, 0.04], [0.01, 0.48, 0], [8, 6], [0.18, -0.02, 0, 20, 0], [-0.08, 0.24, 0, 10, 0], [0.06, 0.06, 0.44], [0.10, -0.50, 0.05], { offT: 1 }),
  fingerA: pose([0.04, 0.97, 0.04], [0.03, 0.48, 0], [8, 2], [0.18, -0.02, 0, 20, 0], [-0.08, 0.24, 0, 10, 0], [0.03, 0.04, 0.44], [0.10, -0.50, 0.04], { offT: 1 }),
  fingerB: pose([0.04, 0.97, 0.04], [0.02, 0.48, 0], [8, -2], [0.18, -0.02, 0, 20, 0], [-0.08, 0.24, 0, 10, 0], [0.02, 0.20, 0.46], [0.10, -0.50, 0.04], { offT: 1 }),
  // up from a fall: off the road on a hand and both knees, then (getUp in rig.js) one foot, then a push off the knee
  onHands: pose([-0.12, 0.42, 0.10], [0.34, 0.32, 0.05], [15, 8], [0.12, -0.06, 0.10, 12, 0.6], [-0.32, 0.20, 0.14, 12, 0.9], [0.10, -0.42, 0.22], [0.1, -0.5, 0.1], { offL: 1, offT: 1, groundT: 1, at: [0.34, 0.30] }),
  rising: pose([0.02, 0.72, 0.12], [0.18, 0.43, 0.04], [28, 20], [0.22, 0.06, 0, 25, 0], [-0.18, 0.26, 0.06, 22, 0.3], [0.04, -0.38, 0.24], [0.22, -0.30, 0.14], { offL: 1, offT: 1 }),
};

/** Rows of poses. keys: [when, pose of FRAMES or POSES]. loop: how long until it starts over. */
export const TRACKS = {
  height: { keys: [[-0.6, 'tall'], [-0.3, 'easy'], [0, 'ride'], [0.15, 'soft'], [0.3, 'lean'], [0.45, 'half'], [0.6, 'crouch']] },          // s.low
  roll: { loop: 7.5, keys: [[0, 'ride'], [1.7, 'rollA'], [3.4, 'ride'], [5.4, 'rollB']] },                                                  // seconds
  heelCarve: { keys: [[0, 'ride'], [0.35, 'heelEdge'], [0.8, 'heelCarve']] }, toeCarve: { keys: [[0, 'ride'], [0.35, 'toeEdge'], [0.8, 'toeCarve']] }, // s.lean, rad
  manual: { keys: [[-1, 'manualBack'], [0, 'manual'], [1, 'manualNose']] },                                                                 // s.bal
  ollie: { keys: [[-1, 'pop'], [-0.6, 'drag'], [-0.15, 'level'], [0.2, 'level'], [0.62, 'open'], [1, 'meet']] },                                           // falling speed, m/s over 3.2: -1 going up, 0 at the top
  launch: { keys: [[-1, 'lift'], [-0.15, 'float'], [0.2, 'float'], [0.62, 'open'], [1, 'meet']] },
  land: { keys: [[0, 'meet'], [0.09, 'absorb'], [0.17, 'absorb'], [0.36, 'rebound'], [0.6, 'ride']] },                                     // seconds since the wheels touched
  flip1: { keys: [[0, 'drag'], [0.22, 'kickOut'], [0.55, 'hang'], [0.86, 'catch'], [1, 'level']] },                                         // s.flip, by trick: kickflip
  flip2: { keys: [[0, 'drag'], [0.22, 'heelOut'], [0.55, 'hang'], [0.86, 'catch'], [1, 'level']] },                                         // heelflip
  flip3: { keys: [[0, 'drag'], [0.24, 'shoveOut'], [0.58, 'hang'], [0.86, 'catch'], [1, 'level']] },                                        // pop shove-it
  flip4: { keys: [[0, 'drag'], [0.20, 'treOut'], [0.55, 'hang'], [0.88, 'catch'], [1, 'level']] },                                          // 360 flip
  flip5: { keys: [[0, 'drag'], [0.22, 'wrapOut'], [0.55, 'wrapHang'], [0.78, 'wrapHang'], [0.95, 'catch'], [1, 'level']] },                                     // impossible
  grab10: { keys: [[0.2, 'indy'], [0.5, 'indyOut']] }, grab11: { keys: [[0.2, 'melon'], [0.5, 'melonOut']] },                              // seconds held, by grab
  grab12: { keys: [[0.2, 'nose'], [0.5, 'noseOut']] }, grab13: { keys: [[0.2, 'tail'], [0.5, 'tailOut']] },
  still: { loop: 24, keys: [[0, 'stopped'], [1.6, 'stopBreath'], [3.2, 'stopped'], [4.1, 'stopLook'], [6, 'stopLook'], [6.8, 'stopBack'], [8.2, 'stopBack'], [9.2, 'stopped'], [10.8, 'stopBreath'], [12, 'stopShift'],
    [15, 'stopShift'], [16, 'stopped'], [17, 'stopGloves'], [17.5, 'stopGlove'], [18, 'stopGloves'], [18.5, 'stopGlove'], [19.3, 'stopGloves'], [20.3, 'stopped'], [22, 'stopBreath']] },
  palm: { loop: 1.5, keys: [[0, 'palmIn'], [0.35, 'palmOut'], [0.9, 'palmOut']] }, finger: { loop: 1.1, keys: [[0, 'fingerA'], [0.25, 'fingerB'], [0.7, 'fingerB']] },
  getUp: { keys: [[0, 'onHands'], [0.26, 'getUp'], [0.52, 'rising'], [0.75, 'stopped']] },                                                  // seconds since getting up began
};
