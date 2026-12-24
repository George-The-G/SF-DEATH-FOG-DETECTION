/* The research journal's playground entries (docs/journal/<topic>/<id>.md): the one place a variant's plain-words text lives.
     readJournal('fog' | 'city') -> { id: { name, where, status, how, good, bad, score, looks, decision } }
     node tools/play/journal.mjs     checks every entry
   For playground builds only: nothing on the live or beta page reads this, so a broken entry cannot stop an update. */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../docs/journal/', import.meta.url));
const FIELDS = ['id', 'name', 'where', 'status', 'how', 'good', 'bad', 'score', 'looks', 'decision'], STATUS = ['keep', 'drop', 'open', 'waiting'];

export function readJournal(topic) {
  const out = {};
  for (const file of readdirSync(join(ROOT, topic)).filter((f) => f.endsWith('.md')).sort()) {
    const block = readFileSync(join(ROOT, topic, file), 'utf8').match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n/);
    if (!block) continue; // an experiment that is not a playground variant
    const e = {};
    for (const line of block[1].split(/\r?\n/)) { const m = line.match(/^([a-z]+): +(.+)$/); if (!m) throw new Error(`${topic}/${file}: not "key: value": ${line}`); e[m[1]] = m[2].trim(); }
    const lacks = FIELDS.filter((k) => !e[k]);
    if (lacks.length) throw new Error(`${topic}/${file}: missing ${lacks.join(', ')}`);
    if (file !== `${e.id}.md`) throw new Error(`${topic}/${file}: the file must be named after the id "${e.id}"`);
    if (!STATUS.includes(e.status)) throw new Error(`${topic}/${file}: status is one of ${STATUS.join(', ')}`);
    const { id, ...rest } = e; out[id] = rest;
  }
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) for (const t of ['fog', 'city']) console.log(t, Object.keys(readJournal(t)).join(' '));
