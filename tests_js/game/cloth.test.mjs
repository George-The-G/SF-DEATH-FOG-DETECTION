/** Cloth and the clothes cut from it (site/v3/game/render/cloth.js, garments.js): they hold together in any wind, move more when there is more of it, and stay on the body. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { gust, noise, LIMB } from '../../site/v3/game/render/cloth.js';
import { cutOutfit, createGarments, cutting, CLOTH, FABRICS, FITS, EDGES, FORM, formOf, NECKS, SPOTS, endsOf } from '../../site/v3/game/render/garments.js';
import { TABS, shownAs, FRESH } from '../../site/v3/game/open/gear.js';
import { J } from '../../site/v3/game/render/rig.js';
import { makeRoom } from '../../site/v3/game/render/room.js';

const DT = 1 / 60, far = (c, i) => Math.hypot(c.X[3 * i] - c.T[3 * i], c.X[3 * i + 1] - c.T[3 * i + 1], c.X[3 * i + 2] - c.T[3 * i + 2]);
/** How much the points move from one picture to the next once the wind has settled (mm). */
function flutter(top, legs, wind, o = {}) { const { cloth: c } = cutOutfit(top, legs, 1, 0.034, o.fabric); let sum = 0, was; for (let f = 0; f < 240; f++) { was = c.X.slice(); c.step(DT, wind, o); if (f >= 120) sum += Math.sqrt(c.X.reduce((s, x, i) => s + (x - was[i]) ** 2, 0) / c.n); } assert.ok(c.X.every(Number.isFinite)); return (sum / 120) * 1000; }

test('still air leaves the clothes still, and they flap more the harder it blows', () => {
  assert.deepEqual([...CLOTH].sort(), ['hoodie', 'long', 'open', 'shell', 'shorts', 'tee']);
  for (const [t, l] of [['hoodie', 'long'], ['tee', 'shorts'], ['open', 'long']]) { const m = [0, 3, 13].map((x) => flutter(t, l, { x, y: 0, z: 0 })); assert.ok(m[0] < 0.5 && m[1] > 1 && m[2] > 2 * m[1], `${t} ${m}`); }
});

test('wet cloth is heavier and flaps less', () => { const w = { x: 12, y: 0, z: 0 }; assert.ok(flutter('hoodie', 'long', w, { wet: 1 }) < flutter('hoodie', 'long', w)); });

test('clothes at rest in still air come along when the body moves, however slowly', () => {
  for (const v of [0.005, 0.012, 0.05]) { const s = cutOutfit('hoodie', 'long'), c = s.cloth, from = s.joints.slice(), still = { x: 0, y: 0, z: 0 }, hz = 120; const off = () => { let m = 0; for (let i = 0; i < c.n; i++) m += Math.hypot(c.X[3 * i] - c.T[3 * i], c.X[3 * i + 1] - c.T[3 * i + 1], c.X[3 * i + 2] - c.T[3 * i + 2]); return m / c.n; };
    for (let f = 0; f < 3 * hz; f++) c.step(1 / hz, still); const was = c.X.slice(), at = off(); c.step(1 / hz, still); assert.deepEqual(c.X, was, 'at rest');
    const mid = s.mid[0]; for (let f = 1; f <= 4 * hz; f++) { const d = (v * f) / hz; for (let i = 0; i < 51; i += 3) s.joints[i] = from[i] + d; s.mid[0] = mid + d; c.step(1 / hz, still); } assert.ok(Math.abs(off() - at) < 0.004, `${v} m/s: ${at} to ${off()}`); }
});
test('heavier fabric flaps less, thick fabric has a hem with an inside, and still air leaves both still', () => {
  const kinds = Object.keys(FABRICS), list = TABS.flatMap((t) => t.rows).find((r) => r.key === 'fabric').list.map((x) => x[0]); assert.deepEqual(kinds, list);
  const at = (fabric, x) => flutter('hoodie', 'long', { x, y: 0, z: 0 }, { fabric }), m = kinds.map((k) => at(k, 13)); for (let i = 1; i < m.length; i++) assert.ok(m[i] < 0.95 * m[i - 1], `${m}`); assert.ok(at('extra', 0) < 0.5);
  for (const [t, l] of [['hoodie', 'long'], ['tee', 'shorts'], ['open', 'long']]) for (const k of kinds) { const s = cutOutfit(t, l, 1, 0.046, k), n = s.cloth.n, N = n + s.rim.length / 2; assert.equal(s.edge.length > 0, FABRICS[k].bulk > 0); assert.ok(s.edge.every((i) => i >= 0 && i < N)); }
});

