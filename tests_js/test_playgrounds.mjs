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

test('form check: a ride is the same each time, its film comes back from a note, and shows what was seen whatever the pose does today', { skip }, async () => {
  const { shoot, rideOf, unpacked, joints, look, between } = await import('../spikes/playgrounds/form/ride.js'), { make, compare, documents, rideFrom } = await import('../tools/play/form.mjs'), { measure, SAY, PARTS } = await import('../spikes/playgrounds/form/body.js');
  const a = shoot(rideOf('carves')), q = make('carves', 120, 180, ['shoulders'], ['Too tilted']), b = shoot(rideFrom(JSON.parse(JSON.stringify(q.film)))); assert.deepEqual(b.frames, a.frames);
  const kept = unpacked(q.film.kept); assert.equal(kept.frames.length, 31); kept.frames.forEach((f, i) => f.forEach((v, k) => assert.ok(Math.abs(v - a.frames[120 + 2 * i][k]) < 1e-3)));
  { const { packed } = await import('../spikes/playgrounds/form/ride.js'), long = { points: a.ride.points, kept: packed(Array.from({ length: 1200 }, (_, i) => a.frames[i % a.frames.length]), 0, 1199) }, back = unpacked(long.kept); assert.equal(back.every, 4); assert.equal(back.frames.length, 300); assert.ok(JSON.stringify(long).length < 180 * 1024, 'twenty seconds marked end to end fit in a note, with room for a quick thumb'); }
  const mem = { j: new Float32Array(51) }; look(kept.frames[3]).body(mem); assert.deepEqual(mem.j, joints(kept.frames[3]).slice()); const mid = between(a.frames[10], a.frames[11], 0.5); assert.ok(Math.abs(mid[0] - (a.frames[10][0] + a.frames[11][0]) / 2) < 1e-5);
  const c = compare(q.note, q.film).shoulders; for (const k in c.now) c.now[k].forEach((v, i) => assert.ok(Math.abs(v - c.then[k][i]) <= 1, k)); assert.ok(JSON.stringify(q.film).length < 256 * 1024); for (const p in PARTS) assert.match(SAY[p](measure(a.frames[60])), /\w/);
  assert.deepEqual(documents(`x\n{"id":"n1","data":{"v":1}}\n</x>`), [{ id: 'n1', v: 1 }]);
});

