/* The ways to draw the clouds. One entry = one technique behind one small interface, so the app, beta and the playground (play/clouds.js) all run the same code:
     create(ctx) returns the fog controller the app talks to (fog2.js createFogVol lists its methods).
   To roll a technique out, change one word in DEFAULT and release; live: 'classic' brings the old clouds back for everyone. On beta ?clouds=<id> picks another one, and ?oldclouds the old clouds.
   load: the file with a technique's own drawing code. It is fetched only when the technique is used, so a broken experiment cannot stop a page that does not use it.
   What each one is, how it did and what George said about it is in the research journal: docs/journal/fog/<id>.md.
   controls: rows of foglab.js [key, label, kind, min, max, step, hint]; the keys are settings of fog2.js.
   presets: what "phone" and "strong computer" mean; tier is the quality level (fog2.js TIERS). density: what 100 % on the Clouds slider means to this technique.
   near: 'clear' = near the street the air is as clear as measured and the clouds stay overhead; near: 'weather' = the same with a haze as thick as the humidity and the rain make it (city/weather.js sightKm); without either the view there ends in haze after 1 to 2 km in any weather, and the clouds are hidden unless there is fog on the ground (city/oneworld.js). */
import { createFogVol } from '../fog2.js';

export const DEFAULT = { live: 'column-glide', beta: 'column-glide' };

const LIGHT = [
  ['Light'],
  ['sun', 'Sunlight', 'range', 0, 1.5, 0.05, 'How strongly the sun lights the clouds'],
  ['night', 'Night brightness', 'range', 0.3, 2.5, 0.05, 'Light on the clouds after dark'],
  ['shadow', 'Self-shadow', 'range', 0, 1, 0.05, 'How dark the side away from the sun gets'],
];
const RES = ['res', 'Resolution', 'select', [[0, 'Automatic'], [0.35, '35%'], [0.5, '50%'], [0.75, '75%'], [1, '100%']], null, null, 'Share of the screen\'s pixels the clouds are drawn with'];
const SPREAD = ['spread', 'New pixels each frame', 'select', [[1, 'All'], [2, '1 in 4'], [3, '1 in 9'], [4, '1 in 16']], null, null, 'The rest comes from the frames before'];
const STEPS = ['steps', 'Steps (0 = automatic)', 'range', 0, 48, 1, 'Samples along each line of sight'];

// Clouds that already run on a page or that George has judged stay as they are: every later change is an entry of its own, with its own journal page, so there is always something to compare it with.
const COLUMN = [['Movement'], ['redraw', 'Draw the clouds', 'select', [['moved', 'Once they have moved a pixel'], ['always', 'On every frame']], null, null, 'The first is how this technique ran on beta, and it looks choppy. The second is smooth and costs more'],
  ['Speed'], RES, STEPS, ['Shape'], ['detail', 'Domes', 'range', 0, 1.5, 0.05, 'Strength of the round domes near you'], ['close', 'Fixes for close-up creases and brown afternoons', 'check', null, null, null, 'Off, as this technique ran on beta'], ...LIGHT];

