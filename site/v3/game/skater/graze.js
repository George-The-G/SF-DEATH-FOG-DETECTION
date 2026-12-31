/* A near miss he plays with: what he is about to pass within arm's reach, so that the hand on that side can glide along it without touching (graze() in render/pose.js moves the arm). Looks only: nothing here changes the ride.
   One rule for everything solid: go on as he does now for a second, along the road, and see what comes closest, and when.
     moving cars and buses   env.cars, as they are drawn (larger than they are to bump into)
     parked cars             world.parking
     walls, rails, fences    world.solids (world/solids.js)
     houses                  world.collide
   What it says, in `out`, for the figure (skater/player.js), in metres of the drawn skater: [on 0 or 1, x and z of the nearest place on it seen from the middle of his board (x to its nose, z to the right of the nose), how high it is above the road there,
   a throw of the dice from 0 to 1]. One throw for each car he passes; along a wall or a row of parked cars a new one every few seconds. How often he does it is his style: STYLE.graze in pose.js, compared with the dice there. */
import { cos, sin, atan2 } from '../core/dmath.js';
import { DT } from '../core/const.js';
import { HASH0, hashNum } from '../core/hash.js';
import { SHAPES } from '../world/parking.js';
import { SKATER_SCALE, ENTITY_SCALE, VIEW_EX, drawY } from '../render/scale.js';

export const GRAZE = { on: false, ahead: 1, reach: 1.8, leave: 2.1, body: 0.3, hit: 0.2, slow: 4, low: 0.25, new: [2.2, 4.5], apart: 0.7, held: 0.15, closes: 0.5, sure: 0.4, tight: 0.6 }; // on: off since 2026-12-31, George: "sometimes caused his hand to glitch while riding". What else it takes to bring it back: docs/game/SKATING.md; s he looks ahead; m from his middle to its face to begin and to let go; no nearer than this will he steer himself, whatever the way he goes now says, and at less than `hit` he is in it already; m/s below which he doesn't; m high at least; s one try lasts along a wall; s without anything after which it is something new; s it is kept when it is lost for a moment; m he may still come nearer to what is beside him; s ahead that he believes when it says he will hit it or pass nearer than `tight` m
const HOLDS = 0.45; // s: how soon he goes the way of the road again when he is crossing it a little
const TIMES = [0, 0.12, 0.25, 0.4, 0.6, 0.8, 1], SAME = 0.12; // where he looks along his way, s; m: what counts as already as near as it gets
/* how vehicles are drawn (render/models.js), by half their length to bump into (HALF_L in modes/util.js): half length, half width and height of the side, m */
const DRAWN = [[2.35, 2.25, 0.93, 0.9], [2.6, 2.35, 0.98, 1.08], [3.5, 2.65, 1.02, 2.2], [99, 6.1, 1.31, 3.1]];
const SIDE = 1.12; // m, the side of a parked car as drawn, times its shape's height
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

