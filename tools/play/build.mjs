/* Collect the app with a playground open into one folder that can be hosted as it is, for a private page to try ideas on without a release:
     node tools/play/build.mjs <playground> <out dir> --weather <snapshot dir> [--at <hour>] [--hours a-b] [--with name1,name2] [--from <city>] [--cam x,y,z,x,y,z] [--side A|B|both] [--levels no]
   With 'world' the app starts in the first one; with --from in that city of the app (city/sets.js), and the first one stands beside it, to see before and after.
   --cam: where the camera starts and what it looks at, as in a link the playground copies. --side: which side shows first. --levels no: without the roads outside of the city, a third of the files.
   The app's files are copied as they are; only index.html gets a few lines that open the playground and stop the clock at the moment of the saved weather (tools/play/snapshot.mjs).
   --hours: keep the clouds of these hours only (hours since the start of the snapshot), for fewer files.
   --with: variants that are data files and may not be in git, one <folder>/<name>.json each (VARIANTS below); only the files they name are copied. Prints { files, bytes } as JSON. */
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readJournal } from './journal.mjs';

const V3 = fileURLToPath(new URL('../../site/v3/', import.meta.url)), [name, out, ...rest] = process.argv.slice(2);
const opt = (k, d) => { const i = rest.indexOf('--' + k); return i < 0 ? d : rest[i + 1]; }, weather = opt('weather'), at = +opt('at', 24), extra = (opt('with', '') || '').split(',').filter(Boolean);
const VARIANTS = { world: 'lasercity/try' };
const TITLES = { clouds: ['Cloud playground', 'A 3D map of San Francisco with several ways of drawing its clouds to compare: side by side with a line to drag, from the street, from above and from far away, with the clock running, the frame rate, settings for each and a cost measurement. Works with touch and mouse.'],
  world: ['City geometry playground', 'A 3D map of San Francisco with several ways of building its city geometry to compare from the same places, with sizes, scores and frame rate. Works with touch and mouse.'] };
const LAYERS = /^(cause|depth|dry|sun|tsurf)\d\.u8$|^sat\d\.png$|^cloud_score\.json$/; // street data layers that nothing shows until asked: 40 MB
if (!TITLES[name] || !out || !weather || !existsSync(join(V3, `play/${name}.js`))) { console.error('usage: node tools/play/build.mjs clouds|world <out dir> --weather <snapshot dir> [--at hour] [--with a,b]'); process.exit(2); }
if (existsSync(out) && readdirSync(out).length && !existsSync(join(out, 'play', 'play.js'))) { console.error(`${out} is not empty and is not an earlier build`); process.exit(2); }
const ids = name === 'clouds' ? (await import('../../site/v3/clouds/registry.js')).CLOUDS.map((c) => c.id) : (await import('../../site/v3/city/cities.js')).CITIES.map((c) => c.id).concat(extra);
const notes = readJournal(name), lacking = ids.filter((id) => !notes[id]); // each variant is explained by its page in the research journal
if (lacking.length) { console.error(`no page in docs/journal for: ${lacking.join(', ')} (docs/journal/README.md says how to add one)`); process.exit(2); }
rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true });

