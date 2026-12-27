/* Events a crew of friends does together (docs/game/NETWORK.md): one offers, the others join, all start on the same tick, and everyone hears how it went.
   One at a time for each crew. Nothing here knows a particular event: what is special about one is in site/v3/game/modes/together.js. */
import { TICK_HZ } from '../../site/v3/game/core/const.js';
import { MAX_RUN_TICKS } from '../../site/v3/game/net/protocol.js';
import { WAIT, SOON, COUNT, RIDE, rulesOf, seatOf, isOver, forCrew } from '../../site/v3/game/modes/together.js';

const TOLD = TICK_HZ / 2, STALE = TICK_HZ, SILENT = 60 * TICK_HZ, BACK = 10 * TICK_HZ, REST = 120 * TICK_HZ; // how often the judge's points go round; a pose older than this is not judged; without one for this long a rider is out, and so is one whose connection stays away this long; from the first one done, how long the others may take before a new event can end this one

/** modes, routes, world: of the city. tickNow() -> the relay's tick, tell(player, message), inParty(code) -> players of a crew who are here. */
export function createMatches({ modes, routes, world, tickNow, tell, inParty }) {
  const all = new Map(), known = new Set([RIDE, ...modes.map((m) => m.meta).filter(forCrew).map((m) => m.id)]); let count = 0; // all: by the crew's code
  const list = (M) => [...M.who.values()], of = (p) => (p.party ? all.get(p.party) : undefined);
  const news = (M) => ({ t: 'match', n: M.n, mode: M.mode, route: M.route, by: M.by, at: M.at, state: M.state, why: M.why, team: M.judge ? M.judge.team : 0, real: M.real, who: list(M).map((q) => [q.id, q.name, q.state, q.score, q.timeMs, q.ok]) });
  const say = (M) => { const o = news(M); inParty(M.code).forEach((p) => tell(p, o)); };
  function over(M, why) { if (M.judge) M.judge.end(); M.state = 'over'; M.why = why; say(M); }
  function join(M, p) { M.who.set(p.id, { id: p.id, name: p.name, k: 0, state: 'in', score: 0, timeMs: 0, ok: 0 }); if (inParty(M.code).every((o) => M.who.has(o.id))) close(M); else say(M); }
  /* the line-up is final: who is number k, and the tick of the start */
  function close(M) {
    if (M.who.size < 2) { over(M, M.who.size ? 'alone' : 'off'); return; }
    let order = list(M); const was = M.before; if (rulesOf(M.mode).lead && was) { const last = was.length - 1, turn = (q) => { const i = was.indexOf(q.id); return i < 0 ? last - 0.5 : i ? i - 1 : last; }; order.sort((a, b) => turn(a) - turn(b)); } // the next one takes the wheel, whoever just had it comes last
    M.who = new Map(order.map((q, k) => [q.id, { ...q, k, state: 'ride' }])); M.at = tickNow() + SOON; M.state = 'on'; const judge = rulesOf(M.mode).judge; M.judge = judge ? judge(world) : null; M.last = M.told = M.at + COUNT; say(M);
  }
  const settle = (M) => { M.first ||= tickNow(); if (isOver(M.mode, list(M))) over(M); else say(M); };
  /* may this friend begin something new although the last event is not over? Not while they are in it, nor before the others had time to get down */
  const canEnd = (M, p) => M.state === 'on' && (M.mode === RIDE ? tickNow() > M.at : M.who.get(p.id)?.state !== 'ride' && M.first && tickNow() > M.first + REST);
  function leave(M, id) {
    const q = M && M.who.get(id); if (!q) return; if (M.state === 'wait') { M.who.delete(id); if (M.who.size && id !== M.by) say(M); else over(M, 'off'); } else if (M.state === 'on' && q.state === 'ride') { q.state = 'out'; settle(M); }
  }
  return {
    clear() { all.clear(); },
    /// p offers an event to their crew, by the physics they ride with (m.real); the same one from a second friend is a yes to the first.
    offer(p, m) {
      if (!p.party || !known.has(m.mode) || !routes.has(m.route)) return; const M = of(p); if (M && canEnd(M, p)) over(M);
      if (M && M.state !== 'over') { if (M.state === 'wait' && M.mode === m.mode && M.route === m.route) { if (!M.who.has(p.id)) join(M, p); } else tell(p, { t: 'match_no' }); return; }
      const N = { n: ++count, code: p.party, mode: m.mode, route: m.route, by: p.id, real: m.real === 1 ? 1 : 0, at: tickNow() + WAIT, state: 'wait', why: undefined, who: new Map(), judge: null, last: 0, told: 0, first: 0, before: M && M.mode === m.mode ? list(M).sort((a, b) => a.k - b.k).map((q) => q.id) : null }; all.set(p.party, N); join(N, p);
    },
    in(p, m) { const M = of(p); if (M && M.n === m.n && M.state === 'wait' && !M.who.has(p.id)) join(M, p); },
    go(p, m) { const M = of(p); if (M && M.n === m.n && M.state === 'wait' && M.by === p.id) close(M); },
    out(p, m) { const M = of(p); if (M && M.n === m.n) leave(M, p.id); },
    /// They left the crew `code`, or their connection is gone (lost): then they have a moment to come back.
    left(p, code, lost = false) { const M = all.get(code); if (M && !(lost && M.state === 'on')) leave(M, p.id); },
    done(p, m) {
      const M = of(p), q = M && M.n === m.n && M.state === 'on' ? M.who.get(p.id) : null, score = Number(m.score), timeMs = Number(m.timeMs); if (!q || q.state !== 'ride' || tickNow() < M.at || !(score >= 0 && score < 1e9) || !(timeMs >= 0 && timeMs <= MAX_RUN_TICKS * 1000 / TICK_HZ)) return;
      q.state = 'done'; q.score = Math.round(score); q.timeMs = Math.round(timeMs); q.ok = p.proved && p.proved.id === M.n && p.proved.score === score && p.proved.timeMs === timeMs ? 1 : 0; settle(M);
    },
    /// A run of theirs in event n was played again and is right.
    proved(p, n, score, timeMs) { p.proved = { id: n, score, timeMs }; const M = of(p), q = M && M.n === n && M.who.get(p.id); if (q && q.state === 'done' && q.score === score && q.timeMs === timeMs && !q.ok) { q.ok = 1; say(M); } },
    /// Their place in event n, for a run that is played again: { id, k, n }, or undefined.
    seat(p, n, mode) { const M = of(p), q = M && M.n === n && M.state === 'on' ? M.who.get(p.id) : null; return q && seatOf(M.mode, q.k) === mode ? { id: M.n, k: q.k, n: M.who.size, real: M.real } : undefined; },
    /// What is going on in p's crew, or how it ended: for someone who has just come in, is back, or has left.
    hello(p) { const M = of(p); tell(p, M && (M.state !== 'over' || M.who.has(p.id)) ? news(M) : { t: 'match_none' }); },
    tick() {
      const t = tickNow();
      for (const M of all.values()) {
        if (M.state === 'over') { if (!inParty(M.code).length) all.delete(M.code); continue; }
        if (M.state === 'wait') { if (t >= M.at) close(M); continue; } if (t < M.at) continue;
        if (M.mode === RIDE) { if (t > M.at + BACK) over(M); continue; } // time for a slow device to get aboard
        const here = inParty(M.code), riders = []; const late = t > M.at + MAX_RUN_TICKS; let gone = false;
        for (const q of M.who.values()) if (q.state === 'ride') { const p = here.find((o) => o.id === q.id); q.seen = p ? t : q.seen || t; if (late || t - q.seen > BACK || (p && !(rulesOf(M.mode).lone && q.k) && t - Math.max(p.poseAt, M.at) > SILENT)) { q.state = 'out'; gone = true; } else if (p && p.pose && t - p.poseAt < STALE) riders.push({ k: q.k, pose: p.pose }); }
        if (gone) { settle(M); if (M.state !== 'on') continue; }
        if (!M.judge || t <= M.last) continue; M.judge.step(riders, Math.min(t - M.last, STALE)); M.last = t;
        if (t - M.told >= TOLD) { M.told = t; const o = { t: 'match_now', n: M.n, team: M.judge.team, now: M.judge.now }; for (const p of here) if (M.who.has(p.id)) tell(p, o); }
      }
    },
  };
}
