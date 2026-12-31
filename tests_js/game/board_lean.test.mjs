/** The board is drawn leaning as the simulation leans it: straight, in a slide, in switch, on a ready-made and an own board. On a road that tilts to the side all four wheels and the shadows lie on it. Needs three.js (THREE_PATH or node_modules), skipped without it. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mount } from '../../site/v3/game/open/rides.js';
import { dress } from '../../site/v3/game/skater/player2.js';
import { gearOf, wearOf, builtOf } from '../../site/v3/game/open/gear.js';
import { freshBuild } from '../../site/v3/game/skater/workshop.js';
import { newThumb } from '../../site/v3/game/ui/hand.js';
import { createEntities } from '../../site/v3/game/render/entities.js';
import { createBody } from '../../site/v3/game/skater/player2.js';
import { VIEW_EX, setViewEx } from '../../site/v3/game/render/scale.js';

let THREE = null;
for (const p of [process.env.THREE_PATH, 'three'].filter(Boolean)) { try { THREE = await import(p); break; } catch { /* not installed */ } }
const skip = THREE ? false : 'three is not installed (set THREE_PATH to three.module.js)', DEG = 180 / Math.PI, across = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

/** Draws him every tick and reads the picture: how far the deck leans to the right of its nose, and how far the front and the rear wheels turn to the right, in degrees. */
function picture(kit) {
  const ents = createEntities({ THREE, scene: new THREE.Scene(), groundAt: () => 0 }), m = new THREE.Matrix4(), size = new THREE.Vector3();
  return (b) => {
    const p = dress(Object.assign({}, b.s, { id: 1, kit })); ents.begin(); ents.skater(p); ents.end(1 / 60);
    let deck = null; const wheels = [];
    for (const q of ents.group.children) if (q.isInstancedMesh && !q.material.transparent) for (let i = 0; i < q.count; i++) {
      q.getMatrixAt(i, m); q.geometry.computeBoundingBox(); q.geometry.boundingBox.getSize(size); const e = m.elements, l = [0, 4, 8].map((c, a) => Math.hypot(e[c], e[c + 1], e[c + 2]) * size.getComponent(a));
      if (l[0] > 0.75 && l[2] > 0.2 && l[2] < 0.6 * l[0] && l[1] < 0.4 * l[0]) deck = [...e];
      if (Math.abs(l[0] - l[1]) < 1e-3 && l[0] > 0.06 && l[0] < 0.2 && l[2] > 0.03 && l[2] < 0.12 && e[13] < 0.2) wheels.push([...e]);
    }
    assert.equal(wheels.length, 4); const nose = Math.atan2(deck[2], deck[0]), ahead = (w) => (w[12] - deck[12]) * deck[0] + (w[14] - deck[14]) * deck[2], turn = (front) => { const w = wheels.filter((o) => ahead(o) > 0 === front); return w.reduce((n, o) => n + across(Math.atan2(o[2], o[0]), nose), 0) / w.length * DEG; };
    const up = (e) => new THREE.Vector3(e[4], e[5], e[6]).normalize(), road = up(wheels[0]), side = new THREE.Vector3(deck[0], deck[1], deck[2]).normalize().cross(road).normalize(); // on a hill the road under a board turned sideways leans too: the deck counts against its own wheels
    return { lean: Math.asin(up(deck).dot(side)) * DEG, front: turn(true), rear: turn(false), flat: Math.max(...wheels.map((w) => up(w).angleTo(road))) * DEG };
  };
}
const own = { build: freshBuild('single'), lb: 180 }, kit = (board, built) => ({ ...wearOf(gearOf({})).kit, board, ...(built ? { built } : {}) });
const BOARDS = { cruiser: [{ preset: 'cruiser' }, kit('plain')], freeride: [{ preset: 'freeride' }, kit('kick')], race: [{ preset: 'ryan_zm1' }, kit('race')], own: [own, kit('kick', builtOf(own.build, own.lb))] };

function follow(name, b, draw, n, input) {
  let most = 0, wide = 0;
  for (let k = 0; k < n; k++) {
    b.step(input(k, b), {}, () => {}); const o = draw(b), bs = b.sim.s, say = `${name}, tick ${k}: ${JSON.stringify(o)}, simulation ${(bs.tilt * DEG).toFixed(2)}`; most = Math.max(most, Math.abs(bs.tilt * DEG)); wide = Math.max(wide, Math.abs(bs.slide * DEG));
    // the deck is drawn stiff, at the mean of its two ends; twisted under the feet each axle steers by up to 2 degrees more or less than that
    assert.ok(Math.abs(o.lean - bs.tilt * DEG) < 0.1, say); assert.ok(o.flat < 0.1, `the wheels stay on the road. ${say}`);
    assert.ok(Math.abs(o.front - bs.deltaF * DEG) < 2 && Math.abs(o.rear - bs.deltaR * DEG) < 2, `wheels ${(bs.deltaF * DEG).toFixed(2)} ${(bs.deltaR * DEG).toFixed(2)}. ${say}`);
  }
  return { most, wide };
}
const weave = (k) => ({ steer: Math.round(90 * Math.sin(k / 17)), thr: 0, btn: 0 });

