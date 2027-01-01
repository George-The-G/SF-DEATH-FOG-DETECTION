/* Clips: what is kept while filming, playing it back, the camera in the hand and on the hood, and the video file. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createReel, createFilm, movedBy, bestOf, SELF, OTHERS, CAR, LEAST } from '../../site/v3/game/core/clip.js';
import { hoodOf, lensFor, LENS, CAM, camOf, fovOf, mmOf, mountOf, rigOf, orbitFrom, hides, blocks, createLens } from '../../site/v3/game/render/lens.js';
import { createRideReel, openRide, closeRide, RIDE_LEAST } from '../../site/v3/game/core/reel.js';
import { packTable, openTable } from '../../site/v3/game/core/table.js';
import { gripAt } from '../../site/v3/game/ui/timebar.js';
import { muxMp4 } from '../../site/v3/game/ui/mp4.js';
import { cropOf } from '../../site/v3/game/ui/video.js';
import { createClipStore } from '../../site/v3/game/ui/clipstore.js';
import { WORTH } from '../../site/v3/game/modes/shot.js';

let THREE = null; for (const p of [process.env.THREE_PATH, 'three'].filter(Boolean)) { try { THREE = await import(p); break; } catch { /* not installed */ } }
const near = (a, b, e, say) => assert.ok(Math.abs(a - b) < e, `${say}: ${a}, not ${b}`);

/* a game small enough to know every answer: the filmer rolls at 6 m/s, the skater 5 m ahead of them, a car comes the other way at 10 m/s */
function pretend() {
  const s = { x: 0, y: 0, z: 0, h: 3.1, yaw: 3.1, vx: 6, vz: 0, speed: 6, air: 0, slide: 0, kick: 0, state: 0, popped: false, stance: 1 }, film = { filming: false, worth: 5, gone: false, subject(o, a) { if (this.gone) return false; Object.assign(o, { id: 6000001, x: 5 + (g.tick - 1 - (g.tick - 1) % 6 + a * 6) * 0.1, y: 1, z: 0, h: 0, slide: 0, state: 0, move: undefined, stance: -1 }); return true; } };
  const empty = { near: (x, z, r, out) => { out.length = 0; return out; }, view() {} };
  const g = { tick: 0, mode: { film, body: { s, kind: 'skater' } }, parts: { npc: empty, crowd: null, net: { peers: (t, out) => { out.length = 0; return out; } },
    traffic: { near(x, z, r, out) { out.length = 0; out.push(4); return out; }, view(i, a, o) { const step = Math.floor((g.tick - 1) / 6); return Object.assign(o, { id: 4, x: 60 - (step + a), y: 0, z: 3, h: Math.PI, speed: 10, kind: 0, braking: true, held: false }); } } } };
  return { g, s, film, step() { g.tick++; s.x += 0.1; s.h = s.h > 3.14 ? -3.14 : s.h + 0.001; } };
}
const LOOK = () => ({ kind: 'skater', color: 1, deck: 2, place: 'Kansas St' });
function take(ticks, during = () => {}) { const p = pretend(), reel = createReel(); p.film.filming = true; for (let i = 0; i < ticks; i++) { p.step(); during(i, p); assert.equal(reel.tick(p.g, LOOK), null); } p.film.filming = false; p.step(); return { clip: reel.tick(p.g, LOOK), reel, ...p }; }

