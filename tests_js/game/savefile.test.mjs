import test from 'node:test';
import assert from 'node:assert/strict';
import { createFileSaver } from '../../site/v3/game/ui/savefile.js';

/* a browser as far as saving needs one */
function browser({ touch, share }) {
  const did = { shared: [], downloads: [] };
  const win = {
    File, setTimeout, matchMedia: () => ({ matches: touch }), URL: { createObjectURL: () => 'blob:x', revokeObjectURL() {} },
    navigator: share ? { canShare: () => true, async share({ files }) { did.shared.push(files[0]); await share(); } } : {},
    document: { createElement: () => ({ click() { did.downloads.push(this.download); } }) },
  };
  return { win, did };
}
const fails = (name) => async () => { throw Object.assign(new Error(name), { name }); };

test('a phone shares the ride as text, and does not open a download', async () => {
  const { win, did } = browser({ touch: true, share: async () => {} });
  assert.equal(await createFileSaver({ win })('ride.json', '{"a":1}'), 'Ride shared');
  assert.equal(did.shared[0].name, 'ride.json.txt'); assert.equal(await did.shared[0].text(), '{"a":1}'); assert.deepEqual(did.downloads, []);
});

test('a video keeps its own name and type', async () => {
  const { win, did } = browser({ touch: true, share: async () => {} }), file = new File(['x'], 'clip.mp4', { type: 'video/mp4' });
  await createFileSaver({ win, what: 'Video' })(file.name, file); assert.equal(did.shared[0], file);
});

test('closing the share sheet saves nothing, a share sheet that fails falls back to a download', async (t) => {
  t.mock.method(console, 'warn', () => {}); t.mock.timers.enable({ apis: ['setTimeout'] });
  const shut = browser({ touch: true, share: fails('AbortError') }); assert.equal(await createFileSaver(shut)('r.json', '{}'), 'Not saved'); assert.deepEqual(shut.did.downloads, []);
  const bad = browser({ touch: true, share: fails('NotAllowedError') }); assert.equal(await createFileSaver(bad)('r.json', '{}'), 'Ride saved'); assert.deepEqual(bad.did.downloads, ['r.json']);
});

test('a computer downloads', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { win, did } = browser({ touch: false, share: async () => {} });
  assert.equal(await createFileSaver({ win })('ride.json', '{}'), 'Ride saved'); assert.deepEqual(did.downloads, ['ride.json']); assert.equal(did.shared.length, 0);
});
