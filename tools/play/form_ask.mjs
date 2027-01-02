/* A question to George about the skater's form: the same ride by two to four versions of him, side by side on the form check page, and he picks one. The page needs no new build: every version is ridden here with its own code, and the page plays back his joints.
     node tools/play/form.mjs ask <folder> --ask "Which shoulders look right in a carve?" --parts shoulders --by "<title of your thread>"
          --take "Before=beta" --take "Squarer=." [--take ...]
          [--ride carves] [--from 3.5 --to 8]            without from and to: the five seconds in which the versions differ most
          [--note <id> --notes <file> --films <file>]    ride, stretch and parts of a note of his instead: this is how a note is answered
          [--show]                                        a finished before and after, nothing to pick
     A take is "Name=where", and where is beta, a branch or commit, or . for this checkout as it stands; behind it, if needed, " + <file>.patch" and " @ pose.STYLE.square=0.5" (a number of the code, named as `tune` in animations/comparisons.js names it, for a version in between).
     It prints how the versions differ and the files to send with one db_write_files call. */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, posix, resolve } from 'node:path';
import { ROOT, TRUNK, before } from './pages.mjs';
import { HZ, RIDES, rideOf, packed, joints } from '../../spikes/playgrounds/form/ride.js';
import { PARTS, TELL, measure } from '../../spikes/playgrounds/form/body.js';

const RIDE = 'spikes/playgrounds/form/ride.js', GAME = 'site/v3/game/', LONGEST = 9;

