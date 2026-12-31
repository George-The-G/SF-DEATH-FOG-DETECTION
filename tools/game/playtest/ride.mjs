/* Plays a saved ride again ("Save this ride" in the pause menu) and says what happened, tick for tick.
     node tools/game/playtest/ride.mjs ride.json [--game site/v3/game] [--from 12 --to 20] [--touches 1]
   --game: another copy of the game, for a ride saved with older physics. --from, --to: seconds of the ride to print, ten lines a second. */
import { readFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { replayRide, physicsId } from '../../../site/v3/game/core/ride.js';

/* the player's own body, the realistic one or the one before, only where it is the one that rode */
const skaterOf = async (load, physics) => { for (const [sim2, falls] of physics ? [[true, true], [true, false], [false, false]] : []) { const F = await load({ newSkater: true, sim2, falls }); if (F.createPlayerBody && physicsId(F.createPlayerBody) === physics) return F; } return load({}); };

/// The game a ride was saved from, ready to load it: same session, mode and route. gameDir holds the code to run it with.
/// physics: the ride's, to tell which of the skaters rode it.
export async function gameFor(ride, gameDir = 'site/v3/game', physics = null) {
  const dir = resolve(gameDir), use = (p) => import(pathToFileURL(join(dir, p)).href), read = async (u) => { const b = readFileSync(u instanceof URL || String(u).startsWith('file:') ? new URL(u) : u); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
  const [W, wire, { makeRoute }, { createGame }, { makeSession }, { createLoopback }, night, { createCitySession }, { spotRoute }] = await Promise.all(['world/index.js', 'wire.js', 'core/routes.js', 'core/game.js', 'core/session.js', 'net/loopback.js', 'net/night.js', 'net/city.js', 'modes/roam.js'].map(use));
  const base = pathToFileURL(resolve(dir, '..') + '/').href, F = await skaterOf(wire.loadParts, physics), data = await W.loadWorld({ base, read }), world = W.createWorld(data), s = makeSession(ride.session);
  const K = await use('world/parking.js').catch(() => null); if (K && s.worldId.endsWith(K.PARKED_ID)) { const E = await use('world/endzone.js').catch(() => null); if (E?.endZones) world.endZones = E.endZones(world, data.routes); K.createParking(world, data.routes, null, world.endZones); data.worldId += K.PARKED_ID; } // ridden where parked cars are solid; older rides go through them, as they did
  if (s.worldId !== data.worldId) throw new Error(`the ride was on streets ${s.worldId}, this copy has ${data.worldId}`);
  if (s.weatherId !== 'none') { const b = await read(new URL(night.NIGHT.file, base)); if (night.weatherIdOf(b) !== s.weatherId) throw new Error('the ride had another night of weather'); world.setWet(night.wetOf(b)); }
  const mode = F.modes.find((m) => m.meta.id === ride.modeId), q = ride.route, route = q.id ? makeRoute(data.routes.find((r) => r.id === q.id)) : spotRoute(q.x, q.z, q.h);
  if (ride.city) return { F, game: createCitySession({ F, data, world, minute: s.todStartMin, density: s.density, seed: s.seed, weatherId: s.weatherId, epochMs: s.epochMs, crowd: ride.start?.crowd ? 1 : 0 }).start({ mode, route }) };
  const parts = { world, graph: data.graph, session: s, net: createLoopback(), createBody: F.createBody, createPlayerBody: F.createPlayerBody, createScore: F.createScore };
  parts.traffic = F.createTraffic({ graph: data.graph, session: s, world, routes: data.routes }); parts.npc = F.createNpc({ graph: data.graph, session: s, world, traffic: parts.traffic, routes: data.routes });
  if (ride.start?.crowd) parts.crowd = (await use('npc/crowd.js')).createCrowd({ graph: data.graph, session: s, world, traffic: parts.traffic }); // its size is in the ride
  return { F, game: createGame({ parts, mode, route }) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2), arg = (k, d) => { const i = args.indexOf('--' + k); return i < 0 ? d : args[i + 1]; };
  const file = JSON.parse(readFileSync(args[0], 'utf8')), dir = arg('game', 'site/v3/game'), from = +arg('from', -1), to = +arg('to', from + 5), f = (v, n = 1) => v.toFixed(n);
  console.log(`saved ${file.made}, controls ${file.controls}, screen ${file.screen}`);
  for (const [n, ride] of file.rides.entries()) {
    const { F, game } = await gameFor(ride, dir, file.physics); if (!n && physicsId(F.createPlayerBody || F.createBody) !== file.physics) console.log('This copy of the game has other physics than the ride: use --game with the copy it was saved from.');
    console.log(`\nride ${n + 1} of ${file.rides.length}: ${ride.modeId} ${ride.route.id || 'in the open city'}, ${f(ride.ticks / 60)} s, ${ride.touches.length / 6} touch points${ride.steer ? `, bottom ${Math.round(ride.steer * 100)}% steers` : ""}`);
    const t0 = ride.start.tick; let state = -1, turned = 0, top = 0;
    const got = replayRide(game, ride, (g, i) => {
      const s = g.mode.body.s, t = (g.tick - t0) / 60; top = Math.max(top, s.speed || 0);
      const say = [`${f(t, 2)} s`, `state ${s.state}`, `v ${f(s.speed)}`, `slide ${f((s.slide || 0) * 57.3, 0)}`, `turned ${s.turned || 0}`, `low ${f(s.low || 0)}`, `air brake ${f(s.airbrake || 0)}`, `stick ${i.steer},${i.thr},${i.btn}`, `at ${f(s.x)},${f(s.z)}`].join(' | ');
      if (from >= 0 ? t >= from && t <= to && g.tick % 6 === 0 : s.state !== state || (s.turned || 0) !== turned) console.log(say); state = s.state; turned = s.turned || 0;
    });
    if (arg('touches')) for (let k = 0; k < ride.touches.length; k += 6) { const [tick, kind, id, x, y] = ride.touches.slice(k, k + 5), t = (tick - t0) / 60; if (from < 0 || (t >= from && t <= to)) console.log(`touch ${f(t, 2)} s ${['down', 'move', 'up'][kind]} ${id} ${x},${y}`); }
    console.log(got.ok ? `EXACT: the same state at every check and at the end, top speed ${f(top)} m/s` : `NOT THE SAME from ${f((got.apart - t0) / 60)} s at the latest`); if (!got.ok) process.exitCode = 1;
  }
}
