/* Feel lab: runs the real rider physics in Node, without drawing.
     node tools/game/playtest/feel.mjs [--game site/v3/game] [--json out.json]
   Drills measure one control at a time on an open slope; runs send each scripted rider down eight blocks with seven 90 degree corners. */
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { pad, staircase } from './course.mjs';
import { BTN, RIDERS, createPath, createRider } from './bots.mjs';
import { sample, slipDeg, summarize } from './metrics.mjs';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), HZ = 60;
const inp = (steer, thr, btn = 0) => ({ steer: Math.round(steer * 127), thr: Math.round(thr * 127), btn });

/** Open-slope drills at one speed. createBody comes from sim/rider.js. */
export function drills(createBody, { speed = 10, wet = 0, grade = 0.06 } = {}) {
  const fresh = () => {
    const body = createBody(pad({ grade, wet }), 'skater'), env = { tick: 0, wetMinute: 0, cars: [] }; let fell = false;
    body.place(0, 0, 0, speed);
    const step = (i) => { body.step(i, env, () => {}); env.tick++; if (body.s.state === 4) fell = true; return body.s; };
    for (let i = 0; i < 6; i++) step(inp(0, 0));
    return { body, step, fell: () => fell };
  };
  const out = { speed, wet };
  { // slip against time, sliding with full steer
    const r = fresh(); let t = null, peak = 0; const v0 = r.body.s.speed;
    for (let i = 0; i < 90; i++) { const a = Math.abs(slipDeg(r.step(inp(1, 0, BTN.SLIDE)))); peak = Math.max(peak, a); if (t === null && a >= 15) t = (i + 1) / HZ; }
    out.to15 = t; out.fullLock = { peak, kept: r.body.s.speed / v0, fell: r.fell() };
    let settle = null, over = 0; const side = Math.sign(slipDeg(r.body.s)) || 1;
    for (let i = 0; i < 60; i++) { const a = slipDeg(r.step(inp(0, 0))) * side; if (settle === null && Math.abs(a) < 5) settle = (i + 1) / HZ; over = Math.max(over, -a); }
    out.release = { settle, snapBack: over };
  }
  out.steerMap = [0.25, 0.5, 0.75, 1].map((k) => { const r = fresh(); for (let i = 0; i < 60; i++) r.step(inp(k, 0, BTN.SLIDE)); return Math.abs(slipDeg(r.body.s)); }); // slip after 1 s for four stick positions
  out.hold = [25, 40].map((want) => { // a player holding one angle by steering, for 2 s after 0.6 s to get there
    const r = fresh(), a = []; const v0 = r.body.s.speed; let ctl = 1;
    for (let i = 0; i < 156; i++) { const now = Math.abs(slipDeg(r.step(inp(ctl, 0, BTN.SLIDE)))); ctl = clamp((want - now) / 15 + 0.4, -1, 1); if (i >= 36) a.push(now); }
    const m = a.reduce((x, y) => x + y, 0) / a.length;
    return { want, mean: m, wobble: Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / a.length), kept: r.body.s.speed / v0, fell: r.fell() };
  });
  out.coastKept = (() => { const r = fresh(), v0 = r.body.s.speed; for (let i = 0; i < 156; i++) r.step(inp(0, 0)); return r.body.s.speed / v0; })();
  return out;
}

/** One rider down a route on any world. Returns { summary, trace }. */
export function ride({ createBody, createScore, world, points, rider, seed = 1, start = 2, speed = 3, maxSecs = 240 }) {
  const path = createPath(points), bot = createRider(rider, path, seed), body = createBody(world, 'skater'), score = createScore?.();
  const p = path.pos(start), env = { tick: 0, wetMinute: 0, cars: [] }, events = [], T = [], prog = [];
  body.place(p.x, p.z, p.h, speed);
  const emit = (type, a, b) => { events.push([env.tick, type, a, b]); score?.on(type, a, b); };
  while (!bot.done && env.tick < maxSecs * HZ) {
    body.step(bot.next(body.s), env, emit); score?.step(body.s, env.tick); env.tick++;
    T.push(sample(body.s)); prog.push(bot.progress);
    if (!Number.isFinite(body.s.x + body.s.z + body.s.speed)) throw new Error(`${rider}: position is not a number at tick ${env.tick}`);
  }
  const corners = [];
  for (let i = 1, s = 0; i < path.points.length - 1; i++) {
    const [a, b, c] = [path.points[i - 1], path.points[i], path.points[i + 1]]; s += Math.hypot(b.x - a.x, b.z - a.z);
    const t = Math.atan2(c.z - b.z, c.x - b.x) - Math.atan2(b.z - a.z, b.x - a.x); if (Math.abs(Math.atan2(Math.sin(t), Math.cos(t))) > 0.7) corners.push(s);
  }
  return { summary: summarize(T, { events, prog, corners, score: score ? score.total + (score.pending || 0) * (score.multiplier || 1) : null, finished: bot.done }), trace: T, events };
}

