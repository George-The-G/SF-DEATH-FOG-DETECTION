/* The clothes of a skater with a kit, cut from cloth (cloth.js): hoodie with its hood, T-shirt, windbreaker, open jacket, trousers, shorts, each from baggy to fitted and with edges that hang open or are held by a knitted band, elastic or a cord. Race leathers stay as they are: nothing on them moves.
   Part of entities.js, which draws the body underneath a little slimmer. One mesh a skater. Only you and the few nearest wear it; the others, and everybody on a phone that is too slow for it, are drawn in the stiff clothes that are part of the body.

   Every garment is one piece of cloth, as sewn: a tube round the body with holes for the arms, and a sleeve whose first ring is the edge of that hole; trousers are a tube round the hips that parts into two legs.
   So there is no place where one part pokes through another, and a pull on a sleeve goes into the shoulder. All of it is woven from squares about as large as `gap`.
   Lengths in metres of the usual figure (K = 1). Drawing only. */
import { J } from './rig.js';
import { knitting, gust, LIMB } from './cloth.js';

const { sqrt, cos, sin, PI, min, max, exp, abs, round, atan2 } = Math, hypot = (x, y, z = 0) => sqrt(x * x + y * y + z * z); // several times faster than Math.hypot

// @sec: the cuts
/* Rows from where it is sewn on down to the hem: [place along the body, half as wide as the cloth, half as deep, how far a point may leave its place (0: sewn on), how much it hangs free]; what lies between is filled in.
   The place: 0, 1, 2 are hips, waist and chest, or hip, knee, ankle, or shoulder, elbow, hand; between them the bend is rounded.
   gsm: kg a square metre. hold: how much it keeps its shape. vent: how much air gets in at the hem. more: how much longer the cloth is than what it covers, which is what gathers in folds. rib: metres at an open hem that are drawn darker.
   held: the place where it ends when a band holds it there, else that of its last row; slim: where a fitted one ends. */
const NECK = [[2.5, 0.09, 0.082, 0, 0], [2.45, 0.125, 0.094, 0, 0], [2.4, 0.18, 0.11, 0.02, 0], [2.22, 0.208, 0.128, 0.04, 0], [1.95, 0.212, 0.142, 0.07, 0]];
const SLEEVE = (w, cuff, o) => ({ rows: [[0.3, w, w, 0.1, 0], [1, w * 0.93, w * 0.93, 0.12, 0], [1.6, w * 0.82, w * 0.82, 0.12, 0], [1.93, cuff, cuff, 0.05, 0]], ...o });
const CUTS = {
  hoodie: { gsm: 0.32, hold: 14, vent: 0.1, rib: 0.05, body: [...NECK, [1.5, 0.207, 0.146, 0.1, 0], [1, 0.203, 0.148, 0.13, 0], [0.4, 0.21, 0.156, 0.14, 0], [-0.1, 0.214, 0.164, 0.13, 0], [-0.42, 0.21, 0.162, 0.1, 0], [-0.62, 0.202, 0.154, 0.06, 0]], held: -0.2, slim: -0.22, more: 1.05, sleeve: SLEEVE(0.078, 0.066, { more: 1.12 }), neck: 'hood' },
  tee: { neck: 'crew', gsm: 0.17, hold: 8, vent: 0.2, body: [...NECK, [1.5, 0.208, 0.146, 0.13, 0], [1, 0.206, 0.15, 0.17, 0], [0.4, 0.214, 0.16, 0.2, 0.05], [-0.1, 0.222, 0.17, 0.22, 0.12], [-0.7, 0.228, 0.176, 0.25, 0.3]], held: -0.25, slim: -0.28, more: 1.03, sleeve: { rows: [[0.3, 0.088, 0.088, 0.08, 0], [0.74, 0.094, 0.094, 0.1, 0.15]], more: 1 } },
  open: { neck: 'crew', gsm: 0.17, hold: 4, vent: 0.25, front: 0.42, body: [...NECK, [1.5, 0.214, 0.152, 0.2, 0.15], [1, 0.216, 0.16, 0.36, 0.3], [0.4, 0.224, 0.17, 0.48, 0.45], [-0.1, 0.23, 0.178, 0.56, 0.55], [-0.75, 0.236, 0.184, 0.64, 0.65]], held: -0.12, slim: -0.2, more: 1.03, sleeve: SLEEVE(0.082, 0.07, { more: 1.12 }) },
  shell: { neck: 'collar', gsm: 0.15, hold: 5, vent: 0.2, body: [...NECK, [1.5, 0.214, 0.152, 0.15, 0], [1, 0.216, 0.16, 0.19, 0], [0.4, 0.226, 0.172, 0.2, 0.03], [-0.1, 0.234, 0.182, 0.2, 0.08], [-0.66, 0.236, 0.184, 0.2, 0.2]], held: -0.12, slim: -0.2, more: 1.06, sleeve: SLEEVE(0.082, 0.07, { more: 1.1 }) },
  long: { gsm: 0.3, hold: 14, vent: 0.15, hips: [[0.45, 0.178, 0.133, 0, 0], [0.3, 0.183, 0.138, 0.015, 0], [0, 0.186, 0.141, 0.02, 0], [-0.32, 0.184, 0.14, 0.04, 0]], more: 1.03, leg: { rows: [[0.3, 0.095, 0.095, 0.05, 0], [0.7, 0.092, 0.092, 0.11, 0], [1.1, 0.086, 0.086, 0.12, 0], [1.6, 0.084, 0.084, 0.09, 0.05], [1.98, 0.086, 0.086, 0.06, 0.12]], held: 1.82, slim: 1.86, more: 1.08 } },
  shorts: { gsm: 0.18, hold: 9, vent: 0.25, hips: [[0.45, 0.178, 0.133, 0, 0], [0.3, 0.183, 0.138, 0.015, 0], [0, 0.186, 0.141, 0.02, 0], [-0.32, 0.184, 0.14, 0.04, 0]], more: 1.02, leg: { rows: [[0.3, 0.1, 0.1, 0.06, 0], [0.7, 0.112, 0.116, 0.13, 0.12], [0.95, 0.12, 0.12, 0.15, 0.28]], more: 1 } },
};
/* The body the cuts are measured on: half as wide and as deep as cloth that lies close to it, at places down the trunk, an arm and a leg. A fit is how much of a cut's room beyond that is left, so any cut fits any girth. */
const BODY = { trunk: [[2.3, 0.19, 0.112], [1.5, 0.178, 0.124], [1, 0.17, 0.124], [0.4, 0.178, 0.134], [-0.1, 0.188, 0.146], [-0.7, 0.193, 0.15]], arm: [[0.3, 0.066, 0.066], [1, 0.056, 0.056], [1.6, 0.05, 0.05], [2, 0.047, 0.047]], leg: [[0.3, 0.088, 0.088], [0.7, 0.08, 0.08], [1.1, 0.067, 0.067], [1.6, 0.056, 0.056], [1.85, 0.047, 0.047]] };
/** How close the clothes sit. ease: share of the cut's room between body and cloth; reach: of how far cloth may leave its place; slack: of the length that gathers in folds; hold: times the cut's own; fly: of how much a hem hangs free. */
export const FITS = {
  baggy: { ease: 1, reach: 1, slack: 1, hold: 1, fly: 1 },
  relaxed: { ease: 0.62, reach: 0.55, slack: 0.7, hold: 1.8, fly: 0.7 },
  fitted: { ease: 0.22, reach: 0.22, slack: 0.25, hold: 4, fly: 0.3 },
};
/** What holds the edge of a sleeve, a top or a trouser leg. band: metres it is wide; tight: metres it stands off the body; give: metres it may move; blouse: how much longer the cloth above it is, which is what bulges over it; tail: metres of free cloth beyond it; pleat: metres the cloth is gathered in and out; dark: its colour, times the cloth's. raw: cut off with scissors, see ROUGH; nothing holds it, so to the pattern it is open. */
export const EDGES = {
  open: null,
  rib: { band: 0.055, tight: 0.006, give: 0.014, blouse: 1.12, tail: 0, pleat: 0.0015, dark: 0.8 },
  elastic: { band: 0.03, tight: 0.002, give: 0.007, blouse: 1.18, tail: 0, pleat: 0.0045, dark: 0.94 },
  cord: { band: 0.014, tight: 0.004, give: 0.01, blouse: 1.15, tail: 0.065, pleat: 0.004, dark: 0.7 },
  raw: null,
};
/** The choices of an outfit beside top, legs and fabric, as in a kit (open/gear.js), and what they are when nothing is said. */
export const FORM = { fit: 'baggy', cuffs: 'open', hem: 'open', legfit: 'baggy', ankles: 'open', neck: null, sleeves: null, toplen: null, rise: null, leglen: null, shape: null };
/** Necklines. high: a collar that stands; hood; drop: metres the front lies lower, wide: over how much of the width (a V, or round); open: how much wider the whole neck is. */
export const NECKS = { hood: { hood: true }, collar: { high: true }, crew: {}, vee: { drop: 0.15, wide: 0.088, skin: true }, scoop: { drop: 0.085, wide: 0.13, round: true, open: 0.022, skin: true } };
const FORMS = { fit: FITS, legfit: FITS, cuffs: EDGES, hem: EDGES, ankles: EDGES, neck: NECKS };
/* Lengths are 0..1 on the page; here, the place along an arm, the back or a leg where the cloth ends or begins. null: as the garment is cut. shape: 0 narrow at the foot, 0.5 as cut, 1 flared */
const ENDS = { sleeves: [0.36, 1.93], toplen: [0.55, -1.15], rise: [0.1, 1], leglen: [0.5, 1.98] };
/* A top cut off with scissors by somebody in a hurry (hem: 'raw'), in the same sense as ENDS and always above the hips; CROP is where it was cut when nobody says. ROUGH: [round the body 0..1, metres the cut is too high there]: short straight snips that miss each other, so there are two steps */
const CROPS = [1.3, -0.1], CROP = 1, ROUGH = [[0, 0.006], [0.1, -0.02], [0.17, 0.012], [0.235, 0.027], [0.26, -0.018], [0.36, -0.002], [0.45, 0.022], [0.52, -0.014], [0.61, 0.016], [0.68, 0.03], [0.705, -0.022], [0.8, 0.004], [0.88, -0.026], [0.95, 0.014], [1, 0.006]], FRAY = 0.1;
export const formOf = (kit) => { const f = {}; for (const k in FORM) { const v = kit?.[k]; f[k] = FORMS[k] ? (Object.hasOwn(FORMS[k], v) ? v : FORM[k]) : typeof v === 'number' && v >= 0 && v <= 1 ? v : null; } return f; };
/** Where the clothes of a kit end: neck (one of NECKS), sleeves, toplen, rise and leglen as places, see ENDS. For the body under them, too (entities.js). */
export function endsOf(top, legs, form) {
  const raw = form.hem === 'raw', at = (k, own, [a, b] = ENDS[k]) => (form[k] === null ? own : a + (b - a) * form[k]), S = CUTS[top], P = CUTS[legs], last = (rows) => rows[rows.length - 1][0];
  return { neck: NECKS[form.neck] || NECKS[S?.neck] || NECKS.crew, sleeves: at('sleeves', S ? last(S.sleeve.rows) : top === 'suit' ? 1.93 : 0.74), toplen: raw ? at('toplen', CROP, CROPS) : at('toplen', S ? last(S.body) : -0.62), rise: at('rise', 0.45), leglen: at('leglen', P ? last(P.leg.rows) : 1.98) };
}
/** What the clothes are made of. weight: times the gsm of the cut. firm, dull, lump, grip: see cloth.js. hold: times the cut's own. bulk: metres it is thick, drawn on the outside and at every hem. smooth: 0..1 how much small creases are evened out in the drawing. */
export const FABRICS = {
  medium: { weight: 1, firm: 0, dull: 1.6, lump: 1, grip: 1, hold: 1, bulk: 0, smooth: 0.5 },
  heavy: { weight: 1.8, firm: 0.25, dull: 2.6, lump: 1.3, grip: 0.6, hold: 1.1, bulk: 0.009, smooth: 0.65 },
  extra: { weight: 2.8, firm: 0.5, dull: 3.6, lump: 1.6, grip: 0.42, hold: 1.25, bulk: 0.018, smooth: 0.8 },
};
/* a hood lies on the back below the neck, open to the front: [how far from the neck, up from the seam, how far a point may leave its place] */
const HOOD = [[0.082, 0.045, 0], [0.12, 0.012, 0.04], [0.152, -0.035, 0.07], [0.178, -0.085, 0.08], [0.2, -0.085, 0.09], [0.208, -0.03, 0.12], [0.2, 0.03, 0.15], [0.185, 0.08, 0.18]];
const TILT = 0.075, RIDE = 0.42; // how far a held hem rides up in the deepest tuck, as a place along the back
const SEAT = 0.6; // how much of the way to the thighs clothes bend below the hips
const SWAY = 0.25; // of its radius: how far a wall of a sleeve or a leg may slip round it
/** Parts of the clothes that can be pointed at: of a top, then of bottoms. */
export const SPOTS = ['body', 'neck', 'hem', 'sleeves', 'cuffs', 'seat', 'rise', 'legs', 'ankles'];
/** Which clothes are cloth. */
export const CLOTH = Object.keys(CUTS);

