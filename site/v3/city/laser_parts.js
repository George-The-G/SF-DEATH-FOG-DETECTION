/* The file of a city measured by laser, read: the recipe of every building -> its parts -> the walls one bumps into. No DOM, no three.js, no drawing: laser.js draws them,
   and the server that checks runs on a level needs the same walls (server/relay/city.mjs). */
import { ROOT, corners, lowest } from '../game/world/build.js';

export const S = 0.5;                  // m: a recipe's grid
export const FLAT = 1, GABLE_U = 2, GABLE_V = 3, HIP = 4, SHED_U = 5, SHED_V = 6, ROUND = 7;
export const SOLID = 16, POWER = [2, 2.5, 3.2, 4.5, 7, 12]; // kinds from SOLID on: 16 + share (sixteenths) + 17 x roundness + 102 x profile, see solidOf()
const NO_GROUND = 6;                   // m a house goes down where the level has no ground
export const COLS = 9;                 // a part: x, z (scene metres), angle, width, depth, height to the eaves, rise of the roof above them, kind of roof, number of the building in its square

/** What the kind of a solid says (spikes/pointcloud/solids.py): the outline |x|^power + |z|^power = 1, full height inside `share` of it, `eaves` high at its rim. profile 0: straight from there, 1: like a dome, 2: a ring at full height round a middle at eaves height. */
export const solidOf = (kind) => { const k = kind - SOLID; return { share: (k % 17) / 16, power: POWER[Math.floor(k / 17) % 6], profile: Math.floor(k / 102) }; };

/// One square of recipes -> parts, and for each building its measured foot (true metres) and the spot that gives it its colour.
export function unpack(buf, count) {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength); let o = 0; const part = () => { const n = dv.getUint32(o, true); if (o + 4 + n > buf.length) throw new Error('laser city: cut short'); const a = buf.subarray(o + 4, o + 4 + n); o += 4 + n; return a; };
  const reader = (a) => { let i = 0; const v = () => { let r = 0, s = 0, b; do { b = a[i++]; r |= (b & 127) << s; s += 7; } while (b & 128); return r; }; return { v, z: () => { const n = v(); return n & 1 ? -(n + 1) / 2 : n / 2; }, b: () => a[i++], w: () => a[i++] | a[i++] << 8 }; };
  const head = reader(part()), ops = reader(part()), cuts = reader(part()), hh = part(), rise = reader(part()), nh = hh.length / 2, out = [], home = new Float32Array(count * 2), foot = new Float32Array(count), more = new Map(); let k = 0, px = 0, py = 0;
  if (o < buf.length) { const r = reader(part()), n = r.v(); let id = 0; for (let i = 0; i < n; i++) { id += r.v(); if (id >= count) throw new Error('laser city: broken solid'); if (!more.has(id)) more.set(id, []); more.get(id).push([r.z(), r.z(), r.v(), r.v(), r.b(), r.v(), r.v(), r.w()]); } }
  for (let id = 0; id < count; id++) {
    px += head.z(); py += head.z(); const a = head.b(), ang = a * Math.PI / 256, nu = head.v(), nv = head.v(), c = Math.cos(ang), s = Math.sin(ang); foot[id] = head.w() / 10; home[id * 2] = px / 4; home[id * 2 + 1] = -py / 4;
    const walk = (a0, a1, b0, b1, deep) => {
      const t = ops.b(); if (t === undefined || deep > 60) throw new Error('laser city: broken recipe');
      if (t === 8) { const p = a0 + cuts.v(); walk(a0, p, b0, b1, deep + 1); walk(p, a1, b0, b1, deep + 1); return; }
      if (t === 9) { const p = b0 + cuts.v(); walk(a0, a1, b0, p, deep + 1); walk(a0, a1, p, b1, deep + 1); return; }
      if (!t) return;
      const h = (hh[k] | hh[nh + k] << 8) / 10; k++; const r = t > 1 ? Math.max(rise.z() / 5, .5 - h) : 0, u = (a0 + a1) / 2 * S, v = (b0 + b1) / 2 * S, x = px / 4 + u * c - v * s, z = -(py / 4 + u * s + v * c), w = (a1 - a0) * S, d = (b1 - b0) * S;
      if (t !== ROUND) out.push(x, z, ang, w, d, h, r, t, id); else { if (h) out.push(x, z, ang, w, d, h, 0, FLAT, id); out.push(x, z, ang, w, d, h + r, 0, ROUND, id); }
    };
    walk(0, nu, 0, nv, 0);
    for (const [e, n, a1, b1, turn, lo, up, kind] of more.get(id) || []) out.push(px / 4 + e / 2, -(py / 4 + n / 2), turn * Math.PI / 64, a1, b1, lo / 2, up / 2, SOLID + kind, id);
  }
  return { parts: new Float32Array(out), home, foot };
}

/// How far each part of a square's houses goes down below its building's measured foot (m), so that its walls end in the ground on every side. Looked at every half meter, as the check of the build rules does (reachFaults): a bank can drop that much between two places farther apart. ground(x, z): the lowest ground drawn there.
export function rootsOf(P, foot, ground) {
  const out = new Float32Array(P.length / COLS);
  for (let k = 0, i = 0; k < P.length; k += COLS, i++) { const y = foot[P[k + 8]], low = lowest(ringOf(P, k), ground, 0.5); out[i] = low === low ? Math.max(ROOT, y - low + ROOT) : NO_GROUND; }
  return out;
}
/// The outline of the part at k.
export const ringOf = (P, k) => corners(P[k], P[k + 1], Math.cos(P[k + 2]), Math.sin(P[k + 2]), P[k + 3], P[k + 4]);

