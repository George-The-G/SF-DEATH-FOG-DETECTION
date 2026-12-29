/* Solved bushings, kept on disk and worked out on every core at once. A table does not depend on durometer, rebound, nut or gap: only shape, size, washer, seat and friction need the slow solver.
     await solve([placed(...), ...])   works out what is missing; about half a minute each on four cores
     get(p)                            the table, solved on the spot when it is missing
     quick(p)                          the same for any setting at once, from the fast form */
import { mkdirSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { GRID, row, gather, tableOf } from './bushing_solve.mjs';
import { fastForm } from './bushing_fast.mjs';
import { STEPS, PLACED } from './bushing_plan.mjs';

const DIR = fileURLToPath(new URL('./tables/bushings/', import.meta.url)), seen = new Map(), VERSION = 1; // raise it when solid.mjs or bushing_solve.mjs would answer differently
const fileOf = (p) => { const key = JSON.stringify([VERSION, p, GRID]); return { key, file: `${DIR}${createHash('sha256').update(key).digest('hex').slice(0, 12)}.json` }; };
const keep = (p, t) => { mkdirSync(DIR, { recursive: true }); writeFileSync(fileOf(p).file, JSON.stringify(t)); seen.set(fileOf(p).key, t); return t; };
export const has = (p) => existsSync(fileOf(p).file);
export function get(p) { const { key, file } = fileOf(p); if (!seen.has(key)) { if (existsSync(file)) seen.set(key, JSON.parse(readFileSync(file, 'utf8'))); else keep(p, tableOf(p)); } return seen.get(key); }
let fast = null; const made = new Map();
export function quick(p) { fast ||= fastForm(Object.fromEntries(Object.keys(STEPS).map((k) => [k, get(PLACED[k])]))); const key = JSON.stringify(p); if (!made.has(key)) made.set(key, fast(p)); return made.get(key); }
export async function solve(list, say = () => {}) {
  const todo = [...new Map(list.map((p) => [fileOf(p).key, p])).values()].filter((p) => !has(p)); if (!todo.length) return 0;
  const jobs = [], rows = todo.map(() => GRID.squeeze.map(() => [])); let done = 0; todo.forEach((p, n) => GRID.squeeze.forEach((a, i) => GRID.shift.forEach((b, j) => jobs.push({ n, i, j, p, a, b })))); const left = todo.map(() => GRID.squeeze.length * GRID.shift.length);
  await Promise.all(Array.from({ length: min(availableParallelism(), jobs.length) }, () => new Promise((ok, bad) => { const w = new Worker(new URL(import.meta.url)), next = () => { const j = jobs.shift(); if (j) w.postMessage(j); else { w.terminate(); ok(); } }; w.on('error', bad); w.on('message', ({ n, i, j, out }) => { rows[n][i][j] = out; if (!--left[n]) { keep(todo[n], gather(todo[n], rows[n])); say(`${++done} of ${todo.length} solved`); } next(); }); next(); })));
  return todo.length;
}
const { min } = Math;
if (!isMainThread) parentPort.on('message', ({ n, i, j, p, a, b }) => parentPort.postMessage({ n, i, j, out: row(p, a, b) }));
