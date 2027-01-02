/* George's notes on the skater's form (playground "form", docs/PLAYGROUNDS.md), for agents.
     node tools/play/form.mjs <notes> [<films>]      what he marked, and with the films the angles of each marked part when he marked it and now, on the same ride with the skater of this checkout
         notes, films: what db_list gives for the collections "notes" and "films" of the page, saved with as_file (one JSON document a line), or a folder's worth of them in one file
     A note with a pose he made by hand prints that first: at one moment, for each part he moved, what it was, what it should be, and what it is now; then how far each joint has to go.
     node tools/play/form.mjs slice <slices> <sliceparts> [<id>] [--at <s>] [--every <s>]
         the seconds he cut out of his own rides: what the game read, what he says he meant, what happened, and every 0.5 s (or at one moment) what he was asked, his hands, balance, wind-up and muscles. Without an id a list. A file straight from the game works too: form.mjs slice <file>
     Notes on a slice are not ridden again: there is no set road under them. They show what was marked; `again` in the file holds the state he started in and what he was told, to ride on from in a tool.
     node tools/play/form.mjs ask <folder> ...      ask him which of two to four versions looks right, side by side: form_ask.mjs
     node tools/play/form.mjs new <folder> <ride> <from s> <to s> <parts> <what is off> [--say "..."] [--by "..."]
         writes note.json and film.json, to put a note there yourself with db_write_files: notes/<id> and films/<id>, the same id. --say is quoted from him or is yours: say so in --by
   To answer a note: db_write, op update, notes/<id>, { reply: "one or two plain sentences", state: "changed" }, after a page built from the changed skater is up. */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { J } from '../../site/v3/game/render/rig.js';
import { HZ, RIDES, rideOf, shoot, packed, unpacked, filmAt, joints, get } from '../../spikes/playgrounds/form/ride.js';
import { filmOfSlice, seen, about, MOVES, SIDES } from '../../spikes/playgrounds/form/slice.js';
import { PARTS, TELL, over, measure } from '../../spikes/playgrounds/form/body.js';

/// The documents in a saved answer of db_list: lines of JSON with id and data, whatever stands around them.
export function documents(text) { const out = []; for (const line of text.split('\n')) { const t = line.trim(); if (!t.startsWith('{')) continue; try { const d = JSON.parse(t); if (d.id && d.data) out.push({ id: d.id, ...d.data }); else if (Array.isArray(d.docs)) for (const q of d.docs) if (q.data) out.push({ id: q.id, ...q.data }); } catch { /* not a document */ } } return out; }
/// Is it a few seconds of a ride of his own? Those have no set road to be ridden again on.
export const isSlice = (film) => film.ride?.id === 'slice';
/// The slices of his rides, from the saved answers of db_list for slices and sliceparts: the file of each put together again.
export function slicesOf(list, parts) { const t = new Map(parts.map((p) => [p.id, p.t])); return list.map((s) => ({ ...s, text: Array.from({ length: s.pieces }, (_, i) => t.get(`${s.id}-${i}`) ?? '').join('') })); }
/// A slice in words: a line for what he meant, then the moments asked for (seconds).
export function told(film, meant, at) { const a = about(film), m = meant && `${SIDES[meant.side]}, ${MOVES[meant.kind]?.toLowerCase()}`; return [`the game read: ${a.asked}. He says he meant: ${m || 'not said'}`, `he ${a.happened}`, ...at.map((t) => `${t.toFixed(2)} s  ${seen(film, t * HZ).map(([name, l]) => `${name}: ${l.map(([k, v]) => `${k} ${v}`.trim().toLowerCase()).join(', ')}`).join('\n        ')}`)]; }
/// A film's ride with its thumb as points again.
export const rideFrom = (film) => ({ ...film.ride, points: film.ride.points.split(';').map((p) => p.split(',').map(Number)) });
/// The angles of a note's parts, [least, middle, most], when it was marked and now.
export function compare(note, film) { const then = unpacked(film.kept), now = isSlice(film) ? then.frames : shoot(rideFrom(film)).frames.slice(note.from, note.to + 1); return Object.fromEntries(note.parts.filter((p) => PARTS[p]).map((p) => [p, { then: then ? over(then.frames)[p] : note.angles?.[p] || {}, now: now.length ? over(now)[p] : {} }])); }
/// The pose he made by hand: at, the parts he moved (hand) and those that went along, each number [was, should be, now], and how far each joint has to go from then, cm: down the road, up, right. Null without one.
export function wish(note, film) {
  const w = note.want; if (!w) return null; const then = film && unpacked(film.kept), f = film && !isSlice(film) && shoot(rideFrom(film)).frames[w.at], now = f && measure(f), out = { at: w.at, hand: w.hand, parts: {}, joints: {} };
  for (const p in w.parts) { out.parts[p] = {}; for (const k in w.parts[p]) if (TELL[p]?.[k]) out.parts[p][k] = [...w.parts[p][k], now ? now[p][k] : null]; }
  if (then) { const was = filmAt(then, w.at), j = joints(was), a = get(was, 'yaw'), c = Math.cos(a), s = Math.sin(a); for (const n in J) { const d = [0, 1, 2].map((i) => w.j[J[n] * 3 + i] / 10 - j[J[n] * 3 + i] * 100), v = [d[0] * c - d[2] * s, d[1], d[0] * s + d[2] * c].map(Math.round); if (Math.hypot(...v) >= 2) out.joints[n] = v; } }
  return out;
}
/// A note as the page writes it.
export function make(id, from, to, parts, off, { say = '', by = 'Claude' } = {}) {
  const ride = rideOf(id), { points, size, ...rest } = ride, film = shoot(ride), end = Math.min(film.frames.length - 1, to), angles = over(film.frames.slice(from, end + 1));
  return { note: { v: 1, made: new Date().toISOString(), by, ride: rest, parts, off, much: '', say, from, to: end, at: Math.round((from + end) / 2), view: [3.14, 0.12], angles: Object.fromEntries(Object.entries(angles).filter(([p]) => parts.includes(p) || p === 'board')), state: 'open', reply: '' }, film: { v: 1, ride: { ...rest, size, points: points.join(';') }, kept: packed(film.frames, from, end) } };
}

