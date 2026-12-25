/* The research journal's playground entries (docs/journal/fog|city/<id>.md): the one place a variant's plain-words text lives.
     readJournal('clouds' | 'world') -> { id: { name, where, status, how, good, bad, score, looks, decision, date?, picture?, file } }
     node tools/play/journal.mjs     checks every entry and writes site/v3/play/notes.json, which is committed and which the playground reads
   A broken entry may stop a playground build, never the app: without notes.json the panel shows the registry's names. */
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
export const NOTES = join(ROOT, 'site/v3/play/notes.json');
const FOLDERS = { clouds: 'fog', world: 'city', animation: 'animation' }; // the playground's name (?play=) -> the journal's folder
const NEEDED = ['id', 'name', 'where', 'status', 'how', 'good', 'bad', 'score', 'looks', 'decision'], MAY = ['date', 'picture'], STATUS = ['keep', 'drop', 'open', 'waiting'];

export function readJournal(ground) {
  const dir = `docs/journal/${FOLDERS[ground]}`, out = {};
  for (const name of readdirSync(join(ROOT, dir)).filter((f) => f.endsWith('.md')).sort()) {
    const file = `${dir}/${name}`, block = readFileSync(join(ROOT, file), 'utf8').match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n/);
    if (!block) continue; // an experiment that is not a playground variant
    const e = {};
    for (const line of block[1].split(/\r?\n/)) { const m = line.match(/^([a-z]+): +(.+)$/); if (!m || !NEEDED.concat(MAY).includes(m[1])) throw new Error(`${file}: not a known "key: value": ${line}`); e[m[1]] = m[2].trim(); }
    const lacks = NEEDED.filter((k) => !e[k]);
    if (lacks.length) throw new Error(`${file}: missing ${lacks.join(', ')}`);
    if (name !== `${e.id}.md`) throw new Error(`${file}: the file must be named after the id "${e.id}"`);
    if (!STATUS.includes(e.status)) throw new Error(`${file}: status is one of ${STATUS.join(', ')}`);
    const { id, ...rest } = e; out[id] = { ...rest, file };
  }
  return out;
}

export const notes = () => Object.fromEntries(Object.keys(FOLDERS).map((g) => [g, readJournal(g)]));

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const all = notes(); mkdirSync(dirname(NOTES), { recursive: true }); writeFileSync(NOTES, JSON.stringify(all, null, 1) + '\n');
  for (const [g, v] of Object.entries(all)) console.log(g, Object.keys(v).join(' '));
}
