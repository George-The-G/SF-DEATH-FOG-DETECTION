/** Cloth and the clothes cut from it (site/v3/game/render/cloth.js, garments.js): they hold together in any wind, move more when there is more of it, and stay on the body. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { gust, noise, LIMB } from '../../site/v3/game/render/cloth.js';
import { cutOutfit, createGarments, CLOTH, FABRICS } from '../../site/v3/game/render/garments.js';
import { TABS } from '../../site/v3/game/open/gear.js';
import { J } from '../../site/v3/game/render/rig.js';
import { makeRoom } from '../../site/v3/game/render/room.js';

const DT = 1 / 60, far = (c, i) => Math.hypot(c.X[3 * i] - c.T[3 * i], c.X[3 * i + 1] - c.T[3 * i + 1], c.X[3 * i + 2] - c.T[3 * i + 2]);
/** How much the points move from one picture to the next once the wind has settled (mm). */
function flutter(top, legs, wind, o = {}) { const { cloth: c } = cutOutfit(top, legs, 1, 0.034, o.fabric); let sum = 0, was; for (let f = 0; f < 240; f++) { was = c.X.slice(); c.step(DT, wind, o); if (f >= 120) sum += Math.sqrt(c.X.reduce((s, x, i) => s + (x - was[i]) ** 2, 0) / c.n); } assert.ok(c.X.every(Number.isFinite)); return (sum / 120) * 1000; }

test('still air leaves the clothes still, and they flap more the harder it blows', () => {
  assert.deepEqual([...CLOTH].sort(), ['hoodie', 'long', 'open', 'shorts', 'tee']);
  for (const [t, l] of [['hoodie', 'long'], ['tee', 'shorts'], ['open', 'long']]) { const m = [0, 3, 13].map((x) => flutter(t, l, { x, y: 0, z: 0 })); assert.ok(m[0] < 0.5 && m[1] > 1 && m[2] > 2 * m[1], `${t} ${m}`); }
});

test('wet cloth is heavier and flaps less', () => { const w = { x: 12, y: 0, z: 0 }; assert.ok(flutter('hoodie', 'long', w, { wet: 1 }) < flutter('hoodie', 'long', w)); });

test('heavier fabric flaps less, thick fabric has a hem with an inside, and still air leaves both still', () => {
  const kinds = Object.keys(FABRICS), list = TABS.flatMap((t) => t.rows).find((r) => r.key === 'fabric').list.map((x) => x[0]); assert.deepEqual(kinds, list);
  const at = (fabric, x) => flutter('hoodie', 'long', { x, y: 0, z: 0 }, { fabric }), m = kinds.map((k) => at(k, 13)); for (let i = 1; i < m.length; i++) assert.ok(m[i] < 0.95 * m[i - 1], `${m}`); assert.ok(at('extra', 0) < 0.5);
  for (const [t, l] of [['hoodie', 'long'], ['tee', 'shorts'], ['open', 'long']]) for (const k of kinds) { const s = cutOutfit(t, l, 1, 0.046, k), n = s.cloth.n, N = n + s.rim.length / 2; assert.equal(s.edge.length > 0, FABRICS[k].bulk > 0); assert.ok(s.edge.every((i) => i >= 0 && i < N)); }
});

test('nothing tears or leaves the body: in a hurricane, with odd pictures, in either stance, while he folds up and swings his arms', () => {
  for (const side of [1, -1]) for (const [t, l] of [['hoodie', 'long'], ['tee', 'shorts'], ['open', 'long']]) {
    const s = cutOutfit(t, l, side), c = s.cloth, j = s.joints.slice(); for (let f = 0; f < 400; f++) {
      const q = Math.sin(f / 9); for (let i = 0; i < 51; i++) s.joints[i] = j[i] + 0.12 * q * Math.sin(i * 2.7); s.mid[2] = 0.05 * q;
      c.step([DT, 0.004, 0.05, 0.2, 0][f % 5], { x: 45 * Math.cos(f / 30), y: 5 * q, z: 45 * Math.sin(f / 30) }, { floor: 0.01, gravity: f % 60 < 20 ? 0 : 20 });
    }
    for (let i = 0; i < c.n; i++) assert.ok(far(c, i) < 0.75, `${t} ${side} ${i} ${far(c, i)}`);
    for (let i = 0; i < c.n; i++) assert.ok(c.X[3 * i + 1] > 0);
  }
});

test('every garment is one piece, all faces turned the same way, whatever the weave', () => {
  for (const gap of [0.034, 0.046]) for (const side of [1, -1]) for (const [t, l, pieces] of [['hoodie', 'long', 2], ['tee', 'shorts', 2], ['open', 'long', 2], ['tee', 'suit', 1]]) {
    const { quads, n } = cutOutfit(t, l, side, gap).cloth, edges = new Set(), up = Array.from({ length: n }, (_, i) => i), root = (i) => { while (up[i] !== i) i = up[i]; return i; };
    for (let q = 0; q < quads.length; q += 4) for (let k = 0; k < 4; k++) { const a = quads[q + k], b = quads[q + ((k + 1) & 3)], e = `${a} ${b}`; assert.ok(!edges.has(e), `${t} ${gap} ${side}: edge ${e} twice the same way round`); edges.add(e); up[root(a)] = root(b); }
    assert.equal(new Set(quads.map(root)).size, pieces, `${t} ${l} ${gap} ${side}`);
  }
});

