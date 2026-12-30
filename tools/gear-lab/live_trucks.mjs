/* The bushing table the live game reads. Guide: README.md beside this file, "The truck table the game rides on".
     node tools/gear-lab/live_trucks.mjs game     write the game's copy from tables/bushings: site/v3/game/skater/bench_trucks_table.js (a second; run it after the bushings were solved anew)
     node tools/gear-lab/live_trucks.mjs show [single] [200]     what each setting does to that board's trucks under a rider of so many pounds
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
  else if (cmd === 'show') {
    const { freshBuild, facts } = await import('../../site/v3/game/skater/workshop.js'), shape = process.argv[3] ?? 'single', lb = +(process.argv[4] ?? 200), f = (v, n, w = 8) => v.toFixed(n).padStart(w), deg = 180 / Math.PI;
    const row = (label, put = () => {}, kg = lb) => { const b = freshBuild(shape); put(b); const { hw } = facts(b, kg); console.log(label.padEnd(24) + ['front', 'rear'].map((e) => { const t = hw[e]; return f(t.bush.K[1], 0) + f(t.bush.K[5], 0) + f(t.bush.K[9], 0) + f(t.sag[2] * deg, 2) + f(t.bush.maxLeanRad * deg, 1, 7) + f(t.give * 1e3 * deg, 2, 7); }).join('   |')); };
    const all = (key, v) => (b) => { for (const e of ['front', 'rear']) for (const s of ['bs', 'rs']) b[e][s][key] = v; }, truck = (o) => (b) => { for (const e of ['front', 'rear']) Object.assign(b[e], o); };
    console.log(`Front | rear, ${shape}, ${lb} lb: Nm per rad at 2, 10 and 18 degrees of deck lean; degrees the pivot line is off its angle; room to lean; degrees the axle steers out of a turn for each 1,000 N of side force, against the usual cup`); row('as it is');
    for (const [k, vs] of [['duro', [78, 95]], ['shape', ['cone', 'fatcone', 'chubby', 'eliminator']], ['dia', [22, 26.5]], ['high', [11, 12, 16, 19]], ['washer', ['small_flat', 'large_flat', 'cup', 'large_cup']]]) for (const v of vs) row(`${k} ${v}`, all(k, v));
    for (const [k, vs] of [['cupH', [2, 7]], ['wall', [0, 35]]]) for (const v of vs) row(`large cup, ${k} ${v}`, (b) => { all('washer', 'large_cup')(b); all(k, v)(b); });
    for (const [k, vs] of [['nut', [0, 8, 16]], ['seat', ['flat', 'chamfer', 'cb']], ['seatDepth', [0, 4]], ['gap', [4, 11]], ['piv', [30, 40, 60]], ['cupDuro', [75, 97]], ['cupDia', [15, 22]], ['cupDepth', [7, 16]]]) for (const v of vs) row(`${k} ${v}`, truck({ [k]: v })); for (const v of [120, 300]) row(`rider ${v} lb`, undefined, v);
  } else { console.error('game or show'); process.exit(2); }
}
