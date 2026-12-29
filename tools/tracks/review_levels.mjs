/* Reviews built levels, old against new, so that nobody has to do it by hand: one line a level, and only what is flagged needs a look.
   FAIL is a fault. LOOK is a change that may well be meant: check that it is.

     node tools/tracks/review_levels.mjs [level ...] [--all] [--base <git ref or folder>] [--tree <git ref or folder>] [--map]

   Without names: the levels whose files differ from --base (--all: every level). --base: what to compare with, by default the branch that beta
   is built from. --tree: what to review, by default this checkout. The build rules are this checkout's, so they also judge an older tree.
   --map: also ask the open map (OpenStreetMap, needs internet and curl) whether it has a tower or pole where each power tower stands.
   Exit code 1 if anything FAILs. It does not look at pictures, ride online or compare with street photos. */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadWorld } from '../../site/v3/game/world/index.js';
import { checkBuild, housesOf } from './check_build.mjs';

const HERE = fileURLToPath(new URL('../../', import.meta.url)), TRACKS = 'site/v3/game/tracks';
const BASE_REF = 'origin/claude/project-thread-3tee9c';
const SHOWN = 3;                  // faults of one kind that are spelled out
const STEPPED = 0.02;             // m the road may change by before it counts
const OFFS = [0, 2, -2];          // m from the middle of the road where old and new are compared
const AROUND = 14, BELOW = [20, 30, 40, 50]; // as endzone.js: the end zone round a car; m past a checkpoint where one who skates on must be helped back
const NEAR_POLE = 0.1;            // m of asphalt under a pole or lamp post that counts as standing on it
const DROPPED = 0.8;              // fewer than this share of the old things is worth a look
const PLACED = 0.6;               // fewer than this share of the listed lamps standing is worth a look: the game leaves out those it cannot place
const CURB_OFF = 0.3;             // m past its street's edge where a curb must be clear of other asphalt
const MAPPED = 40, SQUARE = 700;  // m: a tower farther than this from every mapped one is worth a look; the side of the squares the map is asked for

const args = process.argv.slice(2), opt = (name) => { const i = args.indexOf(name); return i < 0 ? null : args.splice(i, 2)[1]; };
const baseArg = opt('--base') ?? BASE_REF, treeArg = opt('--tree'), all = args.includes('--all'), map = args.includes('--map'), names = args.filter((a) => !a.startsWith('--'));
const temps = [];

/** A folder with the tree of `what`: a folder as it is, or a git ref unpacked into a temporary one. */
function treeOf(what) {
  if (existsSync(what) && statSync(what).isDirectory()) return resolve(what);
  const dir = mkdtempSync(join(tmpdir(), 'review-levels-')); temps.push(dir);
  const tar = execFileSync('git', ['archive', '--format=tar', what, 'site/v3', 'server'], { cwd: HERE, maxBuffer: 2 ** 30 });
  execFileSync('tar', ['-x', '-C', dir], { input: tar }); return dir;
}

