/* Runs check.mjs in a worker thread, so a check never holds up the relay. */
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { checkRun } from './check.mjs';
import { loadCity } from './world.mjs';

const KEEP_QUEUED = 20; // one for everybody who can be in a session

/// Checks runs one at a time in a worker. check(job) -> Promise of the result; 'busy' when too many wait.
export function createChecker({ town = false } = {}) {
  let worker = null, n = 0; const waiting = new Map();
  function fail(why) { for (const f of waiting.values()) f({ ok: null, why }); waiting.clear(); worker = null; }
  function start() {
    const w = worker = new Worker(new URL(import.meta.url), { workerData: { relayChecker: true, town } }); w.unref();
    w.on('message', ({ id, res }) => { const f = waiting.get(id); waiting.delete(id); if (f) f(res); });
    w.on('error', (e) => { console.error('run checker:', e.message); if (worker === w) fail('the checker stopped'); }); w.on('exit', () => { if (worker === w) fail('the checker stopped'); });
  }
  return {
    get waiting() { return waiting.size; },
    check(job) { if (waiting.size >= KEEP_QUEUED) return Promise.resolve({ ok: null, why: 'busy' }); if (!worker) start(); const id = ++n; return new Promise((ok) => { waiting.set(id, ok); worker.postMessage({ id, job }); }); },
    close() { const w = worker; worker = null; if (w) return w.terminate(); return null; },
  };
}
if (!isMainThread && workerData && workerData.relayChecker) {
  const cities = new Map(), place = ({ level = '', city = '' }) => { const k = `${level}|${city}`; let c = cities.get(k); if (!c) cities.set(k, c = { town: loadCity({ town: workerData.town, level, city }), cache: {} }); return c; };
  parentPort.on('message', async ({ id, job }) => { let res; try { const c = place(job); res = checkRun(await c.town, job, c.cache); } catch (e) { res = { ok: false, why: `replay failed: ${e.message}` }; } parentPort.postMessage({ id, res }); });
}
