/* The link that brings a friend into your crew: <page>?crew=<code>. The code lives in this tab only (sessionStorage), so a reload or a trip to the map keeps you in the crew,
   and closing the tab leaves it. fresh: this visit began with the link, so the player wants to be taken to their friend. No DOM. */
import { isParty } from './protocol.js';
const KEY = 'deathfog.crew', FRESH = 10 * 60e3; // a link opened longer ago than this no longer moves the player by itself

export function readCrew(storage, now = Date.now()) {
  try { const o = JSON.parse(storage().getItem(KEY)); return o && isParty(o.code) ? { code: o.code, fresh: !!o.at && now - o.at < FRESH } : { code: null, fresh: false }; } catch { return { code: null, fresh: false }; }
}
/// at: when the link was opened, 0 for a crew of one's own. code null forgets it.
export function keepCrew(storage, code, at = 0) { try { if (code) storage().setItem(KEY, JSON.stringify({ code, at })); else storage().removeItem(KEY); } catch { /* blocked */ } }

/// A new code: 80 random bits.
export function newCrew(random = (a) => globalThis.crypto.getRandomValues(a)) { return Array.from(random(new Uint8Array(16)), (b) => (b & 31).toString(32)).join(''); }

/// The link for a friend, from the address of this page. Of the address only ?beta stays: the rest is about this player's view. On a level also which one, which run, and the switches it is opened with.
const LEVEL = ['track', 'trackBase', 'mode', 'route', 'from', 'newskater', 'crowds', 'realspeed', 'clipcam', 'poses', 'tidy', 'friends'];
export function crewLink(href, code) { const u = new URL(href), q = new URLSearchParams(); if (u.searchParams.has('track')) for (const k of LEVEL) if (u.searchParams.has(k)) q.set(k, u.searchParams.get(k)); if (u.searchParams.has('beta')) q.set('beta', u.searchParams.get('beta')); q.set('crew', code); return `${u.origin}${u.pathname}?${q}`; }

/// An address with a crew in it: { code, search } with search the address without it, or null.
export function takeLink(search) { const q = new URLSearchParams(search), code = q.get('crew'); if (!isParty(code)) return null; q.delete('crew'); const s = q.toString(); return { code, search: s ? `?${s}` : '' }; }
