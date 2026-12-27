/* The film car with a friend in front of the lens: you drive, they ride down the hill. The picture is judged by the relay (modes/together.js), which knows where both
   of you are; here is only the car, the clock, and two lights beside the friend to be filmed. Started from open/match.js, never from a menu. */
import { TICK_HZ, EV } from '../core/const.js';
import { createPlayer, fillStatus, hashFields } from './util.js';

export const meta = { id: 'film_crew', name: 'Film car', blurb: 'Drive with your friend and keep them in the shot.', kind: 'car', needsRoute: true, order: 41, camera: 'tail', hidden: true };

export const SHOOT = 150 * TICK_HZ; // at most this long: usually the friend is down before
const COUNT_IN = 3 * TICK_HZ, GHOST = 4 * TICK_HZ, STILL = Object.freeze({ steer: 0, thr: 0, btn: 0 }), BRAKE = Object.freeze({ steer: 0, thr: -127, btn: 0 });

export function create(ctx) {
  const p = createPlayer(ctx, 'car'), { route } = ctx, status = {}, mark = { n: 0, s: [0], x: [0], z: [0], h: [0], side: [1], state: [0] }; let t = -COUNT_IN, now = 0;
  let star = null, seen = false; const peers = [];
  const idle = () => (p.body.s.along > 0.5 ? BRAKE : STILL);
  const m = {
    body: p.body, score: p.score, actors: [], gates: mark, done: false, result: null, status,
    start() { p.body.place(route.start.x, route.start.z, route.start.h, 0); fill(); },
    step(tick, input) { now = tick; if (m.done || t < 0) { p.step(tick, idle(), !m.done); if (!m.done && ++t === 0) p.emit(EV.START); } else { t++; p.step(tick, input, t < GHOST); if (t >= SHOOT) m.wrap(); } fill(); },
    /// The friend to film as they are drawn, or null, and whether they are in the picture. For the lights only.
    show(v, framed) { star = v ? v.id : null; seen = !!(v && framed); mark.n = v && !m.done ? 1 : 0; if (v) { mark.x[0] = v.x; mark.z[0] = v.z; mark.h[0] = v.h; mark.state[0] = framed ? 1 : 0; } },
    /// For the clip (core/clip.js), as in modes/film.js. Where the friend is comes from the connection, which the relay's judge does not ask us about. Reading only.
    get filming() { return !m.done; }, get worth() { return seen ? 1 : 0; },
    subject(out) { if (m.done || t < 0 || star === null) return false; const p = ctx.net.peers(now, peers).find((q) => q.id === star); if (!p || (p.kind && p.kind !== 'skater')) return false; Object.assign(out, p); return true; },
    /// Nobody left to film. unchecked: there is no score of the driver's own to play again.
    wrap() { if (m.done) return; m.done = true; mark.n = 0; m.result = { title: 'That is a wrap', timeMs: Math.round(Math.max(0, t) * 1000 / TICK_HZ), score: 0, unchecked: true }; ctx.emit(EV.FINISH, 0, m.result.timeMs); },
    save: () => ({ ...p.save(), own: [t, m.done ? 1 : 0], result: m.result }), load(o) { p.load(o); t = o.own[0]; m.done = o.own[1] === 1; m.result = o.result; fill(); }, hash: () => hashFields(p.hash(), t, m.done ? 1 : 0),
  };
  function fill() { fillStatus(status, p); status.timeMs = Math.round(Math.max(0, t) * 1000 / TICK_HZ); status.progress = Math.max(0, t) / SHOOT; status.goal = t < 0 ? String(Math.ceil(-t / TICK_HZ)) : ''; }
  return m;
}
