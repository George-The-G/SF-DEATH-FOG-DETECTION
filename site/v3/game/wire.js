/* Which factories are real. Integrator only: set `on: true` when a package merges. ?real=a,b and ?stub=a,b override for testing. */
const S = { world: './stubs/world.js', sim: './stubs/sim.js', render: './stubs/render.js', ui: './stubs/ui.js' };
export const PARTS = {
  world: { on: true, real: './world/index.js', stub: S.world, need: ['loadWorld', 'createWorld'] },
  body: { on: true, real: './sim/rider.js', stub: S.sim, need: ['createBody'] },
  score: { on: true, real: './sim/score.js', stub: S.sim, need: ['createScore'] },
  traffic: { on: true, real: './traffic/cars.js', stub: S.sim, need: ['createTraffic'] },
  npc: { on: true, real: './npc/skaters.js', stub: S.sim, need: ['createNpc'] },
  city: { on: true, real: './render/city.js', stub: S.render, need: ['createCity'] },
  roads: { on: true, real: './render/roads.js', stub: S.render, need: ['createRoads'] },
  sky: { on: true, real: './render/sky.js', stub: S.render, need: ['createSky'] },
  fx: { on: true, real: './render/fx.js', stub: S.render, need: ['createFx'] },
  entities: { on: true, real: './render/entities.js', stub: S.render, need: ['createEntities'] },
  trafficView: { on: true, real: './render/traffic.js', stub: S.render, need: ['createTrafficView'] },
  camera: { on: true, real: './render/camera.js', stub: S.render, need: ['createChaseCamera'] },
  input: { on: true, real: './ui/input.js', stub: S.ui, need: ['createInput'] },
  menu: { on: true, real: './ui/menu.js', stub: S.ui, need: ['createMenu'] },
  hud: { on: true, real: './ui/hud.js', stub: S.ui, need: ['createHud'] },
  audio: { on: true, real: './audio/audio.js', stub: S.ui, need: ['createAudio'] },
};
export const MODES = ['./modes/roam.js', './modes/run.js', './modes/freeskate.js', './modes/race.js', './modes/group.js', './modes/bus_crazy.js', './modes/bus_line.js', './modes/film.js', './modes/film_crew.js', './modes/film_friend.js', './modes/car.js', './modes/drive_up.js', './modes/ride_along.js'];

/// Import every part. Returns one object of factories. A part that fails to load falls back to its stand-in, except in the finished build where that is an error.
/// newSkater: the player gets the skater of skater/player.js, which nobody else downloads. sim2: loads the 4-wheel + 10-DOF biomechanical skater/player2.js. falls: his falls are worked out (skater/fallen.js).
export async function loadParts({ real = [], stub = [], newSkater = false, sim2 = false, falls = false } = {}) {
  const F = {}, from = {};
  await Promise.all(Object.entries(PARTS).map(async ([name, p]) => {
    const want = real.includes(name) || real.includes('all') || (p.on && !stub.includes(name) && !stub.includes('all'));
    let m = null;
    if (want) { try { m = await import(p.real); for (const f of p.need) if (typeof m[f] !== 'function') throw new Error(`${p.real} has no ${f}`); } catch (e) { if (p.on) throw e; console.warn(`game: using the stand-in for ${name}:`, e.message); m = null; } }
    from[name] = m ? 'real' : 'stub'; m = m || await import(p.stub);
    for (const f of p.need) F[f] = m[f];
    if (name === 'world') F.stubRoutes = from.world === 'stub' ? m.gridRoutes : null;
  }));
  if (sim2) try { const m = await import('./skater/player2.js'); F.createPlayerBody = falls ? m.createFaller : m.createBody; F.dress = m.dress; F.blend = m.blend; F.sim2 = true; F.falls = falls; } catch (e) { console.warn('game: sim2 skater did not load:', e.message); }
  else if (newSkater) try { const m = await import('./skater/player.js'); F.createPlayerBody = m.createBody; F.dress = m.dress; F.blend = m.blend; } catch (e) { console.warn('game: the new skater did not load:', e.message); }
  F.from = from; F.modes = await Promise.all(MODES.map((m) => import(m)));
  F.modes.sort((a, b) => a.meta.order - b.meta.order);
  return F;
}