/* how far points swing about where they are on average (mm): the last ring of the sleeves and legs, and the cloth a hand's width above it */
const HELD = (k) => ({ ...FORM, cuffs: k, hem: k, ankles: k }), CLOSE = (k) => ({ ...FORM, fit: k, legfit: k });
function swing(form, o = {}) {
  const { cloth: c } = cutOutfit('hoodie', 'long', 1, 0.034, 'medium', form, o.girth), seen = []; for (let f = 0; f < 260; f++) { c.step(DT, { x: 20, y: 0, z: 0 }); if (f >= 100) seen.push(c.X.slice()); }
  const end = {}; for (let i = 0; i < c.n; i++) end[c.tube[i]] = Math.max(end[c.tube[i]] ?? -9, c.place[i]);
  const by = (lo, hi) => { let sum = 0, n = 0; for (let i = 0; i < c.n; i++) { const up = end[c.tube[i]] - c.place[i]; if (c.tube[i] < 0 || up < lo || up > hi) continue; for (let k = 0; k < 3; k++) { const x = seen.map((X) => X[3 * i + k]), m = x.reduce((a, b) => a + b) / x.length; sum += x.reduce((a, b) => a + (b - m) ** 2, 0) / x.length; } n++; } return 1000 * Math.sqrt(sum / n); };
  return { edge: by(0, 0.02), above: by(0.06, 0.16) };
}

test('the choices of the skater page are the ones the clothes know, and what is unknown is as it was', () => {
  const rows = TABS.flatMap((t) => t.rows), list = (k) => rows.find((r) => r.key === k).list.map((x) => x[0]); for (const k in FORM) { if (FORM[k] === null && k !== 'neck') assert.equal(rows.find((r) => r.key === k).kind, 'range'); else assert.deepEqual(list(k), Object.keys(k === 'neck' ? NECKS : k === 'fit' || k === 'legfit' ? FITS : EDGES).filter((x) => x !== 'raw' || k === 'hem')); assert.equal(rows.find((r) => r.key === k).from, FORM[k]); }
  assert.deepEqual(formOf({ fit: 'constructor', cuffs: 'elastic' }), { ...FORM, cuffs: 'elastic' }); assert.deepEqual(formOf(null), FORM);
});

test('an elastic edge hardly moves while the cloth above it flaps; beyond a cinched one it flaps freely; close clothes flap less', () => {
  const open = swing(HELD('open')), elastic = swing(HELD('elastic')), rib = swing(HELD('rib')), cord = swing(HELD('cord')); assert.ok(elastic.edge < 0.3 * open.edge && elastic.above > 0.6 * open.above, JSON.stringify({ open, elastic })); assert.ok(rib.edge < 0.6 * open.edge); assert.ok(cord.edge > 0.7 * open.edge);
  const [baggy, relaxed, fitted] = Object.keys(FITS).map((k) => swing(CLOSE(k))); assert.ok(relaxed.above < baggy.above && fitted.above < 0.6 * baggy.above, JSON.stringify({ baggy, relaxed, fitted }));
  for (const girth of [0.85, 1.2]) { const s = swing(HELD('elastic'), { girth }); assert.ok(s.edge < 0.3 * open.edge, `${girth} ${s.edge}`); }
});

