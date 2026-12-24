/* The ways to draw the clouds. One entry = one technique behind one small interface, so the app, beta and the playground (play/clouds.js) all run the same code:
     create(ctx) returns the fog controller the app talks to (fog2.js createFogVol lists its methods).
   To roll a technique out, change one word in DEFAULT and release. On beta ?clouds=<id> picks another one, and ?oldclouds shows what the public page has.
   load: the file with a technique's own drawing code. It is fetched only when the technique is used, so a broken experiment cannot stop a page that does not use it.
   how, good, bad: plain words for the playground. controls: rows of foglab.js [key, label, kind, min, max, step, hint]; the keys are settings of fog2.js.
   presets: what "phone" and "strong computer" mean; tier is the quality level (fog2.js TIERS). density: what 100 % on the Clouds slider means to this technique. */
import { createFogVol } from '../fog2.js';

export const DEFAULT = { live: 'classic', beta: 'column' };

const LIGHT = [
  ['Light'],
  ['sun', 'Sunlight', 'range', 0, 1.5, 0.05, 'How strongly the sun lights the clouds'],
  ['night', 'Night brightness', 'range', 0.3, 2.5, 0.05, 'Light on the clouds after dark'],
  ['shadow', 'Self-shadow', 'range', 0, 1, 0.05, 'How dark the side away from the sun gets'],
];
const RES = ['res', 'Resolution', 'select', [[0, 'Automatic'], [0.35, '35%'], [0.5, '50%'], [0.75, '75%'], [1, '100%']], null, null, 'Share of the screen\'s pixels the clouds are drawn with'];
const STEPS = ['steps', 'Steps (0 = automatic)', 'range', 0, 48, 1, 'Samples along each line of sight'];

export const CLOUDS = [
  {
    id: 'classic', name: 'Old clouds', where: 'On the live site now', density: .33,
    how: 'Walks along each line of sight in even steps and adds up the cloud it meets. Small random offsets hide the gaps between steps, and several frames are averaged when nothing moves.',
    good: 'Lumpy, textured undersides when you look up. The detail drifts with the wind simulation.',
    bad: 'The random offsets show as grain, most of all in thin cloud. It redraws the clouds all the time, so it uses the most power while you watch.',
    controls: [['Speed'], RES, STEPS, ['Shape'], ['detail', 'Fine detail', 'range', 0, 1, 0.05, 'Strength of the small billows'], ...LIGHT,
      ['Against the grain'], ['dither', 'Random offsets', 'range', 0, 1, 0.05, '0 shows the steps as bands, 1 hides them as grain'], ['blur', 'Blur', 'check', null, null, null, 'Smooths the grain'], ['taa', 'Reuse earlier frames', 'check', null, null, null, 'While you move, draws 1 pixel in 16 and reuses the rest. Fast, but can smear']],
    presets: { phone: { tier: 1 }, strong: { tier: 3 } },
    create: (ctx) => createFogVol(ctx),
  },
  {
    id: 'column', name: 'Beta clouds', where: 'On beta now', density: 1,
    how: 'Finds the point where each line of sight meets the cloud top, then works out the thickness from there on directly, without random offsets. Small round domes are added near the camera.',
    good: 'No grain. Soft, round tops from above, and little work while nothing moves.',
    bad: 'Flat and gray from below, because all its detail sits on the tops. It redraws only after the clouds have moved about a pixel, which looks choppy.',
    controls: [['Movement'], ['redraw', 'Draw the clouds', 'select', [['moved', 'Once they have moved a pixel'], ['always', 'On every frame']], null, null, 'The first is what beta does and it looks choppy. The second is smooth and costs more'],
      ['Speed'], RES, STEPS, ['Shape'], ['detail', 'Domes', 'range', 0, 1.5, 0.05, 'Strength of the round domes near you'], ['close', 'Fixes for close-up creases and brown afternoons', 'check', null, null, null, 'Made after beta went out, not on beta yet'], ...LIGHT],
    presets: { phone: { tier: 1 }, strong: { tier: 3 } },
    create: (ctx) => createFogVol({ ...ctx, soft: true }),
  },
  {
    id: 'film', name: 'Film clouds', where: 'Only here, new', density: 1,
    how: 'The way big games draw clouds. The measured cloud gets round bulges above and below and frayed edges from finer noise. From each sample a few more are taken toward the sun, so every bulge gets a lit and a dark side. Each frame takes few samples, and the last frames are averaged while following the wind.',
    good: 'The most detail from every side, also when you look up. It moves on every frame.',
    bad: 'The heaviest of all. While you turn quickly, edges can be soft or leave a faint trail for a moment.',
    controls: [['Shape'], ['relief', 'Bulges', 'range', 0, 2, 0.05, 'How far the clouds swell up and down'], ['wisp', 'Frayed edges', 'range', 0, 1.5, 0.05, 'How much fine noise eats the edges away'],
      ['Speed'], ['spread', 'New pixels each frame', 'select', [[1, 'All'], [2, '1 in 4'], [3, '1 in 9'], [4, '1 in 16']], null, null, 'The rest comes from the frames before'], RES, STEPS, ['sunSteps', 'Samples toward the sun', 'range', 0, 4, 1, 'More gives better shading and costs the most'], ['fineStep', 'Finest step (m)', 'range', 6, 40, 1, 'Distance between samples near you'], ...LIGHT],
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
  return q.has('oldclouds') ? cloudById(DEFAULT.live) : cloudById(q.get('clouds')) || cloudById(DEFAULT.beta);
}
