/* One-thumb skating: reads where a thumb goes and turns it into the same { steer, thr, btn } a stick and buttons give, so the physics never
   knows which controls you use. createThumb() has no DOM and is tested by tests_js/game/thumb.test.mjs; thumb_ui.js wires it to the page.

   The bottom of the screen is the deck. Your thumb pulls a ball there, and the ball is the skater's weight. Forward is low and back is tall,
   rolling or sliding:
     left, right      lean; a fast swipe to a side breaks the wheels loose, and they stay loose while the thumb stays out there. Further out is more
                      sideways; past the mark near the middle they grip. A fast swipe back swings the board to the other side
     forward, back    rolling: tuck, which stays until the thumb comes back past the middle; stand up tall, and right back is the arms-out air brake
                      sliding: lean in until a hand is on the street; squat in the middle; stand up in the slide. It can change all through one, and the
                      body trails the thumb
     a spin           how fast and how wound up the sweep is, and whether the weight is off the wheels: forward to crouch, back to rise as you sweep over
                      from the other side, forward again to catch it.
   A steering thumb may go anywhere on the screen: past the line is only further forward, never a brake.
   It can still flick: thrown up past the line and let go at that speed is an ollie or a flip, and a quick stroke down and off the screen a push.
     lift the thumb   lets go
   Above the deck is the flick zone, for touches that begin there. A steering thumb never pushes or pops, wherever it goes:
     swipe down toward the deck  one push; stay down and the thumb steers
     swipe up                    ollie, higher out of a crouch and with a faster swipe
     swipe up, keep hold, move   the body turns with the thumb
     flick and let go            the way the thumb was going as it left counts: straight up is an ollie, up and to a side a kickflip or heelflip, flat to a side a shove-it or 360 flip
     touch again in the air      turns the body too, so a flick then a hold is a flip with a 180
   A turn held into the swipe also carries into the air. */
const B = { JUMP: 1, TRICK: 2, SLIDE: 4, GRAB: 16 }; // on the ground GRAB is a push

export const THUMB = {
  reach: 78, rise: 56,          // px of travel for a full lean, and for a full crouch or lean back
  dead: 0.07, curve: 1.35,      // nothing near the middle, and finer control there than at the edge
  low: 0.8,                     // the most forward this sends: short of a push (TUNE.kickThr in sim/rider.js)
  hold: 0.42, off: -0.2,        // this much of a crouch locks the tuck, and it stays until the thumb is this far below the middle
  kick: 0.45, kickPx: 48,       // px/ms downward, and px of travel, in the flick zone that make a push
  kickV: 2, kickLong: 170, kickTicks: 5, // px/ms and px of the hardest push, half of it from each; ticks in which a swipe that goes on still adds to it
  tall: -0.22, squat: 0.5, coilMs: 300, // height sent standing in a slide (short of any brake), and squatting, and how long a tuck is kept for a pop after the thumb lifts
  swipe: 0.62, swipeOut: 0.42, swipeMs: 90, // px/ms sideways, and share of reach, that break the wheels loose
  room: 18, level: 0.25,        // the travel back to standing tall is `rise`, or what is left of the screen, but no less than this (px); share of the travel round the middle that is still a level squat
  stay: 0.3,                    // closer to the middle than this the wheels grip again
  up: 0.55, upPx: 34, upMs: 110, hard: 1.9, // px/ms upward, and least travel, for a flick; px/ms that counts as the hardest
  offPx: 80, offMs: 220, offRest: 40, offOver: 40, // a thumb thrown off the deck: px it rose in its last ms, still going within this many ms of lifting, and px past the line it had to get. Steering never leaves like that
  strokeMs: 350, strokePx: 80,  // a touch this short that only went down, this far: a push begun a little too low
  flickMs: 280, hookMs: 60, straight: 0.42, flat: 1.15, // let go within this of the pop and it was a flick; angle from straight up (rad) for an ollie, and beyond which it is flat
  spinPx: 46, spinDead: 0.25,   // px of travel for a full turn of the body in the air
  backV: 1, backOut: 0.7, reMs: 450, reOut: 0.5, // px/ms and share of reach that throw a held slide back the other way; for this long after the wheels gripped, easing this far out again slides without a swipe
  hangPx: 20,                   // px back toward the middle that catch a board going round
  againMs: 380, keepMs: 1200,    // touch again this soon after lifting out of a slide to keep the board turning, for at most this long
  carry: 0.5,                   // lean that carries into the air as a turn
};
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), sgn = (v) => (v < 0 ? -1 : 1);

