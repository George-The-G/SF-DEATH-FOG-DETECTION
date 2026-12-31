/* Made-up falls: how he is thrown off, the ride down, and what it did to him. Used by the training, the tests and the page. */
import { createTumble, PELVIS, CHEST, HEAD, SHIN, FOOT, PARTS, SPOT, SPOTS, HEADS, GLOVES, PADS } from '../../../site/v3/game/skater/tumble.js';
import { createReflex, standing, SAYS, SEES } from '../../../site/v3/game/skater/reflex.js';

export function rng(seed) { let a = (seed * 2654435761) >>> 0 || 1; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
/** The ways off a board. Every one is only a push: which way he goes on, how his feet are stopped, how he turns. toes: 1 over his toes, -1 over his heels. */
export const KINDS = {
  'high side': (r) => ({ v: 7 + 9 * r(), low: 0.5 + 0.3 * r(), toes: r() < 0.65 ? 1 : -1, across: 1, trip: 0.75 + 0.35 * r(), up: 0.4 + 1.6 * r() }),
  'low side': (r) => ({ v: 6 + 9 * r(), low: 0.45 + 0.25 * r(), toes: r() < 0.5 ? 1 : -1, across: 1, trip: -(0.25 + 0.4 * r()), up: 0 }),
  'stopped board': (r) => ({ v: 3 + 9 * r(), low: 0.6 + 0.35 * r(), toes: 0, across: 0, trip: 0.5 + 0.5 * r(), up: 0.3 * r() }),
  'bad landing': (r) => ({ v: 3 + 9 * r(), low: 0.7 + 0.2 * r(), toes: r() < 0.5 ? 1 : -1, across: r() < 0.5 ? 0.5 : 0, trip: -0.4 + 0.9 * r(), up: -1 - 3 * r(), air: 0.1 + 0.5 * r() }),
  'step off': (r) => ({ v: 0.5 + 5 * r(), low: 0.85 + 0.1 * r(), toes: r() < 0.5 ? 1 : -1, across: 0.3 * r(), trip: 0.15 * r(), up: 0 }),
  'backwards': (r) => ({ v: 2 + 8 * r(), low: 0.7 + 0.25 * r(), toes: -1, across: 1, trip: 0.45 + 0.4 * r(), up: 0.5 * r() }),
  'hit by a car': (r) => ({ v: 2 + 8 * r(), low: 0.7 + 0.25 * r(), toes: r() < 0.5 ? 1 : -1, across: 0.5, trip: 0.1, up: 0, knock: 250 + 500 * r() }),
  'into a wall': (r) => ({ v: 5 + 9 * r(), low: 0.6 + 0.3 * r(), toes: r() < 0.5 ? 1 : -1, across: 0.4 * r(), trip: 0.1, up: 0, wall: 0.7 }),
};
export const KIND = Object.keys(KINDS);

/** A fall: { kind, v m/s, low m (hips over the board), toes, across (0 he goes along the board, 1 to the side of it), trip (how much sooner his feet stop than he does), up m/s, slope, side slope, stance }. */
export function makeFall(seed, kind = null) { const r = rng(seed); for (let i = 0; i < 3; i++) r(); const k = kind || KIND[Math.floor(r() * KIND.length)]; return { seed, kind: k, stance: r() < 0.5 ? 1 : -1, slope: 0.02 + 0.13 * r(), side: (r() - 0.5) * 0.08, crooked: (r() - 0.5) * 0.5, pitch: 0.2 + 0.5 * r(), arms: r(), ...KINDS[k](r) }; }

/** Puts the body down the way fall f has him, going along +x. */
export function throwOff(body, reflex, f) {
  const n = Math.sqrt(1 + f.slope * f.slope + f.side * f.side), g = body.planes[0]; g.x = g.y = g.z = 0; g.nx = f.slope / n; g.ny = 1 / n; g.nz = f.side / n; body.planes.length = 1; body.posts.length = 0;
  // where his chest faces: going along the board he looks over his shoulder at the way he goes; across it, over his toes (0) or his heels (180)
  const along = -Math.PI / 2 * f.stance, over = f.toes >= 0 ? 0 : Math.PI, d = Math.atan2(Math.sin(over - along), Math.cos(over - along)), yaw = along + d * f.across + f.crooked, air = f.air || 0, face = [Math.cos(yaw), Math.sin(yaw)], rt = [-face[1], face[0]];
  const gy = (x, z) => -(g.nx * x + g.nz * z) / g.ny, foot = (s) => { const x = rt[0] * s * 0.26, z = rt[1] * s * 0.26; return [x, gy(x, z) + 0.115 + 0.075 + air, z]; }, back = f.trip < 0 ? f.trip * 0.9 : 0; // a low side: his weight hangs behind the board he pushes ahead
  const hips = [back * 0.5 - face[0] * 0.08, gy(0, 0) + 0.19 + air + f.low, -face[1] * 0.08], p = standing({ yaw, feet: [foot(-1), foot(1)], hips, pitch: f.pitch * (1.3 - f.low), side: 0, twist: -f.stance * 0.35 * (1 - f.across), arms: [[0.5 + 0.7 * f.arms, 0.3, 0.7], [0.9 - 0.6 * f.arms, 0.5, 0.9]] });
  const down = -f.v * g.nx / g.ny; body.place(p.q, ...hips, f.v, down + f.up, 0); // turning over: the feet stop, the head goes on
  const c = body.middle([0, 0, 0]), h = Math.max(0.4, c[1] - foot(0)[1]), w = -(f.trip * Math.min(f.v, 9)) / (h + 0.35) * 0.62; for (let i = 0; i < PARTS; i++) { const y = body.P[i * 3 + 1] - c[1], x = body.P[i * 3] - c[0]; body.V[i * 3] += -w * y; body.V[i * 3 + 1] += w * x; body.W[i * 3 + 2] += w; }
  if (f.knock) { const s = f.crooked > 0 ? 1 : -1; body.knock(PELVIS, f.knock * 0.3, f.knock * 0.15, s * f.knock * 0.5); body.knock(FOOT - 2, 0, 0, s * f.knock * 0.06); }
  if (f.wall != null) body.planes.push({ x: f.wall, y: 0, z: 0, nx: -Math.cos(f.crooked), ny: 0, nz: Math.sin(f.crooked), vx: 0, vz: 0, rub: 1 });
  reflex.start(f.stance > 0 ? 0 : 1);
}

/* What a knock is worth, by where: the most a part stands without harm (N), and how much it counts */
export const HURT = { head: [350, 9], chest: [1400, 2.5], back: [1600, 2.5], shoulder: [1500, 1.6], seat: [2600, 0.8], elbow: [700, 1.2], glove: [2600, 0.35], pad: [4200, 0.25], ankle: [1800, 0.5], shoe: [6000, 0.1] };
/** How bad this tick was: { all, head, trunk, skin }. skin: cloth and skin dragged over the road. */
export function hurts(body, o) {
  o.all = o.head = o.trunk = o.skin = 0; for (let s = 0; s < SPOTS; s++) { const name = SPOT[s].name, [safe, much] = HURT[name], x = body.hit[s] / safe, c = much * x * x * (x > 1 ? 1 : 0.25); if (name === 'head') o.head += c; else if (name === 'chest' || name === 'back' || name === 'shoulder') o.trunk += c; o.all += c; if (body.rub[s] > 20 && name !== 'glove' && name !== 'pad' && name !== 'shoe') { const p = SPOT[s].part * 3, v = Math.hypot(body.V[p], body.V[p + 2]); o.skin += (body.rub[s] / 400) * v * (name === 'head' ? 3 : 1) * 0.05; } } o.all += o.skin; return o;
}
/** One whole fall. mind(see, say): fills say. each(body, k): after every tick. */
export function ride(body, reflex, f, mind = null, ticks = 180, each = null) {
  throwOff(body, reflex, f); const say = new Float64Array(SAYS), see = new Float64Array(SEES), o = {}, sum = { cost: 0, head: 0, trunk: 0, skin: 0, bang: 0, first: '', out: 0, feet: 0 };
  for (let k = 0; k < ticks; k++) { if (mind && k % 2 === 0) { reflex.sense(see); mind(see, say); } reflex.act(say); body.step(); hurts(body, o); sum.cost += o.all; sum.head += o.head; sum.trunk += o.trunk; sum.skin += o.skin; sum.bang = Math.max(sum.bang, body.hit[HEADS]); if (each) each(body, k, reflex); if (!sum.first) for (let s = 0; s < 15; s++) if (body.hit[s] > 60) { sum.first = SPOT[s].name; break; } }
  sum.feet = body.P[1] - (-(body.planes[0].nx * body.P[0] + body.planes[0].nz * body.P[2]) / body.planes[0].ny) > 0.7 ? 1 : 0; sum.stun = reflex.m.stun; sum.harm = reflex.m.hurt; return sum;
}
export { createTumble, createReflex };
