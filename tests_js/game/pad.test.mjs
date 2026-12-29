/** The controller (ui/pad.js), ridden on the realistic skater as a hand would hold it. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createBody } from '../../site/v3/game/skater/player2.js';
import { createClipView } from '../../site/v3/game/ui/clip.js';
import { createInput } from '../../site/v3/game/ui/input.js';
import { BTN, EV } from '../../site/v3/game/core/const.js';
import { TRICKS } from '../../site/v3/game/sim/tricks.js';
import { createPad, createShake, createNav, reachable, stick, touched, PADS } from '../../site/v3/game/ui/pad.js';

const grade = -0.09, ny = 1 / Math.sqrt(1 + grade * grade);
const world = { minute: 0, surface: (x, z, dx, dz, o) => Object.assign(o, { y: x * grade, nx: -grade * ny, ny, nz: 0, wet: 0, onRoad: true, edge: 0, node: 0 }), collide: (x, z, r, o) => Object.assign(o, { x, z, nx: 0, nz: 0, hits: 0, wedged: false }), nearestRoad: (x) => ({ x, z: 0, tx: 1, tz: 0, edge: 0 }) };
/** c: { lx, ly, rx, ry, rt, lt, b: names of buttons }, axes as a browser gives them: down is positive. */
const gamepad = (c = {}) => { const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })); for (const n of c.b || []) buttons[PADS[n]] = { pressed: true, value: 1 }; for (const [n, i] of [['lt', 6], ['rt', 7]]) if (c[n]) buttons[i] = { pressed: c[n] > 0.5, value: c[n] }; return { connected: true, mapping: 'standard', axes: [c.lx || 0, c.ly || 0, c.rx || 0, c.ry || 0], buttons }; };
function ride(script, { v = 12, ticks = 260, stance = 1 } = {}) {
  const b = createBody(world, 'skater'), p = createPad(), tricks = [], pushes = [], at = []; b.s.stance = stance; b.place(0, 0, 0, v); p.reset(gamepad());
  for (let k = 0; k < ticks; k++) {
    const s = b.s; Object.assign(p.s, { speed: s.speed, air: s.state === 1, sliding: s.state === 2, afoot: !!s.afoot, stance: s.stance, fakie: s.fakie });
    b.step(p.read(gamepad(script(k))), {}, (t, x, y) => { if (t === EV.TRICK) tricks.push(TRICKS[x].name); if (t === EV.PUSH) pushes.push(y); }); assert.notEqual(s.state, 4, `fell at tick ${k}`);
    at.push({ angle: (b.sim.s.slide * 180) / Math.PI, hand: b.sim.bio.s.gloveLoad, fakie: s.fakie, grab: s.grab, speed: s.speed, h: b.sim.bio.s.hCom, z: s.z, turn: b.sim.s.slide });
  }
  return { tricks, pushes, at };
}
const during = (k, a, n) => k >= a && k < a + n, flick = (k, side = 1, at = 20) => (during(k, at, 6) ? side * Math.min(1, (k - at + 1) / 3) : 0);

