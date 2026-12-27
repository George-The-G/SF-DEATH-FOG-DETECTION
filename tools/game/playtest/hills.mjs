/* The real modes on the real streets, in Node without drawing: every hill, several riders, seconds to run.
     node tools/game/playtest/hills.mjs [--site site/v3] [--route id|all] [--riders gater,casualgater,...] [--mode run|race|group|bus_crazy|bus_line|film|freeskate] [--density 0-3] [--seeds 1] [--blind 1] [--skater new [--tuck 1]] [--original 1]
   --skater new: the player's own body (skater/player.js), standing or in a tuck. --original: without real speeds (REAL in sim/body.js), to compare.
   With cars, riders look out for them unless --blind; car hits are listed by how they happened. */
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { playerFor } from './players.mjs';
import { onNewSkater } from './bots.mjs';
import { sample, summarize } from './metrics.mjs';

const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i < 0 ? d : process.argv[i + 1]; };
const site = resolve(arg('site', 'site/v3')), load = (f) => import(pathToFileURL(resolve(site, 'game', f))), base = pathToFileURL(site + '/').href;
const read = async (u) => { const b = await readFile(new URL(u)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
const [W, { createGame }, { makeRoute }, { makeSession }, { createLoopback }, { loadParts }, mode] = await Promise.all(['world/index.js', 'core/game.js', 'core/routes.js', 'core/session.js', 'net/loopback.js', 'wire.js', `modes/${arg('mode', 'run')}.js`].map(load));
const density = Number(arg('density', 0)), seeds = Number(arg('seeds', 1)), F = await loadParts({ real: ['traffic', 'npc'] }), data = await W.loadWorld({ base, read }), world = W.createWorld(data), graph = data.graph; world.real = !arg('original');
const routes = JSON.parse(readFileSync(resolve(site, 'data/routes.json'))).routes.map(makeRoute), want = arg('route');
const riders = arg('riders', 'gater,casualgater,drifter,casual,grip,wiggler,masher').split(','), f = (v, n = 0) => (v == null ? '-' : v.toFixed(n));

const view = (tr, i) => { const o = {}; tr.view(i, 1, o); return o; };
/** One car hit in words: which way the car was going against the rider, how fast, where. */
function how(tr, s, was, e) {
  const c = view(tr, e.b), a = Math.abs(Math.atan2(Math.sin(c.h - Math.atan2(was.vz, was.vx)), Math.cos(c.h - Math.atan2(was.vz, was.vx))));
  return `${['car', 'waymo', 'bus', 'van'][c.kind]} ${c.speed < 0.5 ? 'stopped' : a < 0.8 ? 'same way' : a > 2.3 ? 'oncoming' : 'crossing'}${s.node >= 0 ? ' in junction' : ''} at ${f(e.tick / 60 - 3)} s, impact ${f(e.a)} (${f(s.x)}, ${f(s.z)})`;
}

console.log('hill rider | secs, top mph | falls walls offroad% | drifts secs | gates hit, longest chain | score = style + time | per minute | rank');
for (const route of routes) {
  if (want && want !== 'all' && route.id !== want) continue;
  for (const rider of riders) for (let seed = 1; seed <= seeds; seed++) {
    const session = makeSession({ seed: 6 + seed, epochMs: 0, worldId: data.worldId, density, todStartMin: 1290 }), parts = { world, graph, session, net: createLoopback(), createBody: F.createBody, createScore: F.createScore, ...(arg('skater') === 'new' ? { createPlayerBody: (await load('skater/player.js')).createBody } : {}) };
    parts.traffic = F.createTraffic({ graph, session, world, routes: data.routes }); parts.npc = F.createNpc({ graph, session, world, traffic: parts.traffic, routes: data.routes });
    const modeId = arg('mode', 'run'), game = createGame({ parts, mode, route }), m = game.mode, rides = playerFor({ modeId, mode: m, route, graph, world, traffic: parts.traffic, seed, rider, blind: !!arg('blind') }), bot = parts.createPlayerBody && m.body.kind === 'skater' ? onNewSkater(rides, { tuck: !!arg('tuck') }) : rides, goals = new Map(), T = [], ev = [], hits = [];
    while (!m.done && game.tick < 60 * Number(arg('secs', 360))) { const was = { vx: m.body.s.vx, vz: m.body.s.vz }; game.step(bot.next(m.body.s)); for (const e of game.takeEvents()) { ev.push([e.tick, e.type, e.a, e.b]); if (e.type === 'car_hit') hits.push(how(parts.traffic, m.body.s, was, e)); } T.push(sample(m.body.s)); if (m.status.goal) { const g = m.status.goal.replace(/[0-9]+/g, '#'); goals.set(g, (goals.get(g) || 0) + 1); } }
    const s = summarize(T, { events: ev }), row = Object.fromEntries(m.result?.rows || []), score = m.result ? m.result.score : m.status.score;
    console.log(`${route.id} ${rider}${seeds > 1 ? ' ' + seed : ''} | ${m.done ? f(s.secs) : 'NOT FINISHED'}, ${f(Math.max(...T.map((q) => q.speed ?? q.v ?? 0)) * 2.237)} | ${s.falls} ${s.wallHits} ${f(s.offRoad * 100)} | ${s.drifts} ${f(s.driftSecs)} | ${row.Gates ?? '-'}, ${row['Longest chain'] ?? '-'} | ${score} = ${row['Style points'] ?? '-'} + ${row['Time bonus'] ?? '-'} | ${f(score / s.secs * 60)} | ${m.result?.rank ?? '-'}${hits.length ? ' | cars: ' + hits.join('; ') : ''}`);
    if (arg('goals')) console.log('   ', JSON.stringify(row), '\n    goal line, seconds: ' + [...goals].map(([g, n]) => `${g} ${f(n / 60)}`).join(' | '), '\n    events:', JSON.stringify(ev.reduce((o, e) => { o[e[1]] = (o[e[1]] || 0) + 1; return o; }, {})));
    game.dispose();
  }
}
