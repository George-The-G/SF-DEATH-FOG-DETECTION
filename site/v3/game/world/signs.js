/* Stop signs and traffic lights of San Francisco: where each post stands, by rule from the city's two lists (tools/game/signs.py), and what it is made of
   (the build rules, docs/BUILD_RULES.md). Nothing is kept by street number: each sign finds its junction by place when somebody first comes near. Only for the eye:
   nothing here collides, and traffic does not read it. No DOM, no three.js, deterministic. */
import { ROOT } from './build.js';
import { PI, sin, cos, hypot } from '../core/dmath.js';

const CELL = 128, FIND = 20, BACK = 4.3, SIDE = 0.5, WIDE = 7;    // m: squares of the list, how far a junction may lie from its record, a stop sign's place before the junction (at the stop line roads.js paints), beside the kerb, and half a street from which the lights also hang over it
const WAY = [[0, -1], [1, 0], [0, 1], [-1, 0]];                   // the way of travel in (x, z): north, east, south, west
const POLE = [0.23, 0.25, 0.24], HEAD = [0.035, 0.035, 0.03];
export const STOP = { post: 0.09, low: 2.1, half: 0.45 };         // thickness of the post, height of the plate's lower edge, half the plate across
export const LIGHT = { post: 0.18, high: 3.9, arm: 5.8, head: [0.46, 1.26], lamp: 0.33 };

// @sec: shapes
const octagon = (r) => Array.from({ length: 8 }, (_, i) => { const a = (i + 0.5) / 8 * PI * 2; return [r * cos(a), r * sin(a)]; });
const rect = (u0, v0, u1, v1) => [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
/* the letters of STOP on a grid 3 wide and 5 high, as strokes [u0, v0, u1, v1] */
const LETTERS = [[[0, 4, 3, 5], [0, 2, 1, 4], [0, 2, 3, 3], [2, 1, 3, 2], [0, 0, 3, 1]], [[0, 4, 3, 5], [1, 0, 2, 4]], [[0, 0, 1, 5], [2, 0, 3, 5], [1, 0, 2, 1], [1, 4, 2, 5]], [[0, 0, 1, 5], [1, 4, 3, 5], [1, 2, 3, 3], [2, 3, 3, 4]]];
/** The face of a stop sign around its middle: flat outlines [u (right, as the driver sees it), v (up)] in metres, each w in front of the plate, with its colour. */
export function stopFace() {
  const R = STOP.half / cos(PI / 8), W = [0.85, 0.85, 0.83], RED = [0.55, 0.02, 0.02], out = [{ pts: octagon(R), w: 0.012, c: W }, { pts: octagon(R * 0.91), w: 0.016, c: RED }, { pts: octagon(R).reverse(), w: -0.012, c: [0.3, 0.31, 0.32] }];
  const px = 0.046, wide = 4 * 3 * px + 3 * px * 0.7; let u = -wide / 2;
  for (const l of LETTERS) { for (const [a, b, c, d] of l) out.push({ pts: rect(u + a * px, (b - 2.5) * px, u + c * px, (d - 2.5) * px), w: 0.02, c: W }); u += 3.7 * px; }
  return out;
}
/** A sign or a signal as an object of the build rules. o: from place(). */
export function signObject(o) {
  const at = [o.x, o.y, o.z], up = (h) => [o.x, o.y + h, o.z], foot = [o.x, o.foot, o.z];
  if (o.kind === 'stop') { const top = STOP.low + 2 * STOP.half; return { parts: [{ a: foot, b: up(top - 0.1), w: STOP.post, c: POLE }, { a: up(STOP.low + 0.05), b: up(top), w: 0.03, c: POLE }], holds: { face: up(STOP.low + STOP.half) }, feet: [foot] }; }
  const [hw, hh] = LIGHT.head, parts = [{ a: foot, b: up(o.arm ? LIGHT.arm + 0.35 : LIGHT.high), w: LIGHT.post, c: POLE }], holds = {};
  if (o.arm) parts.push({ a: up(LIGHT.arm), b: [o.x - o.rx * o.arm, o.y + LIGHT.arm, o.z - o.rz * o.arm], w: 0.11, c: POLE });
  const h = o.arm ? { x: at[0] - o.rx * (o.arm - 0.2), y: o.y + LIGHT.arm - 0.55 - hh / 2, z: at[2] - o.rz * (o.arm - 0.2) } : { x: o.x - o.tx * (LIGHT.post + LIGHT.head[0]) / 2, y: o.y + LIGHT.high - hh, z: o.z - o.tz * (LIGHT.post + LIGHT.head[0]) / 2 };
  parts.push({ a: [h.x, h.y, h.z], b: [h.x, h.y + hh, h.z], w: hw, c: HEAD }); if (o.arm) parts.push({ a: [h.x, h.y + hh, h.z], b: [h.x, o.y + LIGHT.arm, h.z], w: 0.05, c: POLE });
  holds.head = [h.x, h.y + hh / 2, h.z];
  return { parts, holds, feet: [foot], head: [h.x, h.y, h.z] };
}

// @sec: file
/** "SFSG", u32 length, JSON { names, stops: [x dm, z dm, way, name], signals: [x dm, z dm] }. */
export function parseSigns(buffer) {
  const v = new DataView(buffer); if (v.getUint32(0, true) !== 0x47534653) throw new Error('bad signs file');
  const n = v.getUint32(4, true); if (8 + n > buffer.byteLength) throw new Error('signs file cut short');
  return JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 8, n)));
}

