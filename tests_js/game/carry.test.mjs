/** The board popped up into his hand and held under his arm (site/v3/game/render/carry.js), for every size of board and body. The drawn part needs three.js, as render_entities.test.mjs does. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { sizeOf, pressed, onEnd } from '../../site/v3/game/render/carry.js';
import { createBody, dress } from '../../site/v3/game/skater/player2.js';
import { AFOOT } from '../../site/v3/game/skater/rider.js';
import { gearOf, wearOf, styleOf, builtOf, DRAWN_AS } from '../../site/v3/game/open/gear.js';
import { freshBuild } from '../../site/v3/game/skater/workshop.js';
import { SKATER_SCALE as S } from '../../site/v3/game/render/scale.js';
import { J, BONE } from '../../site/v3/game/render/rig.js';
import { strain } from '../../site/v3/game/render/human.js';

let THREE = null; for (const p of [process.env.THREE_PATH, 'three'].filter(Boolean)) try { THREE = await import(p); break; } catch { /* not installed */ }
const skip = THREE ? false : 'three is not installed (set THREE_PATH to three.module.js)';
const flat = { surface: (x, z, hx, hz, o) => Object.assign(o, { y: 0, nx: 0, ny: 1, nz: 0, onRoad: true, edge: 0, s: x, lat: z, halfW: 500, tx: 1, tz: 0, node: -1 }), collide: (x, z, r, o) => Object.assign(o, { x, z, nx: 0, nz: 0, hits: 0, wedged: false }), nearestRoad: (x) => ({ x, z: 0, tx: 1, tz: 0 }) };

test('pressed down, the end of any board touches the road and does not go into it, and the foot stays on it', () => {
  for (const board of ['plain', 'kick', 'race']) for (const end of [1, -1]) { const B = sizeOf({ board }, end); let last = 0;
    for (let q = 0; q <= 1.001; q += 0.05) { const p = pressed(B, q, [1, 0, 0], [0, 0, 0]), low = p.at[1] / S - p.x[1] * B.tip + p.y[1] * B.tipUp; assert.ok(low > -0.002, `${board} ${end}: ${low}`); if (q >= 1) assert.ok(low < 0.002); assert.ok(p.x[1] >= last - 1e-9); last = p.x[1]; const f = onEnd(B, q); assert.ok(f[1] > 0 && f[1] < 0.17 && f[0] < -0.3); } }
});

/* steps off, walks, runs and steps on again; each(q, body, tick) sees what was drawn */
function ride({ v = 0, stance = 1, fakie = false, tall = 1, deck = null, each }) {
  const ents = THREE && createEntitiesOf(), b = createBody(flat, 'skater'), look = gearOf({}), wear = wearOf(look), p = {}; b.place(0, 0, 0, v); if (fakie) for (const s of [b.rider.s, b.sim.s]) { s.fakie = true; s.psi = Math.PI; } wear.tall = tall;
  if (deck) { const q = freshBuild(deck[0]); q.width = deck[1]; q.length = deck[2]; wear.kit.board = DRAWN_AS[deck[0]]; wear.kit.built = builtOf(q, 160); }
  for (let t = 0; t < 300; t++) { b.s.stance = stance; b.step({ steer: 0, thr: t < 90 || t > 230 ? 0 : t < 150 ? 60 : 127, btn: t === 30 || t === 230 ? AFOOT : 0 }, {}, () => {}); const { ownBody, ownStyle, ownFree, ownDeck, ownBio } = p; Object.assign(p, b.s, { ownBody, ownStyle, ownFree, ownDeck, ownBio, id: 'me' }); dress(p, STYLE); Object.assign(p, wear); ents.begin(); ents.skater(p); ents.end(1 / 60); each(ents.inspect('me'), p, t, wear.kit); }
}
const STYLE = styleOf(gearOf({})), { createEntities } = await import('../../site/v3/game/render/entities.js'), createEntitiesOf = () => createEntities({ THREE, scene: new THREE.Scene(), groundAt: () => 0 });

