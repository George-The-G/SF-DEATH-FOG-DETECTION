/* The bushing table the live game reads. Guide: README.md beside this file, "The truck table the game rides on".
     node tools/gear-lab/live_trucks.mjs game     write the game's copy from tables/bushings: site/v3/game/skater/bench_trucks_table.js (a second; run it after the bushings were solved anew)
     node tools/gear-lab/live_trucks.mjs show     what each setting does to a truck in the ride: push-back, turn, room to lean, give of the cup
   The game's copy holds the solved bushings of bushing_plan.mjs along the only way a hanger goes in the ride: leaned, not shifted, on seats 1, 4 or 7 mm from the lean's middle. Rounded to five figures. */
import { writeFileSync } from 'node:fs';
import { get } from './store.mjs';
import { PLACED, STEPS } from './bushing_plan.mjs';
import { reader, GRID } from './bushing_solve.mjs';

const D = Math.PI / 180, BORE = 9.9, SKIP = ['insert', 'slick', 'sticky']; // no setting of the page's reaches these
export const HALF = [1, 4, 7], TILT = [0, 2, 4, 6, 8, 10, 13, 16, 20, 24, 32, 40];
const five = (v) => (Math.abs(v) < 1e-6 ? 0 : +v.toPrecision(5));
export function gameTable() {
  const steps = {}; for (const k of Object.keys(STEPS)) { if (SKIP.includes(k)) continue; const p = PLACED[k], read = reader(get(p)), a = (p.dia ** 2 - BORE ** 2) / p.high, size = [a, a, (p.dia ** 4 - BORE ** 4) / p.high], out = [[], [], []];
    for (const q of GRID.squeeze) for (const h of HALF) for (const d of TILT) { const s = Math.sin(d * D), v = read(q, h * s, d * D); out.forEach((o, i) => o.push(five(v[i] / size[i]))); } steps[k] = { Fy: out[0], Fz: out[1], M: out[2] }; }
  let a = 0, b = 0; steps.loose.M.forEach((v, i) => { const x = v - steps.dia23.M[i], y = steps.cup4.M[i] - steps.base.M[i]; a += x * y; b += y * y; });
  return { squeeze: GRID.squeeze, half: HALF, tilt: TILT.map((d) => d * D), slack: five(a / b), steps };
}
export const gameCopy = () => `/* The gear bench's solved bushings, as the game reads them (bench_trucks.js). Made by tools/gear-lab/live_trucks.mjs from tools/gear-lab/tables/bushings: do not edit by hand.
   Each step is one bushing: Fy across, Fz along the kingpin, M about the seat, over squeeze (mm), half the gap between the seats (mm) and tilt (rad, runs fastest), divided by the urethane's stiffness and by what size alone does. */
export default ${JSON.stringify(gameTable())};
`;
if (process.argv[1]?.endsWith('live_trucks.mjs')) {
  const cmd = process.argv[2], file = new URL('../../site/v3/game/skater/bench_trucks_table.js', import.meta.url);
  if (cmd === 'game') { const t = gameCopy(); writeFileSync(file, t); console.log(`The game's copy is written: ${Math.round(t.length / 1024)} KB`); }
  else if (cmd === 'show') await (await import('./live_trucks_show.mjs')).show(); else { console.error('game or show'); process.exit(2); }
}