test('form check: a joint pulled by hand keeps every bone its length and his feet where they are, and the note says what was and should be', { skip }, async () => {
  const { shoot, rideOf, joints, topOf, faceOf } = await import('../spikes/playgrounds/form/ride.js'), { GRIPS, pull, grabbed, partOf } = await import('../spikes/playgrounds/form/hand.js'), { differs, linesOf, TELL } = await import('../spikes/playgrounds/form/body.js'), { make, wish } = await import('../tools/play/form.mjs'), { J } = await import('../site/v3/game/render/rig.js');
  const BONES = [['HIPS', 'CHEST'], ['CHEST', 'HEAD'], ['CHEST', 'SHN'], ['CHEST', 'SHT'], ['SHN', 'SHT'], ['HIPN', 'HIPT'], ...['N', 'T'].flatMap((e) => [['SH', 'ELB'], ['ELB', 'HAND'], ['HIP', 'KNEE'], ['KNEE', 'ANK'], ['ANK', 'TOE']].map((q) => q.map((n) => n + e)))], len = (f) => BONES.map(([a, b]) => Math.hypot(...[0, 1, 2].map((k) => joints(f)[J[a] * 3 + k] - joints(f)[J[b] * 3 + k]))), at = (f, n) => [...joints(f).subarray(J[n] * 3, J[n] * 3 + 3)];
  for (const id of ['carves', 'slides', 'low']) { const F = shoot(rideOf(id)).frames; for (const t of [60, 200, 327, 450]) for (const g in GRIPS) for (const d of [[0.1, 0.05, 0.02], [-0.3, 0.2, 0.4], [0, -2, 0], [3, 3, -3], [0, 0, 0]]) {
    const f = F[t], q = pull(f, g, grabbed(f, g).map((v, i) => v + d[i])), a = len(f), b = len(q); assert.ok([...q].every(Number.isFinite), `${id} ${t} ${g}`); a.forEach((l, i) => assert.ok(Math.abs(l - b[i]) < 2e-3, `${id} ${t} ${g} ${d} ${BONES[i]} ${l} ${b[i]}`)); if (!GRIPS[g][0].startsWith('feet')) for (const n of ['ANKN', 'ANKT']) assert.deepEqual(at(q, n), at(f, n)); if (!d.some(Boolean)) joints(f).forEach((v, i) => assert.ok(Math.abs(v - joints(q)[i]) < 2e-3, `${id} ${t} ${g} stays`)); if (topOf(q)) assert.ok(Math.abs(Math.hypot(...topOf(q)) - Math.hypot(...topOf(f))) < 1e-3); } }
  const f = shoot(rideOf('carves')).frames[327], h = pull(f, 'HANDN', grabbed(f, 'HANDN').map((v, i) => v + [0, 0.1, 0][i])), d = differs(f, h); assert.deepEqual(Object.keys(d), ['armF']); assert.ok(Math.abs(d.armF.handOverShoulder[1] - d.armF.handOverShoulder[0] - 10) <= 1); assert.equal(partOf('HANDN', f), 'armF'); assert.ok(linesOf('armF', d.armF).length); assert.equal(differs(f, f).armF, undefined);
  const { note, film } = make('carves', 294, 360, ['shoulders'], []), level = pull(f, 'SHN', [at(f, 'SHN')[0], at(f, 'CHEST')[1], at(f, 'SHN')[2]]), p = differs(f, level); note.want = { at: 327, hand: ['shoulders'], parts: p, j: Array.from(joints(level), (v) => Math.round(v * 1000)), face: Math.round(faceOf(level) * 1000) }; const w = wish(note, film).parts.shoulders.frontLower; assert.ok(Math.abs(w[0]) > 5 && Math.abs(w[1]) <= 1); assert.ok(Math.abs(w[2] - w[0]) <= 1); assert.deepEqual(Object.keys(wish(note, film).joints).filter((n) => /HIP|KNEE|ANK|HEAD|CHEST/.test(n)), []);
  for (const id of ['carves', 'slides']) { const F = shoot(rideOf(id)).frames; for (const t of [200, 327, 450]) { for (const g of ['HANDN', 'HANDT']) { let was = null; for (let up = 0; up <= 60; up++) { const e = at(pull(F[t], g, grabbed(F[t], g).map((v, i) => v + [0, up / 100, 0][i])), g.replace('HAND', 'ELB')); if (was) assert.ok(Math.hypot(...e.map((v, i) => v - was[i])) < 0.12, `${id} ${t} ${g} ${up} the elbow does not jump`); was = e; } }
    const feet = ['ANKN', 'ANKT'].reduce((q, g) => pull(q, g, grabbed(q, g).map((v, i) => v + [-0.05, 0, 0.03][i])), F[t]); assert.ok(differs(F[t], feet).feet, 'both feet moved the same way are told'); const low1 = pull(F[t], 'HIPS', grabbed(F[t], 'HIPS').map((v, i) => v - [0, 0.7, 0][i])); for (const n in J) assert.ok(at(low1, n)[1] > 0, `${id} ${t} ${n} over the road`); } }
  for (const q in TELL) for (const k in TELL[q]) assert.equal(typeof TELL[q][k][2](-7, '°'), 'string');
});

