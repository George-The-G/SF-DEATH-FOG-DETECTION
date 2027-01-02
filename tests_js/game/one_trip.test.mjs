/* One trip and one map screen for every place (?feat=-onetrip switches it off): what the map of a level says, where its camera goes, and the ways between Overworld, map and street without a cut. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { clockOf, readWeather, runsOf, weatherAt } from '../../site/v3/game/open/mapframe.js';
import { createDrop } from '../../site/v3/overworld_drop.js';
import { softEdge } from '../../site/v3/game/world/woods.js';
import { createLift, onward } from '../../site/v3/overworld_lift.js';
import { createTrip, turnOf } from '../../site/v3/overworld_trip.js';
import { letGo } from '../../site/v3/city/letgo.js';
import { unletter } from '../../site/v3/overworld_water.js';
import { cameraOf, poseOf } from '../../site/v3/overworld_fly.js';

const road = (id, more = {}) => ({ id, name: `${id} (test)`, length: 1609.344, drop: 100, color: '#fff', ...more });
test('the list has every place to drop in with the longest way down from it, and names roads only where there are several', () => {
  const one = [road('a')], choices = (all, r) => ({ starts: [{ id: 'top', name: 'Top', run: r }, ...all.filter((q) => q.of === r.id && q.from).map((q) => ({ id: q.from.id, name: q.from.name, run: q }))], ends: [{ id: 'end', name: 'End', run: r }] }), short = (n) => n.replace(/ \(.*/, '');
  assert.deepEqual(runsOf(one, choices, short).map((r) => [r.name, r.stats, r.group]), [['a', '1.0 mi · 328 ft drop', '']]);
  const mid = [...one, road('a2', { of: 'a', from: { id: 'm', name: 'Mid' }, length: 800 })];
  assert.deepEqual(runsOf(mid, choices, short).map((r) => [r.id, r.name, r.group]), [['a', 'Top', ''], ['a2', 'Mid', '']]);
  assert.deepEqual(runsOf([...mid, road('b')], choices, short).map((r) => r.group), ['a', 'a', '']);
});
test('weather and clock are written as San Francisco has them, in the time zone of the level', async () => {
  const answer = { timezone: 'America/Los_Angeles', current: { temperature_2m: 58.4, dew_point_2m: 44, wind_speed_10m: 6, wind_direction_10m: 270, cloud_cover: 20, precipitation: 0 } }, w = readWeather(answer);
  assert.deepEqual([w.temp, w.zone, w.rest], [58, 'America/Los_Angeles', [['dew', '44°'], ['', 'W 6 mph'], ['cloud', '20%'], ['rain', '0 in/h']]]); assert.equal(readWeather({}), null);
  assert.deepEqual(clockOf(Date.UTC(2026, 9, 2, 11), w.zone), { time: '04:00', day: 'Fri Oct 2 PDT' });
  let asked = 0, now = 0; const ask = weatherAt({ lat: 37, lon: -122, now: () => now, get: async () => { asked++; return { ok: true, json: async () => answer }; } }); await ask(); await ask(); assert.equal(asked, 1); now = 1e6; await ask(); assert.equal(asked, 2);
  assert.equal(await weatherAt({})(), null);
});

