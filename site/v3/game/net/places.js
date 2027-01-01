/* Where a crew can go together: San Francisco and every level that can be ridden online, and the address that brings one there into the same crew. Each place has a session of its own on the server, so going there means opening it;
   the crew's code is the same everywhere. Used by the crew panel (open/crew.js) and the split screen (../../party.js). No DOM. */
import { SF_ENTRY, buildPlayUrl, areasOn, byArea, byRegion, isOnline, mergeCatalogs } from '../tracks/registry.js';
import { crewLink } from './invite.js';

/// The list from tracks/catalog.json: [{ id, name, area }], San Francisco first. page: the address of the page, which stands beside game/.
export async function loadPlaces(page, fetchImpl = (u) => fetch(u)) { const r = await fetchImpl(new URL('game/tracks/catalog.json', page).href); if (!r.ok) throw new Error(`levels: ${r.status}`); return placesOf(await r.json(), areasOn(new URL(page).search)); }
export const placesOf = (catalog, areas = false) => [{ id: SF_ENTRY.id, name: SF_ENTRY.name, area: 'The whole city' }, ...(areas ? byRegion : byArea)(mergeCatalogs(catalog).filter(isOnline)).flatMap(({ area, tracks }) => tracks.map((t) => ({ id: t.id, name: String(t.name || t.id).replace(/ \([^)]*\)$/, ''), area })))];

/// The link into the crew at that place. page: any page of the site; whether it is beta goes along.
export function placeLink(id, code, page) { const beta = new URL(page).searchParams.get('beta') === '1'; return crewLink(new URL(buildPlayUrl(id === SF_ENTRY.id ? null : { id }, { beta }), page).href.replace('/index.html', '/'), code); }
/// The same for oneself: what was switched off, and how pictures are drawn, stay as they are.
export function placeFor(id, code, page) { const u = new URL(placeLink(id, code, page)), q = new URL(page).searchParams; for (const k of ['feat', 'gpu']) if (q.has(k)) u.searchParams.set(k, q.get(k)); return u.href; }
