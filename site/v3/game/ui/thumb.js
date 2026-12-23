/* One-thumb skating: reads where a thumb goes and turns it into the same { steer, thr, btn } a stick and buttons give, so the physics never
   knows which controls you use. createThumb() has no DOM and is tested by tests_js/game/thumb.test.mjs; thumb_ui.js wires it to the page.

   The bottom of the screen is the deck. Your thumb pulls a ball there, and the ball is the skater's weight:
     left, right      lean; a fast swipe to a side breaks the wheels loose, and they stay loose while the thumb stays out there
     up, down         crouch; stand up tall and lean back, which brakes. Swipe sideways while low: a drift. While tall: a check
     lift the thumb   lets go: in the middle of a swing the board goes on round to a 180. Touch again
                      and hold, and it carries on to a 360
     tap an edge      one push with that foot
   Above the deck is the flick zone:
     swipe up into it            ollie, higher out of a crouch and with a faster swipe
     swipe up, keep hold, move   the body turns with the thumb
     flick and let go            the way the thumb was going as it left counts: straight up is an ollie, up and to a side a kickflip or heelflip, flat to a side a shove-it or 360 flip
     touch again in the air      turns the body too, so a flick then a hold is a flip with a 180
   A turn held into the swipe also carries into the air. */
const B = { JUMP: 1, TRICK: 2, SLIDE: 4, GRAB: 16 };

export const THUMB = {
  reach: 78, rise: 52,          // px of travel for a full lean, and for a full crouch or lean back
  dead: 0.07, curve: 1.35,      // nothing near the middle, and finer control there than at the edge
  low: 0.8,                     // the most forward this sends: short of a push (TUNE.kickThr in sim/rider.js)
  edge: 0.24, tapMs: 220, tapPx: 14, // share of the width at each side where a tap is a push
  swipe: 0.62, swipeOut: 0.42, swipeMs: 90, // px/ms sideways, and share of reach, that break the wheels loose
  stay: 0.3,                    // closer to the middle than this the wheels grip again
  up: 0.55, upPx: 34, upMs: 110, hard: 1.9, // px/ms upward, and least travel, for a flick; px/ms that counts as the hardest
  flickMs: 280, hookMs: 60, straight: 0.42, flat: 1.15, // let go within this of the pop and it was a flick; angle from straight up (rad) for an ollie, and beyond which it is flat
  spinPx: 46, spinDead: 0.25,   // px of travel for a full turn of the body in the air
  againMs: 380, keepMs: 1200,    // touch again this soon after lifting out of a slide to keep the board turning, for at most this long
  carry: 0.5,                   // lean that carries into the air as a turn
};
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), sgn = (v) => (v < 0 ? -1 : 1);

/** Which flip a flick asks for: dx, dy in px, y down. The stick values are the ones pickFlip in sim/tricks.js reads. null = no flip. */
export function flickFlip(dx, dy) {
  const a = Math.atan2(dx, -dy), w = Math.abs(a);
  if (w < THUMB.straight) return null;
  if (w > 2.5) return { steer: 0, thr: -127, name: 'impossible' };
  if (w < THUMB.flat) return a > 0 ? { steer: 0, thr: 0, name: 'kickflip' } : { steer: -127, thr: 0, name: 'heelflip' };
  return a > 0 ? { steer: 127, thr: 0, name: 'shove-it' } : { steer: 0, thr: 127, name: '360 flip' };
}

