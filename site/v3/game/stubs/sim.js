/* Stand-ins for the rider, score, traffic and NPC simulations: just enough to roll downhill, steer, hop and finish a run. */
import { sin, cos, clamp, exp, wrap } from '../core/dmath.js';
import { hashArray, hashInt, HASH0 } from '../core/hash.js';
import { BTN, STATE, EV, DT } from '../core/const.js';

const KEYS = ['x', 'y', 'z', 'h', 'vx', 'vz', 'speed', 'air', 'vAir', 'lean', 'state', 'boost'];

export function createBody(world, kind) {
  const s = { kind, x: 0, y: 0, z: 0, h: 0, vx: 0, vz: 0, speed: 0, air: 0, vAir: 0, lean: 0, pitch: 0, onRoad: true, node: -1, edge: -1, state: STATE.STOPPED, trick: 0, boost: 1, grade: 0 };
  const sf = {}, col = {}, vmax = kind === 'skater' ? 17 : 22; let held = 0;
  const settle = () => { world.surface(s.x, s.z, cos(s.h), sin(s.h), sf); s.y = sf.y; s.onRoad = sf.onRoad; s.node = sf.node; s.edge = sf.edge; s.grade = sf.grade; };
  const api = {
    s,
    place(x, z, h, speed = 0) { s.x = x; s.z = z; s.h = h; s.speed = speed; s.vx = cos(h) * speed; s.vz = sin(h) * speed; s.air = s.vAir = s.lean = 0; s.state = STATE.RIDE; held = 0; settle(); },
    step(i, env, emit) {
      const press = i.btn & ~held; held = i.btn;
      if (press & BTN.RESPAWN) { const r = world.nearestRoad(s.x, s.z, 500); if (r) { api.place(r.x, r.z, s.h, 0); emit(EV.RESPAWN); } }
      const st = i.steer / 127, th = i.thr / 127; let v = s.speed;
      s.h = wrap(s.h + st * 1.9 / (1 + v / 12) * clamp(v / 2 + 0.3, 0, 1) * DT); s.lean += (st * 0.4 - s.lean) * 0.12;
      const y0 = s.y + s.air, a = (th > 0 ? th * 3.2 * clamp(1 - v / 8, 0, 1) : th * 6) - 9.8 * s.grade * 0.8 - 0.15 - 0.012 * v * v * (s.onRoad ? 1 : 4) + (i.btn & BTN.BOOST ? 3 : 0);
      if (s.air <= 0) v = clamp(v + a * DT, 0, vmax);
      const k = s.air > 0 ? 0 : 1 - exp(-7 * DT), dx = cos(s.h), dz = sin(s.h);
      s.vx += (dx * v - s.vx) * k; s.vz += (dz * v - s.vz) * k;
      world.collide(s.x + s.vx * DT, s.z + s.vz * DT, 0.5, col); s.x = col.x; s.z = col.z;
      if (col.hits) { const n = s.vx * col.nx + s.vz * col.nz; if (n < 0) { s.vx -= n * col.nx; s.vz -= n * col.nz; if (n < -2) emit(EV.WALL_HIT, -n); } }
      settle();
      if (s.air > 0 || s.vAir > 0) { s.vAir -= 9.8 * DT; s.air = y0 + s.vAir * DT - s.y; if (s.air <= 0) { emit(EV.LAND, -s.vAir, 1); s.air = 0; s.vAir = 0; } }
      else if (press & BTN.JUMP) { s.vAir = 3.6; s.air = 0.01; emit(EV.JUMP, 3.6); }
      s.speed = Math.sqrt(s.vx * s.vx + s.vz * s.vz); s.state = s.air > 0 ? STATE.AIR : s.speed < 0.3 ? STATE.STOPPED : STATE.RIDE;
    },
    save() { const o = new Float64Array(KEYS.length + 1); KEYS.forEach((k, n) => { o[n] = s[k]; }); o[KEYS.length] = held; return o; },
    load(o) { KEYS.forEach((k, n) => { s[k] = o[n]; }); held = o[KEYS.length]; settle(); },
    hash() { return hashArray(HASH0, api.save()); },
  };
  return api;
}

export function createScore() {
  const c = { total: 0, combo: 0, pending: 0, multiplier: 1, label: '', bestCombo: 0, tricks: 0,
    on(type) { if (type === EV.LAND) { c.total += 50; c.tricks++; } }, step() {}, bank() { return 0; }, add(n) { c.total += n; },
    save: () => Float64Array.of(c.total, c.tricks), load(o) { c.total = o[0]; c.tricks = o[1]; }, hash: () => hashInt(hashInt(HASH0, c.total), c.tricks) };
  return c;
}

const empty = () => { let steps = 0, h = HASH0; return { n: 0, step(ev = []) { steps++; for (const e of ev) h = hashInt(h, e.seq + e.tick * 7); }, view: (i, a, out) => out, near(x, z, r, out) { out.length = 0; return out; }, save: () => Float64Array.of(steps, h), load(o) { steps = o[0]; h = o[1]; }, hash: () => hashInt(h, steps) }; };
/// No cars yet.
export const createTraffic = () => empty();
/// No NPC skaters yet.
export const createNpc = () => empty();
