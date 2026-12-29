/* What the online server may touch when it is published: server/cloud/publish.mjs and .github/workflows/server.yml. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { OURS, SERVERS, BRANCHES, clean, disturbed, errors, inspect, look, modeFor, parse } from '../../server/cloud/publish.mjs';
import { ADDRESS, BETA_ADDRESS, SERVER, serverFor } from '../../site/v3/game/net/server.js';
import { HOSTED } from '../../site/v3/city/cities.js';
import { filesOf } from '../../site/v3/city/laser.js';
import { riddenFiles } from '../../site/v3/city/made.js';
import { NIGHT } from '../../site/v3/game/net/night.js';

const root = new URL('../../', import.meta.url), text = (f) => readFile(new URL(f, root), 'utf8');
const configs = await Promise.all(OURS.map(async (o) => [o, parse(await text(`server/cloud/${o.file}`))])), chosen = JSON.parse(await text('server/cloud/publish.json')).branches;

test('only the agreed Workers can be published, each branch its own two', () => {
  assert.deepEqual(OURS.map((o) => o.name), ['deathfog-check', 'deathfog-relay', 'deathfog-check-beta', 'deathfog-relay-beta']); assert.deepEqual(Object.keys(SERVERS), BRANCHES); assert.ok(SERVERS['v3-dev'].every((o) => !/beta/.test(o.name + o.file)));
  const relay = (name) => configs.find(([o]) => o.name === name), [, live] = relay('deathfog-relay'), [beta, set] = relay('deathfog-relay-beta'); assert.deepEqual(Object.keys(live), Object.keys(set)); assert.throws(() => inspect({ ...set, durable_objects: live.durable_objects }, beta), /does not belong/, 'beta never uses the live checker');
  for (const [o, c] of configs) {
    inspect(c, o);
    assert.throws(() => inspect({ ...c, name: 'bus-proxy' }, o), /only/);
    for (const k of ['routes', 'triggers', 'd1_databases', 'env', 'account_id', 'tail_consumers']) assert.throws(() => inspect({ ...c, [k]: [] }, o), /not allowed/);
    assert.throws(() => inspect({ ...c, durable_objects: { bindings: [{ name: 'X', class_name: 'X', script_name: 'bus-proxy' }] } }, o), /does not belong/);
    assert.throws(() => inspect({ ...c, migrations: [{ tag: 'v2', deleted_classes: ['Room'] }] }, o), /stored objects/);
  }
});

test('a branch publishes only if it is named, and no other branch runs', () => {
  for (const b of BRANCHES) { assert.equal(modeFor(b, []), 'look'); assert.equal(modeFor(b, [b]), 'publish'); }
  assert.equal(modeFor(BRANCHES[0], [BRANCHES[1]]), 'look');
  assert.throws(() => modeFor('claude/other', ['claude/other']), /never/); assert.throws(() => modeFor(undefined, []), /never/); assert.throws(() => modeFor('v3-dev', ['main']), /may publish/);
  modeFor('v3-dev', chosen); for (const [a, b] of [[ADDRESS, 'v3-dev'], [BETA_ADDRESS, 'claude/project-thread-3tee9c']]) if (a) assert.ok(chosen.includes(b), 'a page with an address needs its server published along with it');
  for (const [host, name] of [['george-the-g.github.io', 'deathfog-relay'], ['deathfog-beta.dgcnpbvrvf.workers.dev', 'deathfog-relay-beta']]) { assert.ok(serverFor(host).startsWith(`wss://${name}.`)); const [, c] = configs.find(([o]) => o.name === name); assert.equal(c.vars.ORIGINS, `https://${host}`); } assert.equal(serverFor('example.com'), ''); assert.equal(serverFor('constructor'), '');
  assert.match(ADDRESS, /^(wss:\/\/deathfog-relay\.[\w-]+\.workers\.dev\/relay)?$/); assert.equal(SERVER, '', 'only a page that the server lets in has it');
});

test('looking at the account only reads, and shows neither token nor account', async () => {
  const cloud = (more, bindings) => async (url, o = {}) => {
    assert.equal(o.method ?? 'GET', 'GET'); const p = new URL(url).pathname.replace('/client/v4', '');
    const result = { '/accounts': [{ id: 'abc123', name: "Somebody's Account" }], '/accounts/abc123/workers/scripts': [{ id: 'bus-proxy', modified_on: '1' }, ...more], '/accounts/abc123/workers/subdomain': { subdomain: 'sub' } }[p] ?? (p.endsWith('/settings') ? { bindings } : null);
    return { ok: !!result, status: result ? 200 : 403, json: async () => ({ success: !!result, result, errors: [{ message: 'no' }] }) };
  };
  const secrets = ['tok'], room = [{ id: 'deathfog-relay', modified_on: '1' }], seen = await look('tok', secrets, cloud([]));
  assert.deepEqual([...seen.scripts.keys()], ['bus-proxy']); assert.equal(clean("tok abc123 Somebody's Account", secrets), '*** *** ***');
  const said = 'You are logged in with an API Token, associated with the email some.one+x@mail.example.com.\n✘ [ERROR] A request to /accounts/abc123/workers failed for some.one@mail.example.com. [code: 10000]';
  assert.doesNotMatch(clean(said, []), /some\.one|example/); assert.equal(errors(clean(said, secrets)), '✘ [ERROR] A request to /accounts/***/workers failed for *** [code: 10000]');
  await look('tok', [], cloud(room, [{ type: 'durable_object_namespace', class_name: 'Room' }]));
  await assert.rejects(look('tok', [], cloud(room, [])), /different Worker/);
  await assert.rejects(look('tok', [], async () => ({ ok: true, json: async () => ({ success: true, result: [] }) })), /0 accounts/);
  assert.deepEqual(disturbed(new Map([['bus-proxy', '1']]), new Map([['bus-proxy', '2'], ['deathfog-relay', '1']])), ['bus-proxy']);
});

