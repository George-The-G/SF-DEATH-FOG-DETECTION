// The playground's notes are made from the journal's entries: they must not go stale.
// Skipped for pull requests into v3-dev, so that a playground text can never hold back a release.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { NOTES, notes } from '../tools/play/journal.mjs';

test('site/v3/play/notes.json matches docs/journal', { skip: process.env.GITHUB_BASE_REF === 'v3-dev' }, () => {
  assert.deepEqual(JSON.parse(readFileSync(NOTES, 'utf8')), notes(), 'run: node tools/play/journal.mjs');
});