test('form check: a question shows him by different code on the same ride, where they differ most', { skip }, async () => {
  const { readTake, shootTake, makeAsk, report } = await import('../tools/play/form_ask.mjs'), { rideOf, shoot, unpacked, filmOfKept, joints } = await import('../spikes/playgrounds/form/ride.js'), { TELL } = await import('../spikes/playgrounds/form/body.js');
  assert.deepEqual(readTake('Half way=beta + a.patch @ pose.STYLE.square=0.5'), { name: 'Half way', where: 'beta', patches: ['a.patch'], sets: [{ file: 'pose', name: 'STYLE', path: ['square'], value: 0.5 }] }); assert.throws(() => readTake('Before')); assert.throws(() => readTake('A=. @ STYLE=1'));
  const ride = { ...rideOf('carves'), seconds: 4 }; ride.points = ride.points.filter((p) => p[0] < 4000); const now = shootTake(readTake('Now=.'), ride), here = shoot(ride).frames; assert.equal(now.length, here.length); assert.deepEqual(now[200], here[200]); assert.throws(() => shootTake(readTake('X=. @ pose.STYLE.nope=1'), ride), /no such setting: nope/);
  const other = now.map((f, t) => { const g = f.slice(), j = joints(g); if (t > 150) { j[4 * 3 + 1] -= 0.1; j[5 * 3 + 1] += 0.1; } return g; }), q = makeAsk({ ask: 'Which?', by: 'test', ride, parts: ['shoulders'], takes: ['Now', 'Other'], films: [now, other], from: 120, to: 200 }); assert.equal(q.ask.tell, 'shoulders.frontLower'); assert.ok(q.ask.at > 150); assert.ok(TELL.shoulders.frontLower); assert.match(report(q, [now, other]), /Other/); assert.match(report(makeAsk({ ask: 'Which?', by: 'test', ride, parts: ['shoulders'], takes: ['Now', 'Same'], films: [now, now] }), [now, now]), /LOOK THE SAME/);
  const back = filmOfKept(unpacked(JSON.parse(JSON.stringify(q.films[1])).kept), ride); assert.equal(back.first, 120); assert.equal(back.frames.length, 81); back.frames.forEach((f, i) => { if (i % 2 === 0) joints(f).forEach((v, k) => assert.ok(Math.abs(v - joints(other[120 + i])[k]) < 1e-3)); });
});

test('form check: shoulders square to the road read 0, turned right +, and the lower side is named', { skip }, async () => {
  const { shoot, rideOf, joints, get } = await import('../spikes/playgrounds/form/ride.js'), { measure } = await import('../spikes/playgrounds/form/body.js'), f = shoot({ ...rideOf('tuck'), seconds: 0.1 }).frames[2].slice(), j = joints(f), a = get(f, 'yaw');
  const put = (turn, down) => { const w = turn + Math.PI / 2 - a; for (const [i, k] of [[4, 1], [5, -1]]) { j[i * 3] = Math.cos(w) * 0.19 * k; j[i * 3 + 1] = 1 - down * k; j[i * 3 + 2] = Math.sin(w) * 0.19 * k; } return measure(f).shoulders; };
  assert.equal(Math.abs(put(0, 0).turned), 0); assert.equal(put(0.5, 0).turned, 29); assert.ok(put(0, 0.05).frontLower > 10);
});

