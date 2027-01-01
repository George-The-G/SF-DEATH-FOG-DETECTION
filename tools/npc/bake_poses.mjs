/* Makes site/v3/game/render/easy_data.js: the player's own body (skater/player2.js with render/pose.js), ridden by a random thumb for a few thousand moves and written down as a table that render/easy.js reads for
   everybody else on the street. Run it again after a change of how the player's skater looks:   node tools/npc/bake_poses.mjs   (about a minute; the same code gives the same file)
   What is in it, all in millimetres, for a rider with his toes at +z of his own frame and the front foot at +x:
     RIDE   joints for every height x lean x angle of the board (GRID): the surface nearest to all poses that were seen (least squares, kept smooth where there were few)
     PUSH   joints through one push, KEYS of them from the foot leaving the board to its return, and how much of him it has (off, in thousandths) */
import { writeFileSync } from 'node:fs';
globalThis.matchMedia ??= () => ({ matches: false });
const G = new URL('../../site/v3/game/', import.meta.url).href;
const { createBody, dress } = await import(G + 'skater/player2.js'), { createRig, stepRig } = await import(G + 'render/rig.js'), { FRESH, rideOf, styleOf } = await import(G + 'open/gear.js'), { BTN, STATE } = await import(G + 'core/const.js');
const { GRID, KEYS, WIDE } = await import(G + 'render/easy_grid.js');

const world = { minute: 0, surface: (x, z, hx, hz, o = {}) => Object.assign(o, { y: 0, nx: 0, ny: 1, nz: 0, onRoad: true, edge: 0, s: x, lat: 0, halfW: 500, tx: hx < 0 ? -1 : 1, tz: 0, grade: 0, node: -1, wet: 0 }), collide: (x, z, r, o = {}) => Object.assign(o, { x, z, nx: 0, nz: 0, hits: 0, wedged: false }), nearestRoad: (x, z) => ({ x, z, tx: 1, tz: 0, edge: 0, s: x }) };
let seed = 7; const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }, clamp = (x, a, b) => Math.min(b, Math.max(a, x));
function rider(v) { const b = createBody(world); b.setPreset('ryan_zm1', null); Object.assign(b.s, rideOf(FRESH), { stance: 1 }); b.place(0, 0, 0, v); const rig = createRig(true), p = {}, style = styleOf(FRESH); return { b, p, rig, step(inp, tick) { b.step(inp, { tick, wetMinute: 0, cars: null }); Object.assign(p, b.s); p.body = b.s.body; dress(p, style); stepRig(rig, p, 'ride', 1 / 60, b.s.slide); } }; }
/* stance 1 has his toes at -z of the board: turned over here */
const row = (rig) => { const o = Array.from(rig.j); for (let i = 2; i < 51; i += 3) o[i] *= -1; o.push(...(rig.bow || [0, 0]), ...(rig.top ? [rig.top[0], rig.top[1], -rig.top[2]] : [0, 1, 0])); return o; };