export const CLOUDS = [
  {
    id: 'classic', name: 'Old clouds', density: .33,
    controls: [['Speed'], RES, STEPS, ['Shape'], ['detail', 'Fine detail', 'range', 0, 1, 0.05, 'Strength of the small billows'], ...LIGHT,
      ['Against the grain'], ['dither', 'Random offsets', 'range', 0, 1, 0.05, '0 shows the steps as bands, 1 hides them as grain'], ['blur', 'Blur', 'check', null, null, null, 'Smooths the grain'], ['taa', 'Reuse earlier frames', 'check', null, null, null, 'While you move, draws 1 pixel in 16 and reuses the rest. Fast, but can smear']],
    presets: { phone: { tier: 1 }, strong: { tier: 3 } },
    create: (ctx) => createFogVol(ctx),
  },
  {
    id: 'column', name: 'Earlier beta clouds, gray haze', density: 1,
    controls: COLUMN,
    presets: { phone: { tier: 1 }, strong: { tier: 3 } },
    create: (ctx) => createFogVol({ ...ctx, soft: true }),
  },
  {
    id: 'column-haze', name: 'Earlier beta clouds, weather haze', density: 1, near: 'weather',
    controls: COLUMN,
    presets: { phone: { tier: 1 }, strong: { tier: 3 } },
    create: (ctx) => createFogVol({ ...ctx, soft: true }),
  },
  {
    id: 'column-glide', name: 'Weather haze and smooth motion', density: 1, near: 'weather',
    controls: [['Speed'], SPREAD, ...COLUMN.slice(3)],
    presets: { phone: { tier: 1, spread: 3 }, strong: { tier: 3, spread: 2 } },
    load: () => import('./steady.js').then((m) => m.steady),
    create: (ctx, tech) => createFogVol({ ...ctx, params: { ...ctx.params, starts: .25, spread: ctx.isTouch ? 3 : 2 }, soft: true, tech }),
  },
  {
    id: 'column-hills', name: 'Fog that runs over the hills', density: 1, near: 'weather', // needs ctx.landAt (spill.js); without it the same as column-glide
    controls: [['Fog on the hills'], ['hillFar', 'How far it runs', 'range', 0.4, 2.5, 0.1, 'How long it lasts on the far side of a crest before the dry air eats it'], ['hillWisp', 'Threads', 'range', 0, 2, 0.1, 'How much thin fog tears into threads along the flow'], ['hillBulge', 'Billows', 'range', 0, 1.6, 0.1, 'How deep the hollows between the billows are'],
      ['Speed'], SPREAD, ...COLUMN.slice(3)],
    presets: { phone: { tier: 1, spread: 3, hillFar: 1, hillWisp: 1, hillBulge: 1 }, strong: { tier: 3, spread: 2, hillFar: 1, hillWisp: 1, hillBulge: 1 } },
    load: () => Promise.all([import('./steady.js'), import('./spill.js')]).then(([m, spill]) => ({ steady: m.steady, spill })),
    create: (ctx, { steady, spill }) => createFogVol({ ...ctx, params: { ...ctx.params, starts: .25, spread: ctx.isTouch ? 3 : 2 }, soft: true, tech: steady, spill }),
  },
  {
    id: 'column-bright', name: 'Bright overcast', density: 1, near: 'weather',
    controls: [['Speed'], SPREAD, ...COLUMN.slice(3), ['Overcast from below'], ['bright', 'Brightness', 'range', 0, 3, 0.1, 'How bright the underside of the clouds is by day'], ['belly', 'Patches underneath', 'range', 0, 1.5, 0.05, 'How much thick and thin parts show from below']],
    presets: { phone: { tier: 1, spread: 3, close: 1, belly: .8, under: 1, bright: 1.4 }, strong: { tier: 3, spread: 2, close: 1, belly: .8, under: 1, bright: 1.4 } },
    load: () => import('./steady.js').then((m) => m.steady),
    create: (ctx, tech) => createFogVol({ ...ctx, params: { ...ctx.params, starts: .25, spread: ctx.isTouch ? 3 : 2, close: 1, belly: .8, under: 1, bright: 1.4 }, soft: true, tech }),
  },
  {
    id: 'column-next', name: 'Beta clouds, improved', density: 1, near: 'weather',
    controls: [['Speed'], SPREAD, RES, STEPS, ['Shape'], ['detail', 'Domes', 'range', 0, 1.5, 0.05, 'Strength of the round domes near you'], ['close', 'Fixes for close-up creases and brown afternoons', 'check', null, null, null, 'On, as this technique ran on beta'], ['belly', 'Patches underneath', 'range', 0, 1.5, 0.05, 'How much thick and thin parts show from below'], ['veil', 'High clouds as a thin veil', 'check', null, null, null, 'Streaks along the high wind, thin enough to see the coast through. Off: George prefers the sheet'], ...LIGHT],
    presets: { phone: { tier: 1, close: 1, belly: 1, veil: 0, spread: 3 }, strong: { tier: 3, close: 1, belly: 1, veil: 0, spread: 2 } },
    load: () => import('./steady.js').then((m) => m.steady),
    create: (ctx, tech) => createFogVol({ ...ctx, params: { ...ctx.params, close: 1, belly: 1, spread: ctx.isTouch ? 3 : 2 }, soft: true, tech }), // spread: as in the presets, so a phone draws 1 pixel in 9 each frame
  },
  {
    id: 'column-even', name: 'Improved, fewer layers', density: 1, near: 'weather',
    controls: [['Speed'], SPREAD, RES, STEPS, ['Shape'], ['detail', 'Domes', 'range', 0, 1.5, 0.05, 'Strength of the round domes near you'], ['close', 'Fixes for close-up creases and brown afternoons', 'check', null, null, null, null], ['belly', 'Patches underneath', 'range', 0, 1.5, 0.05, 'How much thick and thin parts show from below'], ['under', 'Patches fade toward the horizon', 'check', null, null, null, 'Off: they reach up through the cloud and add up to long bands far away'], ['veil', 'High clouds as a thin veil', 'check', null, null, null, 'Streaks along the high wind, thin enough to see the coast through. Off: George prefers the sheet'], ...LIGHT],
    presets: { phone: { tier: 1, close: 1, belly: 1, under: 1, veil: 0, spread: 3 }, strong: { tier: 3, close: 1, belly: 1, under: 1, veil: 0, spread: 2 } },
    load: () => import('./steady.js').then((m) => m.steady),
    create: (ctx, tech) => createFogVol({ ...ctx, params: { ...ctx.params, close: 1, belly: 1, under: 1, starts: .25, spread: ctx.isTouch ? 3 : 2 }, soft: true, tech }), // spread: as in the presets, so a phone draws 1 pixel in 9 each frame
  },
  {
    id: 'film', name: 'Film clouds', density: 1,
    controls: [['Shape'], ['relief', 'Bulges', 'range', 0, 2, 0.05, 'How far the clouds swell up and down'], ['wisp', 'Frayed edges', 'range', 0, 1.5, 0.05, 'How much fine noise eats the edges away'],
      ['Speed'], SPREAD, RES, STEPS, ['sunSteps', 'Samples toward the sun', 'range', 0, 4, 1, 'More gives better shading and costs the most'], ['fineStep', 'Finest step (m)', 'range', 6, 40, 1, 'Distance between samples near you'], ...LIGHT],
    presets: { phone: { tier: 1, relief: 1, wisp: .8, close: 1, spread: 2, sunSteps: 2, fineStep: 22 }, strong: { tier: 3, relief: 1, wisp: .8, close: 1, spread: 2, sunSteps: 3, fineStep: 14 } },
    load: () => import('./film.js').then((m) => m.film),
    create: (ctx, tech) => createFogVol({ ...ctx, params: { ...ctx.params, close: 1 }, soft: true, tech }),
  },
];

export const cloudById = (id) => CLOUDS.find((c) => c.id === id);
/// Fetch a technique's own code, if it has any, and make its fog controller.
export async function makeCloud(c, ctx) { return c.create(ctx, c.load ? await c.load() : undefined); }
/// The same for the app's start: a technique that cannot be loaded gives way to the page's default, or to the old clouds, which are always there. Gives { cloud, fog }.
export async function startCloud(c, beta, ctx) {
  try { return { cloud: c, fog: await makeCloud(c, ctx) }; } catch (e) { console.warn('cloud technique unavailable', c.id, e); }
  const d = cloudById(beta ? DEFAULT.beta : DEFAULT.live), safe = d.load || d === c ? cloudById('classic') : d; return { cloud: safe, fog: safe.create(ctx) };
}
/// The technique this visit uses. beta: is this the beta page; q: the address's URLSearchParams.
export function pickCloud(beta, q) {
  if (!beta) return cloudById(DEFAULT.live);
  return q.has('oldclouds') ? cloudById('classic') : cloudById(q.get('clouds')) || cloudById(DEFAULT.beta);
}
