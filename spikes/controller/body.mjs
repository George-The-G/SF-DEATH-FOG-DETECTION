/* Which body he practises with: switches of the physics that are off in the game, set for this run only.
     BODY=HEFT.on=1,POWER.on=1,PULL.on=1 node spikes/controller/train.mjs ...      tables of biomech.js, arms.js, slide_sense.js and wheel_wear.js
   Without it: the game as it is. It goes into the record of the training, and into what a half done training must match. */
import * as biomech from '../../site/v3/game/skater/biomech.js';
import * as arms from '../../site/v3/game/skater/arms.js';
import * as sense from '../../site/v3/game/skater/slide_sense.js';
import * as wear from '../../site/v3/game/skater/wheel_wear.js';
export const BODY = process.env.BODY || '';
export function setBody(text) {
  for (const t of text.split(',').filter(Boolean)) {
    const [path, val] = t.split('='), [name, key] = path.split('.'), tab = [biomech, arms, sense, wear].map((f) => f[name]).find((x) => x && typeof x === 'object');
    if (!tab || !(key in tab) || !Number.isFinite(+val)) throw new Error(`BODY: no number ${t}`); tab[key] = typeof tab[key] === 'boolean' ? !!+val : +val;
  }
}
setBody(BODY);
