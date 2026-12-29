// The playgrounds: their list, the pages collected from it, the starter for a new one, the shared camera and the rides to watch.
// Run by hand: PLAYGROUNDS=1 node --test tests_js/test_playgrounds.mjs. Skipped otherwise, because a fault in a playground must never hold back beta or the live page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DOC, ROOT, collect, covering, faults, playgrounds, withTable } from '../tools/play/pages.mjs';
import { pack } from '../tools/play/watch.mjs';
import { unpack, rideAddress } from '../site/v3/play/ride.js';
import { MAP, mapCamera } from '../site/v3/play/camera.js';

const skip = !process.env.PLAYGROUNDS, read = (f) => readFileSync(join(ROOT, f), 'utf8');

test('the list is sound and its table in the guide is current', { skip }, () => {
  assert.deepEqual(faults(), []);
  const doc = readFileSync(DOC, 'utf8'); assert.equal(doc, withTable(doc), 'run: node tools/play/playground.mjs list');
  assert.match(faults([{ id: 'x', name: 'X', covers: 'x', paths: ['site/v3/nowhere/'], build: { page: 'nope.html' } }]).join(), /nope\.html is not there.*nothing begins with site\/v3\/nowhere/);
});

test('a changed file finds its playground, an uncovered one finds none', { skip }, () => {
  assert.deepEqual(covering(['site\\v3\\clouds\\film.js']).map((p) => p.id), ['clouds']); assert.deepEqual(covering(['README.md']), []);
});

test('every page of its own has all it loads, and nothing points out of its folder', { skip }, () => {
  for (const build of [...playgrounds().filter((p) => p.build.page && !p.waits).map((p) => p.build), { page: 'spikes/playgrounds/template/index.html' }]) {
    const files = collect(build); assert.ok(files.has('index.html'), build.page);
    for (const [as, { text }] of files) { assert.ok(!as.startsWith('..'), as); if (text) assert.ok(!text.includes('site/v3/') || !/['"(](?:\.\.\/)+site\/v3\//.test(text), as); }
  }
});

test('the camera has the numbers of the map', { skip }, () => {
  const app = read('site/v3/app.js'), n = (k) => +app.match(new RegExp(`controls\\.${k} = ([\\d.]+)`))[1];
  assert.deepEqual(MAP, { damping: n('dampingFactor'), polar: n('maxPolarAngle'), near: n('minDistance'), far: n('maxDistance') });
});

test('sliding over a hill keeps the camera above the ground; a flight arrives', { skip }, () => {
  const vec = (x, y, z) => ({ x, y, z, set(a, b, c) { this.x = a; this.y = b; this.z = c; }, toArray() { return [this.x, this.y, this.z]; } });
  const eye = { position: vec(0, 30, 40), lookAt() {} }, target = vec(0, 0, 0), look = mapCamera({ controls: { object: eye, target, addEventListener() {}, update() {} }, ground: (x) => x / 2 });
  target.x += 100; eye.position.x += 100; look.frame(0); assert.equal(target.y, 50); assert.equal(eye.position.y, 80);
  look.fly([10, 200, 10], [0, 0, 0], 1000); look.frame(100); assert.ok(look.flying); look.frame(1100); assert.ok(!look.flying); assert.deepEqual(eye.position.toArray(), [10, 200, 10]);
  look.fly([400, 0, 0], [390, 195, 0]); look.frame(1200); assert.equal(eye.position.y, 201.5, 'lifted out of the ground');
});

test('where a level ends the camera glides back, and at once goes on from where something else put it', { skip }, () => {
  const vec = (x, y, z) => ({ x, y, z, set(a, b, c) { this.x = a; this.y = b; this.z = c; }, toArray() { return [this.x, this.y, this.z]; } });
  const eye = { position: vec(0, 300, 40), lookAt() {} }, target = vec(0, 0, 0), look = mapCamera({ controls: { object: eye, target, addEventListener() {}, update() {} }, ground: (x) => x / 2, inside: { x0: -100, z0: -100, x1: 100, z1: 100 } });
  target.x += 500; eye.position.x += 500; look.frame(0); assert.ok(target.x > 100 && target.x < 500, 'gives way'); for (let i = 1; i < 60; i++) look.frame(i * 16);
  assert.ok(Math.abs(target.x - 100) < .1); assert.ok(Math.abs(eye.position.x - target.x) < 1e-6, 'the view does not turn'); assert.ok(Math.abs(target.y - 50) < .1);
  target.set(0, 7, 0); look.here(); look.frame(2000); assert.equal(target.y, 7);
});

test('a ride comes out of its file as it went in', { skip }, () => {
  const clip = { a: Float32Array.of(1.5, -2), b: [new Uint8Array([1, 2, 255])], n: null }; assert.deepEqual(unpack(pack(clip)), clip);
  assert.equal(new URLSearchParams(rideAddress({ track: 't', route: 'r', file: 'f.json' })).get('ride'), 'f.json');
});
