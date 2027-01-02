/* Roads and their names for the two tools with which roads are looked for (the page for asking and the editor on George's computer): drawn here from map data, so they are sharp at every size, and every name lies on its own road.
   Never on the players' map, which tells nobody a road's real name. overworld.js draws the flat map with drawFlat(), overworld_relief.js lays raster() over the hills, and both put the names on top with drawNames().
   The data are OpenStreetMap's, in the tiles of OpenFreeMap: no key, no account, free for public pages. What cannot be reached is asked for again; until then `failed` tells the maps to show the older picture of the USGS. */
import { SIDE, clamp, mercX, mercY } from './overworld_heights.js';
import { readTile } from './overworld_roads_read.js';
import { bestPlaces, joined, sampler } from './overworld_roads_names.js';

const SOURCE = 'https://tiles.openfreemap.org/planet', DEEPEST = 14, EXTENT = 4096, OPEN = 12, LIMIT = 12000, AGAIN = 1500, KEEP = 160, MARGIN = 0.16, PLACE = 400, PATIENCE = 4000, LOST = 12, FIRST = [4, 2, 6], SIGNS = 400; // the finest tiles there are; files on their way at once; how long one may take, and after how long one that failed is asked for again, each time four times as long (ms); tiles kept; how far the flat map's sheet reaches beyond the picture; how often names are placed anew while the map moves (ms); how long the first answer may take before the older picture shows (ms), and after how many failures in a row it shows again; the tile that shows whether the service works, California from afar; letter pictures kept
export const CREDIT = '<a href="https://openfreemap.org" target="_blank" rel="noopener noreferrer">OpenFreeMap</a> <a href="https://www.openmaptiles.org/" target="_blank" rel="noopener noreferrer">© OpenMapTiles</a>';

// @sec: the look. Ranks: 0 freeway, 1 highway, 2 main road, 3 street or small road, 4 driveway or dirt track
const WIDTH = [[[6, 1.2], [10, 2.8], [13, 4.4], [16, 8]], [[7, 0.9], [10, 2], [13, 3.5], [16, 7]], [[9, 0.7], [11, 1.6], [13, 2.6], [16, 6]], [[11.5, 0.7], [13, 1.7], [14, 2.1], [16, 4.8]], [[13, 0.6], [14, 1], [16, 2.6]]];
const COLOR = ['#eebb77', '#eebb77', '#eeeeff', '#ddddee', '#aabbcc'], EDGE = '#000c1e', HALO = 'rgba(6, 11, 24, .92)', FONT = '"Barlow Semi Condensed", "Arial Narrow", system-ui, sans-serif';
/** How wide a road is drawn (px) at a zoom. */
export function widthAt(rank, zoom) { const w = WIDTH[rank]; if (zoom <= w[0][0]) return w[0][1]; for (let i = 1; i < w.length; i++) if (zoom <= w[i][0]) { const [a, p] = w[i - 1], [b, q] = w[i]; return p + (q - p) * (zoom - a) / (b - a); } return w.at(-1)[1]; }
const LETTER = { 0: 14, 1: 14, 2: 14, 3: 13, 4: 12, city: 19, town: 17, village: 15, hamlet: 14, suburb: 14, neighbourhood: 13, peak: 13, lake: 13 };
const TINT = { 0: '#ffe0ae', 1: '#ffe0ae', peak: '#cfe3c6', lake: '#a9cdf5' }, ORDER = { city: 0, town: 1, 0: 2, 1: 3, village: 4, 2: 5, lake: 6, peak: 7, hamlet: 8, suburb: 9, 3: 10, neighbourhood: 11, 4: 12 };
/** From which zoom on the smaller things are named. */
const FROM = { 2: 10.5, 3: 12.3, 4: 14.6, village: 9, hamlet: 11, suburb: 11, neighbourhood: 12.8, peak: 11, lake: 11.5 };