/** Targets from docs/game/PLAYTEST.md, as [text, pass]. */
export function verdicts(D, R) {
  const by = (r, wet) => R.filter((x) => x.rider === r && x.wet === wet), avg = (l, k) => l.reduce((m, x) => m + (x[k] || 0), 0) / (l.length || 1);
  const perMin = (l) => l.reduce((m, x) => m + (x.score || 0), 0) / l.reduce((m, x) => m + x.secs / 60, 0);
  const d = D.find((x) => x.speed === 10 && !x.wet), dr = by('drifter', 0), gr = by('grip', 0), ca = by('casual', 0), ma = by('masher', 0);
  const up = d.steerMap.every((a, i, l) => !i || a >= l[i - 1] - 1) && d.steerMap[3] - d.steerMap[0] > 10;
  return [
    ['slide reaches 15 degrees within 0.25 s', d.to15 !== null && d.to15 <= 0.25],
    ['more stick gives more angle', up],
    ['25 and 40 degrees can be held for 2 s', d.hold.every((h) => !h.fell && Math.abs(h.mean - h.want) < 8 && h.wobble < 6)],
    ['letting go straightens within 0.5 s, no snap back', d.release.settle !== null && d.release.settle <= 0.5 && d.release.snapBack < 12],
    ['drifted corners keep 75% of speed', avg(dr, 'cornerKept') >= 0.75],
    ['drifting beats never sliding', dr.every((x) => x.finished) && (avg(dr, 'secs') < avg(gr, 'secs') * 0.97 || avg(dr, 'score') > avg(gr, 'score') * 1.5)],
    ['casual rider finishes and falls under once a minute', ca.every((x) => x.finished) && avg(ca, 'fallsPerMin') < 1],
    ...[['mashing', ma], ['circling on the spot', by('circler', 0)], ['wiggling down a straight', by('wiggler', 0)]].map(([t, l]) => [`${t} earns less a minute than drifting the corners`, perMin(l) < perMin(dr)]),
  ];
}

async function main() {
  const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i < 0 ? d : process.argv[i + 1]; };
  const dir = resolve(arg('game', 'site/v3/game')), load = (f) => import(pathToFileURL(resolve(dir, f)));
  const { createBody } = await load('sim/rider.js'), { createScore } = await load('sim/score.js');
  const D = [], R = [], f = (v, n = 2) => (v == null ? '-' : v.toFixed(n));
  for (const wet of [0, 100]) for (const speed of [6, 10, 15]) D.push(drills(createBody, { speed, wet }));
  console.log('speed wet | to 15 deg | full lock peak, kept | slip at 1/4 1/2 3/4 full stick | hold 25 (wobble, kept) | hold 40 | release, snap back | coast kept');
  for (const d of D) console.log(`${d.speed} ${d.wet} | ${f(d.to15)} s | ${f(d.fullLock.peak, 0)}, ${f(d.fullLock.kept)}${d.fullLock.fell ? ' FELL' : ''} | ${d.steerMap.map((a) => f(a, 0)).join(' ')} | ${d.hold.map((h) => `${f(h.mean, 0)} (${f(h.wobble, 1)}, ${f(h.kept)})${h.fell ? ' FELL' : ''}`).join(' | ')} | ${f(d.release.settle)} s, ${f(d.release.snapBack, 0)} | ${f(d.coastKept)}`);
  for (const wet of [0, 100]) for (const rider of Object.keys(RIDERS)) for (const seed of rider === 'casual' || rider === 'masher' ? [1, 2, 3, 4, 5] : [1]) {
    if (rider === 'idle') continue;
    const c = staircase({ wet }); R.push({ rider, wet, seed, ...ride({ createBody, createScore, world: c.world, points: c.points, rider, seed, maxSecs: rider === 'circler' ? 60 : 240 }).summary });
  }
  console.log('\nrider wet seed | done secs | mean top m/s | falls | drifts secs peak kept fell | corner kept secs | walls respawns offroad | score, per minute | falls by cause');
  for (const r of R) console.log(`${r.rider} ${r.wet} ${r.seed} | ${r.finished ? 'yes' : 'NO'} ${f(r.secs, 1)} | ${f(r.meanSpeed, 1)} ${f(r.topSpeed, 1)} | ${r.falls} | ${r.drifts} ${f(r.driftSecs, 1)} ${f(r.driftPeak, 0)} ${f(r.driftKept)} ${r.driftFalls} | ${f(r.cornerKept)} ${f(r.cornerSecs)} | ${r.wallHits} ${r.respawns} ${f(r.offRoad)} | ${f(r.score, 0)}, ${f(r.score / r.secs * 60, 0)} | ${Object.entries(r.causes).map((c) => c.join(' x')).join(', ')}`);
  const V = verdicts(D, R); console.log(''); for (const [t, ok] of V) console.log(`${ok ? 'ok  ' : 'MISS'} ${t}`);
  if (arg('json')) writeFileSync(arg('json'), JSON.stringify({ drills: D, runs: R, verdicts: V }, null, 1));
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) await main();
