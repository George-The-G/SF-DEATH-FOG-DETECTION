/* The phone's results as saved from the page's store (db_query with as_file, one or more pages) put together again: node tools/phone/fetched.mjs <out folder> <saved files...>
   Writes <out folder>/<id>.json for tools/phone/dips.mjs and prints a line for each. */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const [out, ...files] = process.argv.slice(2), D = new Map(); mkdirSync(out, { recursive: true });
for (const f of files) for (const line of readFileSync(f, 'utf8').split('\n')) { const i = line.indexOf('{'); if (i < 0) continue; try { const d = JSON.parse(line.slice(i)); if (d.id && d.data) D.set(d.id, d.data); } catch { /* the notice */ } }
for (const [id, d] of [...D].filter(([, d]) => d.spec).sort((a, b) => (a[1].before?.at || '').localeCompare(b[1].before?.at || ''))) {
  const parts = Array.from({ length: d.parts }, (_, k) => D.get(`${id}-${k}`)); if (!parts.length || parts.some((p) => !p?.part)) { console.log(id, 'pieces missing', d.parts, parts.map((p) => (p ? 1 : 0)).join(''), d.sum && JSON.stringify(d.sum)); continue; }
  writeFileSync(`${out}/${id}.json`, JSON.stringify({ ...d, rows: JSON.parse(parts.map((p) => p.part).join('')) }));
  console.log(id.padEnd(16), d.way, `heat ${Math.round(d.before?.heat)} > ${Math.round(d.after?.heat)}`, `screen ${d.before?.screen}`, ...d.sum.map((s) => `| ${s.fps}/s, middle ${s.median}, p99 ${s.p99}, worst ${s.worst}, over 42/100: ${s.over42}/${s.over100}, lost ${s.lost}, page ${s.cpu}/${s.cpu99}`));
}
