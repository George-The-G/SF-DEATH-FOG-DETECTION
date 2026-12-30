/* Roads kept on the device, so that a level opens without waiting for the network. The Overworld loads the road one is looking at ahead (createAhead), the game takes from it what is there (openRoad) and keeps the road it played.
   What belongs to a road, how big it is and the hash of every file is in game/tracks/files.json, which live_ci/stamp_version.py writes for the published site and which is always asked for anew. A file is kept under its hash and used only
   under that hash, so old and new files never mix; without files.json, as on a computer that serves the files itself, nothing here does anything. The scripts of the game are only fetched, into the browser's own cache, which checks them again. */
export const ROADS = 3, BYTES = 12e6; // what stays on the device: the last roads, and how much together. The one used longest ago goes first
const STORE = 'deathfog-roads', INDEX = 'index', LIST = 'game/tracks/files.json', AT_ONCE = 3, SLOW = 100e3, CALM = 1200; // files at once; bytes a second under which nothing more is loaded ahead; ms without a move before it starts
const LIMIT = 1000; // ms the game waits for the device's storage, and for the list, before it loads from the network as ever
const HERE = new URL('./', import.meta.url).href;

/** Which roads to let go of: used = { id: { at, bytes } }, keep: the road that stays in any case. */
export function tooMany(used, keep, roads = ROADS, most = BYTES) {
  const out = []; let n = 0, sum = 0;
  for (const [id, r] of Object.entries(used).sort((a, b) => (b[0] === keep) - (a[0] === keep) || b[1].at - a[1].at)) { n++; sum += r.bytes; if (id !== keep && (n > roads || sum > most)) { out.push(id); n--; sum -= r.bytes; } }
  return out;
}
/** Does this device or its connection ask to be spared? Safari does not tell; there the speed that is measured decides. */
export const spared = (c = globalThis.navigator?.connection) => !!c && (c.saveData === true || /(^|-)2g$|^3g$/.test(c.effectiveType || ''));

const hashOf = async (bytes) => [...new Uint8Array(await crypto.subtle.digest('SHA-1', bytes))].slice(0, 8).map((b) => b.toString(16).padStart(2, '0')).join('');
const keyOf = (base, id, name, hash) => `${base}game/tracks/${id}/${name}?held=${hash}`;
const openStore = async () => { try { return globalThis.caches && globalThis.crypto?.subtle ? await caches.open(STORE) : null; } catch { return null; } }; // none in some private windows
const readIndex = async (store, base) => { try { return await (await store.match(base + INDEX)).json(); } catch { return { roads: {} }; } };
const writeIndex = (store, base, index) => store.put(base + INDEX, new Response(JSON.stringify(index), { headers: { 'Content-Type': 'application/json' } }));
async function listOf(base, signal) { try { const r = await fetch(base + LIST, { cache: 'no-store', signal: signal || AbortSignal.timeout?.(4000) }); return r.ok ? await r.json() : null; } catch { return null; } }

/** p, or null once `late` (a promise) comes first. A browser's storage may never answer. */
const before = (late, p) => Promise.race([p.catch(() => null), late]);

/** One file of a road into the store, unless it is there or is not what the list says (the site is just being replaced). -> bytes loaded */
async function keepFile(store, base, id, name, [bytes, hash], o = {}) {
  const key = keyOf(base, id, name, hash); if (await store.match(key)) return 0;
  const r = await fetch(`${base}game/tracks/${id}/${name}`, o); if (!r.ok) throw new Error(`${name}: ${r.status}`); const b = await r.arrayBuffer();
  if (b.byteLength === bytes && await hashOf(b) === hash) await store.put(key, new Response(b, { headers: { 'Content-Type': r.headers.get('Content-Type') || 'application/octet-stream' } })); return b.byteLength;
}
/** Make room for a road: note that it is used, and let go of its older files and of the roads that are too many. */
async function tidy(store, base, id, files) {
  const index = await readIndex(store, base), now = new Set(Object.entries(files).map(([n, f]) => keyOf(base, id, n, f[1]))), dir = (k) => `${base}game/tracks/${k}/`;
  index.roads[id] = { at: Date.now(), bytes: Object.values(files).reduce((n, f) => n + f[0], 0) }; const go = tooMany(index.roads, id); for (const k of go) delete index.roads[k];
  for (const { url } of await store.keys()) if (url !== base + INDEX && !(url.startsWith(dir(id)) ? now.has(url) : Object.keys(index.roads).some((k) => url.startsWith(dir(k))))) await store.delete(url);
  await writeIndex(store, base, index);
}

