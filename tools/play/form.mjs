/* George's notes on the skater's form (playground "form", docs/PLAYGROUNDS.md), for agents.
     node tools/play/form.mjs <notes> [<films>]      what he marked, and with the films the angles of each marked part when he marked it and now, on the same ride with the skater of this checkout
         notes, films: what db_list gives for the collections "notes" and "films" of the page, saved with as_file (one JSON document a line), or a folder's worth of them in one file
     node tools/play/form.mjs new <folder> <ride> <from s> <to s> <parts> <what is off> [--say "..."] [--by "..."]
         writes note.json and film.json, to put a note there yourself with db_write_files: notes/<id> and films/<id>, the same id. --say is quoted from him or is yours: say so in --by
   To answer a note: db_write, op update, notes/<id>, { reply: "one or two plain sentences", state: "changed" }, after a page built from the changed skater is up. */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { HZ, RIDES, rideOf, shoot, packed, unpacked } from '../../spikes/playgrounds/form/ride.js';
import { PARTS, over } from '../../spikes/playgrounds/form/body.js';

/// The documents in a saved answer of db_list: lines of JSON with id and data, whatever stands around them.
export function documents(text) { const out = []; for (const line of text.split('\n')) { const t = line.trim(); if (!t.startsWith('{')) continue; try { const d = JSON.parse(t); if (d.id && d.data) out.push({ id: d.id, ...d.data }); else if (Array.isArray(d.docs)) for (const q of d.docs) if (q.data) out.push({ id: q.id, ...q.data }); } catch { /* not a document */ } } return out; }
/// A film's ride with its thumb as points again.
export const rideFrom = (film) => ({ ...film.ride, points: film.ride.points.split(';').map((p) => p.split(',').map(Number)) });
/// The angles of a note's parts, [least, middle, most], when it was marked and now.
export function compare(note, film) { const then = unpacked(film.kept), now = shoot(rideFrom(film)).frames.slice(note.from, note.to + 1); return Object.fromEntries(note.parts.filter((p) => PARTS[p]).map((p) => [p, { then: then ? over(then.frames)[p] : note.angles?.[p] || {}, now: now.length ? over(now)[p] : {} }])); }
/// A note as the page writes it.
export function make(id, from, to, parts, off, { say = '', by = 'Claude' } = {}) {
  const ride = rideOf(id), { points, size, ...rest } = ride, film = shoot(ride), end = Math.min(film.frames.length - 1, to), angles = over(film.frames.slice(from, end + 1));
  return { note: { v: 1, made: new Date().toISOString(), by, ride: rest, parts, off, much: '', say, from, to: end, at: Math.round((from + end) / 2), view: [3.14, 0.12], angles: Object.fromEntries(Object.entries(angles).filter(([p]) => parts.includes(p) || p === 'board')), state: 'open', reply: '' }, film: { v: 1, ride: { ...rest, size, points: points.join(';') }, kept: packed(film.frames, from, end) } };
}

const args = process.argv.slice(2);
if (import.meta.url === new URL(`file://${process.argv[1]}`).href || process.argv[1]?.endsWith('form.mjs')) {
  const opt = (k) => { const i = args.indexOf(`--${k}`); return i < 0 ? undefined : args.splice(i, 2)[1]; };
  if (args[0] === 'new') {
    const say = opt('say'), by = opt('by'), [, dir, id, a, b, parts = '', off = ''] = args, list = parts.split(',').filter(Boolean), bad = list.filter((p) => !PARTS[p]);
    if (!RIDES.some((r) => r.id === id) || !(+b > +a) || !list.length || bad.length) { console.error(`rides: ${RIDES.map((r) => r.id).join(', ')}. parts: ${Object.keys(PARTS).join(', ')}`); process.exit(2); }
    const q = make(id, Math.round(a * HZ), Math.round(b * HZ), list, off.split(';').map((s) => s.trim()).filter(Boolean), { say, by }); mkdirSync(dir, { recursive: true }); writeFileSync(join(dir, 'note.json'), JSON.stringify(q.note)); writeFileSync(join(dir, 'film.json'), JSON.stringify(q.film)); console.log(JSON.stringify(q.note, null, 1));
  } else if (args[0]) {
    const notes = documents(readFileSync(args[0], 'utf8')), films = args[1] ? new Map(documents(readFileSync(args[1], 'utf8')).map((f) => [f.id, f])) : new Map(); if (!notes.length) console.log('No notes in there.');
    for (const n of notes) {
      console.log(`\n${n.id}  ${n.state}${n.again ? `, still off ${n.again} times` : ''}  ${n.by}, ${n.made}\n  ${n.ride.name}, ${(n.from / HZ).toFixed(1)} to ${(n.to / HZ).toFixed(1)} s: ${n.parts.join(', ')}: ${n.off.join(', ') || '-'}${n.much ? ` (${n.much})` : ''}`); if (n.say) console.log(`  "${n.say}"`); if (n.reply) console.log(`  answered: ${n.reply}`);
      const f = films.get(n.id); if (!f) { if (args[1]) console.log('  no film'); for (const p of n.parts) console.log(`  ${p}: ${JSON.stringify(n.angles?.[p])}`); continue; }
      for (const [p, q] of Object.entries(compare(n, f))) for (const k in q.now) console.log(`  ${p}.${k}`.padEnd(30), `then ${(q.then[k] || []).join(' / ')}`.padEnd(26), `now ${q.now[k].join(' / ')}`);
    }
    console.log('\nleast / middle / most over the stretch, degrees or cm. turned: from the road, + right. frontLower: how far the leading side is lower. What each means: spikes/playgrounds/form/body.js');
  } else { console.error('usage: node tools/play/form.mjs <notes> [<films>] | new <folder> <ride> <from s> <to s> <parts> "<off>; <off>" [--say ""] [--by ""]'); process.exit(2); }
}