test('every fit, edge and girth is whole: numbers everywhere, one piece a garment, bands drawn on points that exist', () => {
  for (const top of ['shell', 'open', 'tee']) for (const fit of Object.keys(FITS)) for (const edge of Object.keys(EDGES)) for (const [gap, girth] of [[0.034, 1], [0.046, 1.2]]) {
    const s = cutOutfit(top, top === 'tee' ? 'shorts' : 'long', 1, gap, 'heavy', { fit, legfit: fit, cuffs: edge, hem: edge, ankles: edge }, girth), c = s.cloth, N = c.n + s.rim.length / 2 + s.fine.length / 2, name = `${top} ${fit} ${edge} ${gap}`;
    assert.equal(s.fine.length > 0, edge !== 'open', name); assert.ok(s.faces.every((i) => i >= 0 && i < N), name); assert.ok(s.fine.every((i) => i >= 0 && i < c.n), name); for (let f = 0; f < 8; f++) c.step(DT, { x: 18, y: 0, z: 6 }); assert.ok(c.X.every(Number.isFinite), name);
    const up = Array.from({ length: c.n }, (_, i) => i), root = (i) => { while (up[i] !== i) i = up[i]; return i; }; for (let q = 0; q < c.quads.length; q += 4) for (let k = 1; k < 4; k++) up[root(c.quads[q])] = root(c.quads[q + k]); assert.equal(new Set([...c.quads].map(root)).size, 2, name);
  }
});

test('every neckline and length is whole, on every garment, and what the page shows is how the garment is cut', () => {
  const whole = (top, legs, o, side) => { const s = cutOutfit(top, legs, side, 0.046, 'medium', { ...FORM, ...o }), c = s.cloth, name = `${top} ${legs} ${JSON.stringify(o)}`; for (let f = 0; f < 6; f++) c.step(DT, { x: 18, y: 0, z: 6 }); assert.ok(c.X.every(Number.isFinite), name); assert.ok(s.spot.every((x) => x < SPOTS.length), name); const up = Array.from({ length: c.n }, (_, i) => i), root = (i) => { while (up[i] !== i) i = up[i]; return i; }; for (let q = 0; q < c.quads.length; q += 4) for (let k = 1; k < 4; k++) up[root(c.quads[q])] = root(c.quads[q + k]); assert.equal(new Set([...c.quads].map(root)).size, 2, name); return s; };
  for (const top of ['hoodie', 'tee', 'shell', 'open']) for (const neck of Object.keys(NECKS)) whole(top, 'long', { neck }, neck === 'vee' ? -1 : 1); for (const top of ['tee', 'open']) for (const v of [0, 0.5, 1]) for (const edge of ['open', 'cord']) whole(top, v ? 'long' : 'shorts', { sleeves: v, toplen: v, rise: v, leglen: v, shape: v, cuffs: edge, hem: edge, ankles: edge, fit: v ? 'baggy' : 'fitted' }, 1);
  const at = (g) => { const o = {}; for (const r of TABS[0].rows) if (r.usual && r.kind === 'range') o[r.key] = shownAs(g, r); return o; }; for (const top of ['hoodie', 'tee', 'shell', 'open']) for (const legs of ['long', 'shorts']) { const g = { ...FRESH, top, legs }, own = endsOf(top, legs, FORM), said = endsOf(top, legs, { ...FORM, ...at(g) }); for (const k of ['sleeves', 'toplen', 'rise', 'leglen']) assert.ok(Math.abs(own[k] - said[k]) < 0.09, `${top} ${legs} ${k}: cut to ${own[k]}, shown as ${said[k]}`); }
  assert.deepEqual(formOf({ sleeves: 7, toplen: 'long', neck: 'toString' }), FORM);
});