test('a take is kept from the first tick to the last, and a very short one is not', () => {
  const { clip, reel } = take(400); assert.equal(clip.n, 400); assert.equal(clip.place, 'Kansas St'); assert.deepEqual([clip.a, clip.b], [0, 399]); assert.equal(reel.on, false);
  assert.equal(take(LEAST - 1).clip, null);
});
test('it plays back what was there, also between two ticks', () => {
  const film = createFilm(take(400).clip); let q = film.at(100.5);
  near(q.me.x, 10.15, 1e-3, 'filmer'); near(q.it.x - q.me.x, 5, 0.11, 'skater ahead'); assert.equal(q.it.move, undefined); assert.equal(q.me.popped, false); assert.equal(q.me.kind, 'skater');
  assert.equal(q.cars.length, 1); assert.equal(q.cars[0].braking, true); near(q.cars[0].x, 60 - 101.5 / 6, 0.2, 'car');
  let before = film.at(90).cars[0].x; for (let r = 90.25; r < 160; r += 0.25) { const x = film.at(r).cars[0].x; near(before - x, 0.25 / 6, 1e-3, `car rolls evenly at ${r}`); before = x; }
});
test('headings turn the short way over the back', () => { const film = createFilm(take(400).clip); let was = film.at(0).me.h; for (let r = 0.5; r < 399; r += 0.5) { const h = film.at(r).me.h; assert.ok(Math.abs(Math.sin(h - was)) < 0.01 && Math.cos(h - was) > 0, `at ${r}`); was = h; } });
test('the film car jumping to another skater is a cut', () => {
  const { clip } = take(700, (i, p) => { p.film.gone = i >= 300 && i < 360; if (i === 330) p.s.x += 500; }), film = createFilm(clip);
  assert.equal(clip.n, 640); assert.equal(film.at(299).scene, 0); assert.equal(film.at(300).scene, 1); near(film.at(299.9).me.x, 30, 0.01, 'nobody slides between two scenes'); assert.ok(film.at(300).me.x > 500);
});
test('a long shoot keeps its last two minutes', () => { const { clip } = take(130 * 60), film = createFilm(clip); assert.ok(clip.n >= 110 * 60 && clip.n <= 120 * 60, `${clip.n}`); assert.ok(clip.slow[0].t <= clip.tick[0] + 6); near(film.at(clip.n - 1).me.x, 780, 0.05, 'the end is the end'); assert.equal(clip.b - clip.a + 1, 1200); });
test('a long take opens on its best stretch', () => { const worth = new Uint8Array(5000); worth.fill(WORTH[3], 3000, 4000); const [a, b] = bestOf({ n: 5000, worth }, 1000); assert.deepEqual([a, b], [3000, 3999]); });
test('everything the drawing reads of a body is kept', () => {
  const known = new Set([...SELF, 'kind', 'pose', 'off', 'hips', 'body', 'bank', 'deckAt', 'tilt', 'bio', 'kit', 'filming', 'bare', 'glow', 'rolls', 'warp', 'when', 'wood', 'bent', 'fallen', 'lerp', 'fromBufferAttribute']); // pose: only made by hand; off, hips, body, bank, deckAt, tilt, bio: the new skater's (skater/player.js), which a clip keeps as `figure`; wood, bent: how the player's own deck runs and gives (render/bent.js), left out of clips; kit: the player's own (open/gear.js), which it keeps as `outfit`; rolls: how worn his wheels are, without it they are drawn as new; bare: only the picture on the skater page (open/studio.js), never a rider; glow: the colour of a copy of you while you go back in time (render/echoes.js), never recorded; fallen: a fall with weight (skater/fallen.js), which a clip keeps in `figure`; the last two are vectors called p
  for (const f of ['rig', 'entities', 'ragdoll', 'walk']) for (const [, k] of readFileSync(new URL(`../../site/v3/game/render/${f}.js`, import.meta.url), 'utf8').matchAll(/\bp\.([a-zA-Z][a-zA-Z0-9]*)/g)) assert.ok(known.has(k), `render/${f}.js reads ${k}: add it to core/clip.js`);
  for (const l of [SELF, OTHERS, CAR]) assert.deepEqual([l[0], l[1], l[3]], ['id', 'x', 'z']);
});
test('the lens keeps a skater the same size until it cannot', () => { assert.equal(lensFor(1), LENS.wide); assert.equal(lensFor(500), LENS.tight); for (const d of [4, 8, 14]) near(2 * d * Math.tan(lensFor(d) * Math.PI / 360), 2 * LENS.half, 1e-6, `${d} m`); });
test('the hood camera sits ahead of the car, on its slope', () => { const s = { x: 10, y: 20, z: 5, yaw: Math.PI / 2, h: 0, pitch: 0, kind: 'car' }, a = hoodOf(s), b = hoodOf({ ...s, pitch: -0.2 }); near(a.x, 10, 1e-9, 'x'); assert.ok(a.z > 6 && a.z < 8 && a.y > 31 && b.y < a.y); });
test('in the hand: the lens is at arm’s length on the skater’s side, whoever turns', { skip: !THREE && 'three is not installed (set THREE_PATH)' }, async () => {
  const { createEntities } = await import('../../site/v3/game/render/entities.js');
  const ents = createEntities({ THREE, scene: new THREE.Scene(), groundAt: () => 0 }), camera = new THREE.PerspectiveCamera(), lens = createLens({ THREE, camera, entities: ents, groundAt: () => 0 }), dir = new THREE.Vector3(), to = new THREE.Vector3();
  for (const [ax, az] of [[6, 0], [4, 5], [0, -5], [-3, 4]]) for (let k = 0; k < 60; k++) {
    const me = { id: 'filmer', kind: 'skater', x: k * 0.1, y: 0, z: 0, h: 0, yaw: 0.6 * Math.sin(k / 9), slide: 0, vx: 6, vz: 0, speed: 6, air: 0, lean: 0, pitch: 0, state: 0, trick: 0, kick: 0, stance: 1 }, it = { x: me.x + ax, y: 0, z: az, vx: 6, vz: 0, air: 0 }; me.filming = { ...it, unseen: true };
    ents.begin(); ents.skater(me); ents.end(1 / 60); lens.update({ me, it, scene: ax * 10 + az }, 1 / 60); if (k < 50) continue;
    const h = ents.lensOf('filmer'), d = Math.hypot(h.x - me.x, h.z); assert.ok(h.y > 0.7 && h.y < 2.4 && d < 1.2, `hand at ${h.x - me.x}, ${h.y}, ${h.z}`);
    to.set(it.x, 0.9 * 1.25, it.z).sub(camera.position).normalize(); camera.getWorldDirection(dir); assert.ok(dir.dot(to) > 0.999, 'aimed at them');
  }
  ents.dispose();
});
test('camera choices: odd ones are made good, and millimetres go both ways', () => {
  assert.deepEqual(camOf(undefined), CAM); assert.deepEqual(camOf({ zoom: 'x', size: NaN, mm: 9000, follow: false, free: -3 }), { zoom: 'auto', size: 1, mm: 120, follow: false, free: 0, view: 'film', from: 'ahead', turn: CAM.turn, rise: CAM.rise, dist: CAM.dist }); assert.equal(camOf({ view: 'third', from: 'behind' }).view, 'third');
  for (const up of [true, false]) for (const mm of [10, 24, 120]) near(mmOf(fovOf(mm, up), up), mm, 1e-9, `${mm} mm`);
});
test('fixed zoom, free movement and a camera that does not follow', { skip: !THREE && 'three is not installed (set THREE_PATH)' }, () => {
  /* a car drives ahead at 10 m/s, turning; the skater starts straight ahead of it and drifts to the side */
  const film = (cam, side, turn = 0) => {
    const camera = new THREE.PerspectiveCamera(50, 1), lens = createLens({ THREE, camera, entities: { lensOf: () => null, middleOf: () => NaN } }), dir = new THREE.Vector3(), to = new THREE.Vector3(), out = []; let mount = null, x = 0, z = 0;
    for (let k = 0; k < 180; k++) {
      const h = turn * k / 60; x += Math.cos(h) / 6; z += Math.sin(h) / 6; const s = side(k), me = { id: 'filmer', kind: 'car', x, y: 0, z, h, yaw: h, pitch: 0, air: 0 }, it = { id: 'it', x: x + Math.cos(h) * 10 - Math.sin(h) * s, z: z + Math.sin(h) * 10 + Math.cos(h) * s, y: 0, vx: 10, vz: 0, air: 0 };
      if (!k) mount = mountOf({ at: () => ({ me, it }) }, 0, 1); lens.update({ me, it, scene: 0 }, 1 / 60, camOf(cam), mount); camera.getWorldDirection(dir); to.set(it.x - camera.position.x, 0, it.z - camera.position.z).normalize();
      out.push({ off: Math.atan2(dir.x * to.z - dir.z * to.x, dir.x * to.x + dir.z * to.z) * 180 / Math.PI, fov: camera.fov, way: Math.atan2(dir.z, dir.x) - h });
    }
    return out;
  };
  const drift = (k) => k / 30, away = film({ follow: false }, drift); near(away[179].way, 0, 0.02, 'does not follow'); assert.ok(away[179].off > 25);
  near(film({ follow: false }, () => 0, 0.4)[179].way, 0, 0.1, 'turns with the car');
  const locked = film({}, drift), free = film({ free: 15 }, drift); assert.ok(Math.abs(locked[179].off) < 3, `${locked[179].off}`); const most = Math.max(...free.map((q) => Math.abs(q.off))); assert.ok(most > 10 && most < 20, `${most}`);
  const early = film({ free: 40 }, (k) => (k < 30 ? k / 15 : 2)); assert.ok(early[30].off > 8 && early[179].off < early[40].off, 'comes back slowly');
  const fixed = film({ zoom: 'fixed', mm: 35 }, drift); for (const q of fixed) near(q.fov, fovOf(35), 1e-6, 'fixed'); assert.ok(film({ size: 2 }, drift)[179].fov < locked[179].fov * 0.6);
});
test('the video keeps the middle of the screen', () => { assert.deepEqual(cropOf(900, 1600, 720, 1280), [0, 0, 900, 1600]); const [x, y, w, h] = cropOf(720, 1558, 720, 1280); assert.deepEqual([x, w, h], [0, 720, 1280]); assert.equal(y, 139); });
test('clips survive without storage', async () => { const s = createClipStore(), { clip } = take(400); clip.id = 1; clip.made = 1; await s.add(clip); assert.equal((await s.list()).length, 1); assert.equal(await s.get(1), clip); await s.drop(1); assert.equal(await s.get(1), null); });

