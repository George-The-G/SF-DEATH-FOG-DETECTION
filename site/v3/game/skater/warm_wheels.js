/* A workshop board's wheels as they are used: how warm the urethane gets, and how long the shiny skin of the mold lasts.
   Warmth. Three layers of urethane between road and core, whose thickness and links were fitted to the gear bench's heat flow (tools/gear-lab/warm.mjs; tests_js/game/warm_wheels.test.mjs holds them to it; within about 2 C over single slides, slides in a row and a minute of leaning, 3 C over four minutes of rolling). What heats them:
     sliding: WARM.share of the friction between wheel and road stays in the wheel, the road takes the rest
     holding a turn, and rolling: the urethane is squeezed and sheared each time round, and what it doesn't give back is lost inside it. So a wheel of low rebound warms by just being leaned on
   What warmth costs: the bench's word and the game's older rule are far apart, and neither was measured, so half way between them (their geometric mean).
   Skin. George, 2026-12-29: skin "usually has a bit more grip compared to broken in wheels", and a wheel "performs different until you break through it all and then slides more consistently". Shops say it takes a few big slides (vandemlongboardshop.co.uk wheel guide, tactics.com). While it is half gone, the wheel turns from a patch of skin onto a bare one and back, and grabs as it does.
   Nothing here was measured on a wheel. Ready-made boards keep the older rule in board_sim.js: the skater learnt on them. */
import { PI, sin, clamp } from '../core/dmath.js';
import { EACH } from './wheel_wear.js';

export const WARM = {
  heat: 2.2e6,               // J/m3K, what urethane holds [textbook]
  top: 1.87e-4, under: 1.04e-3, // m, the outer two layers [fitted]
  thick: 0.016, bulk: 0.8,   // m from road to core on the usual wheel; the ring gets shorter toward the core
  down: 586, core: 154,      // W/m2K from the first layer to the second and on to the third [fitted]
  air: 32.4, wind: 2.78,     // W/m2K lost to road and air, and more of it per m/s [fitted]
  under2: 0.29,              // share of the heat made inside that lands in the second layer [fitted]
  share: 0.24,               // of the friction heat that stays in the wheel [from the bench]
  inside: 0.64, gone: 2.5,   // share of what a held turn takes that is lost inside the urethane; none is left at `gone` times the slip angle of the limit [from the bench]
  lost: 0.5,                 // of that, how much the usual urethane really turns into heat; the rest comes back and rubs on the road [ASSUMED: the bench can't tell]
  bearings: 0.0011,          // rolling resistance that is not in the urethane
  slide: 0.0049, limit: 0.0038, // grip lost per degree, sliding and at the limit, for the usual urethane [half way between bench and older rule]
};
export const SKIN = {
  grip: 0.10,                // more grip than bare urethane [ASSUMED: "a bit more"]
  joules: 4.5e5,             // J of friction per m2 of running surface until it is all gone [ASSUMED: about four big slides]
  rough: 2,                  // bad pavement scrapes it off this much faster, times its short bumps
  patches: 2,                // bare patches round the wheel while it goes
};
/** What a wheel of this board does with heat: its layers, and how lossy its urethane is against the usual one. */
export function layersOf(w, usualLoss) {
  const thick = Math.max(0.004, WARM.thick * (w.deep ?? 1) * w.diameter / 0.072), third = Math.max(0.001, (thick - WARM.top - WARM.under) * WARM.bulk), soft = w.thermalSoft / 0.16;
  return { ring: PI * w.diameter * w.patch, round: PI * w.diameter, c0: 1 / (WARM.heat * WARM.top), c1: 1 / (WARM.heat * WARM.under), c2: 1 / (WARM.heat * third), lossy: clamp(w.loss / usualLoss * WARM.lost, 0.1, 1), slide: WARM.slide * soft, limit: WARM.limit * soft, inner: Math.max(0, w.crr - WARM.bearings) };
}
/** What a ride adds to these wheels, kept beside the board's own state: the third layer's warmth and the skin worn off, wheel by wheel, how far they have rolled round (rad), and from WORN_AT on what is worn off each (wheel_wear.js). */
export const WORN_AT = 9, USED = WORN_AT + 4 * EACH + 1; // the last one is free: without it a ride kept now would be as long as an older one of another board, and `load` tells them apart by length
export const freshUsed = () => new Float64Array(USED);

/** Grip of wheel i against a bare one. util: slip angle over the one at the limit. */
export function skinGrip(used, i, util) {
  const left = 1 - used[4 + i]; if (!(left > 0)) return 1;
  return 1 + SKIN.grip * Math.min(1, util) * (left + 2 * left * (1 - left) * sin(SKIN.patches * used[8] + i * 1.7));
}
/** One step of h seconds for wheel i. warm: the first two layers' warmth above the air (C), changed in place. power: what the side force takes (W). roll, v: rolling and whole speed (m/s). n: load (N). Gives back what rubs on the road (W). */
export function useWheel(q, used, warm, core, i, { power, util, roll, v, n, h, fine, skin }) {
  const held = power * WARM.inside * clamp((WARM.gone - util) / (WARM.gone - 1), 0, 1) * q.lossy, rub = power - held, inside = (held + q.inner * n * Math.abs(roll)) / q.ring;
  const spot = Math.min(1, (0.022 + Math.abs(roll) * 0.25) / q.round); // a wheel held square to its path burns a single spot
  const a = WARM.down * (warm[i] - core[i]), b = WARM.core * (core[i] - used[i]);
  warm[i] = clamp(warm[i] + (WARM.share * rub / (q.ring * spot) - a - (WARM.air + WARM.wind * v) * warm[i]) * q.c0 * h, 0, 130);
  core[i] = clamp(core[i] + (a - b + WARM.under2 * inside) * q.c1 * h, 0, 100);
  used[i] = clamp(used[i] + (b + (1 - WARM.under2) * inside) * q.c2 * h, 0, 100);
  if (skin && used[4 + i] < 1 && util > 1) used[4 + i] = Math.min(1, used[4 + i] + rub * h * (1 + SKIN.rough * fine) / (q.ring * SKIN.joules));
  return rub;
}