// the grid: weights of the eight corners round (deep, lean, slide)
const dims = GRID.map((g) => g.length), N = dims[0] * dims[1] * dims[2], M = Array.from({ length: N }, () => new Float64Array(N)), R = Array.from({ length: N }, () => new Float64Array(WIDE));
function corners(q) { let c = [[0, 1]]; GRID.forEach((g, a) => { const x = clamp(q[a], g[0], g.at(-1)); let k = 0; while (k < g.length - 2 && x > g[k + 1]) k++; const t = (x - g[k]) / (g[k + 1] - g[k]); c = c.flatMap(([i, w]) => [[i * g.length + k, w * (1 - t)], [i * g.length + k + 1, w * t]]); }); return c; }
let seen = 0, off = 0, offN = 0; const kept = [];
for (let ride = 0; ride < 190; ride++) {
  const v = 4 + 13 * rnd(), one = rider(v), s = one.b.s; let left = 40, inp = { steer: 0, thr: 0, btn: 0 };
  for (let f = 0; f < 900; f++) {
    if (left-- <= 0) { const slide = rnd() < 0.45, calm = rnd() < 0.25; inp = { steer: calm ? 0 : Math.round((rnd() * 2 - 1) * 127), thr: clamp(Math.round(rnd() ** 1.2 * 150 - 30), -127, 127), btn: slide ? BTN.SLIDE : 0 }; left = 25 + rnd() * 70; }
    if (s.speed > 0.3) { const k = 1 + clamp((v - s.speed) * 0.03, -0.02, 0.03); s.vx *= k; s.vz *= k; }
    one.step(inp, f); const p = one.p; if (f < 50 || f % 4 || (s.state !== STATE.RIDE && s.state !== STATE.SLIDE) || p.fakie || p.grab || p.free.off > 0.02) continue;
    const at = [p.deep, -(p.lean || 0), p.slide || 0], y = row(one.rig); if (ride % 10 === 9) { kept.push([at, y]); continue; } // every tenth ride only checks the table
    const c = corners(at), w = Math.abs(at[2]) > 0.2 ? 3 : 1; seen++;
    for (const [i, a] of c) { for (const [k, b] of c) M[i][k] += w * a * b; for (let n = 0; n < WIDE; n++) R[i][n] += w * a * y[n]; }
  }
}
{ // smooth: neighbours in a line, and near each other
  const at = (i, a, d) => { const s = [N / dims[0], dims[2], 1][a], k = Math.floor(i / s) % dims[a]; return k + d >= 0 && k + d < dims[a] ? i + d * s : -1; }, add = (l) => { for (const [i, a] of l) for (const [k, b] of l) M[i][k] += a * b; };
  for (let i = 0; i < N; i++) for (let a = 0; a < 3; a++) { const p = at(i, a, -1), n = at(i, a, 1); if (p >= 0 && n >= 0) add([[p, 3], [i, -6], [n, 3]]); if (n >= 0) add([[i, 0.45], [n, -0.45]]); }
}
for (let i = 0; i < N; i++) { const d = M[i][i]; for (let k = i + 1; k < N; k++) { const f = M[k][i] / d; if (!f) continue; for (let n = i; n < N; n++) M[k][n] -= f * M[i][n]; for (let n = 0; n < WIDE; n++) R[k][n] -= f * R[i][n]; } }
for (let i = N - 1; i >= 0; i--) for (let n = 0; n < WIDE; n++) { let x = R[i][n]; for (let k = i + 1; k < N; k++) x -= M[i][k] * R[k][n]; R[i][n] = x / M[i][i]; }
for (const [at, y] of kept) { const o = new Float64Array(WIDE); for (const [i, w] of corners(at)) for (let n = 0; n < WIDE; n++) o[n] += w * R[i][n]; for (let i = 0; i < 51; i += 3) { off += Math.hypot(o[i] - y[i], o[i + 1] - y[i + 1], o[i + 2] - y[i + 2]); offN++; } }

// one push from an easy roll
const push = [], one = rider(3.5); let first = 0, last = 0; const took = [];
for (let f = 0; f < 200; f++) { const go = f >= 90 && f < 98; one.step({ steer: 0, thr: go ? 60 : 0, btn: go ? BTN.GRAB : 0 }, f); const o = one.p.free.off; if (o > 0.01) { first ||= f; last = f; } took.push([...row(one.rig), o]); }
for (let k = 0; k < KEYS; k++) { const f = first - 1 + ((last + 2 - first) * k) / (KEYS - 1), i = Math.floor(f), t = f - i; push.push(took[i].map((x, n) => x + (took[i + 1][n] - x) * t)); }

const pack = (rows) => Buffer.from(Int16Array.from(rows.flatMap((r) => Array.from(r, (x) => Math.round(x * 1000)))).buffer).toString('base64');
writeFileSync(new URL('render/easy_data.js', G), `/* Made by tools/npc/bake_poses.mjs from ${seen} poses of the player's own skater: don't edit, run that again. Whole millimetres, 16 bit. Read by easy.js. */\nexport const RIDE = '${pack(R)}';\nexport const PUSH = '${pack(push)}';\n`);
console.log(`${seen} poses, push ${last + 1 - first} ticks, joints off by ${((off / offN) * 100).toFixed(1)} cm on average in ${kept.length} poses of other rides`);