// @sec: the body
/* the limbs cloth touches: [joint, joint, radius at each, metres it starts before the first joint and goes on after the second]. A little more than what is drawn of him under clothes. The trunk and the shoulders are flatter than round and are worked out below */
const TRUNK0 = 0, TRUNK1 = 1, YOKE = 2, HEAD = 3, THIGHN = 4, THIGHT = 5, SHINN = 6, SHINT = 7, ARMN = 8, ARMT = 9, FOREN = 10, FORET = 11, FOOTN = 12, FOOTT = 13, LIMBS = 14, bit = (...b) => b.reduce((s, x) => s | (1 << x), 0);
const ROUND = [[THIGHN, J.HIPN, J.KNEEN, 0.082, 0.064], [THIGHT, J.HIPT, J.KNEET, 0.082, 0.064], [SHINN, J.KNEEN, J.ANKN, 0.062, 0.05], [SHINT, J.KNEET, J.ANKT, 0.062, 0.05], [ARMN, J.SHN, J.ELBN, 0.056, 0.05], [ARMT, J.SHT, J.ELBT, 0.056, 0.05], [FOREN, J.ELBN, J.HANDN, 0.046, 0.058], [FORET, J.ELBT, J.HANDT, 0.046, 0.058], [FOOTN, J.ANKN, J.TOEN, 0.08, 0.064], [FOOTT, J.ANKT, J.TOET, 0.08, 0.064]];
/* standing straight with the arms out: what the threads are measured on */
const STRAIGHT = (() => { const j = new Float64Array(51), put = (i, x, y, z) => { j[i * 3] = x; j[i * 3 + 1] = y; j[i * 3 + 2] = z; }; put(J.HIPS, 0, 0.95, 0); put(J.CHEST, 0, 1.43, 0); put(J.HEAD, 0, 1.63, 0); for (const [s, sh, el, ha, hi, kn, an, to] of [[1, J.SHN, J.ELBN, J.HANDN, J.HIPN, J.KNEEN, J.ANKN, J.TOEN], [-1, J.SHT, J.ELBT, J.HANDT, J.HIPT, J.KNEET, J.ANKT, J.TOET]]) { put(sh, 0.19 * s, 1.43, 0); put(el, 0.4 * s, 1.23, 0); put(ha, 0.6 * s, 1.034, 0); put(hi, 0.1 * s, 0.95, 0); put(kn, 0.115 * s, 0.51, 0); put(an, 0.13 * s, 0.075, 0); put(to, 0.13 * s, 0.03, 0.1); } return j; })();

/* what a cut is at a place between two of its rows */
const between = (rows, t) => { let i = 0; const down = rows[0][0] > rows[1][0]; while (i + 2 < rows.length && (down ? t < rows[i + 1][0] : t > rows[i + 1][0])) i++; const a = rows[i], b = rows[i + 1], u = min(1, max(0, (t - a[0]) / (b[0] - a[0]))), s = u * u * (3 - 2 * u); return a.map((x, k) => (k ? x + (b[k] - x) * s : t)); };
/* a cut that ends elsewhere: cut off there, or let down as wide as it ended. A shorter one hangs a little freer */
const endAt = (rows, end, fly = 0) => { const way = rows[0][0] < rows[1][0] ? 1 : -1, l = between(rows, end); l[3] = max(l[3], 0.08); l[4] = max(l[4], fly); return [...rows.filter((r) => (end - r[0]) * way > 0.04), l]; };
/** The pattern of one top or bottoms with what was chosen for it (form): see CUTS. */
function shapedTop(S, form, ends) {
  if (!S) return S; const raw = form.hem === 'raw', own = form.toplen === null && !raw, N = ends.neck, wide = N.open || 0, body0 = wide ? S.body.map((r) => (r[0] > 2.3 ? [r[0], r[1] + wide * max(0, (r[0] - 2.3) / 0.2), r[2] + 0.35 * wide * max(0, (r[0] - 2.3) / 0.2), r[3], r[4]] : r)) : S.body, body = own ? body0 : endAt(body0, ends.toplen, raw ? 0.06 : max(0, 0.12 - 0.1 * ends.toplen)), low = own ? 0 : ends.toplen, held = own ? S.held : max(-0.35, low + 0.4 * min(1, max(0, -low / 0.62)));
  let sleeve = S.sleeve; if (form.sleeves !== null) { const own = S.sleeve.rows, w = own[0][1], full = own[own.length - 1][0] > 1.5 ? own : SLEEVE(w, 0.07, {}).rows; const slim = 1 - 0.22 * max(0, min(1, (0.75 - ends.sleeves) / 0.35)); /* next to nothing of a sleeve lies close round the shoulder */ sleeve = { rows: endAt(full.map((r) => [r[0], r[1] * slim, r[2] * slim, r[3] * slim * slim, r[4]]), ends.sleeves, ends.sleeves < 1.6 ? 0.15 : 0), more: ends.sleeves < 1 ? 1 : S.sleeve.more > 1 ? S.sleeve.more : 1.1 }; }
  return { ...S, body: N.high ? [[2.59, 0.1, 0.098, 0, 0], ...body] : body, held, slim: own ? S.slim : held, sleeve, neckline: N, ...(raw && { raw, rib: 0, vent: 0.6 * S.vent, hold: 1.6 * S.hold }) }; // so short, it would stand off his back like a sail
}
function shapedLegs(P, form, ends) {
  if (!P) return P; const top = ends.rise, hips = form.rise === null ? P.hips : [[top, ...between([[1, 0.176, 0.13], [0.45, 0.178, 0.133], [0.1, 0.178, 0.133]], top).slice(1), 0, 0], ...(top > 0.6 ? [[0.45, 0.18, 0.135, 0.012, 0]] : []), ...P.hips.slice(1).filter((r) => r[0] < top - 0.08)], end = ends.leglen, leg = form.leglen === null ? P.leg : { ...P.leg, rows: endAt(P.leg.rows, end, end < 1.5 ? 0.2 : 0.1), held: min(end, 1.82), slim: min(end, 1.86), more: end < 1.1 ? 1 : 1.06 };
  /* narrow or flared: from the middle of the thigh down */
  const s = form.shape === null ? 0 : 2 * form.shape - 1, from = min(1, end - 0.3), u = (t) => min(1, max(0, (t - from) / max(0.3, end - from))); return { ...P, hips, leg, flare: s ? (t) => (s > 0 ? 0.05 * s * u(t) ** 1.5 : 0.032 * s * min(1, u(t) * 1.6)) : null };
}

