/* The wheel wear icon (site/v3/game/ui/wear.js) and wheels that don't wear (open/garage.js, setWears). */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '../../site/v3/game/skater/workshop.js';
import { createGarage } from '../../site/v3/game/open/garage.js';
import { createBench } from '../../site/v3/game/open/bench.js';
import { wearState, wheelPath } from '../../site/v3/game/ui/wear.js';
import { mount } from '../../site/v3/game/open/rides.js';
import { newThumb } from '../../site/v3/game/ui/hand.js';
import { BTN } from '../../site/v3/game/core/const.js';

const worn = (o) => { const b = W.freshBuild('single'); for (const q of b.worn) Object.assign(q, o); return b; };
/* a few slides with the thumb */
function slides(b) {
  const bs = b.sim.s; for (let n = 0; n < 3; n++) { const f = 14 / Math.max(1, bs.speed); bs.vx *= f; bs.vz *= f; bs.speed = 14; const th = newThumb(); th.stance = 1; th.size(390, 844, 590, 1); th.down(1, 195, 690, 0);
    for (let k = 1; k < 200; k++) { const t = (k * 1000) / 60; if (t < 2600) th.move(1, 195 + (n & 1 ? -100 : 100), 690, t); else if (t < 2620) th.up(1, t); th.feel(b.s.air > 0, b.s.on); const i = th.read(t); b.step({ steer: i.steer, thr: i.thr, btn: i.btn & ~BTN.RESPAWN, intent: th.intent(t, bs.speed) }, {}, () => {}); } }
}

test('the icon reads the worst wheel: new, then worn, flat spotted, cored', () => {
  const b = W.freshBuild('single'), say = (o) => wearState(b, worn(o).worn);
  assert.deepEqual(say({}), { left: 1, flat: false, word: 'New', tone: '' });
  const lipped = say({ in: 3, out: 3 }); assert.ok(lipped.left < 1 && lipped.left > 0.6 && lipped.tone === '', `${lipped.left} ${lipped.word}`);
  assert.equal(say({ flat: 1 }).word, 'Flat spot'); assert.equal(say({ flat: 1 }).tone, 'warn');
  const gone = say({ in: 32, out: 32 }); assert.equal(gone.word, 'Cored'); assert.equal(gone.tone, 'bad'); assert.equal(gone.left, 0);
  const one = worn({}).worn; one[2].in = one[2].out = 5; assert.ok(wearState(b, one).left < 0.9, 'one bad wheel counts');
  assert.ok(wheelPath({ left: 1, flat: false }).includes('a15 15')); assert.notEqual(wheelPath({ left: 1, flat: true }), wheelPath({ left: 1, flat: false }));
});

test('wear off: new wheels every ride, nothing recorded, and what was worn comes back with wear on', () => {
  const g = createGarage(null); g.begin('single'); g.wear({ set: g.riding.sets, worn: worn({ in: 4, out: 4, flat: 1 }).worn }); const had = structuredClone(g.riding.worn);
  assert.ok(g.wears && !g.own.fresh);
  g.setWears(false); assert.equal(g.own.fresh, true); assert.deepEqual(g.own.build.worn, W.newWheels()); assert.deepEqual(g.riding.worn, had);
  assert.equal(g.wear({ set: g.riding.sets, worn: worn({ in: 9 }).worn }), false);
  assert.equal(createGarage(JSON.parse(JSON.stringify(g.data))).wears, false, 'remembered');
  g.setWears(true); assert.deepEqual(g.own.build.worn, had); assert.ok(!('fresh' in g.data));
});

test('wheels that do not wear stay new through slides, are kept so in a saved ride, and are sound online', () => {
  const build = W.freshBuild('single'), b = mount({ build, lb: 200, fresh: true }, 0.07, 14), w = mount({ build, lb: 200 }, 0.07, 14);
  assert.equal(b.own[1], 2); assert.equal(w.own[1], 1); assert.ok(W.soundOwn(JSON.parse(JSON.stringify(b.own))));
  slides(b); slides(w);
  assert.ok(w.sim.board.worn.some((q) => q.s0 + q.s5 + q.s11 > 0), 'the others wore');
  for (const q of b.sim.board.worn) for (const k in q) if (k !== 'skin') assert.equal(q[k], 0, k);
  assert.equal(b.wear, null, 'nothing for its owner to keep');
  const on = mount({ build, lb: 200 }, 0.07, 14); on.load(b.save()); assert.equal(on.hash(), b.hash()); slides(on); slides(b); assert.equal(on.hash(), b.hash());
});

test('the board page offers it only where asked to', () => {
  const g = createGarage(null); g.begin('single');
  assert.ok(!createBench({ garage: g, redraw() {} }).html().includes('Wheel wear'));
  const bench = createBench({ garage: g, redraw() {}, wearOption: true }); assert.ok(bench.html().includes('Wheel wear'));
  bench.click({ dataset: { do: 'wear', v: 'off' } }); assert.equal(g.wears, false); assert.ok(bench.html().includes('always new'));
});

test('where the choice is not offered wheels wear, and the choice stays kept', () => {
  const g = createGarage(null); g.begin('single'); g.setWears(false); g.offer(false);
  assert.ok(g.wears && !g.own.fresh); assert.equal(g.data.fresh, true); g.offer(true); assert.equal(g.own.fresh, true);
});
