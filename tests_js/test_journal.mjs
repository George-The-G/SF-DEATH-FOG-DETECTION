// The playground's notes are made from the journal's entries: they must not go stale.
// Runs only in GitHub's check of a pull request that is not a release (into v3-dev), so that a playground text can never hold back
// preparing or checking a release (tools/release.py runs every test, also on one's own machine).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { NOTES, notes } from '../tools/play/journal.mjs';

test('site/v3/play/notes.json matches docs/journal', { skip: [undefined, '', 'v3-dev'].includes(process.env.GITHUB_BASE_REF) }, () => {
  assert.deepEqual(JSON.parse(readFileSync(NOTES, 'utf8')), notes(), 'run: node tools/play/journal.mjs');
});