// @sec: in the game
/** The files of a road for the game that opens: { read(path) -> ArrayBuffer or null (then it is fetched as ever), pictures(names) -> address to draw from, keep(), end() }. null when nothing can be kept. path: as the game names it, game/tracks/<id>/<file>. */
export async function openRoad(id, base = HERE, limit = LIMIT) {
  const late = new Promise((ok) => setTimeout(ok, limit, null)), [store, list] = await Promise.all([before(late, openStore()), before(late, listOf(base))]), files = list?.roads?.[id]; if (!store || !files) return null;
  const found = new Map(Object.keys(files).map((n) => [n, before(late, store.match(keyOf(base, id, n, files[n][1])).then(async (r) => r && { type: r.headers.get('Content-Type') || '', bytes: await r.arrayBuffer() }))])); // one limit for all of it
  const dir = `game/tracks/${id}/`, nameOf = (path) => (path.startsWith(base) ? path.slice(base.length) : path), made = new Map(), coming = new Map(), picture = (n) => /\.(jpg|webp|png)$/.test(n);
  const load = async (n) => { const kept = await found.get(n); if (kept) return kept.bytes; const r = await fetch(base + dir + n); if (!r.ok) throw new Error(`${n}: ${r.status}`); return r.arrayBuffer(); };
  for (const n of Object.keys(files)) if (!picture(n)) { const p = load(n); p.catch(() => {}); coming.set(n, p); } // all at once: the game finds out one after the other what it needs
  return {
    async read(path) { const p = nameOf(path), n = p.startsWith(dir) ? p.slice(dir.length) : ''; if (!coming.has(n)) return null; try { return await coming.get(n); } catch { return null; } finally { coming.delete(n); found.delete(n); } },
    async pictures() { await Promise.all(Object.keys(files).filter(picture).map(async (n) => { const kept = await found.get(n); if (kept) made.set(dir + n, URL.createObjectURL(new Blob([kept.bytes], { type: kept.type }))); found.delete(n); })); return (path) => made.get(path) || new URL(path, base).href; },
    /** Once it is playing: what was loaded stays for the next time. */
    async keep() { coming.clear(); found.clear(); try { await tidy(store, base, id, files); for (const [n, f] of Object.entries(files)) await keepFile(store, base, id, n, f); } catch (e) { console.warn('road not kept:', e); } },
    end() { for (const u of made.values()) URL.revokeObjectURL(u); made.clear(); },
  };
}

// @sec: on the Overworld
/** Loads the road one is looking at ahead, one at a time, while calm() says that nothing moves and the map has all its pictures. want(id) names it, want(null) stops. */
export function createAhead({ calm, base = HERE, doc = document, wait = (ms) => new Promise((ok) => setTimeout(ok, ms)) }) {
  let mine = null, stop = null, sent = 0, spent = 0, slow = false; const state = { road: null, bytes: 0, ready: null };
  const quiet = async (signal) => { let since = Date.now(); while (!signal.aborted && Date.now() - since < CALM) { if (doc.hidden || !calm()) since = Date.now(); await wait(150); } signal.throwIfAborted(); };
  const still = async (signal) => { while (!signal.aborted && (doc.hidden || !calm())) await wait(150); signal.throwIfAborted(); };
  async function each(jobs, signal, many) { const go = async () => { for (let j; !slow && (j = jobs.shift());) { await still(signal); const t = performance.now(), n = await j(); if (n > 30e3) { sent += n; spent += (performance.now() - t) * 1e-3 / many; if (sent > 250e3 && sent / spent < SLOW) slow = true; } state.bytes += n; } }; await Promise.all(Array.from({ length: many }, go)); }
  async function run(id, signal) {
    if (spared() || slow) return; await quiet(signal); const [store, list] = await Promise.all([openStore(), listOf(base, signal)]), files = list?.roads?.[id]; if (!store || !files) return; const o = { signal, priority: 'low' }, index = await readIndex(store, base);
    if (index.code !== list.v) { let all = true; await each(list.code.map((u) => async () => { try { return (await (await fetch(new URL(u, base), o)).arrayBuffer()).byteLength / 3; } catch { signal.throwIfAborted(); all = false; return 0; } }), signal, AT_ONCE * 2); if (all && !slow) await writeIndex(store, base, { ...await readIndex(store, base), code: list.v }); } // scripts travel packed, to about a third
    signal.throwIfAborted(); await tidy(store, base, id, files); await each(Object.entries(files).map(([n, f]) => () => keepFile(store, base, id, n, f, o)), signal, AT_ONCE); signal.throwIfAborted(); if (!slow) state.ready = id;
  }
  return {
    state,
    want(id) { if (id === mine) return; stop?.abort(); mine = state.road = id; state.ready = stop = null; if (!id) return; stop = new AbortController(); const s = stop.signal; run(id, s).catch((e) => { if (!s.aborted) console.warn('not loaded ahead:', e); }).then(() => { if (stop?.signal === s && state.ready !== id && !slow && !spared()) mine = null; }); }, // no connection, say: choosing it again tries again
  };
}
