/* The slowest pictures of a phone test, with what was made in them:  node tools/phone/dips.mjs <result.json> [how many] [--profile p.cpuprofile] */
import { readFileSync } from 'node:fs';
const [file, most = 14, , prof] = process.argv.slice(2), R = JSON.parse(readFileSync(file));
R.rows.forEach((rows, p) => {
  const t0 = rows[0]?.[0] || 0; console.log(`pass ${p + 1}: ${JSON.stringify(R.sum[p])}`); console.log('    s      m    gap   late    cpu   game   draw  calls   kTri  made');
  for (const r of [...rows].sort((a, b) => Math.max(b[1], b[3]) - Math.max(a[1], a[3])).slice(0, +most).sort((a, b) => a[0] - b[0])) { const [at, gap, late, cpu, game, draw, m, calls, tri, made] = r, c = (v, n) => String(v).padStart(n); console.log(c(((at - t0) / 1000).toFixed(1), 5), c(m, 6), c(gap, 6), c(late, 6), c(cpu, 6), c(game, 6), c(draw, 6), c(calls, 6), c(tri, 6), ' ' + (made ? JSON.stringify(made).replace(/"/g, '') : '')); }
});
if (prof) { // time in functions, own and with what they call, for the longest busy stretches
  const F = JSON.parse(readFileSync(prof)), by = new Map(F.nodes.map((n) => [n.id, n])), up = new Map(); for (const n of F.nodes) for (const c of n.children || []) up.set(c, n.id);
  const idle = (n) => /^\((idle|program)\)$/.test(n.callFrame.functionName), spells = []; let t = F.startTime, cur = null;
  F.samples.forEach((id, i) => { t += F.timeDeltas[i]; const n = by.get(id); if (idle(n)) { if (cur && t - cur.to > 1500) cur = null; return; } if (!cur) spells.push(cur = { from: t, to: t, s: [] }); cur.to = t; cur.s.push([id, F.timeDeltas[i + 1] || 0]); });
  for (const s of spells.sort((a, b) => (b.to - b.from) - (a.to - a.from)).slice(0, +most)) {
    const all = {}; for (const [id, d] of s.s) { const seen = new Set(); for (let k = id; k; k = up.get(k)) { const f = by.get(k).callFrame, name = `${f.functionName || '(nameless)'} ${f.url.split('/').slice(-2).join('/').split('?')[0]}:${f.lineNumber + 1}`; if (!seen.has(name)) { seen.add(name); all[name] = (all[name] || 0) + d; } } }
    console.log(`\n${((s.from - F.startTime) / 1e6).toFixed(1)} s, busy ${((s.to - s.from) / 1000).toFixed(0)} ms`); for (const [k, v] of Object.entries(all).sort((a, b) => b[1] - a[1]).filter(([k]) => !/^\(root\)/.test(k)).slice(0, 26)) console.log('  ', (v / 1000).toFixed(1).padStart(7), k);
  }
}