/** One outfit as a net. joints: 17 x 3 numbers, may be changed at will; mid: the middle of the back, 3 numbers. side: 1 or -1, on which side of the shoulder line the chest is (the stance). gap: metres between threads. fabric: one of FABRICS. form: see FORM. girth: how thick he is, 1 for the usual. */
export function cutOutfit(...how) { const work = cutting(...how); for (;;) { const { done, value } = work.next(); if (done) return value; } }
/** The same in steps of a few milliseconds, for while he rides: next() until it is done. */
export function* cutting(top, legs, side = 1, gap = 0.034, fabric = 'medium', form = FORM, girth = 1) {
  if (!CUTS[top] && !CUTS[legs]) return null; form = { ...FORM, ...form };
  const stuff = FABRICS[fabric] || FABRICS.medium, joints = STRAIGHT.slice(), mid = new Float64Array([0, 1.19, 0]), V = [], quads = [], rings = [], hue = [], band = [], more = []; // V: what each point is; rings: rows of a tube, worked out once a picture
  const j3 = (i, k) => joints[3 * i + k];

  /* a place along two bones, the corner rounded; and the way it goes on there: out[0..2], out[3..5] */
  let W = 0.22; const bone = new Float64Array(9), bones = (a, b, c) => { for (let k = 0; k < 3; k++) { bone[k] = j3(a, k); bone[3 + k] = b < 0 ? mid[k] : j3(b, k); bone[6 + k] = j3(c, k); } W = b < 0 ? 0.22 : 0.09; };
  const along = (t, o) => {
    const p = bone; for (let k = 0; k < 3; k++) {
      if (t <= 1 - W || t >= 1 + W) { const i = t < 1 ? 0 : 3; o[3 + k] = p[i + 3 + k] - p[i + k]; o[k] = p[i + k] + o[3 + k] * (t < 1 ? t : t - 1); }
      else { const u = (t - 1 + W) / (2 * W), b = p[3 + k], a = b - (b - p[k]) * W, c = b + (p[6 + k] - b) * W; o[k] = a * (1 - u) * (1 - u) + 2 * b * u * (1 - u) + c * u * u; o[3 + k] = (b - a) * (1 - u) + (c - b) * u; }
    }
    const l = hypot(o[3], o[4], o[5]) || 1; o[3] /= l; o[4] /= l; o[5] /= l;
  };
  /* o[6..8]: across, made square to the way, from what is there; o[9..11]: the third way */
  const square = (o) => {
    const d = o[6] * o[3] + o[7] * o[4] + o[8] * o[5]; let x = o[6] - o[3] * d, y = o[7] - o[4] * d, z = o[8] - o[5] * d, l = hypot(x, y, z); if (l < 0.02) { x = o[4]; y = -o[3]; z = 0; if (hypot(x, y) < 0.1) { x = 0; y = o[5]; z = -o[4]; } l = hypot(x, y, z); }
    x /= l; y /= l; z /= l; o[6] = x; o[7] = y; o[8] = z; o[9] = o[4] * z - o[5] * y; o[10] = o[5] * x - o[3] * z; o[11] = o[3] * y - o[4] * x;
  };
  /* below the hips the tube bends towards the thighs, as a seat does, half of the way: S0 is the way down there when the hem is a hand below the hips */
  const S0 = new Float64Array(3), seat = (t, o) => { const down = -t * 0.24, w = min(1, down / 0.09) * SEAT; let l = 0; for (let k = 0; k < 3; k++) { S0[k] = -o[3 + k]; for (const [h, n] of [[J.HIPN, J.KNEEN], [J.HIPT, J.KNEET]]) S0[k] += (((j3(n, k) - j3(h, k)) * 0.5) / 0.44 + o[3 + k] * 0.5) * w; l += S0[k] * S0[k]; } l = sqrt(l) || 1; for (let k = 0; k < 3; k++) { S0[k] /= l; o[k] = bone[k] + 0.5 * (S0[k] - o[3 + k]) * down; o[3 + k] = -S0[k]; } };
  const trunkAt = (t, o) => { along(t, o); if (t < 0) seat(t, o); const s = min(1, max(0, t / 2)); for (let k = 0; k < 3; k++) o[6 + k] = (j3(J.HIPN, k) - j3(J.HIPT, k)) * (1 - s) * 1.9 + (j3(J.SHN, k) - j3(J.SHT, k)) * s; square(o); };
  /* a limb's sense of round comes from the trunk, turned the shortest way from how the limb leaves it when he stands straight; so nothing is remembered and nothing flips */
  const LIMBS4 = [[J.SHN, J.ELBN, J.HANDN, 2], [J.SHT, J.ELBT, J.HANDT, 2], [J.HIPN, J.KNEEN, J.ANKN, 0], [J.HIPT, J.KNEET, J.ANKT, 0]], F = new Float64Array(12), rest4 = LIMBS4.map(() => new Float64Array(3)), start = LIMBS4.map(() => new Float64Array(3));
  function limbStart(which, first) {
    const [a, b, , t] = LIMBS4[which], q = start[which], r = rest4[which]; bones(J.HIPS, -1, J.CHEST); trunkAt(t, F); let x = j3(b, 0) - j3(a, 0), y = j3(b, 1) - j3(a, 1), z = j3(b, 2) - j3(a, 2); const l = hypot(x, y, z) || 1, in3 = [(x * F[6] + y * F[7] + z * F[8]) / l, (x * F[3] + y * F[4] + z * F[5]) / l, (x * F[9] + y * F[10] + z * F[11]) / l]; if (first) r.set(in3);
    // v = the trunk's front turned by the rotation r -> in3
    const cx = r[1] * in3[2] - r[2] * in3[1], cy = r[2] * in3[0] - r[0] * in3[2], cz = r[0] * in3[1] - r[1] * in3[0], c = r[0] * in3[0] + r[1] * in3[1] + r[2] * in3[2], k = 1 / max(0.05, 1 + c), v = [cy + cx * cz * k, -cx + cy * cz * k, c + cz * cz * k]; // third column
    x = F[6] * v[0] + F[3] * v[1] + F[9] * v[2]; y = F[7] * v[0] + F[4] * v[1] + F[10] * v[2]; z = F[8] * v[0] + F[5] * v[1] + F[11] * v[2]; q[0] = x; q[1] = y; q[2] = z;
  }
  /* In a tuck a held hem rides up, off the fold between belly and thighs: this much of the way along the back, by how far the thighs are folded up; and already when they are level its front lies higher than its back, on the lap (metres) */
  let ride = 0, tilt = 0; const rideUp = () => { const l = (a, b) => hypot(j3(b, 0) - j3(a, 0), j3(b, 1) - j3(a, 1), j3(b, 2) - j3(a, 2)) || 1, dot = (n, h) => [0, 1, 2].reduce((q, k) => q + (j3(n, k) - j3(h, k)) * (mid[k] - j3(J.HIPS, k)), 0) / (l(h, n) * (hypot(mid[0] - j3(J.HIPS, 0), mid[1] - j3(J.HIPS, 1), mid[2] - j3(J.HIPS, 2)) || 1)), up = 0.5 * (dot(J.KNEEN, J.HIPN) + dot(J.KNEET, J.HIPT)), soft = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u)); ride = RIDE * soft((up + 0.35) / 0.8); tilt = TILT * soft((up + 0.8) / 0.8); };
  /* the sine of how far a ring is turned from the back; in front of the hips the rings would cross each other if they were as deep there as behind */
  const turned = (o) => { const x = mid[0] - bone[0], y = mid[1] - bone[1], z = mid[2] - bone[2]; return hypot(o[4] * z - o[5] * y, o[5] * x - o[3] * z, o[3] * y - o[4] * x) / (hypot(x, y, z) || 1); };
  function ringsAt() {
    let on = -2; rideUp(); const o1 = new Float64Array(12); for (let i = 0; i < 4; i++) limbStart(i, false);
    for (const g of rings) { if (g.on !== on) { on = g.on; if (on < 0) bones(J.HIPS, -1, J.CHEST); else { const [a, b, c] = LIMBS4[on]; bones(a, b, c); o1.set(start[on], 6); } } if (on < 0) { const t = g.t + ride * (g.lift || 0); trunkAt(t, g.o); g.front = t < 0 && g.deep ? min(1, (0.9 * -t * 0.24) / (g.deep * turned(g.o) + 1e-6)) : 1; } else { along(g.t, g.o); g.o.set(o1.subarray(6, 9), 6); square(g.o); o1.set(g.o.subarray(6, 9), 6); } }
  }
  for (let i = 0; i < 4; i++) limbStart(i, true);

  const ring = (on, t) => { const g = { on, t, o: new Float64Array(12) }; rings.push(g); return g; };
  const point = (p, group, dark = 1, len = 1) => { V.push(p); hue.push(group); band.push(dark); more.push(len); return V.length - 1; };
  /* places along a cut, about a thread's gap apart as the cloth runs */
  const spread = (rows, unit, step) => { const at = [0], n0 = 200, t0 = rows[0][0], t1 = rows[rows.length - 1][0], w = (u) => between(rows, t0 + (t1 - t0) * u); let l = 0, was = w(0); for (let i = 1; i <= n0; i++) { const p = w(i / n0); l += hypot((p[0] - was[0]) * unit, p[1] - was[1]); at.push(l); was = p; } const n = max(2, round(l / step)), out = []; for (let r = 0, i = 0; r <= n; r++) { while (i < n0 - 1 && at[i + 1] < (l * r) / n) i++; out.push(w((i + ((l * r) / n - at[i]) / (at[i + 1] - at[i] || 1)) / n0)); } return out; };
  const cell = (a, b, c, d) => { if (a >= 0 && b >= 0 && c >= 0 && d >= 0) quads.push(a, b, c, d); };
  const bends = [], wide4 = [], column = (list, round) => { const at = (i) => list[round ? i % list.length : i] ?? -1, whole = (i, k) => { for (let q = 0; q <= k; q++) if (at(i + q) < 0) return false; return true; }; for (let i = 0; i < list.length; i++) { if (whole(i, 2)) bends.push(at(i), at(i + 2)); if (whole(i, 4)) wide4.push(at(i), at(i + 4)); } }; // round: the list closes on itself
  /* A cut made to measure: its rows as [place, half wide, half deep, far, fly, longer, held 0..1], a thread's gap apart, with the band that holds its edge as rows of its own */
  const bodyAt = (part, t) => { const r = between(BODY[part], t); return [r[1] * girth, r[2] * girth]; };
  function tailor(rows, part, unit, more, fit, edge, held, slim, add = null) {
    const way = rows[0][0] < rows[rows.length - 1][0] ? 1 : -1, close = fit.ease < 0.5, full = rows.map(([t, a, d, far, fly]) => { const [x, z] = bodyAt(part, t), sewn = part === 'trunk' && t > 2.3; return [t, sewn ? a * girth : x + (a * girth - x) * fit.ease, sewn ? d * girth : z + (d * girth - z) * fit.ease, far * fit.reach, fly * fit.fly, 1 + (more - 1) * fit.slack, 0]; }); if (add) for (const r of full) { const [x, z] = bodyAt(part, r[0]); r[1] = max(x + 0.004, r[1] + add(r[0])); r[2] = max(z + 0.004, r[2] + add(r[0])); } const last = full[full.length - 1];
    const cutAt = (t) => { const l = between(full, t), k = full.filter((r) => (t - r[0]) * way > 0.02); return [...k, l]; }; if (!edge) return spread(slim && close ? cutAt(slim) : full, unit, gap);
    const end = held ?? last[0], back = (m) => end - (way * m) / unit, band = edge.band + edge.tail, room = min(1, max(0.3, (abs(end - full[0][0]) * unit - band - 0.02) / 0.1)), /* a short sleeve has less of it above the band */ [x, z] = bodyAt(part, back(edge.tail)), hold1 = [x + edge.tight, z + edge.tight], wide = between(full, back(band + 0.06 * room)), puff = close ? 0 : 0.006, from = band + 0.05 * room, body = cutAt(back(band + 0.1 * room)), long = 1 + (edge.blouse - 1) * fit.slack;
    body[body.length - 1][5] = long; const at = spread([...body, [back(from), max(wide[1], hold1[0]) + puff, max(wide[2], hold1[1]) + puff, max(0.6 * wide[3], 0.045 * fit.reach), 0, long, 0], [back(band), ...hold1, edge.give, 0, long, 1]], unit, gap); at[at.length - 1][6] = 1; at.push([back(edge.tail), ...hold1, edge.give, 0, 1, 1]);
    if (edge.tail) { const w = [max(last[1], hold1[0] + 0.012), max(last[2], hold1[1] + 0.012)]; at.push([back(edge.tail * 0.5), (hold1[0] + w[0]) / 2, (hold1[1] + w[1]) / 2, 0.035, 0.35, 1.02, 0], [back(0), ...w, 0.075, 0.6, 1.02, 0]); } return at;
  }
  /* what is drawn finer than the weave: cloth gathered above a band, and the band itself. rows: rings of points from the first that is gathered to the band's own end; ring: they close on themselves; tail: rings after it */
  const trims = [], trimOf = (grid, rows, edge, round, group) => { if (!edge) return; let b = rows.findIndex((r) => r[6] === 1); trims.push({ rows: grid.slice(max(0, b - 2), b + 2), tail: grid.slice(b + 1), edge, round, group }); };

  /* a tube round the trunk; returns grid[r][c], -1 in the holes for the arms, whose edges go to `holes` */
  function trunk(cut, sheet, layer, group, touch, holes, fit = FITS.baggy, edge = null) {
    const gapAt = cut.front, C = gapAt ? 2 * round((1.0 * girth / gap) / 2) + 1 : 4 * round((1.12 * girth) / gap / 4), rows = tailor(sheet, 'trunk', 0.24, cut.more ?? 1, fit, edge, cut.held, cut.slim), hemAt = rows[rows.length - 1][0];
    const angle = Array.from({ length: C }, (_, c) => (gapAt ? side * (PI / 2) + gapAt + (c / (C - 1)) * (2 * PI - 2 * gapAt) : (c / C) * 2 * PI)), near = (a) => { let b = 0, best = 9; angle.forEach((x, c) => { const d = abs(atan2(sin(x - a), cos(x - a))); if (d < best) { best = d; b = c; } }); return b; };
    const R0 = holes ? rows.findIndex((r) => r[0] < 2.26) : 0, R1 = holes ? rows.findIndex((r) => r[0] < 1.6) : 0, wide = holes ? max(1, round(0.055 / gap)) : 0, mids = [near(0), near(PI)], inHole = (r, c) => holes && r > R0 && r < R1 && mids.some((m) => { let d = abs(c - m); if (!gapAt) d = min(d, C - d); return d < wide; });
    /* a neckline that is lower in front: there the rows are pulled down the chest, all of them down to it, and lie on it as far out as the cut is there. Returns how far down, and out */
    const N = holes && cut.neckline, lower = (x, z, t) => { if (z * side <= 0) return null; const u = min(1, abs(x) / (N.wide * girth)), go = N.drop * (N.round ? sqrt(1 - u * u) : 1 - u) * min(1, (t - 1.5) / 1); if (go < 1e-4) return null; const r = between(rows, t - go / 0.24); return [go, side * max(abs(z), r[2] * sqrt(max(0, 1 - (x / r[1]) ** 2)))]; };
    const rough = (x, t) => { const m = 1 - ((t - hemAt) * 0.24) / FRAY; return cut.raw && m > 0 ? between(ROUGH, ((x / (2 * PI)) % 1 + 1) % 1)[1] * m : 0; }; // the rows above the cut go up and down with it
    const grid = rows.map(([t, a, d, far, fly, long, held], r) => { const g = ring(-1, t); g.deep = d; if (edge && holes) g.lift = min(1, max(0, (1.1 - t) / (1.1 - rows[rows.length - 1][0]))); return angle.map((x, c) => { if (inHole(r, c)) return -1; const side1 = gapAt ? min(1, abs(c / (C - 1) - 0.5) * 2.2) : 1, low = N?.drop && t > 1.5 ? lower(cos(x) * a, sin(x) * d, t) : null, up = rough(x, t); return point({ g, a: cos(x) * a, b: low ? low[1] : sin(x) * d, ...((low || up) && { c: up - (low ? low[0] : 0), uneven: !low }), far: far * (gapAt ? 0.45 + 0.55 * side1 : 1), fly: min(1, fly * (gapAt ? 0.35 + 1.1 * side1 * side1 : 1)), cut, held, stiff: fit.hold, layer, own: t > 0.9 ? TRUNK1 : TRUNK0, touch }, group, (!edge && cut.rib && (t - hemAt) * 0.24 < cut.rib) || (N && !r && !N.hood && !N.high) ? 0.8 : 1, long); }); }); trimOf(grid, rows, edge, !gapAt, group);
    for (let r = 0; r + 1 < grid.length; r++) for (let c = 0; c < (gapAt ? C - 1 : C); c++) { const e = (c + 1) % C; if (holes && r >= R0 && r < R1 && mids.some((m) => { const d = gapAt ? c - m : ((c - m + C + (C >> 1)) % C) - (C >> 1); return d >= -wide && d < wide; })) continue; cell(grid[r][c], grid[r + 1][c], grid[r + 1][e], grid[r][e]); }
    for (let c = 0; c < C; c++) column(grid.map((r) => r[c])); for (const r of grid) column(r, !gapAt);
    if (holes) mids.forEach((m) => { const e = (c) => (c + C) % C, loop = []; for (let c = m - wide; c < m + wide; c++) loop.push(grid[R0][e(c)]); for (let r = R0; r < R1; r++) loop.push(grid[r][e(m + wide)]); for (let c = m + wide; c > m - wide; c--) loop.push(grid[R1][e(c)]); for (let r = R1; r > R0; r--) loop.push(grid[r][e(m - wide)]); holes.push(loop); });
    return grid;
  }
  /* a sleeve or a leg: its first ring is the edge it is sewn to (loop, points that exist), then it turns into a round tube within a few rows */
  function limb(which, cut, part, loop, unit, layer, group, own2, touch, fit, edge) {
    fillHomes(); const [a, b, c] = LIMBS4[which], N = loop.length, rows = tailor(part.rows, which < 2 ? 'arm' : 'leg', unit, part.more, fit, edge, part.held, part.slim, which < 2 ? null : cut.flare), first = ring(which, rows[0][0]); ringsAt(); const o = first.o, lie = loop.map((i) => { const x = T0[3 * i] - o[0], y = T0[3 * i + 1] - o[1], z = T0[3 * i + 2] - o[2]; return atan2(x * o[9] + y * o[10] + z * o[11], x * o[6] + y * o[7] + z * o[8]); });
    let sum = 0; for (let i = 0; i < N; i++) { const d = lie[(i + 1) % N] - lie[i]; sum += atan2(sin(d), cos(d)); } const way = sum > 0 ? 1 : -1; let sx = 0, sy = 0; lie.forEach((x, i) => { const d = x - (way * 2 * PI * i) / N; sx += cos(d); sy += sin(d); }); const from = atan2(sy, sx);
    const hemAt = rows[rows.length - 1][0]; let was = loop; const grid = [loop]; rows.forEach(([t, A, D, far, fly, long, held], r) => {
      const g = r ? ring(which, t) : first, blend = max(0, 1 - (r + 1) / 5), now = loop.map((l, i) => { const x = from + (way * 2 * PI * i) / N; return point({ g, a: cos(x) * A, b: sin(x) * D, sewn: blend > 0 ? l : -1, blend: blend * blend, far, fly, cut, held, stiff: fit.hold, bore: edge || fit !== FITS.baggy ? min(A, D) : 0, layer, own: t > 1 ? own2[1] : own2[0], touch: touch | bit(...own2) }, group, !edge && cut.rib && (hemAt - t) * unit < cut.rib ? 0.8 : 1, long); });
      for (let i = 0; i < N; i++) { const e = (i + 1) % N; cell(was[i], now[i], now[e], was[e]); } grid.push(now); was = now;
    });
    for (let i = 0; i < N; i++) column(grid.map((r) => r[i])); for (const r of grid.slice(1)) column(r, true); trimOf(grid.slice(1), rows, edge, true, group);
  }
  let T0 = null; const fillHomes = () => { ringsAt(); T0 = new Float64Array(3 * V.length); homes(T0); };
  function homes(T) {
    for (let i = 0, k = 0; i < V.length; i++, k += 3) {
      const p = V[i], o = p.g.o; let x, y, z; if (p.c !== undefined) { x = o[0] + o[6] * p.a + o[9] * p.b + o[3] * p.c; y = o[1] + o[7] * p.a + o[10] * p.b + o[4] * p.c; z = o[2] + o[8] * p.a + o[11] * p.b + o[5] * p.c; } else { x = o[0] + o[6] * p.a + o[9] * p.b; y = o[1] + o[7] * p.a + o[10] * p.b; z = o[2] + o[8] * p.a + o[11] * p.b; }
      if (p.g.front < 1 && side * p.b > 0) { const h = p.b * (p.g.front - 1); x += o[9] * h; y += o[10] * h; z += o[11] * h; }
      if (p.g.lift && tilt) { const h = tilt * p.g.lift * (0.5 + (0.5 * side * p.b) / p.g.deep); x += o[3] * h; y += o[4] * h; z += o[5] * h; }
      if (p.sewn >= 0) { const s = 3 * p.sewn, b = p.blend; x += (T[s] - x) * b; y += (T[s + 1] - y) * b; z += (T[s + 2] - z) * b; } T[k] = x; T[k + 1] = y; T[k + 2] = z;
    }
  }

  /* A shirt drapes: from the chest down every column follows the cut, and where a leg is in the way it goes on along the leg, as cloth lies over a lap. Because it starts at the chest it is always on the side of the leg where the belly is, however far the legs are pulled up, and no cloth is lost: it is as long as before. */
  const LEGROOM = 0.034, legs4 = [[J.HIPN, J.KNEEN, 0.082, 0.064], [J.HIPT, J.KNEET, 0.082, 0.064], [J.KNEEN, J.ANKN, 0.064, 0.05], [J.KNEET, J.ANKT, 0.064, 0.05]], hang = { grid: null, from: 0, round: true }, Q = new Float64Array(3), D = new Float64Array(3); let raw = null, moved = null;
  /* Q out of the legs, straight away from the bone; in: a point on the side it has to end up on, or null. part: below 1 the point's own side counts too, and inside for that share of the leg's thickness; and the leg is slimmer where it leaves the hips, which a held hem goes round. D: the way along the leg that was in the way. true when there was one */
  function clear(inside, part = 1) {
    let any = false; for (let turn = 0; turn < 3; turn++) { let now = false; for (const [a, b, r0, r1] of legs4) {
      const ax = j3(a, 0), ay = j3(a, 1), az = j3(a, 2), bx = j3(b, 0) - ax, by = j3(b, 1) - ay, bz = j3(b, 2) - az, u = min(1, max(0, ((Q[0] - ax) * bx + (Q[1] - ay) * by + (Q[2] - az) * bz) / (bx * bx + by * by + bz * bz + 1e-9))), cx = ax + bx * u, cy = ay + by * u, cz = az + bz * u, r = (r0 + (r1 - r0) * u + LEGROOM) * (part === 1 ? 1 : min(1, 0.55 + u)); let x = Q[0] - cx, y = Q[1] - cy, z = Q[2] - cz, l = hypot(x, y, z); if (l >= r - 1e-6) continue;
      if (inside) { const X = inside[0] - cx, Y = inside[1] - cy, Z = inside[2] - cz, m = (part * r) / (hypot(X, Y, Z) || 1); if (part === 1) { x = X; y = Y; z = Z; } else { x += X * m; y += Y * m; z += Z * m; } l = hypot(x, y, z); } if (l < 1e-6) { x = 0; y = l = 1; z = 0; } Q[0] = cx + (x / l) * r; Q[1] = cy + (y / l) * r; Q[2] = cz + (z / l) * r; const n = hypot(bx, by, bz) || 1; D[0] = bx / n; D[1] = by / n; D[2] = bz / n; now = any = true;
    } if (!now) break; } return any;
  }
  /* the threads of a shirt too: where one lies across a leg, both its ends go to the side of the row above it */
  function across(T, i, j, h) {
    let any = false; const k = 3 * i, l = 3 * j; for (const [a, b, r0, r1] of legs4) {
      const ax = j3(a, 0), ay = j3(a, 1), az = j3(a, 2), ux = j3(b, 0) - ax, uy = j3(b, 1) - ay, uz = j3(b, 2) - az, far = 0.5 * hypot(ux, uy, uz) + r0 + LEGROOM + 2 * gap, fx = T[k] - ax - 0.5 * ux, fy = T[k + 1] - ay - 0.5 * uy, fz = T[k + 2] - az - 0.5 * uz; if (fx * fx + fy * fy + fz * fz > far * far) continue; const vx = T[l] - T[k], vy = T[l + 1] - T[k + 1], vz = T[l + 2] - T[k + 2], wx = T[k] - ax, wy = T[k + 1] - ay, wz = T[k + 2] - az, A = ux * ux + uy * uy + uz * uz + 1e-9, B = ux * vx + uy * vy + uz * vz, C = vx * vx + vy * vy + vz * vz + 1e-9, D1 = ux * wx + uy * wy + uz * wz, E = vx * wx + vy * wy + vz * wz, den = A * C - B * B; let t = den > 1e-9 ? min(1, max(0, (B * D1 - A * E) / den)) : 0; const s = min(1, max(0, (D1 + t * B) / A)); t = min(1, max(0, (s * B - E) / C));
      const cx = ax + ux * s, cy = ay + uy * s, cz = az + uz * s, r = r0 + (r1 - r0) * s + LEGROOM * 0.8; let x = T[k] + vx * t - cx, y = T[k + 1] + vy * t - cy, z = T[k + 2] + vz * t - cz; const d = hypot(x, y, z); if (d >= r) continue;
      const q = (ux * (T[3 * h] - cx) + uy * (T[3 * h + 1] - cy) + uz * (T[3 * h + 2] - cz)) / A; let gx = T[3 * h] - cx - ux * q, gy = T[3 * h + 1] - cy - uy * q, gz = T[3 * h + 2] - cz - uz * q; const g = hypot(gx, gy, gz); if (g < 1e-6) continue; gx /= g; gy /= g; gz /= g; const on = x * gx + y * gy + z * gz, side = sqrt(max(0, d * d - on * on)), go = sqrt(max(0, r * r - side * side)) - on, w = (1 - t) * (1 - t) + t * t, p = (go * (1 - t)) / w, o = (go * t) / w;
      T[k] += gx * p; T[k + 1] += gy * p; T[k + 2] += gz * p; T[l] += gx * o; T[l + 1] += gy * o; T[l + 2] += gz * o; moved[i] = moved[j] = 1; any = true;
    } return any;
  }
  function drape(T) {
    const { grid, from, round: ring } = hang; if (!grid) return; raw ||= new Float64Array(T.length); moved ||= new Uint8Array(V.length); raw.set(T); moved.fill(0); let any = false; const C = grid[0].length;
    for (let c = 0; c < C; c++) {
      let on = false; for (let r = 0; r < grid.length; r++) {
        const i = grid[r][c]; if (i < 0) continue; const k = 3 * i, o = V[i].g.o; if (r <= from || hang.held) { for (let q = 0; q < 3; q++) Q[q] = T[k + q]; if (r <= from ? clear(o) : clear(o, (0.7 * ride) / RIDE)) { T[k] = Q[0]; T[k + 1] = Q[1]; T[k + 2] = Q[2]; moved[i] = 1; on = any = true; } else on = false; continue; }
        const h = 3 * grid[r - 1][c], dx = raw[k] - raw[h], dy = raw[k + 1] - raw[h + 1], dz = raw[k + 2] - raw[h + 2], L = hypot(dx, dy, dz); Q[0] = T[h] + dx; Q[1] = T[h + 1] + dy; Q[2] = T[h + 2] + dz;
        if (clear(null)) { on = true; const l = hypot(Q[0] - T[h], Q[1] - T[h + 1], Q[2] - T[h + 2]); if (l < 0.7 * L) { const go = L - l; Q[0] += D[0] * go; Q[1] += D[1] * go; Q[2] += D[2] * go; clear(null); } } if (on) { T[k] = Q[0]; T[k + 1] = Q[1]; T[k + 2] = Q[2]; moved[i] = 1; any = true; }
      }
    }
    if (!any) return; const next = (r, c) => grid[r][ring ? (c + 1) % C : c + 1] ?? -1;
    for (let turn = 0; turn < 3; turn++) {
      raw.set(T); for (let r = 1; r < grid.length; r++) for (let c = 0; c < C; c++) { // neighbours even out what each column did by itself
        const i = grid[r][c], a = grid[r][ring ? (c + C - 1) % C : max(0, c - 1)], b = grid[r][ring ? (c + 1) % C : min(C - 1, c + 1)]; if (i < 0 || a < 0 || b < 0 || !(moved[i] || moved[a] || moved[b])) continue; for (let q = 0; q < 3; q++) Q[q] = 0.5 * raw[3 * i + q] + 0.25 * (raw[3 * a + q] + raw[3 * b + q]); clear(null); for (let q = 0; q < 3; q++) T[3 * i + q] = Q[q]; moved[i] = 1;
      }
      for (let r = from + 1; r < grid.length; r++) for (let c = 0; c < C; c++) { const i = grid[r][c], h = grid[r - 1][c], j = next(r, c); if (i < 0 || h < 0) continue; if (j >= 0) across(T, i, j, h); if (r > from + 1 && grid[r - 2][c] >= 0) across(T, i, h, grid[r - 2][c]); }
    }
  }

  /* Where a knee or an elbow is folded, the cloth before it and the cloth after it press against each other: a plane through the joint, half way between the two bones, that neither crosses. planes: 7 numbers for each sleeve and leg: a point, the way to the upper side, and how far from the plane cloth keeps on its own side */
  const planes = new Float64Array(28), CREASE = 0.004; function fold() {
    for (let i = 0; i < 4; i++) {
      const [a, b, c] = LIMBS4[i], B = [j3(b, 0), j3(b, 1), j3(b, 2)], u = [0, 1, 2].map((k) => j3(a, k) - B[k]), v = [0, 1, 2].map((k) => j3(c, k) - B[k]), lu = hypot(...u) || 1, lv = hypot(...v) || 1, d = (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / (lu * lv), m = u.map((x, k) => x / lu - v[k] / lv), lm = hypot(...m), o = 7 * i, w = min(1, max(0, (d + 0.7) / 0.5));
      for (let k = 0; k < 3; k++) { planes[o + k] = B[k]; planes[o + 3 + k] = m[k] / (lm || 1); } planes[o + 6] = lm > 0.05 ? CREASE - 0.09 * (1 - w) : -9; // it comes in from far away, so that nothing jumps when a joint begins to fold
    }
  }
  const halfOf = (p) => (p.g.on >= 0 ? (p.g.t < 1 ? p.g.on + 1 : -p.g.on - 1) : 0);
  function crease(T) { for (let i = 0; i < V.length; i++) { const h = halfOf(V[i]); if (!h) continue; const o = 7 * (abs(h) - 1), k = 3 * i, s = h > 0 ? 1 : -1, d = s * ((T[k] - planes[o]) * planes[o + 3] + (T[k + 1] - planes[o + 1]) * planes[o + 4] + (T[k + 2] - planes[o + 2]) * planes[o + 5]) - planes[o + 6]; if (d < 0) for (let q = 0; q < 3; q++) T[k + q] -= s * d * planes[o + 3 + q]; } }

  /* Where he bends, the rows of a shirt crowd together at the belly and would cross each other: there they are spread evenly, and the cloth that is too much falls into a fold by itself */
  function spreadOut(T) {
    const { grid, from } = hang; if (!grid) return; for (let turn = 0; turn < 4; turn++) for (let r = from; r + 1 < grid.length; r++) for (const c of grid[r].keys()) {
      const i = 3 * grid[r][c], a = 3 * grid[r - 1][c], b = 3 * grid[r + 1][c]; if (i < 0 || a < 0 || b < 0) continue; const w = 0.5 * min(1, max(0, (0.7 - hypot(T[b] - T[a], T[b + 1] - T[a + 1], T[b + 2] - T[a + 2]) / (2 * gap)) / 0.4)); if (w > 0) for (let q = 0; q < 3; q++) T[i + q] += (0.5 * (T[a + q] + T[b + q]) - T[i + q]) * w;
    }
  }

  const ends = endsOf(top, legs, form), P = shapedLegs(CUTS[legs], form, ends), S = shapedTop(CUTS[top], form, ends), AT = bit(TRUNK0, TRUNK1), LEGS4 = bit(THIGHN, THIGHT), ARMS4 = bit(ARMN, ARMT, FOREN, FORET), fitTop = FITS[form.fit] || FITS.baggy, fitLegs = FITS[form.legfit] || FITS.baggy, edgeOf = (k) => EDGES[form[k]] || null;
  if (P) {
    const grid = trunk(P, P.hips, 0, 1, AT | LEGS4, null), last = grid[grid.length - 1], C = last.length, seam = max(1, round(0.07 / gap)), front = C / 4, back = (3 * C) / 4, g = ring(-1, P.hips[P.hips.length - 1][0] - 0.12), deep = P.hips[P.hips.length - 1][2] * girth; g.deep = deep;
    const mids = Array.from({ length: seam }, (_, i) => point({ g, a: 0, b: deep * (1 - (2 * (i + 1)) / (seam + 1)) * 0.92, far: 0.06, fly: 0, cut: P, layer: 0, own: TRUNK0, touch: AT | LEGS4 }, 1)); // the seam between the legs, front to back
    yield; const N = []; for (let c = -front; c <= front; c++) N.push(last[(c + C) % C]); const Tt = []; for (let c = front; c <= back; c++) Tt.push(last[c]);
    limb(2, P, P.leg, [...N, ...mids], 0.44, 0, 1, [THIGHN, SHINN], AT | bit(THIGHT, SHINT, FOOTT, FOOTN), fitLegs, edgeOf('ankles')); yield; limb(3, P, P.leg, [...Tt, ...mids.slice().reverse()], 0.44, 0, 1, [THIGHT, SHINT], AT | bit(THIGHN, SHINN, FOOTN, FOOTT), fitLegs, edgeOf('ankles'));
  }
  yield; if (S) {
    const holes = [], grid = trunk(S, S.body, 1, 0, AT | LEGS4 | ARMS4 | bit(YOKE, SHINN, SHINT), holes, fitTop, edgeOf('hem')); hang.grid = grid; hang.from = grid.findIndex((r, i) => V[r.find((x) => x >= 0)].g.t < 1.5 && i > 0); hang.round = !S.front; hang.held = !!edgeOf('hem'); /* its edge stays at the hips, and nothing goes on along the legs */ for (const [i, loop] of holes.entries()) { yield; limb(i, S, S.sleeve, loop, 0.285, 1, 0, i ? [ARMT, FORET] : [ARMN, FOREN], AT | LEGS4, fitTop, edgeOf('cuffs')); } yield;
    if (ends.neck.hood) { // lies on the back below the neck
      const cols = grid[0].length, n0 = S.front ? ((cols - 1) * PI) / (PI - S.front) : cols, half = round((2.05 / (2 * PI)) * n0), C = 2 * half + 1, back = S.front ? (cols - 1) / 2 : round((-side / 4) * cols), neck = Array.from({ length: C }, (_, c) => (((c - half) * side + back) % cols + cols) % cols), g = ring(-1, 2.5); // its first row is the edge of the neck
      const rows = HOOD.map(([ro, h, far], r) => (r ? Array.from({ length: C }, (_, c) => { const a = ((c - half) / n0) * 2 * PI, b = max(0, cos(a * 0.75)), w = 0.55 + 0.45 * b; return point({ g, a: sin(a) * ro * girth * (1 + 0.036 * r * (1 - b)), b: -side * (cos(a) * ro * girth * w + 0.012), c: h * (h < 0 ? b : 0.4 + 0.6 * b) + 0.03 * (1 - b) + 0.02, far: far * (0.5 + 0.5 * cos(a / 2.6)), fly: min(0.4, r / 12), cut: { gsm: 0.5, hold: 90, vent: 0 }, layer: 2, own: YOKE, touch: AT | bit(HEAD, YOKE, ARMN, ARMT) }, 0); }) : neck.map((c) => grid[0][c])));
      for (let r = 0; r + 1 < rows.length; r++) for (let c = 0; c + 1 < C; c++) { const q = [rows[r][c], rows[r + 1][c], rows[r + 1][c + 1], rows[r][c + 1]]; quads.push(...(side < 0 ? q : q.reverse())); } for (let c = 0; c < C; c++) column(rows.map((r) => r[c])); rows.forEach((r) => column(r));
    }
  }

  const rowEnd = S ? (edgeOf('hem') ? S.held : ends.toplen) : 0;
  yield; const n = V.length, get = (f) => Float64Array.from(V, f), net = { n, quads: Int32Array.from(quads), bends, wide: wide4, gsm: get((p) => p.cut.gsm * stuff.weight), hold: get((p) => max(p.cut.hold * stuff.hold * (p.stiff || 1), 60 * (p.held || 0))), vent: get((p) => p.cut.vent), loose: get((p) => p.far), free: get((p) => p.fly), layer: get((p) => p.layer), own: Int8Array.from(V, (p) => p.own), planes, half: Int8Array.from(V, halfOf), bore: get((p) => p.bore || 0), solid: bit(FOOTN, FOOTT, HEAD), bone: [0, 0, 0, 0, 3, 4, 3, 4, 1, 2, 1, 2, 0, 0], tube: Int8Array.from(V, (p) => p.g.on), snug: get((p) => (p.layer || !S ? 0 : p.g.on < 0 ? 0.012 : p.g.t < (ends.leglen < 1.2 ? 0.6 : 0.95) ? 0.014 + 0.04 * max(0, p.g.t - 0.5) : 0)), sway: get((p) => (p.c !== undefined && !p.uneven ? 0 : p.g.on >= 0 ? (p.g.on > 1 && p.g.t > 1.4 ? 0 : SWAY * hypot(p.a, p.b)) : p.cut.front ? 0 : 0.35 * hypot(p.a, p.b))), place: get((p) => p.g.t * (p.g.on < 0 ? 0.24 : p.g.on < 2 ? 0.285 : 0.44)), touch: Int32Array.from(V, (p) => p.touch) };
  /* the limbs of the moment */
  function limbsAt(B) {
    const put = (b, p, q, r0, r1, before = 0, after = 0) => { const o = b * LIMB, d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], l = hypot(...d) || 1; for (let k = 0; k < 3; k++) { B[o + k] = p[k] - (d[k] / l) * before; B[o + 3 + k] = q[k] + (d[k] / l) * after; } B[o + 6] = r0; B[o + 7] = r1; B[o + 8] = B[o + 9] = B[o + 10] = 0; B[o + 11] = 1; };
    const at = (i) => [j3(i, 0), j3(i, 1), j3(i, 2)]; for (const [b, i, j, r0, r1] of ROUND) { const from = at(i); if (b >= FOOTN) from[1] -= 0.012; const more = b >= FOOTN ? 0.004 + max(0, gap - 0.034) : 0; /* wide threads would cut the corner of a heel */ const fat = b >= FOOTN ? 1 : girth; put(b, from, at(j), r0 * fat + more, r1 * fat + more, b >= FOOTN ? 0.03 : 0, b === FOREN || b === FORET ? 0.1 : 0); } const hips = at(J.HIPS), chest = at(J.CHEST), head = at(J.HEAD), shN = at(J.SHN), shT = at(J.SHT);
    put(TRUNK0, hips, mid, 0.182 * girth, 0.17 * girth, 0.02, 0.02); put(TRUNK1, mid, chest, 0.17 * girth, 0.178 * girth, 0.02, 0); bones(J.HIPS, -1, J.CHEST); [[TRUNK0, 0.4, 1.34], [TRUNK1, 1.5, 1.5]].forEach(([b, t, flat]) => { trunkAt(t, F); const o = b * LIMB; B[o + 8] = F[9]; B[o + 9] = F[10]; B[o + 10] = F[11]; B[o + 11] = flat; });
    put(YOKE, shN.map((x, k) => x * 0.86 + shT[k] * 0.14), shT.map((x, k) => x * 0.86 + shN[k] * 0.14), 0.066, 0.066); head[1] += 0.045; put(HEAD, chest, head, 0.066, 0.155); const h = HEAD * LIMB; for (let k = 0; k < 3; k++) B[h + k] = head[k] - (head[k] - chest[k]) * 0.05;
  }
  const fill = (T, B) => { ringsAt(); homes(T); fold(); crease(T); spreadOut(T); drape(T); limbsAt(B); };
  joints.set(STRAIGHT); yield; const cloth = yield* knitting(net, LIMBS, fill, { ...stuff, gap, stretch: (i, j) => (V[i].g !== V[j].g ? (V[i].held === 1 && V[j].held === 1 ? 1 : max(more[i], more[j])) : V[i].held === 1 ? 1 : 1.02) });
  yield; /* the hems of thick cloth: every edge with cloth on one side only. edge: faces between the outside and the inside of the hem, and from there back to the cloth, on points of their own from n on. rim: for each of those the point of the cloth it goes with, and the one next to it in the row behind, or -1 when it is itself in that row, where the inside ends just under the cloth */
  const rim = [], edge = []; if (stuff.bulk) {
    const seen = new Map(); for (let q = 0; q < quads.length; q += 4) for (let k = 0; k < 4; k++) { const a = quads[q + k], b = quads[q + ((k + 1) & 3)], key = min(a, b) * n + max(a, b); seen.set(key, seen.has(key) ? null : [a, b, quads[q + ((k + 3) & 3)], quads[q + ((k + 2) & 3)]]); }
    const inner = new Map(), put = (i, back) => { const key = back < 0 ? -1 - i : i; let r = inner.get(key); if (r === undefined) { inner.set(key, r = n + rim.length / 2); rim.push(i, back); } return r; };
    for (const e of seen.values()) if (e && !(V[e[0]].held === 1 && V[e[1]].held === 1)) { const [a, b, a1, b1] = e, p = put(a, a1), q = put(b, b1); edge.push(b, a, p, q, q, p, put(a1, -1), put(b1, -1)); }
  }
  yield; /* The bands and the cloth gathered above them, four times as fine round the edge as the weave, so that pleats and ribs can be seen. They stand in for the faces between those rings (hide). fine: for each of its points the two points of the cloth it lies between; how far along, metres out, and its colour times theirs */
  const hide = new Set(), fine = [], fineAt = [], fineFaces = [], SUB = 4; for (const { rows, tail, edge: e, round, group } of trims) {
    const C = rows[0].length, segs = round ? C : C - 1, wide = segs * SUB, top = rows.length - 2, wild = (c) => { const x = sin((c >> 1) * 12.9898 + rows[0][0]) * 43758.5453; return 0.55 + 0.45 * (x - Math.floor(x)); }, strips = [[], [], []]; // cloth above, the band, cloth below
    for (const [list, a] of [[rows.slice(0, top + 1), 0], [rows.slice(top), 1], [tail, 2]]) for (let r = 0; r + 1 < list.length && (a < 2 || e.tail); r++) for (let c = 0; c < segs; c++) hide.add(list[r][c] * n + list[r + 1][c]);
    for (let r = 0; r <= top; r++) strips[0].push([rows[r], (e.pleat * r) / top, 0, 1, e.pleat > 0.003]); const last = rows[top + 1], rib = e.pleat > 0.003 ? 0.0012 : 0.0016;
    strips[1].push([rows[top], 0, -e.pleat - 0.003, e.dark * 0.6], [rows[top], rib, 0.005, e.dark], [last, rib, 0.005, e.dark], [last, 0, -0.003, e.dark * 0.6]); if (e.tail) tail.forEach((l, r) => strips[2].push([l, e.pleat * (1 - r / (tail.length - 1)), 0, 1, true]));
    for (const strip of strips) { let was = -1; for (const [l, amp, out, dark, odd] of strip) { const at = n + rim.length / 2 + fine.length / 2; for (let k = 0; k <= wide; k++) { const c = min(segs - 1, (k / SUB) | 0), up = k & 1 ? -1 : 1, a = amp * (odd ? wild(k % wide) : 1); fine.push(l[c], l[(c + 1) % C]); fineAt.push(k / SUB - c, out + up * a, dark * (up < 0 ? 1 - min(0.34, a * 160) : 1), 0); } if (was >= 0) for (let k = 0; k < wide; k++) fineFaces.push(was + k, at + k, at + k + 1, was + k + 1); was = at; } }
  }
  if (S?.raw) { // the cut itself, finer than the weave: a small tooth at every thread and between them, and here and there a loose thread that hangs from it
    const g = hang.grid, last = g[g.length - 1], over = g[g.length - 2], C = last.length, dice = (c, k) => { const x = sin(c * 91.7 + k * 37.3) * 43758.5453; return x - Math.floor(x); }, put = (i, j, u, dark) => { fine.push(i, j); fineAt.push(u, 0, dark, 0); return n + rim.length / 2 + fine.length / 2 - 1; };
    for (let c = 0; c < C; c++) { const e = hang.round ? (c + 1) % C : c + 1, b = hang.round ? (c + C - 1) % C : c - 1, i = last[c], h = over[c], tooth = (u0, u1, down, dark) => { if (e >= C || b < 0) return; const p = put(last[b], i, u0, 1), q = put(i, last[e], u1, 1), t = put(h, i, 1 + down / gap, dark); fineFaces.push(p, q, t, t); }; tooth(0.5 + 0.4 * dice(c, 1), 0.1 + 0.4 * dice(c, 2), 0.004 + 0.012 * dice(c, 3), 0.95); if (dice(c, 4) < 0.3) tooth(0.98, 0.03, 0.025 + 0.035 * dice(c, 5), 1.1); }
  }
  const drawn = []; for (let q = 0; q < quads.length; q += 4) if (!hide.has(quads[q] * n + quads[q + 1])) drawn.push(quads[q], quads[q + 1], quads[q + 2], quads[q + 3]);
  /* which part of its garment each point is, for the editor */
  const spot = Uint8Array.from(V, (p, i) => { const { on, t } = p.g, name = hue[i] ? (on < 0 ? (t > ends.rise - 0.2 ? 'rise' : 'seat') : t > ends.leglen - 0.3 ? 'ankles' : 'legs') : p.layer === 2 || (on < 0 && (t > 2.24 || (p.c && t > 2))) ? 'neck' : on < 0 ? (t < rowEnd + 0.4 ? 'hem' : 'body') : t > ends.sleeves - 0.25 ? 'cuffs' : 'sleeves'; return SPOTS.indexOf(name); });
  return { spot, fine: Int32Array.from(fine), fineAt: Float32Array.from(fineAt), faces: [...drawn, ...edge, ...fineFaces], cloth, stuff, puff: net.loose.map((l) => stuff.bulk * min(1, l / 0.05)), rim: Int32Array.from(rim), edge, joints, mid, side, top, legs, hue: Uint8Array.from(hue), band: Float32Array.from(band) };
}

