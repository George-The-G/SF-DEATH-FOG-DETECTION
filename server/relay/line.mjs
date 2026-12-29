/* Runs waiting for the checker, one after the other. Friends in a race finish together, and none of them should hear "busy": a check takes 2 to 4 seconds and everybody has at most one run waiting (room.mjs). */
/// check(job) -> a promise. most: so many may wait or be checked, more are refused. An answer that takes over ms no longer holds up the others.
export function inLine(check, { most = 20, ms = 30000 } = {}) {
  let last = Promise.resolve(), n = 0;
  return Object.assign((job) => {
    if (n >= most) return Promise.resolve({ ok: null, why: 'busy' }); n++; let t;
    const mine = last.then(() => Promise.race([check(job), new Promise((ok) => { t = setTimeout(ok, ms, { ok: null, why: 'the checker stopped' }); })])).catch((e) => { console.log(`run checker: ${e.message}`); return { ok: null, why: 'the checker stopped' }; }).finally(() => { clearTimeout(t); n--; });
    last = mine; return mine;
  }, { /** How many wait or are being checked. */ count: () => n });
}