/// Parts -> the walls of game/world/walls.js: every part a turned box, its foot on the ground of the game.
export function wallsOf(squares) {
  let n = 0; for (const q of squares) n += q.parts.length / COLS; const W = { nb: n, np: 0, off: new Uint32Array(1), vx: new Float32Array(0), vz: new Float32Array(0), base: new Float32Array(n) }; for (const k of ['x', 'z', 'hw', 'hd', 'co', 'si', 'top']) W[k] = new Float32Array(n);
  let i = 0; for (const { parts: P } of squares) for (let k = 0; k < P.length; k += COLS, i++) { W.x[i] = P[k]; W.z[i] = P[k + 1]; W.co[i] = Math.cos(P[k + 2]); W.si[i] = Math.sin(P[k + 2]); const f = P[k + 7] >= SOLID && solidOf(P[k + 7]).power < 3 ? .43 : .5; /* a round one: the box that lies half inside, half outside */ W.hw[i] = P[k + 3] * f; W.hd[i] = P[k + 4] * f; W.top[i] = P[k + 5] + Math.max(0, P[k + 6]); }
  return W;
}

/// The unpacked file -> { squares, passages }. passages: numbers of the parts that stand across a street and must not block it (to_game.mjs finds them).
export function parse(buffer) {
  const dv = new DataView(buffer), u8 = new Uint8Array(buffer); if (dv.getUint32(0, true) !== 0x3154434c) throw new Error('laser city: not the right file');
  const n = dv.getUint32(4, true), np = dv.getUint32(8, true), squares = []; let o = 12 + n * 16; const passages = new Uint32Array(np); for (let i = 0; i < np; i++, o += 4) passages[i] = dv.getUint32(o, true);
  for (let i = 0; i < n; i++) { const p = 12 + i * 16, len = dv.getUint32(p + 12, true); if (o + len > u8.length) throw new Error('laser city: cut short'); squares.push({ x0: dv.getInt32(p, true), y0: dv.getInt32(p + 4, true), ...unpack(u8.subarray(o, o + len), dv.getUint32(p + 8, true)) }); o += len; }
  return { squares, passages };
}

/** The same file for a server, which has little memory: only the packed recipes are kept, and each square is unpacked when somebody comes near it. find: for createWorld(), see game/world/walls.js createNearWalls. */
export function nearParts(buffer) {
  const dv = new DataView(buffer), u8 = new Uint8Array(buffer); if (dv.getUint32(0, true) !== 0x3154434c) throw new Error('laser city: not the right file');
  const n = dv.getUint32(4, true), np = dv.getUint32(8, true), squares = [], passages = new Set(); let o = 12 + n * 16, first = 0, x0 = Infinity, z0 = Infinity; for (let i = 0; i < np; i++, o += 4) passages.add(dv.getUint32(o, true));
  const wide = (P, k) => (P[k + 3] + P[k + 4]) / 2 + .01; // no part reaches farther from its middle, however it is turned
  for (let i = 0; i < n; i++) {
    const p = 12 + i * 16, count = dv.getUint32(p + 8, true), len = dv.getUint32(p + 12, true); if (o + len > u8.length) throw new Error('laser city: cut short');
    const open = () => unpack(own, count).parts, own = u8.subarray(o, o + len), P = open(), q = { open, first, x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity }; o += len; first += P.length / COLS;
    for (let k = 0; k < P.length; k += COLS) { const r = wide(P, k); q.x0 = Math.min(q.x0, P[k] - r); q.x1 = Math.max(q.x1, P[k] + r); q.z0 = Math.min(q.z0, P[k + 1] - r); q.z1 = Math.max(q.z1, P[k + 1] + r); }
    if (q.x0 < x0 || q.z0 < z0) { const W = wallsOf([{ parts: P }]); for (let k = 0; k < W.nb; k++) { x0 = Math.min(x0, W.x[k] - (Math.abs(W.hw[k] * W.co[k]) + Math.abs(W.hd[k] * W.si[k]))); z0 = Math.min(z0, W.z[k] - (Math.abs(W.hw[k] * W.si[k]) + Math.abs(W.hd[k] * W.co[k]))); } } // to the last digit as createWalls() has it
    squares.push(q);
  }
  return { x0, z0, find(x0, x1, z0, z1) {
    const out = []; for (const q of squares) if (q.x0 <= x1 && q.x1 >= x0 && q.z0 <= z1 && q.z1 >= z0) {
      const P = q.open(); for (let k = 0, i = q.first; k < P.length; k += COLS, i++) { const r = wide(P, k); if (P[k] - r <= x1 && P[k] + r >= x0 && P[k + 1] - r <= z1 && P[k + 1] + r >= z0 && !passages.has(i)) out.push(...P.subarray(k, k + COLS)); }
    }
    return wallsOf([{ parts: Float32Array.from(out) }]);
  } };
}

const unzip = async (b) => new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
/// read(path) -> ArrayBuffer. Gives (file, bytes) -> the unpacked file, or throws when it is not that long.
export const fetcher = (read) => async (file, bytes) => { const b = await read(file), raw = new Uint8Array(b)[0] === 0x1f ? await unzip(b) : b; if (raw.byteLength !== bytes) throw new Error(`${file}: wrong size`); return raw; }; // a server may have unpacked it on the way
