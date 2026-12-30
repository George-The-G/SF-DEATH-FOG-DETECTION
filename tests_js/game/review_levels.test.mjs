/* The script that reviews built levels (tools/tracks/review_levels.mjs) still runs, and passes a level as it is. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

test('the level review runs over a built level and finds no fault', () => {
  const out = execFileSync(process.execPath, [fileURLToPath(new URL('../../tools/tracks/review_levels.mjs', import.meta.url)), 'cowtown-024520', '--base', 'none'], { encoding: 'utf8' }); // a FAIL ends it with exit 1, which throws
  assert.match(out, /^LOOK {2}cowtown-024520\r?\n\s+LOOK new level/);
});