test('a flick of the right stick breaks the wheels loose, the left one holds the slide and ends it', () => {
  for (const side of [1, -1]) {
    const { at } = ride((k) => ({ rx: flick(k, side), lx: during(k, 18, 80) ? side : 0 }));
    assert.ok(at[70].angle * side > 40, `sliding at ${at[70].angle}`); assert.ok(Math.abs(at[150].angle) < 5, `grips again, ${at[150].angle}`); assert.ok(!at[150].fakie);
  }
});
test('the left stick alone only carves', () => { const { at, tricks } = ride((k) => ({ lx: k > 20 ? 0.6 : 0 })); assert.ok(at.every((q) => Math.abs(q.angle) < 13)); assert.ok(Math.abs(at[200].z) > 3); assert.deepEqual(tricks, []); });
test('low on the right trigger the slide goes on to his hand, and the left one stands him up', () => {
  const { at } = ride((k) => ({ rx: flick(k), lx: during(k, 18, 160) ? 1 : 0, rt: during(k, 5, 95) ? 1 : 0, lt: during(k, 100, 70) ? 1 : 0 }), { v: 16 });
  assert.ok(at[80].hand > 5); assert.ok(at[165].hand < 5 && at[165].h > at[80].h + 0.3);
});
test('kept pushed on into the slide the board comes round: a 180, and longer a 360', () => {
  for (const v of [8, 12, 16]) for (const d of [1, -1]) { // the same push to both sides, on his toes and on his heels
    const { at } = ride((k) => ({ rx: during(k, 20, 46) ? d : 0 }), { v }); assert.ok(at[130].fakie, `half round at ${v} m/s to ${d}`);
    assert.ok(!ride((k) => ({ rx: during(k, 20, 18) ? d : 0 }), { v }).at[130].fakie, `0.3 s is a slide, not a half turn, at ${v} m/s to ${d}`);
  }
  for (const v of [9, 12, 15]) for (const d of [1, -1]) { const { at } = ride((k) => ({ rx: during(k, 20, 100) ? d : 0 }), { v }); assert.ok(at.some((q) => q.fakie) && !at[250].fakie, `all the way round at ${v} m/s to ${d}`); }
});
test('pushed the other way, and at rest, it does not', () => { for (const way of [0, -0.8]) { const { at } = ride((k) => ({ rx: flick(k) + (during(k, 60, 50) ? way : 0), lx: during(k, 18, 110) ? 1 : 0 })); assert.ok(at.every((q) => !q.fakie || q.speed < 2)); } });
test('flicked from one slide into the next, his hand down, the board swings over', () => { // he held on to the old angle, because `turn` was at zero
  for (const v of [12, 15]) for (const side of [1, -1]) { const { at } = ride((k) => ({ rx: flick(k, side) + flick(k, -side, 65), lx: during(k, 18, 45) ? side : during(k, 63, 60) ? -side : 0, rt: 1 }), { v }); assert.ok(Math.min(...at.slice(70, 130).map((q) => q.angle * side)) < -25, `to ${side} at ${v} m/s: ${Math.min(...at.slice(70, 130).map((q) => q.angle * side)).toFixed(0)}`); assert.ok(!at[220].fakie); }
});
test('`turn` goes to the body on every tick, fine near the middle', () => {
  const p = createPad(); p.reset(gamepad()); Object.assign(p.s, { speed: 12 }); for (let k = 0; k < 3; k++) assert.equal(p.read(gamepad()).intent.turn, 0);
  p.read(gamepad({ rx: 1 })); assert.equal(p.view.slide, 1); p.s.sliding = true; let i; for (let k = 0; k < 20; k++) i = p.read(gamepad({ lx: 1 })); assert.equal(i.intent.turn, 0);
  i = p.read(gamepad({ lx: 1, rx: 0.4 })); assert.ok(i.intent.turn > 0 && i.intent.turn < 0.8); i = p.read(gamepad({ lx: 1, rx: -1 })); assert.equal(i.intent.turn, -5);
});
test('down and a flick is an ollie or the flip it points at, mirrored for a regular rider', () => {
  const pop = (x, y, opt) => ride((k) => (during(k, 20, 20) ? { ry: 1 } : during(k, 42, 8) ? { rx: x, ry: y } : {}), { ticks: 140, ...opt }).tricks;
  assert.deepEqual(pop(0, -1), ['Ollie']); assert.deepEqual(pop(0.7, -0.7), ['Kickflip']); assert.deepEqual(pop(-0.7, -0.7), ['Heelflip']); assert.deepEqual(pop(1, 0), ['Pop shove-it']); assert.deepEqual(pop(-1, 0), ['360 flip']);
  assert.deepEqual(pop(-0.7, -0.7, { stance: -1 }), ['Kickflip']); assert.deepEqual(ride((k) => (during(k, 42, 8) ? { ry: -1 } : {}), { ticks: 140 }).tricks, ['Ollie']);
  const rim = (k) => { const a = Math.PI - (k - 39) * 0.4; return { rx: Math.sin(a), ry: -Math.cos(a) }; }; // round the edge, past the side
  assert.deepEqual(ride((k) => (during(k, 20, 20) ? { ry: 1 } : during(k, 40, 6) ? rim(k) : during(k, 46, 6) ? { rx: 0.7, ry: -0.7 } : {}), { ticks: 140 }).tricks, ['Kickflip']);
  assert.deepEqual(ride((k) => (during(k, 20, 20) || during(k, 50, 8) ? { ry: 1 } : during(k, 42, 6) ? { ry: -1 } : {}), { ticks: 140 }).tricks, ['Impossible']);
  assert.deepEqual(ride((k) => (during(k, 20, 20) ? { ry: 1 } : during(k, 42, 8) ? { ry: -1 } : { lx: during(k, 45, 55) ? 1 : 0 }), { ticks: 140 }).tricks, ['180']);
});
test('A pushes, harder the longer it is held, and again and again; X with the other foot', () => {
  const tap = ride((k) => ({ b: during(k, 10, 3) ? ['A'] : [] }), { v: 0 }), held = ride((k) => ({ b: k >= 10 ? ['A'] : [] }), { v: 0 });
  assert.equal(tap.pushes.length, 1); assert.ok(held.pushes.length > 2 && held.at.at(-1).speed > tap.at.at(-1).speed + 1);
  const p = createPad(); p.reset(gamepad()); assert.equal(p.read(gamepad({ b: ['X'] })).btn, BTN.GRAB | BTN.SLIDE); p.reset(gamepad()); p.s.stance = -1; assert.equal(p.read(gamepad({ b: ['X'] })).btn, BTN.GRAB | BTN.BOOST);
});
test('RB in a slide is a hand on the board, and the right stick says where', () => {
  const { at } = ride((k) => ({ rx: flick(k), ry: during(k, 85, 40) ? -1 : 0, lx: during(k, 18, 130) ? 1 : 0, b: during(k, 55, 80) ? ['RB'] : [] }), { v: 16 }); assert.ok(at[75].grab); assert.ok(at[110].grab && at[110].grab !== at[75].grab);
});
test('what is held when the game goes on means nothing until it is let go', () => {
  const p = createPad(), c = { rx: 1, rt: 1, b: ['A'] }; p.reset(gamepad(c)); p.s.speed = 10; let i; for (let k = 0; k < 5; k++) i = p.read(gamepad(c)); assert.equal(i.btn, 0); assert.equal(i.thr, 0); assert.equal(p.view.slide, 0);
  p.read(gamepad()); assert.ok(p.read(gamepad({ b: ['A'] })).btn & BTN.GRAB);
});
test('dead zone, and what counts as being used', () => { assert.deepEqual(stick(0.08, -0.08), [0, 0]); assert.deepEqual(stick(1, 0), [1, 0]); assert.ok(!touched(gamepad({ lx: 0.1 })) && touched(gamepad({ lx: 0.5 })) && touched(gamepad({ b: ['LS'] })) && !touched(null)); });
test('it shakes near the edge of grip, in a slide and on landing, and only where it can', () => {
  const said = [], gp = { vibrationActuator: { playEffect: (kind, o) => { said.push(o); return Promise.resolve(); } } }, q = createShake(); q.frame(gp, { state: 0, near: 0 }, 0); assert.equal(said.length, 0);
  q.frame(gp, { state: 0, near: 1 }, 100); q.frame(gp, { state: 2, speed: 15 }, 300); q.frame(gp, { state: 1 }, 500); q.frame(gp, { state: 0 }, 510); assert.equal(said.length, 3); assert.ok(said[2].strongMagnitude > 0.5); assert.equal(q.frame(gp, { state: 2 }, 900, false), null); assert.equal(q.frame({}, { state: 2 }, 900), null);
});

