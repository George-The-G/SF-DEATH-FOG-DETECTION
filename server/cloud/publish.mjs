/* Puts the online server on Cloudflare, or only shows what that would do. .github/workflows/server.yml runs it; README.md has the rules.
   It creates and updates the two Workers that SERVERS names for the branch it runs from, and nothing else. The log of a run is public, so everything printed is cleaned of the token, the account's name and number, and email addresses. */
import { execFile } from 'node:child_process';
import { readFile, appendFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const HERE = new URL('./', import.meta.url), API = 'https://api.cloudflare.com/client/v4';
const pair = (end, file) => [{ name: `deathfog-check${end}`, file: `check${file}.jsonc`, holds: 'Checker' }, { name: `deathfog-relay${end}`, file: `relay${file}.jsonc`, holds: 'Room' }];
/// The only names this may touch, by branch, in the order they are published: the relay is bound to the checker. The live page's server comes from v3-dev, beta's from the side branch.
export const SERVERS = { 'v3-dev': pair('', ''), 'claude/project-thread-3tee9c': pair('-beta', '.beta') };
export const BRANCHES = Object.keys(SERVERS), OURS = Object.values(SERVERS).flat();
/// What a Worker of ours may ask for. Anything else (a route, a timer, a database) could reach beyond the two, and stops the run.
const ALLOWED = ['name', 'main', 'compatibility_date', 'compatibility_flags', 'workers_dev', 'preview_urls', 'build', 'assets', 'vars', 'durable_objects', 'migrations'];

export const parse = (jsonc) => JSON.parse(jsonc.replace(/^\s*\/\/.*$/gm, ''));

/// Throws unless the setting file describes exactly the Worker it should, bound to nothing outside its own pair.
export function inspect(config, { name, file }) {
  const mates = Object.values(SERVERS).find((l) => l.some((o) => o.name === name));
  if (config.name !== name) throw new Error(`${file} names "${config.name}", and only ${name} is allowed there`);
  const extra = Object.keys(config).filter((k) => !ALLOWED.includes(k)); if (extra.length) throw new Error(`${file} asks for ${extra.join(', ')}, which is not allowed`);
  for (const b of config.durable_objects.bindings) if (b.script_name && !mates.some((o) => o.name === b.script_name)) throw new Error(`${file} is bound to ${b.script_name}, which does not belong to it`);
  for (const m of config.migrations) { const other = Object.keys(m).filter((k) => k !== 'tag' && k !== 'new_sqlite_classes'); if (other.length) throw new Error(`${file} would change stored objects (${other.join(', ')})`); }
}

/// 'publish' only on a branch that publish.json names; every other trusted branch only looks.
export function modeFor(branch, chosen) {
  if (!BRANCHES.includes(branch)) throw new Error(`this never runs from the branch ${branch}`);
  const other = chosen.find((b) => !BRANCHES.includes(b)); if (other !== undefined) throw new Error(`publish.json names ${other}, and only ${BRANCHES.join(' or ')} may publish`);
  return chosen.includes(branch) ? 'publish' : 'look';
}

/// Replaces every secret in a text, longest first, so that no part of one is left over, and whatever looks like an email address.
export const clean = (text, secrets) => secrets.filter(Boolean).sort((a, b) => b.length - a.length).reduce((t, s) => t.split(s).join('***'), String(text)).replace(/[^\s"'<>()`]+(?:@|%40)[^\s"'<>()`]+/gi, '***');
/// Of what wrangler says when it fails, only the errors themselves: next to them it names the person the token belongs to.
export const errors = (text) => text.split('\n').filter((l) => /ERROR|\[code: \d+\]/.test(l)).slice(0, 8).join('\n') || 'it gave no reason that is safe to show here';

/// Reads the account, and changes nothing. All calls are GET.
export async function look(token, secrets, get = fetch) {
  const ask = async (path) => {
    const r = await get(API + path, { headers: { Authorization: `Bearer ${token}` } }), body = await r.json().catch(() => ({}));
    if (!r.ok || !body.success) throw new Error(`Cloudflare refused ${path.replace(/accounts\/\w+/, 'accounts/…')}: ${r.status} ${(body.errors || []).map((e) => e.message).join('; ')}`);
    return body.result;
  };
  const accounts = await ask('/accounts'); if (accounts.length !== 1) throw new Error(`the token reaches ${accounts.length} accounts, and it should reach exactly one`);
  const { id, name } = accounts[0]; secrets.push(id, name);
  const scripts = await ask(`/accounts/${id}/workers/scripts`), { subdomain } = await ask(`/accounts/${id}/workers/subdomain`);
  for (const { name: ours, holds } of OURS) if (scripts.some((s) => s.id === ours)) {
    const { bindings = [] } = await ask(`/accounts/${id}/workers/scripts/${ours}/settings`);
    if (!bindings.some((b) => b.type === 'durable_object_namespace' && b.class_name === holds)) throw new Error(`the account already has a different Worker called ${ours}`);
  }
  return { id, subdomain, scripts: new Map(scripts.map((s) => [s.id, s.modified_on])) };
}

/// The Workers that are not ours and differ between two looks.
export const disturbed = (before, after) => [...new Set([...before.keys(), ...after.keys()])].filter((n) => !OURS.some((o) => o.name === n) && before.get(n) !== after.get(n));

const wrangler = (args, env, secrets) => new Promise((done, fail) => execFile(fileURLToPath(new URL('node_modules/.bin/wrangler', HERE)), args, { cwd: fileURLToPath(HERE), env, maxBuffer: 1e8 }, (e, out, err) => {
  const text = clean(out + err, secrets); if (e) fail(new Error(`wrangler ${args[0]} failed:\n${errors(text)}`)); else done(text);
}));

async function main() {
  const { CLOUDFLARE_API_TOKEN: token = '', ...rest } = process.env, secrets = [token], lines = [], say = (s) => { const t = clean(s, secrets); lines.push(t); console.log(t); };
  try {
    const mode = modeFor(process.env.GITHUB_REF_NAME, JSON.parse(await readFile(new URL('publish.json', HERE), 'utf8')).branches), mine = SERVERS[process.env.GITHUB_REF_NAME], env = { ...rest, WRANGLER_SEND_METRICS: 'false' };
    for (const o of mine) inspect(parse(await readFile(new URL(o.file, HERE), 'utf8')), o);
    say(mode === 'publish' ? 'Publishing the online server.' : 'Only looking: nothing is created or changed.');
    for (const o of mine) say(`- ${o.name}: ${/Total Upload.*/.exec(await wrangler(['deploy', '--dry-run', '-c', o.file], env, secrets))?.[0] ?? 'built'}`);
    if (!token) { if (mode === 'publish') throw new Error('the secret CLOUDFLARE_API_TOKEN is missing in the GitHub environment "cloudflare"'); return say('The secret CLOUDFLARE_API_TOKEN is not in the GitHub environment "cloudflare" yet, so the account was not read.'); }
    const before = await look(token, secrets), others = [...before.scripts.keys()].filter((n) => !OURS.some((o) => o.name === n)), at = `${mine[1].name}.${before.subdomain}.workers.dev`;
    say(`The account has ${others.length} other Workers, which stay as they are.`);
    for (const { name } of mine) say(`- ${name}: ${before.scripts.has(name) ? 'there, would be updated' : 'not there, would be created'}`.replace('would be', mode === 'publish' ? 'is being' : 'would be'));
    say(`Address of the server: wss://${at}/relay`);
    if (mode === 'look') return;
    for (const o of mine) { await wrangler(['deploy', '-c', o.file], { ...env, CLOUDFLARE_API_TOKEN: token, CLOUDFLARE_ACCOUNT_ID: before.id }, secrets); say(`${o.name} is published.`); }
    const touched = disturbed(before.scripts, (await look(token, secrets)).scripts); if (touched.length) say(`Note: ${touched.length} other Workers changed during this run. This run did not name them.`);
    for (let i = 0; ; i++) { // a new address can take a minute to answer
      const r = await fetch(`https://${at}/status`).catch(() => null); if (r?.ok) { say(`It answers: ${JSON.stringify(await r.json())}`); if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, `at=https://${at}\n`); break; }
      if (i === 12) throw new Error(`published, but https://${at}/status does not answer (${r?.status ?? 'no connection'})`); await new Promise((d) => setTimeout(d, 10000));
    }
  } catch (e) { say(`Stopped: ${e.message}`); process.exitCode = 1; } finally {
    if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, lines.join('\n\n') + '\n');
  }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
