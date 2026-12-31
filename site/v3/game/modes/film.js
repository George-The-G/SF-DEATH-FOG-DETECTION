/* Film car: drive behind an NPC skater on a hill run and keep them in the shot. Close, sideways and drifting shots pay more, and a take that
   stays unbroken builds a multiplier. When the skater reaches the bottom, the film cuts to the next one. */
import { atan2, cos, sin } from '../core/dmath.js';
import { TICK_HZ, SLOW_EVERY, STATE, EV, BTN } from '../core/const.js';
import { NPC } from '../npc/skaters.js';
import { together } from '../npc/crowd.js';
import { createPlayer, fillStatus, gotOut, hashFields } from './util.js';
import { frameShot, WORTH } from './shot.js';
import { FILM, ranksOf } from '../sim/points.js';
import { short } from '../core/units.js';

export const meta = { id: 'film', name: 'Film car', blurb: 'Drive with the skaters and keep one in the shot. Get close, get sideways, never touch them.', kind: 'car', needsRoute: true, order: 40, camera: 'tail', crowd: 'light' };

export const SHOOT = 120 * TICK_HZ;   // length of the shoot
const ALONE = 10 * TICK_HZ;           // on a level, this long with nobody to film takes the car back to the top; twice as long starts the clock again
const COUNT_IN = 3 * TICK_HZ, CUT = TICK_HZ, GHOST = 2 * TICK_HZ; // count before the first take, count on a cut, and how long after it cars pass through
const BEHIND = 10, MIN_LEFT = 90, ON_ROUTE = 14; // the car starts this far behind the skater; a skater needs this far to go to the bus stop; the route counts if this near (m)
const FAR = 30, CLOSE = 8, SIDE_FAR = 9, AHEAD = 0.75, SIDE = 1.75; // shot limits: metres, and radians off the car's nose
const GRACE = 1.5 * TICK_HZ, LOST = 4 * TICK_HZ, TOO_FAR = 45;       // a take survives a short break; a skater this far off for this long means a new cut
const STEP = 3 * TICK_HZ, TAKE_MAX = 15 * TICK_HZ, { base: BASE, most: MULT_MAX, sceneCar: SCENE } = FILM;      // points per tick, ticks per multiplier step, bonus for a scene mostly in the shot
const REACH = 400;                    // on a level: how far from the car the next skater may be (m)
const LENS = Object.freeze({ far: FAR, ahead: AHEAD, side: SIDE, sideFar: SIDE_FAR });
const BUMP_A = 2.6, BUMP_B = 1.3;     // the car's half length and width, plus a little for the skater
const RANKS = ranksOf('film');
const STILL = Object.freeze({ steer: 0, thr: 0, btn: 0 }), BRAKE = Object.freeze({ steer: 0, thr: -127, btn: 0 });

