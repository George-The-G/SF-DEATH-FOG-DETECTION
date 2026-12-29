/* The list of playgrounds (playgrounds.json) and what is worked out from it: which one covers a file, the table in docs/PLAYGROUNDS.md, and the files a page of its own needs. Commands: playground.mjs. */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = fileURLToPath(new URL('../../', import.meta.url)), LIST = join(ROOT, 'tools/play/playgrounds.json'), DOC = join(ROOT, 'docs/PLAYGROUNDS.md');
const SITE = 'site/v3/', slash = (p) => p.replaceAll('\\', '/');
export const playgrounds = () => JSON.parse(readFileSync(LIST, 'utf8'));

/// What is wrong with the list, in words. Empty when it is fine.
export function faults(list = playgrounds()) {
  const out = [], ids = new Set();
  for (const p of list) {
    const say = (t) => out.push(`${p.id || p.name}: ${t}`), { run, page, files = [] } = p.build || {};
    if (!/^[a-z][a-z0-9-]*$/.test(p.id || '')) say('id must be small letters, digits and dashes'); if (ids.has(p.id)) say('id is there twice'); ids.add(p.id);
    if (!p.name || !p.covers || !p.paths?.length) say('needs name, covers and paths'); if (!run === !page) say('build needs either run or page');
    if (p.link && !/^https:\/\/claude\.ai\/artifact\/\w+$/.test(p.link)) say('link is not the address of a page');
    if (!p.waits) for (const f of [run ? run.split(' ')[0] : page, ...files.map((f) => SITE + f)]) if (f && !existsSync(join(ROOT, f))) say(`${f} is not there`);
    if (!p.waits) for (const q of p.paths || []) if (!there(q)) say(`nothing begins with ${q}`);
  }
  return out;
}
const there = (q) => (q.endsWith('/') ? existsSync(join(ROOT, q)) : readdirSync(join(ROOT, dirname(q))).some((f) => f.startsWith(q.split('/').pop())));

/// The playgrounds that cover any of these files, with the files.
export const covering = (files, list = playgrounds()) => list.map((p) => ({ ...p, hit: files.map(slash).filter((f) => p.paths.some((q) => f.startsWith(q))) })).filter((p) => p.hit.length);

/// The table for people.
export const table = (list = playgrounds()) => ['| Playground | For | Good to know |', '| --- | --- | --- |', ...list.map((p) => `| ${p.link ? `[${p.name}](${p.link})` : p.name} (\`${p.id}\`) | ${p.covers} | ${[p.waits && `Waiting: ${p.waits}.`, p.note].filter(Boolean).join(' ')} |`)].join('\n');
const MARKS = ['<!-- playgrounds: written by tools/play/playground.mjs list -->', '<!-- /playgrounds -->'];
export function withTable(doc, list = playgrounds()) {
  const [a, b] = MARKS.map((m) => doc.indexOf(m)); if (a < 0 || b < a) throw new Error('docs/PLAYGROUNDS.md has lost the marks around its table'); return `${doc.slice(0, a + MARKS[0].length)}\n${table(list)}\n${doc.slice(b)}`;
}

const LINKS = { js: /(?:from\s*|import\s*\(?\s*)['"](\.[^'"]+)['"]/g, css: /url\(\s*['"]?([^'")]+)['"]?\s*\)/g, html: /<(?:script|link)\b[^>]*?\b(?:src|href)=["']([^"']+)["']/g };
/// A page of its own and everything it loads: Map of served path -> { from: file, text? }. text where paths into the site had to be changed. The page becomes index.html; the site's files keep their paths, the page's own lie beside it.
export function collect({ page, files = [] }, root = ROOT) {
  const out = new Map(), site = join(root, SITE), home = dirname(join(root, page)), inSite = (f) => !relative(site, f).startsWith('..');
  const served = (f) => (f === join(root, page) ? 'index.html' : slash(relative(inSite(f) ? site : home, f)));
  (function take(f, by) {
    const as = served(f); if (as.startsWith('..')) throw new Error(`${by} loads ${f}, which is neither in the site nor beside the page`);
    if (out.has(as)) { if (out.get(as).from !== f) throw new Error(`two files want to be ${as}: ${f} and ${out.get(as).from}`); return; }
    if (!existsSync(f)) throw new Error(`${by} loads ${f}, which is not there`);
    const kind = f.split('.').pop(), item = { from: f }; out.set(as, item); if (!LINKS[kind]) return;
    const text = readFileSync(f, 'utf8'), links = [...text.matchAll(LINKS[kind]), ...(kind === 'html' ? text.matchAll(LINKS.js) : [])].map((m) => m[1]);
    for (const l of links) if (!/^(\w+:|\/\/|#|\/)/.test(l)) take(join(dirname(f), l.split(/[?#]/)[0]), slash(relative(root, f)));
    if (!inSite(f)) item.text = text.replaceAll(/(?:\.\.\/)+site\/v3\//g, as.includes('/') ? '../'.repeat(as.split('/').length - 1) : './');
  })(join(root, page), 'the list');
  for (const f of files) out.set(f, { from: join(site, f) });
  return out;
}
