/** Animations playground & journal integrity test: verifies 100% coverage of POSES, FRAMES, TRACKS, MOVES, TRICKS,
    valid execution of every clip through both classic (27-pose) and frames (84-pose) rigs, and up-to-date journal notes. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { POSES, createRig, stepRig } from '../../site/v3/game/render/rig.js';
import { FRAMES, TRACKS } from '../../site/v3/game/render/frames.js';
import { MOVES, HOLDS } from '../../site/v3/game/render/moves.js';
import { createWalk, stepWalk } from '../../site/v3/game/render/walk.js';
import { TRICKS } from '../../site/v3/game/sim/tricks.js';
import { CLIPS, EXPECTED_MOVES, POSE_LIBRARY, TRACK_LIST, HOLD_LIST, CLIP_BY_ID } from '../../site/v3/animations/catalog.js';
import { NOTES, notes, readJournal } from '../../tools/play/journal.mjs';

test('pose library covers every single pose in POSES (27) and FRAMES (57)', () => {
  const names = new Set(POSE_LIBRARY.map((p) => p.name));
  for (const k of Object.keys(POSES)) assert.ok(names.has(k), `missing POSES.${k}`);
  for (const k of Object.keys(FRAMES)) assert.ok(names.has(k), `missing FRAMES.${k}`);
  assert.equal(POSE_LIBRARY.length, Object.keys(POSES).length + Object.keys(FRAMES).length);
});

test('catalog clips cover every TRACK and every on-foot MOVE and HOLD', () => {
  const clipTracks = new Set(CLIPS.map((c) => c.track).filter(Boolean));
  for (const k of Object.keys(TRACKS)) assert.ok(clipTracks.has(k), `missing clip for TRACKS.${k}`);
  assert.equal(TRACK_LIST.length, Object.keys(TRACKS).length);

  const clipMoves = new Set(CLIPS.map((c) => c.move).filter(Boolean));
  for (const k of Object.keys(MOVES)) assert.ok(clipMoves.has(k), `missing clip for MOVES.${k}`);
  for (const k of Object.keys(HOLDS)) assert.ok(HOLD_LIST.includes(k), `missing hold ${k}`);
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

test('every clip runs cleanly through both classic and frames rigs with finite joints', () => {
  for (const clip of CLIPS) {
    for (const more of [false, true]) {
      const rig = createRig(more);
      const wk = createWalk();
      for (let i = 0; i < 30; i++) {
        const t = (i / 29) * clip.duration;
        const { p, name } = clip.sample(t, { stance: 1, fakie: false, pitch: 0.06, rise: 0 });
        if (p.move) {
          stepWalk(wk, p, 1 / 60, { road: () => 0, scale: 1, stance: 1, fresh: i === 0, start: () => [0, 0, 0, 0] });
          rig.walk = wk;
        }
        stepRig(rig, p, name, 1 / 60, p.slide || 0);
        assert.ok(rig.j.every(Number.isFinite), `${clip.id} (more=${more}) produced NaN/Inf at t=${t}`);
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
