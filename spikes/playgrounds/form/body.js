/* Form check: the parts of the body George can point at, what can be off about them, and their angles in plain numbers. No DOM.
   All angles are against the ROAD, which runs straight down the hill (+x): 0 is square to it, chest down the road; + is turned to the right. "Front" is the side that leads. */
import { J } from '../../../site/v3/game/render/rig.js';
import { get, joints, faceOf } from './ride.js';

const DEG = 180 / Math.PI, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), near = (v) => Math.round(v);
/* bones: which joints a part lies between, for lighting it up and for a tap: [from, to, half its width in m]. side: N the nose side, T the tail side; front() turns them round when he rides switch */
export const PARTS = {
  head: { name: 'Head', bones: [['HEAD', 'HEAD', 0.17]], off: ['Looks the wrong way', 'Too low', 'Too tilted'] },
  shoulders: { name: 'Shoulders', bones: [['SHN', 'SHT', 0.115]], off: ['Turned too far from the road', 'Too square to the road', 'Too tilted', 'Turn too late', 'Turn too early'] },
  back: { name: 'Back', bones: [['HIPS', 'CHEST', 0.16]], off: ['Bent too far forward', 'Too upright', 'Leans to the side', 'Too twisted'] },
  armF: { name: 'Front arm', bones: [['SHN', 'ELBN', 0.085], ['ELBN', 'HANDN', 0.085]], off: ['Too high', 'Too low', 'Too far out', 'Too close', 'Too far back', 'Too stiff'] },
  armR: { name: 'Back arm', bones: [['SHT', 'ELBT', 0.085], ['ELBT', 'HANDT', 0.085]], off: ['Too high', 'Too low', 'Too far out', 'Too close', 'Too far back', 'Too stiff'] },
  hips: { name: 'Hips', bones: [['HIPN', 'HIPT', 0.15]], off: ['Turned too far from the road', 'Too square to the road', 'Stick out', 'Too high', 'Too low'] },
  legF: { name: 'Front leg', bones: [['HIPN', 'KNEEN', 0.105], ['KNEEN', 'ANKN', 0.09]], off: ['Too straight', 'Too bent', 'Knee points out', 'Knee falls in'] },
  legR: { name: 'Back leg', bones: [['HIPT', 'KNEET', 0.105], ['KNEET', 'ANKT', 0.09]], off: ['Too straight', 'Too bent', 'Knee points out', 'Knee falls in'] },
  feet: { name: 'Feet', bones: [['ANKN', 'TOEN', 0.075], ['ANKT', 'TOET', 0.075]], off: ['Front foot angle', 'Back foot angle', 'Heel lifts', 'Stand too wide', 'Stand too narrow'] },
  board: { name: 'Board', bones: [], off: ['Turned too far', 'Not turned enough', 'Leans too much', 'Leans too little'] },
};
export const ANY = ['Moves too fast', 'Moves too slowly', 'Looks stiff', 'Looks good, keep it'];
/** The joints of a part, given which end leads. */
export function bonesOf(part, fakie = false) { const turn = (n) => (fakie && /[NT]$/.test(n) && n !== 'CHEST' ? n.slice(0, -1) + (n.endsWith('N') ? 'T' : 'N') : n), own = part === 'armF' || part === 'armR' || part === 'legF' || part === 'legR'; return PARTS[part].bones.map(([a, b, r]) => [J[own ? turn(a) : a], J[own ? turn(b) : b], r]); }

