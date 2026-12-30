/* Speed humps, cushions and tables on the city's streets: what they are shaped like and how high the street is on them. One shape for riding (world.surface) and drawing (render/humps.js). No DOM, no three.js, deterministic.
   Where they are comes from tools/game/humps.py: the city's list says on which block, of which kind and how many; the laser survey shows the spot. They are kept by place, not by street number, so a new build of the streets needs no new file:
   each goes square across the street it lies on, from gutter to gutter of the street as it is here.
     hump     a round rise as long as a car, across the whole street
     cushion  the same rise in pieces with gaps between them, as wide apart as the wheels of a fire engine. Between the pieces one stays on the street
     table    a flat top with a ramp on each side
   Nobody is thrown by a rule: the street has a bump there, and what it does to a rider is his own physics (skater/rider.js, sim/body.js).
   world.humps exists only where createHumps() was called; call it before createParking(), so that parked cars stand on them. */
export const HUMP = 0, CUSHION = 1, TABLE = 2;
export const HUMPS_ID = '-humps';                       // in a level's worldId: the same ride goes another way there
export const GUTTER = 0.3, GAP = 0.5, SIDE = 0.3, RAMP = 1.8, MIDDLE = 1.9; // m: it runs out to nothing over this much at the kerb; free street between two pieces of a cushion, and how long their sloping sides are; a table's ramp; how wide a cushion's inner pieces are
const TOE = 1.1765;                                     // how much longer the soft ends make it
const CELL = 32, ON = 8, LEVEL = 2, OFF = 1;            // m: look-up squares; how far beside our street's middle one may be listed; how far above or below it still counts; free street kept up to a junction

/** "SFHU", u32 how many; then of each i32 x, i32 z (cm), u8 kind, u8 pieces of a cushion, u8 length (dm), u8 height (mm / 2). Written by tools/game/humps.py. -> [{ x, z, kind, parts, len, h }] */
export function parseHumps(buffer) {
  const v = new DataView(buffer); if (buffer.byteLength < 8 || v.getUint32(0, true) !== 0x55484653) throw new Error('bad humps file');
  const n = v.getUint32(4, true), out = []; if (buffer.byteLength < 8 + n * 12) throw new Error('humps file cut short');
  for (let i = 0, p = 8; i < n; i++, p += 12) out.push({ x: v.getInt32(p, true) / 100, z: v.getInt32(p + 4, true) / 100, kind: v.getUint8(p + 8), parts: v.getUint8(p + 9), len: v.getUint8(p + 10) / 10, h: v.getUint8(p + 11) / 500 });
  return out;
}

/** The same from a level's humps.json (tools/tracks/road_humps.py): { v: 1, id, humps: [[x cm, z cm, kind, pieces, length dm, height mm, 1 if only the map has it]] }. */
export function levelHumps(o) {
  if (o.v !== 1) throw new Error(`humps.json version ${o.v}`);
  return o.humps.map(([x, z, kind, parts, len, h]) => ({ x: x / 100, z: z / 100, kind, parts, len: len / 10, h: h / 1000 }));
}

// @sec: shape
const ease = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t)), steep = (t) => (t <= 0 || t >= 1 ? 0 : 6 * t * (1 - t));
/** How much of its height it has, a metres along the street from its middle: [0 to 1, that per metre]. */
export function along(q, a, out) {
  const l = q.len / 2, d = Math.abs(a), way = a < 0 ? 1 : -1; if (d >= l) { out[0] = out[1] = 0; return out; }
  if (q.kind === TABLE) { const r = Math.min(RAMP, l), t = (l - d) / r; out[0] = ease(t); out[1] = way * steep(t) / r; return out; }
  const top = l / TOE; if (d < 0.85 * top) { out[0] = 1 - (d * d) / (top * top); out[1] = -2 * a / (top * top); } else { const k = 0.2775 / (0.3265 * 0.3265 * top * top); out[0] = k * (l - d) * (l - d); out[1] = way * 2 * k * (l - d); } return out; // as the survey shows them: a parabola with soft ends
}
/** Where the pieces of one that is hw to each side begin and end, m right of the middle: [[from, to]]. An odd number has one in the middle, the outer ones go to the gutter. */
export function pieces(q, hw) {
  if (q.kind !== CUSHION || q.parts < 2) return [[-hw, hw]];
  const w = Math.min(MIDDLE, (2 * hw - (q.parts - 1) * GAP) / q.parts), step = w + GAP, first = -(q.parts - 2) * step / 2, out = []; let from = -hw;
  for (let i = 0; i < q.parts - 1; i++) { const mid = first + i * step; out.push([from, mid - GAP / 2]); from = mid + GAP / 2; } out.push([from, hw]); return out;
}
/** The same across: b metres right of the middle. */
export function across(q, b, out) {
  out[0] = out[1] = 0; for (let i = 0; i < q.cut.length; i++) {
    const [l, r] = q.cut[i]; if (b <= l || b >= r) continue; const sl = i ? SIDE : GUTTER, sr = i < q.cut.length - 1 ? SIDE : GUTTER, t = (b - l) / sl, u = (r - b) / sr;
    if (t < u) { out[0] = ease(t); out[1] = steep(t) / sl; } else { out[0] = ease(u); out[1] = -steep(u) / sr; } return out;
  }
  return out;
}

