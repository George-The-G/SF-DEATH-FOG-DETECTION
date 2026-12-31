/* Form check: George takes hold of a joint and puts the skater where he should be. Bones keep their length, his feet stay on the board, and what hangs on a joint goes with it. No DOM.
     pull(frame, grip, to)      a new kept tick with that joint as near to `to` as it can go. Points are as ride.js keeps them: along the board, up, out to the right of it
     GRIPS                      what can be taken hold of, the part of the body it belongs to, and with which part chosen it shows (always, if none is named) */
import { J, BONE } from '../../../site/v3/game/render/rig.js';
import { joints, faceOf, topOf, setFace, get } from './ride.js';

const UP = ['CHEST', 'SHN', 'SHT', 'HEAD', 'ELBN', 'ELBT', 'HANDN', 'HANDT'], LOW = 0.03, FLOOR = 0.2, TRUNK = ['HIPS', 'CHEST', 'SHN', 'SHT', 'HEAD'], LEG = [BONE.thigh, BONE.shin], ARM = [BONE.upper, BONE.fore];
export const GRIPS = { HEAD: ['head'], LOOK: ['head', 'head'], CHEST: ['back'], SHN: ['shoulders'], SHT: ['shoulders'], ELBN: ['armN'], ELBT: ['armT'], HANDN: ['armN'], HANDT: ['armT'], HIPS: ['hips'], HIPN: ['hips', 'hips'], HIPT: ['hips', 'hips'], KNEEN: ['legN'], KNEET: ['legT'], ANKN: ['feet', 'feet'], ANKT: ['feet', 'feet'], TOEN: ['feet', 'feet'], TOET: ['feet', 'feet'] };
/** The part a grip belongs to; front and back go by the side that leads. */
export const partOf = (grip, f) => { const p = GRIPS[grip][0], s = p.at(-1); return s === 'N' || s === 'T' ? p.slice(0, -1) + ((s === 'N') === !get(f, 'fakie') ? 'F' : 'R') : p; };

