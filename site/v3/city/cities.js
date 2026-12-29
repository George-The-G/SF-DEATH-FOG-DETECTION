/* The ways to build the city. One entry = one method, or one set of data files, so the app, beta and the playground (play/world.js) all show the same thing.
   To roll one out, change one word in DEFAULT and release; live: 'today' brings the old city back for everyone. On beta ?city=<id> picks another one, and ?feat=-lasercity the old city.
   ?city=today works on both pages. On beta online play is in the page's own city (DEFAULT.beta); on the normal page it is still in the old one, so the Online button goes there (placeOf, withOthers).
   A name that is not in the list is a variant for trying things: lasercity/try/<name>.json, written by spikes/pointcloud/beta.py. If it is missing or broken, the app shows the old city, 'today'.
   What each one is, how it works and what was decided about it stands in the research journal: docs/journal/city/<id>.md. */
export const DEFAULT = { live: 'widths', beta: 'whole' };

export const CITIES = [{ id: 'laser', name: 'Laser city' }, { id: 'widths', name: 'Real street widths' }, { id: 'whole', name: 'Whole city on closer laser points' }, { id: 'today', name: 'Old city' }];

/** beta: is this the beta page. q: the address (URLSearchParams). -> { id, laser: measured or not, name: whose files, '' = the laser city's own } */
export function pickCity(beta, q) {
  const asked = q.get('city') === 'today' || (beta && (q.get('feat') || '').split(',').map((s) => s.trim()).includes('-lasercity')) ? 'today' : beta && q.get('city'), id = asked && /^[a-z0-9-]{1,40}$/.test(asked) ? asked : beta ? DEFAULT.beta : DEFAULT.live;
  return { id, laser: id !== 'today', name: id === 'laser' || id === 'today' ? '' : id };
}

/// The measured cities the online server can hold a session in (server/relay/city.mjs): what the two pages open with.
export const HOSTED = [...new Set(Object.values(DEFAULT))].filter((id) => id !== 'today');

/** The city whose players one meets on this page, as the server knows it: '' = the old one, null = nobody, because this page shows another city than the one with online play.
    own: online play is in the page's own city, not in the old one. */
export function placeOf(id, beta, own) {
  const home = beta ? DEFAULT.beta : DEFAULT.live; if (!own || home === 'today') return id === 'today' ? '' : null; return id === home ? id : null;
}

/** The address of this page (its ?query) in the city with online play (on), or back in the page's own. own: as above; then both are the same, and whatever takes parts of that city away goes too. */
export function withOthers(search, on, own = false) {
  const q = new URLSearchParams(search); if (on && !own) q.set('city', 'today'); else q.delete('city');
  if (own && q.has('feat')) { const f = q.get('feat').split(',').filter((w) => !['-lasercity', '-parking'].includes(w.trim())); if (f.length) q.set('feat', f.join()); else q.delete('feat'); } const s = q.toString();
  return s ? `?${s}` : '';
}