/** go = { frame(): draw the map again }. */
export function createRoads(go) {
  const tiles = new Map(); let used = 0, url = '', tries = 0, wanted = [], open = 0, version = 0, failed = false;
  // @sec: the data
  let ready = false, missed = 0; const lost = () => { if (ready || !failed) { ready = false; failed = true; version++; go.frame(); } };
  const addressOf = (z, x, y) => url.replace('{z}', z).replace('{x}', x).replace('{y}', y);
  /** Look where the tiles are and whether one comes; only then is anything drawn from them. Asked again until it does. */
  async function find() {
    const late = setTimeout(() => { if (!ready) lost(); }, PATIENCE), get = async (u, more) => { const r = await fetch(u, { signal: AbortSignal.timeout(LIMIT), ...more }); if (!r.ok) throw 0; return r; };
    try {
      url = (await (await get(SOURCE, tries ? { cache: 'no-cache' } : {})).json()).tiles[0]; const [z, x, y] = FIRST, t = { used, z, x, y, ...readTile(new Uint8Array(await (await get(addressOf(z, x, y))).arrayBuffer())) };
      for (const [k, q] of tiles) if (q.late) tiles.delete(k); tiles.set(FIRST.join('/'), t); ready = true; failed = false; missed = tries = 0; version++; go.frame();
    } catch { if (tries) lost(); setTimeout(find, AGAIN * 4 ** Math.min(tries++, 4)); } clearTimeout(late);
  }
  async function fetchOne({ z, x, y, key }) {
    const t = { used, z, x, y, roads: null, wait: (tiles.get(key)?.wait || AGAIN / 4) * 4 }; tiles.set(key, t); open++;
    try { const r = await fetch(addressOf(z, x, y), { signal: AbortSignal.timeout(LIMIT) }); if (!r.ok) throw 0; Object.assign(t, readTile(new Uint8Array(await r.arrayBuffer()))); missed = 0; version++; } catch { if (++missed >= LOST && ready) { lost(); tries = 1; find(); } t.late = performance.now(); setTimeout(() => { version++; go.frame(); }, t.wait + 50); }
    open--; pump(); go.frame();
  }
  const pump = () => { while (open < OPEN && wanted.length) { const q = wanted.shift(); const t = tiles.get(q.key); if (!t || t.late) fetchOne(q); } };
  const wrap = (z, x) => ((x % (1 << z)) + (1 << z)) % (1 << z);
  /** The tile itself, or the finest coarser one that is here. ask: fetch it. */
  function tile(z, x, y, ask = true) {
    x = wrap(z, x); if (y < 0 || y >= 1 << z) return null; if (z > DEEPEST) return tile(DEEPEST, x >> (z - DEEPEST), y >> (z - DEEPEST), ask);
    const key = `${z}/${x}/${y}`, t = tiles.get(key); if (t) t.used = used;
    if (ask && ready && (!t || (t.late && performance.now() - t.late > t.wait)) && !wanted.some((q) => q.key === key)) wanted.push({ z, x, y, key });
    if (t?.roads) return t; for (let up = 1; up <= 6 && z - up >= 0; up++) { const c = tiles.get(`${z - up}/${x >> up}/${y >> up}`); if (c?.roads) { c.used = used; return c; } } return null;
  }
  function tidy() { if (tiles.size > KEEP) for (const [k, t] of [...tiles].filter(([, t]) => t.used < used - 1 && (t.roads || t.late)).sort((a, b) => a[1].used - b[1].used).slice(0, tiles.size - KEEP)) tiles.delete(k); }
  /** The data's tile size for a zoom: one that is drawn about as large as it is meant to be. */
  const zoomOf = (zoom) => clamp(Math.round(zoom), 3, DEEPEST);
  /** Begin a picture: what the one before still wanted is forgotten. */
  const begin = () => { used++; wanted = []; }, end = (x, y) => { const off = (q) => Math.hypot((q.x + 0.5) / 2 ** q.z - x, (q.y + 0.5) / 2 ** q.z - y); wanted.sort((a, b) => off(a) - off(b)); pump(); tidy(); }; // x, y: the middle of the picture, which comes first

  // @sec: the lines
  const pathOf = (t, k) => { t.paths ||= []; if (t.paths[k]) return t.paths[k]; const p = new Path2D(); for (const l of t.roads[k]) { p.moveTo(l[0], l[1]); for (let i = 2; i < l.length; i += 2) p.lineTo(l[i], l[i + 1]); } return (t.paths[k] = p); };
  /** Lines of some tiles: list of { t, x, y, size: where the whole tile lies (px), clip: [x, y, w, h] or null }. First all dark edges, or one road would cut through another. */
  function strokes(ctx, list, zoom, px) {
    ctx.save(); ctx.lineCap = ctx.lineJoin = 'round';
    for (let k = 4; k >= 0; k--) { if (zoom < WIDTH[k][0][0] - 0.5) continue; const w = widthAt(k, zoom) * px; for (const edge of [true, false]) {
      ctx.strokeStyle = edge ? EDGE : COLOR[k]; ctx.globalAlpha = edge ? (k > 3 ? 0.4 : 0.7) : k > 3 ? 0.75 : 1;
      for (const { t, x, y, size, clip } of list) { if (!t.roads[k].length) continue; const s = size / EXTENT; ctx.save(); if (clip) { ctx.beginPath(); ctx.rect(...clip); ctx.clip(); } ctx.translate(x, y); ctx.scale(s, s); ctx.lineWidth = (w + (edge ? 2.4 * px : 0)) / s; ctx.stroke(pathOf(t, k)); ctx.restore(); }
    } }
    ctx.restore();
  }
  /** The roads of a square tile as a picture to lay on the ground, n points wide. -> canvas, or null while nothing is known of it; t: what it was drawn from. */
  function raster(z, x, y, n) {
    const t = tile(z, x, y); if (!t) return null; const c = document.createElement('canvas'); c.width = c.height = n; const up = z - t.z, k = 1 << up;
    strokes(c.getContext('2d'), [{ t, x: -(wrap(z, x) & (k - 1)) * n, y: -(y & (k - 1)) * n, size: n * k }], z, n / SIDE); return { c, t };
  }
  /** The flat map's roads. v = { lat, lon, zoom, w, h }. They are drawn on a sheet a bit larger than the picture, which moves along with the map: all lines anew in every frame would be too slow on a phone. While one zooms it is stretched and drawn again a few times a second. -> the tiles in it, for drawNames(). */
  let sheet = null; function drawFlat(ctx, v, ask = true) {
    const fine = ctx.getTransform().a, now = performance.now(), world = SIDE * 2 ** v.zoom, x0 = mercX(v.lon) * world - v.w / 2, y0 = mercY(v.lat) * world - v.h / 2, old = sheet && sheet.w === v.w && sheet.h === v.h && sheet.fine === fine ? sheet : null, k = old ? world / old.world : 1, dx = old && old.x0 * k - x0, dy = old && old.y0 * k - y0;
    const covers = old && dx <= 0 && dy <= 0 && dx + old.wide * k >= v.w && dy + old.high * k >= v.h, still = covers && k === 1 && old.version === version && (old.asked || !ask), soon = covers && !still && k > 0.5 && k < 2 && now - old.at < 180;
    if (still || soon) { if (soon) { clearTimeout(sheet.later); sheet.later = setTimeout(go.frame, 190); } const snap = (n) => (k === 1 ? Math.round(n * fine) / fine : n); ctx.drawImage(old.c, snap(dx), snap(dy), old.wide * k, old.high * k); return old.all; }
    begin(); clearTimeout(sheet?.later); const mx = Math.ceil(v.w * MARGIN), my = Math.ceil(v.h * MARGIN), wide = v.w + 2 * mx, high = v.h + 2 * my, c = old?.c || document.createElement('canvas'), W = Math.round(wide * fine), H = Math.round(high * fine); if (c.width !== W || c.height !== H) { c.width = W; c.height = H; } const g = c.getContext('2d'); g.setTransform(fine, 0, 0, fine, 0, 0); g.clearRect(0, 0, wide, high);
    const X = x0 - mx, Y = y0 - my, z = zoomOf(v.zoom), n = 1 << z, size = world / n, list = [], all = new Set();
    for (let y = Math.floor(Y / size); y <= (Y + high) / size; y++) for (let x = Math.floor(X / size); x <= (X + wide) / size; x++) {
      const t = tile(z, x, y, ask); if (!t) continue; all.add(t); const up = z - t.z, m = 1 << up, sx = x * size - X, sy = y * size - Y; list.push({ t, x: sx - (wrap(z, x) & (m - 1)) * size, y: sy - (y & (m - 1)) * size, size: size * m, clip: up ? [sx, sy, size, size] : null });
    }
    strokes(g, list, v.zoom, 1); end(mercX(v.lon), mercY(v.lat)); sheet = { c, all, fine, w: v.w, h: v.h, x0: X, y0: Y, wide, high, world, version, asked: ask, at: now }; ctx.drawImage(c, -mx, -my, wide, high); return all;
  }

  // @sec: the names
  let shown = [], lines = [], spots = [], linesOf = '', laid = 0, laidOf = '', later = 0; const wides = new Map();
  /** Where each letter of a text stands along it, and how wide all of it is. */
  const measure = (ctx, text, size) => { const k = `${size}${text}`; let m = wides.get(k); if (!m) { ctx.font = `600 ${size}px ${FONT}`; m = { at: [...text].map((c, i) => ctx.measureText(text.slice(0, i)).width + ctx.measureText(c).width / 2), wide: ctx.measureText(text).width }; wides.set(k, m); } return m; };
  /** A text or a letter as a small picture, its dark rim and the letters apart: writing each anew in every frame is slow. -> [rim, letters], w and h in px */
  const signs = new Map(), wipe = () => { for (const q of signs.values()) for (const c of q) c.width = c.height = 0; signs.clear(); }; let fine = 1; function sign(ctx, text, size, color) {
    const k = `${size}${color}${text}`; let q = signs.get(k); if (q) return q; if (signs.size >= SIGNS) wipe(); const w = Math.ceil(measure(ctx, text, size).wide) + 8, h = size + 12;
    q = [0, 1].map((part) => { const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = Math.ceil(w * fine); c.height = Math.ceil(h * fine); g.scale(fine, fine); g.font = `600 ${size}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = 4.5; g.strokeStyle = HALO; g.fillStyle = color; if (part) g.fillText(text, w / 2, h / 2); else g.strokeText(text, w / 2, h / 2); return c; });
    q.w = q[0].width / fine; q.h = q[0].height / fine; signs.set(k, q); return q;
  }
  document.fonts?.ready.then(() => { wides.clear(); wipe(); laidOf = ''; go.frame(); });
  /** One line for each road through all tiles of the picture, and the towns, tops and lakes. */
  function gather(all, ids, zoom) {
    const key = ids + Math.floor(zoom * 4); if (key === linesOf) return; linesOf = key; lines = joined(all, (k) => zoom >= (FROM[k] ?? 0)); const have = new Map();
    for (const t of all) for (const s of t.spots) { const k = `${s.kind}/${s.name}`; if (zoom >= (FROM[s.kind] ?? 0) && !have.has(k)) have.set(k, { ...s, x: (t.x + s.x) / 2 ** t.z, y: (t.y + s.y) / 2 ** t.z }); } spots = [...have.values()];
  }
  /** Names over the map, drawn last and facing whoever looks. v = { w, h, zoom, moving, turned: changes when the picture is another one }, where(x, y, o, i) -> [px, px] of a place of the map's square, or null out of sight; hidden(x, y): a hill stands before it; blocks: boxes to keep off. */
  function drawNames(ctx, all, v, { where, hidden = () => false, blocks = [] }) {
    const now = performance.now(), ids = [...all].map((t) => `${t.z}/${t.x}/${t.y}`).sort().join(), key = `${v.turned}/${version}/${blocks.length}/${ids}`; // ids: the picture can have other tiles without having moved
    if (key !== laidOf && (!v.moving || !shown.length || now - laid > PLACE)) { gather(all, ids, v.zoom); shown = bestPlaces({ lines, spots, was: shown, w: v.w, h: v.h, zoom: v.zoom, where, hidden, blocks, order: ORDER, size: LETTER, measure: (text, size) => measure(ctx, text, size) }); laid = now; laidOf = key; }
    else if (key !== laidOf) { clearTimeout(later); later = setTimeout(go.frame, 120); }
    const sharp = ctx.getTransform().a; if (sharp !== fine) { fine = sharp; wipe(); }
    const stamp = (q, part, x, y) => ctx.drawImage(q[part], x - q.w / 2, y - q.h / 2, q.w, q.h);
    ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    for (const q of shown) {
      const size = LETTER[q.kind], m = measure(ctx, q.text, size), color = TINT[q.kind] || '#fff';
      if (q.along) { // on its road
        const s = sampler(q.line, q.i, q.f, m.wide / 2 + 2, where); if (!s) continue; const back = s(-m.wide / 2)[0] > s(m.wide / 2)[0], turn = back ? Math.PI : 0, put = [];
        for (const at of q.straight ? [m.wide / 2] : m.at) { const a = at - m.wide / 2, [x, y] = s(back ? -a : a), e = q.straight ? m.wide / 2 : 5, p = s(a - e), r = s(a + e), g = s(-a - e), h = s(-a + e), [b, c] = back ? [g, h] : [p, r]; put.push([x, y, Math.atan2(c[1] - b[1], c[0] - b[0]) + turn]); }
        const text = q.straight ? [q.text] : [...q.text]; for (const part of [0, 1]) put.forEach(([x, y, a], i) => { if (text[i] === ' ') return; ctx.save(); ctx.translate(x, y); ctx.rotate(a); stamp(sign(ctx, text[i], size, color), part, 0, 0); ctx.restore(); });
      } else { // beside it, with a line to it; or at its own place
        const p = where(q.x, q.y); if (!p) continue; const x = p[0] + q.dx, y = p[1] + q.dy;
        if (q.line && !q.sign) { const ex = x + clamp(p[0] - x, -m.wide / 2, m.wide / 2), ey = y + (p[1] > y ? 9 : -9); for (const [w, c] of [[4, HALO], [1.6, '#fff']]) { ctx.beginPath(); ctx.moveTo(x - m.wide / 2, ey); ctx.lineTo(x + m.wide / 2, ey); ctx.moveTo(ex, ey); ctx.lineTo(p[0], p[1]); ctx.strokeStyle = c; ctx.lineWidth = w; ctx.stroke(); } ctx.beginPath(); ctx.arc(p[0], p[1], 3.2, 0, 7); ctx.fillStyle = '#fff'; ctx.fill(); }
        if (q.sign) { ctx.beginPath(); ctx.roundRect(x - m.wide / 2 - 5, y - 9, m.wide + 10, 18, 5); ctx.fillStyle = '#0c1530'; ctx.fill(); ctx.strokeStyle = TINT[0]; ctx.lineWidth = 1.5; ctx.stroke(); }
        const text = sign(ctx, q.text, size, q.sign ? TINT[0] : color); if (!q.sign) stamp(text, 0, x, y); if (q.kind === 'peak') { ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(p[0], p[1] - 5); ctx.lineTo(p[0] + 5, p[1] + 4); ctx.lineTo(p[0] - 5, p[1] + 4); ctx.closePath(); ctx.fill(); }
        stamp(text, 1, x, y + (q.sign ? 0.5 : 0));
      }
    }
    ctx.restore();
  }
  find();
  return { get failed() { return failed; }, get ready() { return ready; }, get version() { return version; }, get loading() { return open + wanted.length; }, get shown() { return shown; }, zoomOf, begin, end, tile, raster, drawFlat, drawNames };
}