const CASES = [{}, { v: 3 }, { v: 5, stance: -1 }, { v: 5.5 }, { v: 2, fakie: true }, { v: 2, fakie: true, stance: -1 }, { tall: 0.83, deck: ['none', 10.5, 40] }, { tall: 1.11, deck: ['single', 7.5, 28] }, { v: 2, tall: 1.11, deck: ['double', 10.5, 40] }];
for (const c of CASES) test(`off the board and on again: held under the arm, nothing jumps, nothing breaks: ${JSON.stringify(c)}`, { skip }, () => {
  let was = null, top = 0; const deep = [], leg = []; const K = S * (c.tall || 1), right = (c.stance || 1) * (c.fakie ? 1 : -1), L = c.fakie ? 0 : 1; // the hand: goofy the left one, the other for regular and for riding switch
  ride({ ...c, each(q, p, t, kit) {
    const v = (i) => [q.world[i * 3], q.world[i * 3 + 1], q.world[i * 3 + 2]], e = q.boardAt.elements, at = [e[12], e[13], e[14]], len = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    if (t > 30) for (const s of [0, 1]) { assert.ok(Math.abs(len(v(J.SHN + s), v(J.ELBN + s)) / K - BONE.upper) < 0.012, `upper arm at ${t}`); assert.ok(Math.abs(len(v(J.ELBN + s), v(J.HANDN + s)) / K - BONE.fore) < 0.012, `forearm at ${t}`); }
    if (was && t > 31 && t < 280) { const d = Math.hypot(at[0] - was.at[0] - (p.x - was.x), at[1] - was.at[1], at[2] - was.at[2] - (p.z - was.z)); assert.ok(d < 0.17, `the board jumped ${d} at ${t}`); for (const n of [J.HEAD, J.HANDN, J.HANDT]) { const w = v(n), o = was.v(n), m = Math.hypot(w[0] - o[0] - (p.x - was.x), w[1] - o[1], w[2] - o[2]); assert.ok(m < 0.13, `joint ${n} jumped ${m} at ${t}`); } } was = { at, x: p.x, z: p.z, v };
    if (t > 32 && t < 229) { const B = sizeOf(kit, c.fakie ? -1 : 1), end = c.fakie ? -1 : 1, side = Math.abs(e[9]) * B.half, tip = at[1] + Math.min(-e[1] * end * B.tip + e[5] * B.tipUp - side * 0.4, -e[1] * end * (B.tip - 0.05) + e[5] * B.tipUp * 0.6 - side * 0.9); assert.ok(tip > -0.015 * S, `the end of the board is ${tip} in the road at ${t}`); }
    if (t > 31 && t < 290) { // his arm beside the board, never in it: the skin of it against the box of the deck, along each bone and as far as the finger tips
      const B = sizeOf(kit, 1), into = (a, b, r, k0 = 0, k1 = 1) => { let d = 0; for (let k = k0; k <= k1; k += 0.05) { const g = a.map((q, i) => q + (b[i] - q) * k - at[i]), l = [0, 4, 8].map((o) => (g[0] * e[o] + g[1] * e[o + 1] + g[2] * e[o + 2]) / S); d = Math.max(d, Math.min(B.tip * S - Math.abs(l[0]), B.half * S - Math.abs(l[2]), r * K + 0.013 * S - Math.abs(l[1]))); } return d; };
      if (t < 110 && Math.max(into(v(J.HIPN + L), v(J.KNEEN + L), 0.09), into(v(J.KNEEN + L), v(J.ANKN + L), 0.055)) > 0.02) leg.push(t);
      if (Math.max(into(v(J.SHN + L), v(J.ELBN + L), 0.05), into(v(J.ELBN + L), v(J.HANDN + L), 0.045), into(v(J.ELBN + L), v(J.HANDN + L), 0.03, 1.05, 1.4)) > 0.02) deep.push(t);
    }
    top = Math.max(top, e[1] * (c.fakie ? -1 : 1) / S);
    if (t > 125 && t < 230) { // tucked
      const B = sizeOf(kit, c.fakie ? -1 : 1), hand = v(J.HANDN + L), elbow = v(J.ELBN + L), hips = v(J.HIPS), side = (a) => (a[2] - hips[2]) * right / K; // he walks along x
      assert.ok(side(at) > 0.17 && side(at) < 0.29, `the board is ${side(at)} from his middle`); assert.ok(side(elbow) > side(at) + 0.03, 'his arm is outside of it'); assert.ok(side(hand) > side(at), 'and his hand');
      const low = at[1] - B.half * S; assert.ok(Math.abs(hand[1] - low) < 0.09 * S, `the hand is ${hand[1] - low} from its lower edge`); assert.ok(e[6] * right < -0.7 * S, 'the grip faces him'); assert.ok(Math.abs(e[0]) > 0.85 * S, 'it lies along his way'); for (const n of [J.KNEEN, J.KNEET]) assert.ok(v(n)[1] < low + 0.12, 'clear of his knees');
      const bad = strain(q.world, c.stance || 1); for (const k in bad) if (k.startsWith('arm')) assert.ok(bad[k] < 12, `${k} ${bad[k]} at ${t}`);
    }
  } });
  assert.ok(deep.length <= (c.tall < 1 ? 11 : 2), `his arm is in the board at ${deep}`); // the shortest with the longest and widest board has no room for it beside his upper arm
  assert.ok(leg.length <= 2, `his leg is in the board at ${leg}`);
  assert.ok(top > 0.9, `it stood up on the way: ${top}`);
});
