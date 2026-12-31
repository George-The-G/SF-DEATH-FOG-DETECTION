/* George, 2026-12-31: wheels with lips are harder to kick out. On boards of his own a slow swipe leaves it to the wheels whether he slides; a quick one always kicks them out. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { slide } from '../../site/v3/game/open/rides.js';
import { freshBuild, lipped } from '../../site/v3/game/skater/workshop.js';
import { freshWish, readWish, SOFTER } from '../../site/v3/game/skater/slide_sense.js';

const board = (lip, shape) => { const b = freshBuild(shape); b.wheels.lip = lip; Object.assign(b.wheels, lipped(b.wheels)); return b; };
const share = (lip, times) => { let n = 0, all = 0; for (const shape of ['none', 'single', 'double']) for (const v of [9, 13, 17]) for (const ms of times) { all++; n += slide({ build: board(lip, shape), lb: 200 }, { v, side: 1, px: 80, up: 0, ms }).slid / 100; } return n / all; };

test('the sharper the lip, the quicker the swipe it takes to kick the wheels out', () => {
  const [square, beveled, round] = ['square', 'beveled', 'round'].map((lip) => share(lip, [140, 150, 160])); assert.ok(square < beveled - 0.15 && beveled <= round, `${square} ${beveled} ${round}`);
});
test('a quick swipe kicks out any of them', () => { for (const lip of ['square', 'round']) assert.equal(share(lip, [90, 110]), 1, lip); });
test('only slow swipes on a board of his own kick more softly', () => {
  const kick = (k, own) => readWish(freshWish(), { leanTarget: 1, kickUrgency: k }, 12, own).kick; assert.equal(kick(1, true), 1); assert.equal(kick(0.6, false), 0.6); assert.ok(kick(0.6, true) < 0.6); assert.equal(kick(0.32, true), SOFTER.least);
  let was = 0; for (let k = 0.31; k <= 1; k += 0.03) { const now = kick(k, true); assert.ok(now >= was && now <= k); was = now; }
});
