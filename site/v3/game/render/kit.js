/* What only the player's own skater has (p.kit, chosen on the skater page): helmets and hats, a hood, sleeves, knee pads, and boards with a shape, trucks and wheels of their own.
   Part of entities.js, which passes in its tools; nothing is made until the first skater with a kit is drawn, so a page without one pays nothing.
   Lengths in metres of the figure as in rig.js. Drawing only. */
import { J } from './rig.js';
import { upAt } from './bent.js';

/* boards. along: from tail to nose, [x, half the width, height, how far up it tilts is what the heights say]; axle: where the trucks are drawn; wheel: [size, width, how far out]. The feet stand at ±0.26 and
   grabs take the deck at ±0.43 (GRABS in pose.js), whatever the board, so all are about as long. turns: tan of the front and the rear truck's angle on the board the simulation rides for it (PRESETS in skater/hardware.js) */
export const SHAPES = {
  plain: { along: [[-0.455, 0.045, 0.046], [-0.435, 0.085, 0.039], [-0.39, 0.112, 0.022], [-0.33, 0.118, 0], [0, 0.12, 0], [0.33, 0.118, 0], [0.39, 0.112, 0.022], [0.435, 0.085, 0.039], [0.455, 0.045, 0.046]], axle: 0.27, wheel: [0.09, 0.05, 0.11], turns: [1.19, 1.19] },
  kick: { along: [[-0.455, 0.05, 0.05], [-0.435, 0.088, 0.042], [-0.39, 0.112, 0.022], [-0.33, 0.115, 0], [-0.2, 0.118, 0], [0.1, 0.124, 0], [0.3, 0.112, 0], [0.4, 0.078, 0.004], [0.45, 0.03, 0.008]], axle: 0.25, wheel: [0.084, 0.055, 0.108], turns: [0.97, 0.97] },
  race: { along: [[-0.44, 0.07, 0.004], [-0.42, 0.094, 0.002], [-0.3, 0.104, 0], [-0.12, 0.1, -0.008], [0.12, 0.1, -0.008], [0.3, 0.106, 0], [0.4, 0.096, 0.004], [0.43, 0.075, 0.008], [0.445, 0.04, 0.012]], axle: 0.225, wheel: [0.088, 0.066, 0.098], turns: [1.43, 0.36] },
};
const GRIP = 0x20242c, CORE = 0x5b6472, EYES = 0x1a1512, SHADES = 0x0c0e12, VISOR = 0x10141c, THICK = 0.026;

/** A deck as one shape: across, it is flat; along, it follows `along`. gap: leave out what lies within this of the middle, for the grip: the wood shows there. */
function deckOf(THREE, along, gap = 0) {
  if (gap) { const near = along.reduce((n, p) => (Math.abs(p[0]) < Math.abs(n[0]) ? p : n)), q = Math.abs(near[0]) < 0.05 ? near : [0, 0.115, near[2]]; along = [...along.filter((p) => p[0] < -gap), [-gap, q[1], q[2]], [gap, q[1], q[2]], ...along.filter((p) => p[0] > gap)]; }
  const P = [], quad = (a, b, c, d) => P.push(...a, ...b, ...c, ...a, ...c, ...d), at = ([x, w, y], side, up) => [x, y + (up ? THICK / 2 : -THICK / 2), w * side];
  for (let i = 0; i + 1 < along.length; i++) {
    const p = along[i], q = along[i + 1]; if (gap && p[0] === -gap) continue;
    quad(at(p, -1, 1), at(p, 1, 1), at(q, 1, 1), at(q, -1, 1)); quad(at(p, -1, 0), at(q, -1, 0), at(q, 1, 0), at(p, 1, 0)); // top and bottom
    quad(at(p, 1, 1), at(p, 1, 0), at(q, 1, 0), at(q, 1, 1)); quad(at(p, -1, 1), at(q, -1, 1), at(q, -1, 0), at(p, -1, 0)); // rails
  }
  const a = along[0], b = along[along.length - 1]; quad(at(a, -1, 1), at(a, -1, 0), at(a, 1, 0), at(a, 1, 1)); quad(at(b, -1, 1), at(b, 1, 1), at(b, 1, 0), at(b, -1, 0));
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.computeVertexNormals(); return g;
}

