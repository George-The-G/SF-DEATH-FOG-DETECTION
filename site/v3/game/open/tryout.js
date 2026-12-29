/* Rides the board on the bench in the background, and the one from before the change, so the Board tab can show what a change does. The rides are those of the gear test (rides.js): the game's own body on the game's own board.
     tryout = createTryout({ done }); tryout.of(build, lb, slot, gear) -> { lean, slow, wobble }, null while it is being ridden, or false when it could not be; done() is called when more is known; tryout.end()
   It runs in a web worker, one board after the other; while a slider moves only the newest one waits. gear: what the skater himself brings, { skill, strength }: a new one wobbles sooner on the same board. */
const KEEP = 40, WAIT = 180; // boards remembered, and ms after the last change before one is ridden

export function createTryout({ done = () => {}, make = () => new Worker(new URL('./tryout_worker.js', import.meta.url), { type: 'module' }) }) {
  const known = new Map(), next = new Map(); let worker = null, busy = null, off = false, timer = 0;
  const keyOf = (build, lb, gear) => JSON.stringify([{ ...build, name: '' }, lb, gear]);
  function go() {
    timer = 0; if (busy || off || !next.size) return; const [slot, q] = [...next][0]; next.delete(slot); busy = q.key;
    try { worker ||= listen(make()); worker.postMessage(q); } catch { fail(); done(); }
  }
  const fail = () => { off = true; busy = null; next.clear(); worker?.terminate(); worker = null; };
  function listen(w) {
    w.onmessage = ({ data: { key, got } }) => { busy = null; if (got) { known.set(key, got); if (known.size > KEEP) known.delete(known.keys().next().value); } else known.set(key, false); done(); go(); };
    w.onerror = (e) => { e.preventDefault?.(); fail(); done(); }; return w;
  }
  return {
    /// slot: which of the boards that are compared this is; a newer one takes the place of one that still waits.
    of(build, lb, slot = 'now', gear = {}) {
      const key = keyOf(build, lb, gear); if (known.has(key)) { next.delete(slot); return known.get(key); } if (off) return false; if (busy === key) return null;
      next.set(slot, { key, build: JSON.parse(JSON.stringify(build)), lb, gear: { ...gear } }); clearTimeout(timer); timer = setTimeout(go, WAIT); timer.unref?.(); return null;
    },
    /// Is something still being ridden?
    get busy() { return !!busy || next.size > 0; }, get off() { return off; },
    end() { clearTimeout(timer); next.clear(); busy = null; worker?.terminate(); worker = null; },
  };
}
