/** Animations playground & journal integrity test: verifies 100% coverage of POSES, FRAMES, TRACKS, MOVES, SHAPES, TRICKS,
    computeMetrics() sign/fakie correctness, every clip across stances/fakie/slopes/bus-step/shownSlide with finite joints,
    and up-to-date journal notes. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { POSES, createRig, stepRig } from '../../site/v3/game/render/rig.js';
import { FRAMES, TRACKS } from '../../site/v3/game/render/frames.js';
import { MOVES, HOLDS, SHAPES } from '../../site/v3/game/render/moves.js';
import { createWalk, stepWalk } from '../../site/v3/game/render/walk.js';
import { shownSlide } from '../../site/v3/game/render/entities.js';
import { TRICKS } from '../../site/v3/game/sim/tricks.js';
import { CLIPS, EXPECTED_MOVES, POSE_LIBRARY, TRACK_LIST, SHAPE_LIST, HOLD_LIST, CLIP_BY_ID, computeMetrics } from '../../site/v3/animations/catalog.js';
import { NOTES, notes, readJournal } from '../../tools/play/journal.mjs';

const DT = 1 / 60;

test('pose library covers every single pose in POSES (27) and FRAMES (57)', () => {
  const names = new Set(POSE_LIBRARY.map((p) => p.name));
  for (const k of Object.keys(POSES)) assert.ok(names.has(k), `missing POSES.${k}`);
  for (const k of Object.keys(FRAMES)) assert.ok(names.has(k), `missing FRAMES.${k}`);
  assert.equal(POSE_LIBRARY.length, Object.keys(POSES).length + Object.keys(FRAMES).length);
});

test('catalog clips cover every TRACK, MOVE, HOLD, and SHAPE', () => {
  const clipTracks = new Set(CLIPS.map((c) => c.track).filter(Boolean));
  for (const k of Object.keys(TRACKS)) assert.ok(clipTracks.has(k), `missing clip for TRACKS.${k}`);
  assert.equal(TRACK_LIST.length, Object.keys(TRACKS).length);

  const clipMoves = new Set(CLIPS.map((c) => c.move).filter(Boolean));
  for (const k of Object.keys(MOVES)) assert.ok(clipMoves.has(k), `missing clip for MOVES.${k}`);
  assert.deepEqual([...HOLD_LIST].sort(), Object.keys(HOLDS).sort());
  assert.deepEqual([...SHAPE_LIST].sort(), Object.keys(SHAPES).sort());
});

test('expected moves matrix references valid clips and maps every scored trick', () => {
  const mappedTricks = new Set();
  for (const m of EXPECTED_MOVES) {
    assert.ok(['live', 'beta', 'partial', 'missing'].includes(m.status), `${m.id}: bad status ${m.status}`);
    if (m.clipId) assert.ok(CLIP_BY_ID[m.clipId], `${m.id}: unknown clipId ${m.clipId}`);
    if (m.trickIds) for (const id of m.trickIds) mappedTricks.add(id);
  }
  for (let id = 0; id < TRICKS.length; id++) {
    if (TRICKS[id]) assert.ok(mappedTricks.has(id), `TRICKS[${id}] (${TRICKS[id].name}) not covered in EXPECTED_MOVES`);
  }
});

test('computeMetrics reports positive authored foot angles and handles regular/switch', () => {
  for (const stance of [1, -1]) {
    for (const fakie of [false, true]) {
      const m = createRig(true);
      const { p, name } = CLIP_BY_ID.ride.sample(0, { stance, fakie, grade: 0 });
      for (let i = 0; i < 60; i++) stepRig(m, p, name, DT, 0);
      const mt = computeMetrics(m.j, stance, fakie);
      assert.ok(Math.abs(mt.fFoot - 45) < 3, `stance=${stance} fakie=${fakie} fFoot=${mt.fFoot}`);
      assert.ok(Math.abs(mt.bFoot - 74) < 3, `stance=${stance} fakie=${fakie} bFoot=${mt.bFoot}`);
    }
  }
});

test('slope sign matches groundAt(x) = -x * grade', () => {
  const pos = CLIP_BY_ID.ride.sample(0, { stance: 1, fakie: false, grade: 0.12 }).p;
  const neg = CLIP_BY_ID.ride.sample(0, { stance: 1, fakie: false, grade: -0.12 }).p;
  assert.ok(pos.pitch < 0, 'positive downhill grade must give negative pitch');
  assert.ok(neg.pitch > 0, 'negative uphill grade must give positive pitch');
});

test('every clip runs cleanly in goofy/regular, switch, slopes, bus-step, and shownSlide with finite joints', () => {
  const configs = [
    { stance: 1, fakie: false, grade: 0.1, rise: 0 },
    { stance: -1, fakie: true, grade: -0.1, rise: 0.2 },
  ];
  for (const clip of CLIPS) {
    const steps = clip.id === 'still' ? 240 : 40;
    const stepDt = clip.id === 'still' ? 0.1 : DT;
    for (const cfg of configs) {
      for (const more of [false, true]) {
        const rig = createRig(more);
        const wk = createWalk();
        let dist = 0;
        for (let i = 0; i < steps; i++) {
          const t = (i / Math.max(1, steps - 1)) * clip.duration;
          const { p, name, walkSpeed } = clip.sample(t, cfg);
          if (walkSpeed) dist += walkSpeed * stepDt;
          const stepP = p.move ? { ...p, x: dist } : p;
          if (stepP.move) {
            stepWalk(wk, stepP, stepDt, { road: () => 0, scale: 1, stance: cfg.stance, fresh: i === 0, start: () => [0, 0, 0, 0] });
            rig.walk = wk;
          }
          stepRig(rig, stepP, name, stepDt, shownSlide(stepP.slide || 0));
          assert.ok(rig.j.every(Number.isFinite), `${clip.id} (more=${more}, stance=${cfg.stance}, fakie=${cfg.fakie}) NaN/Inf at t=${t}`);
        }
      }
    }
  }
});

test('animation journal compiles cleanly and matches site/v3/play/notes.json', () => {
  const anim = readJournal('animation');
  assert.ok(anim.classic, 'missing docs/journal/animation/classic.md');
  assert.ok(anim.frames, 'missing docs/journal/animation/frames.md');
  assert.deepEqual(JSON.parse(readFileSync(NOTES, 'utf8')), notes(), 'run: node tools/play/journal.mjs');
});
