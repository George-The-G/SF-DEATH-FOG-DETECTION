/* Checks a finished run by playing it again: the relay's own copy of the city at the start, the relay's own list of events, and the player's inputs.
   Nothing the player sends except the inputs is trusted. No Node here: validate.mjs runs it in a worker thread, server/cloud in an object of its own. */
import { createGame } from '../../site/v3/game/core/game.js';
import { createInputLog } from '../../site/v3/game/core/inputlog.js';
import { createEventQueue } from '../../site/v3/game/core/events.js';
import { createCityClock } from '../../site/v3/game/net/sync.js';
import { createBody as createNewBody } from '../../site/v3/game/skater/player.js';
import { createBody as createRealBody, createFaller } from '../../site/v3/game/skater/player2.js';
import { TOGETHER } from '../../site/v3/game/open/gear.js';
import { PRESETS } from '../../site/v3/game/skater/hardware.js';
import { soundOwn, unpack } from '../../site/v3/game/skater/workshop.js';
import { rulesOf } from '../../site/v3/game/modes/together.js';
import { makeParts } from './city.mjs';

/// A net that plays back a list of events. What the replayed player sends is dropped: it is already in the list.
function playback(player, events) {
  const q = createEventQueue(), fns = []; for (const e of events) q.push(e);
  return { player, online: true, send() {}, onOrdered(fn) { fns.push(fn); return () => { const i = fns.indexOf(fn); if (i >= 0) fns.splice(i, 1); }; },
    step(t) { q.drain(t, (e) => { for (const f of fns) f(e); }); }, drain: (t, fn) => q.drain(t, fn), pose() {}, peers(t, out) { out.length = 0; return out; }, save: () => null, load() {} };
}
const BODIES = { 1: createNewBody, 2: createRealBody, 3: createFaller }; // by job.skater
/** job = { session, player, start: { tick, traffic, npc }, events, from, mode, route, match, stance, skater, preset, own, runs, minds, claim: { score, timeMs, hash } }. skater: 1 = ridden with the new skater, 2 = with the realistic one, 3 = with him and falls that are worked out, on the ready-made board `preset` (null: the plain one) or on `own`, his own board and weight in numbers, anything else today's. match: { k, n } when ridden with friends (match.mjs).
    Returns { ok, why, score, timeMs }. cache = an object kept between calls. */
export function checkRun(town, job, cache = {}) {
  const mode = town.F.modes.find((m) => m.meta.id === job.mode), route = town.routes.get(job.route) || null;
  if (!mode || (mode.meta.needsRoute && !route)) return { ok: false, why: 'unknown mode or hill' };
  if (cache.id !== job.session.seed + ':' + job.session.epochMs) { cache.parts = makeParts(town, job.session, null); cache.id = job.session.seed + ':' + job.session.epochMs; }
  const net = playback(job.player, job.events), parts = { ...cache.parts, net, ...(BODIES[job.skater] ? { createPlayerBody: BODIES[job.skater] } : {}) }, log = createInputLog(job.runs, job.minds), city = createCityClock(parts, net.drain);
  const stance = job.stance ?? 1; if (stance !== 1 && stance !== -1) return { ok: false, why: 'unknown stance' };
  const real = job.skater === 2 || job.skater === 3, preset = job.preset ?? null; if (real && preset !== null && !(typeof preset === 'string' && Object.hasOwn(PRESETS, preset))) return { ok: false, why: 'unknown board' };
  const own = real ? job.own ?? null : null; if (own !== null && !soundOwn(own)) return { ok: false, why: 'the server does not know this board: reload the page' };
  city.load(job.start); city.run(job.from);
  const g = createGame({ parts, mode, route, match: job.match && !rulesOf(job.mode).lone ? job.match : null }), body = g.mode.body && g.mode.body.s; if (body && body.stance) body.stance = stance; city.enter(g); let n = 0;
  if (real && body && g.mode.body.setPreset) { Object.assign(body, TOGETHER, { kit: null }); g.mode.body.setPreset(preset, own && { lb: own[0], build: own[1] ? unpack(own.slice(2)) : null, fresh: own[1] === 2 }); } // as app.js sets him up when online
 
  log.replay((i) => { if (g.mode.done) return false; g.step(i); g.events.length = 0; n++; return true; });
  const r = g.mode.result; if (!g.mode.done || !r || r.failed) return { ok: false, why: 'the inputs do not finish the run' };
  const out = { score: r.score || 0, timeMs: r.timeMs || 0 }, c = job.claim;
  if (n !== log.ticks) return { ok: false, why: 'inputs after the finish', ...out };
  if (out.score !== c.score || out.timeMs !== c.timeMs) return { ok: false, why: 'the score or time does not match the replay', ...out };
  return g.mode.hash() === c.hash ? { ok: true, why: '', ...out } : { ok: false, why: 'the end state does not match the replay', ...out };
}