test('another weave is cut in small steps while he wears the old one, and goes on from how that hangs', () => {
  const how = ['hoodie', 'long', 1, 0.046, 'medium', HELD('elastic')], work = cutting(...how); let n = 1, r = work.next(); while (!r.done) { n++; r = work.next(); } assert.ok(n > 10); assert.deepEqual([...r.value.cloth.X], [...cutOutfit(...how).cloth.X]);
  const { g, picture } = rack((f) => (f < 200 ? 4 : 1)); let was = 0, swaps = 0, off = null; for (let f = 0; f < 260; f++) { picture([['me', 4]]); const c = g.of('me').cloth; let d = 0; for (let i = 0; i < c.n; i++) d += far(c, i) ** 2; d = Math.sqrt(d / c.n); if (was && c.n !== was) { swaps++; assert.ok(Math.abs(d - off) < 0.3 * off, `${off} ${d}`); assert.ok(g.level === 1); } was = c.n; off = d; } assert.equal(swaps, 1);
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

/** Clothes without a screen. cost(picture): ms that a pair of looks at the clock are apart. */
function rack(cost, o = {}) {
  let t = 0, calls = 0, f = 0; const THREE = { BufferGeometry: class { attributes = {}; setAttribute(k, a) { this.attributes[k] = a; } setIndex() {} dispose() {} }, BufferAttribute: class { constructor(array) { this.array = array; } setUsage() {} }, Mesh: class { constructor(geometry) { this.geometry = geometry; this.position = { set() {} }; this.scale = { setScalar() {} }; } }, Color: class { setHex() { this.r = this.g = this.b = 1; } } };
  const g = createGarments({ THREE, group: { add() {}, remove() {} }, material: () => ({}), now: () => (calls++ & 1 ? t += cost(f) : t), ...o }), { joints, mid } = cutOutfit('tee', 'shorts', 1, 0.046), kit = { top: 'tee', legs: 'shorts' };
  /* one picture; who: [id, metres from the camera]. Answers who wears cloth */
  const picture = (who) => { f++; g.begin(DT); return who.filter(([id, m]) => g.takes(id, kit, m * m) && g.wear(id, kit, joints, { x: mid[0], y: mid[1], z: mid[2] }, 1, 1, { x: 0, z: 0 }, 0, DT, m * m, 0, 0, false)).map(([id]) => id); };
  return { g, picture };
}
test('clothes that take too long get simpler, once a level, and in the end he is back in the stiff ones; quick ones stay, and so do those with a hiccup now and then', () => {
  for (const [cost, want] of [[() => 8, 3], [() => 4, 2], [() => 1, 0], [(f) => (f === 200 ? 400 : 2.5), 0], [(f) => (f % 30 ? 1 : 60), 0]]) { const { g, picture } = rack(cost); let on; for (let f = 0; f < 560; f++) on = picture([['me', 4]]); assert.equal(g.level, want); assert.deepEqual(on, want === 3 ? [] : ['me']); }
  const { g, picture } = rack(() => 30, { least: 2 }); let on; for (let f = 0; f < 760; f++) on = picture([['you', 4]]); assert.equal(g.level, 2); assert.deepEqual(on, ['you'], 'on the skater page he keeps his cloth'); // least
});

test('cloth goes to you and the nearest two, without changing to and fro', () => {
  const { picture } = rack(() => 1), run = (who, n = 3) => { let on; for (let f = 0; f < n; f++) on = picture(who); return on.sort(); };
  assert.deepEqual(run([[1, 20], [2, 10], [3, 6], [4, 30], ['me', 5]]), [2, 3, 'me']); assert.deepEqual(run([[1, 9.5], [2, 10], [3, 6], ['me', 5]]), [2, 3, 'me'], 'a little nearer is not enough'); assert.deepEqual(run([[1, 5], [2, 10], [3, 6], ['me', 5]]), [1, 3, 'me']);
  assert.deepEqual(run([[1, 40], [2, 10], ['me', 5]]), [2, 'me']); assert.deepEqual(run([['me', 40]]), []);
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

test('room for clothes: standing with his arms out nothing moves; folded up the chest comes off the knees, hands on the road or on the board stay, and nothing jumps', () => {
  const { joints } = cutOutfit('hoodie', 'long'), w = joints.slice(); makeRoom(w, null, 1, 1, 0); for (let i = 0; i < 51; i++) assert.ok(Math.abs(w[i] - joints[i]) < 0.002, `joint ${i}`);
  const pose = (u) => { const j = joints.slice(), put = (i, x, y, z) => { const a = 3 * i; j[a] += (x - j[a]) * u; j[a + 1] += (y - j[a + 1]) * u; j[a + 2] += (z - j[a + 2]) * u; }; put(J.HIPS, 0, 0.5, 0); put(J.CHEST, 0, 0.7, 0.42); put(J.HEAD, 0, 0.8, 0.6); put(J.SHN, 0.19, 0.7, 0.42); put(J.SHT, -0.19, 0.7, 0.42); put(J.HIPN, 0.1, 0.5, 0); put(J.HIPT, -0.1, 0.5, 0); put(J.KNEEN, 0.1, 0.62, 0.42); put(J.KNEET, -0.1, 0.62, 0.42); put(J.ANKN, 0.1, 0.2, 0.3); put(J.ANKT, -0.1, 0.2, 0.3); put(J.ELBN, 0.52, 0.42, 0.42); put(J.HANDN, 0.4, 0.05, 0.42); return j; }, arm = (j) => [[J.SHN, J.ELBN], [J.ELBN, J.HANDN]].map(([a, b]) => Math.hypot(...[0, 1, 2].map((k) => j[3 * a + k] - j[3 * b + k])));
  const low = pose(1), lifted = low.slice(); makeRoom(lifted, null, -1, 1, 0); const gap = (j) => Math.hypot(...[0, 1, 2].map((k) => j[3 * J.CHEST + k] - (j[3 * J.KNEEN + k] + j[3 * J.KNEET + k]) / 2)); assert.ok(gap(lifted) > gap(low) + 0.05, `${gap(low)} ${gap(lifted)}`); for (let k = 0; k < 3; k++) assert.ok(Math.abs(lifted[3 * J.HANDN + k] - low[3 * J.HANDN + k]) < 1e-9, 'the hand on the road'); arm(lifted).forEach((l, i) => assert.ok(Math.abs(l - arm(low)[i]) < 0.01, `his arm stays as long as it is ${l}`)); { const high = pose(1), a = 3 * J.HANDT; high[a] = -0.1; high[a + 1] = 0.5; high[a + 2] = 0.3; const go = (held) => { const j = high.slice(); makeRoom(j, null, -1, 1, 0, null, held); return Math.hypot(j[a] - high[a], j[a + 1] - high[a + 1], j[a + 2] - high[a + 2]); }; assert.ok(go(null) > 0.03 && go([0, 1]) < 1e-9, `the hand on the board ${go(null)} ${go([0, 1])}`); }
  const by = new Float64Array(51); let was = null; for (let f = 0; f <= 60; f++) { const raw = pose(f / 60), now = raw.slice(); makeRoom(now, null, -1, 1, 0, { by, k: f ? 0.21 : 1, turn: 0.4 }); if (was) for (let i = 0; i < 51; i++) assert.ok(Math.abs(now[i] - was[i]) < 0.055, `joint ${i} jumps ${now[i] - was[i]} at ${f}`); was = now; }
});

test('a crop top is cut unevenly, higher than any other top, and stays whole on every garment', () => {
  const hemOf = (top, o) => { const s = cutOutfit(top, 'long', 1, 0.034, 'medium', { ...FORM, ...o }), c = s.cloth, y = []; for (let i = 0; i < c.n; i++) if (s.spot[i] === SPOTS.indexOf('hem')) y.push(c.home[3 * i + 1]); return { s, low: Math.min(...y) }; };
  for (const top of ['hoodie', 'tee', 'shell', 'open']) for (const v of [null, 0, 1]) {
    const { s, low } = hemOf(top, { hem: 'raw', toplen: v }), c = s.cloth, N = c.n + s.rim.length / 2 + s.fine.length / 2; for (let f = 0; f < 6; f++) c.step(DT, { x: 18, y: 0, z: 6 }); assert.ok(c.X.every(Number.isFinite)); assert.ok(s.fine.length > 0 && s.fine.every((i) => i >= 0 && i < c.n) && s.faces.every((i) => i >= 0 && i < N), `${top} ${v}`);
    if (v !== 1) assert.ok(low > hemOf(top, { toplen: 0 }).low + 0.03, `${top} ${v}: ${low}`);
  }
  const { s } = hemOf('tee', { hem: 'raw' }), ends = new Map(); for (let q = 0; q < s.cloth.quads.length; q += 4) for (let k = 0; k < 4; k++) { const a = s.cloth.quads[q + k], b = s.cloth.quads[q + ((k + 1) & 3)], key = Math.min(a, b) * 1e5 + Math.max(a, b); ends.set(key, ends.has(key) ? null : a); } const y = [...ends.values()].filter((i) => i !== null && s.spot[i] === SPOTS.indexOf('hem')).map((i) => s.cloth.home[3 * i + 1]); assert.ok(y.length > 20 && Math.max(...y) - Math.min(...y) > 0.035, 'high here and low there');
  assert.equal(endsOf('tee', 'long', formOf({ hem: 'raw' })).toplen, 1); assert.equal(formOf({ hem: 'open' }).hem, 'open');
});
