/* A shod foot on grip tape: how much side force and turning force it can pass on before it slips, and how far out it can press, by where it stands and how the deck is shaped there.
   The sole is a bed of small springs under a stiff foot. Each spot presses on the deck's real surface (deck.mjs) square to it, sticks until the grip tape can't hold it, then drags. The foot is carried sideways (or turned) a little at a time while its weight and the middle of its pressure stay where the rider puts them, and settles anew each time.
   So concave is not a factor here: a rail that rises ahead of the push holds because it faces the foot.
   x toward the nose, y to the left. SI units. The toes bend up at the ball. Not in it: toes that claw, a foot that twists or bends at the arch, how strong his ankles are. */
import { riseAt, halfAt, ANGLES } from './deck.mjs';
const { abs, max, min, sqrt, sin, cos, exp, PI, hypot } = Math, MM = 0.001;

/** Friction of a shoe on grip tape. The only figures found are for a bare foot on dry 100-grit emery paper: 1.44 at 400 N, 1.42 at 600, 1.40 at 800, with shoes below that [LIT: journals.ekb.eg/article_80258]. The values here are [GUESS]; pulling a shoe with a scale gives the real one, see DECK.md. */
export const GRIPS = { fresh: 1.1, worn: 0.8, wet: 0.6 };
const FADE = 0.04; // how friction falls with load: 1.44 to 1.40 from 400 to 800 N [LIT, same source]
const BED = 3e7;   // N/m3: sole and flesh together, sinks some 2 mm under a standing rider [GUESS]
const ARCH = 0.35; // the middle of the foot carries less [GUESS]
const SIDE = 0.7;  // sideways against straight down [LIT, order: Mindlin contact]
const DEEP = 0.0065; // m: he presses no harder than this on the spots that carry him, taken over his weight: some 200 kPa [GUESS; the order of the peaks under a walking foot]
const TOES = { from: 0.072, bend: 8 }; // m from the sole's middle, Nm/rad: past the ball the foot bends up with the shoe [GUESS]
/* the sole from above: the page's (render/board.js), 284 mm long. s along the foot, w across */
const halfSole = (s) => { const u = s / 0.142, c = sqrt(max(0, 1 - u * u)); return c * (43 + 7 * u - 9 * exp(-(((u + 0.1) / 0.35) ** 2))) * MM; };

/** The spots of a sole, turned as he stands. */
function sole(toes, angle, step, bed) { const out = []; for (let s = -0.142 + step / 2; s < 0.142; s += step) for (let w = -0.055 + step / 2; w < 0.055; w += step) { if (abs(w) > halfSole(s)) continue; const soft = 1 - (1 - ARCH) * exp(-(((s + 0.025) / 0.035) ** 2)); out.push({ x: s * cos(angle) + w * sin(angle), y: toes * (s * sin(angle) - w * cos(angle)), k: bed * step * step * soft, tip: max(0, s - TOES.from) }); } return out; }

