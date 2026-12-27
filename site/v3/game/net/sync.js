/* The shared city between players: traffic and NPC skaters moved from ordered events alone, without any player. The relay, a device that is
   catching up and the run checker all use this, so they agree with core/game.js step for step. No DOM, no clock. */
import { SLOW_EVERY } from '../core/const.js';
import { wetMinute } from '../core/clock.js';

/// parts = { world, session, traffic, npc }. drain(tick, fn) hands over the events due by a tick.
export function createCityClock(parts, drain) {
  const { world, session, traffic, npc } = parts;
  const c = {
    tick: 0,       // the next tick to run
    due: [],       // events delivered but not yet seen by traffic, which moves every 6th tick
    /// Run ticks up to, not including, `to`. The same order as a tick of core/game.js.
    run(to) {
      for (; c.tick < to; c.tick++) {
        drain(c.tick, (e) => c.due.push(e)); if (c.tick % SLOW_EVERY) continue;
        world.minute = wetMinute(world, session, c.tick); traffic.step(c.due); npc.step(c.due); c.due.length = 0;
      }
    },
    /// State at the start of c.tick. Only right after a slow step (c.due empty) is it complete by itself.
    save: () => ({ tick: c.tick, due: c.due.map((e) => ({ ...e })), traffic: traffic.save(), npc: npc.save() }),
    load(o) { c.tick = o.tick; c.due = (o.due || []).map((e) => ({ ...e })); traffic.load(o.traffic); npc.load(o.npc); },
    /// Put a game that shares these parts at this moment of the city. Its player keeps riding from where they are.
    enter(game) { game.load({ tick: c.tick, due: c.due, net: null, traffic: traffic.save(), npc: npc.save(), mode: game.mode.save(), real: !!world.real, ...(parts.crowd ? { crowd: parts.crowd.save() } : {}) }); },
    /// Take over again from a game that has been moving the city.
    leave(game) { c.tick = game.tick; c.due = game.save().due; },
  };
  return c;
}
/// Compared between devices and the relay: traffic and NPCs, not the player.
export const cityHash = ({ traffic, npc }) => [traffic.hash(), npc.hash()];