const tick = () => new Promise((ok) => setTimeout(ok, 5)), faded = () => new Promise((ok) => setTimeout(ok, 720));
/** A window that keeps its addresses, with one frame at a time. */
function page(url) {
  const states = [{ url, state: null }], heard = [], went = [], win = { went, heard, focus() {}, frames: [], addEventListener: (k, f) => k === 'popstate' && heard.push(f), location: { get href() { return states.at(-1).url; }, get pathname() { return new URL(states.at(-1).url).pathname; }, set href(v) { went.push(v); }, replace: (v) => went.push(v), reload: () => went.push('reload') },
    history: { get state() { return states.at(-1).state; }, pushState(state, _, to) { states.push({ state, url: new URL(to, states.at(-1).url).href }); }, forward(state, to) { this.pushState(state, '', to); for (const f of heard) f(); }, back() { states.pop(); for (const f of heard) f(); } } };
  win.document = { title: 'Map', body: { append() {} }, createElement: () => { const f = { style: {}, contentDocument: { title: 'In' }, contentWindow: { focus() {}, location: { href: '' } }, remove() { this.gone = true; } }; win.frames.push(f); return f; } }; return win;
}
function map({ nav = null, ready = true } = {}) {
  const win = page('http://x/v3/overworld.html'), classes = new Set(), back = [], wrap = { style: {}, append() {}, before() {}, classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c) } }, stage = { on: true, id: 'a', rest() { stage.rested = true; }, hide() { stage.hidden = true; }, dive(light, pose) { return stage.dove = { pose, meet(...a) { this.met = a; }, up() {} }; } };
  Object.assign(globalThis, { window: globalThis, location: win.location, history: win.history, document: win.document, addEventListener: win.addEventListener, matchMedia: () => ({ matches: true }) }); Object.defineProperty(globalThis, 'navigator', { value: {}, configurable: true });
  const said = [], game = { eye: { p: [0, 9, 0], t: [0, 0, 0], q: [0, 0, 0, 1], fov: 50 }, fly: (v) => said.push(v ? 'fly' : 'own'), land: () => said.push('land'), above: async (v) => { said.push(['above', v]); }, out: async () => { said.push('out'); return true; }, skate: () => said.push('skate') };
  const drop = createDrop({ wrap, stage: () => stage, stay() {}, back: (...a) => back.push(a), soft: { up: (id, game, fly, show, then) => { stage.rose = [game.eye, fly, show, then]; return ready; } }, nav }); return { win, wrap, classes, stage, drop, game, said, back };
}
test('Explore goes down to the map of the level at the view one had, and its address leads there again', async () => {
  const b = map(), view = { p: [1, 2, 3], t: [0, 0, 0] }, pose = { half: 5 }; b.drop.open('game.html?track=a', 'a', false, null, '', view, pose); globalThis.__drop.here(); assert.ok(globalThis.__drop.soft); globalThis.__drop.ready(b.game); await tick();
  assert.equal(b.stage.dove.pose, pose); assert.deepEqual(b.said[0], ['above', view]); assert.equal(b.win.location.href, 'http://x/v3/game.html?track=a&above=1'); b.stage.dove.met[3](); assert.deepEqual(b.said.slice(1), ['own', 'land']); assert.ok(b.stage.rested);
});
test('the way back up: the game draws back, the ground stands where its camera is, the map fades in, then the frame goes', async () => {
  const b = map(); b.drop.open('game.html?track=a', 'a', true); globalThis.__drop.here(); globalThis.__drop.ready(b.game); await faded(); assert.equal(b.wrap.style.visibility, 'hidden'); globalThis.__drop.leave(); await tick();
  assert.equal(b.win.location.href, 'http://x/v3/overworld.html'); assert.ok(b.said.includes('out')); const [eye, each, show, then] = b.stage.rose; assert.equal(eye, b.game.eye); assert.equal(b.wrap.style.opacity, '0'); assert.equal(b.wrap.style.visibility, ''); assert.ok(!b.win.frames[0].gone);
  each({}); assert.equal(b.said.at(-1), 'fly'); show(900); assert.equal(b.wrap.style.opacity, '1'); then(true); assert.ok(b.win.frames[0].gone); assert.deepEqual(b.back, [['a', true]]); assert.equal(b.drop.on, false);
});
test('where it can not be flown the way up is a cut, as before', async () => {
  const b = map({ ready: false }); b.drop.open('game.html?track=a', 'a', true); globalThis.__drop.here(); globalThis.__drop.ready(b.game); await faded(); globalThis.__drop.leave(); await tick(); assert.ok(b.win.frames[0].gone); assert.deepEqual(b.back, [['a']]);
});
test('skating from the Overworld in San Francisco goes over its map and on to the street', async () => { const b = map(); b.drop.open('index.html', 'sf', true, null, '', 'skate'); globalThis.__drop.here(); globalThis.__drop.ready(b.game); await faded(); assert.deepEqual(b.said, ['own', 'land', 'skate']); });

