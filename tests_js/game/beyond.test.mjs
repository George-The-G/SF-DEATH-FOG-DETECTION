/* The levels of the Overworld's catalog: every one listed is there, rolls downhill, has a photo that may be published, and does not touch the player's place in the city. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { buildPlayUrl, readOverworldConfig, CREDITS } from '../../site/v3/game/tracks/registry.js';
import { createMe } from '../../site/v3/game/open/me.js';

const BASE = new URL('../../site/v3/', import.meta.url), json = async (p) => JSON.parse(await readFile(new URL(p, BASE), 'utf8')), levelDir = (id) => `game/tracks/${id}/`;
const LEVELS = (await json('game/tracks/catalog.json')).tracks.map((t) => ({ ...t, route: t.routes[0].id, length_m: t.routes[0].length, drop_m: t.routes[0].drop }));

const HAMILTON = LEVELS.find((l) => l.id === 'mt-hamilton');

test('every level in the list has its files, and the numbers in the list are the road\'s own', async () => {
  for (const l of LEVELS) {
    const { routes } = await json(`${levelDir(l.id)}routes.json`), r = routes.find((q) => q.id === l.route); assert.ok(r, l.route);
    const len = r.poly.slice(1).reduce((a, p, i) => a + Math.hypot(p[0] - r.poly[i][0], p[2] - r.poly[i][2]), 0);
    assert.ok(Math.abs(len - l.length_m) < 30, `${l.id}: length ${len}`); assert.ok(Math.abs(r.drop_m - l.drop_m) < 1, `${l.id}: drop ${r.drop_m}`);
  }
});

test('gravity first: a level never climbs above its start and ends at its lowest', async () => {
  for (const l of LEVELS) {
    const { routes } = await json(`${levelDir(l.id)}routes.json`), y = routes.find((q) => q.id === l.route).poly.map((p) => p[1]), low = Math.min(...y);
    assert.ok(Math.max(...y) - y[0] <= 4, `${l.id}: climbs above the start`); assert.ok(y[y.length - 1] - low <= 4, `${l.id}: ends above its lowest point`);
  }
});

test('the ground photo is one that may be published', async () => {
  for (const l of LEVELS) assert.match((await json(`${levelDir(l.id)}meta.json`)).ground_albedo.source, /^USGS/, `${l.id}: its photo`);
  assert.ok(!/arcgisonline/.test(await readFile(new URL('../../tools/tracks/biome.py', import.meta.url), 'utf8')));
  for (const need of ['OpenStreetMap', 'Open-Meteo', 'USGS']) assert.ok(CREDITS.some(([t]) => t.includes(need)), need);
});

test('the Skate button opens the game with the switches the city has on beta', () => {
  const p = new URL(buildPlayUrl(HAMILTON, { routeId: HAMILTON.route }), 'https://a.b/').searchParams;
  assert.equal(p.get('track'), 'mt-hamilton'); assert.equal(p.get('from'), 'overworld'); for (const k of ['newskater', 'tidy']) assert.equal(p.get(k), '1', k);
});

test('the pages use no map that needs a key or forbids it, and building is asked of this computer only', async () => {
  const js = await readFile(new URL('overworld.js', BASE), 'utf8'); assert.ok(!/arcgisonline|cartocdn/.test(js));
  assert.ok(!('builderUrl' in readOverworldConfig()) && /if \(HOME\) try \{\s*const r = await fetch\('\/api\/catalog'/.test(js));
});

test('riding elsewhere leaves the player\'s place in San Francisco alone', () => {
  const kept = new Map(), storage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) };
  const city = createMe({ storage }); city.stand(10, 20, 1); city.save();
  const away = createMe({ storage, away: true }); assert.equal(away.at, null); away.stand(4000, -3000, 2); away.add({ metres: 50 }); away.save();
  const back = createMe({ storage }); assert.deepEqual(back.at, { x: 10, z: 20, h: 1 }); assert.equal(back.data.metres, 50);
});

test('the city map look: every uniform its shader text names is handed to the streets too', async () => {
  const city = await readFile(new URL('game/render/city.js', BASE), 'utf8'), one = await readFile(new URL('city/oneworld.js', BASE), 'utf8');
  const text = city.split('const MAP_GLSL = `')[1].split('`')[0], given = one.split('uniforms: {').find((t) => t.includes('uMapSky:')).split('\n')[0];
  for (const [, names] of text.matchAll(/uniform \w+ ([^;]+);/g)) for (const n of names.split(',')) assert.match(given, new RegExp(`\\b${n.trim()}\\b`), n);
});
