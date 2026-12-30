/* Scripted players for trying the relay without people: node bots.mjs [--url ws://127.0.0.1:8787/relay] [--n 8] [--sec 60] [--from 0] [--hill <route id>] [--city <name>|beta] [--skater new|real]. real: beta's realistic skater.
   Each one runs the whole game as a phone would, minus drawing, and rides hill runs. Needs Node 22. Prints what they saw at the end. */
import { performance } from 'node:perf_hooks';
import { join } from '../../site/v3/game/net/online.js';
import { createPath, createRider, onNewSkater } from '../../tools/game/playtest/bots.mjs';
import { TOGETHER } from '../../site/v3/game/open/gear.js';
import { loadCity } from './world.mjs';
import { DEFAULT } from '../../site/v3/city/cities.js';
import { cityUrl } from '../../site/v3/game/net/server.js';

const opt = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
const asked = opt('city', ''), city = asked === 'beta' ? DEFAULT.beta.replace('today', '') : asked, url = cityUrl(opt('url', 'ws://127.0.0.1:8787/relay'), city), // beta: the city beta opens with
  n = +opt('n', 8), sec = +opt('sec', 60), from = +opt('from', 0), nap = (ms) => new Promise((ok) => setTimeout(ok, ms));
const { F, data, world, weatherId, routes } = await loadCity({ newSkater: !!opt('skater'), sim2: opt('skater') === 'real', city }), hills = [...routes.values()], run = F.modes.find((m) => m.meta.id === 'run'), bots = [];
const now = () => performance.now(), sum = { results: [], toasts: {}, peers: 0, frames: 0, slow: 0 };

function begin(b) {
  const route = routes.get(opt('hill')) || hills[b.k++ % hills.length], path = createPath(route.px.map((x, i) => ({ x, z: route.pz[i] }))); b.rider = createRider(['drifter', 'casual', 'grip'][b.i % 3], path, b.i + 1); if (F.createPlayerBody) b.rider = onNewSkater(b.rider); b.endAt = 0;
  if (b.game) b.game.dispose(); b.game = b.online.start({ mode: run, route });
  if (F.sim2) { const q = b.game.mode.body; Object.assign(q.s, TOGETHER, { kit: null }); q.setPreset(null); } // as app.js does online
}
for (let i = 0; i < n; i++) {
  const b = { i: i + from, k: i + from, out: [], game: null }; b.online = await join({ url, F, data, world, weatherId, name: `Bot ${b.i + 1}`, now, onToast: (t) => { const k = t.replace(/Bot \d+/, 'Bot'); sum.toasts[k] = (sum.toasts[k] || 0) + 1; }, onReset: () => begin(b), onResult: (r) => { if (r.id === b.online.net.player) sum.results.push(r); } });
  begin(b); bots.push(b); for (const o of bots) step(o); await nap(1);
}
function step(b) { // pump() asks for a speed; here it is enough to follow the target tick
  b.online.pump(true); let k = 0; while (b.game.tick < b.online.net.target() && k++ < 30) { b.game.step(b.rider.next(b.game.mode.body.s)); b.game.takeEvents(); }
  if (b.game.mode.done) { if (!b.endAt) b.endAt = now() + 1500; else if (now() > b.endAt) begin(b); }
}
/* While one joins, those before it stand still for most of a second each time. They fall behind, fetch the city again, and the run they were on has a hole and is not confirmed. So the runs that count begin once all are in. */
for (let t = now() + 10000; now() < t && bots.some((b) => b.online.stale || b.game.tick < b.online.net.target() - 6);) { for (const b of bots) step(b); await nap(16); }
for (const b of bots) begin(b);
console.log(`${n} players in, playing ${sec} s`); const t0 = now(), cpu = process.cpuUsage(); let last = t0;
while (now() - t0 < sec * 1000) {
  const a = now(); if (a - last > 100) sum.slow++; last = a;
  for (const b of bots) { step(b); sum.peers += b.game.parts.net.peers(b.game.tick, b.out).length; } sum.frames += bots.length; await nap(Math.max(1, 16 - (now() - a)));
}
const c = process.cpuUsage(cpu), avg = (f) => +(bots.reduce((a, b) => a + f(b), 0) / n).toFixed(1);
console.log(JSON.stringify({ players: n, seen: +(sum.peers / sum.frames).toFixed(1), rttMs: avg((b) => b.online.net.rtt), leastSpareMs: Math.round(Math.min(...bots.map((b) => b.online.net.least)) * 1000 / 60), lateBots: bots.filter((b) => b.online.net.least < 0).length, heldBackTicks: avg((b) => b.online.net.lag), stale: bots.filter((b) => b.online.stale).length, slowFrames: sum.slow, cpuPercent: Math.round((c.user + c.system) / 10 / (now() - t0)),
  runs: sum.results.length, confirmed: sum.results.filter((r) => r.checked).length, notConfirmed: sum.results.filter((r) => !r.checked).map((r) => r.why), said: sum.toasts }, null, 1));
for (const b of bots) b.online.leave(); process.exit(0);
