/* Everything about playgrounds, in one command. The list is playgrounds.json; guide: docs/PLAYGROUNDS.md.
     node tools/play/playground.mjs for [file ...]              which playgrounds cover what this branch changed (or these files)
     node tools/play/playground.mjs build <id> [--live <file>] [--old <commit>] [-- more]   collect its page and say what to publish. --live: a file with the answer of list_files about the page that is up (or its playground.json), so that only what changed is named. --old: where the old side of a playground with one (`old` in the list) takes its code from; beta's branch as it is now unless you say
     node tools/play/playground.mjs new <id> --name "..." --covers "..." --paths a,b   a new one that already works
     node tools/play/playground.mjs link <id> <address>         after the first publish
     node tools/play/playground.mjs list                        check the list and write the table in the guide */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { DOC, LIST, ROOT, TRUNK, before, collect, covering, faults, playgrounds, withTable } from './pages.mjs';

const PAGES = join(ROOT, 'playground_pages') /* git ignores it */, [cmd, ...args] = process.argv.slice(2), more = args.includes('--') ? args.splice(args.indexOf('--')).slice(1) : [];
const opt = (k, d = '') => { const i = args.indexOf(`--${k}`); return i < 0 ? d : args.splice(i, 2)[1]; }, stop = (t) => { console.error(t); process.exit(2); };
const git = (...a) => execFileSync('git', ['-C', ROOT, ...a], { encoding: 'utf8' }).split('\n').filter(Boolean), node = (...a) => execFileSync(process.execPath, a, { cwd: ROOT, encoding: 'utf8', maxBuffer: 1e8 });
const find = (id) => playgrounds().find((p) => p.id === id) || stop(`no playground "${id}". There are: ${playgrounds().map((p) => p.id).join(', ')}`);
const save = (list) => { const bad = faults(list); if (bad.length) stop(bad.join('\n')); writeFileSync(LIST, `[\n${list.map((p) => ` {\n${Object.entries(p).map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(',\n')}\n }`).join(',\n')}\n]\n`); writeFileSync(DOC, withTable(readFileSync(DOC, 'utf8'), list)); };
const sums = (out) => Object.fromEntries(readdirSync(out, { recursive: true }).map(String).filter((f) => f !== 'playground.json' && statSync(join(out, f)).isFile()).map((f) => f.replaceAll('\\', '/')).sort().map((f) => [f, createHash('sha256').update(readFileSync(join(out, f))).digest('hex').slice(0, 16)]));

/// What is on the page now: its playground.json, or the answer of list_files about it, saved to a file (sha256 of each file).
function upNow(text, id) {
  let j = JSON.parse(text); if (Array.isArray(j)) j = JSON.parse(j.map((x) => x.text || '').find((t) => t.includes('"files"')) || '{}'); if (j.id) return j;
  if (!Array.isArray(j.files)) stop('--live wants the playground.json of the page, or the answer of list_files about it'); return { id, files: Object.fromEntries(j.files.filter((f) => f.path !== 'playground.json').map((f) => [f.path, String(f.sha256).slice(0, 16)])) };
}

function build(id) {
  const p = find(id), live = opt('live'), past = opt('old', TRUNK), out = resolve(opt('out', join(PAGES, id))); if (p.waits) stop(`${id} can't be built yet: ${p.waits}`);
  if (p.build.needs && !more.length) stop(`${id} needs to know what to show: build ${id} -- ${p.build.needs}`);
  if (existsSync(out) && readdirSync(out).length && !existsSync(join(out, 'playground.json'))) stop(`${out} is not empty and is not an earlier build`);
  const was = live ? upNow(readFileSync(live, 'utf8'), id) : null; if (was && was.id !== id) stop(`${live} is of the playground "${was.id}"`); // before the folder is emptied: it may be in there
  rmSync(out, { recursive: true, force: true });
  if (p.build.page) {
    for (const [as, { from, text }] of collect(p.build)) { const to = join(out, as); mkdirSync(dirname(to), { recursive: true }); if (text === undefined) cpSync(from, to); else writeFileSync(to, text); }
    if (p.build.old) { const o = before(p.build.old, past); for (const [as, from] of o.files) { const to = join(out, 'old', as); mkdirSync(dirname(to), { recursive: true }); cpSync(from, to); } writeFileSync(join(out, 'old/what.json'), JSON.stringify({ commit: o.commit, date: o.date })); }
  } else {
    const weather = join(PAGES, 'weather'); if (p.build.run.includes('{weather}') && !existsSync(join(weather, 'status.json'))) node('tools/play/snapshot.mjs', weather);
    node(...p.build.run.split(' ').map((w) => w.replace('{out}', out).replace('{weather}', weather)), ...more);
  }
  const files = sums(out), stamp = createHash('sha256').update(JSON.stringify(files)).digest('hex').slice(0, 8);
  for (const f of Object.keys(files).filter((f) => !f.includes('/') && f.endsWith('.js'))) { const t = readFileSync(join(out, f), 'utf8'); if (t.includes("const BUILD = 'dev'")) { writeFileSync(join(out, f), t.replace("const BUILD = 'dev'", `const BUILD = '${stamp}'`)); files[f] = createHash('sha256').update(readFileSync(join(out, f))).digest('hex').slice(0, 16); } } // which build an attempt was ridden on
  writeFileSync(join(out, 'playground.json'), JSON.stringify({ id, commit: git('rev-parse', '--short', 'HEAD')[0], files }));
  const send = Object.keys(files).filter((f) => !was || was.files[f] !== files[f]), gone = was ? Object.keys(was.files).filter((f) => !(f in files)) : [], bytes = Object.keys(files).reduce((n, f) => n + statSync(join(out, f)).size, 0);
  console.log(JSON.stringify({ playground: p.name, link: p.link || `none yet: publish it as a new page, then run: link ${id} <address>`, ...(p.note ? { note: p.note } : {}), folder: out, all: Object.keys(files).length, megabytes: +(bytes / 1e6).toFixed(1),
    how: !p.link ? 'new page' : was ? 'patch: only these files' : 'replace: all files. Cheaper: save the answer of list_files about the page and pass it as --live', files: (send.length || gone.length ? [...send, 'playground.json'] : []).map((f) => ({ as: f, path: join(out, f) })), remove: gone }));
}

