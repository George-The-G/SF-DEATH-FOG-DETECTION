/* What a board weighs and where, from the command line. Guide: MASS.md beside this file.
     node tools/gear-lab/mass_lab.mjs parts                              every part of the board: kg and place
     node tools/gear-lab/mass_lab.mjs board                              the numbers of the board, bare
     node tools/gear-lab/mass_lab.mjs weight <lb> [--behind in] [--below mm]   the same board with and without a weight under it
     node tools/gear-lab/mass_lab.mjs sweep <behind|below|lb> <v1,v2,...>     one weight moved along the board, hung lower, or made heavier
     node tools/gear-lab/mass_lab.mjs table [--out f.json]               kg, middle and turning numbers over weight, place and depth, in the shared table form
   Options: --board none|single|double (the tuning page's three starts; none) or --build <file.json> (a build saved from the page); --rider lb (200); --lb, --behind, --below for sweep and table (3, 4, 20)
   behind: inches from the front truck's closest bolts back toward the tail, as the page counts the front foot. below: mm from the deck's underside to the weight's middle. */
import { readFileSync, writeFileSync } from 'node:fs';
import { freshBuild } from '../../site/v3/game/skater/workshop.js';
import { partsOf, handling } from './mass.mjs';
import { tabulate } from './table.mjs';

const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : args.splice(i, 2)[1]; };
const file = opt('build', ''), board = opt('board', 'none'), rider = +opt('rider', 200), lb0 = +opt('lb', 3), behind0 = +opt('behind', 4), below0 = +opt('below', 20), out = opt('out', ''), [cmd = 'board', a, b] = args;
let build; try { build = file ? JSON.parse(readFileSync(file, 'utf8')) : freshBuild(board); } catch (e) { console.error(`Can't read the build: ${e.message}`); process.exit(2); }
const f = (v, d = 1, w = 9) => (v == null ? '-' : v.toFixed(d)).padStart(w), nums = (list) => list.split(',').map(Number), ask = (weights = []) => handling(build, { weights, lb: rider });
const ROWS = [['kg', 'kg', 2, 'the whole board'], ['ownFront', '% front', 0, 'of its own weight on the front wheels', 100], ['high', 'mm high', 0, 'the middle of its weight above the road'], ['overLine', 'mm over', 0, 'what leans with the deck: its weight above the line the deck leans about'], ['tips', 'Nm/rad', 2, 'its own weight tipping the deck further per radian of lean; below 0 it rights it'],
  ['spinFeet', 'kg m2', 3, 'how hard it is to swing round, with your feet on it'], ['kick', 'deg/s2', 0, 'swing it picks up from 100 N of each foot, opposite ways, wheels loose'], ['stop', 'Nm s', 2, 'what a swing of 180 degrees a second carries'], ['shove', 'mm', 0, 'pivot of a back-foot shove, ahead of the front foot'], ['knock', 'mm', 0, 'still point when the back wheels catch, ahead of the front foot'],
  ['frontLight', '% front', 1, 'of the load on the front wheels while you are light on the board', 100], ['chatter', 'Hz', 0, 'sideways stutter of the bare board on its wheels'], ['faster', '% faster', 2, 'top speed down a hill'], ['clear', 'mm clear', 0, 'air under the weight']];
const HEAD = ROWS.map((r) => r[1].padStart(9)).join(''), row = (h) => ROWS.map(([k, , d, , by = 1]) => f(h[k] == null ? null : h[k] * by, d)).join(''), KEY = ROWS.map(([, u, , say], i) => `${i + 1} ${u}: ${say}`).join('. ');

if (cmd === 'parts') { const p = partsOf(build), all = p.parts.reduce((n, q) => n + q.kg, 0); console.log(`${'part'.padEnd(30)}${'kg'.padStart(8)}${'ahead mm'.padStart(10)}${'side mm'.padStart(9)}${'up mm'.padStart(8)}`); for (const q of p.parts) console.log(q.name.padEnd(30) + f(q.kg, 3, 8) + f(q.at[0] * 1e3, 0, 10) + f(q.at[1] * 1e3, 0, 9) + f((q.at[2] - p.road) * 1e3, 0, 8)); console.log(`${'all'.padEnd(30)}${f(all, 3, 8)}\nahead: of the middle between the trucks' closest bolts. up: above the road.`); }
else if (cmd === 'board') { const h = ask(); console.log(`${HEAD}\n${row(h)}\n\n${KEY}.\nOne wheel: ${(h.wheelSpin * 1e4).toFixed(2)} kg cm2 about its axle. Spinning the four up makes the board pick up speed as if it were ${h.asIf.toFixed(2)} kg heavier (${h.slower.toFixed(1)} % with a ${rider} lb rider). At 10 m/s they carry ${h.gyro.toFixed(2)} Nm s: swinging the board at 180 degrees a second loads the outside wheels with ${(h.gyro * Math.PI).toFixed(1)} Nm.`); }
else if (cmd === 'weight') { const w = { lb: +(a ?? lb0), behind: behind0, below: below0 }, h0 = ask(), h1 = ask([w]); console.log(`${''.padEnd(12)}${HEAD}\n${'bare'.padEnd(12)}${row(h0)}\n${`${w.lb} lb`.padEnd(12)}${row(h1)}\n\nThe weight's middle sits ${h1.weightsOver[0].toFixed(0)} mm ${h1.weightsOver[0] > 0 ? 'above' : 'below'} the line the deck leans about.\n${KEY}.`); }
else if (cmd === 'sweep') { if (!['behind', 'below', 'lb'].includes(a) || !b) { console.error('sweep <behind|below|lb> <v1,v2,...>'); process.exit(2); } console.log(`${a.padEnd(12)}${HEAD}`); for (const v of nums(b)) console.log(String(v).padEnd(12) + row(ask([{ lb: lb0, behind: behind0, below: below0, [a]: v }]))); console.log(`\n${KEY}.`); }
else if (cmd === 'table') {
  const t = tabulate({ model: 'board mass', made: { build, rider }, axes: [{ name: 'lb', unit: 'lb', values: [0, 1, 2, 3, 4, 6] }, { name: 'behind', unit: 'in', values: [-2, 2, 6, 10, 14, 18, 22] }, { name: 'below', unit: 'mm', values: [0, 15, 30, 45] }],
    units: { kg: 'kg', ahead: 'mm', high: 'mm', spin: 'kg m2', roll: 'kg m2', tips: 'Nm/rad', cross: 'Nm s2/rad', ownFront: 'share' } }, (lb, behind, below) => { const h = ask(lb ? [{ lb, behind, below }] : []); return { kg: h.kg, ahead: h.ahead, high: h.high, spin: h.spin, roll: h.roll, tips: h.tips, cross: h.cross, ownFront: h.ownFront }; });
  if (out) writeFileSync(out, JSON.stringify(t)); for (const k in t.out) { const d = t.out[k].data; console.log(k.padEnd(10) + f(Math.min(...d), 3, 10) + ' to' + f(Math.max(...d), 3, 10) + ` ${t.out[k].unit}`); } if (out) console.log(`written to ${out}`);
} else { console.error('parts, board, weight, sweep or table'); process.exitCode = 2; }
