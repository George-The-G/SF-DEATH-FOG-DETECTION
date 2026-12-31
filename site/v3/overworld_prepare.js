/* The heavy half of a place that builds itself (overworld_build.js): loads its files and works them into plain lists of numbers, one kind of part after the other. Runs beside the page (a module worker), so that the
   flight stays smooth; the page only hands the lists to the graphics card. The same functions run in the page itself where no such worker starts, and in the tests.
     const P = await createPrepare({ THREE, sf, dir, ex, read });  P.parts -> names;  await P[name]() -> what the maker of that name in overworld_build.js takes, or null */
import { loadStreets, createRoadSurface } from './game/world/roads.js';
import { setViewEx } from './game/render/scale.js';
import * as laser from './city/laser.js';
import { fetcher } from './city/laser_parts.js';
import { streetArrays } from './city/streets.js';
import { readStand } from './game/render/trees.js';
import { softEdge } from './game/world/woods.js';

/** A file, however slowly it comes; given up when nothing at all has come for WAIT ms, so that the parts after it get their turn. */
const WAIT = 20000;
export async function steady(u) {
  const stop = new AbortController(); let t = 0; const on = () => { clearTimeout(t); t = setTimeout(() => stop.abort(), WAIT); };
  try { on(); const r = await fetch(new URL(u, import.meta.url), { signal: stop.signal }); if (!r.ok) throw new Error(`${u}: ${r.status}`); const all = [], from = r.body.getReader(); let n = 0; for (;;) { on(); const { done, value } = await from.read(); if (done) break; all.push(value); n += value.length; } const out = new Uint8Array(n); n = 0; for (const a of all) { out.set(a, n); n += a.length; } return out.buffer; } finally { clearTimeout(t); }
}
/** The colour of a city's land by its height in metres; the sea, once lit, is the dark map's. */
export function landTint(THREE) { const lo = new THREE.Color(.075, .125, .115), hi = new THREE.Color(.17, .25, .18), sea = new THREE.Color('#0c1528'), q = new THREE.Color(); return (y) => (y < .6 ? q.copy(sea) : q.copy(lo).lerp(hi, Math.min(1, y / 260))); }
const text = (b) => JSON.parse(new TextDecoder().decode(b));
/** The streets as the map draws them, and the little that createStreets() asks of the graph beside that. */
const streetsOf = ({ graph, routes }, ex) => ({ arrays: streetArrays(graph, routes, ex), graph: { tiles: graph.tiles, nWet: graph.nWet, streets: graph.streets, nEdges: 0 } });