/* the file itself: pictures from ffmpeg, put into our MP4 and read by ffprobe */
let ff = true; try { execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' }); execFileSync('ffprobe', ['-version'], { stdio: 'ignore' }); } catch { ff = false; }
test('the MP4 is one that other programs read, with pictures in any order', { skip: !ff && 'ffmpeg is not installed' }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'clip-'));
  for (const bf of [0, 2]) {
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=128x224:rate=30:duration=2', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-bf', String(bf), '-g', '30', join(dir, 'a.mp4')]);
    const src = readFileSync(join(dir, 'a.mp4')), c = src.indexOf('avcC'), description = src.subarray(c + 4, c - 4 + src.readUInt32BE(c - 4));
    const pk = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_packets', '-of', 'json', join(dir, 'a.mp4')])).packets, samples = pk.map((q) => ({ data: src.subarray(+q.pos, +q.pos + +q.size), key: q.flags.startsWith('K'), at: Math.round(+q.pts_time * 30) }));
    writeFileSync(join(dir, 'b.mp4'), Buffer.concat(muxMp4({ width: 128, height: 224, fps: 30, codec: 'avc1.640028', description, samples })));
    const got = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-count_frames', '-show_streams', '-of', 'json', join(dir, 'b.mp4')])).streams[0]; assert.deepEqual([got.codec_name, got.width, got.height, got.nb_read_frames, got.r_frame_rate], ['h264', 128, 224, '60', '30/1']); near(+got.duration, 2, 0.01, 'seconds'); near(+got.start_time, 0, 0.01, 'starts at once');
    const sum = (f) => execFileSync('ffmpeg', ['-v', 'error', '-i', join(dir, f), '-f', 'md5', '-']).toString(); assert.equal(sum('b.mp4'), sum('a.mp4'), 'the same pictures at the same times');
  }
});
test('an outfit is worn in the film, and its way of moving stays apart from the kind of slide', () => {
  const { clip } = take(400), style = { front: 40 }; let told = null; clip.outfit = { pants: 7, kit: { helmet: 'full' }, style }; const plain = createFilm({ ...clip, outfit: undefined }).at(100).me.style;
  clip.figure ||= new Float32Array(clip.n * 2); const me = createFilm(clip, (p, moves) => { told = moves; return p; }).at(100).me; assert.equal(me.pants, 7); assert.equal(me.kit.helmet, 'full'); assert.equal(me.style, plain); assert.equal(told, style);
});