export function create(ctx) {
  let crashed = false; // set by the body's own events while it steps
  const level = !!ctx.crowd && !((ctx.traffic && ctx.traffic.lines) || []).length; // a road without a bus line has no skaters of its own: there the crowd is filmed
  const p = createPlayer({ ...ctx, emit: (type, a, b) => { if (type === EV.CAR_HIT) crashed = true; ctx.emit(type, a, b); } }, 'car'), { route, world } = ctx, npc = level ? together(ctx.npc, ctx.crowd) : ctx.npc, inp = { steer: 0, thr: 0, btn: 0 }, status = {}, v = {}, pr = {}, at = {}, found = [], seen = {};
  // two lights beside the skater being filmed, drawn like a drift gate: blue when out of the shot, pink when in it
  const mark = { n: 0, s: [0], x: [0], z: [0], h: [0], side: [1], state: [0] };
  // for a view through the lens: the integrator may point the film camera from `from` at `target`
  const lens = { target: { x: 0, y: 0, z: 0, h: 0, vx: 0, vz: 0, speed: 0, air: 0 }, from: p.body.s, framed: false };
  let t = -COUNT_IN, sub = -1, cut = 0, ghost = 0, held = 0, framed = false, shot = 0;
  let take = 0, run = 0, miss = 0, away = 0, inScene = 0, scene = 0, bumpT = 0, now = 0; // now = the last tick stepped
  let scenes = 0, takes = 0, bestTake = 0, shotTicks = 0, bumps = 0, who = 0, alone = 0; // alone: ticks on a level with nobody to film. who: on a level, the skater's own number, as their place in the crowd may go to somebody else

  const alpha = (tick) => (tick % SLOW_EVERY) / SLOW_EVERY;
  const mult = () => Math.min(MULT_MAX, 1 + Math.floor(run / STEP));

  const lines = (ctx.traffic && ctx.traffic.lines) || [], perLine = lines.length ? npc.n / lines.length : 1;
  const stops = lines.map((l) => l.stops.find((q) => q.end === 'low'));
  /** A rolling skater with the most of their run left: on the chosen run if there is one, else anywhere (the film just cuts there). -1 if none. */
  function pick(tick) {
    if (level) return pickNear(tick);
    let best = -1, bestScore = -1;
    npc.near(route.start.x, route.start.z, 1e5, found);
    for (let k = 0; k < found.length; k++) {
      npc.view(found[k], alpha(tick), v); if (v.npc !== NPC.SKATE) continue;
      const l = Math.floor(found[k] / perLine), end = stops[l]; if (!end) continue;
      const left = Math.sqrt((end.x - v.x) * (end.x - v.x) + (end.z - v.z) * (end.z - v.z)); if (left < MIN_LEFT) continue;
      const score = (lines[l].id === route.id ? 1e5 : 0) + left;
      if (score > bestScore) { best = found[k]; bestScore = score; }
    }
    return best;
  }
  /** On a level: whoever is rolling down this run nearest the car, and rather a fast one. -1 if none. */
  function pickNear(tick) {
    const b = p.body.s; let best = -1, least = Infinity; npc.near(b.x, b.z, REACH, found);
    for (let k = 0; k < found.length; k++) {
      npc.view(found[k], alpha(tick), v); if (v.npc !== NPC.SKATE) continue;
      route.project(v.x, v.z, 0, route.length, pr); if (pr.d > ON_ROUTE || route.length - pr.s < MIN_LEFT) continue;
      const cost = Math.sqrt((v.x - b.x) * (v.x - b.x) + (v.z - b.z) * (v.z - b.z)) - 12 * v.speed; if (cost < least) { least = cost; best = found[k]; }
    }
    if (best >= 0) { npc.view(best, alpha(tick), v); who = v.id; }
    return best;
  }
  /** Put the car behind the skater, at their pace: on the chosen run's line, or on the street behind them elsewhere. */
  function follow(tick) {
    npc.view(sub, alpha(tick), v); route.project(v.x, v.z, 0, route.length, pr);
    if (pr.d < ON_ROUTE && cos(v.h) * pr.tx + sin(v.h) * pr.tz > 0.7) {
      const a = route.at(Math.max(0, pr.s - BEHIND), at); p.body.place(a.x, a.z, atan2(a.tz, a.tx), pr.s > BEHIND ? v.speed : 0); return;
    }
    const x = v.x - cos(v.h) * BEHIND, z = v.z - sin(v.h) * BEHIND, r = world.nearestRoad(x, z, 25);
    p.body.place(r ? r.x : x, r ? r.z : z, v.h, v.speed);
  }
  /** Pay the open take. A ruined one pays without its multiplier. */
  function wrap(ruined) {
    if (take > 0) {
      const pts = ruined ? take : take * mult(); p.score.add(pts); takes++; if (pts > bestTake) bestTake = pts;
      ctx.emit(ruined ? EV.COMBO_LOST : EV.COMBO_BANK, ruined ? take * (mult() - 1) : pts, mult());
    }
    take = run = miss = 0;
  }
  function endScene() {
    wrap(false);
    if (scene > 5 * TICK_HZ && inScene * 2 > scene) { p.score.add(SCENE); scenes++; ctx.emit(EV.COMBO_BANK, SCENE, 1); }
    sub = -1; scene = inScene = away = 0; framed = false;
  }
  /** Go to a new skater: the car is moved behind them after a short count. */
  function cutTo(i, tick) { p.score.bank(); sub = i; cut = CUT; ghost = CUT + GHOST; away = 0; follow(tick); }

  /** Score this tick's picture. */
  function look(tick) {
    const b = p.body.s; npc.view(sub, alpha(tick), v);
    const dx = v.x - b.x, dz = v.z - b.z, ch = cos(b.yaw), sh = sin(b.yaw), along = dx * ch + dz * sh, right = dz * ch - dx * sh;
    frameShot(world, b, v, b.yaw, LENS, seen); const { d, side } = seen;
    scene++;
    if (bumpT > 0) bumpT--;
    else if (Math.abs(along) < BUMP_A && Math.abs(right) < BUMP_B && b.air < 1) { bumps++; bumpT = 2 * TICK_HZ; wrap(true); ctx.emit(EV.CAR_HIT, b.speed, npc.n + sub); }
    framed = bumpT === 0 && seen.seen;
    away = d > TOO_FAR ? away + 1 : 0;
    if (!framed) { shot = 0; if (++miss >= GRACE) wrap(false); return; }
    const close = d < CLOSE, sliding = v.state === STATE.SLIDE, mine = b.state === STATE.SLIDE;
    shot = sliding ? 1 : side ? 2 : close ? 3 : mine ? 4 : 5;
    take += Math.round(BASE * (close ? FILM.close : 1) * (side ? FILM.side : 1) * (sliding ? FILM.sliding : 1) * (mine ? FILM.mine : 1));
    run++; inScene++; shotTicks++; miss = 0;
    if (run >= TAKE_MAX) wrap(false); // a take is printed after 15 s, so the score is never all on one mistake
  }
  const SHOTS = ['', 'Drift shot', 'Side shot', 'Close up', 'Action shot', 'Rolling'];

  /* brake while rolling forwards, then leave the pedals alone: held back, a car reverses */
  const idle = () => (p.body.s.along > 0.5 ? BRAKE : STILL);
  const m = {
    /// For the clip (core/clip.js): the shoot is on, the skater in it (false between takes), and how good the picture is. Reading only.
    get filming() { return !m.done; }, get worth() { return framed ? WORTH[shot] : 0; },
    subject(out, a) { if (m.done || t < 0 || sub < 0 || cut > 0) return false; npc.view(sub, a, out); return true; },
    body: p.body, score: p.score, actors: [], gates: mark, lens, done: false, result: null, status,
    start() { p.body.place(route.start.x, route.start.z, route.start.h, 0); sub = level ? -1 : pick(0); /* the crowd has yet to come to the top */ if (sub >= 0) follow(0); fill(0); },
    step(tick, input) {
      now = tick;
      if (m.done) { p.step(tick, idle()); fill(tick); return; }
      const reset = input.btn & ~held & BTN.RESPAWN; held = input.btn;
      if (t < 0) { // count in: ride along behind the skater until "action"
        p.step(tick, idle(), true); t++;
        if (sub >= 0 && npcState(tick) !== NPC.SKATE) sub = -1;
        if (sub < 0) sub = pick(tick);
        if (sub >= 0) follow(tick);
        if (t === 0) { ghost = GHOST; p.emit(EV.START); }
        fill(tick); return;
      }
      if (level) { alone = sub < 0 ? alone + 1 : 0; if (alone === ALONE) p.body.place(route.start.x, route.start.z, route.start.h, 0); } // they set off at the top
      if (sub >= 0 || !level || alone > 2 * ALONE) t++; // the film waits for its star, but not for ever
      if (sub >= 0 && npcState(tick) !== NPC.SKATE) endScene();
      if (sub < 0) { const i = pick(tick); if (i >= 0) cutTo(i, tick); }
      else if (reset || away > LOST) { wrap(!!reset); cutTo(sub, tick); }
      if (ghost > 0) ghost--;
      if (cut > 0) { cut--; p.step(tick, idle(), true); if (sub >= 0) follow(tick); framed = false; }
      else {
        inp.steer = input.steer; inp.thr = input.thr; inp.btn = input.btn & ~BTN.RESPAWN;
        crashed = false; p.step(tick, inp, ghost > 0);
        if (reset && sub < 0) p.body.place(route.start.x, route.start.z, route.start.h, 0); // nobody to follow: back to the top
        if (crashed) wrap(true); // the camera car was in a crash
        if (sub >= 0) look(tick);
      }
      if (t >= SHOOT) finish(tick);
      fill(tick);
    },
    /// Out of the car before the end: what was earned so far is the result. False when it has hardly begun or is over. Called by the page between ticks.
    leave() { if (m.done || t <= 0) return false; finish(now); gotOut(m.result); fill(now); return true; },
    save: () => ({ ...p.save(), own: [t, sub, cut, ghost, held, framed ? 1 : 0, shot, take, run, miss, away, inScene, scene, bumpT, scenes, takes, bestTake, shotTicks, bumps, m.done ? 1 : 0, now, who, alone], result: m.result }),
    load(o) {
      p.load(o); let f, d; [t, sub, cut, ghost, held, f, shot, take, run, miss, away, inScene, scene, bumpT, scenes, takes, bestTake, shotTicks, bumps, d, now, who = 0, alone = 0] = o.own;
      framed = f === 1; m.done = d === 1; m.result = o.result; fill(now);
    },
    hash: () => hashFields(p.hash(), t, sub, cut, ghost, held, framed ? 1 : 0, shot, take, run, miss, away, inScene, scene, bumpT, scenes, takes, bestTake, shotTicks, bumps, m.done ? 1 : 0, ...(level ? [who, alone] : [])),
  };
  function npcState(tick) { npc.view(sub, alpha(tick), v); return level && v.id !== who ? NPC.FREE : v.npc; }

  function finish(tick) {
    m.done = true; endScene(); p.score.bank();
    const score = p.score.total, ms = Math.round(t * 1000 / TICK_HZ);
    m.result = { title: 'That is a wrap', timeMs: ms, score, ...(level && ctx.net.online ? { unchecked: true } : {}), /* the crowd is on this device only, so nobody can play it again */ bestCombo: bestTake, rank: RANKS.find((r) => score >= r[0])[1], ranks: RANKS,
      rows: [['In the shot', `${Math.round(shotTicks * 100 / Math.max(1, t))}%`], ['Takes', takes], ['Full scenes', scenes], ['Skaters bumped', bumps]] };
    ctx.emit(EV.FINISH, score, ms);
  }
  function fill(tick) {
    fillStatus(status, p);
    const left = Math.max(0, SHOOT - Math.max(0, t));
    status.timeMs = Math.round((SHOOT - left) * 1000 / TICK_HZ); status.limitMs = Math.round(SHOOT * 1000 / TICK_HZ); status.progress = 1 - left / SHOOT;
    if (m.done) status.score = m.result.score;
    if (take > 0) { status.pot = take; status.combo = mult(); status.trick = framed ? SHOTS[shot] : 'Out of shot'; }
    mark.n = sub >= 0 && !m.done ? 1 : 0; lens.framed = framed;
    if (mark.n) {
      npc.view(sub, alpha(tick), v); mark.x[0] = v.x; mark.z[0] = v.z; mark.h[0] = v.h; mark.state[0] = framed ? 1 : 0;
      const q = lens.target; q.x = v.x; q.y = v.y; q.z = v.z; q.h = v.h; q.vx = v.vx; q.vz = v.vz; q.speed = v.speed;
    }
    const b = p.body.s, far = mark.n ? Math.sqrt((v.x - b.x) * (v.x - b.x) + (v.z - b.z) * (v.z - b.z)) : 0;
    status.goal = m.done ? '' : t < 0 ? (sub < 0 ? 'Waiting for a skater' : String(Math.ceil(-t / TICK_HZ))) : sub < 0 ? 'Waiting for a skater' : cut > 0 ? 'Next take' : t < TICK_HZ ? 'Action' : framed ? '' : `Skater ${short(far)} away`;
  }
  return m;
}
