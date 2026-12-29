/* Corners for the practice ground (practice.mjs): what a road does under a rider for the few seconds of a slide, as it turns, tips and steepens.
   A corner is three lists, one number every STEP metres: k how sharply the road turns (1/m, + to the right), g how steep it goes down, c how much its right side is higher (camber).
   Two kinds: made up, spread evenly, and cut from the generated roads in site/v3/game/tracks. Two whole roads are never practised on, they are the exam.
   train.mjs and score.mjs cut them when corners.json is missing (it is not in git, the roads are) or was cut from other roads or by other code. */
import { readFileSync, renameSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { codeOf, fingerprint } from './record.mjs';

export const STEP = 2, PIECE = 90; // m between numbers, how many of them in a piece (180 m: four linked slides at speed)
const FILE = new URL('corners.json', import.meta.url), BEFORE = 30; // m of road before the middle of the corner
export const ROADS = { practice: ['hwy35-skyline-r4w', 'montevina-road', 'mt-hamilton', 'old-san-marcos', 'san-jose-r4w'], exam: ['jamison-creek', 'tuna-canyon'] };

let cut = null;
export const cutCorners = () => (cut ??= existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : { practice: [], exam: [] });
/** Which corners these are, for a record: 'practice' or 'exam'. */
export const cornersPrint = (set) => fingerprint(JSON.stringify(cutCorners()[set]), true);

/** A corner nobody built: a straight, a bend that comes and goes smoothly, and for linked slides one the other way after it. */
export function makeCorner(r, linked) {
  const pick = (a, b) => a + (b - a) * r(), k = [], g = [], c = [], way = r() < 0.5 ? 1 : -1;
  const radius = 10 * 8 ** r(), long = Math.min(70, radius * pick(0.5, 2.4)), from = pick(10, 40), again = linked && r() < 0.6 ? from + long + pick(5, 30) : 1e9; // 10 to 80 m, tight ones as often as wide ones
  const g0 = pick(0.02, 0.16), g1 = pick(0.02, 0.16), turnAt = pick(10, 60), bank = pick(-0.05, 0.09), crown = pick(-0.02, 0.02); // bank: + leans into the bend, - is off camber
  const bend = (s, a) => { const u = (s - a) / long, e = 0.25; return u <= 0 || u >= 1 ? 0 : u < e ? u / e : u > 1 - e ? (1 - u) / e : 1; };
  for (let i = 0; i < PIECE; i++) {
    const s = i * STEP, b = way * (bend(s, from) - bend(s, again)), u = Math.max(0, Math.min(1, (s - turnAt) / 30));
    k.push(b / radius); g.push(g0 + (g1 - g0) * u * u * (3 - 2 * u)); c.push(crown * (1 - Math.abs(b)) - bank * b); // turning right, a road banked into the bend is lower on the right
  }
  return { k, g, c, way };
}

/** Pieces of a road, one round each bend. */
async function cutRoad(id) {
  const { loadTrackCourse } = await import('../../tools/calibration/loss.mjs'), road = loadTrackCourse(id), n = Math.floor(road.lengthM / STEP), P = [], out = [];
  for (let i = 0, j = 0; i <= n; i++) { const s = i * STEP; while (j < road.arc.length - 2 && road.arc[j + 1] < s) j++; const t = Math.min(1, (s - road.arc[j]) / (road.arc[j + 1] - road.arc[j] || 1)), a = road.poly[j], b = road.poly[j + 1]; P.push([a[0] + t * (b[0] - a[0]), a[2] + t * (b[2] - a[2])]); }
  const h = P.map((_, i) => { const a = P[Math.max(0, i - 3)], b = P[Math.min(n, i + 3)]; return Math.atan2(b[1] - a[1], b[0] - a[0]); }); for (let i = 1; i <= n; i++) h[i] = h[i - 1] + Math.atan2(Math.sin(h[i] - h[i - 1]), Math.cos(h[i] - h[i - 1])); // the way it goes, over 12 m
  const k = h.map((_, i) => (h[Math.min(n, i + 2)] - h[Math.max(0, i - 2)]) / ((Math.min(n, i + 2) - Math.max(0, i - 2)) * STEP)), g = [], c = [];
  for (let i = 0; i <= n; i++) { const q = road.at(P[i][0], P[i][1]), C = Math.cos(h[i]), S = Math.sin(h[i]); g.push(-(q.gx * C + q.gz * S)); c.push(-q.gx * S + q.gz * C); }
  const soft = (q, w = 2) => q.map((_, i) => { let a = 0, m = 0; for (let j = Math.max(0, i - w); j <= Math.min(n, i + w); j++) { a += q[j]; m++; } return a / m; }), G = soft(g), Cc = soft(c), short = (q) => Array.from(q, (x) => +x.toFixed(4));
  for (let i = BEFORE / STEP; i + PIECE - BEFORE / STEP < n; i++) { // the sharpest spot of every bend tighter than 90 m, at least 16 m apart
    const a = Math.abs(k[i]); if (a < 1 / 90) continue; let top = true; for (let j = -8; j <= 8; j++) if (Math.abs(k[i + j] || 0) > a) top = false; if (!top) continue;
    const from = i - BEFORE / STEP; if (Math.max(...G.slice(from, from + 40)) > 0.25) continue;
    out.push({ road: id, at: i * STEP, way: Math.sign(k[i]), k: short(k.slice(from, from + PIECE)), g: short(G.slice(from, from + PIECE)), c: short(Cc.slice(from, from + PIECE)) }); i += 8;
  }
  return out;
}

/** The ground under him: always a flat piece, that turns, tips and steepens with the distance he has gone down the road. No edges, so he can't leave it. */
export function createGround() {
  const s = { d: 0, dir: 0, x: 0, y: 0, z: 0, gx: 0, gz: 0 }, o = { y: 0, gx: 0, gz: 0, lift: 0 }; let q = null;
  const read = (a, u) => { const i = Math.min(PIECE - 1, Math.floor(u)), j = Math.min(PIECE - 1, i + 1), t = Math.min(1, u - i); return a[i] + (a[j] - a[i]) * t; };
  function tip() { const u = s.d / STEP, g = read(q.g, u), c = read(q.c, u), C = Math.cos(s.dir), S = Math.sin(s.dir); s.gx = -g * C - c * S; s.gz = -g * S + c * C; }
  return {
    s, start(corner) { q = corner; s.d = s.dir = s.x = s.y = s.z = 0; if (q) tip(); },
    /** After a tick: he is at x, z and went on at vx, vz. */
    move(x, z, vx, vz) { s.y += s.gx * (x - s.x) + s.gz * (z - s.z); s.x = x; s.z = z; const on = Math.max(0, (vx * Math.cos(s.dir) + vz * Math.sin(s.dir)) / 60); s.dir += on * read(q.k, s.d / STEP); s.d += on; tip(); },
    at(x, z) { o.y = s.y + s.gx * (x - s.x) + s.gz * (z - s.z); o.gx = s.gx; o.gz = s.gz; return o; },
  };
}

/** What corners.json has to be cut from: the roads as they are now, and the code that cuts (STEP and PIECE are in it). */
const cutFrom = () => fingerprint([codeOf(import.meta.url), ...Object.values(ROADS).flat().flatMap((id) => ['roads.bin', 'routes.json', 'meta.json'].map((f) => fingerprint(new URL(`../../site/v3/game/tracks/${id}/${f}`, import.meta.url))))].join(), true);
/** Cuts them if that wasn't done yet, or from something else. Whoever starts workers does this first. */
export async function ensureCorners() {
  const from = cutFrom(); if (cutCorners().from === from) return;
  const out = { from }; for (const set of ['practice', 'exam']) { out[set] = []; for (const id of ROADS[set]) { const a = await cutRoad(id); out[set].push(...a); console.log(set, id, a.length, 'corners'); } }
  const half = `${fileURLToPath(FILE)}.${process.pid}`; writeFileSync(half, JSON.stringify(out) + '\n'); renameSync(half, FILE); cut = null; // in one go: another training may be reading it
}