const json = (file) => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return null; } };
const read = async (u) => { const b = readFileSync(new URL(u)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
const levelsIn = (tree) => readdirSync(join(tree, TRACKS), { withFileTypes: true }).filter((e) => e.isDirectory() && existsSync(join(tree, TRACKS, e.name, 'meta.json'))).map((e) => e.name).sort();
function differs(a, b, id) {
  const files = (t) => { const d = join(t, TRACKS, id); return existsSync(d) ? readdirSync(d, { recursive: true }).filter((f) => statSync(join(d, f)).isFile()).sort() : []; };
  const A = files(a), B = files(b); return A.join() !== B.join() || A.some((f) => !readFileSync(join(a, TRACKS, id, f)).equals(readFileSync(join(b, TRACKS, id, f))));
}

/** The level as a tree's own game and server make it. */
async function open(tree, id) {
  const at = (f) => import(pathToFileURL(join(tree, f)).href);
  const { loadCity } = await at('server/relay/world.mjs'), zone = await at('site/v3/game/world/endzone.js'), city = await loadCity({ level: id, walls: true, sim2: true });
  const routes = [...city.routes.values()], world = city.world; world.endZones ||= zone.endZones(world, routes);
  const { placeLamps } = await at('site/v3/game/world/lamps.js'), { plantPoles } = await at('site/v3/city/poles.js');
  const dir = join(tree, TRACKS, id), lamps = json(join(dir, 'lamps.json')), poles = json(join(dir, 'overhead.json')), listed = lamps?.lamps.length || 0; // only for the eye, so the server's loading leaves them out
  const posts = Object.create(world); if (poles) posts.overhead = plantPoles(poles, world); // some lamps hang on wooden poles
  return { world, routes, data: city.data, inEndZone: zone.inEndZone, listed, lamps: listed ? placeLamps(posts, lamps) : [] };
}

const longest = (routes) => routes.reduce((a, r) => (r.length > a.length ? r : a));
const surface = (world, x, z, y) => world.surface(x, z, 0, 0, {}, y);

/** Every car at a bottom is off the asphalt and off the sidewalk. */
function cars(L, fail) {
  for (const c of L.world.endZones.flatMap((q) => q.cars)) {
    const co = Math.cos(c.h), si = Math.sin(c.h); let on = '';
    for (const a of [-1, 0, 1]) for (const b of [-1, 0, 1]) { const s = surface(L.world, c.x + co * a * c.halfL - si * b * c.halfW, c.z + si * a * c.halfL + co * b * c.halfW, c.y); if (s.onRoad) on = 'the road'; else if (L.world.walks && s.paved) on ||= 'a sidewalk'; }
    if (on) fail('parked car', `at ${c.x.toFixed(0)}, ${c.z.toFixed(0)} it stands on ${on}`);
  }
}

/** Where a run ends and the road goes on, one who skates on and leaves the road is put back: only the cars count as the end zone there. */
function checkpoints(L, fail) {
  const full = longest(L.routes), o = {};
  for (const run of L.routes) {
    const end = run.end || run.at(run.length, {}), p = full.project(end.x, end.z, 0, full.length, {});
    if (run === full || p.s > full.length - BELOW.at(-1)) continue;
    const q = full.at(p.s, {}); if (Math.hypot(q.x - end.x, q.z - end.z) > 5) continue; // another road
    const cars = L.world.endZones.flatMap((z) => z.cars);
    const held = BELOW.filter((m) => { full.at(p.s + m, o); return L.inEndZone(L.world.endZones, o.x, o.z, run.id) && cars.every((c) => Math.hypot(c.x - o.x, c.z - o.z) >= AROUND); });
    if (held.length) fail('checkpoint', `run "${run.name || run.id}": ${held.join(', ')} m below its end nobody is put back on the road`);
  }
}

/** Lamps and poles stand off the asphalt, curbs keep off other streets and junctions, and the rows of road paint are whole. */
function beside(L, dir, fail, look) {
  const at = (x, z) => [[0, 0], [NEAR_POLE, 0], [-NEAR_POLE, 0], [0, NEAR_POLE], [0, -NEAR_POLE]].some(([a, b]) => surface(L.world, x + a, z + b).onRoad), spot = (x, z) => `at ${x.toFixed(0)}, ${z.toFixed(0)}`;
  for (const p of L.lamps) if (at(p.x, p.z)) fail('lamp', `${spot(p.x, p.z)} it stands on the asphalt`); // where the game puts it: lamps.json has the light, which hangs over the street
  if (L.lamps.length < L.listed * PLACED) look('lamps', `only ${L.lamps.length} of ${L.listed} listed ones stand`);
  for (const q of json(join(dir, 'overhead.json'))?.poles || []) if (at(q[0], q[1])) fail('pole', `${spot(q[0], q[1])} it stands on the asphalt`);
  for (const [edge, side, a, b] of json(join(dir, 'edge.json'))?.curbs || []) {
    let bad = 0, first = null;
    for (let s = a; s < b; s += 1) { const p = L.world.road.along(edge, s, side * (L.world.graph.edgeHalfW[edge] + CURB_OFF), {}), q = surface(L.world, p.x, p.z, p.y); if (q.onRoad && (q.edge !== edge || q.node >= 0)) { bad++; first ||= spot(p.x, p.z); } }
    if (bad) fail('curb', `${first} it lies on another street's asphalt, ${bad} m of it`);
  }
  for (const [edge, rows] of Object.entries(json(join(dir, 'paint.json')) || {})) rows.forEach(([a, b], i) => { if (!(b > a)) fail('paint', `street ${edge}: a row without a length at ${a} m`); else if (i && Math.abs(rows[i - 1][1] - a) > 0.01) fail('paint', `street ${edge}: a gap or overlap at ${a} m`); });
}

/** UTM (meta.crs, north) to and from latitude and longitude, to a fraction of a meter (Snyder, USGS paper 1395). */
function utm(crs) {
  const a = 6378137, f = 1 / 298.257223563, e = f * (2 - f), E = e / (1 - e), k = 0.9996, rad = Math.PI / 180, mid = ((Number(crs.slice(-2)) - 1) * 6 - 177) * rad;
  const M = (p) => a * ((1 - e / 4 - 3 * e ** 2 / 64 - 5 * e ** 3 / 256) * p - (3 * e / 8 + 3 * e ** 2 / 32 + 45 * e ** 3 / 1024) * Math.sin(2 * p) + (15 * e ** 2 / 256 + 45 * e ** 3 / 1024) * Math.sin(4 * p) - (35 * e ** 3 / 3072) * Math.sin(6 * p));
  return {
    to(lat, lon) {
      const p = lat * rad, N = a / Math.sqrt(1 - e * Math.sin(p) ** 2), T = Math.tan(p) ** 2, C = E * Math.cos(p) ** 2, A = (lon * rad - mid) * Math.cos(p);
      return [500000 + k * N * (A + (1 - T + C) * A ** 3 / 6 + (5 - 18 * T + T * T + 72 * C - 58 * E) * A ** 5 / 120), k * (M(p) + N * Math.tan(p) * (A * A / 2 + (5 - T + 9 * C + 4 * C * C) * A ** 4 / 24 + (61 - 58 * T + T * T + 600 * C - 330 * E) * A ** 6 / 720))];
    },
    from(x, y) {
      const mu = y / k / (a * (1 - e / 4 - 3 * e ** 2 / 64 - 5 * e ** 3 / 256)), g = (1 - Math.sqrt(1 - e)) / (1 + Math.sqrt(1 - e));
      const p = mu + (3 * g / 2 - 27 * g ** 3 / 32) * Math.sin(2 * mu) + (21 * g * g / 16 - 55 * g ** 4 / 32) * Math.sin(4 * mu) + (151 * g ** 3 / 96) * Math.sin(6 * mu);
      const N = a / Math.sqrt(1 - e * Math.sin(p) ** 2), R = a * (1 - e) / (1 - e * Math.sin(p) ** 2) ** 1.5, T = Math.tan(p) ** 2, C = E * Math.cos(p) ** 2, D = (x - 500000) / (N * k);
      const lat = p - (N * Math.tan(p) / R) * (D * D / 2 - (5 + 3 * T + 10 * C - 4 * C * C - 9 * E) * D ** 4 / 24 + (61 + 90 * T + 298 * C + 45 * T * T - 252 * E - 3 * C * C) * D ** 6 / 720);
      return [lat / rad, (mid + (D - (1 + 2 * T + C) * D ** 3 / 6 + (5 - 2 * C + 28 * T - 3 * C * C + 8 * E + 24 * T * T) * D ** 5 / 120) / Math.cos(p)) / rad];
    },
  };
}

/** Each power tower has a tower or pole of the open map near it. A tower the map lacks may be real: look. */
function mapped(dir, look) {
  const towers = json(join(dir, 'power.json'))?.towers; if (!towers?.length) return;
  const m = json(join(dir, 'meta.json')), P = utm(m.crs), found = [];
  for (const key of new Set(towers.map(([x, z]) => `${Math.floor(x / SQUARE)},${Math.floor(z / SQUARE)}`))) {
    const [i, j] = key.split(',').map(Number), [s, w] = P.from(m.x0 + i * SQUARE - MAPPED, m.y0 - (j + 1) * SQUARE - MAPPED), [n, e] = P.from(m.x0 + (i + 1) * SQUARE + MAPPED, m.y0 - j * SQUARE + MAPPED);
    const out = execFileSync('curl', ['-sS', '--fail', '--retry', '2', '--max-time', '60', '-A', 'level-check', `https://api.openstreetmap.org/api/0.6/map.json?bbox=${[w, s, e, n].map((v) => v.toFixed(5))}`], { maxBuffer: 2 ** 28, stdio: ['ignore', 'pipe', 'pipe'] });
    for (const q of JSON.parse(out).elements) if (q.type === 'node' && ['tower', 'pole', 'portal'].includes(q.tags?.power)) { const [x, y] = P.to(q.lat, q.lon); found.push([x - m.x0, m.y0 - y]); }
  }
  towers.forEach(([x, z, foot, top], i) => { const d = Math.min(...found.map(([a, b]) => Math.hypot(a - x, b - z))); if (d > MAPPED) look('tower', `${i}, ${(top - foot).toFixed(0)} m tall at ${x.toFixed(0)}, ${z.toFixed(0)}: ${d < Infinity ? `the nearest one of the open map is ${d.toFixed(0)} m away` : 'the open map has none near'}`); });
}

/** Old against new along the longest road: the ground one rides on, where the asphalt is, and walls that were not there. */
function road(A, B, fail) {
  const R = longest(A.routes), o = {};
  for (const off of OFFS) {
    let high = [0, 0], lost = 0, walls = 0, first = '';
    for (let s = 1; s < R.length; s += 1) {
      R.at(s, o); const x = o.x - o.tz * off, z = o.z + o.tx * off, [a, b] = [A, B].map((L) => { const f = surface(L.world, x, z, o.y); return { y: f.y, on: f.onRoad, hit: !!L.world.collide(x, z, 0.3, {}, f.y).hits }; });
      const d = Math.abs(a.y - b.y); if (d > high[0]) high = [d, s]; if (a.on !== b.on) { lost++; first ||= `${s.toFixed(0)} m down`; } if (b.hit && !a.hit) { walls++; first ||= `${s.toFixed(0)} m down`; }
    }
    const where = off ? `${Math.abs(off)} m ${off > 0 ? 'right' : 'left'} of the middle` : 'in the middle';
    if (high[0] > STEPPED) fail('road', `${where} the ground differs by up to ${high[0].toFixed(2)} m, at ${high[1].toFixed(0)} m down`);
    if (lost) fail('road', `${where} asphalt and not asphalt changed over ${lost} m, first ${first}`);
    if (walls) fail('road', `${where} there is something new to run into, over ${walls} m, first ${first}`);
  }
}

/** How many things of each kind a level holds: the longest list in each of its files. */
function counts(dir) {
  const out = {};
  for (const f of ['power', 'barriers', 'fences', 'signs', 'lamps', 'overhead', 'edge', 'paint', 'humps', 'sidewalks', 'driveways', 'surface']) {
    const d = json(join(dir, `${f}.json`)); if (!d) continue;
    if (f === 'edge') { for (const k of ['curbs', 'posts', 'turnouts']) out[k] = (d[k] || []).length; } else if (f === 'fences') { out.fences = d.fences.length; out.gates = d.fences.filter((q) => q[0] === 'gate').length; } else if (f === 'paint') out['paint rows'] = Object.values(d).flat().length;
    else out[f] = Array.isArray(d) ? d.length : Math.max(0, ...Object.values(d).map((v) => (Array.isArray(v) ? v.length : v && typeof v === 'object' ? Object.keys(v).length : 0)));
  }
  return out;
}

/** What got lost or appeared since the old one. */
function changes(a, b, dirA, dirB, look) {
  const A = counts(dirA), B = counts(dirB); for (const k of Object.keys(A)) if ((B[k] || 0) < A[k] * DROPPED && A[k] - (B[k] || 0) >= 3) look('fewer', `${k}: ${A[k]} before, ${B[k] || 0} now`);
  if (!a) return; const old = new Set(a.routes.map((r) => r.id)), ids = new Set(b.routes.map((r) => r.id));
  for (const id of old) if (!ids.has(id)) look('runs', `gone: ${id}`);
  for (const r of b.routes) if (!old.has(r.id)) look('runs', `new: "${r.name || r.id}"; see that the Overworld offers the right run first`);
}

async function review(id, base, tree) {
  const found = { fail: new Map(), look: new Map() }, note = (to) => (kind, text) => { if (!found[to].has(kind)) found[to].set(kind, []); found[to].get(kind).push(text); }, fail = note('fail'), look = note('look');
  const dir = join(tree, TRACKS, id), old = base && join(base, TRACKS, id), step = async (kind, f) => { try { await f(); } catch (e) { fail(kind, String(e?.message || e).split('\n')[0].slice(0, 200)); } };
  await step('build rules', async () => {
    const at = `${pathToFileURL(dir).href}/`, data = await loadWorld({ base: '', dataDir: at, buildings: null, drawn: true, read }), named = json(join(dir, 'roads.json'));
    for (const w of checkBuild(data, await housesOf(at, read)).wrong) fail('build rules', w);
    for (const k of ['edge', 'power', 'barriers', 'overhead', 'paint', 'fences', 'signs', 'lamps']) if (named[k] && !data[k]) fail('build rules', `${named[k]} cannot be read`);
  });
  let now = null, before = null;
  await step('loading', async () => { now = await open(tree, id); }); // as the online server loads it
  if (now) {
    await step('parked cars', () => cars(now, fail)); await step('checkpoints', () => checkpoints(now, fail)); await step('beside the road', () => beside(now, dir, fail, look));
    if (map) await step('open map', () => mapped(dir, look));
    const toml = existsSync(join(dir, 'source/level.toml')) ? readFileSync(join(dir, 'source/level.toml'), 'utf8') : '', listed = json(join(tree, TRACKS, 'catalog.json'))?.tracks.find((t) => t.id === id);
    if (!listed) fail('list', 'catalog.json does not name it'); else if (/^ends_at\s*=/m.test(toml) && !listed.routes.some((r) => r.first)) fail('list', 'level.toml says where it ends (ends_at), but the list marks no run to offer first');
    if (old && existsSync(join(old, 'meta.json'))) await step('old against new', async () => { before = await open(base, id); road(before, now, fail); if (before.data.worldId !== now.data.worldId) look('world id', 'changed: page and online server must go out together'); });
  }
  if (old && existsSync(old)) await step('old against new', () => changes(before, now || { routes: [] }, old, dir, look)); else look('new level', 'nothing to compare it with: look at all of it');

  const verdict = found.fail.size ? 'FAIL' : found.look.size ? 'LOOK' : 'PASS';
  console.log(`${verdict}  ${id}`);
  for (const [to, label] of [['fail', 'FAIL'], ['look', 'LOOK']]) for (const [kind, list] of found[to]) { for (const t of list.slice(0, SHOWN)) console.log(`      ${label} ${kind}: ${t}`); if (list.length > SHOWN) console.log(`      ${label} ${kind}: and ${list.length - SHOWN} more`); }
  return verdict;
}

try {
  const tree = treeArg ? treeOf(treeArg) : resolve(HERE), base = baseArg === 'none' ? null : treeOf(baseArg);
  const here = levelsIn(tree), ids = names.length ? names : all || !base ? here : here.filter((id) => differs(base, tree, id));
  const unknown = ids.filter((id) => !here.includes(id)); if (unknown.length) throw new Error(`no such level: ${unknown.join(', ')}`);
  if (base && !names.length) for (const id of levelsIn(base)) if (!here.includes(id)) console.log(`LOOK  ${id}\n      LOOK gone: the old tree has it, this one does not`);
  if (!ids.length) console.log(`No level differs from ${baseArg}. --all reviews every level.`);
  const out = []; for (const id of ids) out.push(await review(id, base, tree));
  if (ids.length) console.log(`${out.length} levels: ${['PASS', 'LOOK', 'FAIL'].map((v) => `${out.filter((q) => q === v).length} ${v}`).join(', ')}`);
  process.exitCode = out.includes('FAIL') ? 1 : 0;
} finally { for (const d of temps) rmSync(d, { recursive: true, force: true }); }
