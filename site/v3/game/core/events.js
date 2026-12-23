/* Ordered event queue. Events are applied at their tick, lowest seq first, whatever order they arrived in. */
export { EV, NET } from './const.js';

export function createEventQueue() {
  let q = [];
  const before = (a, b) => a.tick < b.tick || (a.tick === b.tick && a.seq < b.seq);
  return {
    /// Add an event { seq, tick, from, type, payload }. A seq seen while still queued is ignored.
    push(e) {
      let i = q.length;
      while (i > 0 && before(e, q[i - 1])) i--;
      if (i > 0 && q[i - 1].seq === e.seq && q[i - 1].tick === e.tick) return false;
      q.splice(i, 0, e); return true;
    },
    /// Hand every event due at or before tick to fn, in order. Events pushed by fn for this tick are included.
    drain(tick, fn) { let n = 0; while (q.length && q[0].tick <= tick) { fn(q.shift()); n++; } return n; },
    clear() { q = []; },
    get size() { return q.length; },
    save: () => q.map((e) => ({ ...e, payload: { ...e.payload } })),
    load(list) { q = []; for (const e of list) this.push(e); },
  };
}