/** The deck of an own board that isn't straight (bent.js): as many points along it as a bend needs. The kicks keep their height, the wood between them runs as he built it. */
function pointsOf(along) {
  const l = along.map(([x, w, y]) => [x, w, Math.abs(x) > 0.31 ? Math.max(0, y) : 0]), out = [];
  for (let i = 0; i + 1 < l.length; i++) { const p = l[i], q = l[i + 1], n = Math.ceil((q[0] - p[0]) / 0.03); for (let k = 0; k < n; k++) out.push(p.map((v, c) => v + (q[c] - v) * k / n)); } out.push(l.at(-1)); return out;
}
/** The same deck, longer or shorter in the middle only: nose and tail keep their shape. */
const stretched = (along, long) => { const d = (long - along[along.length - 1][0] + along[0][0]) / 2, E = 0.3; return along.map(([x, ...r]) => [Math.abs(x) >= E ? x + Math.sign(x) * d : (x * (E + d)) / E, ...r]); };

/** The color of a wheel that a road has sanded: up to a fifth of the way to dust. Its grain is too small to see from the street (render/sanded.js has it from near). */
const chalky = (hex, coarse) => { const k = 0.2 * (coarse || 0), one = (n, dust) => Math.round(((hex >> n) & 255) * (1 - k) + dust * k) << n; return one(16, 0xb4) | one(8, 0xaf) | one(0, 0xa6); };