/** Where San Francisco's files lie (app.js loadMeshes, city/join.js), and what is made of them. */
async function city({ THREE, ex, read }) {
  const [{ pickCity }, ground] = await Promise.all([import('./city/cities.js'), import('./city/ground.js')]), get = fetcher(read), F = await laser.filesOf(read, pickCity(true, new URLSearchParams()).name); let streets, G, world;
  return {
    async ground() {
      const land = laser.parseGround(await get(F.GROUND, F.GROUND_BYTES)), own = async (u) => land.get(u.replace(/^\.\//, '')) || read(u); streets = await loadStreets({ base: './', read: own }); G = await ground.loadGround(own);
      const R = createRoadSurface(streets.graph); world = { terrain: G.terrain, surface(x, z, a, b, o) { const r = R.at(x, z, 0, 0); o.onRoad = !!r.found && Math.abs(r.lat) <= streets.graph.edgeHalfW[r.edge]; o.y = o.onRoad ? r.y : G.at(x, z); return o; } };
      const { geometry: g } = ground.groundGeometry(THREE, G, ex, streets.graph), pos = g.attributes.position.array, col = new Uint8Array(pos.length), tint = landTint(THREE);
      for (let k = 0; k < pos.length; k += 3) { const q = tint(pos[k + 1] / ex); col[k] = q.r * 255; col[k + 1] = q.g * 255; col[k + 2] = q.b * 255; }
      return { pos, col, normal: g.attributes.normal.array, index: g.index.array, files: new Map([...G.files].map(([n, b]) => [n, b.slice(0)])) };
    },
    streets: async () => streetsOf(streets ||= await loadStreets({ base: './', read }), ex), // without the ground's file: the map's own streets
    async freeways() {
      const m = await import('./city/laser_roads.js'), g = m.buildRoads(THREE, m.parseRoads(await get(F.ROADS, F.ROADS_BYTES)), world);
      return g.children.map(({ geometry: { attributes: a, index }, material }) => ({ pos: a.position.array, col: a.color.array, normal: a.normal.array, index: index.array, over: material.polygonOffset }));
    },
    buildings: async () => laser.parse(await get(F.FILE, F.BYTES)).squares,
    async trees() { const { STAND, STAND_BYTES } = await import('./city/stand_files.js'); return readStand(await (F.STAND ? get(F.STAND, F.STAND_BYTES) : get(STAND, STAND_BYTES))); },
    async poles() {
      const [{ parsePoles }, { FILE, BYTES }] = await Promise.all([import('./city/poles.js'), import('./city/poles_file.js')]), { poles, wires } = parsePoles(await (F.POLES ? get(F.POLES, F.POLES_BYTES) : get(FILE, BYTES))), p = new Float32Array((poles.length + wires.length) * 6); let n = 0;
      for (const [x, z, top] of poles) { p.set([x, Math.min(G.at(x, z), top) * ex, z, x, top * ex, z], n); n += 6; } for (const [x, y, z, u, v, w] of wires) { p.set([x, y * ex, z, u, v * ex, w], n); n += 6; } return p;
    },
  };
}
/** Where a generated road's files lie (game/app.js). Its ground is there already: the map draws the road's own. */
async function road({ dir, ex, read }) {
  const get = fetcher(read), list = read(`${dir}laser.json`).then(text), of = async (k, as) => { const f = (await list)[k]; return f ? as(await get(dir + f.file, f.bytes)) : null; }; list.catch(() => {}); let made = null; const streets = () => made ||= loadStreets({ base: './', dataDir: dir, read });
  return { streets: async () => streetsOf(await streets(), ex), buildings: async () => (await laser.loadHouses(get, await list, dir))?.squares || null, async trees() { const S = await of('stand', readStand), R = S && createRoadSurface((await streets()).graph); return S && softEdge(S, (x, z, r) => !!R.nearest(x, z, r)); } }; // the same trees as in the game
}
export async function createPrepare(o) { setViewEx(o.ex); const P = await (o.sf ? city(o) : road(o)); return { parts: Object.keys(P), ...P }; }

// @sec: beside the page
/** All the lists of numbers in an answer: they move over instead of being copied. */
export function lists(v, out = new Set()) { if (ArrayBuffer.isView(v)) out.add(v.buffer); else if (v instanceof ArrayBuffer) out.add(v); else if (v instanceof Map || Array.isArray(v)) for (const q of v.values()) lists(q, out); else if (v && typeof v === 'object') for (const q of Object.values(v)) lists(q, out); return out; }
if (typeof WorkerGlobalScope !== 'undefined' && globalThis instanceof WorkerGlobalScope) {
  let P = null; const read = steady;
  globalThis.onmessage = async ({ data: { id, name, o } }) => {
    try { if (o) P = createPrepare({ ...o, read, THREE: o.sf ? await import(o.three) : null }); const p = await P, a = o ? p.parts : await p[name](); postMessage({ id, a }, [...lists(a)]); } catch (e) { postMessage({ id, e: String(e?.message || e) }); }
  };
}
/** The same from the page: a worker where one starts, else in the page. -> { parts, ask(name), end() } */
export async function besideThePage(o, make = () => new Worker(new URL('./overworld_prepare.js', import.meta.url), { type: 'module' })) {
  try {
    const three = new URL(JSON.parse(document.querySelector('script[type=importmap]').textContent).imports.three, document.baseURI).href, w = make(), open = new Map(); let n = 0;
    const send = (m) => new Promise((ok, no) => { open.set(++n, { ok, no }); w.postMessage({ id: n, ...m }); }); w.onmessage = ({ data: { id, a, e } }) => { const p = open.get(id); open.delete(id); if (e) p.no(new Error(e)); else p.ok(a); }; w.onerror = (e) => { e.preventDefault?.(); for (const p of open.values()) p.no(new Error('the worker does not start')); open.clear(); };
    try { return { parts: await send({ o: { sf: o.sf, dir: o.dir, ex: o.ex, three } }), worker: true, ask: (name) => send({ name }), end: () => w.terminate() }; } catch (e) { w.terminate(); throw e; }
  } catch (e) { const P = await createPrepare(o); return { parts: P.parts, ask: (name) => P[name](), end() {} }; }
}
