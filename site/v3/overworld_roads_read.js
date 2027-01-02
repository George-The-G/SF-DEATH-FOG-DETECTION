/* Roads, names and places out of a map tile (Mapbox Vector Tile 2, schema of OpenMapTiles). Only what overworld_roads.js draws is read. No DOM. */
const RANK = { motorway: 0, trunk: 1, primary: 1, secondary: 2, tertiary: 2, minor: 3, service: 4, track: 4 }, PLACES = ['city', 'town', 'village', 'hamlet', 'suburb', 'neighbourhood'], text = new TextDecoder();

/** Walks through the fields of a message: each(field, number or [from, to]). */
function fields(b, from, to, each) {
  let i = from; const num = () => { let v = 0, m = 1, c; do { c = b[i++]; v += (c & 127) * m; m *= 128; } while (c > 127 && i < to); return v; };
  while (i < to) { const k = num(), f = Math.floor(k / 8), w = k & 7; if (w === 0) each(f, num()); else if (w === 2) { const n = num(); each(f, [i, i + n]); i += n; } else if (w === 5) { each(f, [i, i + 4]); i += 4; } else if (w === 1) { each(f, [i, i + 8]); i += 8; } else return; }
}
const numbers = (b, [i, to]) => { const out = []; while (i < to) { let v = 0, m = 1, c; do { c = b[i++]; v += (c & 127) * m; m *= 128; } while (c > 127 && i < to); out.push(v); } return out; };
/** The lines of a shape: [x, y, x, y, ..] each. */
function shape(g) {
  const out = []; let x = 0, y = 0, l = null; const zig = (v) => (v & 1 ? -(v + 1) / 2 : v / 2);
  for (let i = 0; i < g.length;) { const c = g[i] & 7, n = g[i++] >> 3; if (c === 7) continue; for (let k = 0; k < n; k++) { x += zig(g[i++]); y += zig(g[i++]); if (c === 1) out.push(l = []); l?.push(x, y); } } return out;
}
/** The parts of a line inside the tile: its rim lies in the next tile as well, and a road would be there twice. */
export function inside(l, n) {
  const out = []; let now = null;
  for (let i = 2; i < l.length; i += 2) {
    const [ax, ay, bx, by] = [l[i - 2], l[i - 1], l[i], l[i + 1]], dx = bx - ax, dy = by - ay; let t0 = 0, t1 = 1, ok = true;
    for (const [p, q] of [[-dx, ax], [dx, n - ax], [-dy, ay], [dy, n - ay]]) { if (!p) { if (q < 0) ok = false; } else if (p < 0) t0 = Math.max(t0, q / p); else t1 = Math.min(t1, q / p); } if (!ok || t0 > t1) { now = null; continue; }
    if (!now || t0 > 0) out.push(now = [ax + dx * t0, ay + dy * t0]); now.push(ax + dx * t1, ay + dy * t1); if (t1 < 1) now = null;
  } return out.filter((p) => p.length > 2);
}
/** Without the points that lie closer together than `far`; the ends stay. */
export function sparse(l, far) { const out = [l[0], l[1]]; for (let i = 2; i < l.length - 2; i += 2) if (Math.hypot(l[i] - out.at(-2), l[i + 1] - out.at(-1)) >= far) out.push(l[i], l[i + 1]); out.push(l.at(-2), l.at(-1)); return out; }

/** -> { roads: for each rank its lines in the tile's own points (0 to 4096), names: [{ name, ref, rank, line: 0 to 1 }], spots: [{ name, kind, rank, x, y }] } */
export function readTile(b) {
  const roads = [[], [], [], [], []], names = [], spots = [];
  fields(b, 0, b.length, (f, layer) => {
    if (f !== 3) return; let name = '', extent = 4096; const keys = [], values = [], feats = [];
    fields(b, ...layer, (g, v) => { if (g === 1) name = text.decode(b.subarray(...v)); else if (g === 2) feats.push(v); else if (g === 3) keys.push(v); else if (g === 4) values.push(v); else if (g === 5) extent = v; });
    if (!['transportation', 'transportation_name', 'place', 'mountain_peak', 'water_name'].includes(name)) return;
    const need = new Map(keys.map((v, i) => [i, text.decode(b.subarray(...v))]).filter(([, k]) => ['class', 'name', 'name:en', 'name_en', 'ref', 'ramp', 'rank'].includes(k))), known = new Map();
    const value = (i) => { if (!known.has(i)) { let out = null; fields(b, ...values[i], (g, v) => { out = g === 1 ? text.decode(b.subarray(...v)) : g === 6 ? (v & 1 ? -(v + 1) / 2 : v / 2) : Array.isArray(v) ? null : v; }); known.set(i, out); } return known.get(i); };
    for (const at of feats) {
      let tags = [], geo = null; fields(b, ...at, (g, v) => { if (g === 2) tags = numbers(b, v); else if (g === 4) geo = v; }); if (!geo) continue;
      const p = {}; for (let i = 0; i < tags.length; i += 2) if (need.has(tags[i])) p[need.get(tags[i])] = value(tags[i + 1]); const rank = RANK[p.class], called = p['name:en'] || p.name_en || p.name || '';
      if (name === 'transportation') { if (rank !== undefined) for (const l of shape(numbers(b, geo))) if (l.length > 2) roads[p.ramp ? Math.max(3, rank) : rank].push(extent === 4096 ? l : l.map((v) => v * 4096 / extent)); }
      else if (name === 'transportation_name') { if (rank !== undefined && (called || p.ref)) for (const l of shape(numbers(b, geo))) for (const q of inside(l, extent)) names.push({ name: called, ref: String(p.ref || ''), rank, line: sparse(q, extent / 80).map((v) => v / extent) }); }
      else if (called) { const kind = name === 'place' ? (PLACES.includes(p.class) ? p.class : '') : name === 'mountain_peak' ? (p.class === 'peak' ? 'peak' : '') : p.class === 'lake' ? 'lake' : ''; if (!kind) continue; const l = shape(numbers(b, geo))[0], k = l && (l.length >> 2) * 2, x = l && l[k] / extent, y = l && l[k + 1] / extent; if (l && x >= 0 && y >= 0 && x < 1 && y < 1) spots.push({ name: called, kind, rank: p.rank || 99, x, y }); }
    }
  });
  return { roads, names, spots };
}
