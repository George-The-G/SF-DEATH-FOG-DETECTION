/* node spikes/connected_body/build.mjs <out dir>: the page that rides today's skater and the one with connected shoulders and arms side by side. Both are the game's own files;
   the second copy only has its trial switches on (CHEST and KNEES in skater/biomech.js, ARMS in skater/arms.js, `joined` and `whole` in render/pose.js). weights.js: the training he got for this body (training6/t1-701 in the project files: practice on smooth and bad roads, legs, waist and arms he tenses himself, begun from braced legs for the kick; the better of two). */
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)), v3 = path.join(here, '../../site/v3'), out = process.argv[2]; if (!out) throw new Error('out dir?');
const seen = new Set();
const take = (f) => { f = path.normalize(f); if (seen.has(f)) return; seen.add(f); const s = fs.readFileSync(path.join(v3, f), 'utf8'); for (const m of s.matchAll(/(?:from|import)\s*\(?['"](\.[^'"]+)['"]/g)) take(path.join(path.dirname(f), m[1])); };
for (const f of ['skater/player2.js', 'ui/hand.js', 'render/entities.js', 'open/room.js']) take('game/' + f);
fs.rmSync(out, { recursive: true, force: true });
const ON = { 'game/skater/biomech.js': [['CHEST = { on: 0', 'CHEST = { on: 1'], ['KNEES = { on: 0', 'KNEES = { on: 1']], 'game/skater/arms.js': [['\n  on: 0,', '\n  on: 1,']], 'game/render/pose.js': [['  joined: 0,', '  joined: 1,'], ['  whole: 0,', '  whole: 1,']] };
for (const side of ['now', 'new']) for (const f of seen) {
  const to = path.join(out, side, f); fs.mkdirSync(path.dirname(to), { recursive: true }); let s = fs.readFileSync(path.join(v3, f), 'utf8');
  if (side === 'new') for (const [a, b] of ON[f] || []) { if (!s.includes(a)) throw new Error(f + ' has changed'); s = s.replace(a, b); }
  if (side === 'new' && f === 'game/skater/slide_weights.js') s = fs.readFileSync(path.join(here, 'weights.js'), 'utf8');
  fs.writeFileSync(to, s);
}
for (const f of ['index.html', 'page.js']) fs.copyFileSync(path.join(here, f), path.join(out, f));
console.log(seen.size * 2 + 2, 'files');
