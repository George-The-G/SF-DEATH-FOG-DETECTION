/* One form for everything that is scored, trainings here and the physics benchmark (tools/physics-bench/) alike, so that results can be compared months later.
   scores: [{ name, value, spread, n, unit, better: 'lower' | 'higher', set: 'practice' | 'check' | 'exam' }]. No rider names, no dates of rides. */
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';

/** Twelve letters that change when the file (or the text) does. */
export const fingerprint = (what, text = false) => createHash('sha256').update(text ? what : readFileSync(what)).digest('hex').slice(0, 12);

const git = (...a) => { try { return execFileSync('git', a, { cwd: new URL('.', import.meta.url), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return ''; } };
export function newRecord(what, more = {}) {
  const changed = git('status', '--porcelain', '--untracked-files=no', '--', ':/site/v3/game', ':/spikes/controller');
  return { what, commit: (git('rev-parse', 'HEAD') || 'unknown') + (changed ? ' with changes' : ''), data: [], road: null, seed: null, settings: {}, node: process.version, scores: [], ...more };
}
/** The record beside a weights file, or a new one when it has none. */
export function recordOf(weights) {
  const file = weights.replace(/\.json$/, '') + '.record.json', old = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
  return { file, record: old && old.settings.weights === fingerprint(weights) ? old : newRecord('body', { settings: { weights: fingerprint(weights) } }) };
}
