/* site/v3/fresh.js: a page left open learns of a newer version when somebody comes back to it. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { onNewer } from '../site/v3/fresh.js';

function page(live, mine = 'aaa') {
  const on = {}, got = []; let t = 0, asks = 0; const document = { hidden: false, addEventListener: (k, f) => { on[k] = f; } }, win = { document, addEventListener: (k, f) => { on[k] = f; } };
  onNewer(() => got.push(t), { win, mine, again: 5, now: () => t, get: async () => { asks++; if (live.off) throw new Error('offline'); return { ok: true, json: async () => ({ version: live.v }) }; } });
  const settle = () => new Promise((r) => setTimeout(r)), away = async (ms) => { document.hidden = true; on.visibilitychange?.(); t += ms; document.hidden = false; on.visibilitychange?.(); await settle(); };
  return { got, away, shown: async (persisted, ms = 60000) => { t += ms; on.pageshow?.({ persisted }); await settle(); }, asks: () => asks };
}

test('coming back to an open page that is older than the site', async () => {
  const live = { v: 'aaa' }, p = page(live);
  await p.away(60000); assert.deepEqual(p.got, []); assert.equal(p.asks(), 1);
  live.v = 'bbb'; await p.away(5000); assert.equal(p.asks(), 1, 'not asked again within 20 s'); await p.away(900000); assert.equal(p.got.length, 1);
});
test('a page out of the browser\'s memory asks, a fresh one does not', async () => {
  const p = page({ v: 'bbb' }); await p.shown(false); assert.equal(p.asks(), 0); await p.shown(true); assert.equal(p.got.length, 1);
});
test('offline and pages without a version stay as they are', async () => {
  const p = page({ off: true }); await p.away(60000); assert.deepEqual(p.got, []);
  await new Promise((r) => setTimeout(r, 30)); assert.equal(p.asks(), 2, 'once more, then it waits for the next time');
  const q = page({ v: 'bbb' }, null); await q.away(60000); assert.equal(q.asks(), 0);
});
test('a phone that wakes up before its network still learns of it', async () => {
  const live = { off: true, v: 'bbb' }, p = page(live); await p.away(60000); live.off = false; await new Promise((r) => setTimeout(r, 30)); assert.equal(p.got.length, 1);
});
