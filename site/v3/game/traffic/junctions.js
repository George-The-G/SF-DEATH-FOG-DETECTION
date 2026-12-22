/* Who may enter a junction box, and when: signals, skaters standing in the way, and cars whose paths cross. No DOM, no three.js. */
import { sin, cos } from '../core/dmath.js';
import { rng } from '../core/rng.js';
import { STREAM, NET } from '../core/const.js';

const GREEN = 170, YELLOW = 30, CLEAR = 20, HALF = GREEN + YELLOW + CLEAR; // tenths of a second
const SPOT = 40, BODY = 0.8; // how far from its node a blocker can be, and the room a car leaves round them, in metres
export const LIGHT = { GREEN: 0, YELLOW: 1, RED: 2 };
export const CREW_ID = 2e6, CREW = 16; // skaters a player brings along (npc/pack.js) are CREW_ID + CREW * player + k, k under CREW
export const FREE = 0, OCCUPIED = 1, BLOCKED = 2;

export function createJunctions(net, seed) {
  const nNodes = net.boxOf.length, offset = new Uint16Array(nNodes), level = new Uint8Array(nNodes); // per box
  for (let n = 0; n < nNodes; n++) offset[n] = rng(seed, STREAM.SIGNALS, n).int(2 * HALF);
  let people = []; // { who, node, mode, x, z } in the order they arrived
  const cars = []; for (let n = 0; n < nNodes; n++) cars.push(null); // per box: the cars let in and not yet clear

  const relevel = (node) => { const b = net.boxOf[node]; let l = FREE; for (const p of people) if (net.boxOf[p.node] === b && p.mode > l) l = p.mode; level[b] = l; };
  const valid = (n) => Number.isInteger(n) && n >= 0 && n < nNodes;
  const J = {
    level,
    /// Light for a street arriving at a box: phase 2 or 3, at a 10 Hz step.
    light(box, phase, step) { let t = (step + offset[box] + (phase === 3 ? HALF : 0)) % (2 * HALF); return t < GREEN ? LIGHT.GREEN : t < GREEN + YELLOW ? LIGHT.YELLOW : LIGHT.RED; },
    /// Someone is in junction `node`. A person is in one junction at a time, so this also takes them out of the last one.
    /// x, z = where a blocker stands, the middle of the junction if not said.
    occupy(who, node, blocking = false, x = NaN, z = NaN) {
      if (!valid(node) || !Number.isFinite(who)) return; let p = people.find((q) => q.who === who);
      if (!p) { p = { who, node, mode: OCCUPIED, x: 0, z: 0 }; people.push(p); }
      const nx = net.graph.nodeX[node], nz = net.graph.nodeZ[node], near = Math.abs(x - nx) < SPOT && Math.abs(z - nz) < SPOT; p.x = near ? x : nx; p.z = near ? z : nz;
      const old = p.node; p.node = node; p.mode = blocking ? BLOCKED : OCCUPIED; if (old !== node) relevel(old); relevel(node);
    },
    /// They left. With a node, only if they are still counted there, so a late message cannot undo a newer one.
    vacate(who, node = -1) { const i = people.findIndex((q) => q.who === who); if (i < 0 || (node >= 0 && people[i].node !== node)) return; const old = people[i].node; people.splice(i, 1); relevel(old); },
    event(e) {
      const p = e.payload || {}, who = e.from; // the sender as the relay stamped it, so nobody can move someone else
      const k = p.player - CREW_ID - CREW * who, one = Number.isInteger(k) && k >= 0 && k < CREW ? p.player : who; // or one of the sender's own crew, who come and go but never block
      if (e.type === NET.OCCUPY) J.occupy(one, p.node); else if (e.type === NET.BLOCK_ON) J.occupy(who, p.node, true, p.x, p.z); else if (e.type === NET.VACATE) J.vacate(one, p.node ?? -1);
      else if (e.type === NET.BLOCK_OFF) { const q = people.find((k) => k.who === who); if (q && (p.node === undefined || q.node === p.node)) { q.mode = OCCUPIED; relevel(q.node); } }
    },
    /// Would a car of this half length and half width, following a curve through the box, touch someone blocking there?
    touches(box, c, hl, hw) {
      for (const p of people) if (p.mode === BLOCKED && net.boxOf[p.node] === box) for (let i = 0; i <= c.n; i++) { const dx = p.x - c.x[i], dz = p.z - c.z[i], cs = cos(c.h[i]), sn = sin(c.h[i]); if (Math.abs(dx * cs + dz * sn) < hl + BODY && Math.abs(dz * cs - dx * sn) < hw + BODY) return true; }
      return false;
    },
    in: (box) => cars[box] || (cars[box] = []),
    peek: (box) => cars[box],
    remove(box, car) { const l = cars[box]; for (let i = 0; i < l.length; i++) if (l[i].car === car) { l.splice(i, 1); return; } },
    people: () => people,
    save: () => people.map((p) => [p.who, p.node, p.mode, p.x, p.z]).flat(),
    load(a) { people = []; level.fill(0); for (let i = 0; i < a.length; i += 5) people.push({ who: a[i], node: a[i + 1], mode: a[i + 2], x: a[i + 3], z: a[i + 4] }); for (const p of people) relevel(p.node); for (let n = 0; n < nNodes; n++) cars[n] = null; },
  };
  return J;
}
