/* The game's physics, taken from this checkout or from another one (--physics <folder>), so that two versions can be judged by the same yardstick.
   Only what is being judged comes from there. Roads, recordings and scoring always come from the checkout the benchmark runs in. */
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const ROOT = resolve(fileURLToPath(new URL('../..', import.meta.url)));

/** { board, bio, hardware, sim2, thumb, sense, weights, print }: the modules of the physics in `root`, and a fingerprint of their files. */
export async function loadPhysics(root = ROOT) {
  const dir = resolve(root, 'site', 'v3', 'game'), get = (f) => import(pathToFileURL(resolve(dir, f)).href);
  const [board, bio, hardware, sim2, thumb, sense, weights] = await Promise.all(['skater/board_sim.js', 'skater/biomech.js', 'skater/hardware.js', 'skater/sim2.js', 'ui/thumb.js', 'skater/slide_sense.js', 'skater/slide_weights.js'].map(get));
  const h = createHash('sha256');
  for (const f of ['skater/board_sim.js', 'skater/biomech.js', 'skater/hardware.js', 'skater/sim2.js', 'skater/slide_sense.js', 'skater/slide_weights.js', 'ui/thumb.js', 'core/dmath.js', 'sim/body.js']) h.update(readFileSync(resolve(dir, f), 'utf8').replace(/\r/g, ''));
  return { board, bio, hardware, sim2, thumb, sense, weights, print: h.digest('hex').slice(0, 10) };
}

/** Fingerprint of a level's road, so that scores on two builds of a road are never compared by accident. */
export function roadPrint(track) {
  const dir = resolve(ROOT, 'site', 'v3', 'game', 'tracks', track), h = createHash('sha256');
  if (!readdirSync(resolve(dir, '..')).includes(track)) return 'made from the rides';
  for (const f of ['roads.bin', 'routes.json']) h.update(readFileSync(resolve(dir, f)));
  return h.digest('hex').slice(0, 10);
}