for (const f of readdirSync(V3)) if (/\.(js|css|bin)$/.test(f)) cpSync(join(V3, f), join(out, f));
for (const d of ['game', 'city', 'ui', 'data', 'lasercity', 'clouds', 'gpu', 'play']) cpSync(join(V3, d), join(out, d), { recursive: true, filter: (p) => !p.replaceAll('\\', '/').includes(VARIANTS.world) && !/[\\/]play[\\/]rides$/.test(p) && !(opt('levels') === 'no' && (/[\\/]play[\\/]weather$/.test(p) || /[\\/]game[\\/]tracks[\\/]/.test(p) && !p.endsWith('registry.js'))) });
if (opt('levels') === 'no') writeFileSync(join(out, 'game/tracks/catalog.json'), '{"version":1,"tracks":[]}');
for (const v of extra) {
  const dir = VARIANTS[name], file = join(V3, dir, v + '.json'), named = new Set();
  JSON.stringify(JSON.parse(readFileSync(file)), (k, x) => { if (typeof x === 'string' && /^[\w./-]+\.(bin|json|png|webp)$/.test(x) && !x.includes('..')) named.add(x); return x; });
  for (const f of [v + '.json', ...named]) { const from = [join(V3, dir, f), join(V3, f)].find(existsSync); if (!from) throw new Error(`${v} names ${f}, which is not there`); const to = join(out, from.slice(V3.length)); mkdirSync(dirname(to), { recursive: true }); cpSync(from, to); }
}
writeFileSync(join(out, 'play', 'notes.json'), JSON.stringify({ [name]: notes }));
if (extra.length && VARIANTS[name]) writeFileSync(join(out, VARIANTS[name], 'index.json'), JSON.stringify(extra)); // the list the playground shows
const live = join(out, 'live_beta'); cpSync(weather, live, { recursive: true, filter: (p) => !LAYERS.test(p.split(/[\\/]/).pop()) });
const status = JSON.parse(readFileSync(join(live, 'status.json'))), moment = status.generated_iso || JSON.parse(readFileSync(join(live, 'index.json'))).data_as_of; delete status.generated_iso; writeFileSync(join(live, 'status.json'), JSON.stringify(status)); // without it the app asks for plain file names

const hours = (opt('hours', '') || '').match(/^(\d+)-(\d+)$/);
if (hours) {
  const [a, b] = hours.slice(1).map(Number), read = (f) => JSON.parse(readFileSync(join(live, f))), save = (f, v) => writeFileSync(join(live, f), JSON.stringify(v)), idx = read('index.json'), sky = read('sky/index.json'), t0 = Date.parse(idx.start_iso);
  const keep = (f) => { const h = (Date.parse(f.t) - t0) / 3600000; return h >= a - 1 && h <= b + 1; };
  for (const f of sky.frames) if (!keep(f)) rmSync(join(live, 'sky', f.file), { force: true });
  sky.frames = sky.frames.filter(keep); save('sky/index.json', sky);
  idx.fog3d.files = idx.fog3d.files.map((f, h) => { if (f && (h < a - 1 || h > b + 1)) { rmSync(join(live, f), { force: true }); return null; } return f; }); delete idx.fog5; rmSync(join(live, 'fog5'), { recursive: true, force: true }); save('index.json', idx);
}

const [title, about] = TITLES[name], html = readFileSync(join(V3, 'index.html'), 'utf8'), mark = '<script type="importmap">', t = '<title>Death Fog 3D</title>';
if (!html.includes(mark) || !html.includes(t)) throw new Error('index.html has changed: no import map or title');
const boot = `<script>{ // a published page has no address of its own: what the app reads from it comes from here, or from play.js when it starts the page again
  let q = null; try { q = sessionStorage.getItem('deathfog.play'); } catch (e) { q = null; }
  try { localStorage.setItem('df_live_range', '48'); } catch (e) { /* storage blocked: a day less to look at */ }
  window.__playq = q || 'beta=1&play=${name}&at=${at}&buses=0${name === 'world' && extra.length ? (opt('from') ? `&city=${opt('from')}&a=${opt('from')}&b=${extra[0]}&side=both` : `&city=${extra[0]}`) : ''}${opt('cam') ? `&cam=${opt('cam')}` : ''}${opt('side') ? `&side=${opt('side')}` : ''}'; const S = URLSearchParams, D = Date, off = ${Date.parse(moment)} - D.now();
  window.URLSearchParams = class extends S { constructor(a) { super(a || window.__playq); } };
  window.Date = class extends D { constructor(...a) { if (a.length) super(...a); else super(D.now() + off); } static now() { return D.now() + off; } }; // the weather is a saved moment, so the clock starts there
}</script>
`;
writeFileSync(join(out, 'index.html'), html.replace(t, `<title>${title}</title>\n<meta name="claude:search" content="${about}">`).replace(mark, boot + mark));
const files = readdirSync(out, { recursive: true }).map(String).filter((f) => statSync(join(out, f)).isFile()).map((f) => f.replaceAll('\\', '/')).sort();
console.log(JSON.stringify({ bytes: files.reduce((n, f) => n + statSync(join(out, f)).size, 0), files }));
