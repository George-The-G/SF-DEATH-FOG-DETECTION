/* Fixed-tick clock and the in-game time of day. No wall-clock reads here: the caller passes elapsed milliseconds in. */
import { TICK_HZ } from './const.js';

/// Turns uneven frame times into whole ticks. advance(ms) runs step() 0..maxSteps times and returns alpha, how far we are into the next tick.
/// Time beyond maxSteps is dropped (the game slows down instead of spiralling).
export function createTicker(step, { hz = TICK_HZ, maxSteps = 5 } = {}) {
  const dt = 1000 / hz; let acc = 0, dropped = 0;
  return {
    advance(ms) {
      acc += Math.max(0, ms); let n = 0;
      while (acc >= dt - 1e-6 && n < maxSteps) { step(); acc -= dt; n++; }
      if (acc >= dt) { dropped += Math.floor(acc / dt); acc -= dt * Math.floor(acc / dt); }
      return Math.min(1, Math.max(0, acc / dt));
    },
    reset() { acc = 0; },
    get dropped() { return dropped; },
  };
}

/// Time of day in minutes (0..1440) at a tick, from the session's game clock.
export function minuteAt(session, tick) {
  const m = session.todStartMin + (tick / TICK_HZ / 60) * session.todRate;
  return m - 1440 * Math.floor(m / 1440);
}

/// Minutes since the wetness file starts, which is what world.wetAt and world.minute count in. Without a file, the time of day.
export function wetMinute(world, session, tick) {
  const m = minuteAt(session, tick) - ((world.wet && world.wet.startMin) || 0);
  return m < 0 ? m + 1440 : m;
}