// @sec: angles
/** A joint in the road's frame: x down the road, y up from it, z to the right. About his board, so without where he is. */
function placed(f) { const j = joints(f), a = get(f, 'yaw'), c = Math.cos(a), s = Math.sin(a), out = []; for (let i = 0; i < 17; i++) out.push([j[i * 3] * c - j[i * 3 + 2] * s, j[i * 3 + 1], j[i * 3] * s + j[i * 3 + 2] * c]); return out; }
const to = (a, b) => [b[0] - a[0], b[1] - a[1], b[2] - a[2]], long = (v) => Math.hypot(...v) || 1e-6, bend = (a, b, c) => { const u = to(a, b), v = to(b, c); return Math.acos(Math.max(-1, Math.min(1, (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / long(u) / long(v)))) * DEG; };
/* where the front of a line across him looks: goofy, the chest is a quarter turn to the left of the way from his tail side to his nose side */
const faces = (n, t) => wrap(Math.atan2(n[2] - t[2], n[0] - t[0]) - Math.PI / 2) * DEG;
/** Every angle of a kept tick, in degrees and cm. */
export function measure(f) {
  const q = placed(f), at = (n) => q[J[n]], fakie = !!get(f, 'fakie'), F = fakie ? 'T' : 'N', R = fakie ? 'N' : 'T', path = get(f, 'h') * DEG, deck = 0.115, cm = (v) => near(v * 100), o = {};
  const drop = (a, b) => near(Math.asin(Math.max(-1, Math.min(1, (at(b)[1] - at(a)[1]) / long(to(at(a), at(b)))))) * DEG);
  o.shoulders = { turned: near(faces(at('SHN'), at('SHT'))), frontLower: drop('SH' + F, 'SH' + R) }; o.hips = { turned: near(faces(at('HIPN'), at('HIPT'))), frontLower: drop('HIP' + F, 'HIP' + R), high: cm(at('HIPS')[1] - deck), ahead: cm(at('HIPS')[0]), side: cm(at('HIPS')[2]) };
  o.shoulders.path = near(wrap((o.shoulders.turned - path) / DEG) * DEG); // against the way he is going at that moment
  const b = to(at('HIPS'), at('CHEST')); o.back = { bent: near(Math.acos(Math.max(-1, Math.min(1, b[1] / long(b)))) * DEG), twist: near(wrap((o.shoulders.turned - o.hips.turned) / DEG) * DEG), ahead: cm(b[0]), side: cm(b[2]) };
  o.head = { looks: near(wrap(get(f, 'yaw') + faceOf(f)) * DEG), high: cm(at('HEAD')[1] - deck), ahead: cm(at('HEAD')[0] - at('CHEST')[0]), side: cm(at('HEAD')[2] - at('CHEST')[2]) };
  for (const [k, e] of [['armF', F], ['armR', R]]) { const s = at('SH' + e), h = at('HAND' + e); o[k] = { elbow: near(bend(s, at('ELB' + e), h)), handOverShoulder: cm(h[1] - s[1]), reach: cm(Math.hypot(h[0] - s[0], h[2] - s[2])), ahead: cm(h[0] - s[0]), side: cm(h[2] - s[2]) }; }
  for (const [k, e] of [['legF', F], ['legR', R]]) { const h = at('HIP' + e), n = at('KNEE' + e), a = at('ANK' + e), y = get(f, 'yaw'), t = at('TOE' + e), foot = Math.atan2(t[2] - a[2], t[0] - a[0]), knee = Math.atan2(n[2] - a[2], n[0] - a[0]); o[k] = { knee: near(bend(h, n, a)), kneeFromFoot: cm(Math.hypot(n[0] - a[0], n[2] - a[2]) * Math.sin(wrap(knee - foot))), foot: near(Math.abs(wrap(foot - y - (fakie ? Math.PI : 0))) * DEG) }; }
  o.feet = { front: o.legF.foot, back: o.legR.foot, apart: cm(Math.hypot(at('ANKN')[0] - at('ANKT')[0], at('ANKN')[2] - at('ANKT')[2])) };
  { const j = joints(f); for (const [k, e] of [['front', F], ['back', R]]) { const a = J['ANK' + e] * 3, t = J['TOE' + e] * 3; o.feet[k + 'Turn'] = near(Math.atan2(j[t + 2] - j[a + 2], j[t] - j[a]) * DEG); o.feet[k + 'Along'] = cm(j[a]); o.feet[k + 'Across'] = cm(j[a + 2]); } } // on the board itself
  o.board = { slide: near(get(f, 'slide') * DEG), leans: near(get(f, 'tilt') * DEG), path: near(path), mph: near(get(f, 'speed') * 2.23694) }; return o;
}
const side = (d) => (Math.abs(d) < 3 ? 'square to the road' : `${Math.abs(d)}° ${d > 0 ? 'right' : 'left'} of the road`), tilt = (d) => (Math.abs(d) < 3 ? 'level' : `${d > 0 ? 'front' : 'back'} side ${Math.abs(d)}° lower`);
/** The same in a few words, for the page. */
export const SAY = {
  head: (m) => `Looks ${Math.abs(m.head.looks) < 3 ? 'down the road' : side(m.head.looks)}`, shoulders: (m) => `Chest ${side(m.shoulders.turned)}, ${tilt(m.shoulders.frontLower)}`, hips: (m) => `Hips ${side(m.hips.turned)}, ${tilt(m.hips.frontLower)}`, back: (m) => `Bent ${m.back.bent}°, twisted ${Math.abs(m.back.twist)}°`,
  armF: (m) => arm(m.armF), armR: (m) => arm(m.armR), legF: (m) => `Knee bent ${m.legF.knee}°`, legR: (m) => `Knee bent ${m.legR.knee}°`, feet: (m) => `Front foot ${m.feet.front}°, back foot ${m.feet.back}° from the board`, board: (m) => (Math.abs(m.board.slide) < 8 ? `Leans ${Math.abs(m.board.leans)}°` : `${Math.abs(m.board.slide)}° across`),
};
const arm = (a) => `Hand ${a.handOverShoulder > -3 ? 'at the shoulder or higher' : `${-a.handOverShoulder} cm below the shoulder`}, elbow bent ${a.elbow}°`;
/** Least, middle and most of every angle over a stretch of ticks. */
export function over(frames) { const all = frames.map(measure), out = {}; for (const p in all[0]) { out[p] = {}; for (const k in all[0][p]) { const v = all.map((m) => m[p][k]).sort((a, b) => a - b); out[p][k] = [v[0], v[v.length >> 1], v[v.length - 1]]; } } return out; }

// @sec: how he should be, against how he was
const lean = (a, b) => (v, u) => (Math.abs(v) < 1 ? `0${u}` : `${Math.abs(v)}${u} ${v > 0 ? a : b}`), RL = lean('right', 'left'), AB = lean('ahead', 'behind'), just = (v, u) => `${v}${u}`, ARMS = { handOverShoulder: ['Hand height, from the shoulder', ' cm', lean('above', 'below')], ahead: ['Hand forward', ' cm', AB], side: ['Hand sideways', ' cm', RL], elbow: ['Elbow bend', '°', just] }, LEGS = { knee: ['Knee bend', '°', just], kneeFromFoot: ['Knee off the line of the foot', ' cm', RL] };
/** The numbers that tell a part's place, in words George can read: [what, unit, how to say it]. */
export const TELL = {
  head: { looks: ['Looks', '°', RL], high: ['Height', ' cm', just], ahead: ['Forward of his chest', ' cm', AB], side: ['Sideways', ' cm', RL] },
  shoulders: { turned: ['Turn from the road', '°', RL], frontLower: ['Tilt', '°', lean('front lower', 'back lower')] },
  back: { bent: ['Bend', '°', just], ahead: ['Chest forward of his hips', ' cm', AB], side: ['Chest sideways', ' cm', RL] },
  armF: ARMS, armR: ARMS, legF: LEGS, legR: LEGS,
  hips: { high: ['Height over the board', ' cm', just], ahead: ['Forward', ' cm', AB], side: ['Sideways', ' cm', RL], turned: ['Turn from the road', '°', RL], frontLower: ['Tilt', '°', lean('front lower', 'back lower')] },
  feet: { ...Object.fromEntries([['front', 'Front foot'], ['back', 'Back foot']].flatMap(([k, n]) => [[`${k}Turn`, [`${n}, toes from the nose`, '°', RL]], [`${k}Along`, [`${n}, along the board`, ' cm', lean('to the nose', 'to the tail')]], [`${k}Across`, [`${n}, across the board`, ' cm', RL]]])), apart: ['Apart', ' cm', just] },
};
/** What differs between two kept ticks: { part: { number: [was, should be] } }, from 3 degrees or 2 cm on. */
export function differs(was, want) { const a = measure(was), b = measure(want), out = {}; for (const p in TELL) for (const k in TELL[p]) { const u = TELL[p][k][1], d = u === '°' ? wrap((b[p][k] - a[p][k]) / DEG) * DEG : b[p][k] - a[p][k]; if (Math.abs(d) >= (u === '°' ? 3 : 2) - 1e-6) (out[p] ||= {})[k] = [a[p][k], b[p][k]]; } return out; }
/** A part's differences as lines: [what, was, should be]. */
export const linesOf = (part, d) => Object.entries(d || {}).filter(([k]) => TELL[part]?.[k]).map(([k, [a, b]]) => { const [what, u, say] = TELL[part][k]; return [what, say(a, u), say(b, u)]; });
