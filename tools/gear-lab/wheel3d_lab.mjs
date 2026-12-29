/* The wheel's running surface solved in 3D. Guide: README.md beside this file, "The running surface in 3D".
     node tools/gear-lab/wheel3d_lab.mjs solve [name ...]      work out the tables of the reference wheels (or the named ones, or a JSON wheel) that are missing: about ten minutes a shape on four cores
     node tools/gear-lab/wheel3d_lab.mjs show <name> [--load N] [--side q]   where the load sits across the running surface, with the road pushing sideways with q times the load
     node tools/gear-lab/wheel3d_lab.mjs hertz                 a plain cylinder against the textbook's line contact (half a minute) */
import { WHEELS } from './reference.mjs';
import { wheelOf } from './wheel.mjs';
import { urethane } from './urethane.mjs';
import { slice, onRoad, across, footprint, shapeOf } from './wheel3d.mjs';
import { solvedOf, solveShapes } from './wheel3d_store.mjs';

const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : args.splice(i, 2)[1]; }, load = +opt('load', 233), side = +opt('side', 0), [cmd = 'show', ...names] = args;
const specOf = (x) => { if (WHEELS[x]) return WHEELS[x]; try { return JSON.parse(x); } catch { console.error(`No wheel "${x}". Known: ${Object.keys(WHEELS).join(', ')}, or a JSON object.`); process.exit(2); } };

if (cmd === 'solve') { const list = (names.length ? names : Object.keys(WHEELS)).map((k) => wheelOf(specOf(k))), t = Date.now(), n = await solveShapes(list, (s) => console.log(`${s}, ${((Date.now() - t) / 60e3).toFixed(1)} min`)); console.log(n ? `${n} shapes solved.` : 'Nothing to solve: every one of them has its table.'); }
else if (cmd === 'show') {
  const spec = specOf(names[0] ?? 'usual'), w = wheelOf(spec), t = solvedOf(w); if (!t) { console.error(`No table for this shape yet: node tools/gear-lab/wheel3d_lab.mjs solve ${names[0] ?? 'usual'}`); process.exit(2); }
  const E = urethane(spec).E0 / 1e6, f = footprint(t, load / E, side), sum = f.line.reduce((n, v, j) => n + v * f.dy[j], 0), cy = f.line.reduce((n, v, j) => n + v * f.dy[j] * f.y[j], 0) / sum, most = Math.max(...f.line);
  console.log(`${spec.name ?? names[0]}: ${load} N, the road pushes the running surface ${side >= 0 ? 'toward the board' : 'away from the board'} with ${Math.abs(side)} of it. Shape ${JSON.stringify(shapeOf(w))}`);
  console.log(`sinks ${f.sink.toFixed(2)} mm; the load's middle sits ${cy.toFixed(1)} mm ${cy >= 0 ? 'toward the board' : 'toward the outside'} of the running surface's middle\n  y mm   N per mm   length mm`);
  f.y.forEach((y, j) => console.log(`${y.toFixed(1).padStart(6)} ${(f.line[j] * E).toFixed(2).padStart(9)} ${(2 * f.a[j]).toFixed(1).padStart(8)}   ${'#'.repeat(Math.round(40 * f.line[j] / most))}`));
} else if (cmd === 'hertz') {
  const w = wheelOf({ dia: 0.072, patch: 0.05, width: 0.05, lipR: 0.0003, coreW: 0.0495, coreDia: 0.02, set: 0 }), mesh = slice(w), road = onRoad(w, { mesh }), s = road.to(0.8), rows = across(mesh, road.spots()), mid = rows[rows.length >> 1], a = Math.sqrt(4 * mid.line * w.R * 1e3 * 0.75 / Math.PI);
  console.log(`A 72 mm cylinder of urethane, 50 mm wide on a 20 mm core, pressed 0.8 mm into the road: carries ${s.Fz.toFixed(1)} E mm2.\nAt mid width: half length ${mid.a.toFixed(2)} mm, textbook ${a.toFixed(2)}; peak pressure ${mid.peak.toFixed(4)} E, textbook ${(2 * mid.line / (Math.PI * a)).toFixed(4)}. The textbook's cylinder lies on endless rubber; this one has a core 26 mm below, which makes the contact a little shorter and harder.`);
} else { console.error('solve, show or hertz'); process.exit(2); }
