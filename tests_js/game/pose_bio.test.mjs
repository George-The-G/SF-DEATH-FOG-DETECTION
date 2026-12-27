import test from 'node:test';
import assert from 'node:assert/strict';
import { createPose } from '../../site/v3/game/render/pose.js';
import { J } from '../../site/v3/game/render/rig.js';
import { createSim2 } from '../../site/v3/game/skater/sim2.js';
import { ZERO_INTENT } from '../../site/v3/game/skater/biomech.js';
import { PRESETS, mountBoard } from '../../site/v3/game/skater/hardware.js';
import { createThumb } from '../../site/v3/game/ui/thumb.js';
import { hardwareForGear, FRESH } from '../../site/v3/game/open/gear.js';

const hill = { y: () => 200, at: () => ({ y: 200, gx: -0.09, gz: 0, lift: 0 }), halfW: 500 };

test('upgraded pose.js directly consumes sim2 p.bio across tuck, airbrake, carve, and glove-down without leg hyper-extension', () => {
  const sim = createSim2(hill, { hardware: PRESETS.ryan_zm1 });
  const pose = createPose();
  const mem = { j: new Float32Array(51) };
  const frame = {};

  const runPhase = (intent, ticks) => {
    let maxShort = 0;
    for (let t = 0; t < ticks; t++) {
      sim.stepIntent(intent);
      sim.show(frame);
      pose(mem, frame, 1 / 60, frame.slide);
      maxShort = Math.max(maxShort, pose.facts.short);
    }
    return {
      hipY: mem.j[J.HIPS * 3 + 1],
      headY: mem.j[J.HEAD * 3 + 1],
      handN: [mem.j[J.HANDN * 3], mem.j[J.HANDN * 3 + 1], mem.j[J.HANDN * 3 + 2]],
      handT: [mem.j[J.HANDT * 3], mem.j[J.HANDT * 3 + 1], mem.j[J.HANDT * 3 + 2]],
      maxShort,
    };
  };

  sim.place(0, 0, 0, 15);
  const tuck = runPhase({ ...ZERO_INTENT, heightTarget: 0.04, foreAftTarget: 0.45 }, 50);
  const airbrake = runPhase({ ...ZERO_INTENT, heightTarget: 1.0, foreAftTarget: -0.1 }, 50);
  const glove = runPhase({ ...ZERO_INTENT, leanTarget: 0.96, heightTarget: 0.05, gloveIntent: 1.0 }, 70);

  assert.ok(tuck.hipY < airbrake.hipY - 0.25, `tuck hipY (${tuck.hipY.toFixed(2)}) must be much lower than airbrake (${airbrake.hipY.toFixed(2)})`);
  assert.ok(tuck.headY < airbrake.headY - 0.35, `tuck headY (${tuck.headY.toFixed(2)}) must be much lower than airbrake (${airbrake.headY.toFixed(2)})`);
  assert.ok(Math.min(glove.handN[1], glove.handT[1]) < 0.22, `glove-down should place inside hand near road (got ${Math.min(glove.handN[1], glove.handT[1]).toFixed(2)}m)`);
  assert.ok(tuck.maxShort < 0.015 && airbrake.maxShort < 0.015 && glove.maxShort < 0.015,
    `post-spring leg projection must prevent hyper-extension (short: ${tuck.maxShort.toFixed(4)}, ${airbrake.maxShort.toFixed(4)}, ${glove.maxShort.toFixed(4)})`);
});

test('phone one-thumb intent() maps continuously to sim2 PoseIntent (carve, tuck, airbrake, flick kick) and gear.hardwareForGear() maps presets', () => {
  const th = createThumb({ rise: true });
  th.size(390, 844, 675);
  th.down(1, 195, 760, 0);
  // Forward -> deep tuck
  th.move(1, 195, 690, 60);
  const tuckIn = th.intent(60, 14);
  assert.ok(tuckIn.heightTarget < 0.2, `thumb forward should drop into tuck, got h=${tuckIn.heightTarget.toFixed(2)}`);
  // Fast lateral swipe -> high leanTarget + continuous kickUrgency (no SLIDE toggle!)
  th.move(1, 280, 725, 110);
  const flickIn = th.intent(110, 14);
  assert.ok(flickIn.leanTarget > 0.7 && flickIn.kickUrgency > 0.4, `fast swipe should raise lean (${flickIn.leanTarget.toFixed(2)}) and kick (${flickIn.kickUrgency.toFixed(2)})`);
  // Pull straight back -> upright airbrake
  th.move(1, 195, 835, 250);
  const brakeIn = th.intent(250, 14);
  assert.ok(brakeIn.heightTarget > 0.9, `thumb back should stand tall into airbrake, got h=${brakeIn.heightTarget.toFixed(2)}`);

  // Gear UI -> full hardware specs
  const raceHw = mountBoard(hardwareForGear({ ...FRESH, board: 'race', trucks: 0.5, rebound: 0.7 }, 0.15));
  const cruiserHw = mountBoard(hardwareForGear({ ...FRESH, board: 'plain', trucks: 0.2, rebound: 0.4 }, 0.75));
  assert.ok(raceHw.front.angleDeg === 55 && raceHw.rear.angleDeg === 20);
  assert.ok(cruiserHw.front.angleDeg === 50 && cruiserHw.rear.angleDeg === 50);
  assert.ok(raceHw.wheel.muPeak > cruiserHw.wheel.muPeak, 'grippy race wheels must have higher peak mu than slidy cruiser');
  const adrienHw = mountBoard(hardwareForGear({ ...FRESH, realPreset: 'adrien_ap1' }));
  assert.equal(adrienHw.id, 'adrien_ap1');
});