/** The page around it, as little as createInput needs. */
function page() {
  const on = {}, frames = [], add = (n, f) => { (on[n] ||= []).push(f); }, body = { dataset: {} }; let gp = null;
  const doc = { body, addEventListener: add, removeEventListener() {} }, win = { document: doc, navigator: { getGamepads: () => (Array.isArray(gp) ? gp : [gp]) }, location: { search: '' }, localStorage: { getItem: () => null, setItem() {} }, performance: { now: () => 0 }, addEventListener: add, removeEventListener() {}, requestAnimationFrame: (f) => frames.push(f), cancelAnimationFrame() {} };
  return { win, doc, body, hold: (c) => { gp = c && gamepad(c); }, plug: (...list) => { gp = list; }, frame: () => { for (const f of frames.splice(0)) f(); }, send: (n, e = {}) => { for (const f of on[n] || []) f({ preventDefault() {}, ...e }); } };
}
test('on the page: the last thing used steers, B gets off or out, Menu pauses, and a lost controller pauses too', () => {
  const g = page(); let paused = 0, out = 0; const input = createInput({ win: g.win, doc: g.doc, root: g.body, pads: true, slides: true, sim2: true, onPause: () => paused++, onExit: () => out++ }), press = (b) => { g.hold({}); input.read(); g.hold({ b: [b] }); return input.read(); };
  g.hold({}); input.show(true); g.frame(); assert.equal(g.body.dataset.dfPad, ''); g.hold({ lx: 1 }); g.frame(); assert.equal(g.body.dataset.dfPad, 'on'); assert.equal(input.read().steer, 127); assert.equal(input.read().intent.leanTarget, 1);
  g.send('keydown', { code: 'KeyA' }); assert.equal(g.body.dataset.dfPad, ''); assert.ok(input.read().steer < 0); g.send('keyup', { code: 'KeyA' }); g.hold({}); g.frame(); g.frame(); g.hold({ lx: 1 }); g.frame(); g.hold({}); input.read();
  input.walks(true); assert.equal(press('B').btn, BTN.HOLD | BTN.HORN); press('MENU'); g.frame(); assert.equal(paused, 1); g.frame(); assert.equal(paused, 1);
  input.show(true, 'bus'); input.exits('out'); press('B'); assert.equal(out, 1); g.hold({ rt: 1 }); assert.equal(input.read().thr, 127); assert.equal(press('X').btn, BTN.GRAB); assert.equal(press('LS').btn, BTN.HORN);
  g.hold(null); g.send('gamepaddisconnected'); assert.equal(paused, 2); assert.equal(g.body.dataset.dfPad, ''); input.destroy(); assert.ok(!('dfPad' in g.body.dataset));
});
test('without it the plain gamepad stays as it was', () => { const g = page(), input = createInput({ win: g.win, doc: g.doc, root: g.body, slides: true }); g.hold({}); input.show(true); g.hold({ b: ['B'] }); assert.equal(input.read().btn, BTN.JUMP); assert.ok(!('dfPad' in g.body.dataset)); });

