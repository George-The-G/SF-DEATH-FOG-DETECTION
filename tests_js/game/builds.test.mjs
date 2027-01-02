// What the level tool says about a build, and putting roads into one level by hand: site/v3/overworld_builds.js and overworld_inbox.js. No page needed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { askAgain, oldTool, tell } from '../../site/v3/overworld_builds.js';
import { judgeAll, stepsOf } from '../../site/v3/overworld_inbox.js';
import { pack, unpack } from '../../site/v3/overworld_asked.js';

const BASE = new URL('../../site/v3/', import.meta.url), list = (jobs, more = {}) => ({ now: 1000, running: true, testing: false, took: [3, 40], jobs, ...more }), said = (t) => [t.head, ...t.text].join(' ');
const job = (state, more = {}) => ({ id: 'owl-side', name: 'Owl Side', state, say: '', ...more });

test('a build says which step it is on, in words and numbers, not only with a bar', () => {
  const j = job('building', { began: 400, step: { at: 3, of: 9, say: 'Ground heights' } }), t = tell(j, list([j]));
  assert.match(said(t), /Building Owl Side.*Step 3 of 9: Ground heights\..*10 min so far.*3 to 40 min/); assert.deepEqual(t.bar, [3, 9]);
  const w = job('waiting'); assert.match(tell(w, list([w])).head, /starting/, 'at once after the button, before the builder has said a word');
  const b = job('built'); assert.match(said(tell(b, list([b], { testing: true }))), /Testing Owl Side.*Last step/);
});
test('each end of a build says what comes next', () => {
  const bad = job('failed', { say: 'It ends too high.', do: 'Move the bottom.', acts: ['ask'], roads: [{}] }), off = list([bad], { running: false });
  assert.match(said(tell(bad, off)), /was not built It ends too high\. Move the bottom\./); assert.deepEqual(tell(bad, off).acts, ['ask', 'remove']);
  assert.deepEqual(tell({ ...bad, roads: undefined }, off).acts, ['manage', 'remove'], 'a level that is there is changed under Manage'); assert.deepEqual(tell(job('failed', { say: 'x' }), off).acts, ['again', 'remove'], 'a list from before');
  const good = job('ready', { ended: 500, say: '1.4 mi' }); assert.match(said(tell(good, off)), /Only on this computer.*Ready for beta/); assert.equal(tell(good, off).acts[0], 'beta');
  const sent = { at: 600, url: 'https://x', state: 'OPEN' }; assert.match(said(tell(good, off, sent)), /is sent.*waits for its review.*Tell Claude in the project chat/); assert.match(said(tell(good, off, { ...sent, state: 'MERGED' })), /goes to beta/);
  assert.equal(tell({ ...good, ended: 700 }, off, sent).acts[0], 'beta', 'built anew after it was sent');
  const cut = job('waiting', { cut: true }); assert.match(said(tell(cut, list([cut], { running: false }))), /cut off.*Nothing is lost/);
});
test('a tool that is not the newest says so', () => {
  assert.equal(oldTool(null), ''); assert.equal(oldTool({ behind: 0, restart: false }), ''); assert.match(oldTool({ behind: 2 }), /out of date: 2 changes/); assert.match(oldTool({ behind: 0, restart: true }), /start it again/);
});
test('the roads of a level that failed open in Ask as they were', async () => {
  const got = await unpack(await pack(askAgain([{ name: 'Owl Side', top: 'Gate', bottom: 'Creek', ways: ['39.6,-121.2', '39.59,-121.205', '39.58,-121.21'], spots: [{ name: 'Oak', at: '39.585,-121.207' }] }])));
  assert.deepEqual(got.roads[0].points.map((p) => [p.name, p.stop, p.way]), [['Gate', false, false], ['', false, true], ['Oak', true, false], ['Creek', false, false]]);
});

const road = (key, lat, more = {}) => ({ key, name: key, points: [{ at: [lat, -121] }, { at: [lat - 0.01, -121] }], line: [[lat, -121], [lat - 0.01, -121]], ...more });
test('roads and levels further apart than the page would suggest go into one level by hand', () => {
  const roads = [road('a', 39.5), road('b', 39.475), road('c', 39.3)], level = { id: 'hill', name: 'Hill', road: 'r', line: [[39.52, -121], [39.515, -121]] }, { seen, chosen } = judgeAll(roads, [level]);
  assert.equal(chosen('b'), 'new', 'not suggested, they are more than 500 m apart'); assert.ok(seen.get('b').does.some(([v, t]) => v === 'with:a' && /away/.test(t))); assert.ok(seen.get('a').does.some(([v]) => v === 'road:hill'));
  assert.deepEqual(seen.get('c').does.map((d) => d[0]), ['new', 'leave'], 'too far from all');
  roads[1].choice = 'with:a'; roads[0].level = 'Both'; const steps = stepsOf(roads, judgeAll(roads, [level]).chosen, false);
  assert.deepEqual(steps.map((s) => s.keys), [['a', 'b'], ['c']]); assert.equal(steps[0].body.level, 'Both'); assert.equal(steps[0].body.lidar, false); assert.ok(!('level' in steps[1].body));
});
test('others see neither the tabs nor the tools', async () => {
  const [html, js] = await Promise.all(['overworld.html', 'overworld.js'].map((f) => readFile(new URL(f, BASE), 'utf8')));
  for (const id of ['ow-tabs', 'ow-take', 'ow-builds']) assert.match(html, new RegExp(`id="${id}"[^>]* hidden`), id);
  const css = await readFile(new URL('overworld.css', BASE), 'utf8'); for (const sel of ['.ow-tabs', '.lv-acts', '#ow-builds']) assert.ok(css.includes(`${sel}[hidden] { display: none; }`), `${sel} is laid out with display, which would show it although it is hidden`);
  assert.match(js, /\$\('ow-tabs'\)\.hidden = \$\('ow-take'\)\.hidden = !state\.localApi/); assert.match(js, /build: state\.localApi \? /);
  assert.ok(!/pane-drop|tab-drop|tab-asked/.test(html + js), 'there is one page for asking');
});
