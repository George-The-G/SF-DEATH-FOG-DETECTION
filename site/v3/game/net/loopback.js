/* Single-player stand-in for the network: same interface as net/client.js, with ordered events delivered to ourselves after the usual delay. */
import { EVENT_DELAY } from '../core/const.js';
import { createEventQueue } from '../core/events.js';

export function createLoopback({ player = 0 } = {}) {
  const q = createEventQueue(), fns = []; let seq = 0, now = 0;
  return {
    player, online: false,
    send(type, payload = {}) { q.push({ seq: seq++, tick: now + EVENT_DELAY, from: player, type, payload: { ...payload } }); },
    onOrdered(fn) { fns.push(fn); return () => { const i = fns.indexOf(fn); if (i >= 0) fns.splice(i, 1); }; },
    /// Deliver events due at this tick. Called once per tick, before anything else moves.
    step(tick) { now = tick; q.drain(tick, (e) => { for (const f of fns) f(e); }); },
    save: () => ({ seq, now, queue: q.save() }), load(o) { seq = o.seq; now = o.now; q.load(o.queue); },
    pose() {},
    peers(tick, out) { out.length = 0; return out; },
  };
}
