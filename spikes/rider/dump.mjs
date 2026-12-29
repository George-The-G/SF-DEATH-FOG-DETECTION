/* One ride of the computer rider as the state of the simulation at every tick, to be loaded into the game page and saved there as a clip (RIDERS.md).
   node spikes/rider/dump.mjs <track> <seed> <out.json> */
import { writeFileSync } from 'node:fs';
import { loadTrackCourse } from '../../tools/calibration/loss.mjs';
import { mach1Gear } from '../../tools/calibration/riders.mjs';
import { fast } from './instinct.mjs';
import { createRider } from './rider.mjs';

const [track, seed, out] = process.argv.slice(2), { spec, grip } = mach1Gear(); spec.wheels.urethane = grip;
const course = loadTrackCourse(track), r = createRider(course, { ...fast(), seed: +seed, sim: { hardware: spec, mass: 91, tuckCdA: 0.34, standCdA: 0.98, gloveMaxFrac: 0.24, gloveMu: 0.18 } }), rows = [];
r.start(50, 6);
for (let k = 0; k < 60 * 600; k++) { const m = r.step(); rows.push(Array.from(r.sim.save(), (v) => +v.toPrecision(8))); if (m.s > course.lengthM - 25) break; }
writeFileSync(out, JSON.stringify({ track, rows, slides: r.stats.slides }));
console.log(rows.length, 'ticks', rows[0].length, 'wide', r.sim.s.x.toFixed(1), r.sim.s.z.toFixed(1));
