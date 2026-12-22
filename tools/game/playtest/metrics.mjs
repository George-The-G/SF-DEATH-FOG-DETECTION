/* Numbers that say something about how drifting feels, from a per-tick record of the rider. No DOM and no Node. */
import { wrap } from './bots.mjs';
const DEG = 180 / Math.PI, HZ = 60;

/** Degrees between where the board points and where it travels, -90..90; riding backwards counts as straight. */
export function slipDeg(s) {
  if (Math.hypot(s.vx, s.vz) < 1.5) return 0;
  let a = wrap((s.yaw ?? s.h) - Math.atan2(s.vz, s.vx)) * DEG;
  if (a > 90) a -= 180; else if (a < -90) a += 180;
  return a;
}
export const sample = (s) => ({ x: s.x, y: s.y, z: s.z, v: s.speed, slip: slipDeg(s), state: s.state, onRoad: !!s.onRoad, air: s.air || 0, node: s.node ?? -1 });

/** Stretches of at least 0.25 s with the board more than 12 degrees sideways, bridging gaps under 0.1 s. */
export function drifts(T) {
  const out = []; let a = -1, last = -1;
  for (let i = 0; i <= T.length; i++) {
    const on = i < T.length && Math.abs(T[i].slip) > 12 && T[i].state !== 4 && T[i].state !== 1;
    if (on) { if (a < 0) a = i; last = i; } else if (a >= 0 && (i === T.length || i - last > 6)) { if (last - a >= 15) out.push({ a, b: last }); a = -1; }
  }
  return out.map(({ a, b }) => {
    let peak = 0, flips = 0; for (let i = a; i <= b; i++) { peak = Math.max(peak, Math.abs(T[i].slip)); if (i > a && Math.sign(T[i].slip) !== Math.sign(T[i - 1].slip)) flips++; }
    const fell = T.slice(b, b + 45).some((p) => p.state === 4);
    return { at: a / HZ, secs: (b - a) / HZ, peak, kept: T[b].v / Math.max(0.1, T[a].v), flips, fell };
  });
}

/** Speed out of each corner as a share of speed in, 12 m either side of the turn. corners = path distances; prog = path distance per tick. */
export function cornerSpeed(T, prog, corners) {
  const when = (s) => prog.findIndex((p) => p >= s);
  return corners.map((c) => { const i = when(c - 12), o = when(c + 12); return i < 0 || o < 0 ? null : { in: T[i].v, out: T[o].v, kept: T[o].v / Math.max(0.1, T[i].v), secs: (o - i) / HZ }; }).filter(Boolean);
}

/** Height jumps the street itself puts under the rider: change in ground height not explained by a steady slope. Metres per tick. */
export function seams(T, limit = 0.05) {
  const out = [];
  for (let i = 2; i < T.length; i++) {
    const step = Math.hypot(T[i].x - T[i - 1].x, T[i].z - T[i - 1].z); if (step > 1.5) continue; // a respawn, not a ride
    const d = T[i].y - T[i - 1].y - (T[i - 1].y - T[i - 2].y); if (Math.abs(d) > limit) out.push({ tick: i, x: +T[i].x.toFixed(1), z: +T[i].z.toFixed(1), step: +d.toFixed(3), node: T[i].node, onRoad: T[i].onRoad });
  }
  return out;
}

const CAUSE = { 1: 'landing', 2: 'wobble', 3: 'wall', 4: 'car' }; // EV.BAIL's second value
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
export function summarize(T, { events = [], prog = null, corners = [], score = null, finished = null } = {}) {
  const secs = T.length / HZ, D = drifts(T), C = prog ? cornerSpeed(T, prog, corners) : [], count = (t) => events.filter((e) => e[1] === t).length;
  let falls = 0; for (let i = 1; i < T.length; i++) if (T[i].state === 4 && T[i - 1].state !== 4) falls++;
  const causes = {}; for (const e of events) if (e[1] === 'bail') { const k = CAUSE[e[3]] || 'other'; causes[k] = (causes[k] || 0) + 1; }
  return {
    finished, secs, meanSpeed: mean(T.map((p) => p.v)), topSpeed: T.reduce((m, p) => Math.max(m, p.v), 0), falls, fallsPerMin: falls / secs * 60,
    drifts: D.length, driftSecs: D.reduce((m, d) => m + d.secs, 0), driftPeak: mean(D.map((d) => d.peak)), driftKept: mean(D.map((d) => d.kept)), driftFalls: D.filter((d) => d.fell).length,
    cornerKept: mean(C.map((c) => c.kept)), cornerSecs: mean(C.map((c) => c.secs)), wallHits: count('wall_hit'), respawns: count('respawn'),
    offRoad: T.filter((p) => !p.onRoad).length / T.length, seams: seams(T).length, score, causes,
  };
}
