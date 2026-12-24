/* The ways to build the city. One entry = one method, or one set of data files, so the app, beta and the playground (play/world.js) all show the same thing.
   To roll one out, change one word in DEFAULT and release. On beta ?city=<id> picks another one, and ?feat=-lasercity shows what the public page has.
   A name that is not in the list is a variant for trying things: lasercity/try/<name>.json, written by spikes/pointcloud/beta.py. If it is missing or broken, the app shows today's city.
   What each one is, how it works and what was decided about it stands in the research journal: docs/journal/city/<id>.md. */
export const DEFAULT = { live: 'today', beta: 'laser' };

export const CITIES = [{ id: 'laser', name: 'Laser city' }, { id: 'today', name: "Today's city" }];

/** beta: is this the beta page. q: the address (URLSearchParams). -> { id, laser: measured or not, name: the variant, '' = the laser city's own files } */
export function pickCity(beta, q) {
  const asked = beta && (q.get('feat') || '').split(',').map((s) => s.trim()).includes('-lasercity') ? 'today' : beta && q.get('city'), id = asked && /^[a-z0-9-]{1,40}$/.test(asked) ? asked : beta ? DEFAULT.beta : DEFAULT.live;
  return { id, laser: id !== 'today', name: CITIES.some((c) => c.id === id) ? '' : id };
}
