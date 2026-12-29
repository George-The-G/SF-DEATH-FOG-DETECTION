/* Stop signs and traffic lights of San Francisco: where each post stands, by rule from the city's two lists and from the lights that street photos show (tools/game/signs.py), and what it is made of
   (the build rules, docs/BUILD_RULES.md). Nothing is kept by street number: each sign finds its junction by place when somebody first comes near. Only for the eye:
   nothing here collides, and traffic does not read it. No DOM, no three.js, deterministic. */
import { ROOT } from './build.js';
import { PI, sin, cos, hypot } from '../core/dmath.js';

const CELL = 128, FIND = 20, BACK = 4.3, SIDE = 0.5;    // m: squares of the list, how far a junction may lie from its record, a stop sign's place before the junction (at the stop line roads.js paints), beside the kerb
const WAY = [[0, -1], [1, 0], [0, 1], [-1, 0]];                   // the way of travel in (x, z): north, east, south, west
const POLE = [0.23, 0.25, 0.24], HEAD = [0.035, 0.035, 0.03];
export const STOP = { post: 0.09, low: 2.1, half: 0.45 };         // thickness of the post, height of the plate's lower edge, half the plate across
const OVER = 1.2, ARM = 16, SHARE = 1.2, SAME = 3, CORNER = 2.5, APART = 1.5;                 // m: the shortest and longest arm, how near a pole of the wires takes over from a post, two sightings of one light, posts that are one, a stop sign beside a light
export const LIGHT = { post: 0.18, high: 3.9, arm: 5.8, head: [0.46, 1.26], lamp: 0.33, walk: 0.44, walkAt: 2.5 };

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
/** A sign or a signal post as an object of the build rules. o: from world.signs.near(). turn: the part is turned to the drivers of that light; there: a pole of the wires stands there already, so it is not drawn. */
export function signObject(o) {
  const at = [o.x, o.y, o.z], up = (h) => [o.x, o.y + h, o.z], foot = [o.x, o.foot, o.z];
  if (o.kind === 'stop') { const top = STOP.low + 2 * STOP.half; return { parts: [{ a: foot, b: up(top - 0.1), w: STOP.post, c: POLE, there: o.pole }, { a: up(STOP.low + 0.05), b: up(top), w: 0.03, c: POLE }], holds: { face: up(STOP.low + STOP.half) }, feet: [foot] }; }
  const [hw, hh] = LIGHT.head, hang = o.lights.some((l) => l.over), drive = o.lights.some((l) => !l.walk && !l.over), arm = hang ? Math.max(-1, ...o.lights.map((l) => (l.over && Number.isFinite(l.over[2]) ? l.over[2] - o.y : l.over ? 0 : -1))) + LIGHT.arm : 0 /* over the highest street under its lights */, tall = hang ? arm + 0.35 : drive ? LIGHT.high : LIGHT.walkAt + LIGHT.walk + 0.1;
  const parts = [{ a: foot, b: up(tall), w: LIGHT.post, c: POLE, there: o.pole }], heads = [], holds = {};
  o.lights.forEach((l, i) => {
    const w = l.walk ? LIGHT.walk : hw, h = l.walk ? LIGHT.walk : hh, p = l.over ? { x: l.over[0], y: o.y + arm - 0.55 - h / 2, z: l.over[1] } : { x: o.x - l.tx * (LIGHT.post + w) / 2, y: o.y + (l.walk ? LIGHT.walkAt : LIGHT.high - h), z: o.z - l.tz * (LIGHT.post + w) / 2 };
    if (l.over) parts.push({ a: up(arm), b: [p.x, o.y + arm, p.z], w: 0.11, c: POLE }, { a: [p.x, p.y + h, p.z], b: [p.x, o.y + arm, p.z], w: 0.05, c: POLE });
    parts.push({ a: [p.x, p.y, p.z], b: [p.x, p.y + h, p.z], w, c: HEAD, turn: l }); holds[`head${i}`] = [p.x, p.y + h / 2, p.z]; heads.push({ ...p, w, h, l });
  });
  return { parts, holds, feet: [foot], heads };
}