const city = () => { const said = []; return { said, game: { out: async () => { said.push('out'); return true; }, back: () => said.push('back'), rest: (v) => said.push(['rest', v]), fly: () => said.push('own'), land: () => said.push('land'), skate: () => said.push('skate'), free: () => said.push('free') } }; };
test('from San Francisco up: the city rests under the Overworld, and Back wakes it again', async () => {
  const win = page('http://x/v3/index.html'), { said, game } = city(), lift = createLift({ game, url: 'overworld.html', win }); lift.open(); lift.open(); assert.equal(win.frames.length, 1); const up = win.__lift; await up.out; up.home = () => { up.wake(); up.landed(); };
  assert.equal(win.location.href, 'http://x/v3/index.html'); up.show(900); assert.equal(win.location.href, 'http://x/v3/overworld.html'); up.up(); up.skate = true; win.history.back(); assert.deepEqual(said, ['out', ['rest', true], 'back', ['rest', false], 'own', 'land', 'skate']); assert.ok(win.frames[0].gone && !win.__lift && !lift.on); assert.deepEqual(win.went, []);
});
test('a level opened from up there has its address on the outer page, and takes the city\'s memory where there is little', async () => {
  const win = page('http://x/v3/index.html'), { said, game } = city(), lift = createLift({ game, url: 'overworld.html', win }); lift.open(); const up = win.__lift; up.show(0); up.up(); const b = map({ nav: up }); b.drop.open('http://x/v3/game.html?track=a', 'a', true); globalThis.__drop.here(); globalThis.__drop.ready(b.game); await faded();
  assert.equal(win.location.href, 'http://x/v3/game.html?track=a'); assert.ok(said.includes('free') && !up.alive); globalThis.__drop.leave(); await tick(); assert.equal(win.location.href, 'http://x/v3/overworld.html'); assert.ok(b.stage.rose); b.stage.rose[3](true); win.history.back(); assert.deepEqual(win.went, ['reload']); // the city was given away: its page starts anew
});
test('an Overworld loaded ahead waits unseen and says nothing: no address, no camera, no page when it fails; asked for, it goes on from there', async () => {
  const win = page('http://x/v3/index.html'), { said, game } = city(), lift = createLift({ game, url: 'overworld.html', win }); lift.warm(); lift.warm(); assert.equal(win.frames.length, 1); let up = win.__lift; assert.ok(up.waits && !lift.on); up.ready(); await tick(); assert.deepEqual(said, []);
  win.history.pushState({}, '', 'index.html?x'); win.history.back(); assert.deepEqual(win.went, []); lift.cool(); assert.ok(win.frames[0].gone && !win.__lift); up.failed(); assert.deepEqual(win.went, []); // what comes late from a frame that is gone
  lift.warm(); up = win.__lift; lift.open(); lift.open(); assert.equal(win.frames.length, 2); assert.ok(lift.on && !up.waits); await up.out; assert.deepEqual(said, ['out']); lift.cool(); assert.ok(!win.frames[1].gone); up.show(0); assert.equal(win.location.href, 'http://x/v3/overworld.html');
  const w2 = page('http://x/v3/index.html'), l2 = createLift({ game: city().game, url: 'overworld.html', win: w2 }); l2.warm(); w2.__lift.failed(); l2.warm(); assert.equal(w2.frames.length, 1); assert.deepEqual(w2.went, []); l2.open(); assert.equal(w2.frames.length, 2); // not tried ahead again, but still there when asked for
});
test('an Overworld that does not come opens as a page', () => { const win = page('http://x/v3/index.html'), lift = createLift({ game: city().game, url: 'overworld.html', win }); lift.open(); win.__lift.failed(); assert.deepEqual(win.went, ['overworld.html']); });
test('Forward in the middle of the way up opens the page the address names', async () => {
  const b = map(); b.drop.open('game.html?track=a', 'a', true); globalThis.__drop.here(); globalThis.__drop.ready(b.game); await faded(); const { state } = b.win.history; globalThis.__drop.leave(); await tick(); assert.ok(b.stage.rose); b.win.history.forward(state, 'game.html?track=a'); assert.deepEqual(b.win.went, ['reload']);
  const win = page('http://x/v3/index.html'), { game } = city(), lift = createLift({ game, url: 'overworld.html', win }); lift.open(); win.__lift.home = () => {}; win.__lift.show(0); win.history.back(); assert.deepEqual(win.went, []); win.history.forward({ lift: 1 }, 'overworld.html'); assert.deepEqual(win.went, ['reload']);
});
test('two taps on World go back once', async () => {
  const b = map(); b.drop.open('game.html?track=a', 'a', true); globalThis.__drop.here(); globalThis.__drop.ready(b.game); await faded(); let n = 0; b.win.history.back = () => n++; const { leave } = globalThis.__drop; leave(); leave(); assert.equal(n, 1);
});
test('an Overworld that was reloaded over San Francisco gives way to the city on Back, and to nothing else', () => {
  const win = page('http://x/v3/index.html'); win.history.pushState({ lift: 1 }, '', 'overworld.html'); onward(win); win.history.pushState({ drop: 1 }, '', 'game.html'); win.history.back(); assert.deepEqual(win.went, []); win.history.back(); assert.deepEqual(win.went, ['reload']);
});
test('without flights the map fades into the game instead of cutting to it', async () => {
  const b = map(); b.drop.open('game.html?track=a', 'a', true); globalThis.__drop.here(); globalThis.__drop.ready(b.game); await tick(); assert.equal(b.stage.dove, undefined); assert.match(b.wrap.style.transition, /opacity/); assert.equal(b.wrap.style.opacity, '0'); assert.notEqual(b.wrap.style.visibility, 'hidden'); await faded(); assert.equal(b.wrap.style.visibility, 'hidden');
});
test('the woods of a level thin out where the measured squares end, but not beside a road nor inside', () => {
  const n = 40000, S = { n, x: new Float32Array(n), z: new Float32Array(n) }; for (let i = 0; i < n; i++) { S.x[i] = 500 + (i % 200) * 5; S.z[i] = 500 + Math.floor(i / 200) * 5; } // two by two squares
  const count = (T, x0, x1) => { let k = 0; for (let i = 0; i < T.n; i++) if (T.x[i] >= x0 && T.x[i] < x1 && T.z[i] > 900 && T.z[i] < 1100) k++; return k; }, T = softEdge(S, () => false);
  assert.ok(count(T, 500, 520) < 12, `${count(T, 500, 520)}`); assert.ok(count(T, 580, 600) > 40 && count(T, 580, 600) < 130); assert.equal(count(T, 700, 1300), count(S, 700, 1300)); assert.equal(softEdge(S, () => true), S); assert.equal(softEdge(null), null);
});
test('a game that starts anew under the map is no other page, also where the server drops .html', () => {
  const b = map(); b.drop.open('game.html?track=a', 'a', true); globalThis.__drop.here(); const f = b.win.frames[0]; f.contentWindow.location.href = 'http://x/v3/game?track=a&gpu=0'; f.onload(); f.onload(); assert.deepEqual(b.win.went, []); f.contentWindow.location.href = 'http://x/v3/about.html'; f.onload(); assert.deepEqual(b.win.went, ['http://x/v3/about.html']);
});
test('one flight: from the camera of the place outward all the way, straight down before the map covers it, and back to exactly that camera', () => {
  const frames = [], raf = globalThis.requestAnimationFrame; globalThis.requestAnimationFrame = (f) => frames.push(f); let now = 0; const play = () => { while (frames.length) frames.shift()(now += 16); };
  try {
    const sheets = [], views = [], trip = createTrip({ meta: { x0: 540100, y0: 4171500, lat: 37.75, lon: -122.44 }, view: () => ({ w: 390, h: 780, cx: 195, cy: 200 }), sheet: (v) => sheets.push(v) });
    const eye = { p: [8000, 14000, 12000], t: [8000, 0, -8000], fov: 62 }, sky = { lat: 37.76, lon: -122.44, zoom: 9.8 }; eye.q = turnOf(eye.p, eye.t, cameraOf(poseOf(eye.p, eye.t, eye.fov)).up); let there = 0;
    trip.up(eye, sky, (v) => views.push(v), () => there++); play(); assert.equal(there, 1); assert.ok(now > 1500 && now < 6000, `${now} ms`);
    assert.ok(Math.hypot(...views[0].p.map((v, i) => v - eye.p[i])) < 1 && Math.abs(views[0].q.reduce((s, v, i) => s + v * eye.q[i], 0)) > 0.99999); assert.deepEqual([sheets[0].rim, sheets[0].middle, sheets.at(-1).rim, sheets.at(-1).middle], [0, 0, 1, 1]);
    for (let i = 1; i < views.length; i++) assert.ok(views[i].p[1] >= views[i - 1].p[1] && sheets[i].view.zoom <= sheets[i - 1].view.zoom, 'always outward'); const last = sheets.at(-1).view; assert.ok(Math.abs(last.lat - sky.lat) < 1e-4 && Math.abs(last.zoom - sky.zoom) < 0.01);
    views.forEach((v, i) => { if (sheets[i].rim > 0.2) assert.ok(Math.abs(v.q[0] + Math.SQRT1_2) < 0.12 || Math.abs(v.q[0] - Math.SQRT1_2) < 0.12, 'looks down'); });
    views.length = sheets.length = 0; trip.down(eye, sky, (v) => views.push(v), () => there++); play(); assert.equal(there, 2); assert.equal(sheets[0].middle, 1); assert.deepEqual(views.at(-1).p, eye.p); assert.deepEqual(views.at(-1).q, eye.q); assert.deepEqual(views.at(-1).off, [390, 780, 0, 0, 390, 780]);
    let late = 0; views.length = sheets.length = 0; trip.up(eye, sky, (v) => views.push(v), () => late++); for (let i = 0; i < 70; i++) frames.shift()(now += 16); const high = views.at(-1).p[1], part = sheets.at(-1).rim; trip.turn(() => there++); assert.ok(Math.abs(views.at(-1).p[1] - high) < 1 && sheets.at(-1).rim === part, 'turns where it is');
    play(); assert.deepEqual([there, late], [3, 0]); assert.deepEqual(views.at(-1).p, eye.p); assert.ok(Math.max(...views.map((v) => v.p[1])) < high + 1); trip.turn(() => there++); play(); there--; assert.equal(there, 2);
    trip.up(eye, sky, () => {}, () => there++); trip.stop(); play(); assert.equal(there, 2);
  } finally { globalThis.requestAnimationFrame = raf; }
});
test('names printed on the water pictures go: land under them stays land, water stays water', () => {
  const w = 12, px = new Uint8ClampedArray(w * w * 4), put = (x, y, c) => px.set(c, (y * w + x) * 4), at = (x, y) => px[(y * w + x) * 4 + 3], sea = [203, 230, 255, 255];
  for (let y = 0; y < w; y++) for (let x = 6; x < w; x++) put(x, y, sea); for (const x0 of [1, 8]) for (let y = 3; y < 7; y++) for (let x = x0; x < x0 + 3; x++) put(x, y, x === x0 + 1 ? [36, 51, 92, 255] : [213, 235, 255, 255]);
  assert.equal(unletter(px, w), true); for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) assert.equal(at(x, y), x < 6 ? 0 : 255, `${x} ${y}`); assert.equal(unletter(new Uint8ClampedArray(16), 2), false);
});

