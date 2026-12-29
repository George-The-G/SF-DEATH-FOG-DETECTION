/* The rules every simulation file must keep: same inputs, same result, on any device. Section 3 of docs/game/CONTRACTS.md. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import * as D from '../../site/v3/game/core/dmath.js';
import { rng } from '../../site/v3/game/core/rng.js';
import { hashArray, HASH0 } from '../../site/v3/game/core/hash.js';
import { makeSession, sessionHash, mismatch } from '../../site/v3/game/core/session.js';
import { createEventQueue } from '../../site/v3/game/core/events.js';
import { createInputLog, cleanInput, joinMinds, MIND } from '../../site/v3/game/core/inputlog.js';
import { packInputs, readMinds } from '../../site/v3/game/net/protocol.js';
import { createTicker, minuteAt, wetMinute } from '../../site/v3/game/core/clock.js';
import { createGame } from '../../site/v3/game/core/game.js';
import { makeRoute } from '../../site/v3/game/core/routes.js';
import { createLoopback } from '../../site/v3/game/net/loopback.js';
import { BTN, EVENT_DELAY, NET } from '../../site/v3/game/core/const.js';
import { loadParts } from '../../site/v3/game/wire.js';

const GAME = new URL('../../site/v3/game/', import.meta.url), SIM_DIRS = ['core', 'world', 'sim', 'traffic', 'npc', 'modes', 'skater'];
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' ')).replace(/(^|[^:])\/\/.*$/gm, '$1');
const BANNED = [
  [/\bMath\s*\.\s*(?!(?:sqrt|abs|min|max|floor|ceil|trunc|sign|round|imul)\b)\w+/, 'Math function outside the allowed list'],
  [/\bMath\s*\[|=\s*Math\b\s*[;,]/, 'Math used indirectly'], [/\*\*/, '** operator'],
  [/\bDate\b|\bperformance\b/, 'wall clock'], [/\bcrypto\b/, 'crypto randomness'], [/\bsetTimeout\b|\bsetInterval\b|\brequestAnimationFrame\b/, 'timer'],
  [/\b(?:document|window|localStorage|navigator)\s*\./, 'browser API'], [/from\s*['"]three/, 'three.js import'],
];
export function bannedIn(src) { const out = []; strip(src).split('\n').forEach((l, i) => { for (const [re, why] of BANNED) if (re.test(l)) out.push(`${i + 1}: ${why}: ${l.trim().slice(0, 90)}`); }); return out; }

test('simulation folders use no banned calls', () => {
  const bad = [];
  for (const d of SIM_DIRS) { const u = new URL(d + '/', GAME); if (!existsSync(u)) continue; for (const f of readdirSync(u, { recursive: true })) if (String(f).endsWith('.js')) for (const b of bannedIn(readFileSync(new URL(String(f), u), 'utf8'))) bad.push(`${d}/${f}:${b}`); }
  assert.deepEqual(bad, []);
});
test('the banned-call check catches what it should', () => {
  for (const s of ['x = Math.sin(1)', 'Math.random()', 'a ** 2', 'Date.now()', 'performance.now()', 'const { sin } = Math;', "import * as T from 'three'"]) assert.equal(bannedIn(s).length > 0, true, s);
  for (const s of ['Math.sqrt(2) + Math.floor(3)', '// Math.sin is banned', '/* a ** b */', 'sin(x)']) assert.deepEqual(bannedIn(s), [], s);
});

test('dmath agrees with Math to 1e-12', () => {
  const near = (a, b, what) => assert.ok(Math.abs(a - b) <= 1e-12 * Math.max(1, Math.abs(b)), `${what}: ${a} vs ${b}`), r = rng(9, 0, 0);
  for (let i = 0; i < 20000; i++) {
    const x = (r.f() - 0.5) * (i % 2 ? 20 : 2000), y = (r.f() - 0.5) * 20, p = r.f() * 1000 + 1e-9;
    near(D.sin(x), Math.sin(x), `sin ${x}`); near(D.cos(x), Math.cos(x), `cos ${x}`); near(D.atan2(y, x), Math.atan2(y, x), `atan2 ${y},${x}`); near(D.atan(x), Math.atan(x), `atan ${x}`);
    near(D.exp(y), Math.exp(y), `exp ${y}`); near(D.log(p), Math.log(p), `log ${p}`); near(D.pow(p, y / 10), Math.pow(p, y / 10), `pow ${p}`); near(D.hypot(x, y), Math.hypot(x, y), 'hypot');
  }
  for (const [y, x] of [[0, 1], [0, -1], [1, 0], [-1, 0], [0, 0], [-1e-300, -1]]) near(D.atan2(y, x), Math.atan2(y, x), `atan2 ${y},${x}`);
  assert.equal(D.exp(0), 1); assert.equal(D.exp(-1000), 0); assert.equal(D.log(1), 0); assert.ok(Math.abs(D.wrap(7) - (7 - 2 * Math.PI)) < 1e-15);
});
test('dmath and rng give known exact values', () => { // pins the bits, so a different engine or a changed coefficient fails here
  const v = []; for (let i = -40; i < 40; i++) v.push(D.sin(i * 0.37), D.cos(i * 1.91), D.atan2(i, 7), D.exp(i / 9), D.log(i + 41), D.pow(i + 41, 0.3));
  const r = rng(12345, 3, 7); for (let i = 0; i < 50; i++) v.push(r.u32(), r.f(), r.int(10));
  assert.equal(hashArray(HASH0, v), PIN);
});
const PIN = 4223295848;

test('rng streams differ and repeat', () => {
  const take = (...a) => { const r = rng(...a); return [r.u32(), r.u32(), r.u32()].join(); };
  assert.equal(take(5, 1, 2), take(5, 1, 2)); const seen = new Set(); for (let s = 0; s < 6; s++) for (let i = 0; i < 500; i++) seen.add(take(5, s, i)); assert.equal(seen.size, 3000);
  const r = rng(5, 1, 1); let sum = 0; for (let i = 0; i < 20000; i++) { const f = r.f(); assert.ok(f >= 0 && f < 1); sum += f; } assert.ok(Math.abs(sum / 20000 - 0.5) < 0.01);
  const a = rng(1, 1, 1); a.u32(); const st = a.save(), x = a.u32(), b = rng(2, 2, 2); b.load(st); assert.equal(b.u32(), x);
});
test('session: checked, hashed, compared', () => {
  const a = makeSession({ seed: 7, worldId: 'w' }), b = makeSession({ worldId: 'w', seed: 7 }); assert.equal(sessionHash(a), sessionHash(b)); assert.equal(mismatch(a, b), '');
  assert.equal(mismatch(a, makeSession({ seed: 7, worldId: 'x' })), 'worldId'); assert.notEqual(sessionHash(a), sessionHash(makeSession({ seed: 8, worldId: 'w' })));
  for (const bad of [{ seed: -1 }, { seed: 1.5 }, { density: 4 }, { todStartMin: 1440 }, { todRate: NaN }, { v: 2 }]) assert.throws(() => makeSession(bad));
  const m = makeSession({ todStartMin: 1439, todRate: 60 }); assert.equal(minuteAt(m, 0), 1439); assert.ok(Math.abs(minuteAt(m, 120) - 1) < 1e-9);
});
test('wetness minute counts from the start of the file, past midnight too', () => {
  const s = makeSession({ todStartMin: 1430, todRate: 60 }), w = { wet: { startMin: 1080 } }; assert.equal(wetMinute(w, s, 0), 350); assert.ok(Math.abs(wetMinute(w, s, 1200) - 370) < 1e-9); assert.equal(wetMinute({}, s, 0), 1430);
});
test('event queue: tick then seq, whatever the arrival order', () => {
  const q = createEventQueue(), got = []; for (const [seq, tick] of [[3, 20], [1, 10], [2, 10], [0, 30], [2, 10]]) q.push({ seq, tick, payload: {} });
  q.drain(9, () => got.push('early')); q.drain(20, (e) => got.push(e.seq)); assert.deepEqual(got, [1, 2, 3]); assert.equal(q.size, 1);
});
test('loopback delivers an event once, after the delay', () => {
  const n = createLoopback(), got = []; const off = n.onOrdered((e) => got.push([e.tick, e.type, e.payload.node])); n.step(5); n.send(NET.OCCUPY, { node: 4 });
  for (let t = 6; t < 40; t++) n.step(t); assert.deepEqual(got, [[5 + EVENT_DELAY, 'OCCUPY', 4]]); off(); n.send('X'); for (let t = 40; t < 60; t++) n.step(t); assert.equal(got.length, 1);
});
test('input log round trip and rejection', () => {
  const l = createInputLog(), src = []; for (let i = 0; i < 70000; i++) { const k = cleanInput({ steer: i < 300 ? i : 5, thr: 900, btn: 300 }); src.push(k.steer); l.push(k); }
  const back = [], c = createInputLog(JSON.parse(JSON.stringify(l.runs))); c.replay((i) => { back.push(i.steer); }); assert.equal(c.ticks, 70000); assert.deepEqual(back, src);
  for (const bad of [[1, 2, 3], [0, 0, 0, 0], [1, 200, 0, 0], [1, 0, 0.5, 0], [1, 0, 0, 256], [70000, 0, 0, 0]]) assert.throws(() => createInputLog(bad));
  assert.deepEqual(cleanInput({ steer: NaN, thr: undefined, btn: undefined }), { steer: 0, thr: 0, btn: 0 });
});
test('what is asked of his body is kept beside the inputs, to the last digit, and a number nobody said stays unsaid', () => {
  const l = createInputLog(), src = []; const at = (n) => (n < 5 ? null : { leanTarget: Math.sin(n / 9), heightTarget: 0.3, grabIntent: n > 60 ? 1 : 0, ...(n > 30 && n < 50 ? { turn: 4.9 * Math.cos(n) } : {}) });
  for (let n = 0; n < 90; n++) { const k = cleanInput({ steer: 0, thr: 0, btn: 0, intent: at(n) }); src.push(k.intent && { ...k.intent }); l.push(k); }
  assert.deepEqual(cleanInput({ steer: 0, thr: 0, btn: 0, intent: src[40] }).intent, src[40]); assert.ok(Math.abs(src[40].turn - at(40).turn) < 0.03); assert.ok(!('turn' in src[20])); assert.equal(src[20].foreAftTarget, 18 / 127);
  const { runs, minds } = readMinds(packInputs(l.runs, l.minds)); assert.deepEqual(runs, l.runs); assert.deepEqual([...minds], l.minds);
  const back = []; createInputLog(runs, minds).replay((i) => { back.push(i.intent ? { ...i.intent } : null); }); assert.deepEqual(back, src);
  const plain = createInputLog(); plain.push(cleanInput({ steer: 1 })); plain.push(cleanInput({ steer: 2 })); assert.equal(plain.minds.length, 0); const both = joinMinds([plain, l]); assert.equal(both.length, l.minds.length + 2 * MIND.length); createInputLog([...plain.runs, ...l.runs], both);
  assert.throws(() => createInputLog(l.runs, l.minds.slice(1))); assert.throws(() => createInputLog(l.runs, l.minds.map((v, k) => (k === MIND.length * 9 + 1 ? 200 : v))));
});
test('ticker runs 60 Hz at any frame rate and drops time instead of spiralling', () => {
  for (const fps of [24, 60, 144]) { let n = 0; const t = createTicker(() => n++); for (let i = 0; i < fps * 10; i++) { const a = t.advance(1000 / fps); assert.ok(a >= 0 && a <= 1); } assert.ok(Math.abs(n - 600) <= 1, `${fps}: ${n}`); }
  let n = 0; const t = createTicker(() => n++); t.advance(5000); assert.equal(n, 5); assert.ok(t.dropped > 290);
});

/* full games: every mode, twice, from one input script. Uses whatever wire.js says is real, falling back to the made-up town for the world. */
const F = await loadParts({ stub: ['world', 'city', 'roads', 'sky', 'fx', 'entities', 'trafficView', 'camera', 'input', 'menu', 'hud', 'audio'] });
const data = await F.loadWorld({}), route = makeRoute(F.stubRoutes[0]);
export function newGame(mode, seed = 42) {
  const world = F.createWorld(data), session = makeSession({ seed, worldId: data.worldId }), traffic = F.createTraffic({ graph: data.graph, session, world }), npc = F.createNpc({ graph: data.graph, session, world, traffic });
  return createGame({ parts: { world, graph: data.graph, session, net: createLoopback(), traffic, npc, createBody: F.createBody, createScore: F.createScore }, mode, route });
}
const script = (seed) => { const r = rng(seed, 99, 0), i = { steer: 0, thr: 0, btn: 0 }; let left = 0; return () => { if (left-- <= 0) { left = r.int(50); i.steer = r.int(255) - 127; i.thr = r.int(200) - 60; i.btn = r.int(8) === 0 ? BTN.RESPAWN : r.int(32); } return i; }; };
/// Steer along the route line.
export function rider(route) { const pr = {}, i = { steer: 0, thr: 0, btn: 0 }; let s = 0; return (g) => { const b = g.mode.body.s; route.project(b.x, b.z, Math.max(0, s - 20), s + 60, pr); s = Math.max(s, pr.s); const a = route.at(s + 6 + b.speed), d = D.angDiff(D.atan2(a.z - b.z, a.x - b.x), b.h); i.steer = D.clamp(Math.round(d * 160), -127, 127); i.thr = b.speed > 9 ? -60 : 127; return i; }; }

test('in every mode on a board the body gets what the thumb asks of him, not only the stick', () => {
  const got = []; for (const mode of F.modes.filter((m) => m.meta.kind === 'skater')) {
    const g = newGame(mode), b = g.mode.body, step = b.step; let seen = 0; b.step = function (i, ...more) { if (i.intent && i.intent.leanTarget === 1) seen++; return step.call(this, i, ...more); };
    for (let t = 0; t < 600; t++) g.step({ steer: 0, thr: 0, btn: 0, intent: { leanTarget: 1 } }); got.push([mode.meta.id, seen > 0]);
  }
  assert.ok(got.some((m) => m[0] === 'run') && got.length > 3); assert.deepEqual(got.filter((m) => !m[1]), []);
});
for (const mode of F.modes) {
  test(`${mode.meta.id}: two runs from one input log match at every tick`, () => {
    const a = newGame(mode), b = newGame(mode), sa = script(3), log = createInputLog(); let n = 0;
    for (let t = 0; t < 3600; t++) { const i = cleanInput({ ...sa() }); log.push(i); a.step(i); }
    const c = newGame(mode), hc = []; log.replay((i) => { b.step(i); hc.push(b.hash()); }); log.replay((i) => { c.step(i); assert.equal(c.hash(), hc[n], `tick ${n}`); n++; });
    assert.equal(b.hash(), a.hash()); assert.equal(n, 3600);
  });
  test(`${mode.meta.id}: save, load, carry on gives the same end`, () => {
    const a = newGame(mode), s = script(8), ins = []; for (let t = 0; t < 1500; t++) ins.push({ ...s() }); for (let t = 0; t < 600; t++) a.step(ins[t]);
    a.parts.net.send(NET.OCCUPY, { node: 3 }); for (let t = 600; t < 614; t++) a.step(ins[t]);
    const b = newGame(mode); b.load(JSON.parse(JSON.stringify(a.save()))); assert.equal(b.hash(), a.hash());
    for (let t = 614; t < 1500; t++) { a.step(ins[t]); b.step(ins[t]); } assert.equal(b.hash(), a.hash());
  });
}
test('a scripted rider finishes the hill run with a time, a score and a rank', () => {
  const g = newGame(F.modes.find((m) => m.meta.id === 'run')), drive = rider(route), ev = []; let t = 0; while (!g.mode.done && t++ < 60 * 240) { g.step(drive(g)); ev.push(...g.takeEvents()); }
  assert.ok(g.mode.done, `stopped at ${Math.round(g.mode.status.progress * 100)}%`); const r = g.mode.result; assert.ok(r.timeMs > 30000 && r.timeMs < 200000, `time ${r.timeMs}`); assert.ok('SABCD'.includes(r.rank));
  assert.equal(ev.filter((e) => e.type === 'checkpoint').length, 3); assert.equal(ev.filter((e) => e.type === 'finish').length, 1); assert.equal(ev.filter((e) => e.type === 'start').length, 1);
});
test('leaving the route and pressing reset puts the rider back where they left it', () => {
  const g = newGame(F.modes.find((m) => m.meta.id === 'run')), drive = rider(route); for (let t = 0; t < 1800; t++) g.step(drive(g)); const p = g.mode.status.progress; assert.ok(p > 0.05);
  g.mode.body.place(100, 700, 0, 0); for (let t = 0; t < 90; t++) g.step({ steer: 0, thr: 0, btn: 0 }); assert.equal(g.mode.status.progress, p); g.step({ steer: 0, thr: 0, btn: BTN.RESPAWN });
  const a = route.at(p * route.length), b = g.mode.body.s; assert.ok(D.hypot(a.x - b.x, a.z - b.z) < 1);
});
test('the clock is set before a mode starts, also on a second game', () => {
  let seen = []; const m = { meta: { id: 'x' }, create: (c) => ({ start() { seen.push(c.world.minute); }, step() {}, hash: () => 0 }) }; newGame(m); const g = newGame(m); for (let i = 0; i < 9; i++) g.step({ steer: 0, thr: 0, btn: 0 }); newGame(m); assert.deepEqual(seen, [1260, 1260, 1260]);
});
test('the hill run does not finish by riding straight to the end', () => { // cutting across must not skip the route
  const g = newGame(F.modes.find((m) => m.meta.id === 'run')); for (let t = 0; t < 200; t++) g.step({ steer: 0, thr: 0, btn: 0 }); g.mode.body.place(route.end.x, route.end.z, 0, 0); for (let t = 0; t < 120; t++) g.step({ steer: 0, thr: 0, btn: 0 }); assert.equal(g.mode.done, false);
});
