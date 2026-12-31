/* A training as code the page can load: node spikes/playgrounds/falls/pack.mjs net.json [out.js] */
import { readFileSync, writeFileSync } from 'node:fs'; const [from, out = new URL('trained.js', import.meta.url)] = process.argv.slice(2), o = JSON.parse(readFileSync(from));
writeFileSync(out, `/* What he learned about falling: made by spikes/playgrounds/falls/pack.mjs from a training (train.mjs, seed ${o.seed}, ${o.rounds} rounds). Not written by hand. */\nexport default { shape: ${JSON.stringify(o.shape)}, w: ${JSON.stringify(o.w.map((x) => +x.toFixed(4)))} };\n`);
