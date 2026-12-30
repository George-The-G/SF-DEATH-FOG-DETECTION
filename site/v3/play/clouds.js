/* The clouds playground: what play.js needs to know about clouds. The techniques themselves are in clouds/registry.js, the same ones beta and the live site run. */
import { CLOUDS, DEFAULT } from '../clouds/registry.js';
import { createSwitch } from '../clouds/switch.js';

export default function clouds(host) {
  const sw = createSwitch(host.fog, host.fogCtx, host.cloud), drawn = { A: 0, B: 0 }, up = (x, z) => host.heightAt(x, z);
  sw.before = (near) => { if (host.near) host.near.setNear(near, sw.anyClear); };
  host.controls.maxPolarAngle = 2.4; // the map only looks down; here one can stand on a street and look up
  const NEAR = [['Near the street'], ['near', 'Air and clouds', 'select', [['haze', 'Haze, clouds hidden'], ['clear', 'Clear, clouds overhead'], ['weather', 'Haze from the weather, clouds overhead']], null, null, 'The first is what the live site does below about 850 ft: gray haze ends the view after a mile or less in any weather. The last one is as thick as the humidity and the rain make it, and stronger at night. Fog on the ground is drawn in all of them.'],
    ['air', 'Strength of the weather\'s haze', 'range', 0, 3, 0.1, 'Only for "Haze from the weather". 1 = as the weather says']];
  const list = CLOUDS.map((c) => ({ ...c, controls: [...NEAR, ...c.controls] }));
  return {
    title: 'Cloud playground', param: 'clouds', list, start: host.start || { A: DEFAULT.beta, B: 'column-hills' }, both: true,
    intro: 'The real app and the same measured weather, drawn by different cloud techniques. Pick one for each side and compare.',
    /* scene metres: x east, z south, y up (heights are drawn 1.5 to 2 times too tall, as on the map) */
    extra: host.extra, // a level brings its own weather and views (level.js)
    views: host.views || [
      { id: 'street', name: 'Street, looking up', get p() { return [8300, up(8300, -8000) + 15, -8000]; }, get t() { return [7300, up(8300, -8000) + 260, -9000]; } },
      { id: 'roofs', name: 'Just above the roofs', get p() { return [8300, up(8300, -8000) + 46, -8000]; }, get t() { return [7300, up(8300, -8000) + 150, -9000]; } },
      { id: 'low', name: 'Low over the city', p: [5000, 620, -1500], t: [9500, 250, -9000] },
      { id: 'over', name: 'Above the city', p: [3000, 1700, 1500], t: [8500, 100, -7500] },
      { id: 'high', name: 'High up', p: [8500, 6500, -2500], t: [8500, 0, -8500] },
      { id: 'wide', name: 'Whole bay', p: [-14000, 9000, 14000], t: [8500, 0, -8000] },
    ],
    use: (id, side) => sw.use(id, side), id: (side) => sw.id(side), set: (side, values) => sw.set(side, values), values: (side) => sw.values(side), show: (mode, at) => { sw.show(mode, at); host.invalidate(4); },
    waiting: (side) => { const c = sw.ctl(side); return !!c && /waiting for data/.test(c.info()); },
    /// How often this side's clouds were drawn anew since the last call: 60 frames a second look choppy when the clouds in them change only 10 times.
    updates(side) { const c = sw.ctl(side), n = c ? c.passes : 0, d = n - drawn[side]; drawn[side] = n; return Math.max(0, d); },
    /// Milliseconds the graphics chip needs to draw the clouds once, standing still and moving.
    async measure(side) {
      const c = sw.ctl(side); if (!c) return null; const s = c.bench(7, { bake: false }), m = c.bench(7, { motion: true, bake: false }); if (!s || !m) return null;
      return [['One cloud picture, standing still', `${s.ms.toFixed(1)} ms`], ['One cloud picture, moving', `${m.ms.toFixed(1)} ms`], ['Size of that picture', `${s.size[0]} × ${s.size[1]}`]];
    },
  };
}