// @sec: place
const plain = (s) => String(s).toUpperCase().replace(/\b(STREET|ST|AVENUE|AVE|AV|BOULEVARD|BLVD|DRIVE|DR|WAY|ROAD|RD|COURT|CT|PLACE|PL|LANE|LN|TERRACE|TER|CIRCLE|CIR|HIGHWAY|HWY|PARKWAY)\b/g, '').replace(/\b0+/g, '').replace(/[^A-Z0-9]/g, '');

/** world.signs = createSigns(world, parseSigns()), after createWalks() and createStairs(): posts stand on the sidewalk and keep off driveways and stairs. */
export function createSigns(world, data) {
  const g = world.graph, road = world.road, cells = new Map(), done = new Map(), nodes = new Map(), groups = new Map(), sf = {}, hit = {}, P = {}, stats = { stops: 0, lights: 0, noJunction: 0, noStreet: 0, noRoom: 0 };
  const names = (g.streets || []).map(plain), theirs = data.names.map(plain), key = (x, z) => Math.floor(x / CELL) * 65536 + Math.floor(z / CELL), put = (m, k, v) => { let l = m.get(k); if (!l) m.set(k, l = []); l.push(v); };
  const deg = (n) => g.nodeOff[n + 1] - g.nodeOff[n];
  for (let n = 0; n < g.nNodes; n++) if (deg(n) >= 3) { put(nodes, key(g.nodeX[n], g.nodeZ[n]), n); put(groups, g.nodeGroup[n], n); }
  for (const [x, z, way, name] of data.stops) put(cells, key(x / 10, z / 10), { x: x / 10, z: z / 10, way, name });
  for (const [x, z] of data.signals) put(cells, key(x / 10, z / 10), { x: x / 10, z: z / 10, way: -1 });
  const junction = (x, z) => { let best = -1, D = FIND * FIND; for (let i = Math.floor((x - FIND) / CELL); i <= Math.floor((x + FIND) / CELL); i++) for (let j = Math.floor((z - FIND) / CELL); j <= Math.floor((z + FIND) / CELL); j++) for (const n of nodes.get(i * 65536 + j) || []) { const u = g.nodeX[n] - x, v = g.nodeZ[n] - z, d = u * u + v * v; if (d < D) { D = d; best = n; } } return best; };
  /** The streets at a node that traffic comes in on: { n, e, s (m along the street from the node to measure at), tx, tz (the way it travels, into the node) }. */
  function arms(n) {
    const out = [];
    for (let k = g.nodeOff[n]; k < g.nodeOff[n + 1]; k++) {
      const e = g.nodeEdge[k], atB = g.edgeB[e] === n, other = atB ? g.edgeA[e] : g.edgeB[e], len = g.edgeLen[e];
      if ((g.nodeGroup[other] === g.nodeGroup[n] && len < 45) || g.edgeFlags[e] & 3 || !(atB ? g.edgeLanesF[e] : g.edgeLanesB[e])) continue; // inside the junction, a bridge or tunnel, or nothing comes this way
      const s = Math.min(len, g.nodeR[n] + 12); road.along(e, atB ? len - s : s, 0, P); const dx = g.nodeX[n] - P.x, dz = g.nodeZ[n] - P.z, l = hypot(dx, dz) || 1;
      out.push({ n, e, atB, len, tx: dx / l, tz: dz / l, hw: g.edgeHalfW[e] });
    }
    return out;
  }
  /** May a post stand here? Not on a street, in a house, on stairs, or where a driveway cuts the kerb. */
  function clear(x, z) {
    world.surface(x, z, 0, 0, sf); if (sf.onRoad || sf.steps) return false;
    if (world.collide && world.collide(x, z, 0.25, hit, sf.y).hits) return false;
    if (world.stairs && world.stairs.at(x, z)) return false;
    const e = sf.edge; if (e >= 0 && world.walks && Math.abs(sf.lat) - g.edgeHalfW[e] < 3.5) { const side = sf.lat < 0 ? -1 : 1; for (const d of [-0.4, 0, 0.4]) if (world.walks.cutAt(e, sf.s + d, side) > 0) return false; }
    return true;
  }
  /** Stand one post: the first clear place of those offered, as { x, y, z, foot }. */
  function stand(tries) {
    for (const [x, z] of tries) if (clear(x, z)) {
      world.surface(x, z, 0, 0, sf); const y = sf.y + (sf.kerb || 0), low = world.foot ? world.foot(x, z) : y;
      return { x, z, y, foot: Math.min(y, Number.isFinite(low) ? low : y) - ROOT };
    }
    stats.noRoom++; return null;
  }
  /** Where on arm a the sign that faces its drivers stands: at the stop line, beside the kerb on their right. */
  function stopAt(a) {
    const tries = [], right = a.atB ? 1 : -1;
    for (const extra of [0, 0.8, 1.6, -0.8, 2.6, 3.8, -1.6, 5, 6.5, -2.6, 8, 10]) { const s = Math.min(a.len, Math.max(0, g.nodeR[a.n] + BACK + extra)); for (const out of [SIDE, SIDE + 0.9, SIDE + 1.9]) { road.along(a.e, a.atB ? a.len - s : s, right * (a.hw + out), P); tries.push([P.x, P.z]); } }
    const p = stand(tries); if (p) { stats.stops++; return { kind: 'stop', ...p, tx: a.tx, tz: a.tz, rx: -a.tz, rz: a.tx }; } return null;
  }
  /** The signal for the drivers of arm a: across the junction, on their right. all: the arms of the whole junction. */
  function lightAt(a, all) {
    const rx = -a.tz, rz = a.tx, nx = g.nodeX[a.n], nz = g.nodeZ[a.n]; let far = g.nodeR[a.n];
    for (const b of all) if (b.e !== a.e) { const across = Math.abs(a.tx * b.tz - a.tz * b.tx), along = (g.nodeX[b.n] - nx) * a.tx + (g.nodeZ[b.n] - nz) * a.tz; if (across > 0.5) far = Math.max(far, along + b.hw); } // past the far kerb of the widest cross street
    const tries = [];
    for (const u of [0.8, 1.8, 0, 2.8, 4, -1, 5.5, 7, -2]) for (const v of [SIDE + 0.1, SIDE + 1, SIDE + 2.2, SIDE + 3.2]) tries.push([nx + a.tx * (far + u) + rx * (a.hw + v), nz + a.tz * (far + u) + rz * (a.hw + v)]);
    const p = stand(tries); if (!p) return null; stats.lights++;
    const off = (p.x - nx) * rx + (p.z - nz) * rz; // how far right of the street's middle the post came to stand
    return { kind: 'light', ...p, tx: a.tx, tz: a.tz, rx, rz, arm: a.hw >= WIDE ? Math.max(1.5, off - a.hw * 0.45) : 0, node: a.n, edge: a.e, flash: g.nodeCtl[a.n] === 2 ? 0 : armCode(a.n, a.e) === 1 ? 2 : 1 };
  }
  const armCode = (n, e) => { for (let k = g.nodeOff[n]; k < g.nodeOff[n + 1]; k++) if (g.nodeEdge[k] === e) return g.nodeArm[k]; return 0; };
  const lit = new Set(), signed = new Set();
  function cell(k) {
    let l = done.get(k); if (l) return l; done.set(k, l = []);
    for (const r of cells.get(k) || []) {
      const n = junction(r.x, r.z); if (n < 0) { stats.noJunction++; continue; }
      if (r.way < 0) { // a signal: one post for every way in, once for the junction
        const grp = g.nodeGroup[n]; if (lit.has(grp)) continue; lit.add(grp); const all = (groups.get(grp) || [n]).flatMap(arms);
        for (const a of all) { const o = lightAt(a, all); if (o) l.push(o); }
        continue;
      }
      const [wx, wz] = WAY[r.way], want = theirs[r.name]; let best = null, score = -Infinity;
      for (const m of groups.get(g.nodeGroup[n]) || [n]) for (const a of arms(m)) {
        const c = a.tx * wx + a.tz * wz, same = want && names[g.edgeStreet[a.e]] === want; if (c < (same ? -0.2 : 0.5)) continue;
        const v = c + (same ? 1 : 0) - (m === n ? 0 : 0.05); if (v > score) { score = v; best = a; }
      }
      if (!best) { stats.noStreet++; continue; }
      const id = best.e * 2 + (best.atB ? 1 : 0); if (signed.has(id)) continue; signed.add(id);
      const o = stopAt(best); if (o) l.push(o);
    }
    return l;
  }
  world.signs = {
    stats,
    /** Every post within reach of a place. */
    near(x, z, reach) { const out = [], r2 = reach * reach; for (let i = Math.floor((x - reach) / CELL); i <= Math.floor((x + reach) / CELL); i++) for (let j = Math.floor((z - reach) / CELL); j <= Math.floor((z + reach) / CELL); j++) for (const o of cell(i * 65536 + j)) if ((o.x - x) * (o.x - x) + (o.z - z) * (o.z - z) < r2) out.push(o); return out; },
    /** 0 green, 1 yellow, 2 red for a street into a node, or -1: set by whoever runs the traffic (city/join.js). */
    light: null,
  };
  return world.signs;
}
