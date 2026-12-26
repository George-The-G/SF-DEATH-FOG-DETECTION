/* Puts edge/beta/.files on beta's address. .github/workflows/beta.yml runs it; README.md has the rules.
   It creates or updates the Worker deathfog-beta and nothing else. The log is public, so everything printed is cleaned as in server/cloud/publish.mjs. */
import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { clean, errors, look, parse } from '../../server/cloud/publish.mjs';

const HERE = new URL('./', import.meta.url);
export const NAME = 'deathfog-beta', ALLOWED = ['name', 'main', 'compatibility_date', 'workers_dev', 'preview_urls', 'assets'];

/// Throws unless the setting file describes the beta Worker and asks for nothing that reaches beyond it.
export function inspect(config) {
  if (config.name !== NAME) throw new Error(`wrangler.jsonc names "${config.name}", and only ${NAME} is allowed there`);
  const extra = Object.keys(config).filter((k) => !ALLOWED.includes(k)); if (extra.length) throw new Error(`wrangler.jsonc asks for ${extra.join(', ')}, which is not allowed`);
}

async function main() {
  const { CLOUDFLARE_API_TOKEN: token = '', ...rest } = process.env, secrets = [token];
  try {
    inspect(parse(await readFile(new URL('wrangler.jsonc', HERE), 'utf8')));
    if (!token) throw new Error('the secret CLOUDFLARE_API_TOKEN is missing in the GitHub environment "cloudflare"');
    const { version, commit } = JSON.parse(await readFile(new URL('.files/v3/version.json', HERE), 'utf8')), { id, subdomain } = await look(token, secrets);
    await new Promise((done, fail) => execFile(fileURLToPath(new URL('../../server/cloud/node_modules/.bin/wrangler', HERE)), ['deploy', '-c', 'wrangler.jsonc'],
      { cwd: fileURLToPath(HERE), maxBuffer: 1e8, env: { ...rest, WRANGLER_SEND_METRICS: 'false', CLOUDFLARE_API_TOKEN: token, CLOUDFLARE_ACCOUNT_ID: id } },
      (e, out, err) => (e ? fail(new Error(`wrangler failed:\n${errors(clean(out + err, secrets))}`)) : done())));
    const at = `https://${NAME}.${subdomain}.workers.dev/v3/`; let have;
    for (let i = 0; i < 24; i++) { // a new address can take a minute or two to answer
      have = await fetch(`${at}version.json?t=${Date.now()}`).then((r) => r.json()).then((v) => v.commit).catch(() => null);
      if (have === commit) { console.log(`Beta is version ${version}, commit ${commit}: ${at}`); return; }
      await new Promise((d) => setTimeout(d, 5000));
    }
    throw new Error(`published commit ${commit}, but ${at} shows ${have ?? 'nothing'}`);
  } catch (e) { console.log(`::error::${clean(e.message, secrets).replace(/\n/g, '%0A')}`); process.exitCode = 1; }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