test('form check: a slice of a ride of his own opens, tells what was asked and what he did on both stances, and a note on it reads back', { skip }, async () => {
  const { filmOfSlice, seen, about, handsOf, idOf } = await import('../spikes/playgrounds/form/slice.js'), { get, packed, unpacked } = await import('../spikes/playgrounds/form/ride.js'), { compare, wish, isSlice, slicesOf, told } = await import('../tools/play/form.mjs');
  const { createBody } = await import('../site/v3/game/skater/player2.js'), { createRideReel, openRide } = await import('../site/v3/game/core/reel.js'), { sliceOf } = await import('../site/v3/game/open/slice.js'), { cleanInput } = await import('../site/v3/game/core/inputlog.js'), { street } = await import('../site/v3/animations/street.js');
  /* one slide, by somebody who stands this way round and leans that way (+ right), with the hand asked for and grab buttons */
  const cut = (stance, lean, glove, btn = 0) => {
    const body = createBody(street('good', 0.07), 'skater'), reel = createRideReel({ why: true }), none = { near: (x, z, r, out) => { out.length = 0; return out; }, view() {} }, g = { tick: 0, mode: { body, actors: [] }, parts: { npc: none, traffic: none, net: { peers: (t, out) => { out.length = 0; } } } };
    body.s.stance = stance; body.place(400, 0, -90, 11); body.s.stance = stance;
    for (let t = 0; t < 420; t++) { const on = t > 120 && t < 200, i = cleanInput({ steer: 0, thr: 0, btn: on ? btn : 0, intent: { leanTarget: on ? lean * 0.7 : 0, heightTarget: on ? 0.2 : 0.6, gloveIntent: on ? glove : 0, kickUrgency: t > 120 && t < 150 ? 1 : 0 } }); body.step(i, { tick: t, wetMinute: 0, cars: null }, () => {}); g.tick++; reel.tick(g, true, () => 'here', i, t % 50 ? [200, 700] : null); }
    return JSON.stringify(sliceOf(openRide(reel.take({ outfit: { style: null, kit: null } })), { row: 180, size: [390, 844, 590], made: new Date('2027-01-02T05:00:00.000Z') }));
  };
  for (const stance of [1, -1]) for (const [side, kind, glove, btn] of [[-1, 'glove', 1, 0], [1, 'glove', 1, 0], [-1, 'squat', 0, 0], [-1, 'grab', 0, 128]]) {
    const film = filmOfSlice(JSON.parse(cut(stance, side * stance, glove, btn))), a = about(film); assert.equal(a.side, side < 0 ? 'toes' : 'heels', `${stance} ${side}`); assert.equal(a.kind, kind, `${stance} ${side}`); const mid = 175; // ticks into the slice: in the slide
    const f0 = film.frames[0]; assert.ok(Math.abs(get(f0, 'x')) < 1e-6 && Math.abs(get(f0, 'z')) < 1e-6 && Math.abs(get(f0, 'h')) < 1e-6); assert.ok(get(film.frames.at(-1), 'x') > 20, 'down the road of the page'); assert.ok(film.frames.every((f) => f.every(Number.isFinite)));
    const all = film.frames.flatMap((_, i) => handsOf(film, i)); if (glove) assert.ok(all.some((h) => h.on === 'road' && h.load > 0.02)); else assert.ok(all.every((h) => h.load >= 0)); if (btn) { const h = film.frames.map((_, i) => handsOf(film, i)).filter((q) => q[0].on === 'board'); assert.ok(h.length > 20, 'a melon is held with the front hand'); }
    for (const i of [0, 60, mid, film.frames.length - 1]) for (const [, lines] of seen(film, i)) for (const [, words] of lines) assert.doesNotMatch(words, /NaN|undefined|Infinity/);
  }
  { const q = filmOfSlice(JSON.parse(cut(1, -1, 0))); for (let i = q.names.indexOf('heightTarget'); i < q.why.length; i += q.names.length) q.why[i] = NaN; assert.equal(about(q).kind, 'other', 'with keys nothing is asked of his body'); }
  const text = cut(1, -1, 1), film = filmOfSlice(JSON.parse(text)); assert.ok(film.slice.touched); assert.equal(filmOfSlice({}), null); assert.equal(film.ride.slice, idOf(JSON.parse(text)));
  const parts = [{ id: 's1-0', t: text.slice(0, 50000) }, { id: 's1-1', t: text.slice(50000) }]; assert.equal(slicesOf([{ id: 's1', pieces: 2 }], parts)[0].text, text); assert.match(told(film, { side: 'toes', kind: 'squat' }, [2]).join('\n'), /read: Toeside, glove down\. He says he meant: Toeside, squat, hands off[^]*Hands: front/);
  const kept = { ride: { ...film.ride, points: '' }, kept: packed(film.frames, 100, 200) }, note = { from: 100, to: 200, parts: ['shoulders'], angles: {}, want: null }; assert.ok(isSlice(kept)); assert.equal(unpacked(kept.kept).frames.length > 20, true); assert.equal(wish(note, kept), null); for (const q of Object.values(compare(note, kept))) assert.deepEqual(q.now, q.then);
});
