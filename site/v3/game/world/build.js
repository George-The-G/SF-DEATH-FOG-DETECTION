/* The build rules for every made object of a level: towers, poles, posts, signs. An object is described once, as parts and places to hold something, and that description is
   both drawn (render/parts.js) and checked (faults). No DOM, no three.js, deterministic. How to add an object: docs/BUILD_RULES.md.

     object: { parts: [{ a: [x, y, z], b: [x, y, z], w, w2?, c }], holds: { name: [x, y, z] } }     metres; a part is a square bar from a to b, w wide (w2 at b), c its colour
     link:   { from: [object, name], to: [object, name], ... }                                       a wire, chain or rail between two holds. It has no coordinates of its own. */

import { hypot } from '../core/dmath.js';

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], clamp = (v) => Math.min(1, Math.max(0, v));

/// Least distance between the segments a-b and c-d.
export function gap(a, b, c, d) {
  const u = sub(b, a), v = sub(d, c), w = sub(a, c), A = dot(u, u), B = dot(u, v), C = dot(v, v), D = dot(u, w), E = dot(v, w), den = A * C - B * B;
  const at = (s, t) => hypot(w[0] + u[0] * s - v[0] * t, w[1] + u[1] * s - v[1] * t, w[2] + u[2] * s - v[2] * t), t0 = (s) => (C > 1e-12 ? clamp((B * s + E) / C) : 0), s0 = (t) => (A > 1e-12 ? clamp((B * t - D) / A) : 0);
  let best = Infinity; for (const s of [den > 1e-9 ? clamp((B * E - C * D) / den) : 0, 0, 1]) { const t = t0(s); best = Math.min(best, at(s0(t), t)); } return best;
}

const TOUCH = 0.05; // m two parts may miss each other by, beyond their own thickness

/// What is wrong with an object, as sentences; [] if nothing. ground(x, z): height of the ground.
/// Rules: it stands on the ground, every part is joined to it through other parts, and every hold is on a part.
export function faults({ parts, holds = {} }, ground) {
  const out = [], on = new Set(), wide = (p) => Math.max(p.w, p.w2 ?? p.w) / 2;
  parts.forEach((p, i) => { if ([...p.a, ...p.b, p.w].some((v) => !Number.isFinite(v))) out.push(`part ${i} has no place`); for (const e of [p.a, p.b]) if (e[1] <= ground(e[0], e[2]) + TOUCH) on.add(i); });
  if (!on.size) out.push('it does not stand on the ground');
  for (const queue = [...on]; queue.length;) { const p = parts[queue.pop()]; parts.forEach((q, j) => { if (!on.has(j) && gap(p.a, p.b, q.a, q.b) <= wide(p) + wide(q) + TOUCH) { on.add(j); queue.push(j); } }); }
  parts.forEach((p, i) => { if (!on.has(i)) out.push(`part ${i} floats at ${p.a.map((v) => v.toFixed(1))}`); });
  for (const [k, h] of Object.entries(holds)) if (!parts.some((p) => gap(p.a, p.b, h, h) <= wide(p) + TOUCH)) out.push(`hold ${k} is not on the object`);
  return out;
}

/// What is wrong with the links between objects: each starts and ends at a hold that exists, on two different objects, and a hold has at most one link to each other object.
export function linkFaults(links, objects) {
  const out = [], had = new Set();
  links.forEach(({ from, to }, i) => {
    for (const [o, name] of [from, to]) if (!objects[o] || !objects[o].holds[name]) out.push(`link ${i} ends at no hold: ${o}/${name}`);
    if (from[0] === to[0]) out.push(`link ${i} goes back to its own object`);
    for (const k of [`${from}>${to[0]}`, `${to}>${from[0]}`]) { if (had.has(k)) out.push(`link ${i} shares a hold with another one of the same span`); had.add(k); }
  });
  return out;
}

/// What is wrong with a strip along the road (a curb, a rail, a wall): line: [{ x, y, z, h }]. It rests on the ground all along, has no holes longer than step, and is nowhere without height.
export function stripFaults(line, ground, step) {
  const out = []; if (line.length < 2) out.push('it is a single point');
  line.forEach((p, i) => {
    const up = p.y - ground(p.x, p.z, p.y); if (!(Math.abs(up) < 0.25)) out.push(`point ${i} is ${up.toFixed(2)} m off the ground`); if (!(p.h > 0)) out.push(`point ${i} has no height`);
    if (i && hypot(p.x - line[i - 1].x, p.z - line[i - 1].z) > step * 1.5) out.push(`a hole after point ${i - 1}`);
  });
  return out;
}