test('the city answers the Overworld before it waits for anything, or the flight down is given up', () => {
  const s = readFileSync(new URL('../../site/v3/app.js', import.meta.url), 'utf8').split('\n'), here = s.findIndex((l) => l.includes('HOST?.here()')), wait = s.findIndex((l) => /^(const|let) [^=]*= await /.test(l));
  assert.ok(here > 0 && wait > 0 && here < wait, `here() in line ${here + 1}, the first wait in line ${wait + 1}`);
});
test('on the way to another place San Francisco gives its memory back before that place loads, and a level its graphics card before its frame goes', async () => {
  const order = [], nav = { nav: null, onpop() {}, free: () => order.push('free') }, b = map(); nav.nav = b.win; const c = map({ nav }), make = c.win.document.createElement; c.win.document.createElement = (k) => { order.push('frame'); return make(k); };
  c.drop.open('game.html?track=a', 'a', true); assert.deepEqual(order.slice(0, 2), ['free', 'frame']);
  const e = map(); e.game.dark = () => order.push(e.win.frames[0].gone ? 'late' : 'dark'); e.drop.open('game.html?track=a', 'a', true); globalThis.__drop.here(); globalThis.__drop.ready(e.game); await faded(); globalThis.__drop.leave(); await tick(); e.stage.rose[3](true); assert.equal(order.at(-1), 'dark'); assert.ok(e.win.frames[0].gone);
  const d = map({ nav }); order.length = 0; d.drop.open('index.html', 'sf', true); assert.ok(!order.includes('free'));
});
test('letGo() takes the bytes from every long list it can reach, and from no other', () => {
  const far = new Float32Array(9000), left = new Float32Array(9000), small = new Float32Array(10), ring = { at: new Map([['a', { lists: [far] }]]), small, get bad() { throw new Error('no'); } }; ring.ring = ring;
  assert.equal(letGo(ring, null), 36000); assert.equal(far.length, 0); assert.equal(left.length, 9000); assert.equal(small.length, 10); assert.equal(letGo(ring), 0);
});
