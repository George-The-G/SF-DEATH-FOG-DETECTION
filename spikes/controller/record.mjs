/* One form for everything that is scored, trainings here and the physics benchmark (tools/physics-bench/) alike, so that results can be compared months later.
   scores: [{ name, value, spread, n, unit, better: 'lower' | 'higher', set: 'practice' | 'check' | 'exam' }]. spread is [low, high], the 95 % range by the luck of the draw. No rider names, no dates of rides. */
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';

/** Twelve letters that change when the file (or the text) does. */
export const fingerprint = (what, text = false) => createHash('sha256').update(text ? what : readFileSync(what)).digest('hex').slice(0, 12);

/** The same for a program: its file and every file of ours it imports, wherever the repository lies. */
export function codeOf(url) {
  const seen = new Map(), walk = (u) => { if (seen.has(u.href)) return; const text = readFileSync(u, 'utf8').replace(/\r\n/g, '\n'); seen.set(u.href, text); for (const [, to] of text.matchAll(/(?:\bfrom|\bimport\(|^import)\s*'(\.[^']+)'/gm)) walk(new URL(to, u)); };
  walk(new URL(url)); return fingerprint([...seen.keys()].sort().map((k) => seen.get(k)).join('\0'), true);
}
/** `hits` of `n` as the 95 % range in percent (Wilson): it still says something at none and at all of them. */
export function rangeOf(hits, n) {
  const z = 1.96, q = hits / n, d = 1 + z * z / n, mid = (q + z * z / 2 / n) / d, half = z * Math.sqrt(q * (1 - q) / n + z * z / 4 / n / n) / d;
  return [mid - half, mid + half].map((x) => +(100 * Math.min(1, Math.max(0, x))).toFixed(3));
}
const mean = (a) => a.reduce((p, q) => p + q, 0) / a.length;
export const PAIRS = 5; // fewer can't tell a better training from a lucky seed
/** New against old, pair by pair: in how many it got better, and what that allows to say. */
export function versus(news, olds, higher = false) {
  const worse = news.map((x, i) => (x - olds[i]) * (higher ? -1 : 1)), wins = worse.filter((d) => d < 0).length, m = mean(olds), sd = Math.sqrt(olds.reduce((p, x) => p + (x - m) ** 2, 0) / Math.max(1, olds.length - 1));
  return { wins, say: news.length < PAIRS ? '' : wins === news.length ? 'BETTER' : mean(worse) > Math.max(sd, 0.05) ? 'WORSE' : '' };
}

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