const args = process.argv.slice(2);
if (import.meta.url === new URL(`file://${process.argv[1]}`).href || process.argv[1]?.endsWith('form.mjs')) {
  const opt = (k) => { const i = args.indexOf(`--${k}`); return i < 0 ? undefined : args.splice(i, 2)[1]; };
  if (args[0] === 'ask') (await import('./form_ask.mjs')).runAsk(args.slice(1), { documents, rideFrom });
  else if (args[0] === 'slice') {
    const at = opt('at'), every = +(opt('every') || 0.5), one = args[1] && readFileSync(args[1], 'utf8'); let file = null; try { file = filmOfSlice(JSON.parse(one)); } catch { /* an answer of db_list */ }
    const print = (film, meant) => console.log(told(film, meant, at !== undefined ? [+at] : Array.from({ length: Math.floor(film.ride.seconds / every) + 1 }, (_, i) => i * every)).join('\n'));
    if (file) print(file, null); else { const all = slicesOf(documents(one || ''), args[2] ? documents(readFileSync(args[2], 'utf8')) : []), q = all.find((s) => s.id === args[3]); if (q) print(filmOfSlice(JSON.parse(q.text)), q.meant); else for (const s of all) console.log(`${s.id}  ${s.place || ''}, ${s.made}, ${s.seconds} s\n  read: ${s.read.side}, ${s.read.kind}. Meant: ${s.meant ? `${s.meant.side}, ${s.meant.kind}` : 'not said'}\n  he ${s.happened}`); }
  } else if (args[0] === 'new') {
    const say = opt('say'), by = opt('by'), [, dir, id, a, b, parts = '', off = ''] = args, list = parts.split(',').filter(Boolean), bad = list.filter((p) => !PARTS[p]);
    if (!RIDES.some((r) => r.id === id) || !(+b > +a) || !list.length || bad.length) { console.error(`rides: ${RIDES.map((r) => r.id).join(', ')}. parts: ${Object.keys(PARTS).join(', ')}`); process.exit(2); }
    const q = make(id, Math.round(a * HZ), Math.round(b * HZ), list, off.split(';').map((s) => s.trim()).filter(Boolean), { say, by }); mkdirSync(dir, { recursive: true }); writeFileSync(join(dir, 'note.json'), JSON.stringify(q.note)); writeFileSync(join(dir, 'film.json'), JSON.stringify(q.film)); console.log(JSON.stringify(q.note, null, 1));
  } else if (args[0]) {
    const notes = documents(readFileSync(args[0], 'utf8')), films = args[1] ? new Map(documents(readFileSync(args[1], 'utf8')).map((f) => [f.id, f])) : new Map(); if (!notes.length) console.log('No notes in there.');
    for (const n of notes) {
      console.log(`\n${n.id}  ${n.state}${n.again ? `, still off ${n.again} times` : ''}  ${n.by}, ${n.made}${n.take ? `\n  on "${n.take.name}" of question ${n.take.ask}` : ''}\n  ${n.ride.name}, ${(n.from / HZ).toFixed(1)} to ${(n.to / HZ).toFixed(1)} s: ${n.parts.join(', ')}: ${n.off.join(', ') || '-'}${n.much ? ` (${n.much})` : ''}`); if (n.say) console.log(`  "${n.say}"`); if (n.reply) console.log(`  answered: ${n.reply}`);
      const f = films.get(n.id), w = wish(n, f); if (n.per) for (const p in n.per) console.log(`  ${p === 'all' ? 'all of him' : p}: ${n.per[p].join(', ')}`);
      if (w) { console.log(`  SHOULD BE, at ${(w.at / HZ).toFixed(2)} s (tick ${w.at}). He moved: ${w.hand.join(', ')}`); for (const p of [...w.hand, ...Object.keys(w.parts).filter((q) => !w.hand.includes(q))]) for (const k in w.parts[p] || {}) { const [a, b, c] = w.parts[p][k]; console.log(`  ${w.hand.includes(p) ? '*' : ' '} ${p}.${k}`.padEnd(30), `was ${a}`.padEnd(10), `should be ${b}`.padEnd(16), c === null ? '' : `now ${c}`); } if (Object.keys(w.joints).length) console.log(`  joints, cm down the road / up / right: ${Object.entries(w.joints).map(([k, v]) => `${k} ${v.join('/')}`).join(', ')}`); console.log('  * moved by hand, the others went along'); }
      if (!f) { if (args[1]) console.log('  no film'); for (const p of n.parts) console.log(`  ${p}: ${JSON.stringify(n.angles?.[p])}`); continue; }
      for (const [p, q] of Object.entries(compare(n, f))) for (const k in q.now) console.log(`  ${p}.${k}`.padEnd(30), `then ${(q.then[k] || []).join(' / ')}`.padEnd(26), `now ${q.now[k].join(' / ')}`);
    }
    console.log('\nleast / middle / most over the stretch, degrees or cm. turned: from the road, + right. frontLower: how far the leading side is lower. What each means: spikes/playgrounds/form/body.js');
  } else { console.error('usage: node tools/play/form.mjs <notes> [<films>] | slice <slices> <sliceparts> [<id>] [--at <s>] | ask <folder> ... | new <folder> <ride> <from s> <to s> <parts> "<off>; <off>" [--say ""] [--by ""]'); process.exit(2); }
}