// @sec: your own ride as a clip, and friends in it
test('a table comes back within a millimetre, with its gaps', () => {
  const n = 600, w = 6, rows = new Float32Array(n * w); for (let k = 0; k < n; k++) rows.set([7000 + k * 0.4, Math.sin(k / 50), 0x5ef2ff, k % 7 ? NaN : 3, k % 256, NaN], k * w);
  const t = packTable(rows, n, w), back = openTable(t); for (let i = 0; i < rows.length; i++) assert.ok(rows[i] !== rows[i] ? back[i] !== back[i] : Math.abs(rows[i] - back[i]) <= 0.001, `${i}: ${back[i]}, not ${rows[i]}`);
  assert.deepEqual([...t.how], [2, 1, 0, 1, 1, 0]);
});
function ridden(ticks, { during = () => {}, ...o } = {}) { const p = pretend(), reel = createRideReel(o); for (let i = 0; i < ticks; i++) { p.step(); const on = during(i, p); reel.tick(p.g, on !== false, () => `street ${Math.round(p.s.x)}`); } return { reel, ...p }; }
test('a ride is kept while it is ridden, and plays back as it was', () => {
  const { reel } = ridden(1500), clip = reel.take({ color: 5 }); assert.deepEqual([clip.n, clip.a, clip.b, clip.own, clip.color, clip.place], [1500, 0, 1499, true, 5, 'street 0']);
  assert.equal(clip.me, undefined); const whole = openRide(clip), film = createFilm(whole); near(film.at(1200.5).me.x, 120.15, 2e-3, 'you'); const q = film.at(600.5); assert.equal(q.it, q.me); assert.equal(q.cars.length, 1); near(q.cars[0].x, 60 - 601.5 / 6, 0.2, 'car');
  let was = film.at(590).cars[0].x; for (let r = 590.5; r < 615; r += 0.5) { const x = film.at(r).cars[0].x; near(was - x, 0.5 / 6, 3e-3, `the car rolls evenly over the seam at ${r}`); was = x; }
  assert.deepEqual(Object.keys(closeRide(whole)).sort(), Object.keys(clip).sort());
});
test('another ride begins at the top, a car or a fall is only a cut, and a ride that has hardly begun gives way', () => {
  const { reel, g, s } = ridden(1200, { during: (i, p) => { if (i === 500) p.s.x += 400; if (i === 800) p.s.x += 8; return i < 900 || i >= 960; } }), c = reel.take(); assert.equal(c.n, 1200 - 500 - 60); assert.equal(c.place, 'street 450');
  const film = createFilm(openRide(c)); assert.deepEqual([film.scene(0), film.scene(299), film.scene(300), film.scene(400), film.scene(c.n - 1)], [0, 0, 1, 2, 2]);
  s.x = -900; g.tick++; reel.tick(g, true); assert.equal(reel.take().n, c.n); for (let i = 0; i < RIDE_LEAST; i++) { g.tick++; s.x -= 0.1; reel.tick(g, true); } assert.equal(reel.take().n, RIDE_LEAST + 1); s.x += 400; g.tick++; reel.tick(g, true); s.x += 400; g.tick++; reel.tick(g, true); assert.equal(reel.take().n, RIDE_LEAST + 1, 'two short hops do not hide it'); assert.equal(createRideReel().take(), null);
});
test('a very long ride keeps its end, and stays small', () => {
  const { reel } = ridden(9000, { keep: 3600 }), c = reel.take(); assert.ok(c.n > 3000 && c.n <= 4200, `${c.n}`); near(createFilm(openRide(c)).at(c.n - 1).me.x, 900, 2e-3, 'the end');
  const size = (o) => (ArrayBuffer.isView(o) ? o.byteLength : o && typeof o === 'object' ? Object.values(o).reduce((n, v) => n + size(v), 0) : 8); assert.ok(size(c.parts) / c.n < 200, `${size(c.parts) / c.n} bytes a tick`);
});
test('a friend in a ride has their own figure and clothes again', () => {
  const look = { jacket: 'x' }, worn = [], { reel } = ridden(400, { during: (i, p) => { p.g.parts.net.peers = (t, out) => { out.length = 0; out.push({ id: 3000002, kind: 'skater', x: p.s.x + 3, y: 0, z: 0, h: 0, look, figure: Float32Array.of(i / 1000, 5) }, { id: 3000003, kind: 'bus', x: p.s.x, y: 0, z: 0 }); return out; }; } });
  const q = createFilm(openRide(reel.take()), null, (p) => worn.push(p)).at(200); assert.equal(q.skaters.length, 1); assert.equal(q.skaters[0], worn[0]); assert.equal(q.skaters[0].look, look); near(q.skaters[0].figure[0], 0.2, 0.01, 'figure'); near(q.skaters[0].figure[1], 5, 1e-3, 'figure');
});
test('cameras nobody holds keep their distance along the way, also at the ends and standing still', () => {
  const { reel } = ridden(900, { during: (i, p) => { if (i > 400 && i < 700) p.s.x -= 0.1; p.s.h = 0; } }), film = createFilm(openRide(reel.take())), cam = (o) => camOf(o), out = {}; let last = null;
  for (const [o, d, side] of [[{ view: 'third' }, -6.2, 0], [{}, 4.6, 0.7], [{ from: 'behind' }, -3.6, 0.7]]) { last = null; for (let r = 0; r < film.n - 1; r += 0.5) { const x = film.at(r).me.x, c = rigOf(film, r, cam(o), out); near(c.x - x, d, 0.05, `${JSON.stringify(o)} at ${r}`); near(c.z, side, 0.01, 'side'); if (last !== null) assert.ok(Math.abs(c.x - last) < 0.12, `no jump at ${r}`); last = c.x; } }
  assert.equal(rigOf(createFilm(take(400).clip), 5, cam({}), out), null); near(rigOf(createFilm(take(400).clip), 200, cam({ view: 'third' }), out).x, 25.1 - 6.2, 0.7, 'behind the filmed one');
});
test('the camera around the skater stays at the side it was turned to, whatever they do, and is taken in hand without a jump', { skip: !THREE && 'three is not installed (set THREE_PATH)' }, () => {
  /* a wide bend, carved from side to side */
  const R = 60, { reel } = ridden(1200, { during: (i, p) => { const a = i / 600, r = R + 1.2 * Math.sin(i / 25); p.s.x = r * Math.sin(a); p.s.z = R - r * Math.cos(a); p.s.h = a + 0.3 * Math.cos(i / 25); } }), film = createFilm(openRide(reel.take()));
  const camera = new THREE.PerspectiveCamera(50, 0.5), lens = createLens({ THREE, camera, entities: { middleOf: () => NaN } }), dir = new THREE.Vector3(), cam = camOf({ view: 'orbit', turn: Math.PI / 2, rise: 0.2, dist: 5 }), out = {}; let was = null, jolt = 0;
  const show = (r, c, dt = 1 / 60, low = 0) => { const it = film.at(r).it; lens.update({ me: rigOf(film, r, c, out), it, scene: 0 }, dt, c, null, low); return it; };
  for (let r = 100; r < 1100; r++) { const it = show(r, cam), a = Math.atan2(it.x, R - it.z), side = Math.atan2(camera.position.z - it.z, camera.position.x - it.x); near(Math.abs(Math.atan2(Math.sin(side - a), Math.cos(side - a))), Math.PI / 2, 0.16, `beside him at ${r}`); near(Math.hypot(camera.position.x - it.x, camera.position.z - it.z), 5 * Math.cos(0.2), 1e-3, 'as far'); const p = camera.position.clone(); if (was) jolt = Math.max(jolt, p.distanceTo(was)); was = p; }
  assert.ok(jolt < 0.35, `no jump, ${jolt}`);
  let it = show(500, cam); camera.getWorldDirection(dir); const mid = new THREE.Vector3(it.x, 0.9 * 1.25, it.z); assert.ok(dir.dot(mid.clone().sub(camera.position).normalize()) > 0.9999); show(500, cam, 1 / 60, 0.4); near(mid.clone().project(camera).y, 0.4, 0.01, 'in the middle of what is not covered');
  for (const from of [{ view: 'third' }, {}]) { const c = camOf(from); lens.cut(); it = show(500, c); const p = camera.position.clone(), tall = Math.tan(camera.fov * Math.PI / 360) * p.distanceTo(mid), o = camOf({ ...c, view: 'orbit' }), got = camOf({ ...o, ...orbitFrom(camera, it, rigOf(film, 500, o, {}).h, c) }); lens.cut(); show(500, got); assert.ok(p.clone().sub(mid).normalize().dot(camera.position.clone().sub(mid).normalize()) > 0.999, 'from the same side'); near(Math.tan(camera.fov * Math.PI / 360) * camera.position.distanceTo(mid) / tall, 1, 0.01, 'as big'); }
  const wall = createLens({ THREE, camera, entities: { middleOf: () => NaN }, roofAt: (x, z) => (Math.hypot(x - it.x, z - it.z) > 3 ? 20 : -Infinity) }); wall.update({ me: rigOf(film, 500, cam, out), it, scene: 0 }, 0, cam); assert.ok(Math.hypot(camera.position.x - it.x, camera.position.z - it.z) < 3, 'on this side of a house');
});
test('whoever stands in the picture before the skater is left out, and nobody else', () => { const eye = { x: 0, z: 0 }, it = { x: 6, z: 0 }, at = (x, z) => hides({ x, z }, eye, it); assert.deepEqual([at(3, 0.5), at(0.2, -0.5), at(-3, 0), at(3, 2), at(7, 0), at(6, 1)], [true, true, false, false, false, false]); });
test('a car or a bus before the skater is left out too, by its size, unless one looks over it', () => {
  const it = { x: 10, y: 0, z: 0 }, by = (up) => ({ x: 0, y: 0, z: 0, up, orbit: true }), at = (x, z, kind, up = 0.5, h = 0) => blocks({ x, y: 0, z, h, kind }, by(up), it);
  assert.deepEqual([at(4, 0, 'car'), at(0, 1, 'car'), at(4, 3.1, 'car'), at(4, 3.1, 'car', 0.5, Math.PI / 2), at(-8, 0, 'car'), at(-8, 0, 'bus'), at(16, 0, 'car'), at(3, 0, 'car', 9), at(3, 0, 2, 9)], [true, true, false, true, false, true, false, false, true]);
});
/* a skater on a line: xs = where at each row */
const lineFilm = (xs, h = 0) => ({ n: xs.length, own: true, scene: () => 0, where(r, o) { const a = Math.floor(r), b = Math.min(xs.length - 1, a + 1); o.x = xs[a] + (xs[b] - xs[a]) * (r - a); o.y = o.z = 0; o.h = h; return o; } });
test('the camera beside them stays on its side where they turn back on their own line', () => {
  const xs = []; let x = 0; for (let i = 0; i < 900; i++) xs.push(x += i > 400 && i < 440 ? -0.9 : 0.15); // a rewind in "every try"
  let v = 0.1; for (let i = 0; i < 400; i++) xs.push(x += v = Math.max(-0.1, v - 0.001)); // up a bank and back
  const film = lineFilm(xs), cam = camOf({ view: 'orbit', turn: 1.5, dist: 5 }); for (let r = 0; r < film.n; r += 3) near(Math.cos(rigOf(film, r, cam, {}).h), 1, 1e-6, `way at ${r}`);
  near(rigOf(lineFilm(new Array(300).fill(4), 2), 100, cam, {}).h, 2, 1e-5, 'who never moves looks where they look');
});
test('the camera beside them is in before a house comes, never inside one, and does not move when the film stops', { skip: !THREE }, () => {
  const film = lineFilm(Array.from({ length: 900 }, (_, i) => i * 0.15)), cam = camOf({ view: 'orbit', turn: Math.PI / 2, dist: 10 }), roofAt = (x, z) => (x > 60 && x < 75 && z > 4 ? 20 : -50), camera = new THREE.PerspectiveCamera(50, 0.5), lens = createLens({ THREE, camera, entities: {}, groundAt: () => 0, roofAt }), rig = {};
  const go = (r, dt) => { lens.update({ me: rigOf(film, r, cam, rig), it: film.where(r, {}), scene: 0 }, dt, cam); return camera.position.z; }; let was = go(0, 0), most = 0, least = was;
  for (let r = 0; r < 900; r += 2) { const z = go(r, 1 / 30); assert.ok(roofAt(camera.position.x, z) < camera.position.y, `in a house at ${r}`); most = Math.max(most, Math.abs(z - was)); least = Math.min(least, z); near(go(r, 0), z, 1e-9, `stopped at ${r}`); was = z; }
  assert.ok(least < 4 && most < 0.5, `nearest ${least}, largest step ${most}`); const there = go(500, 0); go(100, 0); near(go(500, 0), there, 1e-9, 'the same wherever one comes from');
});
test('on the time bar the handles and the knob can each be taken hold of, also where they meet', () => {
  assert.equal(gripAt(-22, 0, 0, 200), 'a'); assert.equal(gripAt(0, 0, 0, 200), 'knob'); assert.equal(gripAt(221, 200, 0, 200), 'b'); assert.equal(gripAt(198, 200, 0, 200), 'knob'); assert.equal(gripAt(100, 0, 0, 200), ''); assert.equal(gripAt(60, 120, 50, 200), ''); assert.equal(gripAt(0, 0), 'knob'); assert.equal(gripAt(-21, 0), 'knob');
});
test('clips and rides do not push each other out, and a store that fails says so', async () => {
  const store = createClipStore({ most: 1 }); assert.equal(await store.add({ id: 1, made: 1, own: true, n: 1 }), false); assert.equal((await store.list()).length, 1);
});
test('another skater in the picture is a cut, and a clip made on other ground stands on this one', () => {
  const p = pretend(), reel = createReel(); p.film.filming = true; const real = p.film.subject; p.film.subject = function (o, a) { const r = real.call(this, o, a); if (p.g.tick > 200) o.id = 6000002; return r; }; for (let i = 0; i < 400; i++) { p.step(); reel.tick(p.g, LOOK); } const clip = reel.stop(), film = createFilm(clip);
  assert.deepEqual([film.scene(199), film.scene(200), film.scene(399)], [0, 1, 1]); assert.equal(film.at(50).it.y, 1); const q = createFilm(clip, null, null, () => 3).at(50); assert.deepEqual([q.it.y, q.me.y], [3, 3]); assert.equal(createFilm(clip, null, null, () => 9).at(50).it.y, 1, 'not up onto a bridge');
});