// @sec: world
/** Give a world its humps. list = parseHumps(). */
export function createHumps(world, list) {
  const g = world.graph, road = world.road, cells = new Map(), laid = [], P = {}, A = [0, 0], B = [0, 0], under = world.surface;
  for (const o of list) {
    const r = road.nearest(o.x, o.z, ON); if (!r || g.edgeFlags[r.edge] & 3) continue; const e = r.edge, half = o.len / 2;
    if (r.s - half < g.nodeR[g.edgeA[e]] + OFF || r.s + half > g.edgeLen[e] - g.nodeR[g.edgeB[e]] - OFF) continue; // no part of one lies in a junction
    road.along(e, r.s, 0, P); const q = { ...o, e, s: r.s, x: P.x, y: P.y, z: P.z, tx: P.tx, tz: P.tz, hw: g.edgeHalfW[e], cut: null };
    if (laid.some((k) => k.e === e && Math.abs(k.s - q.s) < (k.len + q.len) / 2 + 1)) continue; // listed twice
    q.cut = pieces(q, q.hw); laid.push(q); const R = Math.sqrt(q.hw * q.hw + half * half);
    for (let i = Math.floor((q.x - R) / CELL); i <= Math.floor((q.x + R) / CELL); i++) for (let j = Math.floor((q.z - R) / CELL); j <= Math.floor((q.z + R) / CELL); j++) { const c = i * 65536 + j, l = cells.get(c); if (l) l.push(q); else cells.set(c, [q]); }
  }
  /** The hump under a point of a street at height y, or null. at: a along the street from its middle, b to the right of it. */
  const at = { a: 0, b: 0 };
  function find(x, z, y) {
    const l = cells.get(Math.floor(x / CELL) * 65536 + Math.floor(z / CELL)); if (!l) return null;
    for (const q of l) { const dx = x - q.x, dz = z - q.z, a = dx * q.tx + dz * q.tz; if (a <= -q.len / 2 || a >= q.len / 2) continue; const b = dz * q.tx - dx * q.tz; if (b <= -q.hw || b >= q.hw || (y === y && Math.abs(y - q.y) > LEVEL)) continue; at.a = a; at.b = b; return q; }
    return null;
  }
  /** How much higher the street is at a point because of a hump, m. */
  const over = (x, z, y = NaN) => { const q = find(x, z, y); return q ? q.h * along(q, at.a, A)[0] * across(q, at.b, B)[0] : 0; };
  world.surface = (x, z, hx = 0, hz = 0, out = {}, yHint = undefined) => {
    under(x, z, hx, hz, out, yHint); if (!out.onRoad) return out; const q = find(x, z, out.y); if (!q) return out;
    along(q, at.a, A); across(q, at.b, B); const up = q.h * A[0] * B[0]; if (!(up > 0)) return out;
    const da = q.h * A[1] * B[0], db = q.h * A[0] * B[1], gx = -out.nx / out.ny + da * q.tx - db * q.tz, gz = -out.nz / out.ny + da * q.tz + db * q.tx, l = Math.sqrt(1 + gx * gx + gz * gz);
    out.y += up; out.nx = -gx / l; out.ny = 1 / l; out.nz = -gz / l; out.grade = gx * out.tx + gz * out.tz; if ('bump' in out) out.bump += (da * q.tx - db * q.tz) * hx + (da * q.tz + db * q.tx) * hz; return out;
  };
  world.humps = { list: laid, over, /** those of a street */ on: (e) => laid.filter((q) => q.e === e) };
  return world.humps;
}
