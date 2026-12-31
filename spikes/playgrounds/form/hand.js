/* Form check: George takes hold of a joint and puts the skater where he should be. Bones keep their length, his feet stay on the board, and what hangs on a joint goes with it. No DOM.
     pull(frame, grip, to)      a new kept tick with that joint as near to `to` as it can go. Points are as ride.js keeps them: along the board, up, out to the right of it
     GRIPS                      what can be taken hold of, the part of the body it belongs to, and with which part chosen it shows (always, if none is named) */
import { J, BONE } from '../../../site/v3/game/render/rig.js';
import { joints, faceOf, topOf, setFace, get } from './ride.js';

const UP = ['CHEST', 'SHN', 'SHT', 'HEAD', 'ELBN', 'ELBT', 'HANDN', 'HANDT'], LOW = 0.03, LEG = [BONE.thigh, BONE.shin], ARM = [BONE.upper, BONE.fore];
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
const reach = (root, end, [l1, l2]) => { const way = sub(end, root), d = long(way), r = Math.max(Math.abs(l1 - l2) + 0.03, Math.min(l1 + l2 - 1e-3, d)); return add(root, unit(way), r); };

export function grabbed(f, grip) { const j = joints(f), at = (n) => [...j.subarray(J[n] * 3, J[n] * 3 + 3)]; return grip === 'LOOK' ? add(at('HEAD'), [Math.cos(faceOf(f)), 0, Math.sin(faceOf(f))], 0.3) : at(grip); }
export function pull(f0, grip, to) {
  const f = f0.slice(), j = joints(f), at = (n) => [...j.subarray(J[n] * 3, J[n] * 3 + 3)], put = (n, v) => j.set(v, J[n] * 3), s = grip.at(-1), top = topOf(f);
  const leg = (e, near) => put(`KNEE${e}`, middle(at(`HIP${e}`), at(`ANK${e}`), LEG, near)), fits = (e) => long(sub(at(`HIP${e}`), at(`ANK${e}`))) <= LEG[0] + LEG[1] - 1e-3;
  /* as far towards it as both legs reach */
  const legsAllow = (go) => { const back = j.slice(), knees = ['N', 'T'].map((e) => at(`KNEE${e}`)), most = ['N', 'T'].map((e) => Math.max(LEG[0] + LEG[1] - 1e-3, long(sub(at(`HIP${e}`), at(`ANK${e}`))))), ok = () => ['N', 'T'].every((e, i) => long(sub(at(`HIP${e}`), at(`ANK${e}`))) <= most[i] + 1e-6); let a = 0, b = 1; go(1); if (!ok()) { for (let i = 0; i < 14; i++) { const m = (a + b) / 2; j.set(back); go(m); if (ok()) a = m; else b = m; } j.set(back); go(a); } ['N', 'T'].forEach((e, i) => { if (fits(e) || a < 1) leg(e, knees[i]); }); };
  const swing = (about, names, r) => { const o = at(about); for (const n of names) put(n, add(o, r(sub(at(n), o)))); }, tip = (r) => { if (top) top.set(r([...top])); };
  if (grip === 'LOOK') { const d = sub(to, at('HEAD')); if (Math.hypot(d[0], d[2]) > 0.02) setFace(f, Math.atan2(d[2], d[0])); }
  else if (grip.startsWith('HAND')) { const root = at(`SH${s}`), near = at(`ELB${s}`), end = reach(root, [to[0], Math.max(LOW, to[1]), to[2]], ARM); put(grip, end); put(`ELB${s}`, middle(root, end, ARM, near)); }
  else if (grip.startsWith('ELB')) { const root = at(`SH${s}`), was = at(grip), now = add(root, unit(sub(to, root), unit(sub(was, root))), ARM[0]); put(grip, now); put(`HAND${s}`, add(at(`HAND${s}`), sub(now, was))); }
  else if (grip.startsWith('KNEE')) leg(s, to);
  else if (grip.startsWith('SH')) { const o = at('CHEST'), r = turning(sub(at(grip), o), sub(to, o)); for (const e of ['N', 'T']) { const was = at(`SH${e}`), d = sub(add(o, r(sub(was, o))), was); for (const n of ['SH', 'ELB', 'HAND']) put(n + e, add(at(n + e), d)); } }
  else if (grip === 'CHEST') { const o = at('HIPS'), r = turning(sub(at('CHEST'), o), sub(to, o)); swing('HIPS', UP, r); tip(r); }
  else if (grip === 'HEAD') { const o = at('CHEST'), r = turning(sub(at('HEAD'), o), sub(to, o)); swing('CHEST', ['HEAD'], r); tip(r); }
  else if (grip === 'HIPS') { const d = sub(to, at('HIPS')); legsAllow((k) => { for (const n of ['HIPS', 'HIPN', 'HIPT', ...UP]) put(n, add(at(n), d, k)); }); }
  else if (grip.startsWith('HIP')) { const o = at('HIPS'), was = sub(at(grip), o), goal = sub(to, o); legsAllow((k) => { const r = turning(was, add(was.map((v) => v * (1 - k)), unit(goal, unit(was)), k * long(was))); swing('HIPS', ['HIPN', 'HIPT'], r); }); }
  else if (grip.startsWith('ANK')) { const d = sub(to, at(grip)); d[1] = 0; legsAllow((k) => { for (const n of [grip, `TOE${s}`]) put(n, add(at(n), d, k)); }); }
  else if (grip.startsWith('TOE')) { const o = at(`ANK${s}`), was = sub(at(grip), o), d = sub(to, o), r = Math.hypot(was[0], was[2]), l = Math.hypot(d[0], d[2]); if (l > 0.01) put(grip, add(o, [(d[0] / l) * r, was[1], (d[2] / l) * r])); }
  return f;
}
