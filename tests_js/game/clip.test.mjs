/* Clips: what is kept while filming, playing it back, the camera in the hand and on the hood, and the video file. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createReel, createFilm, bestOf, SELF, OTHERS, CAR, LEAST } from '../../site/v3/game/core/clip.js';
import { hoodOf, lensFor, LENS, CAM, camOf, fovOf, mmOf, mountOf, createLens } from '../../site/v3/game/render/lens.js';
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
  const known = new Set([...SELF, 'kind', 'pose', 'off', 'hips', 'body', 'bank', 'deckAt', 'tilt', 'kit', 'filming', 'lerp', 'fromBufferAttribute']); // pose: only made by hand; off, hips, body, bank, deckAt, tilt: the new skater's (skater/player.js), which a clip keeps as `figure`; kit: the player's own (open/gear.js), which it keeps as `outfit`; the last two are vectors called p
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
  assert.deepEqual(camOf(undefined), CAM); assert.deepEqual(camOf({ zoom: 'x', size: NaN, mm: 9000, follow: false, free: -3 }), { zoom: 'auto', size: 1, mm: 120, follow: false, free: 0 });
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