/// "Name=where + file.patch @ file.TABLE.key=1" in its pieces.
export function readTake(text) {
  const m = /^\s*([^=]+?)\s*=\s*(.+)$/.exec(text); if (!m) throw new Error(`a take is "Name=branch" or "Name=.": ${text}`); const [rest, ...sets] = m[2].split(' @ '), [where, ...patches] = rest.split(' + ').map((q) => q.trim());
  return { name: m[1], where, patches, sets: sets.map((q) => { const s = /^(\w+)\.(\w+)\.([\w.]+)=(-?[\d.]+|true|false)$/.exec(q.trim()); if (!s) throw new Error(`not a setting: ${q}`); return { file: s[1], name: s[2], path: s[3].split('.'), value: JSON.parse(s[4]) }; }) };
}
/// The skater of a version, with this checkout's rides and street: a folder with only the files a ride needs.
function collect(take, dir) {
  const old = take.where === '.' ? null : [...before('game/skater/player2.js', take.where === 'beta' ? TRUNK : take.where).files.values()][0].replaceAll('\\', '/').split(`/${GAME}`)[0];
  const had = new Set(), fetch = (f) => { if (had.has(f)) return; had.add(f); const to = join(dir, f); mkdirSync(dirname(to), { recursive: true }); writeFileSync(to, readFileSync(join(old && f.startsWith(GAME) ? old : ROOT, f))); };
  const follow = () => { const todo = [RIDE], seen = new Set(); while (todo.length) { const f = todo.pop(); if (seen.has(f)) continue; seen.add(f); fetch(f); for (const [, q] of readFileSync(join(dir, f), 'utf8').matchAll(/(?:from|import)\s*\(?\s*['"](\.[^'"]+)['"]/g)) todo.push(posix.join(posix.dirname(f), q)); } return seen; };
  writeFileSync(join(dir, 'package.json'), '{"type":"module"}'); let used = follow();
  for (const p of take.patches) { const file = resolve(p); for (const line of execFileSync('git', ['apply', '--numstat', file], { cwd: dir, encoding: 'utf8' }).split('\n')) { const f = line.split('\t')[2]; if (f?.startsWith(GAME)) try { fetch(f); } catch { /* new in the patch */ } } execFileSync('git', ['apply', `--include=${GAME}*`, file], { cwd: dir, env: { ...process.env, GIT_CEILING_DIRECTORIES: dirname(dir) } }); used = follow(); }
  return take.sets.map((q) => { const f = [...used].filter((u) => u.startsWith(GAME) && u.endsWith(`/${q.file}.js`)); if (f.length !== 1) throw new Error(`"${take.name}": ${f.length ? 'more than one' : 'no'} ${q.file}.js in his code`); return { ...q, file: f[0] }; });
}
/// Its film of a ride: every tick as he was drawn.
export function shootTake(take, ride) {
  const dir = mkdtempSync(join(tmpdir(), 'form-take-')); try {
    const sets = collect(take, dir); writeFileSync(join(dir, 'ride.json'), JSON.stringify(ride));
    const code = `import { readFileSync, writeFileSync } from 'node:fs';${sets.map((s, i) => `import { ${s.name} as s${i} } from './${s.file}';{ let o = s${i}; for (const k of ${JSON.stringify(s.path.slice(0, -1))}) o = o[k]; const k = ${JSON.stringify(s.path.at(-1))}; if (!(k in o)) throw new Error('no such setting: ' + k); o[k] = ${s.value}; }`).join('\n')}
const { shoot } = await import('./${RIDE}'), F = shoot(JSON.parse(readFileSync('ride.json', 'utf8'))).frames; writeFileSync('film.bin', Buffer.concat(F.map((f) => Buffer.from(f.buffer, f.byteOffset, f.byteLength)))); writeFileSync('film.json', JSON.stringify([F.length, F[0].length]));`;
    writeFileSync(join(dir, 'shoot.mjs'), code); try { execFileSync(process.execPath, ['shoot.mjs'], { cwd: dir, stdio: ['ignore', 'pipe', 'pipe'] }); } catch (e) { throw new Error(`"${take.name}" does not ride: ${/^\w*Error.*$/m.exec(String(e.stderr))?.[0] || e.message}`); }
    const [n, long] = JSON.parse(readFileSync(join(dir, 'film.json'), 'utf8')), b = readFileSync(join(dir, 'film.bin')), all = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); return Array.from({ length: n }, (_, i) => all.slice(i * long, (i + 1) * long));
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
/// How far two ticks' joints are apart at the worst joint, cm.
const apart = (a, b) => { const p = joints(a), q = joints(b); let m = 0; for (let i = 0; i < p.length; i += 3) m = Math.max(m, Math.hypot(p[i] - q[i], p[i + 1] - q[i + 1], p[i + 2] - q[i + 2])); return m * 100; };
/// The ticks to show: those asked for, or the five seconds in which the versions differ most; at: where they differ most in there.
export function window5(films, from, to, wide = 5 * HZ) {
  const n = Math.min(...films.map((f) => f.length)), d = Array.from({ length: n }, (_, t) => { let m = 0; for (let i = 0; i < films.length; i++) for (let k = i + 1; k < films.length; k++) m = Math.max(m, apart(films[i][t], films[k][t])); return m; });
  if (from == null) { const w = Math.min(wide, n - 1); let sum = 0, best = -1; from = 0; for (let t = 0; t < n; t++) { sum += d[t]; if (t > w) sum -= d[t - w - 1]; if (t >= w && sum > best + 1e-9) { best = sum; from = t - w; } } to = from + w; }
  from = Math.max(0, Math.min(n - 2, from)); to = Math.max(from + 1, Math.min(n - 1, to, from + LONGEST * HZ)); let at = from; for (let t = from; t <= to; t++) if (d[t] > d[at]) at = t; return { from, to, at, most: d[at] };
}
/// The documents: ask, and one film a take. films: from shootTake, in the order of the takes.
export function makeAsk({ ask, by, ride, parts, takes, films, from, to, note = null, show = false }) {
  const w = window5(films, from, to), { points, size, ...rest } = ride, all = films.map((f) => f.slice(w.from, w.to + 1).map(measure)); let tell = '', most = 0; // the number of these parts that tells the versions apart best, anywhere in the stretch
  for (const p of parts) for (const k in TELL[p] || {}) for (let t = 0; t < all[0].length; t++) { const v = all.map((m) => m[t][p][k]), d = Math.max(...v) - Math.min(...v), e = TELL[p][k][1] === '°' ? Math.min(d, 360 - d) : d; if (e > most) { most = e; tell = `${p}.${k}`; } }
  return { most: w.most, at: w.at, ask: { v: 1, made: new Date().toISOString(), ask, by, ride: rest, parts, from: w.from, to: w.to, at: w.at, takes, tell, ...(note ? { note } : {}), state: show ? 'shown' : 'open', pick: '', say: '' }, films: films.map((f, i) => ({ v: 1, name: takes[i], kept: packed(f, w.from, w.to), ...(i ? {} : { size, points: points.join(';') }) })) };
}
/// Lines for the agent: every number of the parts, least to most in the stretch and the most it changes in one tick, for each version.
export function report({ ask, most }, films) {
  const out = [`${ask.ride.name}, ${(ask.from / HZ).toFixed(2)} to ${(ask.to / HZ).toFixed(2)} s, most apart at ${(ask.at / HZ).toFixed(2)} s: ${most.toFixed(1)} cm at the worst joint`], all = films.map((f) => f.slice(ask.from, ask.to + 1).map(measure));
  for (const p of ask.parts) for (const k in TELL[p] || {}) out.push(`${p}.${k}`.padEnd(26) + ask.takes.map((name, i) => { const v = all[i].map((m) => m[p][k]); let jump = 0; for (let t = 1; t < v.length; t++) { const d = Math.abs(v[t] - v[t - 1]); jump = Math.max(jump, TELL[p][k][1] === '°' ? Math.min(d, 360 - d) : d); } return `${name}: ${Math.min(...v)} to ${Math.max(...v)}, ${jump} a tick`.padEnd(36); }).join(''));
  if (most < 1) out.push('THE VERSIONS LOOK THE SAME HERE: another ride or stretch, or the change is not in that version.'); return out.join('\n');
}

/// The command. documents, rideFrom: from form.mjs.
export function runAsk(args, { documents, rideFrom }) {
  const one = (k) => { const i = args.indexOf(`--${k}`); return i < 0 ? undefined : args.splice(i, 2)[1]; }, many = (k) => { const l = []; for (let v; (v = one(k)) !== undefined;) l.push(v); return l; };
  const at0 = args.indexOf('--show'), show = at0 >= 0; if (show) args.splice(at0, 1); const ask = one('ask'), by = one('by'), takes = many('take').map(readTake), id = one('ride') || 'carves', noteId = one('note'), read = (k) => { const f = one(k); return f ? documents(readFileSync(f, 'utf8')) : []; }, notes = read('notes'), kept = read('films'), sec = (k) => { const v = one(k); return v === undefined ? undefined : Math.round(+v * HZ); };
  let parts = (one('parts') || '').split(',').filter(Boolean), from = sec('from'), to = sec('to'), ride; const dir = args[0], fail = (t) => { console.error(t); process.exit(2); };
  if (noteId) { const n = notes.find((q) => q.id === noteId), f = kept.find((q) => q.id === noteId); if (!n || !f) fail('--note needs --notes and --films with that note in them'); if (f.ride.id === 'slice') fail('that note is on a slice of his own ride, which has no set road: pick --ride and --parts to show the change'); ride = rideFrom(f); if (!parts.length) parts = n.parts; if (from === undefined) { from = Math.max(0, n.from - HZ); to = n.to + HZ; } } else { if (!RIDES.some((r) => r.id === id)) fail(`rides: ${RIDES.map((r) => r.id).join(', ')}`); ride = rideOf(id); }
  if (!dir || !ask || !by || takes.length < 2 || takes.length > 4 || !parts.length || parts.some((p) => !PARTS[p]) || (from === undefined) !== (to === undefined) || (from !== undefined && !(to > from))) fail(`needs <folder> --ask --by --parts (${Object.keys(PARTS).join(', ')}) and two to four --take "Name=where"; --from and --to together`);
  if (new Set(takes.map((t) => t.name)).size < takes.length) fail('every take needs a name of its own'); if (existsSync(join(dir, 'ask.json'))) fail(`${dir} already holds a question`);
  let films; try { films = takes.map((t) => shootTake(t, ride)); } catch (e) { fail(e.message); } const q = makeAsk({ ask, by, ride, parts, takes: takes.map((t) => t.name), films, from, to, note: noteId, show }), key = `q${Date.now()}`, list = [['asks/' + key, 'ask.json', q.ask], ...q.films.map((f, i) => [`takes/${key}-${i}`, `take-${i}.json`, f])];
  mkdirSync(dir, { recursive: true }); for (const [, f, d] of list) writeFileSync(join(dir, f), JSON.stringify(d)); console.log(report(q, films)); const big = list.filter(([, , d]) => JSON.stringify(d).length > 250 * 1024); if (big.length) console.log('TOO LONG for a document: a shorter stretch');
  console.log(`\nSend with db_write_files, all in one call:\n${JSON.stringify({ files: list.map(([path, f]) => ({ op: 'set', path, file_path: resolve(dir, f) })) })}\n${show ? 'Then tell him in your thread, with the link.' : 'Then ask him with a decision card whose options have the same names: a pick on the page wakes nobody.'}`);
}
