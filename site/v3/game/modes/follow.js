/* Filming from your own board, in the open world. When another skater is near you may ask to film them; they agree or wave you off. While they
   are up for it, ride behind or beside them: the camera aims itself, so there is nothing extra to hold. Close, sideways and drifting shots pay more.
   Skaters who are simulated answer here, the same way on every device. Real players will be asked over the network. No DOM, no three.js. */
import { TICK_HZ, SLOW_EVERY, STATE, EV, STREAM } from '../core/const.js';
import { NPC } from '../npc/skaters.js';
import { together } from '../npc/crowd.js';
import { hashFields } from './util.js';
import { frameShot, WORTH } from './shot.js';
import { FILM as PAY } from '../sim/points.js';

export const FILM = Object.freeze({ NONE: 0, ASKED: 1, ON: 2 });
/* why the last thing happened; the page puts it into words */
export const NOTE = Object.freeze({ YES: 1, NO: 2, THEIRS: 3, LOST: 4, CLOSE: 5, FELL: 6, BUMP: 7 });

export const OFFER_FAR = 22, REPLY = Math.round(0.8 * TICK_HZ), AGAIN = 45 * TICK_HZ; // offered within this (m); they answer after this; a wave-off stands this long
const YES_IN_4 = 3, LOOK_EVERY = 15, SETTLE = 4; // offered after this many looks in a row find someone, about a second, so it does not flicker in a pack
const LENS = Object.freeze({ far: 16, ahead: 0.9, side: 2.0, sideFar: 9 }), CLOSE = 5, TOUCH = 0.7, BUMPED = 3 * TICK_HZ; // one bump costs the take; a second one this soon or any later one ends it
const GRACE = 1.5 * TICK_HZ, LOST = 5 * TICK_HZ, TOO_FAR = 30, STEP = 3 * TICK_HZ, TAKE_MAX = 10 * TICK_HZ;
const { base: BASE, most: MULT_MAX, sceneBoard: SCENE } = PAY, SCENE_MIN = 10 * TICK_HZ;
const SHOTS = ['', 'Drift shot', 'Side shot', 'Close up', 'Action shot', 'Filming'];