// @sec: drawing
const REACH = 24, FINE = 0.034, COARSE = 0.046; // how far away clothes are worked out (m); metres between threads: yours, and everybody else's
/* a slow phone gets less: how many wear cloth, how fine yours is, how many steps a picture at most (5 is all of them at 60 pictures a second). It goes down one when the clothes usually take longer than the budget, and stays there. At the last one everybody is back in the stiff clothes that are part of the body */
const LEVELS = [{ near: 3, mine: FINE, most: 14 }, { near: 2, mine: COARSE, most: 4 }, { near: 1, mine: COARSE, most: 3 }, { near: 0, mine: COARSE, most: 3 }], WARM = 90, SPAN = 60;
const ME = new Set(['me', 'you']); // you, riding and on the skater page: always among those in cloth, and in the fine weave

/** budget: ms a picture the clothes may take: the median of a second counts, so a hiccup doesn't, and cutting new clothes is left out. Giving cloth up altogether takes half as much again; level: where in LEVELS it starts; least: the last one it goes down to. */
export function createGarments({ THREE, group, material, budget = 3, level = 0, least = LEVELS.length - 1, now = () => performance.now() }) {
  const all = new Map(), wind = { x: 0, y: 0, z: 0 }, felt = { x: 0, y: 0, z: 0 }, still = { wx: 1.6, wz: 0.8, rain: 0 }, ink = new THREE.Color(), tint = [new Float32Array(3), new Float32Array(3)]; let clock = 0, busy = 0, air = null, wet = 0, spent = 0, pics = 0; const took = [], order = [];
  /* the same clothes in another weave are cut while he still wears the old ones, a step a picture, and go on moving as those did */
  function* recut(old, ...how) {
    const suit = yield* cutting(...how), a = suit.cloth, b = old.cloth, from = new Int32Array(a.n); for (let i = 0; i < a.n; i += 100) { yield; nearest(a, b, from, i, min(a.n, i + 100));
    } return { suit, from };
  }
  function nearest(a, b, from, i0, i1) {
    const A = a.home, B = b.home, ta = a.tube, tb = b.tube, la = a.layer, lb = b.layer; for (let i = i0; i < i1; i++) { let best = 9; from[i] = -1; for (let j = 0; j < tb.length; j++) { if (ta[i] !== tb[j] || la[i] !== lb[j]) continue; const x = A[3 * i] - B[3 * j], y = A[3 * i + 1] - B[3 * j + 1], z = A[3 * i + 2] - B[3 * j + 2], d = x * x + y * y + z * z; if (d < best) { best = d; from[i] = j; } } }
  }
  function build(o, suit, key) {
    drop(o); const { n, quads } = suit.cloth, all4 = suit.faces, thick = n + suit.rim.length / 2, N = thick + suit.fine.length / 2, index = []; for (let q = 0; q < all4.length; q += 4) index.push(all4[q], all4[q + 1], all4[q + 2], all4[q], all4[q + 2], all4[q + 3]);
    const g = new THREE.BufferGeometry(), at = () => { const a = new THREE.BufferAttribute(new Float32Array(3 * N), 3); a.setUsage(THREE.DynamicDrawUsage); return a; }; g.setAttribute('position', at()); g.setAttribute('normal', at()); g.setAttribute('color', at()); g.setAttribute('behind', new THREE.BufferAttribute(Float32Array.from({ length: N }, (_, i) => suit.hue[i < n ? i : i < thick ? suit.rim[2 * (i - n)] : suit.fine[2 * (i - thick)]] * 0.03), 1)); g.setIndex(index); const mesh = new THREE.Mesh(g, material()); mesh.frustumCulled = false; mesh.name = 'clothes'; group.add(mesh); Object.assign(o, { suit, mesh, key, fresh: true, mean: new Float32Array(3 * n), count: new Uint8Array(n) }); for (const i of quads) o.count[i]++;
  }
  let near1 = null, far1 = null;
  function drop(o) { o.next = null; if (o.mesh) { group.remove(o.mesh); o.mesh.geometry.dispose(); o.mesh = null; } }
  /* points, which way they face, and how deep in a fold they lie, which is where cloth is dark */
  function draw(o) {
    const { cloth, hue, band, rim, puff, stuff, spot } = o.suit, lit = o.glow > 0.01 ? o.glow : 0, { bulk, smooth } = stuff, { X, normal: M, quads, n, sink, cover } = cloth, Z = o.mesh.geometry.attributes.position.array, g = o.mesh.geometry.attributes, Q = g.color.array, S = o.mean.fill(0); g.normal.array.set(M);
    for (let q = 0; q < quads.length; q += 4) { const a = 3 * quads[q], b = 3 * quads[q + 1], c = 3 * quads[q + 2], d = 3 * quads[q + 3]; for (let k = 0; k < 3; k++) { const s = X[a + k] + X[b + k] + X[c + k] + X[d + k]; S[a + k] += s; S[b + k] += s; S[c + k] += s; S[d + k] += s; } }
    for (let i = 0, k = 0; i < n; i++, k += 3) { const w = 1 / (4 * (o.count[i] || 1)), even = o.count[i] === 4 ? smooth : 0, thick = puff[i] * (1 - cover[i]); for (let q = 0; q < 3; q++) Z[k + q] = X[k + q] + (S[k + q] * w - X[k + q]) * even + M[k + q] * thick; cloth.outside(i, Z); for (let q = 0; q < 3; q++) Z[k + q] += sink[k + q]; const cup = (S[k] * w - X[k]) * M[k] + (S[k + 1] * w - X[k + 1]) * M[k + 1] + (S[k + 2] * w - X[k + 2]) * M[k + 2], deep = max(0.5, min(1.1, 1 - 55 * (cup + 0.0015))) * band[i], c = tint[hue[i]]; Q[k] = c[0] * deep; Q[k + 1] = c[1] * deep; Q[k + 2] = c[2] * deep; if (lit && (o.lights >> spot[i]) & 1) for (let q = 0; q < 3; q++) Q[k + q] += (1 - Q[k + q]) * lit; }
    for (let r = 0, k = 3 * n; r < rim.length; r += 2, k += 3) { // the inside of a hem: as far in as the cloth is thick, facing away from the row behind it
      const i = 3 * rim[r], j = 3 * rim[r + 1], N1 = g.normal.array; if (j < 0) { for (let q = 0; q < 3; q++) { Z[k + q] = Z[i + q] - M[i + q] * 0.35 * bulk; Q[k + q] = Q[i + q] * 0.72; N1[k + q] = -M[i + q]; } continue; }
      const x = X[i] - X[j], y = X[i + 1] - X[j + 1], z = X[i + 2] - X[j + 2], l = 1 / (hypot(x, y, z) || 1); for (let q = 0; q < 3; q++) { Z[k + q] = Z[i + q] - M[i + q] * bulk; Q[k + q] = Q[i + q] * 0.72; } N1[k] = x * l; N1[k + 1] = y * l; N1[k + 2] = z * l;
    }
    const { fine, fineAt } = o.suit, N1 = g.normal.array; for (let f = 0, k = 3 * n + 1.5 * rim.length, w = 0; f < fine.length; f += 2, k += 3, w += 4) {
      const i = 3 * fine[f], j = 3 * fine[f + 1], u = fineAt[w], out = fineAt[w + 1], dark = fineAt[w + 2]; for (let q = 0; q < 3; q++) { const m = M[i + q] + (M[j + q] - M[i + q]) * u; N1[k + q] = m; Z[k + q] = Z[i + q] + (Z[j + q] - Z[i + q]) * u + m * out; Q[k + q] = (Q[i + q] + (Q[j + q] - Q[i + q]) * u) * dark; }
    }
    g.position.needsUpdate = g.normal.needsUpdate = g.color.needsUpdate = true;
  }
  return {
    /** The weather he stands in: { wx, wz, rain } as fx.setWeather takes it, read every picture; null for a light breeze. */
    setAir(w) { air = w || null; },
    begin(dt) {
      if (busy && ++pics > WARM && took.push(spent) >= SPAN) { took.sort((a, b) => a - b); if (took[SPAN >> 1] > budget * (level === LEVELS.length - 2 ? 1.5 : 1) && level < least) { level++; pics = 0; } took.length = 0; }
      /* who wears cloth in this picture: you, then the nearest. Somebody who has it on keeps it until another is clearly nearer, or it would change to and fro */
      order.length = 0; for (const [id, o] of all) { if (clock - o.asked < 0.3) { o.rank = ME.has(id) ? -1 : o.away * (o.on ? 0.6 : 1); order.push(o); } else o.on = false; } order.sort((a, b) => a.rank - b.rank); let places = LEVELS[level].near; for (const o of order) { const was = o.on; o.on = places > 0 && o.away < REACH * REACH * (was ? 1.2 : 1); if (o.on) places--; }
      clock += dt; busy = 0; spent = 0; const w = air || still; gust(w, clock, wind); const soak = min(1, (w.rain || 0) / 2.5); wet += (soak - wet) * (1 - exp(-dt / 6)); for (const o of all.values()) if (o.mesh) o.mesh.visible = false;
    },
    /** Does he wear cloth in this picture? If not he is drawn in the stiff clothes, which cost nothing here. Ask once a picture, before wear; away: metres from the camera, squared. */
    takes(id, kit, away) {
      if (kit.top === 'suit' || (!CUTS[kit.top] && !CUTS[kit.legs])) return false; let o = all.get(id); if (!o) { all.set(id, o = { seen: -9, vy: 0, y: 0, on: false }); let n = 0; for (const x of all.values()) if (x.on) n++; o.on = away < REACH * REACH && n < LEVELS[level].near; } o.asked = clock; o.away = away; return o.on;
    },
    /** For whom takes said yes. kit.top, kit.legs, kit.fabric and what is in FORM; w: his joints in the scene; mid: the middle of his back (Vector3); p: x, z and vx, vz; y: the road under him; away: metres from the camera, squared. true when he wears cloth. */
    wear(id, kit, w, mid, side, K, p, y, dt, away, topHex, legHex, fresh) {
      const top = CUTS[kit.top] ? kit.top : '', legs = kit.top !== 'suit' && CUTS[kit.legs] ? kit.legs : ''; if (!top && !legs) return false; const { mine, most } = LEVELS[level], o = all.get(id), gap = ME.has(id) ? mine : COARSE; const fabric = FABRICS[kit.fabric] ? kit.fabric : 'medium'; const form = formOf(kit), key = `${top} ${legs} ${side} ${gap} ${fabric} ${Object.values(form).join(' ')}`; if (o.key !== key) {
        const how = [top, legs, side, gap, fabric, form], same = key.replace(` ${gap} `, ' '), cut = `${top} ${legs} ${form.fit} ${form.legfit}`; if (o.mesh && !fresh && o.side === side) { /* other clothes were chosen, on the skater page: they are there within a few pictures, and while a slider moves each is finished before the next is begun */
          const chosen = o.same !== same; if (!o.next || (!chosen && o.next.key !== key)) o.next = { key, same, work: recut(o.suit, ...how) }; const t = chosen ? now() : 0; let r; do r = o.next.work.next(); while (!r.done && chosen && now() - t < 7); if (r.done) { const old = o.suit.cloth, { key: k, same: s } = o.next; build(o, r.value.suit, k); o.same = s; if (o.cut === cut) o.old = { old, from: r.value.from }; o.cut = cut; /* a tighter cut must not hang in as far as the loose one did: that is inside him */ }
        } else { build(o, cutOutfit(...how), key); o.same = same; o.cut = cut; } o.side = side;
      } const t0 = now();
      const { joints, cloth } = o.suit; for (let i = 0; i < 51; i += 3) { joints[i] = (w[i] - p.x) / K; joints[i + 1] = (w[i + 1] - y) / K; joints[i + 2] = (w[i + 2] - p.z) / K; } o.suit.mid[0] = (mid.x - p.x) / K; o.suit.mid[1] = (mid.y - y) / K; o.suit.mid[2] = (mid.z - p.z) / K;
      [topHex, legHex].forEach((hex, i) => { ink.setHex(hex); const k = 1 - 0.35 * wet; tint[i][0] = ink.r * k; tint[i][1] = ink.g * k; tint[i][2] = ink.b * k; });
      const new1 = fresh || (o.fresh && !o.old) || clock - o.seen > 0.1 + dt; o.seen = clock; busy++;
      if (o.old) { cloth.reset(); cloth.take(o.old.old, o.old.from); o.old = null; o.fresh = false; o.young = 4; }
      if (new1) { cloth.reset(); o.vy = 0; o.y = y; o.fresh = false; } const vy = dt > 0 ? max(-15, min(15, (y - o.y) / dt)) : o.vy, was = o.vy; o.vy += (vy - o.vy) * (1 - exp(-dt / 0.09)); o.y = y;
      felt.x = wind.x - (p.vx || 0); felt.y = wind.y - o.vy; felt.z = wind.z - (p.vz || 0);
      cloth.step(dt, felt, { gravity: max(0, min(35, 9.81 + (dt > 0 ? (o.vy - was) / dt : 0))), wet, floor: 0.012, most: o.young > 0 ? min(most, 5 - o.young--) : most }); // a new weave starts gently: its code is slow for the first few pictures
      o.mesh.visible = true; o.mesh.position.set(p.x, y, p.z); o.mesh.scale.setScalar(K); draw(o); spent += now() - t0; return true;
    },
    /** Those not seen for a while are given back. */
    tidy() { for (const [id, o] of all) { if (clock - o.seen > 3 && o.mesh) { drop(o); o.key = ''; } if (clock - o.asked > 3) { drop(o); all.delete(id); } } },
    /** For tests and playgrounds. */
    /** For the editor: parts of his clothes lit up. names: some of SPOTS; amount 0..1. */
    glow(id, names, amount) { const o = all.get(id); if (o) { o.lights = names.reduce((s, x) => s | (1 << SPOTS.indexOf(x)), 0); o.glow = amount; } },
    /** What a ray (THREE.Raycaster) meets first of him: { spot: one of SPOTS, or 'head', 'hands', 'feet' }, or null. */
    hit(id, ray) {
      const o = all.get(id); if (!o?.mesh) return null; o.mesh.updateMatrixWorld(true); const g = o.mesh.geometry, { cloth, spot, joints, rim, fine } = o.suit, n = cloth.n, thick = n + rim.length / 2; g.boundingSphere = null; const [h] = ray.intersectObject(o.mesh, false); let best = h ? h.distance : 1e9, name = null; if (h) { const a = h.face.a; name = SPOTS[spot[a < n ? a : a < thick ? rim[2 * (a - n)] : fine[2 * (a - thick)]]]; }
      near1 ||= new THREE.Vector3(); far1 ||= new THREE.Vector3(); const K = o.mesh.scale.x; for (const [part, i, r] of [['head', J.HEAD, 0.16], ['hands', J.HANDN, 0.1], ['hands', J.HANDT, 0.1], ['feet', J.ANKN, 0.09], ['feet', J.ANKT, 0.09], ['feet', J.TOEN, 0.09], ['feet', J.TOET, 0.09]]) { near1.fromArray(joints, 3 * i).multiplyScalar(K).add(o.mesh.position); ray.ray.closestPointToPoint(near1, far1); const d = far1.distanceTo(ray.ray.origin) - r * 0.6; if (far1.distanceTo(near1) < r && d < best) { best = d; name = part; } } return name && { spot: name };
    },
    /** Where his clothes are: his joints from (x, y, z), K times as large. */
    at(id) { const o = all.get(id); return o?.mesh ? { joints: o.suit.joints, K: o.mesh.scale.x, x: o.mesh.position.x, y: o.mesh.position.y, z: o.mesh.position.z } : null; },
    of: (id) => all.get(id)?.suit, get wind() { return wind; }, get wet() { return wet; }, get level() { return level; },
    dispose() { for (const o of all.values()) drop(o); all.clear(); },
  };
}