function create(id) {
  const name = opt('name'), covers = opt('covers'), paths = opt('paths').split(',').filter(Boolean), dir = `spikes/playgrounds/${id}`, list = playgrounds();
  if (!/^[a-z][a-z0-9-]*$/.test(id || '') || !name || !covers || !paths.length) stop('usage: new <id> --name "..." --covers "..." --paths site/v3/...,site/v3/...'); if (existsSync(join(ROOT, dir)) || list.some((p) => p.id === id)) stop(`${id} is there already`);
  const next = [...list, { id, name, link: '', covers, paths, build: { page: `${dir}/index.html` } }]; mkdirSync(join(ROOT, dir), { recursive: true });
  const esc = (t) => t.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');
  for (const f of ['index.html', 'page.js']) writeFileSync(join(ROOT, dir, f), readFileSync(join(ROOT, 'spikes/playgrounds/template', f), 'utf8').replaceAll('{{name}}', () => (f.endsWith('.js') ? JSON.stringify(name).slice(1, -1).replaceAll("'", "\\'") : esc(name))).replaceAll('{{covers}}', () => esc(covers)));
  save(next); console.log(`${dir}/page.js is a working playground with two made-up variants. Put yours in, look at it with: python tools/preview.py --serve --root . and open /${dir}/index.html there (or build ${id}), then publish and run: link ${id} <address>`);
}

if (cmd === 'for') {
  if (!args.length) try { git('rev-parse', '-q', '--verify', TRUNK); } catch (e) { try { git('fetch', '-q', 'origin', `+refs/heads/${TRUNK.slice(7)}:refs/remotes/${TRUNK}`); } catch (e2) { stop(`${TRUNK} is not here and could not be fetched: name the files instead, for <file ...>`); } }
  const files = args.length ? args : [...new Set([...git('diff', '--name-only', `${git('merge-base', TRUNK, 'HEAD')[0]}`), ...git('ls-files', '--others', '--exclude-standard')])], hits = covering(files);
  if (!hits.length) console.log('No playground covers these changes: straight to beta after the review.');
  else { for (const p of hits) console.log(`${p.name} (${p.id}): ${p.hit.slice(0, 4).join(', ')}${p.hit.length > 4 ? ` and ${p.hit.length - 4} more` : ''}\n  ${p.link || 'no page yet'}`); console.log('A big change (it alters how the feature looks, feels or works)? Ask George once: "Preview it in the playground, or straight to beta?" Small changes and fixes: straight to beta after the review.'); }
} else if (cmd === 'build' && args[0]) build(args[0]);
else if (cmd === 'new') create(args[0]);
else if (cmd === 'link' && args[1]) { find(args[0]); save(playgrounds().map((p) => (p.id === args[0] ? { ...p, link: args[1] } : p))); console.log('noted'); }
else if (cmd === 'list') { const list = playgrounds(), bad = faults(list); if (bad.length) stop(bad.join('\n')); writeFileSync(DOC, withTable(readFileSync(DOC, 'utf8'), list)); for (const p of list) console.log(`${p.id.padEnd(12)} ${p.name.padEnd(38)} ${p.link || 'no page yet'}`); }
else stop(readFileSync(new URL(import.meta.url), 'utf8').split('*/')[0].slice(3));