/** Foot k (0 front, 1 back) with its middle at x (m from the deck's middle), y. mu: grip. Returns { press, carry, turn, reach }. */
export function footOn(d, x0, k = 0, { y = 0, toes = -1, angle = ANGLES[k], mu = GRIPS.fresh, step = 0.008, bed = BED } = {}) {
  /* the surface and its slopes, read off a grid */
  const G = 0.002, nx = 240, ny = 140, H = new Float64Array(nx * ny).fill(NaN), at = (i, j) => { const n = i * ny + j; if (Number.isNaN(H[n])) { const x = x0 + (i - nx / 2) * G, yy = (j - ny / 2) * G; H[n] = riseAt(d, x, max(-1.05, min(1.05, yy / halfAt(d, x)))); } return H[n]; };
  const spots = sole(toes, angle, step, bed), n = spots.length, z0 = riseAt(d, x0, 0), tx = new Float64Array(n), ty = new Float64Array(n), tz = new Float64Array(n), nowX = new Float64Array(n), nowY = new Float64Array(n), nowZ = new Float64Array(n), S = new Float64Array(7);
  let last = null; // where the foot was: [dx, dy, turn, z, about x, about y, toes bent up]
  /** Forces on the deck for the foot at q, into S: x, y, down, turning about x, y, z (about its middle, on the deck's middle height there), and what bends the toes up. */
  const feel = (q) => {
    S.fill(0); let deep = 0, on = 0; const [dx, dy, yaw, z, ax, ay, bend] = q, c = cos(yaw), s = sin(yaw), [lx, ly, lyaw, lz, lax, lay, lbend] = last || q, lc = cos(lyaw), ls = sin(lyaw);
    for (let i = 0; i < n; i++) {
      const p = spots[i], rx = p.x * c - p.y * s, ry = p.x * s + p.y * c, X = dx + rx, Y = y + dy + ry; nowX[i] = nowY[i] = nowZ[i] = 0; if (abs(Y) > halfAt(d, x0 + X)) continue;
      const gx = min(nx - 2.001, max(1, X / G + nx / 2)), gy = min(ny - 2.001, max(1, Y / G + ny / 2)), a = gx | 0, b = gy | 0, u = gx - a, v = gy - b, h00 = at(a, b), h10 = at(a + 1, b), h01 = at(a, b + 1), h11 = at(a + 1, b + 1), h = h00 * (1 - u) * (1 - v) + h10 * u * (1 - v) + h01 * (1 - u) * v + h11 * u * v, sx = ((h10 - h00) * (1 - v) + (h11 - h01) * v) / G, sy = ((h01 - h00) * (1 - u) + (h11 - h10) * u) / G;
      const Z = z + ax * ry - ay * rx + bend * p.tip, in1 = h - z0 - Z; if (in1 <= 0) continue; deep += p.k * in1 * in1; on += p.k * in1;
      const l = 1 / sqrt(1 + sx * sx + sy * sy), ox = -sx * l, oy = -sy * l, oz = l, N = p.k * in1 * l; // out of the deck
      const px = p.x * lc - p.y * ls, py = p.x * ls + p.y * lc; let mx = X - (lx + px), my = Y - y - (ly + py), mz = Z - (lz + lax * py - lay * px + lbend * p.tip); const mo = mx * ox + my * oy + mz * oz; mx -= mo * ox; my -= mo * oy; mz -= mo * oz;
      let fx = tx[i] + SIDE * p.k * mx, fy = ty[i] + SIDE * p.k * my, fz = tz[i] + SIDE * p.k * mz; const fo = fx * ox + fy * oy + fz * oz; fx -= fo * ox; fy -= fo * oy; fz -= fo * oz; const f = hypot(fx, fy, fz), most = mu * load ** -FADE * N; if (f > most) { const r = most / f; fx *= r; fy *= r; fz *= r; }
      nowX[i] = fx; nowY[i] = fy; nowZ[i] = fz; const Fx = fx - N * ox, Fy = fy - N * oy, Fz = fz - N * oz, hz = h - z0; S[0] += Fx; S[1] += Fy; S[2] -= Fz; S[3] += ry * Fz - hz * Fy; S[4] += hz * Fx - rx * Fz; S[5] += rx * Fy - ry * Fx; S[6] -= Fz * p.tip;
    }
    return on ? deep / on : 0;
  };
  let load = 1;
  /** Let height, tilt and toes settle until the weight N stands with its middle at cx, cy from the foot's middle. false: it can't. */
  const settle = (q, N, cx, cy) => {
    const off = () => [S[2] - N, (S[3] + cy * N) / 0.05, (S[4] - cx * N) / 0.05, (S[6] - TOES.bend * q[6]) / 0.05];
    for (let round = 0; round < 60; round++) {
      const deep = feel(q), r = off(), miss = hypot(...r); if (miss < 1e-3 * N) return deep < 3 * DEEP ? deep : false;
      const M = r.map((v) => [0, 0, 0, 0, -v]); for (let c = 0; c < 4; c++) { const h = c ? 1e-6 : 1e-8; q[3 + c] += h; feel(q); off().forEach((v, i) => { M[i][c] = (v - r[i]) / h; }); q[3 + c] -= h; }
      let ok = true; for (let c = 0; c < 4; c++) { let p = c; for (let i = c + 1; i < 4; i++) if (abs(M[i][c]) > abs(M[p][c])) p = i; [M[c], M[p]] = [M[p], M[c]]; if (!(abs(M[c][c]) > 1e-6)) { ok = false; break; } for (let i = 0; i < 4; i++) if (i !== c) { const w = M[i][c] / M[c][c]; for (let j = c; j < 5; j++) M[i][j] -= w * M[c][j]; } }
      if (!ok) { q[3] -= 0.0005; continue; } // hangs in the air: down a little
      const go = M.map((m, c) => m[4] / m[c]), cap = min(1, 0.002 / max(1e-12, abs(go[0])), 0.03 / max(1e-12, abs(go[1]), abs(go[2])), 0.1 / max(1e-12, abs(go[3]))) * (round > 25 ? 0.5 : 1); for (let c = 0; c < 4; c++) q[3 + c] += cap * go[c];
    }
    return false;
  };
  const keep = (q) => { last = q.slice(); tx.set(nowX); ty.set(nowY); tz.set(nowZ); };
  /** Stand there afresh. */
  const stand = (N, cx, cy) => { load = max(0.2, N / 400); last = null; tx.fill(0); ty.fill(0); tz.fill(0); const q = [0, 0, 0, 0.004, 0, 0, 0]; for (const w of [0, 0.5, 1]) { if (settle(q, N, cx * w, cy * w) === false) return null; } feel(q); tx.fill(0); ty.fill(0); tz.fill(0); last = q.slice(); feel(q); keep(q); return q; };
  /** The middle of the pressure moves along the foot when he presses toes or heels: from y across the deck to x. */
  const lean = (cy) => cy * cos(angle) / (toes * sin(angle));
  return {
    /** Carry it along (ux, uy), weight N, pressure's middle cy to the left of the foot's middle, until the force stops rising (under 0.5 % more over 4 mm) or the foot has gone `far` (m).
        hold: the most force along that way over the weight. slip: how far the foot moves from no force until it holds 95 % of that (m). play: the same until it carries 0.7 of the weight. null: he can't press there. trace: the whole curve. */
    carry(ux, uy, { N = 445, cy = 0, far = 0.03, pace = 0.0003, trace = null } = {}) {
      const q = stand(N, lean(cy), cy); if (!q) return null; const push = () => (S[0] * ux + S[1] * uy) / N; feel(q); let m = 0, f = push();
      const go = (way) => { m += way * pace; q[0] = ux * m; q[1] = uy * m; if (settle(q, N, lean(cy), cy) === false) return false; feel(q); keep(q); f = push(); return true; };
      while (f > 0 && m > -0.01 && go(-1)); const start = m, line = [[m, f]], back = Math.round(0.004 / pace), top = [f]; // top: the most so far
      while (m - start < far && go(1)) { line.push([m, f]); top.push(max(top.at(-1), f)); const n = top.length - 1; if (n > back && top[n - back] > 0.3 && top[n] < 1.005 * top[n - back]) break; } if (trace) trace.push(...line);
      const when = (v) => { const i = line.findIndex((p) => p[1] >= v); return i < 0 ? Infinity : i === 0 ? line[0][0] : line[i][0] - pace * (line[i][1] - v) / (line[i][1] - line[i - 1][1]); }, hold = top.at(-1), from = when(0); return { hold, slip: when(0.95 * hold) - from, play: when(0.7) - from };
    },
    /** Turn it on the spot: the most turning force over the weight (m), and the angle by then (rad). */
    twist({ N = 445, cy = 0, way = 1, far = 0.4 } = {}) { const q = stand(N, lean(cy), cy); if (!q) return null; let most = 0, where = 0; for (let a = 0.005; a <= far; a += 0.005) { q[2] = way * a; if (settle(q, N, lean(cy), cy) === false) break; feel(q); keep(q); const v = way * S[5] / N; if (v > most) { most = v; where = a; } } return { hold: most, at: where }; },
    /** How far to one side (way 1 left, -1 right) of the foot's middle he can bring the middle of its pressure (m). Times his weight on it, that is how hard this foot can lean the deck. */
    reach(way, { N = 445 } = {}) { let lo = 0, hi = 0.14; for (let i = 0; i < 9; i++) { const c = (lo + hi) / 2, q = stand(N, lean(way * c), way * c), deep = q ? feel(q) : 1; if (q && deep < DEEP) lo = c; else hi = c; } return lo; },
  };
}