test('a clip plays where it was made after its level got another zero point', () => {
  const meta = { x0: 600, y0: 4600, first_zero: [1000, 5000] }, clip = { zero: [800, 4600] }; // 600 -> a place 400 m further east in today's metres
  assert.deepEqual(movedBy({}, meta), [400, -400], 'one from before clips named it'); assert.deepEqual(movedBy(clip, meta), [200, 0]); assert.deepEqual(movedBy({ zero: [600, 4600] }, meta), [0, 0], 'made on this ground');
  for (const m of [null, {}, { x0: 600, y0: 4600 }]) assert.deepEqual(movedBy({}, m), [0, 0]);
  const asked = [], c = take(400).clip, a = createFilm(c).at(100.5), was = [a.me, a.it, a.cars[0]].map((o) => [o.x, o.z]);
  const film = createFilm(c, null, null, (x, z) => { asked.push([x, z]); return .5; }, [400, -400]); for (let i = 0; i < 2; i++) { const q = film.at(100.5); [q.me, q.it, q.cars[0]].forEach((o, k) => { near(o.x, was[k][0] + 400, 1e-3, 'east'); near(o.z, was[k][1] - 400, 1e-3, 'south'); near(o.y, .5, 1e-6, 'on the ground there'); }); }
  assert.ok(asked.length && asked.every(([x, z]) => x > 300 && z < -300)); near(film.where(100.5, {}).x, createFilm(c).where(100.5, {}).x + 400, 1e-3, 'for the camera that follows');
});
