/* The last clips, kept on this device only: MOST that were filmed, and as many of your own rides, so that neither pushes the other out. The list and the poses are apart, so that showing the list reads little. Storage may be missing or full: then a clip lasts until the page is closed. */
import { openRide, closeRide } from '../core/reel.js';
export const MOST = 6; const NAME = 'deathfog-clips';

export function createClipStore({ idb = null, most = MOST } = {}) {
  let db = null; const here = new Map(); // kept in memory too: the newest one, so it can be watched at once
  const open = () => db || (db = new Promise((ok, no) => { const r = idb.open(NAME, 1); r.onupgradeneeded = () => { r.result.createObjectStore('about', { keyPath: 'id' }); r.result.createObjectStore('clip', { keyPath: 'id' }); }; r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }));
  const run = async (how, f) => { try { if (!idb) return null; const t = (await open()).transaction(['about', 'clip'], how); return await new Promise((ok, no) => { const r = f(t.objectStore('about'), t.objectStore('clip')); t.oncomplete = () => ok(r && r.result); t.onerror = t.onabort = () => no(t.error); }); } catch (e) { console.warn('clips:', e && e.message); return null; } };
  const about = (c) => ({ id: c.id, made: c.made, place: c.place, kind: c.kind, n: c.n, a: c.a, b: c.b, own: !!c.own, who: c.who || '', world: c.world || '', worldName: c.worldName || '', page: c.page || '' });
  const newest = (l) => { const n = [0, 0]; return l.sort((x, y) => y.made - x.made).filter((q) => n[+!!q.own]++ < most); };
  const list = async () => { const kept = (await run('readonly', (a) => a.getAll())) || [], all = new Map(kept.map((q) => [q.id, q])); for (const c of here.values()) all.set(c.id, about(c)); return newest([...all.values()]); };
  const drop = (id) => { here.delete(id); return run('readwrite', (a, c) => { a.delete(id); c.delete(id); }); };
  return {
    /// Newest first: { id, made, place, kind, n, a, b, own, who, world, worldName, page }.
    list, drop,
    /// Resolves to false when it could not be stored, and only lasts until the page is closed.
    async add(clip) {
      here.clear(); here.set(clip.id, clip); const done = await run('readwrite', (a, c) => { a.put(about(clip)); return c.put(clip); });
      const all = (await run('readonly', (a) => a.getAll())) || []; const stay = new Set(newest([...all]).map((q) => q.id)); for (const q of all) if (!stay.has(q.id)) await drop(q.id); return done !== null;
    },
    get: async (id) => openRide(here.get(id) || (await run('readonly', (a, c) => c.get(id))) || null),
    /// The chosen stretch of a clip.
    async trim(whole) { const clip = closeRide(whole); if (here.has(clip.id)) here.set(clip.id, clip); await run('readwrite', (a, c) => { a.put(about(clip)); c.put(clip); }); },
  };
}