/** ctx as for a mode (world, npc, rng, session, emit); p = createSkater(ctx). */
export function createFollow(ctx, p) {
  const { world, session, rng } = ctx, npc = ctx.crowd ? together(ctx.npc, ctx.crowd) : ctx.npc, v = {}, found = [], seen = {};
  // two thin white posts beside the skater being filmed (render/gates.js draws style 'film')
  const mark = { style: 'film', n: 0, s: [0], x: [0], z: [0], h: [0], side: [1], state: [0] };
  let state = FILM.NONE, sub = -1, near = -1, seenFor = 0, wait = 0, asks = 0, no = -1, noT = 0, note = 0, notes = 0;
  let take = 0, run = 0, miss = 0, away = 0, scene = 0, inScene = 0, shot = 0, framed = 0, now = 0, bumps = 0, bumpT = 0;
  const alpha = () => (now % SLOW_EVERY) / SLOW_EVERY;
  const mult = () => Math.min(MULT_MAX, 1 + Math.floor(run / STEP));
  const tell = (what) => { note = what; notes++; };
  const rolling = (i) => { npc.view(i, alpha(), v); return v.npc === NPC.SKATE; };

  /** The skater on offer changes only when the one on offer has gone, and appears only once someone has stayed near. */
  function look() {
    const best = nearest(); if (best < 0) { near = -1; seenFor = 0; return; }
    if (++seenFor < SETTLE) return; if (near < 0 || !stillThere(near)) near = best;
  }
  function stillThere(i) { const b = p.body.s; return rolling(i) && !(i === no && noT > 0) && (v.x - b.x) * (v.x - b.x) + (v.z - b.z) * (v.z - b.z) < OFFER_FAR * OFFER_FAR; }
  function nearest() {
    const b = p.body.s; let best = -1, bd = OFFER_FAR;
    npc.near(b.x, b.z, OFFER_FAR, found);
    for (let k = 0; k < found.length; k++) {
      const i = found[k]; if (!rolling(i) || (i === no && noT > 0) || Math.abs(v.y - b.y) > 6) continue;
      const d = Math.sqrt((v.x - b.x) * (v.x - b.x) + (v.z - b.z) * (v.z - b.z)); if (d < bd) { best = i; bd = d; }
    }
    return best;
  }
  /** Pay the open take. A ruined one pays without its multiplier. */
  function wrap(ruined) {
    if (take > 0) { const pts = ruined ? take : take * mult(); p.score.add(pts); ctx.emit(ruined ? EV.COMBO_LOST : EV.COMBO_BANK, ruined ? take * (mult() - 1) : pts, mult()); }
    take = run = miss = 0;
  }
  function end(why, ruined = false) {
    if (state === FILM.ON) {
      wrap(ruined);
      if (!ruined && scene >= SCENE_MIN && inScene * 2 > scene) { p.score.add(SCENE); ctx.emit(EV.COMBO_BANK, SCENE, 1); }
    }
    mark.n = 0; state = FILM.NONE; sub = -1; near = -1; seenFor = 0; scene = inScene = away = framed = shot = wait = bumps = bumpT = 0; if (why) tell(why);
  }
  function film() {
    const b = p.body.s; frameShot(world, b, v, b.h, LENS, seen);
    scene++;
    if (b.state === STATE.BAIL) { end(NOTE.FELL, true); return; }
    if (bumpT > 0) bumpT--;
    else if (seen.d < TOUCH) {
      if (++bumps > 1) { no = sub; noT = AGAIN; end(NOTE.CLOSE, true); return; }
      bumpT = BUMPED; wrap(true); tell(NOTE.BUMP);
    }
    away = seen.d > TOO_FAR ? away + 1 : 0; if (away > LOST) { end(NOTE.LOST); return; }
    framed = seen.seen && bumpT === 0 ? 1 : 0;
    if (!framed) { shot = 0; if (++miss >= GRACE) wrap(false); return; }
    const close = seen.d < CLOSE, theirs = v.state === STATE.SLIDE, mine = b.state === STATE.SLIDE;
    shot = theirs ? 1 : seen.side ? 2 : close ? 3 : mine ? 4 : 5;
    take += Math.round(BASE * (close ? PAY.close : 1) * (seen.side ? PAY.side : 1) * (theirs ? PAY.sliding : 1) * (mine ? PAY.mine : 1));
    run++; inScene++; miss = 0;
    if (run >= TAKE_MAX) wrap(false);
  }

  return {
    gates: mark,
    get state() { return state; },
    /** The skater who can be asked now, or -1. */
    get near() { return state === FILM.NONE ? near : -1; },
    /** The last thing that happened (NOTE), and how many have: the page speaks when the count moves. */
    get note() { return note; }, get notes() { return notes; },
    get framed() { return framed === 1; },
    /// For the clip (core/clip.js): is a take on, the skater in it (false if none), and how good the picture is. Reading only.
    get filming() { return state === FILM.ON; }, get worth() { return framed ? WORTH[shot] : 0; },
    subject(out, a) { if (state !== FILM.ON) return false; npc.view(sub, a, out); return true; },
    /** Ask the near skater. Called by the page, as roam.board is. */
    ask() {
      if (state !== FILM.NONE || near < 0 || p.body.s.state === STATE.BAIL) return false;
      state = FILM.ASKED; sub = near; near = -1; wait = REPLY; return true;
    },
    /** Somebody who agreed beforehand: film them whenever they are near (film_friend.js). */
    with(i) { if (state !== FILM.NONE || p.body.s.state === STATE.BAIL || !rolling(i)) return; const b = p.body.s; if ((v.x - b.x) * (v.x - b.x) + (v.z - b.z) * (v.z - b.z) > OFFER_FAR * OFFER_FAR) return; state = FILM.ON; sub = i; near = -1; },
    stop() { if (state === FILM.NONE) return false; end(0); return true; },
    /** Once a tick, after the body. */
    step(tick) {
      now = tick; if (noT > 0) noT--;
      if (state === FILM.NONE) { if (tick % LOOK_EVERY === 0) look(); }
      else if (!rolling(sub)) end(state === FILM.ON ? NOTE.THEIRS : 0);
      else if (state === FILM.ASKED) {
        if (--wait <= 0) {
          if (rng(session.seed, STREAM.MODE, sub * 1000 + (asks++ % 1000)).int(4) < YES_IN_4) { state = FILM.ON; tell(NOTE.YES); }
          else { no = sub; noT = AGAIN; end(NOTE.NO); }
        }
      } else film();
      mark.n = state === FILM.ON ? 1 : 0;
      if (mark.n) { npc.view(sub, alpha(), v); mark.x[0] = v.x; mark.z[0] = v.z; mark.h[0] = v.h; mark.state[0] = framed; }
    },
    /** Over the skater's own HUD fields: the open take, and where the subject has got to. */
    fill(status) {
      if (state === FILM.NONE) return;
      if (state === FILM.ASKED) { status.trick = 'ASKING…'; return; }
      if (take > 0 && !(status.pot > 0)) { status.pot = take; status.combo = mult(); status.trick = framed ? SHOTS[shot] : 'KEEP THEM IN SHOT'; }
      else if (!status.trick) status.trick = framed ? SHOTS[shot] : 'KEEP THEM IN SHOT';
    },
    /** Put away without paying out, as when you get on a bus. */
    drop() { wrap(false); end(0); },
    save: () => [state, sub, near, seenFor, wait, asks, no, noT, note, notes, take, run, miss, away, scene, inScene, shot, framed, now, bumps, bumpT],
    load(o) {
      [state, sub, near, seenFor, wait, asks, no, noT, note, notes, take, run, miss, away, scene, inScene, shot, framed, now, bumps, bumpT] = o;
      mark.n = state === FILM.ON ? 1 : 0; if (mark.n) { npc.view(sub, alpha(), v); mark.x[0] = v.x; mark.z[0] = v.z; mark.h[0] = v.h; mark.state[0] = framed; }
    },
    hash: (h) => hashFields(h, state, sub, near, seenFor, wait, asks, no, noT, take, run, miss, away, scene, inScene, shot, framed, bumps, bumpT),
  };
}
