/* A ride made for watching: game.html?track=<id>&route=<road>&beta=1&clipcam=1&density=0&tod=840&ride=<file in play/rides/>. tools/play/watch.mjs makes the file, a clip like the ones the game saves (core/reel.js):
   what was seen, not the inputs, so it plays the same after the physics changes. The game's own clip view shows it, with its cameras and its video.
   Also what the road playground needs to list rides: ridesOf(), rideAddress(). */
import { openRide } from '../game/core/reel.js';
import { go } from './go.js';

const NOON = 14 * 60; // two in the afternoon there: a road is watched in daylight, whatever the hour is
const NAME = /^[\w-]+\.json$/, at = (f) => new URL(`./rides/${f}`, import.meta.url);

/// Typed arrays in a JSON file: { $a: kind, b: base64 }.
export const unpack = (text) => JSON.parse(text, (k, v) => { if (!v || !v.$a) return v; const u = Uint8Array.from(atob(v.b), (c) => c.charCodeAt(0)); return new globalThis[v.$a](u.buffer); });
/// The rides there are of these builds of a road, newest first: { file, track, route, name, made, road, physics }.
export async function ridesOf(ids) {
  try { const r = await fetch(at('index.json'), { cache: 'no-store' }); return r.ok ? (await r.json()).filter((q) => ids.includes(q.track) && NAME.test(q.file)).sort((a, b) => b.made - a.made) : []; } catch (e) { return []; }
}
export const rideAddress = (q) => new URLSearchParams({ track: q.track, route: q.route, beta: '1', clipcam: '1', density: '0', tod: String(NOON), ride: q.file }).toString();

/// app: the running game page.
export async function show(app, q) {
  const file = q.get('ride'); if (!NAME.test(file)) throw new Error('not the name of a ride');
  const hide = document.head.appendChild(Object.assign(document.createElement('style'), { textContent: '.df-sim2-hud{display:none!important}' })); // the numbers of a rider who stands still
  const b = document.body.appendChild(Object.assign(document.createElement('button'), { textContent: 'Look around' }));
  b.style.cssText = 'position:fixed;right:8px;top:calc(64px + env(safe-area-inset-top));z-index:29;min-height:44px;padding:0 16px;border:0;border-radius:10px;background:rgba(9,15,30,.75);color:#fff;font:600 15px "Barlow Semi Condensed",system-ui,sans-serif';
  b.onclick = () => go(new URLSearchParams({ track: q.get('track'), route: q.get('route') || '', beta: '1', play: 'world', ...(window.__playq ? { day: 'fair', at: '12' } : {}) })); // a published page can't ask for the forecast
  const r = await fetch(at(file)); if (!r.ok) throw new Error(`${file}: ${r.status}`);
  const clip = openRide(unpack(await r.text()));
  await app.showClip(clip, clip.ground === app.ground ? '' : 'Ridden on another build of this road', () => hide.remove());
  const title = document.querySelector('.df-clip-top span'); if (title) title.textContent = `${clip.name || 'A ride'}, ${clip.place}`; // not "Your ride"
}
