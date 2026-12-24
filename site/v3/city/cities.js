/* The ways to build the city. One entry = one method, or one set of data files, so the app, beta and the playground (play/world.js) all show the same thing.
   To roll one out, change one word in DEFAULT and release. On beta ?city=<id> picks another one, and ?feat=-lasercity shows what the public page has.
   A name that is not in the list is a variant for trying things: lasercity/try/<name>.json, written by spikes/pointcloud/beta.py. If it is missing or broken, the app shows today's city. */
export const DEFAULT = { live: 'today', beta: 'laser' };

export const CITIES = [
  {
    id: 'laser', name: 'Laser city', where: 'On beta now',
    how: 'A program fits every building to laser points measured from an airplane: it cuts the outline into boxes with fitted roofs, and adds tapered and rounded shapes where boxes miss. Streets, bridges, trees and wires come from the same points.',
    good: 'Real heights, setbacks and roof shapes for the whole city, and nothing made by hand.',
    bad: 'Windows and paint are invented. Some flat roofs have small bumps, and City Hall has a pointed roof for a dome.',
  },
  {
    id: 'today', name: "Today's city", where: 'On the live site now',
    how: 'Boxes and simple outlines from the city\'s map of buildings, one height each, with a few landmarks modelled by hand.',
    good: 'Small, and clean flat roofs.',
    bad: 'One height for each building: no setbacks, no real roof shapes, and most freeways are missing.',
  },
];

/** beta: is this the beta page. q: the address (URLSearchParams). -> { id, laser: measured or not, name: the variant, '' = the laser city's own files } */
export function pickCity(beta, q) {
  const asked = beta && (q.get('feat') || '').split(',').map((s) => s.trim()).includes('-lasercity') ? 'today' : beta && q.get('city'), id = asked && /^[a-z0-9-]{1,40}$/.test(asked) ? asked : beta ? DEFAULT.beta : DEFAULT.live;
  return { id, laser: id !== 'today', name: CITIES.some((c) => c.id === id) ? '' : id };
}