const skating = (g, o = {}) => { const input = createInput({ win: g.win, doc: g.doc, root: g.body, pads: true, slides: true, sim2: true, ...o }); input.show(true); return input; };
test('a controller nobody has a map of leaves the keys alone, and so does a stick held while the hand goes to the keys', () => {
  const g = page(), odd = { ...gamepad(), mapping: '', axes: [0, 0, -1, 0, 0, -1] }; g.plug(odd); const input = skating(g); g.frame(); assert.equal(g.body.dataset.dfPad, '');
  g.send('keydown', { code: 'KeyA' }); g.frame(); g.frame(); assert.equal(g.body.dataset.dfPad, ''); assert.ok(input.read().steer < 0);
  g.plug(gamepad({ lx: 0.6 })); g.frame(); assert.equal(g.body.dataset.dfPad, 'on'); g.send('keydown', { code: 'KeyA' }); g.frame(); g.frame(); assert.equal(g.body.dataset.dfPad, ''); g.plug(gamepad({ lx: 0.6, b: ['A'] })); g.frame(); assert.equal(g.body.dataset.dfPad, 'on');
});
test('of two controllers the one touched last steers, shakes and is missed', () => {
  const g = page(), shook = [0, 0], vib = (i) => ({ playEffect() { shook[i]++; return Promise.resolve(); } }), two = (a, b) => g.plug(a && { ...gamepad(a), vibrationActuator: vib(0) }, b && { ...gamepad(b), vibrationActuator: vib(1) }); let paused = 0;
  two({}, {}); const input = skating(g, { onPause: () => paused++ }); two({}, { lx: 1 }); g.frame(); assert.equal(input.read().steer, 127);
  input.frame({ state: 2, speed: 15, h: 0 }); assert.deepEqual(shook, [0, 1]);
  two({ lx: -1 }, { lx: 1 }); g.frame(); assert.equal(input.read().steer, -127); two({ lx: -1 }, null); g.send('gamepaddisconnected'); assert.equal(paused, 0); two(null, {}); g.send('gamepaddisconnected'); assert.equal(paused, 1); assert.equal(g.body.dataset.dfPad, '');
});
test('Menu pauses as the first thing pressed, once, and not with the press that closed the menu', () => {
  const g = page(); let paused = 0; g.hold({}); const input = skating(g, { onPause: () => { paused++; input.show(false); } }); g.frame(); g.hold({ b: ['MENU'] }); g.frame(); assert.equal(paused, 1);
  g.hold({}); g.frame(); g.hold({ b: ['MENU'] }); input.show(true); g.frame(); g.frame(); assert.equal(paused, 1); g.hold({}); g.frame();
  g.send('keydown', { code: 'KeyW' }); g.hold({ b: ['MENU'] }); g.frame(); assert.equal(paused, 2);
});
test('on a page of buttons: one step a press, the left stick too, and nothing that was held when it opened', () => {
  const g = page(); g.body.dataset.dfPad = 'on'; const nav = createNav(g.win, g.doc, { again: true }), at = (c, t = 0) => { g.hold(c); return nav.read(t); }; nav.arm();
  assert.deepEqual(at({ b: ['A'], lx: 1 }, 5000), { move: 0, side: 0, press: false, back: false, scroll: 0 }); at({});
  assert.ok(at({ b: ['A'] }).press && !at({ b: ['A'] }).press); at({}); assert.equal(at({ ly: 1 }).move, 1); assert.equal(at({ ly: 1 }).move, 0); assert.equal(at({ ly: -1 }).move, -1); assert.ok(at({ b: ['MENU'] }).back); at({}); assert.equal(at({ ry: 1 }).scroll, 1);
  assert.equal(at({ lx: 1, ly: 0.7 }, 100).side, 1); assert.equal(at({ lx: 1 }, 300).side, 0); assert.equal(at({ lx: 1 }, 600).side, 1); assert.equal(at({ lx: 1 }, 650).side, 0);
});
test('what is in a closed fold can not be reached, the line that opens it can', () => {
  const fold = { parentElement: { closest: () => null } }, b = (tagName, closed, more) => ({ tagName, tabIndex: 0, disabled: false, parentElement: fold, closest: (q) => (q[0] === 'd' && closed ? fold : null), ...more });
  assert.ok(reachable(b('INPUT', false)) && reachable(b('SUMMARY', true))); assert.ok(!reachable(b('INPUT', true)) && !reachable(b('BUTTON', false, { disabled: true })) && !reachable(b('BUTTON', false, { tabIndex: -1 })));
});
/** Just enough of a page for the clip screen: every selector finds one node, and the buttons are given. */
function clipPage() {
  const g = page(), said = [], doc = g.doc; doc.defaultView = g.win; doc.activeElement = null;
  const node = (name) => { const found = {}, n = { name, dataset: {}, style: {}, tagName: 'BUTTON', tabIndex: 0, hidden: false, classList: { toggle() {} }, on: {}, addEventListener: (t, f) => { n.on[t] = f; }, setAttribute() {}, appendChild() {}, append() {}, closest: () => null, querySelector: (q) => (found[q] ||= node(q)), querySelectorAll: () => [], contains: (o) => !!o && (o === n || (n.list || []).includes(o)), focus() { doc.activeElement = n; }, click() { said.push(`click ${name}`); } }; return n; };
  let el = null; doc.createElement = () => (el = node('clip')); const on = Object.fromEntries(['toggle', 'seek', 'trim', 'camera', 'make', 'cancel', 'share', 'save', 'close'].map((k) => [k, (...a) => said.push([k, ...a].join(' '))]));
  const view = createClipView({ doc, root: node('root'), on }); el.list = [node('Done'), node('Play'), Object.assign(node('start'), { dataset: { end: 'a' } })]; el.querySelectorAll = () => el.list; view.show({ n: 600, a: 0, b: 599 });
  return { g, view, said, doc, press: (b) => { said.length = 0; g.hold({}); view.frame(0, false); g.hold({ b }); view.frame(0, false); return said.join(); } };
}
test('the clip screen: B and Menu leave it, A plays or presses, left and right go through the film or move an end', () => {
  const c = clipPage(); c.g.body.dataset.dfPad = 'on'; assert.equal(c.press(['A']), 'toggle'); assert.equal(c.press(['B']), 'close'); assert.equal(c.press(['MENU']), 'close');
  const [D, R] = [13, 15].map((i) => { PADS[`_${i}`] = i; return `_${i}`; }); assert.equal(c.press([R]), 'seek  60'); c.press([D]); assert.equal(c.doc.activeElement.name, 'Done'); assert.equal(c.press(['A']), 'click Done');
  c.press([D]); c.press([D]); assert.equal(c.doc.activeElement.name, 'start'); assert.equal(c.press([R]), 'trim 15 599 15'); for (const k of [D, R]) delete PADS[k];
  delete c.g.body.dataset.dfPad; assert.equal(c.press(['B']), '');
});