export function createKit({ THREE, own, inst, soft, limbOf, bone, box, push, local }) {
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), s = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), flat = new THREE.Quaternion();
  const bends = []; let drawn = 0, M = null, mine = ''; const make = () => {
    const T = THREE, tri = (g) => own(g); M = {
      wheel: inst(tri(new T.CylinderGeometry(0.5, 0.5, 1, 20).rotateX(Math.PI / 2))), ball: inst(tri(new T.SphereGeometry(0.5, 16, 12))), box: inst(tri(new T.BoxGeometry(1, 1, 1))),
      shell: inst(tri(new T.SphereGeometry(0.5, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.6))), band: inst(tri(new T.CylinderGeometry(0.5, 0.5, 1, 20))),
      visor: inst(tri(new T.SphereGeometry(0.5, 14, 6, Math.PI * 0.6, Math.PI * 0.8, Math.PI * 0.36, Math.PI * 0.27))), chin: inst(tri(new T.TorusGeometry(0.4, 0.13, 8, 14, Math.PI * 1.1).rotateX(Math.PI / 2).rotateY(Math.PI * 0.55))),
      deck: {}, grip: {}, // and the figure itself, which on the skater page is seen from very near: the same shapes as everybody's, finer
      limbs: inst(limbOf(16), true), torso: inst(soft(0.5, 0.22, 10), true), hips: inst(soft(0.9, 0, 10), true), shoes: inst(soft(0.35, 0, 6), true), hands: inst(soft(0.35, 0, 6)), bare: inst(limbOf(16)) }; // hands, pads and bare arms are never under clothes
    for (const k of ['limbs', 'torso', 'hips', 'shoes', 'hands', 'bare', 'ball', 'shell']) M[k].name = k; M.head = M.ball; M.hat = M.shell; M.finger = M.box;
    for (const k in SHAPES) { const l = SHAPES[k].along; M.deck[k] = inst(tri(deckOf(T, l))); M.grip[k] = inst(tri(deckOf(T, l, 0.05))); }
  };
  /* a part on the head: `up` and `on` metres from its middle, along the spine and ahead */
  const on = (mesh, at, q, X, Y, K, up, ahead, w, h, d, hex, out = 0) => { a.copy(at).addScaledVector(Y, up * K).addScaledVector(X, ahead * K); if (out) a.addScaledVector(c.crossVectors(X, Y), out * K); local.compose(a, q, s.set(w * K, h * K, d * K)); push(mesh, null, local, hex); };

  return {
    /** The meshes a figure with a kit is drawn from, named as in entities.js. */
    shapes() { if (!M) make(); return M; },
    /** at: the middle of the head; q, X, Y: the way it looks and its up. */
    head(kit, at, q, X, Y, K, hat) {
      if (!M) make(); const put = (m, ...r) => on(m, at, q, X, Y, K, ...r), dark = 0x15171c, shades = kit.glasses === 'shades';
      if (kit.helmet !== 'full') { for (const z of [-0.043, 0.043]) if (shades) put(M.ball, 0.004, 0.092, 0.05, 0.056, 0.082, SHADES, z); else put(M.ball, 0.002, 0.106, 0.018, 0.034, 0.022, EYES, z); if (shades) put(M.box, 0.012, 0.03, 0.17, 0.014, 0.208, SHADES); }
      if (kit.helmet === 'none') { put(M.shell, 0.045, -0.022, 0.25, 0.25, 0.225, kit.hair); put(M.ball, -0.03, -0.055, 0.15, 0.2, 0.2, kit.hair); }
      else if (kit.helmet === 'beanie') { put(M.shell, 0.06, -0.012, 0.262, 0.27, 0.236, hat); put(M.band, 0.045, -0.012, 0.274, 0.055, 0.25, hat); put(M.ball, -0.04, -0.06, 0.13, 0.15, 0.19, kit.hair); }
      else if (kit.helmet === 'cap') { put(M.shell, 0.06, -0.012, 0.256, 0.21, 0.23, hat); put(M.box, 0.05, 0.155, 0.13, 0.014, 0.165, hat); put(M.ball, -0.03, -0.055, 0.14, 0.17, 0.2, kit.hair); }
      else if (kit.helmet === 'full') { put(M.ball, 0.012, -0.018, 0.325, 0.325, 0.285, hat); put(M.visor, 0.012, -0.012, 0.336, 0.325, 0.29, VISOR); put(M.chin, -0.085, 0.0, 0.31, 0.36, 0.27, hat); }
      else { put(M.shell, 0.032, -0.02, 0.29, 0.28, 0.255, hat); put(M.band, -0.004, -0.022, 0.284, 0.018, 0.25, dark); }
    },
    /** The back of the neck: a hood lying there, or the hump of race leathers. */
    top(kit, at, spine, out, fwd, K, hex) {
      if (!M) make(); const chest = at[J.CHEST];
      if (kit.top === 'hoodie') { a.copy(chest).addScaledVector(spine, 0.085 * K).addScaledVector(fwd, -0.085 * K); b.copy(a).addScaledVector(out, 0.1 * K); a.addScaledVector(out, -0.1 * K); bone(M.hands, a, b, 0.13 * K, 0.1 * K, hex, spine); }
      else if (kit.top === 'suit') { a.copy(chest).addScaledVector(spine, -0.1 * K).addScaledVector(fwd, -0.105 * K); b.copy(chest).addScaledVector(spine, 0.12 * K).addScaledVector(fwd, -0.075 * K); bone(M.hands, a, b, 0.09 * K, 0.17 * K, hex, out); bone(M.hands, a.addScaledVector(spine, 0.03 * K).addScaledVector(fwd, -0.012 * K), b.addScaledVector(fwd, -0.012 * K).addScaledVector(spine, -0.03 * K), 0.09 * K, 0.05 * K, 0xf2f2f2, out); }
      if (kit.top === 'tee') for (const [sh, elb] of [[J.SHN, J.ELBN], [J.SHT, J.ELBT]]) bone(M.limbs, at[sh], b.copy(at[sh]).lerp(at[elb], 0.62), 0.15 * K, 0.15 * K, hex);
    },
    /** Shorts reach below the knee; a pad sits in front of it. over: metres further out, over loose cloth. */
    leg(kit, hip, knee, ank, K, pants, shorts, over = 0) {
      if (!M) make(); if (shorts) bone(M.limbs, a.copy(knee).lerp(hip, 0.3), b.copy(knee).lerp(ank, 0.16), 0.17 * K, 0.17 * K, pants);
      if (kit.pads === null) return; c.copy(hip).add(ank).multiplyScalar(-0.5).add(knee); const l = c.length(); if (l < 0.01 * K) return; c.multiplyScalar(1 / l); // the way the knee points
      a.copy(knee).addScaledVector(c, (0.055 + over) * K); b.copy(a); a.addScaledVector(s.subVectors(hip, knee).normalize(), 0.07 * K); b.addScaledVector(s.subVectors(ank, knee).normalize(), 0.1 * K); bone(M.hands, a, b, 0.14 * K, 0.09 * K, kit.pads, c, 0);
    },
    /* the deck of a board that bends has a shape of its own for each rider: up to four in one picture, a fifth takes over the one that wasn't drawn the longest */
    bent(k, long, wood, sag, id) {
      let o = bends.find((q) => q.id === id); if (!o) { if (bends.length < 4) bends.push(o = { deck: inst(own(new THREE.BufferGeometry())), grip: inst(own(new THREE.BufferGeometry())) }); else o = bends.reduce((p, q) => (q.at < p.at ? q : p)); o.id = id; o.key = ''; } o.at = ++drawn;
      const key = `${k} ${long}`; if (o.key === key && o.wood === wood && Math.abs(o.sag - sag) < 2e-4) return o; if (o.key !== key) o.along = pointsOf(stretched(SHAPES[k].along, long));
      const l = o.along.map(([x, w, y]) => [x, w, y + upAt(wood, sag, x)]);
      for (const [m, gap] of [[o.deck, 0], [o.grip, 0.05]]) {
        const g = deckOf(THREE, l, gap), was = m.geometry.attributes.position; if (o.key !== key || !was) { m.geometry.dispose(); m.geometry.copy(g); } else for (const n of ['position', 'normal']) { m.geometry.attributes[n].array.set(g.attributes[n].array); m.geometry.attributes[n].needsUpdate = true; }
      }
      o.key = key; o.wood = wood; o.sag = sag; return o;
    },
    /* the deck from his own workshop: cut anew when its length or shape changed */
    cut(k, long) {
      if (!M.deck.own) { M.deck.own = inst(own(new THREE.BufferGeometry())); M.grip.own = inst(own(new THREE.BufferGeometry())); } const key = `${k} ${long}`; if (key === mine) return; mine = key;
      const l = stretched(SHAPES[k].along, long); for (const [m, gap] of [[M.deck.own, 0], [M.grip.own, 0.05]]) { m.geometry.dispose(); m.geometry.copy(deckOf(THREE, l, gap)); }
    },
    /** board: the deck. under: the same, level: what the wheels hang from. turned: how far an axle steers whose truck stands at 45 degrees. real: on the simulated board, where each steers by its own angle. */
    board(kit, board, under, turned, deck, real = false, rolls = null, wood = null, sag = 0, id = 'me') { // rolls: the wheels of his own board as they are now (wheelsNow in skater/player2.js); wood, sag: how his deck runs, and how far his feet press it down (bent.js)
      if (!M) make(); const k = SHAPES[kit.board] ? kit.board : 'plain', B = SHAPES[k], W = kit.built, [size, wide] = W ? W.wheel : B.wheel, L = B.along;
      /* one from the workshop is as long and wide as he made it, though never so short that his hands miss it in a grab */
      const d = W ? 'own' : k, wz = W ? W.wide / 2 / Math.max(...L.map((q) => q[1])) : 1;
      const long = W ? Math.min(1.07, Math.max(0.86, W.long)) : 0, soft = W && wood ? this.bent(k, long, wood, sag, id) : null; if (W && !soft) this.cut(k, long);
      push(soft ? soft.deck : M.deck[d], board, local.compose(a.set(0, 0, 0), flat, s.set(1, 1, wz)), deck); local.compose(a.set(0, 0.006, 0), flat, s.set(0.985, 1, 0.94 * wz)); push(soft ? soft.grip : M.grip[d], board, local, GRIP);
      for (const sx of [-1, 1]) {
        const T = W && (sx > 0 ? W.front : W.rear), x = sx * (T ? T.x : B.axle), out = T ? T.half : B.wheel[2], turns = Math.atan(Math.tan(turned) * (T ? T.steer : real ? B.turns[sx > 0 ? 0 : 1] : 1)), yaw = -sx * turns, sn = Math.sin(turns) * sx;
        box(M.box, board, x, -0.02, 0, 0.1, 0.014, 0.06, kit.trucks); box(M.box, under, x - 0.012 * sx, -0.036, 0, 0.045, 0.03, 0.04, kit.trucks); const at4 = sx > 0 ? 0 : 2, worn = W && rolls ? (2 * size - rolls.size[at4] - rolls.size[at4 + 1]) / 4 : 0; box(M.box, under, x, -0.052 - worn, 0, 0.03, 0.026, out * 2 - wide, kit.trucks, 0, yaw); // small wheels carry the axle lower
        for (const sz of [-1, 1]) { const z = sz * out, i = at4 + (sz > 0 ? 1 : 0), D = W && rolls ? rolls.size[i] : size, w = W && rolls ? rolls.wide[i] : wide, cored = W && rolls && rolls.core[i] > 0.9, inside = Math.min(D * 0.94, size * 0.46); box(M.wheel, under, x - sz * sn * out, -0.1 + D / 2, z, D, D, w, cored ? CORE : W && rolls ? chalky(kit.wheels, rolls.grit[i]) : kit.wheels, 0, yaw); if (!cored) box(M.wheel, under, x - sz * sn * out, -0.1 + D / 2, z, inside, inside, w + 0.006, CORE, 0, yaw); }
      }
    },
  };
}
