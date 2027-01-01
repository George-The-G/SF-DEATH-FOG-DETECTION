/* Tests for Overworld track registry, gravity elevation analyzer, URL resolution, and edge/track-builder Worker. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isSafeTrackId,
  sanitizeTrackBase,
  mergeCatalogs,
  resolveTrackDir,
  analyzeElevationProfile,
  buildPlayUrl,
  pointToPolylineDist,
  smartRoadName,
} from '../../site/v3/game/tracks/registry.js';
import { handle as workerHandle } from '../../edge/track-builder/worker.js';

test('track id and trackBase sanitizers reject path traversal and unsafe schemes', () => {
  assert.equal(isSafeTrackId('mt-hamilton'), true);
  assert.equal(isSafeTrackId('stelvio-pass-1a2b'), true);
  assert.equal(isSafeTrackId('../secret'), false);
  assert.equal(isSafeTrackId('A_BAD'), false);

  assert.equal(sanitizeTrackBase('https://cdn.example.com/tracks/hill-1'), 'https://cdn.example.com/tracks/hill-1/');
  assert.equal(sanitizeTrackBase('game/tracks/mt-hamilton'), 'game/tracks/mt-hamilton/');
  assert.equal(sanitizeTrackBase('javascript:alert(1)'), '');
  assert.equal(sanitizeTrackBase('../evil/'), '');
});

test('mergeCatalogs and resolveTrackDir combine local and remote R2 tracks cleanly', async () => {
  const local = { tracks: [{ id: 'mt-hamilton', name: 'Mt Hamilton' }] };
  const remote = { tracks: [{ id: 'stelvio-1234', name: 'Stelvio', baseUrl: 'https://r2.example.com/tracks/stelvio-1234/' }] };
  const merged = mergeCatalogs(local, remote);
  assert.deepEqual(merged.map((t) => t.id), ['mt-hamilton', 'stelvio-1234']);

  const mockFetch = async (url) => {
    if (String(url).includes('catalog.json')) {
      return { ok: true, json: async () => remote };
    }
    return { ok: false };
  };
  assert.equal(
    await resolveTrackDir('stelvio-1234', '', 'https://example.com/v3/', { fetchImpl: mockFetch }),
    'https://r2.example.com/tracks/stelvio-1234/',
  );
  assert.equal(
    await resolveTrackDir('mt-hamilton', '', 'https://example.com/v3/', { fetchImpl: mockFetch }),
    'game/tracks/mt-hamilton/',
  );
  assert.equal(
    await resolveTrackDir('custom-1', 'https://pub.r2.dev/tracks/custom-1', 'https://example.com/v3/', { fetchImpl: mockFetch }),
    'https://pub.r2.dev/tracks/custom-1/',
  );
});

test('analyzeElevationProfile distinguishes downhill runs from uphill/flat spans', () => {
  // ~2 km dropping 200 m -> gravityOk true
  const downhill = analyzeElevationProfile([
    [37.340, -121.640, 1200],
    [37.349, -121.650, 1100],
    [37.358, -121.660, 1000],
  ]);
  assert.equal(downhill.drop_m, 200);
  assert.equal(downhill.gravityOk, true);

  // Uphill -> gravityOk false
  const uphill = analyzeElevationProfile([
    [37.340, -121.640, 100],
    [37.350, -121.650, 260],
  ]);
  assert.equal(uphill.drop_m, -160);
  assert.equal(uphill.gravityOk, false);
});

test('buildPlayUrl constructs Overworld-linked game URLs defaulting to the open world', () => {
  const def = buildPlayUrl({ id: 'custom-hill-1' }, { routeId: 'custom-hill-1-run' });
  assert.match(def, /mode=roam/);
  const u = buildPlayUrl({ id: 'stelvio-1234', baseUrl: 'https://r2.example.com/tracks/stelvio-1234/' }, { routeId: 'stelvio-1234-run', mode: 'run' });
  assert.match(u, /^game\.html\?/);
  assert.match(u, /track=stelvio-1234/);
  assert.match(u, /trackBase=https%3A%2F%2Fr2\.example\.com/);
  assert.match(u, /mode=run/);
  assert.match(u, /from=overworld/);
  assert.equal(buildPlayUrl({ id: 'sf' }), 'index.html'); assert.equal(buildPlayUrl({ id: 'sf' }, { beta: true }), 'index.html?beta=1');
  assert.equal(buildPlayUrl({ id: 'sf' }, { beta: true, sim2: false }), 'index.html?beta=1&feat=-sim2'); assert.match(buildPlayUrl({ id: 'a-b' }, { beta: true, sim2: false }), /feat=-sim2/); assert.doesNotMatch(buildPlayUrl({ id: 'a-b' }, { beta: true }), /sim2/); // the realistic skater stays off on the way through the Overworld
});

test('pointToPolylineDist measures generous distance to road segments', () => {
  const line = [[0, 0], [100, 0], [100, 100]];
  assert.equal(pointToPolylineDist(50, 20, line), 20);
  assert.equal(pointToPolylineDist(125, 50, line), 25);
  assert.equal(pointToPolylineDist(-10, 0, line), 10);
});

test('smartRoadName picks dominant OSRM step name or waypoint fallback', () => {
  const osrm = {
    legs: [{
      steps: [
        { name: '', distance: 30 },
        { name: 'Jamison Creek Road', distance: 3900 },
        { name: 'Big Basin Way', distance: 120 },
      ],
    }],
  };
  assert.equal(smartRoadName(osrm, []), 'Jamison Creek Road');
  assert.equal(smartRoadName({ legs: [] }, [{ name: 'Stelvio Pass' }]), 'Stelvio Pass');
});

test('track-builder Worker validates, deduplicates R2 tracks, and dispatches workflow', async () => {
  const env = {
    ALLOWED_ORIGINS: 'https://george-the-g.github.io',
    REPO: 'George-The-G/SF-DEATH-FOG-DETECTION',
    WORKFLOW: 'build-track.yml',
    REF: 'v3-dev',
    R2_PUBLIC_URL: 'https://r2.example.com',
    GH_DISPATCH_TOKEN: 'tok',
  };
  let dispatched = null;
  const fetch = async (url, init) => {
    if (String(url).includes('/tracks/cached-hill/meta.json')) return { ok: true };
    if (String(url).includes('/tracks/new-hill/meta.json')) return { ok: false };
    if (String(url).includes('/dispatches')) {
      dispatched = JSON.parse(init.body);
      return { status: 204 };
    }
    return { ok: false };
  };

  // Deduplicated hit
  const r1 = await workerHandle(new Request('https://w.invalid/api/build', {
    method: 'POST',
    headers: { Origin: 'https://george-the-g.github.io', 'Content-Type': 'application/json' },
    body: JSON.stringify({ id: 'cached-hill', name: 'Cached', waypoints: ['46.52,10.45', '46.54,10.42'] }),
  }), env, { fetch });
  assert.equal(r1.status, 200);
  assert.equal((await r1.json()).status, 'ready');

  // New track dispatches GitHub Actions
  const r2 = await workerHandle(new Request('https://w.invalid/api/build', {
    method: 'POST',
    headers: { Origin: 'https://george-the-g.github.io', 'Content-Type': 'application/json' },
    body: JSON.stringify({ id: 'new-hill', name: 'New Hill', waypoints: ['46.52,10.45', '46.54,10.42'], lidar: false }),
  }), env, { fetch });
  assert.equal(r2.status, 202);
  assert.equal(dispatched.inputs.track_id, 'new-hill');
  assert.equal(dispatched.inputs.lidar, 'false');

  // Span > 45 km rejected
  const r3 = await workerHandle(new Request('https://w.invalid/api/build', {
    method: 'POST',
    headers: { Origin: 'https://george-the-g.github.io' },
    body: JSON.stringify({ id: 'too-far', name: 'Too Far', waypoints: ['37.0,-122.0', '39.0,-122.0'] }),
  }), env, { fetch });
  assert.equal(r3.status, 400);
});

test('the level tool finds places on the road, and a moved top or bottom drops what it leaves out', async () => {
  const { onLine, along, movedWays } = await import('../../site/v3/overworld_level.js'), line = Array.from({ length: 11 }, (_, i) => [37 - i * 0.001, -122, 500 - i * 10, i * 110.574]);
  const q = onLine(line, [36.9955, -121.9999]); assert.ok(Math.abs(q.s - 497.6) < 1 && Math.abs(q.off - 8.9) < 0.2); assert.deepEqual(along(line, 55.287).map((n) => +n.toFixed(4)), [36.9995, -122, 495]);
  const ways = [[37, -122], [36.997, -122], [36.99, -122]];
  assert.deepEqual(movedWays(ways, 0, [36.995, -122], line), [[36.995, -122], [36.99, -122]], 'shorter from the top'); assert.deepEqual(movedWays(ways, 0, [37.01, -122], line).length, 3, 'longer'); assert.deepEqual(movedWays(ways, 2, [36.998, -122], line).length, 2, 'shorter from the bottom');
});

test('the map flies from one road to another: out, across and in, without a jump', async () => {
  const { flight } = await import('../../site/v3/overworld_fly.js'), a = { lat: 37.2, lon: -122, zoom: 13.5 }, b = { lat: 34.05, lon: -118.6, zoom: 13 };
  const f = flight(a, b, 1200), way = Array.from({ length: 201 }, (_, i) => f.at(i / 200)); assert.deepEqual(way[0], a); assert.deepEqual(way[200], b); assert.ok(f.ms > 300 && f.ms <= 2700);
  assert.ok(Math.min(...way.map((v) => v.zoom)) < 9, 'backs out so that both can be seen'); const y = (v) => Math.log(Math.tan(Math.PI / 4 + v.lat * Math.PI / 360));
  for (let i = 1; i < way.length; i++) { const p = way[i - 1], q = way[i]; assert.ok(Math.abs(p.zoom - q.zoom) < 0.25, `zoom at ${i}`); assert.ok(Math.hypot(p.lon - q.lon, (y(p) - y(q)) * 180 / Math.PI) / 360 * 256 * 2 ** p.zoom < 1200 * 0.1, `never more than a tenth of the picture at ${i}`); }
  const near = flight(a, { ...a, zoom: 10 }, 1200); assert.ok(Math.abs(near.at(0.5).zoom - 11.75) < 0.01 && Math.abs(near.at(0.5).lat - a.lat) < 1e-9); assert.equal(flight(a, a).ms, 0);
  const out = flight({ lat: 37.2, lon: -122, zoom: 16.7 }, { lat: 37.2, lon: -122 + 5 * 360 / 256 / 2 ** 16.7, zoom: 5.2 }, 390); for (let i = 0; i <= 50; i++) assert.ok(Object.values(out.at(i / 50)).every(Number.isFinite), 'far out, almost on the spot');
});

test('the ground of a level lies where the flat map has it', async () => {
  const { groundOf, cameraOf, poseOf, between, metresPerPixel, zoomFor } = await import('../../site/v3/overworld_fly.js'), { llToScene } = await import('../../site/v3/busgeo.js');
  const g = groundOf({ x0: 540100, y0: 4171500 }), p = llToScene(37.7596, -122.4031), q = g.to(37.7596, -122.4031); assert.ok(Math.hypot(p.x - q[0], p.z - q[1]) < 0.01, 'as the city has it');
  const back = g.from(...q); assert.ok(Math.abs(back[0] - 37.7596) < 1e-6 && Math.abs(back[1] + 122.4031) < 1e-6); assert.equal(groundOf({ crs: 'EPSG:3857' }), null, 'no guess at a grid it does not know');
  assert.ok(Math.abs(zoomFor(37, metresPerPixel(37, 13.2)) - 13.2) < 1e-9);
  const down = { x: 5, y: 100, z: 9, half: 3000, pitch: Math.PI / 2, yaw: 0, fov: 3 }, low = poseOf([0, 200, 0], [100, 150, -100], 50), c = cameraOf(low); assert.ok(Math.hypot(c.at[0], c.at[1] - 200, c.at[2]) < 1e-6, 'a pose knows where its camera stands');
  assert.deepEqual(between(down, low, 0), down); assert.deepEqual(between(down, low, 1), low); for (let i = 1; i < 40; i++) { const a = between(down, low, (i - 1) / 40), b = between(down, low, i / 40); assert.ok(b.half < a.half && Math.hypot(a.x - b.x, a.z - b.z) < a.half * 0.12, `nothing races past at ${i}`); }
  const w = between({ ...down, yaw: 3 }, { ...down, yaw: -3 }, 0.5); assert.ok(Math.abs(Math.abs(w.yaw) - Math.PI) < 1e-9, 'turns the short way');
});

test('names of crowded places move aside, their lines lead back, and none covers another', async () => {
  const { placeLabels, lineHits } = await import('../../site/v3/overworld_labels.js'), pin = (key, x, y, wide = 110) => ({ key, x, y, r: 5, gap: 13, label: key, wide });
  const pins = [pin('a', 200, 200), pin('b', 206, 206), pin('c', 194, 208), pin('d', 201, 214), pin('e', 212, 196)], blocks = [{ x0: 0, y0: 380, x1: 400, y1: 700 }], last = new Map(), out = placeLabels(pins, { w: 400, h: 700, blocks, last });
  assert.equal(out.length, 5, 'all have a name'); assert.ok(out.filter((o) => Math.abs(o.line[1] - o.line[3]) > 1).length >= 3, 'bent lines');
  for (const a of out) { assert.ok(a.x0 >= 0 && a.x1 <= 400 && a.y1 <= 380); for (const b of out) if (a !== b) { assert.ok(a.x1 <= b.x0 || b.x1 <= a.x0 || a.y1 <= b.y0 || b.y1 <= a.y0, `${a.pin.key} over ${b.pin.key}`); assert.ok(!lineHits(...a.line, b), 'no line through a name'); } }
  const again = placeLabels(pins.map((p) => ({ ...p, x: p.x + 1 })), { w: 400, h: 700, blocks, last }); for (const o of again) { const was = out.find((q) => q.pin.key === o.pin.key); assert.ok(Math.abs(o.x0 - was.x0 - 1) < 0.01 && Math.abs(o.y0 - was.y0) < 0.01, 'stays where it was while the map moves'); }
  assert.equal(placeLabels([pin('a', 40, 20)], { w: 90, h: 40 }).length, 0, 'no room, no name'); assert.equal(placeLabels([pin('a', 200, 500)], { w: 400, h: 700, blocks }).length, 0, 'not for a place under the list');
});

test('the chosen road: its lettering stays on the map', async () => {
  const { layout, grown } = await import('../../site/v3/overworld_callout.js'), map = { w: 390, top: 110, bottom: 385, wide: 210 };
  for (const [x, y] of [[20, 150], [370, 370], [200, 260], [200, 130]]) {
    const at = layout({ pin: { x, y }, ...map }); assert.ok(at.text.x0 >= 0 && at.text.x1 <= 390 && at.text.y0 >= 110 && at.text.y1 <= 385, `inside the map at ${x},${y}`);
    assert.ok(y < at.text.y0 || y > at.text.y1, 'the lettering is clear of its place');
  }
  assert.equal(layout({ pin: { x: 200, y: 340 }, ...map }).side, 'up'); assert.equal(layout({ pin: { x: 200, y: 140 }, ...map }).side, 'down', 'under the search bar it hangs below');
  assert.equal(layout({ pin: { x: 200, y: 260 }, ...map, side: 'down' }).side, 'down', 'stays where it was');
  assert.equal(layout({ pin: { x: 200, y: 330 }, ...map, side: 'down' }).side, 'up', 'no room below');
  assert.equal(layout({ pin: { x: 200, y: 150 }, ...map, bottom: 190 }), null, 'too short a map');
  assert.ok(layout({ pin: { x: 380, y: 340 }, ...map, w: 1280, left: 370 }).text.x0 >= 370, 'clear of the list');
  assert.equal(grown(20), 0); assert.equal(grown(90), 1); assert.ok(grown(55) > 0.3 && grown(55) < 0.7);
});

test('the list goes by area, from north to south', async () => {
  const { byArea, SF_ENTRY } = await import('../../site/v3/game/tracks/registry.js'), { readFileSync } = await import('node:fs'), { tracks } = JSON.parse(readFileSync(new URL('../../site/v3/game/tracks/catalog.json', import.meta.url)));
  const all = byArea([...tracks, SF_ENTRY, { id: 'far', lat: 46.5, lon: 10.4 }]), where = (id) => all.find((g) => g.tracks.some((t) => t.id === id)).area;
  assert.equal(all.flatMap((g) => g.tracks).length, tracks.length + 2); assert.equal(where('sf'), 'San Francisco and Peninsula'); assert.ok(all.slice(0, -1).every((g, i) => !i || Math.max(...g.tracks.map((t) => t.lat)) < Math.min(...all[i - 1].tracks.map((t) => t.lat)) + 0.5), 'north to south'); assert.equal(all.at(-1).area, 'Elsewhere');
  assert.equal(where('hwy35-skyline-r4w'), 'San Francisco and Peninsula'); assert.equal(where('jamison-creek'), 'Santa Cruz Mountains'); assert.equal(where('mt-hamilton'), 'South Bay'); assert.equal(where('old-san-marcos'), 'Santa Barbara'); assert.equal(where('tuna-canyon'), 'Los Angeles');
});

test('beta: the levels stand in two areas, and no circle is centred on a road', async () => {
  const { areasOn, byRegion, REGIONS, SF_ENTRY } = await import('../../site/v3/game/tracks/registry.js'), { readFileSync } = await import('node:fs'), { tracks } = JSON.parse(readFileSync(new URL('../../site/v3/game/tracks/catalog.json', import.meta.url)));
  const all = byRegion([...tracks, SF_ENTRY, { id: 'far', lat: 46.5, lon: 10.4 }]), of = (id) => all.find((g) => g.tracks.some((t) => t.id === id)).id;
  assert.equal(all.flatMap((g) => g.tracks).length, tracks.length + 2); assert.equal(all[0].tracks[0].id, 'sf', 'San Francisco leads the Bay Area');
  assert.equal(of('sf'), 'bay'); assert.equal(of('cowtown-024520'), 'bay'); assert.equal(of('old-san-marcos'), 'socal'); assert.equal(of('tuna-canyon'), 'socal'); assert.equal(of('far'), 'elsewhere'); assert.equal(all.at(-1).km, undefined, 'no circle out there');
  for (const t of tracks) for (const r of REGIONS) assert.ok(Math.hypot(t.lat - r.lat, (t.lon - r.lon) * Math.cos(t.lat * Math.PI / 180)) * 111 > 5, `${t.id} is at the middle of ${r.id}`);
  assert.ok(areasOn('?beta=1')); assert.ok(!areasOn('')); assert.ok(!areasOn('?beta=0')); assert.ok(!areasOn('?beta=1&feat=-areas'));
});
