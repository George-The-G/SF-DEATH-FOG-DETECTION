/* How hard real wheels hold at each slide angle as the board comes back, and how hard they pull as they grip again, beside the game's wheels of an own board (wheel_wear.js),
   on every recorded slide whose angle is known. Behind docs/game/URETHANE.md, part 4.
     node tools/physics-bench/slope.mjs                         as the game rides, for a few rebounds of the wheel (makers hardly print it)
     node tools/physics-bench/slope.mjs --set '{"holds":0}'     with switches of THANE set otherwise
     node tools/physics-bench/slope.mjs --rebound 0.8,0.85
   The rig (rig.mjs) turns the board as it was recorded; the riders' own wheels are mounted as the Board page would build them. Fresh recordings are left alone. Prints averages over all rides only. */
import { loadPhysics } from './physics.mjs';
import { riders, loadRider, ledger } from './library.mjs';
import { pieces, ride, mean, rms } from './events.mjs';
import { buildOf, specOf } from '../../site/v3/game/skater/workshop.js';
import { THANE } from '../../site/v3/game/skater/wheel_wear.js';

const args = process.argv.slice(2), opt = (n, d) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : d);
Object.assign(THANE, JSON.parse(opt('set', '{}')));
const BINS = [14, 20, 27, 35, 45, 60, 90], rebounds = opt('rebound', '0.7,0.8,0.85,0.9,0.95').split(',').map(Number), physics = await loadPhysics(), book = ledger();
const libs = riders().map((id) => loadRider(id, physics.hardware.PRESETS)).map((l) => ({ ...l, runs: l.runs.filter((r) => r.gyro && book.of(r) !== 'fresh') })).filter((l) => l.runs.length);
const two = (a) => a.map((x) => x.toFixed(2)).join(' ');
console.log(`THANE ${JSON.stringify(THANE)}; slide angles ${BINS.slice(0, -1).map((a, i) => `${a}-${BINS[i + 1]}`).join(' ')}`);
for (const reb of rebounds) {
  const real = BINS.slice(1).map(() => []), sim = BINS.slice(1).map(() => []), hook = [], hookReal = [], lost = []; let n = 0;
  for (const { rider, spec, runs } of libs) {
    const own = { ...spec, wheels: { ...specOf(buildOf({ ...spec, wheels: { ...spec.wheels, rebound: reb } }, 'none')).wheels, massEach: spec.wheels.massEach } };
    for (const run of runs) for (const p of pieces(run)) {
      if (p.kind !== 'slide' || !p.sure) continue; n++;
      const r = ride(physics, run, p, own, { mass: rider.mass, cda: rider.cda ?? 0.33 }), R = r.rows, far = R.reduce((m, q, i) => (Math.abs(q.slip) > Math.abs(R[m].slip) ? i : m), 0), g = (q, a, b) => Math.hypot(q[a], q[b]); lost.push(r.off);
      for (const q of R.slice(far)) { const k = BINS.findIndex((a, i) => Math.abs(q.slip) >= a && Math.abs(q.slip) < BINS[i + 1]); if (k >= 0 && k < real.length) { real[k].push(g(q, 'foreReal', 'sideReal')); sim[k].push(g(q, 'fore', 'side')); } }
      const back = R.slice(far).filter((q) => Math.abs(q.slip) < 20); if (back.length > 3) { hook.push(Math.max(...back.map((q) => Math.abs(q.side)))); hookReal.push(Math.max(...back.map((q) => Math.abs(q.sideReal)))); }
    }
  }
  const a = real.map(mean), b = sim.map(mean), k = b.reduce((s, x, i) => s + x * a[i], 0) / b.reduce((s, x) => s + x * x, 0);
  if (reb === rebounds[0]) console.log(`${n} slides, recorded          ${two(a)}   hook ${mean(hookReal).toFixed(2)}`);
  console.log(`rebound ${reb.toFixed(2)}, game             ${two(b)}   hook ${mean(hook).toFixed(2)}   misfit ${rms(b.map((x, i) => x - a[i])).toFixed(3)}, with the level left free (x${k.toFixed(2)}) ${rms(b.map((x, i) => k * x - a[i])).toFixed(3)}; hook off by ${rms(hook.map((x, i) => x - hookReal[i])).toFixed(2)}; speed lost off by ${rms(lost).toFixed(1)} km/h, on average ${mean(lost).toFixed(1)}`);
}