test('the workflow runs for every file the server is built from, and never for a pull request', async () => {
  const yml = await text('.github/workflows/server.yml'), paths = [...yml.matchAll(/^ +- "([^"]+)"/gm)].map((m) => m[1]), on = yml.slice(yml.indexOf('\non:'), yml.indexOf('\npermissions:'));
  assert.doesNotMatch(on, /pull_request|workflow_run|dispatch/); assert.deepEqual(/branches: \[(.*)\]/.exec(on)[1].replaceAll('"', '').split(', ').sort(), [...BRANCHES].sort());
  assert.deepEqual(yml.match(/\$\{\{[^}]*secrets\.[^}]*\}\}/g), ["${{ secrets.CLOUDFLARE_API_TOKEN != '' }}", '${{ secrets.CLOUDFLARE_API_TOKEN }}']); assert.match(yml, /^    environment: cloudflare\b/m); assert.doesNotMatch(yml, /upload-artifact/);
  const files = new Set(), walk = async (url) => {
    if (files.has(url.href)) return; files.add(url.href);
    for (const [, a] of (await readFile(url, 'utf8')).matchAll(/(?:from|import)\s*\(?\s*['"](\.[^'"]+)['"]/g)) await walk(new URL(a, url));
  };
  for (const [, c] of configs) await walk(new URL(`server/cloud/${c.main}`, root)); assert.ok(files.size > 30);
  const used = [...files].map((f) => f.slice(root.href.length)).concat('site/v3/' + NIGHT.file, 'site/v3/data/buildings.bin', 'site/v3/game/data/roads.bin', ...(await Promise.all(HOSTED.map((id) => filesOf(null, id)))).flatMap(riddenFiles).map((f) => `site/v3/${f}`));
  assert.deepEqual(used.filter((f) => !paths.some((p) => (p.endsWith('/**') ? f.startsWith(p.slice(0, -2)) : f === p))), []);
});
