/* The ways to build the city. One entry = one method, or one set of data files, so the app, beta and the playground (play/world.js) all show the same thing.
   To roll one out, change one word in DEFAULT and release; live: 'today' brings the old city back for everyone. On beta ?city=<id> picks another one, and ?feat=-lasercity the old city.
   ?city=today works on both pages: online play is still in the old city, so the Online button goes there (withOthers).
   A name that is not in the list is a variant for trying things: lasercity/try/<name>.json, written by spikes/pointcloud/beta.py. If it is missing or broken, the app shows the old city, 'today'.
   'fronts' is the laser city with a style for every building (city/fronts.js).
   What each one is, how it works and what was decided about it stands in the research journal: docs/journal/city/<id>.md. */
export const DEFAULT = { live: 'laser', beta: 'laser' };

export const CITIES = [{ id: 'laser', name: 'Laser city' }, { id: 'fronts', name: 'Building fronts' }, { id: 'today', name: 'Old city' }];

/** beta: is this the beta page. q: the address (URLSearchParams). -> { id, laser: measured or not, name: the variant, '' = the laser city's own files } */
export function pickCity(beta, q) {
  const asked = q.get('city') === 'today' || (beta && (q.get('feat') || '').split(',').map((s) => s.trim()).includes('-lasercity')) ? 'today' : beta && q.get('city'), id = asked && /^[a-z0-9-]{1,40}$/.test(asked) ? asked : beta ? DEFAULT.beta : DEFAULT.live;
  return { id, laser: id !== 'today', name: id !== 'fronts' && CITIES.some((c) => c.id === id) ? '' : id };
}

/** The address of this page (its ?query) in the city with online play (on), or back in the page's own. */
export function withOthers(search, on) {
  const q = new URLSearchParams(search); if (on) q.set('city', 'today'); else q.delete('city'); const s = q.toString();
  return s ? `?${s}` : '';
}
