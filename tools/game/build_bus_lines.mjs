/* Cuts a stretch of the real 19 and 66 timetables (site/v3/data/bus_schedule.json) into site/v3/game/modes/bus_line_data.js:
   one trip each, stop positions in game metres and seconds from the first stop.  node tools/game/build_bus_lines.mjs */
import { readFileSync, writeFileSync } from 'node:fs';
import { llToScene } from '../../site/v3/busgeo.js';

const d = JSON.parse(readFileSync(new URL('../../site/v3/data/bus_schedule.json', import.meta.url)));
const CUTS = { potrero: { line: '19', dir: 0, from: 8, to: 18 }, ggh: { line: '66', dir: 0, from: 2, to: 12 } }; // ten stops by each hill
const out = Object.entries(CUTS).map(([zone, c]) => {
  const trip = d.lines[c.line].trips.filter((t) => t.d === c.dir).sort((a, b) => b.p.length - a.p.length)[0], p = trip.p.slice(c.from, c.to);
  return `  ${zone}: { line: '${c.line}', stops: [ // [x, z, seconds]\n    ${p.map(([t, lat, lon]) => { const q = llToScene(lat, lon); return `[${q.x.toFixed(1)}, ${q.z.toFixed(1)}, ${t - p[0][0]}]`; }).join(', ')},\n  ] },`;
});
writeFileSync(new URL('../../site/v3/game/modes/bus_line_data.js', import.meta.url), `/* Made by tools/game/build_bus_lines.mjs from the real timetables. Do not edit. */\nexport const LINES = {\n${out.join('\n')}\n};\n`);