// @sec: file
/** "SFSG", u32 length, JSON { names, stops: [x dm, z dm, way, name, and where known the way in degrees from north], signals: [x dm, z dm, 1 if it has lights for walkers], heads: [x dm, z dm, facing in degrees from north, 0 for drivers, 1 for walkers or 2 for drivers and high up, tenths of sightings] }. */
export function parseSigns(buffer) {
  const v = new DataView(buffer); if (v.getUint32(0, true) !== 0x47534653) throw new Error('bad signs file');
  const n = v.getUint32(4, true); if (8 + n > buffer.byteLength) throw new Error('signs file cut short');
  return JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 8, n)));
}

// @sec: place
const plain = (s) => String(s).toUpperCase().replace(/\b(STREET|ST|AVENUE|AVE|AV|BOULEVARD|BLVD|DRIVE|DR|WAY|ROAD|RD|COURT|CT|PLACE|PL|LANE|LN|TERRACE|TER|CIRCLE|CIR|HIGHWAY|HWY|PARKWAY)\b/g, '').replace(/\b0+/g, '').replace(/[^A-Z0-9]/g, '');

/** world.signs = createSigns(world, parseSigns()), after createWalks() and createStairs(): posts stand on the sidewalk and keep off driveways and stairs. */
export function createSigns(world, data) {
  const g = world.graph, road = world.road, cells = new Map(), done = new Map(), nodes = new Map(), groups = new Map(), sf = {}, hit = {}, P = {}, stats = { stops: 0, lights: 0, posts: 0, arms: 0, walks: 0, guessed: 0, noJunction: 0, noStreet: 0, noRoom: 0 };
  const names = (g.streets || []).map(plain), theirs = data.names.map(plain), key = (x, z) => Math.floor(x / CELL) * 65536 + Math.floor(z / CELL), put = (m, k, v) => { let l = m.get(k); if (!l) m.set(k, l = []); l.push(v); };
  const deg = (n) => g.nodeOff[n + 1] - g.nodeOff[n];
  for (let n = 0; n < g.nNodes; n++) if (deg(n) >= 3) { put(nodes, key(g.nodeX[n], g.nodeZ[n]), n); put(groups, g.nodeGroup[n], n); }
  for (const [x, z, way, name, deg] of data.stops) put(cells, key(x / 10, z / 10), { x: x / 10, z: z / 10, way, name, to: deg === undefined ? WAY[way] : [sin(deg * PI / 180), -cos(deg * PI / 180)] });
  for (const [x, z, walk] of data.signals) put(cells, key(x / 10, z / 10), { x: x / 10, z: z / 10, way: -1, walk });
  const seen = new Map(); for (const [x, z, face, kind, n] of data.heads || []) { const a = face * PI / 180; put(seen, key(x / 10, z / 10), { x: x / 10, z: z / 10, tx: -sin(a), tz: cos(a), walk: kind === 1, high: kind === 2, n }); } // tx, tz: the way those who look at it travel
  const junction = (x, z, R = FIND) => { let best = -1, D = R * R; for (let i = Math.floor((x - R) / CELL); i <= Math.floor((x + R) / CELL); i++) for (let j = Math.floor((z - R) / CELL); j <= Math.floor((z + R) / CELL); j++) for (const n of nodes.get(i * 65536 + j) || []) { const u = g.nodeX[n] - x, v = g.nodeZ[n] - z, d = u * u + v * v; if (d < D) { D = d; best = n; } } return best; };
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
    const e = sf.edge; if (e >= 0 && world.walks && Math.abs(sf.lat) - g.edgeHalfW[e] < world.walks.fullAt(e, sf.lat) + 0.5) { const side = sf.lat < 0 ? -1 : 1; for (const d of [-0.4, 0, 0.4]) if (world.walks.cutAt(e, sf.s + d, side) > 0) return false; }
    return true;
  }
  /** The pole of the wires that stands here already, as the city also hangs its signs on them. */
  function shared(x, z) {
    let best = null, D = SHARE * SHARE; for (const p of world.overhead ? world.overhead.near(x, z, SHARE + 0.1).poles : []) { const d = (p[0] - x) * (p[0] - x) + (p[2] - z) * (p[2] - z); if (d < D) { D = d; best = p; } } return best;
  }
  /** Stand one post: the first clear place of those offered, as { x, y, z, foot }. */
  function stand(tries, others = []) {
    for (let [x, z] of tries) if (clear(x, z)) {
      const pole = shared(x, z); if (pole) [x, , z] = pole; if (others.some((q) => hypot(q.x - x, q.z - z) < APART)) continue;
      world.surface(x, z, 0, 0, sf); const y = sf.y + (sf.kerb || 0), low = world.foot ? world.foot(x, z) : y;
      return { x, z, y, pole: !!pole, foot: Math.min(y, Number.isFinite(low) ? low : y) - ROOT };
    }
    stats.noRoom++; return null;
  }
  /** Where on arm a the sign that faces its drivers stands: at the stop line, beside the kerb on their right. */
  function stopAt(a) {
    const tries = [], right = a.atB ? 1 : -1;
    for (const extra of [0, 0.8, 1.6, -0.8, 2.6, 3.8, -1.6, 5, 6.5, -2.6, 8, 10]) { const s = Math.min(a.len, Math.max(0, g.nodeR[a.n] + BACK + extra)); for (const out of [SIDE, SIDE + 0.9, SIDE + 1.9]) { road.along(a.e, a.atB ? a.len - s : s, right * (a.hw + out), P); tries.push([P.x, P.z]); } }
    const p = stand(tries, lightPosts(g.nodeGroup[a.n])); if (p) { stats.stops++; return { kind: 'stop', ...p, tx: a.tx, tz: a.tz, rx: -a.tz, rz: a.tx }; } return null;
  }
  /** Where the drivers of arm a look for a light: across the junction, on their right. all: the arms of the whole junction. */
  function farRight(a, all) {
    const rx = -a.tz, rz = a.tx, nx = g.nodeX[a.n], nz = g.nodeZ[a.n]; let far = g.nodeR[a.n];
    for (const b of all) if (b.e !== a.e) { const across = Math.abs(a.tx * b.tz - a.tz * b.tx), along = (g.nodeX[b.n] - nx) * a.tx + (g.nodeZ[b.n] - nz) * a.tz; if (across > 0.5) far = Math.max(far, along + b.hw); } // past the far kerb of the widest cross street
    const tries = [];
    for (const u of [0.8, 1.8, 0, 2.8, 4, -1, 5.5, 7, -2]) for (const v of [SIDE + 0.1, SIDE + 1, SIDE + 2.2, SIDE + 3.2]) tries.push([nx + a.tx * (far + u) + rx * (a.hw + v), nz + a.tz * (far + u) + rz * (a.hw + v)]);
    return tries;
  }
  /** May an arm reach from a post to a light over the street? Not through a house, and there has to be street under the light, at the height of the post. */
  function reaches(x, z, u, v) {
    world.surface(x, z, 0, 0, sf); const y = sf.y, L = hypot(u - x, v - z); world.surface(u, v, 0, 0, sf, y); if (!sf.onRoad || Math.abs(sf.y - y) > 2.5) return false;
    for (let d = 0.5; world.collide && d < L + 0.5; d += 0.5) { const k = Math.min(1, d / L); if (world.collide(x + (u - x) * k, z + (v - z) * k, 0.3, hit, y).hits) return false; }
    return true;
  }
  const onRoad = (x, z) => { world.surface(x, z, 0, 0, sf); return sf.onRoad; };
  const under = (o, h) => { world.surface(h.x, h.z, 0, 0, sf, o.y); return sf.y; };
  const RING = [[1, 0], [0.7, 0.7], [0, 1], [-0.7, 0.7], [-1, 0], [-0.7, -0.7], [0, -1], [0.7, -0.7]];
  /** The posts of a whole junction. What photos show decides where the lights are, and which hang on an arm over the road: those photos show high up; a way in that no photo shows a light for gets one where the rule expects it. */
  function lightsOf(grp, walkers) {
    const members = groups.get(grp), all = members.flatMap(arms), posts = [], found = []; if (!all.length) return posts;
    const lamp = (a, tx = a.tx, tz = a.tz) => { const rest = armCode(a.n, a.e) === 1 ? 2 : 1; return { tx, tz, node: a.n, edge: a.e, rest, flash: g.nodeCtl[a.n] === 2 ? 0 : rest }; };
    /// One post for what hangs within CORNER of each other.
    const post = (tries, spare = false) => {
      const [x, z] = tries[0]; let best = null, D = CORNER * CORNER; for (const p of posts) { const d = (p.x - x) * (p.x - x) + (p.z - z) * (p.z - z); if (d < D) { D = d; best = p; } } if (best || spare) return best;
      const p = stand(tries); if (!p) return null; for (const q of posts) if ((p.x - q.x) * (p.x - q.x) + (p.z - q.z) * (p.z - q.z) < CORNER * CORNER) return q;
      const o = { kind: 'light', ...p, lights: [] }; posts.push(o); stats.posts++; return o;
    };
    const add = (o, l) => { if (!o || o.lights.some((q) => !q.walk === !l.walk && !q.over === !l.over && q.tx * l.tx + q.tz * l.tz > 0.7)) return false; o.lights.push(l); return true; };
    const round = (x, z) => { const t = [[x, z]]; for (const r of [0.6, 1.2, 1.8, 2.6, 3.5, 4.6, 6]) for (const [u, v] of RING) t.push([x + u * r, z + v * r]); return t; };
    const reach = 45, xs = members.map((n) => g.nodeX[n]), zs = members.map((n) => g.nodeZ[n]), x0 = Math.min(...xs) - reach, x1 = Math.max(...xs) + reach, z0 = Math.min(...zs) - reach, z1 = Math.max(...zs) + reach;
    for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++) for (let j = Math.floor(z0 / CELL); j <= Math.floor(z1 / CELL); j++) for (const h of seen.get(i * 65536 + j) || []) {
      if (members.every((n) => { const u = g.nodeX[n] - h.x, v = g.nodeZ[n] - h.z, r = g.nodeR[n] + 16; return u * u + v * v > r * r; })) continue; const own = junction(h.x, h.z, reach); if (own < 0 || g.nodeGroup[own] !== grp) continue; // another junction's
      let a = null, c = 0.77; for (const b of all) { const d = b.tx * h.tx + b.tz * h.tz, same = h.walk ? Math.abs(d) : d; if (same > c) { c = same; a = b; } } // walkers go along a street in either direction
      if (a) found.push({ ...h, a });
    }
    found.sort((p, q) => q.n - p.n || p.x - q.x || p.z - q.z); const kept = [];
    for (const h of found) { // the best seen first
      if (kept.some((q) => q.walk === h.walk && q.a === h.a && (q.x - h.x) * (q.x - h.x) + (q.z - h.z) * (q.z - h.z) < SAME * SAME)) continue; const { a } = h;
      if (h.walk) { if (walkers) kept.push(h); continue; }
      if (h.high && !onRoad(h.x, h.z)) for (let d = 0.5; d <= 6; d += 0.5) if (onRoad(h.x + a.tz * d, h.z - a.tx * d)) { h.x += a.tz * (d + 1.5); h.z -= a.tx * (d + 1.5); break; } // seen a little beside where it is: over the road, to the left of its post
      const up = h.high && onRoad(h.x, h.z), mine = kept.filter((q) => q.a === a && !q.walk); if (mine.length >= 4 || (up && mine.filter((q) => q.up).length >= 2)) continue;
      if (!up) { const o = post(round(h.x, h.z)); if (add(o, lamp(a))) { kept.push(h); stats.lights++; } continue; }
      let foot = null; for (const dir of [1, -1]) for (const along of [0, 2, -2, 4, -4]) for (let d = OVER; !foot && d < ARM; d += 0.5) { const x = h.x - a.tz * d * dir + a.tx * along, z = h.z + a.tx * d * dir + a.tz * along; if (clear(x, z) && reaches(x, z, h.x, h.z)) foot = [x, z]; } // from the drivers' right, as in 24 of 25 photos; from their left only if there is no place
      const o = foot && post([foot]); if (o && reaches(o.x, o.z, h.x, h.z) && add(o, { ...lamp(a), over: [h.x, h.z, under(o, h)] })) { h.up = true; kept.push(h); stats.lights++; stats.arms++; }
    }
    for (const a of all) if (!kept.some((q) => q.a === a && !q.walk)) { const o = post(farRight(a, all)); if (add(o, lamp(a))) { stats.lights++; stats.guessed++; } }
    for (const h of kept) if (h.walk) { const { a } = h, k = a.tx * h.tx + a.tz * h.tz < 0 ? -1 : 1, l = { ...lamp(a, a.tx * k, a.tz * k), walk: true }; if (add(post(round(h.x, h.z)), l)) stats.walks++; }
    return posts.filter((o) => o.lights.length);
  }
  /** The posts of a junction with signals, worked out once; none if it has no signals. */
  const lightPosts = (grp) => { let l = lights.get(grp); if (!l) lights.set(grp, l = signals.has(grp) ? lightsOf(grp, signals.get(grp)) : []); return l; };
  const armCode = (n, e) => { for (let k = g.nodeOff[n]; k < g.nodeOff[n + 1]; k++) if (g.nodeEdge[k] === e) return g.nodeArm[k]; return 0; };
  const lit = new Set(), signed = new Set(), lights = new Map(), signals = new Map();
  for (const [x, z, walk] of data.signals) { const n = junction(x / 10, z / 10); if (n >= 0 && !signals.has(g.nodeGroup[n])) signals.set(g.nodeGroup[n], walk); }
  function cell(k) {
    let l = done.get(k); if (l) return l; done.set(k, l = []);
    for (const r of cells.get(k) || []) {
      const n = junction(r.x, r.z); if (n < 0) { stats.noJunction++; continue; }
      if (r.way < 0) { // a signal, once for the junction
        const grp = g.nodeGroup[n]; if (lit.has(grp)) continue; lit.add(grp); l.push(...lightPosts(grp));
        continue;
      }
      const [wx, wz] = r.to, want = theirs[r.name]; let best = null, score = -Infinity;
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
    /** Forget where they stand: the poles of the wires have come (city/join.js), or changed. */
    again() { done.clear(); lit.clear(); signed.clear(); lights.clear(); for (const k of Object.keys(stats)) stats[k] = 0; },
    /** Every post within reach of a place. */
    near(x, z, reach) { const out = [], r2 = reach * reach; for (let i = Math.floor((x - reach) / CELL); i <= Math.floor((x + reach) / CELL); i++) for (let j = Math.floor((z - reach) / CELL); j <= Math.floor((z + reach) / CELL); j++) for (const o of cell(i * 65536 + j)) if ((o.x - x) * (o.x - x) + (o.z - z) * (o.z - z) < r2) out.push(o); return out; },
    /** 0 green, 1 yellow, 2 red for a street into a node, or -1: set by whoever runs the traffic (city/join.js). null, as on a level, whose cars know no lights: they all flash. */
    light: null,
  };
  return world.signs;
}
