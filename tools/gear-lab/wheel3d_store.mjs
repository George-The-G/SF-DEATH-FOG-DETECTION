/* Solved wheel shapes, kept on disk and worked out on every core at once. A table depends only on the wheel's shape (shapeOf): durometer, rebound and road are not in it.
     await solveShapes([wheelOf(spec), ...], say)   works out what is missing: about ten minutes a shape on four cores
     solvedOf(w)                                     the table, or null when it was never solved (nothing is solved on the spot: it takes too long) */
import { mkdirSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { GRID, MESH, shapeOf, path, gather } from './wheel3d.mjs';

const DIR = fileURLToPath(new URL('./tables/wheels3d/', import.meta.url)), seen = new Map(), VERSION = 2; // raise it when solid.mjs or wheel3d.mjs would answer differently. 2: the core sits by the wheel's whole width; shapes whose rounding reaches the whole width were not solved again, for them nothing changed
const fileOf = (shape) => { const key = JSON.stringify([VERSION, shape, GRID, MESH]); return { key, file: `${DIR}${createHash('sha256').update(key).digest('hex').slice(0, 12)}.json` }; };
export const hasSolved = (w) => existsSync(fileOf(shapeOf(w)).file);
export function solvedOf(w) { const { key, file } = fileOf(shapeOf(w)); if (!seen.has(key)) seen.set(key, existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null); return seen.get(key); }
export async function solveShapes(wheels, say = () => {}) {
  const todo = [...new Map(wheels.map((w) => [fileOf(shapeOf(w)).key, shapeOf(w)])).values()].filter((s) => !existsSync(fileOf(s).file)); if (!todo.length) return 0;
  const jobs = [], got = todo.map(() => GRID.sink.map(() => ({}))), left = todo.map((s) => GRID.sink.length * (s.set ? 2 : 1)); let done = 0;
  todo.forEach((shape, n) => GRID.sink.forEach((sink, i) => { for (const dir of shape.set ? [1, -1] : [1]) jobs.push({ n, i, dir, shape, sink }); })); jobs.sort((p, q) => p.n - q.n || q.sink - p.sink); // one shape after the other, so that a run that is cut short keeps what it finished; of each the deep ones first, they take longest
  await Promise.all(Array.from({ length: Math.min(availableParallelism(), jobs.length) }, () => new Promise((ok, bad) => { const w = new Worker(new URL(import.meta.url)), next = () => { const j = jobs.shift(); if (j) w.postMessage(j); else { w.terminate(); ok(); } }; w.on('error', bad); w.on('message', ({ n, i, dir, out }) => { got[n][i][dir > 0 ? 'out' : 'back'] = out; if (!--left[n]) { const s = todo[n], { key, file } = fileOf(s), t = gather(s, got[n]); mkdirSync(DIR, { recursive: true }); writeFileSync(file, JSON.stringify(t)); seen.set(key, t); say(`${++done} of ${todo.length} solved`); } next(); }); next(); })));
  return todo.length;
}
if (!isMainThread) parentPort.on('message', ({ n, i, dir, shape, sink }) => parentPort.postMessage({ n, i, dir, out: path(shape, sink, dir) }));