export function createGraze(world) {
  const out = [0, 0, 0, 0, 0], box = {}, line = {}, road = {}, hit = {}, best = { t: 0, gap: 0, x: 0, z: 0, high: 0, id: '' }, path = TIMES.map(() => [0, 0, 0, 0]), dist = new Float64Array(TIMES.length), px = new Float64Array(TIMES.length), pz = new Float64Array(TIMES.length), top = new Float64Array(TIMES.length);
  let id = '', left = 0, gone = 9, turn = 0, h0 = 0, throws = 0, on = false;
  /** One thing, seen at each of TIMES (dist, px, pz, top): is it the one that comes nearest, and when is it about as near as it gets? */
  function weigh(name) {
    if (dist[0] < GRAZE.hit) return;
    const beside = dist[0] < Infinity && Math.abs(px[0] * cos(path[0][2]) + pz[0] * sin(path[0][2])) < dist[0] * 0.6, floor = Math.max(GRAZE.body, beside ? dist[0] - GRAZE.closes : 0); // already beside him: he won't come much nearer than now, a rider holds his line; still ahead: he goes to where it is
    let k = -1, m = Infinity; for (let i = 0; i < TIMES.length; i++) if (dist[i] < m) m = dist[i];
    const into = !beside && m < GRAZE.tight; m = Math.max(m, floor); if (!(m < best.gap)) return;
    for (let i = 0; i < TIMES.length && k < 0; i++) if (dist[i] <= m + SAME) k = i;
    if (k === 0 && px[0] * cos(path[0][2]) + pz[0] * sin(path[0][2]) < -dist[0] * 0.6) return; // he is past it
    if (beside && dist[0] < GRAZE.leave) { best.gap = m; best.t = 0; best.x = px[0]; best.z = pz[0]; best.high = top[0]; best.id = name; return; } // it is there already: where it really is, which moves calmly; what is to come changes with every little turn
    if (into && TIMES[k] > GRAZE.sure) return; // he is heading for it, but there is time to steer: wait and see which way he goes round
    const far = dist[k]; if (far < GRAZE.body) for (let i = k - 1; i >= 0; i--) if (dist[i] < Infinity) { k = i; break; } if (!(dist[k] > 1e-3)) return; // straight on he would hit it, so he won't go straight on: it stays on the side it is on before that
    if (px[k] * cos(path[k][2]) + pz[k] * sin(path[k][2]) > dist[k] * 0.8) return; // straight ahead of him even then, as a house at the end of a street: nothing he passes
    const long = Math.max(floor, far) / dist[k]; best.gap = m; best.t = k; best.x = px[k] * long; best.z = pz[k] * long; best.high = top[k]; best.id = name;
  }
  function boxAt(i, x, z, h, hl, hw) { // the nearest place on a box
    const dx = path[i][0] - x, dz = path[i][1] - z, c = cos(h), n = sin(h), a = clamp(dx * c + dz * n, -hl, hl), b = clamp(-dx * n + dz * c, -hw, hw), qx = x + a * c - b * n, qz = z + a * n + b * c;
    px[i] = qx - path[i][0]; pz[i] = qz - path[i][1]; dist[i] = Math.sqrt(px[i] * px[i] + pz[i] * pz[i]);
  }
  return {
    out,
    /** Nothing is near, and nothing was. */
    clear() { out[0] = 0; id = ''; gone = 9; left = 0; on = false; turn = 0; },
    /** One tick. s: body.s after it; cars: env.cars; free: may he now, rolling with both feet on the board? */
    step(s, cars, free) {
      if (!GRAZE.on) { if (out[0]) out[0] = 0; return out; }
      const v = Math.sqrt(s.vx * s.vx + s.vz * s.vz), way = v > 0.5 ? atan2(s.vz, s.vx) : s.h, d = way - h0; h0 = way; const bend = atan2(sin(d), cos(d)) / DT; turn += (clamp(bend, -2, 2) - turn) * 0.12;
      gone += DT; left -= DT; if (!free || v < GRAZE.slow) { out[0] = 0; on = false; return out; }
      let y = s.y; const along = (x, z, a) => { y = world.surface(x, z, cos(a), sin(a), road, y).y; if (!road.onRoad || !(road.tx * road.tx + road.tz * road.tz > 0.5)) return null; const b = atan2(road.tz, road.tx), e = atan2(sin(b - a), cos(b - a)); return Math.abs(e) < 0.5 ? a + e : null; }; // the way the road goes there
      const r0 = along(s.x, s.z, way), cross = r0 === null ? 0 : way - r0; // on a road he follows it, bends too; anywhere else he goes on round the bend he is in
      for (let i = 0, x = s.x, z = s.z, a = way, t0 = 0; i < TIMES.length; i++) {
        const t = TIMES[i] - t0; let to = a + turn * t; if (t > 0) { const r = along(x + cos(a) * v * t, z + sin(a) * v * t, a); if (r0 !== null && r !== null) to = r + cross * Math.max(0, 1 - TIMES[i] / HOLDS); }
        const m = (a + to) / 2; x += cos(m) * v * t; z += sin(m) * v * t; a = to; t0 = TIMES[i]; path[i][0] = x; path[i][1] = z; path[i][2] = a; path[i][3] = y; // on a hill the road there is lower than he is now
      }
      best.gap = on ? GRAZE.leave : GRAZE.reach; best.id = '';
      if (cars) for (let k = 0; k < cars.n; k++) {
        const D = DRAWN.find((q) => cars.halfL[k] < q[0]), hl = D[1] * ENTITY_SCALE, hw = D[2] * ENTITY_SCALE, c = cos(cars.h[k]) * cars.speed[k], n = sin(cars.h[k]) * cars.speed[k], far = hl + hw + 2 + Math.sqrt((s.vx - c) * (s.vx - c) + (s.vz - n) * (s.vz - n)) * GRAZE.ahead;
        if (Math.abs(cars.x[k] - s.x) > far || Math.abs(cars.z[k] - s.z) > far) continue;
        for (let i = 0; i < TIMES.length; i++) { boxAt(i, cars.x[k] + c * TIMES[i], cars.z[k] + n * TIMES[i], cars.h[k], hl, hw); top[i] = D[3] * ENTITY_SCALE; } weigh(`car${cars.id[k]}`);
      }
      if (world.parking) { let any = false; for (let i = 0; i < TIMES.length; i++) { dist[i] = Infinity; if (i & 1) continue; world.parking.closest(path[i][0], path[i][1], 2, path[i][3], box); const c = box.car; if (!c) continue; any = true; boxAt(i, c.x, c.z, c.h, c.halfL, c.halfW); top[i] = SIDE * (SHAPES[c.shape || 0] || SHAPES[0])[1]; } if (any) weigh('beside'); }
      if (world.solids && world.solids.size) { let any = false; for (let i = 0; i < TIMES.length; i++) { world.solids.near(path[i][0], path[i][1], path[i][3], line); dist[i] = line.gap; if (line.gap === Infinity) continue; any = true; px[i] = line.x - path[i][0]; pz[i] = line.z - path[i][1]; top[i] = drawY(line.y - path[i][3]) + line.high; } if (any) weigh('beside'); }
      if (world.hasWalls) { let any = false; for (let i = 0; i < TIMES.length; i++) { dist[i] = Infinity; if (i % 3) continue; world.collide(path[i][0], path[i][1], GRAZE.leave, hit); if (!hit.hits || hit.wedged) continue; const w = GRAZE.leave - Math.sqrt((hit.x - path[i][0]) * (hit.x - path[i][0]) + (hit.z - path[i][1]) * (hit.z - path[i][1])); any = true; dist[i] = w; px[i] = -hit.nx * w; pz[i] = -hit.nz * w; top[i] = 3; } if (any) weigh('beside'); }
      if (!best.id || best.high < GRAZE.low) { if (gone > GRAZE.held) { out[0] = 0; on = false; } return out; }
      if (best.id !== id || gone > GRAZE.apart || (best.id === 'beside' && left <= 0)) { throws++; const r = (n) => { let q = hashNum(hashNum(hashNum(HASH0, Math.round(s.x * 100)), Math.round(s.z * 100)), throws * 7 + n) >>> 0; q ^= q >>> 15; q = Math.imul(q, 0x2c1b3c6d) >>> 0; q ^= q >>> 13; return (q >>> 0) / 4294967296; }; out[4] = r(1); left = GRAZE.new[0] + (GRAZE.new[1] - GRAZE.new[0]) * r(2); id = best.id; }
      gone = 0; on = true; const a = (s.yaw ?? s.h) + path[best.t][2] - way, c = cos(a), n = sin(a); out[0] = 1; out[1] = (best.x * c + best.z * n) / SKATER_SCALE; out[2] = (-best.x * n + best.z * c) / SKATER_SCALE; out[3] = Math.min(4, best.high / SKATER_SCALE); return out;
    },
  };
}