for (const [name, [setup, k]] of Object.entries(BOARDS)) test(`${name}: deck and wheels are drawn as the simulation has them`, { skip }, () => {
  assert.ok(follow(`${name}, carving`, mount(setup, 0.03, 4), picture(k), 150, weave).most > 4);
  const b = mount(setup, 0.03, 8); b.sim.s.psi += Math.PI; b.sim.s.fakie = true; follow(`${name}, switch`, b, picture(k), 150, weave); assert.ok(b.sim.s.fakie);
  const th = newThumb(); th.stance = 1; th.size(390, 844, 590, 1); th.down(1, 195, 690, 0);
  const slid = follow(`${name}, slide`, mount(setup, 0.06, 14), picture(k), 130, (i, c) => { const t = (i + 1) * 1000 / 60, f = Math.min(1, Math.max(0, (t - 400) / 90)), out = t < 1500 ? f : f * Math.max(0, 1 - (t - 1500) / 200); th.feel(false, c.s.on); th.move(1, 195 + 105 * out - 20 * Math.min(1, t / 200) * (1 - f), 690, t); const o = th.read(t); return { steer: o.steer, thr: o.thr, btn: o.btn, intent: th.intent(t, c.sim.s.speed) }; });
  assert.ok(slid.wide > 40 && slid.most > 8, JSON.stringify(slid));
});

/** A plane that rises by gx a metre to the east and gz to the south. */
const tilted = (gx, gz) => { const ny = 1 / Math.hypot(1, gx, gz); return { minute: 0, surface: (x, z, a, b, o) => Object.assign(o, { y: x * gx + z * gz, nx: -gx * ny, ny, nz: -gz * ny, onRoad: true, edge: 0, node: -1, wet: 0 }), collide: (x, z, r, o) => Object.assign(o, { x, z, nx: 0, nz: 0, hits: 0, wedged: false }), nearestRoad: (x) => ({ x, z: 0, tx: 1, tz: 0, edge: 0 }) }; };
test('on a road that tilts to the side the wheels and the shadows lie on it, both ways, riding, sliding and in switch, also where the ground is drawn steeper', { skip }, () => {
  const was = VIEW_EX, m = new THREE.Matrix4(), size = new THREE.Vector3();
  try {
    for (const ex of [1, 1.5]) for (const gz of [0.1, -0.1]) for (const how of ['ride', 'switch', 'slide']) {
      setViewEx(ex); const gx = -0.05, w = tilted(gx, gz), b = createBody(w, 'skater'), say = `${how}, tilt ${gz}, drawn x${ex}`; b.place(0, 0, 0, 9); if (how === 'switch') { b.sim.s.psi += Math.PI; b.sim.s.fakie = true; }
      const at = (x, z, y) => w.surface(x, z, 0, 0, at.o, y).y; at.o = {}; const ents = createEntities({ THREE, scene: new THREE.Scene(), groundAt: at }), n = new THREE.Vector3(-gx * ex, 1, -gz * ex).normalize(); let p;
      for (let k = 0; k < 60; k++) { b.step({ steer: 0, thr: 0, btn: 0 }, {}, () => {}); p = dress(Object.assign({}, b.s, { id: 1, kit: kit('kick') })); if (how === 'slide') { p.yaw = p.h + 1.2; p.slide = 1.2; } ents.begin(); ents.skater(p); ents.end(1 / 60); }
      const up = (e) => new THREE.Vector3(e[4], e[5], e[6]).normalize(), over = (e) => (e[13] - ex * (e[12] * gx + e[14] * gz)) * n.y; let wheels = 0, shadows = 0;
      for (const q of ents.group.children) if (q.isInstancedMesh) for (let i = 0; i < q.count; i++) {
        q.getMatrixAt(i, m); q.geometry.computeBoundingBox(); q.geometry.boundingBox.getSize(size); const e = [...m.elements], l = [0, 4, 8].map((c, a) => Math.hypot(e[c], e[c + 1], e[c + 2]) * size.getComponent(a));
        if (!q.material.transparent && Math.abs(l[0] - l[1]) < 1e-3 && l[0] > 0.08 && l[0] < 0.2 && l[2] > 0.03 && l[2] < 0.12) { wheels++; assert.ok(up(e).angleTo(n) * DEG < 0.5, `wheel ${up(e).angleTo(n) * DEG} degrees off the road. ${say}`); assert.ok(Math.abs(over(e) - l[0] / 2) < 0.006, `wheel ${over(e) - l[0] / 2} m off the road. ${say}`); }
        if (q.material.transparent && l[1] < 1e-6 && l[0] > 0.9) { shadows++; assert.ok(up(e).angleTo(n) * DEG < 0.1 && over(e) > 0.02 && over(e) < 0.06, `shadow ${over(e)} m over the road, ${up(e).angleTo(n) * DEG} degrees off it. ${say}`); }
      }
      assert.equal(wheels, 4, say); assert.equal(shadows, 2, say);
    }
  } finally { setViewEx(was); }
});