/** Which flip a flick asks for: dx, dy in px, y down. The stick values are the ones pickFlip in sim/tricks.js reads. null = no flip. */
export function flickFlip(dx, dy, stance = 1) { // the board flips off the toes or heels, so a regular rider mirrors a goofy one
  dx *= stance;
  const a = Math.atan2(dx, -dy), w = Math.abs(a);
  if (w < THUMB.straight) return null;
  if (w > 2.5) return { steer: 0, thr: -127, name: 'impossible' };
  if (w < THUMB.flat) return a > 0 ? { steer: 0, thr: 0, name: 'kickflip' } : { steer: -127, thr: 0, name: 'heelflip' };
  return a > 0 ? { steer: 127, thr: 0, name: 'shove-it' } : { steer: 0, thr: 127, name: '360 flip' };
}

/** right: this is the right one of two sticks (flick_ui.js). It starts anywhere, steers only a slide or a spin, never pushes, and pulling down crouches. */
export function createThumb({ right = false } = {}) {
  let R = THUMB.reach, RISE = THUMB.rise;         // px for a full lean and a full crouch, on this board
  let W = 390, H = 844, top = 675;                // screen and the y where the deck begins
  const touches = new Map();                      // id -> { zone, ox, oy, x, y, t0, moved, trail: [[t, x, y, lean], ...], done }
  const queue = [];                               // whole ticks to send before anything else
  let deck = null, air = null, slide = 0, flying = false, wasFlying = false, popAt = -1e9, twirl = 0, thrown = 0, thrownAt = -1e9, tuck = false, tucked = -1e9, far = 0, held = 0, push = null, pace = 0, went = 0, gripAt = -1e9, last = { x: 0, y: 0 }; // far: how far out the thumb has been in this slide

  const past = (p, t, ms) => { let o = p.trail[0]; for (const q of p.trail) { if (t - q[0] <= ms) break; o = q; } return o; };
  /* the quickest the thumb went just now, px/ms, sideways (axis 1) or down the screen (axis 2): the best stretch of the last few moments, so resting before a swipe does not slow it */
  const quickest = (p, t, axis, ms) => { let v = 0; for (const q of p.trail) { const dt = t - q[0]; if (dt > ms) continue; const u = ((axis === 1 ? p.x : p.y) - q[axis]) / Math.max(dt, 22); if (Math.abs(u) > Math.abs(v)) v = u; } return v; };
  const lean = (p) => { const v = clamp((p.x - p.ox) / R, -1, 1), a = Math.abs(v); return a < THUMB.dead ? 0 : sgn(v) * ((a - THUMB.dead) / (1 - THUMB.dead)) ** THUMB.curve; };
  const backRoom = (p) => (right ? RISE : clamp(H - 2 - p.oy, THUMB.room, RISE));
  const depth = (p) => { const d = p.oy - p.y, v = clamp(d / (d < 0 ? backRoom(p) : RISE), -1, 1); return Math.abs(v) < 0.16 ? 0 : v; };

  /* the way the thumb was going as it let go, so an upward swipe can hook to a side at the end */
  const hook = (p, t) => { const n = p.trail[p.trail.length - 1], o = past(p, n[0], THUMB.hookMs); return [n[1] - o[1], n[2] - o[2]]; };
  function pop(p, t, speed) {
    const snap = clamp((speed - THUMB.up) / (THUMB.hard - THUMB.up), 0, 1), s = p.zone === 'deck' ? (past(p, t, THUMB.upMs)[3] || 0) : last.x, steer = Math.round(s * 127);
    twirl = Math.abs(s) > THUMB.carry ? sgn(s) : 0;
    queue.push({ steer, thr: Math.round(THUMB.low * 127), btn: B.JUMP }, { steer, thr: Math.round((0.45 + 0.55 * snap) * 127), btn: 0 }); // forward on the tick of letting go is the snap of the pop
    popAt = t; slide = 0; p.zone = 'air'; p.popped = true; p.fx = past(p, t, THUMB.upMs)[1]; p.hx = p.x; p.held = t; air = p; if (deck === p) deck = null;
  }
  function flicked(p, t) { // upward, fast, far enough, and into the zone above the deck
    const o = past(p, t, THUMB.upMs), dy = o[2] - p.y; if (dy < THUMB.upPx) return 0;
    const v = -quickest(p, t, 2, THUMB.upMs); return v >= THUMB.up && dy > Math.abs(p.x - o[1]) * 0.45 ? v : 0;
  }

  /* a swipe down that began above the deck: a push. Up and down cannot be mixed up, and each touch pushes once until it turns back up */
  function kicked(p, t) {
    if (p.kicked) { if (push && push.p === p && p.y > push.y) shove(p, t); if (p.trail[p.trail.length - 2][2] - p.y > 3) { p.kicked = false; p.ky = p.y; p.kx = p.x; } return; }
    if (p.y < p.ky) { p.ky = p.y; p.kx = p.x; }
    const dy = p.y - p.ky; if (dy < THUMB.kickPx || dy < Math.abs(p.x - p.kx) * 1.2 || quickest(p, t, 2, THUMB.upMs) < THUMB.kick) return;
    p.kicked = true; push = { p, y: p.ky, v: 0, n: THUMB.kickTicks }; shove(p, t); // the sim swaps feet by itself
  }
  /* how hard the push is, 0..1: how fast and how long the swipe has been so far */
  function shove(p, t) {
    push.v = Math.max(push.v, quickest(p, t, 2, THUMB.upMs)); push.f = 0.5 * clamp((push.v - THUMB.kick) / (THUMB.kickV - THUMB.kick), 0, 1) + 0.5 * clamp((p.y - push.y - THUMB.kickPx) / (THUMB.kickLong - THUMB.kickPx), 0, 1);
  }
  /* a thumb that leaves the deck at speed was not steering */
  function thrownOff(p, t) {
    const n = p.trail[p.trail.length - 1], o = past(p, t, THUMB.offMs), v = quickest(p, n[0], 2, THUMB.upMs), dx = Math.abs(p.x - o[1]); if (t - n[0] > THUMB.offRest) return;
    if (-v >= THUMB.up && o[2] - p.y >= THUMB.offPx && p.y < top - THUMB.offOver && o[2] - p.y > dx * 0.45) {
      pop(p, t, -v); // and letting go then flips it like any other flick
    } else if (v >= THUMB.kick && t - p.t0 <= THUMB.strokeMs && p.y - p.y0 >= THUMB.strokePx && p.y - p.y0 > dx * 1.2) { push = { p, y: p.y0, v: 0, n: 2 }; shove(p, n[0]); }
  }
  /* a touch that comes to rest on the deck steers, wherever it began */
  function settle(p, y) {
    p.zone = 'deck'; if (deck) return; deck = p; tuck = false; slide = 0; p.ox = p.x; p.oy = y;
  }

  /* where the weight goes in a slide: 0 standing, thumb back; 1 squatting; 2 thumb forward, leaned in on a hand */
  const height = (p) => { const y = depth(p), a = Math.max(0, Math.abs(y) - THUMB.level) / (1 - THUMB.level); return 1 + (y < 0 ? -a : a); };

  const api = {
    /** Screen size, where the deck begins (px from the top), and how tall it is beside a longboard's (1): on a shorter one the same thumb does more, so it is quicker and twitchier. */
    size(w, h, deckTop, tall = 1) { W = w; H = h; top = deckTop; if (!right) { R = THUMB.reach * (0.5 + 0.5 * tall); RISE = THUMB.rise * tall; } },
    /** Is the skater in the air? Told once a frame. A thumb still down on landing steers again, or can push or pop. */
    feel(inAir) { flying = !!inAir; if (wasFlying && !flying) { twirl = 0; if (air) { const p = air, n = p.trail[p.trail.length - 1]; air = null; p.trail = [n]; p.ky = p.y; p.kx = p.x; p.kicked = false; if (right || p.y >= top) settle(p, p.y); else p.zone = 'zone'; } } wasFlying = flying; },
    down(id, x, y, t) {
      const p = { id, zone: right || y >= top ? 'deck' : 'zone', ox: x, oy: y, x, y, y0: y, t0: t, moved: 0, trail: [[t, x, y]], popped: false, fx: x, hx: x, held: t, ky: y, kx: x, kicked: false }; touches.set(id, p);
      if (flying) { p.zone = 'air'; p.again = true; air = p; return; }
      if (p.zone === 'deck' && !deck) { settle(p, y); if (thrown && t - thrownAt < THUMB.againMs) p.keep = thrown; thrown = 0; }
    },
    move(id, x, y, t) {
      const p = touches.get(id); if (!p) return;
      p.x = x; p.y = y; p.moved = Math.max(p.moved, Math.hypot(x - p.trail[0][1], y - p.trail[0][2]), Math.hypot(x - p.ox, 0));
      p.trail.push([t, x, y]); while (p.trail.length > 2 && t - p.trail[1][0] > 200) p.trail.shift();
      if (p.zone === 'zone' || (right && p.zone === 'deck')) { const v = flying ? 0 : flicked(p, t); if (v) { pop(p, t, v); return; } }
      if (p.zone === 'zone' && !flying) { kicked(p, t); if (p.y >= top + 24 && quickest(p, t, 2, 60) < 0.25) settle(p, p.y); }
      if (p !== deck) return;
      // the ball's middle follows a thumb that goes past the end, so turning back is felt at once. But never forward: a thumb that strayed up over the line
      // and eased back would then be behind the middle, standing up and braking, still far above where it came down
      if (Math.abs(p.x - p.ox) > R) p.ox = p.x - sgn(p.x - p.ox) * R;
      p.trail[p.trail.length - 1][3] = lean(p); // how far over it was, for a turn carried into the air
      if (!right && p.y - p.oy > RISE) p.oy = p.y - RISE;
      if (!right && p.oy > H - 2 - THUMB.room) p.oy = Math.min(p.oy, Math.max(p.y, H - 2 - THUMB.room)); // begun at the very foot of the screen: come up a little and there is room behind to go back to
      const v = quickest(p, t, 1, THUMB.swipeMs), s = (p.x - p.ox) / R;
      if (Math.abs(v) >= THUMB.swipe && -quickest(p, t, 2, THUMB.swipeMs) < Math.abs(v) && sgn(v) === sgn(s) && Math.abs(s) >= THUMB.swipeOut) { if (slide !== sgn(s)) { far = 0; tuck = false; went = last.x; slide = sgn(s); pace = Math.abs(v) / R; } else if (pace) pace = Math.max(pace, Math.abs(v) / R); } // the slide lets go of the tuck
      if (p.keep && (p.x - p.ox) * p.keep < -THUMB.hangPx) { p.hang = p.keep; p.keep = 0; p.cx = p.x; }
      if (p.hang) { // caught: small moves trim the angle, a fast one back throws it
        if (v * p.hang < -THUMB.backV && (p.x - p.cx) * p.hang < -R * 0.35) { slide = -p.hang; p.hang = 0; far = 1; p.ox = p.x - slide * R; }
        return;
      }
      const from = past(p, t, THUMB.swipeMs)[1];
      if (slide && v * slide < -THUMB.backV && (p.x - from) * slide < -R * THUMB.backOut) { slide = -slide; pace = 0; far = 1; p.ox = p.x - slide * R; return; }
      if (!slide && held && t - gripAt < THUMB.reMs && s * held > THUMB.reOut) { slide = held; far = 0.8; }
      if (slide) far = Math.max(far, s * slide);
      if (slide && s * slide < THUMB.stay) { held = slide; gripAt = t; slide = 0; p.rest = p.y; }
    },
    up(id, t) {
      const p = touches.get(id); if (!p) return; touches.delete(id);
      if (p === deck && !right && !flying && !slide && !p.hang && !p.keep) thrownOff(p, t);
      if (p === deck) {
        thrown = slide; thrownAt = t; if (tuck) tucked = t; deck = null; slide = 0;
        for (const q of touches.values()) if (q.zone === 'deck') { deck = q; break; }
      } else if (p.zone === 'air') {
        const quick = p.again ? t - p.t0 <= THUMB.flickMs && p.y - p.oy < 20 && Math.hypot(p.x - p.ox, p.y - p.oy) > 26 : t - popAt <= THUMB.flickMs, f = quick ? (p.again ? flickFlip(p.x - p.ox, p.y - p.oy, api.stance) || flickFlip(1, -1) : flickFlip(...hook(p, t), api.stance)) : null;
        if (f) { queue.push({ steer: f.steer, thr: f.thr, btn: B.TRICK }); p.flip = f; if (Math.abs(p.x - p.fx) > 8) api.side = sgn(p.x - p.fx); }
        if (air === p) air = null;
      }
    },
    cancel() { touches.clear(); queue.length = 0; push = null; deck = air = null; slide = twirl = thrown = held = 0; tuck = false; tucked = -1e9; },
    stance: 1, // 1 goofy, -1 regular
    side: 1, // the way the last flick went, for a hold that does not move
    /** The input for one tick. t in ms. */
    read(t) {
      if (queue.length) return queue.shift();
      if (push && (flying || air || slide)) push = null;
      if (push) { const f = push.f; if (--push.n <= 0) push = null; return { steer: deck ? Math.round(lean(deck) * 127) : 0, thr: Math.max(1, Math.round(f * 100)), btn: B.GRAB }; }
      if (flying || air) {
        let s = twirl;
        if (air) {
          const d = air.x - (air.again ? air.ox : air.hx), v = clamp(d / THUMB.spinPx, -1, 1);
          if (Math.abs(v) > THUMB.spinDead) { s = v; if (v * twirl < 0) twirl = 0; } else if (air.again && t - air.t0 > 90) s = twirl || api.side; // touched again and held still
        }
        return { steer: Math.round(s * 127), thr: 0, btn: 0 };
      }
      if (!deck) { last.x = last.y = 0; return { steer: 0, thr: t - tucked < THUMB.coilMs ? Math.round(THUMB.low * 127) : 0, btn: 0 }; }
      if (deck.keep && deck.moved < 24 && t - deck.t0 < THUMB.keepMs) return { steer: deck.keep * 127, thr: 0, btn: 0 }; // still pulling round
      deck.keep = 0; if (deck.hang) return { steer: Math.round(clamp((deck.x - deck.cx) / R, -0.9, 0.9) * 127), thr: 0, btn: B.SLIDE };
      let s = lean(deck); let y = depth(deck);
      if (deck.rest !== undefined) { if (slide || Math.abs(deck.y - deck.rest) > THUMB.room) deck.rest = undefined; else y = Math.max(y, THUMB.tall); } // out of a stand-up slide you roll on standing: the air brake waits for the thumb to ask
      last.x = s; last.y = y;
      if (slide) { const back = clamp((far - (deck.x - deck.ox) * slide / R) / Math.max(0.15, far - THUMB.stay), 0, 1); s = slide * (1 - back * 1.9); if (pace) { went += slide * pace * 1000 / 60; if ((s - went) * slide > 0) s = went; else pace = 0; } } // as far out as it went digs in, coming back eases the drift across the street. It gets there no faster than the thumb swept: that is the swing going in
      const sit = slide ? height(deck) : 1, asked = sit < 1 ? THUMB.tall + (THUMB.squat - THUMB.tall) * sit : THUMB.squat + (THUMB.low - THUMB.squat) * (sit - 1);
      if (right) tuck = false; else if (y > THUMB.hold && !slide) tuck = true; else if ((deck.oy - deck.y) / RISE < THUMB.off) tuck = false;
      if (right) return { steer: slide ? Math.round(clamp(s, -1, 1) * 127) : 0, thr: slide ? 0 : y < 0 ? Math.round(-y * THUMB.low * 127) : 0, btn: slide ? B.SLIDE : 0 };
      if (slide) return { steer: Math.round(clamp(s, -1, 1) * 127), thr: Math.round(asked * 127), btn: s * slide > 0.15 || !pace ? B.SLIDE : 0 };
      return { steer: Math.round(clamp(s, -1, 1) * 127), thr: Math.round((tuck ? THUMB.low : y > 0 ? y * THUMB.low : y) * 127), btn: 0 };
    },
    /** For drawing: the thumb on the deck and what it is doing. */
    get view() { return { reach: R, rise: RISE, deck: deck && { ox: deck.ox, oy: deck.oy, x: deck.x, y: deck.y }, sliding: !!slide || !!(deck && deck.hang), grip: slide && deck ? deck.ox + slide * THUMB.stay * R : null, tucked: tuck && !!deck, back: deck ? backRoom(deck) : RISE, flicking: !!air }; },
  };
  return api;
}
