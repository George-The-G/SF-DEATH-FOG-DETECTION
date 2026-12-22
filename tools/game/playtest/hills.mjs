/* The real hill run on the real streets, in Node without drawing: every hill, several riders, seconds to run.
     node tools/game/playtest/hills.mjs [--site site/v3] [--route id] [--riders gater,casualgater,...] [--mode run] */
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createPath, createRider } from './bots.mjs';
import { sample, summarize } from './metrics.mjs';

const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i < 0 ? d : process.argv[i + 1]; };
const site = resolve(arg('site', 'site/v3')), load = (f) => import(pathToFileURL(resolve(site, 'game', f))), base = pathToFileURL(site + '/').href;
const read = async (u) => { const b = await readFile(new URL(u)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
const [W, { createGame }, { makeRoute }, { makeSession }, { createLoopback }, { loadParts }, mode] = await Promise.all(['world/index.js', 'core/game.js', 'core/routes.js', 'core/session.js', 'net/loopback.js', 'wire.js', `modes/${arg('mode', 'run')}.js`].map(load));
const F = await loadParts({}), data = await W.loadWorld({ base, read }), world = W.createWorld(data), graph = data.graph;
const routes = JSON.parse(readFileSync(resolve(site, 'data/routes.json'))).routes.map(makeRoute), want = arg('route');
const riders = arg('riders', 'gater,casualgater,drifter,casual,grip,wiggler,masher').split(','), f = (v, n = 0) => (v == null ? '-' : v.toFixed(n));

console.log('hill rider | secs | falls walls offroad% | drifts secs | gates hit, longest chain | score = style + time | per minute | rank');
for (const route of routes) {
  if (want && route.id !== want) continue;
  for (const rider of riders) {
    const session = makeSession({ seed: 7, epochMs: 0, worldId: data.worldId, density: 0, todStartMin: 1290 }), parts = { world, graph, session, net: createLoopback(), createBody: F.createBody, createScore: F.createScore };
    parts.traffic = F.createTraffic({ graph, session, world }); parts.npc = F.createNpc({ graph, session, world, traffic: parts.traffic });
    const game = createGame({ parts, mode, route }), m = game.mode, bot = createRider(rider, createPath(route.px.map((x, i) => ({ x, z: route.pz[i] }))), 1, m.gates), T = [], ev = [];
    while (!m.done && game.tick < 60 * 360) { game.step(bot.next(m.body.s)); for (const e of game.takeEvents()) ev.push([e.tick, e.type, e.a, e.b]); T.push(sample(m.body.s)); }
    const s = summarize(T, { events: ev }), row = Object.fromEntries(m.result?.rows || []), score = m.result ? m.result.score : m.status.score;
    console.log(`${route.id} ${rider} | ${m.done ? f(s.secs) : 'NOT FINISHED'} | ${s.falls} ${s.wallHits} ${f(s.offRoad * 100)} | ${s.drifts} ${f(s.driftSecs)} | ${row.Gates ?? '-'}, ${row['Longest chain'] ?? '-'} | ${score} = ${row['Style points'] ?? '-'} + ${row['Time bonus'] ?? '-'} | ${f(score / s.secs * 60)} | ${m.result?.rank ?? '-'}`);
    game.dispose();
  }
}
