/* The last clips, kept on this device only. The list and the poses are apart, so that showing the list reads little. Storage may be missing or full: then a clip lasts until the page is closed. */
export const MOST = 6; const NAME = 'deathfog-clips';

export function createClipStore({ idb = null, most = MOST } = {}) {
  let db = null; const here = new Map(); // kept in memory too: the newest one, so it can be watched at once
  const open = () => db || (db = new Promise((ok, no) => { const r = idb.open(NAME, 1); r.onupgradeneeded = () => { r.result.createObjectStore('about', { keyPath: 'id' }); r.result.createObjectStore('clip', { keyPath: 'id' }); }; r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }));
  const run = async (how, f) => { try { if (!idb) return null; const t = (await open()).transaction(['about', 'clip'], how); return await new Promise((ok, no) => { const r = f(t.objectStore('about'), t.objectStore('clip')); t.oncomplete = () => ok(r && r.result); t.onerror = t.onabort = () => no(t.error); }); } catch (e) { console.warn('clips:', e && e.message); return null; } };
  const about = (c) => ({ id: c.id, made: c.made, place: c.place, kind: c.kind, n: c.n, a: c.a, b: c.b });
  const list = async () => { const kept = (await run('readonly', (a) => a.getAll())) || [], all = new Map(kept.map((q) => [q.id, q])); for (const c of here.values()) all.set(c.id, about(c)); return [...all.values()].sort((x, y) => y.made - x.made).slice(0, most); };
  const drop = (id) => { here.delete(id); return run('readwrite', (a, c) => { a.delete(id); c.delete(id); }); };
  return {
    /// Newest first: { id, made, place, kind, n, a, b }.
    list, drop,
    async add(clip) {
      here.clear(); here.set(clip.id, clip); await run('readwrite', (a, c) => { a.put(about(clip)); c.put(clip); });
      const all = (await run('readonly', (a) => a.getAll())) || []; for (const q of all.sort((x, y) => y.made - x.made).slice(most)) await drop(q.id);
    },
    get: async (id) => here.get(id) || (await run('readonly', (a, c) => c.get(id))) || null,
    /// The chosen stretch of a clip.
    async trim(clip) { if (here.has(clip.id)) here.set(clip.id, clip); await run('readwrite', (a, c) => { a.put(about(clip)); c.put(clip); }); },
  };
}
