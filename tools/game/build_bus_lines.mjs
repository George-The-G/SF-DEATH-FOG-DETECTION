/* Cuts a stretch of the real 19 and 66 timetables (site/v3/data/bus_schedule.json, SFMTA's GTFS) into site/v3/game/modes/bus_line_data.js:
   stop positions in game metres and seconds from the first stop.  node tools/game/build_bus_lines.mjs
   The seconds between two stops are the middle of what every scheduled trip allows. A hop too short to drive in the game is lengthened:
   the way by street at CRUISE, plus time for the doors and for getting going and stopping, plus time for the climb. */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { llToScene } from '../../site/v3/busgeo.js';
import * as city from '../../site/v3/game/world/index.js';

const CRUISE = 7, STOPPING = 8, CLIMB = 5; // m/s, s, m of climb that cost a second
const base = new URL('../../site/v3/', import.meta.url).href;
const sf = await city.loadWorld({ base, read: async (u) => { const b = readFileSync(fileURLToPath(u)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); } });
const g = sf.graph, world = city.createWorld(sf), d = JSON.parse(readFileSync(new URL('data/bus_schedule.json', base)));
const CUTS = { potrero: { line: '19', dir: 0, from: 8, to: 18 }, ggh: { line: '66', dir: 0, from: 2, to: 12 } }; // ten stops by each hill

const nearest = (p) => { let best = 0, bd = Infinity; for (let n = 0; n < g.nNodes; n++) { const q = (g.nodeX[n] - p.x) ** 2 + (g.nodeZ[n] - p.z) ** 2; if (q < bd) { bd = q; best = n; } } return best; };
/* metres by street between two places */
function byRoad(p, q) {
  const a = nearest(p), b = nearest(q), dist = new Map([[a, 0]]), open = [a], left = (n) => dist.get(n) + Math.hypot(g.nodeX[n] - g.nodeX[b], g.nodeZ[n] - g.nodeZ[b]);
  while (open.length) {
    let k = 0; for (let i = 1; i < open.length; i++) if (left(open[i]) < left(open[k])) k = i;
    const n = open.splice(k, 1)[0]; if (n === b) return dist.get(b);
    for (let i = g.nodeOff[n]; i < g.nodeOff[n + 1]; i++) {
      const e = g.nodeEdge[i]; if (g.edgeFlags[e] & 4) continue;
      const m = g.edgeA[e] === n ? g.edgeB[e] : g.edgeA[e], v = dist.get(n) + g.edgeLen[e];
      if (v < (dist.get(m) ?? Infinity)) { dist.set(m, v); open.push(m); }
    }
  }
  return 0;
}

const out = Object.entries(CUTS).map(([zone, c]) => {
  const trips = d.lines[c.line].trips.filter((t) => t.d === c.dir), p = trips.slice().sort((a, b) => b.p.length - a.p.length)[0].p.slice(c.from, c.to);
  const at = p.map(([, lat, lon]) => llToScene(lat, lon)), y = at.map((q) => world.surface(q.x, q.z, 0, 0, {}).y), same = (a, b) => a[1] === b[1] && a[2] === b[2];
  let t = 0; const stretched = [];
  const stops = p.map((s, i) => {
    if (i) {
      const hops = []; for (const trip of trips) { const j = trip.p.findIndex((q) => same(q, p[i - 1])); if (j >= 0 && trip.p[j + 1] && same(trip.p[j + 1], s)) hops.push(trip.p[j + 1][0] - trip.p[j][0]); }
      hops.sort((a, b) => a - b); const real = hops[hops.length >> 1];
      const way = Math.max(byRoad(at[i - 1], at[i]), Math.hypot(at[i].x - at[i - 1].x, at[i].z - at[i - 1].z)), floor = Math.round(way / CRUISE + STOPPING + Math.max(0, y[i] - y[i - 1]) / CLIMB);
      if (floor > real) stretched.push(`${i}: ${real} to ${floor}`);
      t += Math.max(real, floor);
    }
    return `[${at[i].x.toFixed(1)}, ${at[i].z.toFixed(1)}, ${t}]`;
  });
  console.log(`line ${c.line}: ${trips.length} trips, ${t} s; lengthened hops (s): ${stretched.join(', ') || 'none'}`);
  return `  ${zone}: { line: '${c.line}', stops: [ // [x, z, seconds]\n    ${stops.join(', ')},\n  ] },`;
});
writeFileSync(new URL('game/modes/bus_line_data.js', base), `/* Made by tools/game/build_bus_lines.mjs from the real timetables. Do not edit. */\nexport const LINES = {\n${out.join('\n')}\n};\n`);
