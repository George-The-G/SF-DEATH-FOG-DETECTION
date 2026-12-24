/* The clouds playground: what play.js needs to know about clouds. The techniques themselves are in clouds/registry.js, the same ones beta and the live site run. */
import { CLOUDS, DEFAULT } from '../clouds/registry.js';
import { createSwitch } from '../clouds/switch.js';

export default function clouds(host) {
  const sw = createSwitch(host.fog, host.fogCtx, host.cloud), drawn = { A: 0, B: 0 };
  return {
    title: 'Cloud playground', param: 'clouds', list: CLOUDS, start: { A: 'classic', B: DEFAULT.beta }, both: true,
    intro: 'The real app and the same measured weather, drawn by different cloud techniques. Pick one for each side and compare.',
    /* scene metres: x east, z south, y up (heights are drawn 1.5 to 2 times too tall, as on the map) */
    views: [
      { id: 'street', name: 'Street, looking up', p: [8300, 30, -8000], t: [7300, 330, -9000] },
      { id: 'low', name: 'Low over the roofs', p: [5000, 620, -1500], t: [9500, 250, -9000] },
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
    options: [
      { label: 'Keep clouds overhead on the street', hint: 'The map hides them on the way down unless there is fog on the ground', get: () => sw.overhead, set: (v) => { sw.overhead = v; host.invalidate(4); } },
    ],
  };
}
