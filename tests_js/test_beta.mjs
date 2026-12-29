/* Beta's own address: what publishing it may touch (edge/beta/publish.mjs, .github/workflows/beta.yml) and what its Worker answers. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parse } from '../server/cloud/publish.mjs';
import { inspect } from '../edge/beta/publish.mjs';
import { handle } from '../edge/beta/worker.js';

const text = (f) => readFile(new URL('../' + f, import.meta.url), 'utf8');

test('publishing beta reaches only its own Worker, from the side branch', async () => {
  const c = parse(await text('edge/beta/wrangler.jsonc')); inspect(c);
  assert.throws(() => inspect({ ...c, name: 'bus-proxy' }), /only/);
  for (const k of ['routes', 'triggers', 'd1_databases', 'services', 'account_id', 'env']) assert.throws(() => inspect({ ...c, [k]: [] }), /not allowed/);
  const yml = await text('.github/workflows/beta.yml'), on = yml.slice(yml.indexOf('\non:'), yml.indexOf('\npermissions:'));
  assert.match(on, /branches: \["claude\/project-thread-3tee9c"\]/); assert.doesNotMatch(on, /pull_request|workflow_run|dispatch/);
  assert.match(yml.slice(yml.indexOf('group: beta\n')), /^group: beta\n\s+cancel-in-progress: false/, 'merges in a row must not keep beta from ever being published');
  assert.equal(yml.match(/secrets\./g).length, 1); assert.doesNotMatch(yml, /pages: write|contents: write|actions: write/);
});

test('the Worker passes on the weather of the live site and nothing else', async () => {
  const asked = [], get = async (url) => { asked.push(url); return new Response('{}', { headers: { ETag: '"a"', 'Set-Cookie': 'x=1' } }); }, go = (path, o) => handle(new Request('https://beta.test' + path, o), get);
  const r = await go('/v3/live_beta/status.json?t=5'); assert.equal(r.status, 200); assert.equal(r.headers.get('etag'), '"a"'); assert.equal(r.headers.get('set-cookie'), null);
  assert.deepEqual(asked, ['https://george-the-g.github.io/SF-DEATH-FOG-DETECTION/v3/live_beta/status.json']);
  for (const p of ['/v3/none.js', '/v3/live/%2e%2e/x', '/v3/live/a//..%2fb', '/other']) assert.equal((await go(p)).status, 404, p);
  assert.equal((await go('/v3/live/a', { method: 'POST' })).status, 405); assert.equal(asked.length, 1);
  assert.equal((await go('/?a=1')).headers.get('location'), '/v3/?a=1');
});
