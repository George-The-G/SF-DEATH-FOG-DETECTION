/* Spike: which files the laser city of the game is made of. The city's own set is site/v3/city/laser_files.js; a named variant, for trying things side by side, is
   site/v3/lasercity/try/<name>.json with its files beside it (not in git). Both are read by site/v3/city/laser.js: ?beta=1&city=<name> shows a variant.
     node spikes/pointcloud/variant.mjs --adopt <name>      make a variant the city's own set; only one that covers the whole city, because rare mistakes show nowhere else
     node spikes/pointcloud/variant.mjs --ship <name>       put a variant's files in git beside the city's own (site/v3/city/sets.js), for beta: then city/cities.js can name it */
import { readFileSync, writeFileSync, mkdirSync, readdirSync, unlinkSync, statSync, existsSync, copyFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { SETS } from '../../site/v3/city/sets.js';
import { realFiles } from '../../site/v3/city/real.js';

const site = new URL('../../site/v3/', import.meta.url), own = new URL('lasercity/', site), tries = new URL('lasercity/try/', site), KINDS = ['city', 'trees', 'roads', 'wires', 'ground'], NAME = /^[a-z0-9-]{1,40}$/;
const key = (kind) => (kind === 'city' ? '' : `${kind.toUpperCase()}`), isFile = (f) => /^(city|trees|roads|wires|ground)\.[0-9a-f]+\.bin$/.test(f);
const sets = () => (existsSync(tries) ? readdirSync(tries).filter((f) => f.endsWith('.json') && f !== 'index.json').map((f) => [new URL(f, tries), JSON.parse(readFileSync(new URL(f, tries)))]) : []);

/** kind -> [path, bytes], as laser_files.js and the variants name them */
const named = (files) => Object.fromEntries(KINDS.flatMap((k) => [[key(k) || 'FILE', files[k][0]], [key(k) ? `${key(k)}_BYTES` : 'BYTES', files[k][1]]]));
/// Files of variants that no variant names any more. And the list of variants for the playground, the newest first.
function sweep() { if (existsSync(tries)) writeFileSync(new URL('index.json', tries), JSON.stringify(sets().sort(([a], [b]) => statSync(b).mtimeMs - statSync(a).mtimeMs).map(([u]) => u.pathname.split('/').pop().slice(0, -5)))); const used = new Set(sets().flatMap(([, s]) => KINDS.map((k) => s[key(k) || 'FILE']))); if (existsSync(tries)) for (const f of readdirSync(tries)) if (isFile(f) && !used.has(`lasercity/try/${f}`)) unlinkSync(new URL(f, tries)); }

function writeOwn(files) { // files: kind -> [path, bytes]; they are in place already
  const keep = new Set([...KINDS.map((k) => files[k][0]), ...Object.values(SETS).flatMap(Object.values)]), gone = readdirSync(own).filter((f) => isFile(f) && !keep.has(`lasercity/${f}`));
  for (const [at, s] of sets()) { let moved = false; for (const k of Object.keys(s)) for (const f of gone) if (s[k] === `lasercity/${f}`) { copyFileSync(new URL(f, own), new URL(f, tries)); s[k] = `lasercity/try/${f}`; moved = true; } if (moved) writeFileSync(at, JSON.stringify(s)); } // a variant shares what it did not change
  for (const f of gone) unlinkSync(new URL(f, own));
  const n = named(files), q = (v) => (typeof v === 'string' ? `'${v}'` : v); writeFileSync(new URL('city/laser_files.js', site), `/* Written by spikes/pointcloud/variant.mjs. The name changes with the content, so no phone keeps an old file. BYTES: its size once unpacked. */\nexport const ${Object.entries(n).map(([k, v]) => `${k} = ${q(v)}`).join(', ')};\n`);
}

/** buffers: kind -> what the file holds unpacked. name '': the city's own set. about: goes into the variant's file, such as { squares: [refitted, all] }. */
export function press(buffers, name = '', about = {}) {
  if (name && (!NAME.test(name) || ['laser', 'today', 'index'].includes(name))) throw new Error(`a variant is named with small letters, digits and dashes: ${name}`); mkdirSync(name ? tries : own, { recursive: true }); const files = {};
  for (const k of KINDS) {
    const f = `${k}.${createHash('sha1').update(buffers[k]).digest('hex').slice(0, 10)}.bin`, same = name && existsSync(new URL(f, own)), at = name && !same ? tries : own; files[k] = [`lasercity/${at === tries ? 'try/' : ''}${f}`, buffers[k].length];
    if (same) { console.log(files[k][0], 'as in the city today'); continue; } const z = gzipSync(buffers[k], { level: 9 }); if (k === 'city') about.mb = +(z.length / 1e6).toFixed(2); writeFileSync(new URL(f, at), z); console.log(files[k][0], (z.length / 1e6).toFixed(2), 'MB');
  }
  if (name) writeFileSync(new URL(`${name}.json`, tries), JSON.stringify({ ...named(files), ...about })); else { writeOwn(files); if (about.city) writeFileSync(new URL('about.json', own), JSON.stringify(about)); } sweep();
}

export function adopt(name) {
  const at = new URL(`${name}.json`, tries); if (!NAME.test(name) || !existsSync(at)) throw new Error(`no such variant: ${name}`); const s = JSON.parse(readFileSync(at)), [some, all] = s.squares || [0, 1]; if (some < all) throw new Error(`${name} refitted ${some} of ${all} squares. Fit the whole city first: blocked streets and false buildings are rare, and show only there.`);
  const files = Object.fromEntries(KINDS.map((k) => { const p = s[key(k) || 'FILE'], f = p.split('/').pop(); if (p.includes('/try/')) copyFileSync(new URL(p, site), new URL(f, own)); return [k, [`lasercity/${f}`, s[key(k) ? `${key(k)}_BYTES` : 'BYTES']]]; })), { changed, within, over, ...about } = Object.fromEntries(Object.entries(s).filter(([k]) => !/^[A-Z_]+$/.test(k))); unlinkSync(at); writeOwn(files); writeFileSync(new URL('about.json', own), JSON.stringify(about)); sweep(); console.log(`${name} is now the laser city's own set`);
}

/** A variant that goes on beta beside the city's own set: its files move to lasercity/, their names to city/sets.js. */
export function ship(name) {
  const at = new URL(`${name}.json`, tries); if (!NAME.test(name) || !existsSync(at)) throw new Error(`no such variant: ${name}`); const s = JSON.parse(readFileSync(at)), set = {}, was = Object.values(SETS[name] || {}), ours = readFileSync(new URL('city/laser_files.js', site), 'utf8');
  for (const [k, v] of Object.entries(s)) if (/^[A-Z_]+$/.test(k)) { set[k] = typeof v === 'string' ? v.replace('/try/', '/') : v; if (set[k] !== v) copyFileSync(new URL(v, site), new URL(set[k], site)); }
  const real = realFiles(s); for (const k of ['patch', 'photoBox']) if (real[k]) set[k] = real[k]; // the parts of city/real.js that are no files
  const all = { ...SETS, [name]: set }, used = new Set(Object.values(all).flatMap(Object.values)); for (const f of was) if (typeof f === 'string' && !used.has(f) && !ours.includes(f)) unlinkSync(new URL(f, site));
  writeFileSync(new URL('city/sets.js', site), `/* Written by spikes/pointcloud/variant.mjs --ship. Cities of city/cities.js that share most files with the laser city (laser_files.js): id -> its files, as city/laser.js filesOf() gives them. */\nexport const SETS = ${JSON.stringify(all, null, 2).replaceAll('"', "'")};\n`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) { const i = process.argv.indexOf('--adopt'), j = process.argv.indexOf('--ship'); if (j > 0) ship(process.argv[j + 1]); else if (i < 0) { console.log('variants:', sets().map(([u, s]) => `${u.pathname.split('/').pop().slice(0, -5)} (${(s.squares || []).join(' of ')} squares)`).join(', ') || 'none'); } else adopt(process.argv[i + 1]); }
