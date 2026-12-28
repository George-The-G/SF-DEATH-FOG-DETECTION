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
  const f = flight(a, b, 1200), way = Array.from({ length: 201 }, (_, i) => f.at(i / 200)); assert.deepEqual(way[0], a); assert.deepEqual(way[200], b); assert.ok(f.ms > 300 && f.ms <= 1800);
  assert.ok(Math.min(...way.map((v) => v.zoom)) < 9, 'backs out so that both can be seen'); const y = (v) => Math.log(Math.tan(Math.PI / 4 + v.lat * Math.PI / 360));
  for (let i = 1; i < way.length; i++) { const p = way[i - 1], q = way[i]; assert.ok(Math.abs(p.zoom - q.zoom) < 0.25, `zoom at ${i}`); assert.ok(Math.hypot(p.lon - q.lon, (y(p) - y(q)) * 180 / Math.PI) / 360 * 256 * 2 ** p.zoom < 1200 * 0.1, `never more than a tenth of the picture at ${i}`); }
  const near = flight(a, { ...a, zoom: 10 }, 1200); assert.ok(Math.abs(near.at(0.5).zoom - 11.75) < 0.01 && Math.abs(near.at(0.5).lat - a.lat) < 1e-9); assert.equal(flight(a, a).ms, 0);
  const out = flight({ lat: 37.2, lon: -122, zoom: 16.7 }, { lat: 37.2, lon: -122 + 35 * 360 / 256 / 2 ** 16.7, zoom: 5.2 }, 390); for (let i = 0; i <= 50; i++) assert.ok(Object.values(out.at(i / 50)).every(Number.isFinite), 'far out, almost on the spot');
});