test('a crowd skater, whose row says nothing of the road, stands on it as it is', { skip }, () => {
  const was = VIEW_EX, m = new THREE.Matrix4(), size = new THREE.Vector3();
  try {
    for (const ex of [1, 1.5]) for (const h of [0, 1, 2.5, -2]) for (const slide of [0, 1.1]) {
      setViewEx(ex); const gx = -0.12, gz = 0.09, w = tilted(gx, gz), say = `heading ${h}, slide ${slide}, drawn x${ex}`, n = new THREE.Vector3(-gx * ex, 1, -gz * ex).normalize(); let asked = 0;
      const at = (x, z, y) => { asked++; return w.surface(x, z, 0, 0, at.o, y).y; }; at.o = {}; const ents = createEntities({ THREE, scene: new THREE.Scene(), groundAt: at });
      ents.begin(); ents.skater({ id: 8200, npc: 1, x: 3, y: 3 * gx, z: 0, h, yaw: h + slide, slide, rawSlide: true, speed: 6, vx: 6, vz: 0, air: 0, lean: 0, pitch: 0, state: 0, kick: 0, tuck: 0 }); ents.end(1 / 60); let wheels = 0; assert.ok(asked <= 1 || slide, `the ground is asked once a skater, not ${asked} times`);
      for (const q of ents.group.children) if (q.isInstancedMesh && !q.material.transparent) for (let i = 0; i < q.count; i++) {
        q.getMatrixAt(i, m); q.geometry.computeBoundingBox(); q.geometry.boundingBox.getSize(size); const e = m.elements, l = [0, 4, 8].map((c, a) => Math.hypot(e[c], e[c + 1], e[c + 2]) * size.getComponent(a));
        if (!(Math.abs(l[0] - l[1]) < 1e-3 && l[0] > 0.08 && l[0] < 0.11 && l[2] > 0.03 && l[2] < 0.12)) continue; wheels++; const up = new THREE.Vector3(e[4], e[5], e[6]).normalize();
        assert.ok(up.angleTo(n) * DEG < 0.5, `${up.angleTo(n) * DEG} degrees off the road. ${say}`);
      }
      assert.equal(wheels, 4, say);
    }
  } finally { setViewEx(was); }
});

test('a crowd skater stepping on or off on a slope never turns his board over in one picture', { skip }, () => {
  const was = VIEW_EX, m = new THREE.Matrix4(), size = new THREE.Vector3(), at0 = new THREE.Vector3(), scale = new THREE.Vector3(), q = new THREE.Quaternion(); setViewEx(1);
  try {
    for (const on of [true, false]) for (let h = 0; h < 36; h += 3) for (const stance of [1, -1]) for (let id = 8200; id < 8206; id++) { // who he is decides how he holds it
      const w = tilted(-0.2, 0), at = (x, z, y) => w.surface(x, z, 0, 0, at.o, y).y; at.o = {}; const ents = createEntities({ THREE, scene: new THREE.Scene(), groundAt: at, morePoses: true }), H = h * Math.PI / 18; let last = null, x = 0;
      for (let f = 0; f < 150; f++) {
        const foot = on === f < 60, speed = foot || !on ? 0 : Math.min(4, Math.max(0, f - 110) / 15);
        ents.begin(); ents.skater({ id, npc: 1, x, y: -0.2 * x, z: 0, h: H, yaw: H, slide: 0, speed, vx: 0, vz: 0, air: 0, lean: 0, pitch: 0, state: speed > 0.1 ? 0 : 3, kick: 0, tuck: 0, low: 0.2, stance, move: foot ? 'wait' : undefined }); ents.end(1 / 60); let decks = 0;
        for (const o of ents.group.children) if (o.isInstancedMesh && !o.material.transparent) for (let i = 0; i < o.count; i++) {
          o.getMatrixAt(i, m); o.geometry.computeBoundingBox(); o.geometry.boundingBox.getSize(size); m.decompose(at0, q, scale); size.multiply(scale); if (!(size.x > 0.69 && size.x < 0.72 && size.z > 0.23 && size.z < 0.26 && size.y < 0.05)) continue; decks++;
          if (last && f > 5) assert.ok(q.angleTo(last) * DEG < 25, `the board turned ${q.angleTo(last) * DEG} degrees in picture ${f}, stepping ${on ? 'on' : 'off'}, heading ${h * 10}, stance ${stance}`); last = q.clone();
        }
        assert.equal(decks, 1);
      }
    }
  } finally { setViewEx(was); }
});