test('arms and legs stay inside their sleeves and trouser legs, in a tuck and in a storm', () => {
  for (const gap of [0.034, 0.046]) for (const side of [1, -1]) {
    const s = cutOutfit('hoodie', 'long', side, gap), c = s.cloth, stood = s.joints.slice(), J3 = (i, x, y, z, k) => { s.joints[3 * i] = stood[3 * i] * (1 - k) + x * k; s.joints[3 * i + 1] = stood[3 * i + 1] * (1 - k) + y * k; s.joints[3 * i + 2] = stood[3 * i + 2] * (1 - k) + z * k; }, rows = new Map(); let bad = 0, all = 0;
    for (let i = 0; i < c.n; i++) if (c.tube[i] >= 0 && c.place[i] > (c.tube[i] > 1 ? 0.2 : 0)) { /* the top of a trouser leg belongs to the hips */ const k = `${c.tube[i]} ${c.place[i]}`; if (!rows.has(k)) rows.set(k, []); rows.get(k).push(i); }
    for (let f = 0; f < 360; f++) {
      const k = Math.min(1, Math.max(0, (f - 60) / 40)) * (f > 280 ? Math.max(0, 1 - (f - 280) / 40) : 1); // down into a tuck and up again: chest over the knees
      J3(J.HIPS, 0, 0.55, -0.15 * side, k); J3(J.CHEST, 0, 0.75, 0.25 * side, k); J3(J.HEAD, 0, 0.88, 0.4 * side, k); for (const [x, sh, el, ha, hi, kn, an, to] of [[1, J.SHN, J.ELBN, J.HANDN, J.HIPN, J.KNEEN, J.ANKN, J.TOEN], [-1, J.SHT, J.ELBT, J.HANDT, J.HIPT, J.KNEET, J.ANKT, J.TOET]]) { J3(sh, 0.19 * x, 0.75, 0.25 * side, k); J3(el, 0.3 * x, 0.72, -0.02 * side, k); J3(ha, 0.25 * x, 0.6, -0.27 * side, k); J3(hi, 0.1 * x, 0.55, -0.15 * side, k); J3(kn, 0.17 * x, 0.46, 0.27 * side, k); J3(an, 0.2 * x, 0.075, 0.05 * side, k); J3(to, 0.2 * x, 0.03, 0.17 * side, k); }
      s.mid[1] = 1.19 * (1 - k) + 0.7 * k; s.mid[2] = 0.05 * side * k; c.step(DT, { x: 18 * Math.cos(f / 60), y: 0, z: 18 * Math.sin(f / 60) }, { floor: 0.01 });
      if (f % 10 === 0) for (const ring of rows.values()) { // how often the ring goes round its limb
        const o = c.own[ring[0]] * LIMB, B = c.limbs, d = [0, 1, 2].map((q) => B[o + 3 + q] - B[o + q]), l = Math.hypot(...d), w = d.map((x) => x / l), u0 = Math.abs(w[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], u = cross(w, u0), v = cross(w, u), ul = Math.hypot(...u); let sum = 0, was = null;
        for (const i of [...ring, ring[0]]) { const p = [0, 1, 2].map((q) => c.X[3 * i + q] - B[o + q]), a = Math.atan2((p[0] * v[0] + p[1] * v[1] + p[2] * v[2]) / ul, (p[0] * u[0] + p[1] * u[1] + p[2] * u[2]) / ul); if (was !== null) sum += Math.atan2(Math.sin(a - was), Math.cos(a - was)); was = a; } all++; if (Math.abs(Math.abs(sum) - 2 * Math.PI) > 0.1) bad++;
      }
    }
    assert.ok(all > 400 && bad / all < 0.003, `${gap} ${side}: ${bad} of ${all} rings beside their limb`);
  }
});

test('clothes that take too long get simpler, once a level, and quick ones stay', () => {
  for (const [ms, want] of [[8, 2], [1, 0]]) {
    let t = 0; const THREE = { BufferGeometry: class { attributes = {}; setAttribute(k, a) { this.attributes[k] = a; } setIndex() {} dispose() {} }, BufferAttribute: class { constructor(array) { this.array = array; } setUsage() {} }, Mesh: class { constructor(geometry) { this.geometry = geometry; this.position = { set() {} }; this.scale = { setScalar() {} }; } }, Color: class { setHex() { this.r = this.g = this.b = 1; } } };
    const g = createGarments({ THREE, group: { add() {}, remove() {} }, material: () => ({}), now: () => (t += ms) }), { joints, mid } = cutOutfit('tee', 'shorts', 1, 0.046); for (let f = 0; f < 420; f++) { g.begin(DT); assert.ok(g.wear('me', { top: 'tee', legs: 'shorts' }, joints, { x: mid[0], y: mid[1], z: mid[2] }, 1, 1, { x: 0, z: 0 }, 0, DT, 4, 0, 0, false)); } assert.equal(g.level, want);
  }
});

test('after a jump they lie on him at once, and a pause changes nothing', () => {
  const { cloth: c, joints } = cutOutfit('open', 'long'); for (let f = 0; f < 60; f++) c.step(DT, { x: 14, y: 0, z: 3 }); const was = c.X.slice(); c.step(0, { x: 14, y: 0, z: 3 }); assert.deepEqual(c.X, was);
  for (let i = 0; i < 51; i += 3) joints[i] += 3; c.reset(); for (let i = 0; i < c.n; i++) assert.equal(far(c, i), 0);
});

test('gusts come and go about the mean wind, and noise is smooth where it repeats', () => {
  let sum = 0, lo = 1e9, hi = 0; for (let t = 0; t < 400; t += 0.1) { const g = gust({ wx: 12, wz: 0 }, t), v = Math.hypot(g.x, g.z); sum += v; lo = Math.min(lo, v); hi = Math.max(hi, v); } assert.ok(Math.abs(sum / 4000 - 12) < 2.5 && lo < 9 && hi > 16, `${sum / 4000} ${lo} ${hi}`);
  assert.ok(Math.abs(noise(31.999, 4.5, 4.5) - noise(0.001, 4.5, 4.5)) < 0.01); assert.ok(Math.abs(noise(-0.001, -3.2, 0.4) - noise(0.001, -3.2, 0.4)) < 0.01);
});

let seen = null; try { seen = await import('../../tools/clothes/clip.mjs'); } catch { /* three is not installed */ }
/* dots of 1000, from twelve sides, that show something worn underneath: 7 and 11 before clothes draped over the lap */
for (const [scene, top, legs, most] of [['tuck', 'hoodie', 'long', 1.2], ['deep', 'hoodie', 'long', 2.5], ['slides', 'hoodie', 'long', 1.5], ['tuck', 'tee', 'shorts', 1.5]]) test(`nothing worn underneath shows through: ${top}, ${legs}, ${scene}`, { skip: seen ? false : 'three is not installed (set THREE_PATH to three.module.js)' }, () => {
  let sum = 0, n = 0; seen.play(top, legs, scene, 1, (e, f) => { if (f < 60 || f % 40) return; const r = seen.look(seen.shapes(e, 'me'), [0.03, 0.045]); sum += (1000 * r.through) / r.dots; n++; }, { frames: 181 }); assert.ok(sum / n < most, `${(sum / n).toFixed(2)} of 1000 dots`);
});

test('room for clothes: standing with his arms out nothing moves; folded up the chest comes off the knees, hands on the road stay, and nothing jumps', () => {
  const { joints } = cutOutfit('hoodie', 'long'), w = joints.slice(); makeRoom(w, null, 1, 1, 0); for (let i = 0; i < 51; i++) assert.ok(Math.abs(w[i] - joints[i]) < 0.002, `joint ${i}`);
  const pose = (u) => { const j = joints.slice(), put = (i, x, y, z) => { const a = 3 * i; j[a] += (x - j[a]) * u; j[a + 1] += (y - j[a + 1]) * u; j[a + 2] += (z - j[a + 2]) * u; }; put(J.HIPS, 0, 0.5, 0); put(J.CHEST, 0, 0.7, 0.42); put(J.HEAD, 0, 0.8, 0.6); put(J.SHN, 0.19, 0.7, 0.42); put(J.SHT, -0.19, 0.7, 0.42); put(J.HIPN, 0.1, 0.5, 0); put(J.HIPT, -0.1, 0.5, 0); put(J.KNEEN, 0.1, 0.62, 0.42); put(J.KNEET, -0.1, 0.62, 0.42); put(J.ANKN, 0.1, 0.2, 0.3); put(J.ANKT, -0.1, 0.2, 0.3); put(J.ELBN, 0.35, 0.45, 0.42); put(J.HANDN, 0.4, 0.05, 0.42); return j; };
  const low = pose(1), lifted = low.slice(); makeRoom(lifted, null, -1, 1, 0); const gap = (j) => Math.hypot(...[0, 1, 2].map((k) => j[3 * J.CHEST + k] - (j[3 * J.KNEEN + k] + j[3 * J.KNEET + k]) / 2)); assert.ok(gap(lifted) > gap(low) + 0.05, `${gap(low)} ${gap(lifted)}`); for (let k = 0; k < 3; k++) assert.ok(Math.abs(lifted[3 * J.HANDN + k] - low[3 * J.HANDN + k]) < 1e-9, 'the hand on the road');
  const by = new Float64Array(51); let was = null; for (let f = 0; f <= 60; f++) { const raw = pose(f / 60), now = raw.slice(); makeRoom(now, null, -1, 1, 0, { by, k: f ? 0.21 : 1, turn: 0.4 }); if (was) for (let i = 0; i < 51; i++) assert.ok(Math.abs(now[i] - was[i]) < 0.055, `joint ${i} jumps ${now[i] - was[i]} at ${f}`); was = now; }
});