const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], sub = (a, b) => add(a, b, -1), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], long = (a) => Math.hypot(...a), cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a, or = [0, 1, 0]) => { const l = long(a); return l > 1e-6 ? a.map((v) => v / l) : or; };
/* the shortest turn that takes direction a to b */
function turning(a, b) { const u = unit(a), w = unit(b, u), c = dot(u, w); let n = cross(u, w), s = long(n); if (s < 1e-6) { if (c > 0) return (v) => v; n = cross(u, Math.abs(u[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]); s = 0; } n = unit(n); return (v) => add(add(v.map((q) => q * c), cross(n, v), s), n, dot(n, v) * (1 - c)); }
/* the joint between two bones, on the side where `near` is */
function middle(root, end, [l1, l2], near) {
  const way = sub(end, root), d = Math.min(l1 + l2, Math.max(1e-4, long(way))), u = unit(way), along = Math.max(-l1, Math.min(l1, (l1 * l1 - l2 * l2 + d * d) / (2 * d))), out = Math.sqrt(Math.max(0, l1 * l1 - along * along)); let side = sub(near, root); side = add(side, u, -dot(side, u));
  if (long(side) < 1e-4) side = cross(u, Math.abs(u[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]); return add(add(root, u, along), unit(side), out);
}
/* the same for an elbow or a knee, turned upwards just as far as keeps it out of the road */
function bent(root, end, bones, near) { const e = middle(root, end, bones, near); if (e[1] >= LOW) return e; const mid = root.map((v, i) => (v + end[i]) / 2), side = unit(sub(e, mid)); let a = 0, b = 1; const with1 = (k) => middle(root, end, bones, add(add(mid, side, 1 - k), [0, 1, 0], k)); for (let i = 0; i < 16; i++) { const m = (a + b) / 2; if (with1(m)[1] >= LOW) b = m; else a = m; } return with1(b); }
const reach = (root, end, [l1, l2]) => { const way = sub(end, root), d = long(way), r = Math.max(Math.abs(l1 - l2) + 0.03, Math.min(l1 + l2 - 1e-3, d)); return add(root, unit(way), r); };

export function grabbed(f, grip) { const j = joints(f), at = (n) => [...j.subarray(J[n] * 3, J[n] * 3 + 3)]; return grip === 'LOOK' ? add(at('HEAD'), [Math.cos(faceOf(f)), 0, Math.sin(faceOf(f))], 0.3) : at(grip); }
export function pull(f0, grip, to) {
  const f = f0.slice(), j = joints(f), at = (n) => [...j.subarray(J[n] * 3, J[n] * 3 + 3)], put = (n, v) => j.set(v, J[n] * 3), s = grip.at(-1), top = topOf(f);
  const leg = (e, near) => put(`KNEE${e}`, bent(at(`HIP${e}`), at(`ANK${e}`), LEG, near)), fits = (e) => long(sub(at(`HIP${e}`), at(`ANK${e}`))) <= LEG[0] + LEG[1] - 1e-3;
  /* as far towards it as both legs reach */
  const legsAllow = (go) => { const back = j.slice(), legs = ['N', 'T'].map((e) => [at(`ANK${e}`), sub(at(`HIP${e}`), at(`ANK${e}`)), sub(at(`KNEE${e}`), at(`ANK${e}`))]), most = ['N', 'T'].map((e) => Math.max(LEG[0] + LEG[1] - 1e-3, long(sub(at(`HIP${e}`), at(`ANK${e}`))))), ok = () => ['N', 'T'].every((e, i) => long(sub(at(`HIP${e}`), at(`ANK${e}`))) <= most[i] + 1e-6); let a = 0, b = 1; go(1); if (!ok()) { for (let i = 0; i < 14; i++) { const m = (a + b) / 2; j.set(back); go(m); if (ok()) a = m; else b = m; } j.set(back); go(a); } ['N', 'T'].forEach((e, i) => { if (fits(e) || a < 1) leg(e, add(at(`ANK${e}`), turning(legs[i][1], sub(at(`HIP${e}`), at(`ANK${e}`)))(legs[i][2]))); }); }; // the knee turns with the leg, so it does not flip to the other side
  const swing = (about, names, r) => { const o = at(about); for (const n of names) put(n, add(o, r(sub(at(n), o)))); }, tip = (r) => { if (top) top.set(r([...top])); };
  const clear = () => TRUNK.every((n) => at(n)[1] >= FLOOR);
  if (grip === 'LOOK') { const d = sub(to, at('HEAD')); if (Math.hypot(d[0], d[2]) > 0.02) setFace(f, Math.atan2(d[2], d[0])); }
  else if (grip.startsWith('HAND')) { const root = at(`SH${s}`), near = at(`ELB${s}`), was = at(grip), end = reach(root, [to[0], Math.max(LOW, to[1]), to[2]], ARM); put(grip, end); put(`ELB${s}`, bent(root, end, ARM, add(root, turning(sub(was, root), sub(end, root))(sub(near, root))))); }
  else if (grip.startsWith('ELB')) { const root = at(`SH${s}`), was = at(grip), now = add(root, unit(sub(to, root), unit(sub(was, root))), ARM[0]); put(grip, now); put(`HAND${s}`, add(at(`HAND${s}`), sub(now, was))); }
  else if (grip.startsWith('KNEE')) leg(s, to);
  else if (grip.startsWith('SH')) { const o = at('CHEST'), r = turning(sub(at(grip), o), sub(to, o)); for (const e of ['N', 'T']) { const was = at(`SH${e}`), d = sub(add(o, r(sub(was, o))), was); for (const n of ['SH', 'ELB', 'HAND']) put(n + e, add(at(n + e), d)); } }
  else if (grip === 'CHEST') { const o = at('HIPS'), from = sub(at('CHEST'), o), down = j.slice(); let r; const go = (up) => { j.set(down); r = turning(from, sub(add(to, [0, up, 0]), o)); swing('HIPS', UP, r); return clear(); }; if (!go(0)) { let a = 0, b = 3; for (let i = 0; i < 16; i++) { const m = (a + b) / 2; if (go(m)) b = m; else a = m; } go(b); } tip(r); }
  else if (grip === 'HEAD') { const o = at('CHEST'), r = turning(sub(at('HEAD'), o), sub(to, o)); swing('CHEST', ['HEAD'], r); tip(r); }
  else if (grip === 'HIPS') { const d = sub(to, at('HIPS')); d[1] = Math.max(d[1], Math.min(0, Math.max(...TRUNK.map((n) => FLOOR - at(n)[1])))); legsAllow((k) => { for (const n of ['HIPS', 'HIPN', 'HIPT', ...UP]) put(n, add(at(n), d, k)); }); }
  else if (grip.startsWith('HIP')) { const o = at('HIPS'), was = sub(at(grip), o), goal = sub(to, o); legsAllow((k) => { const r = turning(was, add(was.map((v) => v * (1 - k)), unit(goal, unit(was)), k * long(was))); swing('HIPS', ['HIPN', 'HIPT'], r); }); }
  else if (grip.startsWith('ANK')) { const d = sub(to, at(grip)); d[1] = 0; legsAllow((k) => { for (const n of [grip, `TOE${s}`]) put(n, add(at(n), d, k)); }); }
  else if (grip.startsWith('TOE')) { const o = at(`ANK${s}`), was = sub(at(grip), o), d = sub(to, o), r = Math.hypot(was[0], was[2]), l = Math.hypot(d[0], d[2]); if (l > 0.01) put(grip, add(o, [(d[0] / l) * r, was[1], (d[2] / l) * r])); }
  /* a hand that would go into the road lies on it */
  for (const e of ['N', 'T']) { const h = at(`HAND${e}`), low = Math.min(LOW, joints(f0)[J[`HAND${e}`] * 3 + 1]); if (h[1] < low - 1e-6 || at(`ELB${e}`)[1] < Math.min(LOW, joints(f0)[J[`ELB${e}`] * 3 + 1]) - 1e-6) { const root = at(`SH${e}`), y = root[1] - Math.max(low, h[1]), flatly = Math.hypot(h[0] - root[0], h[2] - root[2]), far = Math.sqrt(Math.max(0, (ARM[0] + ARM[1] - 1e-3) ** 2 - y * y)), k = flatly > 1e-6 ? Math.min(1, far / flatly) : 1, end = reach(root, [root[0] + (h[0] - root[0]) * k, Math.max(low, h[1]), root[2] + (h[2] - root[2]) * k], ARM); put(`HAND${e}`, end); put(`ELB${e}`, bent(root, end, ARM, at(`ELB${e}`))); } }
  return f;
}
