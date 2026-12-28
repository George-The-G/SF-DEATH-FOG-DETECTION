/* Every score in the game, in one place. Change a number here and it changes everywhere: play, results, ranks and the online check.
   See them as a page: site/v3/scores.html (it reads this file, so it is always right).
   How: points are whole numbers. A change also changes what old bests are worth, and online the page and the relay must both have the new file.
   Numbers only: no imports, so that everything may read it. */

/** Tricks: points before speed and combo. Names are those of T in tricks.js. */
export const TRICK = Object.freeze({
  // flips
  KICKFLIP: 100, HEELFLIP: 100, SHUVIT: 80, TREFLIP: 200, IMPOSSIBLE: 180,
  // grabs: these, and more for every tick held (HELD below)
  INDY: 60, MELON: 60, NOSE: 70, TAIL: 70, STALE: 80,
  // spins in the air
  S180: 60, S360: 160, S540: 320, S720: 500,
  // slides: the three drifts pay by angle, speed and time (DRIFT below)
  DRIFT: 0, LONG_DRIFT: 0, MONSTER: 0, CORNER: 400, SWITCHBACK: 150,
  HEEL_CHECK: 100, TOE_CHECK: 100, HEEL_SQUAT: 90, TOE_SQUAT: 90, HEEL_GLOVE: 80, TOE_GLOVE: 80,
  PENDULUM: 150, CHECK_270: 280, SLIDE_180: 150, SLIDE_360: 350,
  // the rest
  MANUAL: 50, OLLIE: 20, BIG_AIR: 150, CAR_AIR: 150, NEAR_MISS: 100,
});

/** Paid for every tick (1/60 s): in the air off a hill or in a car, holding a grab in the air, holding a manual or a grab in a slide (for so many ticks at most). */
export const HELD = Object.freeze({ air: 4, grab: 6, hold: 2, holdMost: 300 });

/** Speed: a trick is worth twice as much at `full` m/s, and in between by speed. A slide goes by speed squared: `least` to `slideMost` times, 1 at the square root of `slideFull` m/s. */
export const SPEED = Object.freeze({ full: 30, slideFull: 120, least: 0.05, slideMost: 2 });

/** A drift pays angle x speed squared x rate each tick. good: from here on it always pays in full in a combo, and may make a switchback. */
export const DRIFT = Object.freeze({ rate: 0.1, good: 350 });

/** The combo: its multiplier goes up to `most`. A repeated trick pays half the last, and nothing after `repeats` of them. */
export const COMBO = Object.freeze({ most: 10, repeats: 5 });

/** Drift gates: points x how many in a row (up to chainMost), and a gold one x gold. */
export const GATES = Object.freeze({ points: 200, chainMost: 10, gold: 2 });

/** Blocking a crossing: points x multiplier for every skater let through (chain: more for each one after the first; waymo: more while one waits), and what the one who passes gets. */
export const BLOCK = Object.freeze({ points: 500, passer: 150, multMax: 5, waymo: 1, chain: 0.5 });

/** Filming: per tick in the shot, x close, x side, x sliding (them), x mine (you slide too). The multiplier goes up by 1 every few seconds, to `most`. scene: a skater kept in the shot most of the way. */
export const FILM = Object.freeze({ base: 3, close: 2, side: 1.5, sliding: 2, mine: 1.5, most: 5, sceneCar: 2000, sceneBoard: 1000 });

/** The activities. ranks: the least for S, A, B, C and D. perMetre: those are points for each metre of the route. share: they are a share of all the points to be had. */
export const MODE = Object.freeze({
  run: { name: 'Hill run', timePts: 200, parSpeed: 8, perMetre: true, ranks: [129, 64, 21, 5, 0] },             // timePts: each second under the time at parSpeed (m/s)
  race: { name: 'Race', prize: [10000, 6000, 4000, 2500, 1200, 500], rankByPlace: 'SABCDD' },
  group: { name: 'Group run', rate: 60, home: 1500, drift: 0.25, perMetre: true, ranks: [60, 36, 18, 6, 0] },   // rate: a second in the pack, x its level. home: each of the crew home with you. drift: share of a drift for each one sliding with you
  group_crew: { name: 'Group run, with friends', near: 60, slide: 300 },                                        // a second, for each friend past the first: near each other, and sliding at once
  film_friend: { name: 'Film a friend', home: 3000, perMetre: true, ranks: [110, 75, 45, 15, 0] },              // home: down together
  film: { name: 'Film car', ranks: [290000, 220000, 120000, 40000, 0] },
  film_crew: { name: 'Film car, with friends', ranks: [220000, 150000, 80000, 25000, 0] },
  car: { name: 'Bumper car', hit: 300, perMs: 60, waymo: 2, spin: 1000, air: 250, chainMost: 10, ranks: [100000, 55000, 25000, 8000, 0] }, // a crash, and more for each m/s of it; x waymo; a full spin; a second in the air. All x the length of the pile-up
  bus_line: { name: 'Bus line', stop: 500, latePerS: 8, earlyCost: 200, comfort: 300, share: true, ranks: [0.85, 0.7, 0.5, 0.3, 0] }, // a stop on time; lost for each second late; leaving early; a smooth ride, per stop
  bus_crazy: { name: 'Crazy bus', rider: 300, metre: 12, earlyPerS: 120, crashCut: 0.2, ranks: [60000, 36000, 22000, 8000, 0] },     // each rider, each metre, each second early (the tip), and the share of the tip lost in a crash
});

const LETTERS = 'SABCD';
/** The ranks of a mode as [[least, letter], ...], best first. */
export const ranksOf = (id) => MODE[id].ranks.map((least, i) => [least, LETTERS[i]]);
