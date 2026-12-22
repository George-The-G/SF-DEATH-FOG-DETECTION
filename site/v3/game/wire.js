/* Which factories are real. Integrator only: set `on: true` when a package merges. ?real=a,b and ?stub=a,b override for testing. */
const S = { world: './stubs/world.js', sim: './stubs/sim.js', render: './stubs/render.js', ui: './stubs/ui.js' };
export const PARTS = {
  world: { on: false, real: './world/index.js', stub: S.world, need: ['loadWorld', 'createWorld'] },
  body: { on: false, real: './sim/rider.js', stub: S.sim, need: ['createBody'] },
  score: { on: false, real: './sim/score.js', stub: S.sim, need: ['createScore'] },
  traffic: { on: false, real: './traffic/cars.js', stub: S.sim, need: ['createTraffic'] },
  npc: { on: false, real: './npc/skaters.js', stub: S.sim, need: ['createNpc'] },
  city: { on: false, real: './render/city.js', stub: S.render, need: ['createCity'] },
  roads: { on: false, real: './render/roads.js', stub: S.render, need: ['createRoads'] },
  sky: { on: false, real: './render/sky.js', stub: S.render, need: ['createSky'] },
  fx: { on: false, real: './render/fx.js', stub: S.render, need: ['createFx'] },
  entities: { on: false, real: './render/entities.js', stub: S.render, need: ['createEntities'] },
  trafficView: { on: false, real: './render/traffic.js', stub: S.render, need: ['createTrafficView'] },
  camera: { on: false, real: './render/camera.js', stub: S.render, need: ['createChaseCamera'] },
  input: { on: false, real: './ui/input.js', stub: S.ui, need: ['createInput'] },
  menu: { on: false, real: './ui/menu.js', stub: S.ui, need: ['createMenu'] },
  hud: { on: false, real: './ui/hud.js', stub: S.ui, need: ['createHud'] },
  audio: { on: false, real: './audio/audio.js', stub: S.ui, need: ['createAudio'] },
};
export const MODES = ['./modes/run.js', './modes/freeskate.js'];

/// Import every part. Returns one object of factories. A part that fails to load falls back to its stand-in, except in the finished build where that is an error.
export async function loadParts({ real = [], stub = [] } = {}) {
  const F = {}, from = {};
  await Promise.all(Object.entries(PARTS).map(async ([name, p]) => {
    const want = real.includes(name) || real.includes('all') || (p.on && !stub.includes(name) && !stub.includes('all'));
    let m = null;
    if (want) { try { m = await import(p.real); for (const f of p.need) if (typeof m[f] !== 'function') throw new Error(`${p.real} has no ${f}`); } catch (e) { if (p.on) throw e; console.warn(`game: using the stand-in for ${name}:`, e.message); m = null; } }
    from[name] = m ? 'real' : 'stub'; m = m || await import(p.stub);
    for (const f of p.need) F[f] = m[f];
    if (name === 'world') F.stubRoutes = from.world === 'stub' ? m.gridRoutes : null;
  }));
  F.from = from; F.modes = await Promise.all(MODES.map((m) => import(m)));
  F.modes.sort((a, b) => a.meta.order - b.meta.order);
  return F;
}