/** right: this is the right one of two sticks (flick_ui.js). It starts anywhere, steers only a slide or a spin, never pushes, and pulling down crouches. */
export function createThumb({ right = false } = {}) {
  let W = 390, H = 844, top = 675;                // screen and the y where the deck begins
  const touches = new Map();                      // id -> { zone, ox, oy, x, y, t0, moved, trail: [[t, x, y, lean], ...], done }
  const queue = [];                               // whole ticks to send before anything else
  let deck = null, air = null, slide = 0, flying = false, wasFlying = false, popAt = -1e9, twirl = 0, thrown = 0, thrownAt = -1e9, last = { x: 0, y: 0 };

  const past = (p, t, ms) => { let o = p.trail[0]; for (const q of p.trail) { if (t - q[0] <= ms) break; o = q; } return o; };
  /* the quickest the thumb went just now, px/ms, sideways (axis 1) or down the screen (axis 2): the best stretch of the last few moments, so resting before a swipe does not slow it */
  const quickest = (p, t, axis, ms) => { let v = 0; for (const q of p.trail) { const dt = t - q[0]; if (dt < 22 || dt > ms) continue; const u = ((axis === 1 ? p.x : p.y) - q[axis]) / dt; if (Math.abs(u) > Math.abs(v)) v = u; } return v; };
  const lean = (p) => { const v = clamp((p.x - p.ox) / THUMB.reach, -1, 1), a = Math.abs(v); return a < THUMB.dead ? 0 : sgn(v) * ((a - THUMB.dead) / (1 - THUMB.dead)) ** THUMB.curve; };
  const depth = (p) => { const v = clamp((p.oy - p.y) / THUMB.rise, -1, 1); return Math.abs(v) < 0.16 ? 0 : v; };

  /* the way the thumb was going as it let go, so an upward swipe can hook to a side at the end */
  const hook = (p, t) => { const n = p.trail[p.trail.length - 1], o = past(p, n[0], THUMB.hookMs); return [n[1] - o[1], n[2] - o[2]]; };
  function pop(p, t, speed) {
    const snap = clamp((speed - THUMB.up) / (THUMB.hard - THUMB.up), 0, 1), s = p.zone === 'deck' ? (past(p, t, THUMB.upMs)[3] || 0) : last.x, steer = Math.round(s * 127);
    twirl = Math.abs(s) > THUMB.carry ? sgn(s) : 0;
    queue.push({ steer, thr: Math.round(THUMB.low * 127), btn: B.JUMP }, { steer, thr: Math.round((0.45 + 0.55 * snap) * 127), btn: 0 }); // forward on the tick of letting go is the snap of the pop
    popAt = t; slide = 0; p.zone = 'air'; p.popped = true; p.fx = past(p, t, THUMB.upMs)[1]; p.hx = p.x; p.held = t; air = p; if (deck === p) deck = null;
  }
  function flicked(p, t) { // upward, fast, far enough, and into the zone above the deck
    const o = past(p, t, THUMB.upMs), dy = o[2] - p.y; if (dy < THUMB.upPx || (!right && p.y > top - 4)) return 0;
    const v = -quickest(p, t, 2, THUMB.upMs); return v >= THUMB.up && dy > Math.abs(p.x - o[1]) * 0.45 ? v : 0;
  }

  const api = {
    /** Screen size and where the deck begins (px from the top). */
    size(w, h, deckTop) { W = w; H = h; top = deckTop; },
    /** Is the skater in the air? Told once a frame. */
    feel(inAir) { flying = !!inAir; if (wasFlying && !flying) { twirl = 0; if (air) { air.zone = 'spent'; air = null; } } wasFlying = flying; },
    down(id, x, y, t) {
      const p = { id, zone: right || y >= top ? 'deck' : 'zone', ox: x, oy: y, x, y, t0: t, moved: 0, trail: [[t, x, y]], popped: false, fx: x, hx: x, held: t }; touches.set(id, p);
      if (flying) { p.zone = 'air'; p.again = true; air = p; return; }
      if (p.zone === 'deck' && !deck) { deck = p; if (thrown && t - thrownAt < THUMB.againMs) p.keep = thrown; thrown = 0; p.oy = right ? y : clamp(y, top + THUMB.rise * 0.55, H - THUMB.rise * 0.55); if (Math.abs(p.oy - y) < THUMB.rise * 0.16) p.oy = y; }
    },
    move(id, x, y, t) {
      const p = touches.get(id); if (!p) return;
      p.x = x; p.y = y; p.moved = Math.max(p.moved, Math.hypot(x - p.trail[0][1], y - p.trail[0][2]), Math.hypot(x - p.ox, 0));
      p.trail.push([t, x, y]); while (p.trail.length > 2 && t - p.trail[1][0] > 200) p.trail.shift();
      if (p.zone === 'deck' || p.zone === 'zone') { const v = flying ? 0 : flicked(p, t); if (v) { pop(p, t, v); return; } }
      if (p !== deck) return;
      // the ball's middle follows a thumb that goes past the end, so turning back is felt at once
      if (Math.abs(p.x - p.ox) > THUMB.reach) p.ox = p.x - sgn(p.x - p.ox) * THUMB.reach;
      p.trail[p.trail.length - 1][3] = lean(p); // how far over it was, for a turn carried into the air
      const v = quickest(p, t, 1, THUMB.swipeMs), s = (p.x - p.ox) / THUMB.reach;
      if (Math.abs(v) >= THUMB.swipe && -quickest(p, t, 2, THUMB.swipeMs) < Math.abs(v) * 0.6 && sgn(v) === sgn(s) && Math.abs(s) >= THUMB.swipeOut) slide = sgn(s);
      else if (slide && s * slide < THUMB.stay) slide = 0;
    },
    up(id, t) {
      const p = touches.get(id); if (!p) return; touches.delete(id);
      if (p === deck) {
        thrown = slide; thrownAt = t; deck = null; slide = 0;
        const side = p.trail[0][1] < W * THUMB.edge ? -1 : p.trail[0][1] > W * (1 - THUMB.edge) ? 1 : 0;
        if (!right && side && t - p.t0 <= THUMB.tapMs && p.moved <= THUMB.tapPx) queue.push({ steer: side * 24, thr: 0, btn: B.GRAB }, { steer: 0, thr: 0, btn: 0 });
        for (const q of touches.values()) if (q.zone === 'deck') { deck = q; break; }
      } else if (p.zone === 'air') {
        const quick = p.again ? t - p.t0 <= THUMB.flickMs && Math.hypot(p.x - p.trail[0][1], p.y - p.trail[0][2]) > 26 : t - popAt <= THUMB.flickMs, f = quick ? (p.again ? flickFlip(p.x - p.ox, p.y - p.oy) || flickFlip(1, -1) : flickFlip(...hook(p, t))) : null;
        if (f) { queue.push({ steer: f.steer, thr: f.thr, btn: B.TRICK }); p.flip = f; if (Math.abs(p.x - p.fx) > 8) api.side = sgn(p.x - p.fx); }
        if (air === p) air = null;
      }
    },
    cancel() { touches.clear(); queue.length = 0; deck = air = null; slide = twirl = thrown = 0; },
    side: 1, // the way the last flick went, for a hold that does not move
    /** The input for one tick. t in ms. */
    read(t) {
      if (queue.length) return queue.shift();
      if (flying || air) {
        let s = twirl;
        if (air) {
          const d = air.x - (air.again ? air.ox : air.hx), v = clamp(d / THUMB.spinPx, -1, 1);
          if (Math.abs(v) > THUMB.spinDead) { s = v; if (v * twirl < 0) twirl = 0; } else if (air.again && t - air.t0 > 90) s = twirl || api.side; // touched again and held still
        }
        return { steer: Math.round(s * 127), thr: 0, btn: 0 };
      }
      if (!deck) { last.x = last.y = 0; return { steer: 0, thr: 0, btn: 0 }; }
      if (deck.keep && deck.moved < 24 && t - deck.t0 < THUMB.keepMs) return { steer: deck.keep * 127, thr: 0, btn: 0 }; // still pulling round
      deck.keep = 0; let s = lean(deck); const y = depth(deck); last.x = s; last.y = y;
      if (slide) { const out = clamp(((deck.x - deck.ox) * slide / THUMB.reach - THUMB.stay) / (1 - THUMB.stay), 0, 1); s = slide * (out * 1.7 - 0.7); } // far out digs in, nearer the middle eases the drift back across the street
      if (right) return { steer: slide ? Math.round(clamp(s, -1, 1) * 127) : 0, thr: !slide && y < 0 ? Math.round(-y * THUMB.low * 127) : 0, btn: slide ? B.SLIDE : 0 };
      return { steer: Math.round(clamp(s, -1, 1) * 127), thr: Math.round((y > 0 ? y * THUMB.low : y) * 127), btn: slide ? B.SLIDE : 0 };
    },
    /** For drawing: the thumb on the deck and what it is doing. */
    get view() { return { deck: deck && { ox: deck.ox, oy: deck.oy, x: deck.x, y: deck.y }, sliding: !!slide, flicking: !!air }; },
  };
  return api;
}
