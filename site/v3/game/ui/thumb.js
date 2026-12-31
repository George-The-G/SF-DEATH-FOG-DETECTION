/* One-thumb skating: reads where a thumb goes and turns it into the same { steer, thr, btn } a stick and buttons give, so the physics never
   knows which controls you use. createThumb() has no DOM and is tested by tests_js/game/thumb.test.mjs; thumb_ui.js wires it to the page.

   The bottom of the screen is the deck. Your thumb pulls a ball there, and the ball is the skater's weight. Forward is low and back is tall,
   rolling or sliding:
     left, right      lean; a fast swipe to a side breaks the wheels loose, and they stay loose while the thumb stays out there. Further out is more
                      sideways; past the mark near the middle they grip. A fast swipe back swings the board to the other side
     forward, back    rolling: lean forward, crouch, tuck, as low as the thumb is far; stand up tall, and held right back for a moment the arms go out, the air brake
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
     flick and let go            the way the whole swipe went counts (FLIPS): straight up is an ollie, up and to a side a kickflip or heelflip, flat to a side a shove-it or 360 flip,
                                 up and back down again an impossible
     touch again in the air      turns the body too, so a flick then a hold is a flip with a 180
   A turn held into the swipe also carries into the air.
   For the realistic skater the thumb keeps turning the board all through a slide: see api.follow.
   For the new skater (rise): while one thumb holds a slide, another finger anywhere on the screen is a hand on the board, for as long as it stays. */
const B = { JUMP: 1, TRICK: 2, SLIDE: 4, KICK: 8, GRAB: 16, HOLD: 128 }; // on the ground GRAB is a push

// @sec: settings
export const THUMB = {
  reach: 78, rise: 62,          // px of travel for a full lean, and for a full crouch or lean back
  dead: 0.07, curve: 1.35,      // nothing near the middle, and finer control there than at the edge
  low: 0.8,                     // the most forward this sends: short of a push (TUNE.kickThr in sim/rider.js)
  riseMin: 38,                  // however short the deck, there is room for the heights in between
  still: 0.1, tuck: 0.7,        // share of the travel round the middle that is just riding, and from where on it is called a tuck
  stand: 0.5, back: 0.8, backMs: 400, backLean: 0.45, backRest: 700, // back this far (as sent) is only standing tall. Braking takes a thumb held beyond `back` for backMs, not leaning more than backLean, and not this soon after a slide: a stand-up slide is set up from the same place
  kick: 0.3, kickPx: 40,       // px/ms downward, and px of travel, in the flick zone that make a push
  kickLong: 330, kickMs: [120, 420], kickFar: 0.6, kickTicks: 3, reachPx: 200, reachFar: 0.85, // reachPx, reachFar: the same two for createThumb({ rise }), whose hard push is a long swipe, quick or not: a phone has no room for 330 px, and nobody swipes slowly to push hard
   // px of the longest push; ms of the quickest and the slowest swipe; how much of the strength is distance, the rest is time; ticks the push goes on after the thumb last moved. A small quick swipe is a short kick, a long one a long kick
  tall: -0.22, squat: 0.5, coilMs: 300, // height sent standing in a slide (short of any brake), and squatting, and how long a tuck is kept for a pop after the thumb lifts
  swipe: 0.62, swipeOut: 0.42, swipeMs: 90, swungMs: 120, // px/ms sideways, and share of reach, that break the wheels loose. swungMs: how long after it the realistic skater still kicks
  room: 18, standAt: -0.32, squatTo: 0.3, handAt: 0.85, // the travel back to standing tall is `rise`, or what is left of the screen, but no less than this (px); in a slide: thumb back this far stands right up, level to squatTo squats, handAt is a hand down
  stay: 0.3,                    // closer to the middle than this the wheels grip again
  up: 0.55, upPx: 34, upMs: 110, hard: 1.9, // px/ms upward, and least travel, for a flick; px/ms that counts as the hardest
  offPx: 80, offMs: 220, offRest: 40, offOver: 40, // a thumb thrown off the deck: px it rose in its last ms, still going within this many ms of lifting, and px past the line it had to get. Steering never leaves like that
  strokeMs: 350, strokePx: 80,  // a touch this short that only went down, this far: a push begun a little too low
  flickMs: 280, hookMs: 60, straight: 0.42, flat: 1.15, // let go within this of the pop and it was a flick; angle from straight up (rad) for an ollie, and beyond which it is flat
  flatPx: 56, flatV: 0.7, flatUp: 45, dropPx: 34, // px sideways and px/ms that make a flat flick, and how far above the line it has to be; px back down before letting go for an impossible
  spinPx: 46, spinDead: 0.25, spinMs: 110,   // px of travel for a full turn of the body in the air, and how long after the pop the swipe itself still doesn't count
  backV: 1, backOut: 0.7, reMs: 450, reOut: 0.5, // px/ms and share of reach that throw a held slide back the other way; for this long after the wheels gripped, easing this far out again slides without a swipe
  walkPx: 72, walkDead: 0.12, // on foot: px from where the thumb came down to a full run, and the share of it round the middle that does nothing
  hangPx: 20,                   // px back toward the middle that catch a board going round
  againMs: 380, keepMs: 1200,    // touch again this soon after lifting out of a slide to keep the board turning, for at most this long
  upFrom: 0.35, upMsMax: 600, upFar: 0.65, upOut: 0.5, // only with createThumb({ rise }): crouched at least this deep within this many ms of the swipe, the share of `rise` to come back to stand right up, and the share of reach out from which that counts
  freeRest: 60, handSoon: 0.62, lowSoon: 1.35, // only with letGo: ms since it last moved that make it a rest. handSoon: handAt with rise; lowSoon: a full tuck that much sooner
  uPx: 65, uMs: 900, uEnd: 320, uCurl: 0.35, uIn: 0.4, uSide: 0.15, uFlick: 0.35, uWide: 0.9, uSwept: 700, uTurn: 90, // only with letGo, a U: across to a side, then up or down out there, and lift. px of that second leg (less on a low screen), ms it may take, and ms before the lift it has to have gone on until; how much of its length the end may curl back in, the share of reach to still be out at, and how much further out than that leg the thumb may have been since it began: a stroke down before the swipe is no second half. In a carve that never let go it also takes a flick, px/ms along the leg, and a sweep across this wide (share of reach) in this many ms before it; the steer that says one half turn and no more
  sStep: 14, sMs: 1300, sRest: 130, sWait: 900, sCorner: 2.1, sFull: 200, sPast: [0.35, 0.12], sRound: 1.5, sLess: 300, sStop: 330, sHold: 0.8, sHalf: 130, sSize: [0.55, 45], // only with letGo, a swirl: px between the points its way is read from, ms it may take, and how long the thumb may pause in it; degrees it has turned on from going straight out to that side at which it is a 360, without lifting, and how far (share of reach) past the middle it has to be by then: a rider who stands up in a check and comes home stops at the middle, and one who throws it over to the other side goes straight: no stretch of a swirl is straight (within 30 degrees) for longer than sRound (share of reach). The second sPast is for a thumb that has stopped there; lifted before how many drawn, with the way round from the other side, it is a 180 after all; before how many a thumb that stops and stays there holds a 270, and with how much lean; and from which a flick off its end is still a 180; how wide (share of reach) and how tall (px) it has to be
  wide: 100, slowV: 0.2, quickV: 0.36, foot: 10, line: 6, bak: [0.18, 30, 64], fwdMin: 70, even: 0.7, rest: 0.04, upPart: 0.72, // only with api.travel: px for a full lean by a slow thumb; px/ms below which it is slow, and from where it is quick and `reach` is enough; px kept free at the foot of the screen and under the line; the share of the deck, and least and most px, from the middle back to standing tall; the least px from the middle to the line, where the full tuck is; the bend that gives every height the same share of the way; the still middle; the share of the way back up that stands a slide up
  steadyMs: 90, steadyFrom: 0.25, steadyTo: 0.8, steadyPx: 35, catchUp: 0.6, lift: 0.5, // only with api.steady: ms over which the way of a stroke is judged; sideways px for each px up or down below which the lean stays as it is, and from which it follows in full; the most px the lean may lag the thumb, and how much of that each px sideways makes up; how much less of `free` there is up and down, so that all heights keep their room wherever the thumb lands
  offPxNew: 55, offOverNew: 12, // offPx and offOver with createThumb({ rise }), where a slide no longer hides a throw: a thumb still going up fast as it lifts, over the line, meant it
  band: 40, restMs: 250, off: 0.6, offLate: 220, wantMs: 50, carryMs: 190, toldMs: 700, // only with createThumb({ rise }): px over the line that still steer, since a full tuck and a hand down are at the line; ms a touch above that may rest before it steers too; a swipe going up at least this share of how fast it goes to a side may be a flick, so the wheels hold until it has stopped going up for wantMs; ms into a slide in which a throw still counts as one; carryMs: how long before the lift the lean is read that carries into the air as a turn, so that a flick to a side is not taken for one; ms a trick just asked for is still named
  lowFrom: 0.22, swipeLow: 0.45, turnMs: 60, turnPx: 0.014, turnBack: 0.012, turnSoon: 0.15, turnMost: 5, turnRoom: 88, sweep: 160, sweepOf: 0.41, goesPx: 0.065, calm: 14, leastRoom: 44, restsMs: 250, restsPx: 2, lags: 0.4, settles: 600, tips: 1.72, sees: 0.1, slack: 0.1, first: 0.95, pastPx: 0.038, square: 1.5, whole: 2.88, rolling: 2.97, nearly: 2.5, oldTo: 0.2, eases: 0.9, pull: 40, loosened: 2.2, enterMs: 260, handFrom: [0.53, 0.12], handLow: 0.16, handWith: [-0.1, 0.2], sinkMs: [150, 450], lowCross: [400, 45], // only with api.follow
  mid: 0.17,                    // only with createThumb({ rise }): share of the screen to each side of the middle in which a push is with whichever foot is behind; further out it is with the foot on that side
  grabPx: 24, grabMs: 110, grabFor: 300,                       // only with createThumb({ rise }): px a second finger moves, while the first holds a slide, to ask for another grab than the nearest, how long it may lie still before it is that one, and ms after a slide in which it still belongs to it
  carry: 0.5,                   // lean that carries into the air as a turn
};
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), sgn = (v) => (v < 0 ? -1 : 1);

/** The flips and how to do them, for a goofy rider; a regular one mirrors left and right. path: the swipe in a box 24 wide and high. */
export const FLIPS = [
  { id: 1, name: 'Kickflip', path: 'M5 20L19 6', say: ['up and to the right', 'up and to the left'] },
  { id: 2, name: 'Heelflip', path: 'M19 20L5 6', say: ['up and to the left', 'up and to the right'] },
  { id: 3, name: 'Pop shove-it', path: 'M3 12H21', say: ['flat to the right', 'flat to the left'] },
  { id: 4, name: '360 flip', path: 'M21 12H3', say: ['flat to the left', 'flat to the right'] },
  { id: 5, name: 'Impossible', path: 'M8 20V7Q12 1 16 7V17', say: ['up and straight back down', 'up and straight back down'] },
];

/** Which flip a flick asks for: dx, dy in px, y down. The stick values are the ones pickFlip in sim/tricks.js reads. null = no flip. */
export function flickFlip(dx, dy, stance = 1) { // the board flips off the toes or heels, so a regular rider mirrors a goofy one
  dx *= stance;
  const a = Math.atan2(dx, -dy), w = Math.abs(a);
  if (w < THUMB.straight) return null;
  if (w > 2.5) return { steer: 0, thr: -127, name: 'impossible' };
  if (w < THUMB.flat) return a > 0 ? { steer: 0, thr: 0, name: 'kickflip' } : { steer: -127, thr: 0, name: 'heelflip' };
  return a > 0 ? { steer: 127, thr: 0, name: 'shove-it' } : { steer: 0, thr: 127, name: '360 flip' };
}

/** rise: controls of the new skater (skater/player.js) and of spikes/active_rider, off for today's. A slide begun out of a crouch stands up by how far the thumb comes back from there, not by where it first touched.
    api.letGo, with it: the board goes round as far as the thumb draws. Across to a side the wheels let go; then
      a U        up or down out there, and lift: a 180 (TRICK). Lifting without the second leg only lets go of the slide: that was too easy to do by accident. In a carve that never let go a U needs a flick at its end
      a swirl    on past the middle and round: a 360 (TRICK with BOOST), while the thumb is still at it
      three quarters of one, and stay: a 270, held like any check. Lifting the thumb ends it, or easing back the way it came
    Touching again catches the board (TRICK, no lean). */
/** right: this is the right one of two sticks (flick_ui.js). It starts anywhere, steers only a slide or a spin, never pushes, and pulling down crouches. */
export function createThumb({ right = false, rise: rises = false } = {}) {
  let R = THUMB.reach, RISE = THUMB.rise;         // px for a full lean and a full crouch, on this board
  let W = 390, H = 844, top = 675;                // screen and the y where the deck begins
  const touches = new Map();                      // id -> { zone, ox, oy, x, y, t0, moved, trail: [[t, x, y, lean], ...], done }
  const queue = [];                               // whole ticks to send before anything else
  let foot = false, loose = false, round = 0, swing = 0, lies = 0, slidT = -1e9, deck = null, air = null, slide = 0, flying = false, wasFlying = false, popAt = -1e9, twirl = 0, thrown = 0, thrownAt = -1e9, tuck = false, tucked = -1e9, backAt = 0, calm = -1e9, far = 0, held = 0, push = null, pace = 0, went = 0, gripAt = -1e9, freeAt = -1e9, slidAt = -1e9, armed = '', told = '', toldAt = -1e9, now = 0, last = { x: 0, y: 0 }, kept = 0; // far: how far out the thumb has been in this slide

  const past = (p, t, ms) => { let o = p.trail[0]; for (const q of p.trail) { if (t - q[0] <= ms) break; o = q; } return o; };
  /* the quickest the thumb went just now, px/ms, sideways (axis 1) or down the screen (axis 2): the best stretch of the last few moments, so resting before a swipe does not slow it */
  const quickest = (p, t, axis, ms) => { let v = 0; for (const q of p.trail) { const dt = t - q[0]; if (dt > ms) continue; const u = ((axis === 1 ? p.x : p.y) - q[axis]) / Math.max(dt, 22); if (Math.abs(u) > Math.abs(v)) v = u; } return v; };
  /* px that a sideways gesture is measured in. With api.travel a full lean is further out than that, and swipes stay the size they were */
  const G = () => (api.travel ? THUMB.reach : R);
  const lean = (p) => { const v = clamp(((p.fwd && api.steady && !slide ? p.lx : p.x) - p.ox) / (p.r || R), -1, 1), a = Math.abs(v); return a < THUMB.dead ? 0 : sgn(v) * ((a - THUMB.dead) / (1 - THUMB.dead)) ** THUMB.curve; };
  const backRoom = (p) => (p.bak ? p.bak : right ? RISE : clamp(H - 2 - p.oy, THUMB.room, RISE));
  const foreRoom = (p) => (p.fwd ? Math.max(THUMB.fwdMin, p.oy - top - THUMB.line) : RISE);
  /* only with travel: where the middle of the deck is, and how far from there a touch may bring it. The line stays the top whatever happens: a full tuck is there and nowhere past it */
  const home = () => { const [a, b, c] = THUMB.bak, bak = clamp((H - top) * a, b, c), y = Math.max(H - THUMB.foot - bak, top + THUMB.line + THUMB.fwdMin); return { x: W / 2, y, bak }; };
  const within = (x, y) => { const h = home(), f = clamp(api.free, 0, 1); return [clamp(x, h.x - (f * W) / 2, h.x + (f * W) / 2), clamp(y, h.y - f * (api.steady ? THUMB.lift : 1) * Math.max(0, h.y - top - THUMB.line - THUMB.fwdMin), h.y)]; };
  const depth = (p) => { const d = p.oy - p.y, v = clamp(d / (d < 0 ? backRoom(p) : foreRoom(p)), -1, 1), still = p.fwd ? THUMB.rest : THUMB.still; return Math.abs(v) < still ? 0 : sgn(v) * (Math.abs(v) - still) / (1 - still); };

  /* the way the thumb was going as it let go, so an upward swipe can hook to a side at the end */
  const hook = (p, t) => { const n = p.trail[p.trail.length - 1], o = past(p, n[0], THUMB.hookMs); return [n[1] - o[1], n[2] - o[2]]; };
  const before = (p, t) => (p.trail.find((q) => t - q[0] <= THUMB.carryMs) || p.trail[0])[3] || 0; // the lean, before a flick to a side could be taken for one
  function pop(p, t, speed) {
    const snap = clamp((speed - THUMB.up) / (THUMB.hard - THUMB.up), 0, 1), s = p.zone === 'deck' ? (rises ? (p.want ? p.want.lean : before(p, t)) : past(p, t, THUMB.upMs)[3] || 0) : last.x, steer = Math.round(s * 127);
    twirl = Math.abs(s) > THUMB.carry ? sgn(s) : 0;
    queue.push({ steer, thr: Math.round(THUMB.low * 127), btn: B.JUMP }, { steer, thr: Math.round((0.45 + 0.55 * snap) * 127), btn: 0 }); // forward on the tick of letting go is the snap of the pop
    told = 'ollie'; toldAt = popAt = t; slide = 0; p.zone = 'air'; p.popped = true; p.fx = past(p, t, THUMB.upMs)[1]; p.fy = past(p, t, THUMB.upMs)[2]; p.hi = p.y; p.hx = p.x; p.held = t; air = p; if (deck === p) deck = null;
  }
  /* what a flick was, seen whole: where it went, a snap to a side at its end if it was straight until then, and up and down again */
  function flipOf(p, t) {
    if (p.y - p.hi >= THUMB.dropPx && p.fy - p.hi >= THUMB.upPx) return flickFlip(0, 1, api.stance);
    const dx = p.x - p.fx, dy = Math.min(p.y - p.fy, -1); return flickFlip(dx, dy, api.stance) || flickFlip(...hook(p, t), api.stance);
  }
  function flat(p, t) { // sideways, fast, well above the deck: not a slide that began a little high, and not a push
    const o = past(p, t, THUMB.upMs), dx = Math.abs(p.x - o[1]); if (right || dx < THUMB.flatPx || p.y0 > top - THUMB.flatUp || p.y - o[2] > dx * 0.35) return 0;
    const v = Math.abs(quickest(p, t, 1, THUMB.upMs)); return v >= THUMB.flatV ? v : 0;
  }
  function flicked(p, t) { // upward, fast, far enough, and into the zone above the deck
    const o = past(p, t, THUMB.upMs), dy = o[2] - p.y; if (dy < THUMB.upPx) return 0;
    const dx = p.x - o[1], v = -quickest(p, t, 2, THUMB.upMs) * Math.hypot(dx, dy) / dy; return v >= THUMB.up && dy > Math.abs(dx) * 0.45 ? v : 0; // the speed along the swipe, so one to a side needs no more than one straight up
  }

  /* the foot on the side of the swipe pushes. The bits are LEFT and RIGHT of skater/rider.js */
  const footAt = (x) => (!rises || Math.abs(x / W - 0.5) < THUMB.mid ? 0 : x < W / 2 ? B.KICK : B.SLIDE);
  /* a swipe down that began above the deck: a push. Up and down cannot be mixed up, and each touch pushes once until it turns back up */
  function kicked(p, t) {
    if (p.kicked) { if (push && push.p === p && p.y > push.y) shove(p, t); if (p.trail[p.trail.length - 2][2] - p.y > 3) { p.kicked = false; p.ky = p.y; p.kx = p.x; p.kt = t; } return; }
    if (p.y < p.ky + 3 && !p.kicked) { p.ky = Math.min(p.y, p.ky); p.kx = p.x; p.kt = t; }
    const dy = p.y - p.ky; if (dy < THUMB.kickPx || dy < Math.abs(p.x - p.kx) * 1.2 || quickest(p, t, 2, THUMB.upMs) < THUMB.kick) return;
    p.kicked = p.pushed = true; p.gx = null; push = { p, y: p.ky, t: p.kt, foot: footAt(p.kx) }; shove(p, t); // the sim swaps feet by itself
  }
  /* how hard the push is, 0..1: how far the swipe has gone so far, and how long it took */
  function shove(p, t) {
    const most = rises ? THUMB.reachPx : THUMB.kickLong, part = rises ? THUMB.reachFar : THUMB.kickFar, far = clamp((p.y - push.y - THUMB.kickPx) / (most - THUMB.kickPx), 0, 1), [a, b] = THUMB.kickMs, long = clamp((t - push.t - a) / (b - a), 0, 1);
    push.f = Math.max(push.f || 0, part * far + (1 - part) * long * Math.min(1, far * 3)); push.n = THUMB.kickTicks;
  }
  /* a thumb that leaves the deck at speed was not steering */
  function leaving(p, t) { // how fast a thumb is going if lifting it now throws it off, else 0
    const n = p.trail[p.trail.length - 1], o = past(p, t, THUMB.offMs), v = -quickest(p, n[0], 2, THUMB.upMs);
    return t - n[0] <= THUMB.offRest && v >= THUMB.up && o[2] - p.y >= (rises ? THUMB.offPxNew : THUMB.offPx) && p.y < top - (rises ? THUMB.offOverNew : THUMB.offOver) && o[2] - p.y > Math.abs(p.x - o[1]) * 0.45 ? v : 0;
  }
  const wouldBe = (p, t) => { const o = past(p, t, THUMB.upMs); return flickFlip(p.x - o[1], Math.min(p.y - o[2], -1), api.stance)?.name || 'ollie'; };
  function thrownOff(p, t) {
    const n = p.trail[p.trail.length - 1], o = past(p, t, THUMB.offMs), v = quickest(p, n[0], 2, THUMB.upMs), dx = Math.abs(p.x - o[1]), off = leaving(p, t); if (t - n[0] > THUMB.offRest) return;
    if (off) {
      pop(p, t, off); // and letting go then flips it like any other flick
    } else if (v >= THUMB.kick && t - p.t0 <= THUMB.strokeMs && p.y - p.y0 >= THUMB.strokePx && p.y - p.y0 > dx * 1.2) { push = { p, y: p.y0, t: p.t0, foot: footAt(p.trail[0][1]) }; shove(p, n[0]); }
  }
  /* a touch that comes to rest on the deck steers, wherever it began */
  function settle(p, y) {
    p.zone = 'deck'; p.path = null; p.loose = [-1e9, -1e9]; if (deck) return; deck = p; tuck = false; slide = 0; p.ox = p.x; p.oy = y;
    if (api.travel) { [p.ox, p.oy] = within(p.x, y); p.fwd = true; p.bak = Math.max(home().bak, api.steady ? H - THUMB.foot - p.oy : 0); p.lx = p.x; p.r = 0; }
    p.mid = clamp(p.ox, W * 0.35, W * 0.65); p.base = p.ox;
  }

  /* only with rise: a touch above the band that neither flicked nor pushed, and lies still, was put down to steer */
  /* only with letGo: does lifting the thumb now finish a U? The sweep across has broken the wheels loose, and going on up or down out there is the second half of it. Which of the two does not matter, nor whether the end curls in a little: easing home goes in without such a leg */
  function drawnU(p, t) {
    const way = sgn(p.x - p.ox), out = (q) => ((q[1] - p.ox) * way) / G(), path = p.path || [], n = path.length - 1; if (n < 2 || out(path[n]) < THUMB.uIn) return false;
    for (let e = n; e > 0 && t - path[e][0] <= THUMB.uEnd; e--) for (let a = e - 1; a >= 0 && out(path[a]) >= THUMB.uIn && t - path[a][0] <= THUMB.uMs; a--) {
      const E = path[e], A = path[a], leg = Math.abs(E[2] - A[2]); if (leg < THUMB.uPx * clamp(H / 700, 0.6, 1) || Math.abs(E[1] - A[1]) > leg * 0.6 || (E[1] - p.x) * way > leg * THUMB.uCurl) continue;
      let far = 0; for (let i = a; i <= n; i++) far = Math.max(far, out(path[i])); if (far - Math.max(out(A), out(E)) > THUMB.uSide) continue
      if (slide) return slide === way;
      if (t - path[n][0] > THUMB.freeRest || Math.abs(quickest(p, path[n][0], 2, THUMB.swipeMs)) < THUMB.uFlick) return false;
      for (let b = a; b >= 0 && A[0] - path[b][0] <= THUMB.uSwept; b--) if ((A[1] - path[b][1]) * way >= Math.max(THUMB.uWide * G(), Math.abs(A[2] - path[b][2]) * 1.4)) return true; // more across than up: a quick tuck to one side is none
      }
    return false;
  }

  /* only with letGo: how far round the thumb has gone, in one go, since it last went straight out to a side: 90 on the second leg of a U, 180 on its way back in, 270 up the other side again. 0 if it is no swirl */
  function swirl(p, t) {
    const path = p.path || [], q = [], turn = [], T = THUMB;
    for (let i = path.length - 1, l = null, still = 0; i >= 0 && t - path[i][0] - still <= T.sMs; i--) if (!l || Math.hypot(path[i][1] - l[1], path[i][2] - l[2]) >= T.sStep) { // a rest ends it, but not one out at the side, where a check is held before he goes on
      const rest = l ? l[0] - path[i][0] : 0; if (rest > T.sRest) { if (still || rest > T.sWait || Math.abs(l[1] - p.mid) < T.uIn * G()) break; still = rest; } q.push(l = path[i]);
    }
    if (q.length < 6) return 0; let a = 0, bent = 0, was = null, straight = 0, deg = 0, way = 0, x0 = q[0][1], x1 = x0, y0 = q[0][2], y1 = y0;
    for (let i = 0; i + 1 < q.length; i++) { // back in time, a: how far it has turned from there to now
      const [, x, y] = q[i + 1], dx = q[i][1] - x, dy = q[i][2] - y, h = Math.atan2(dy, dx); if (deg) { if ((p.mid - x) * way > T.uIn * G()) { p.more = 90; break; } continue; } // it came round from the other side: that much more of a circle is drawn
      if (was !== null) { let d = was - h; d -= 2 * Math.PI * Math.round(d / (2 * Math.PI)); if (Math.abs(d + bent) > T.sCorner) return 0; bent = d; a += d; } was = h; turn.push([a, Math.hypot(dx, dy)]); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      let l = 0, lo = a, hi = a; for (let j = turn.length - 1; j >= 0; j--) { lo = Math.min(lo, turn[j][0]); hi = Math.max(hi, turn[j][0]); if (hi - lo > 0.52) break; l += turn[j][1]; } straight = Math.max(straight, l); // the longest stretch within 30 degrees
      way = sgn(dx); const off = Math.atan(dy / (dx || 1e-9)); // from straight out to that side
      if (Math.abs(off) > 0.5 || straight > T.sRound * G() || x1 - x0 < T.sSize[0] * G() || y1 - y0 < T.sSize[1] || ((way > 0 ? x1 : -x0) - p.mid * way) / G() < T.uIn) continue;
      const d = Math.abs(a + off) * 180 / Math.PI; if (d >= T.sHalf) { deg = d; p.more = 0; }
    }
    return deg * way;
  }

  /* a full swirl throws the board round twice, without lifting: it goes round while the thumb is still at it */
  function whirled(p, t, past) {
    if (p.whirl || !p.path || t - Math.max(...p.loose) > THUMB.sMs) return false; const a = swirl(p, t), way = sgn(a); if (Math.abs(a) < THUMB.sFull || t - p.loose[a > 0 ? 1 : 0] > THUMB.sMs || (p.mid - p.x) * way < past * G()) return false;
    const n = p.path.length - 1, back = (ms) => { let i = n; while (i > 0 && p.path[n][0] - p.path[i][0] < ms) i--; return p.path[i]; }, o = back(60), q = back(120); p.at = p.path[n]; p.head = Math.atan2(p.at[2] - o[2], p.at[1] - o[1]); p.sense = sgn(Math.sin(p.head - Math.atan2(o[2] - q[2], o[1] - q[1])));
    queue.push({ steer: way * 127, thr: 0, btn: B.SLIDE | B.TRICK | B.KICK }); p.whirl = freeAt = t; p.way = way; p.gone = Math.abs(a); slide = 0; p.want = p.from = p.path = null; return true;
  }

  const rested = (p, t) => { if (rises && p.zone === 'zone' && !p.kicked && !p.pushed && !deck && t - p.t0 > THUMB.restMs) { const o = past(p, t, THUMB.restMs); if (Math.hypot(p.x - o[1], p.y - o[2]) < 12) settle(p, p.y); } };

  /* api.steady: a thumb on its way up or down wanders sideways, and that is not steering. The lean follows only as far as the stroke goes sideways; what it left out is made up
     by the next move that does. The middle stays where it is, and a thumb out past a full lean stretches the way back instead of taking the middle along */
  function steadied(p, t) {
    const n = p.trail[p.trail.length - 2], dx = p.x - n[1], o = past(p, t, THUMB.steadyMs), w = Math.abs(p.x - o[1]), h = Math.abs(p.y - o[2]), k = clamp((w / Math.max(h, 0.01) - THUMB.steadyFrom) / (THUMB.steadyTo - THUMB.steadyFrom), 0, 1), share = k * k * (3 - 2 * k), lag = p.x - dx - p.lx;
    p.lx += dx * share; if (lag) p.lx += sgn(lag) * Math.min(Math.abs(lag), Math.abs(dx) * share * THUMB.catchUp); p.lx = clamp(p.lx, p.x - THUMB.steadyPx, p.x + THUMB.steadyPx);
    // how quickly it went out says how far a full lean is, as without steady; but once it has come to rest out there that is settled until it is back in the middle
    const out = Math.abs(p.lx - p.ox), v = Math.abs(quickest(p, t, 1, THUMB.swipeMs)), r = R + (Math.min(G(), R) - R) * clamp((v - THUMB.slowV) / (THUMB.quickV - THUMB.slowV), 0, 1);
    if (out < THUMB.stay * G()) { p.r = r; p.set = false; } else { if (!p.set) p.r = Math.min(p.r || R, r); if (v < THUMB.slowV) p.set = true; } p.r = Math.max(p.r, out);
  }

  /* api.steady: a slide thrown over to the other side counts as full out at once, so its middle jumps along with the thumb (p.ox in move). From there the thumb brings the middle
     home: at full lean as long as it goes on out, and later by half of what it moves. Left where it was, a thumb far out to one side would go straight on until it lifts */
  function homeward(p) {
    const off = p.base - p.ox; if (slide) p.out = null; if (!off) return;
    if (p.out != null) { const way = sgn(p.base - p.out); p.inner = way * Math.max(way * p.inner, way * p.x); p.ox = p.out + way * Math.min(Math.abs(p.base - p.out), Math.abs(p.inner - p.out) / 2); return; } // after a push in switch (ridesOn): only by how far in the thumb has come, or one that merely trembles out there would steer
    const n = p.trail[p.trail.length - 2], out = slide ? (p.x - slide * R - p.ox) * slide : 0; // px it is past a full lean
    p.ox += sgn(off) * Math.min(Math.abs(off), slide ? (off * slide > 0 ? Math.max(0, out) : 0) : Math.hypot(p.x - n[1], p.y - n[2]) / 2);
  }

  /* only with rise: a hand for the board. Any finger but the steering one that is resting while he slides, whether it came down before or after the slide began. When the slide has been over for a while it is an ordinary touch again */
  const wayOf = (p) => { const dx = p.x - p.ox, dy = p.y - p.oy; return Math.hypot(dx, dy) < THUMB.grabPx ? p.way || 0 : Math.abs(dy) > Math.abs(dx) ? (dy < 0 ? 1 : 2) : dx > 0 ? 3 : 4; }; // as GRAB_AT in sim/tricks.js
  const other = (t) => { for (const p of touches.values()) if (p !== deck && p !== air && deck && !p.popped && p.gx !== null && (p.zone === 'grab' || t - p.t0 > THUMB.grabMs)) return { ox: p.zone === 'grab' ? p.ox : p.gx, oy: p.zone === 'grab' ? p.oy : p.gy, x: p.x, y: p.y, on: p.zone === 'grab', way: p.zone === 'grab' ? p.way : wayOf({ x: p.x, y: p.y, ox: p.gx, oy: p.gy }) }; return null; }; // for the drawing
  /* He rolls on in switch with the thumb still held out there. That is riding, not sliding: the other thumb pushes, it is no hand on the board. */
  const backwards = () => !!deck && deck.bent != null && !loose && past90();
  /* A push stands him up on one leg, and with that the slide is over: the thumb that held it steers from where it is now, as if it had just come down there. Otherwise it would throw him into a new slide as soon as the foot is back. */
  const ridesOn = (p) => { slide = pace = 0; p.out = p.inner = p.ox = p.lx = p.x; p.r = 0; p.set = false; p.hold = 0; p.from = p.path = p.want = p.bent = null; };
  const sliding = () => !!deck && !backwards() && (!!slide || !!deck.hang || loose);
  const reach = (p) => { p.zone = 'grab'; p.way = 0; p.ox = p.gx; p.oy = p.gy; p.way = wayOf(p); }; // moved before the slide, it has already chosen
  function hands(t) {
    if (sliding()) slidT = t; const back = backwards(), over = !back && t - slidT > THUMB.grabFor; // in switch a hand that holds the board keeps it
    for (const p of touches.values()) {
      if (p === deck || p === air) continue;
      if (p.zone === 'grab') { if (over) { p.zone = 'zone'; p.kicked = p.pushed = false; p.kx = p.gx = p.x; p.ky = p.gy = p.y; p.kt = t; p.trail = [[t, p.x, p.y]]; } continue; }
      if (p.gx === null && Math.abs(p.y - past(p, t, THUMB.grabMs)[2]) < 4) { p.gx = p.x; p.gy = p.y; } // rests after a push
      if ((back ? p.kicked : slidT !== t) || t - p.t0 < THUMB.grabMs * (back ? 3 : 1) || p.gx === null) continue; const o = past(p, t, THUMB.grabMs); if (Math.hypot(p.x - o[1], p.y - o[2]) < THUMB.grabPx / 2) { reach(p); p.t0 = t - THUMB.grabMs - 1; }
    }
  }
  function breakLoose(p, t, v, way) { // the slide lets go of the tuck
    p.want = null; if (slide !== way) { if (rises) risen(p, t); far = 0; tuck = false; went = last.x; slide = way; slidAt = t; pace = Math.abs(v) / R; } else if (pace) pace = Math.max(pace, Math.abs(v) / R);
  }
  /** Px of thumb that count, for px it moved from where it rested: a twitch hardly, a clear move nearly all of it. */
  const soft = (d) => (d * Math.abs(d)) / (Math.abs(d) + THUMB.calm);
  /** The thumb rests here: this is its new middle, and from here to the edge of the screen he goes all the way round. */
  const rests = (p, t) => { p.nest = p.still = p.x; p.stillAt = t; p.eased = p.far = 0; p.room = Math.max(THUMB.leastRoom, (slide > 0 ? W - p.x : p.x) - 14); };
  const past90 = () => !!(api.follow && slide && round > Math.PI / 2 && !deck?.old); // sliding or rolling on backwards: the thumb has him until it lifts or he is regular again
  const crossed = (p, t, way) => !!p.path?.some((q) => t - q[0] < THUMB.lowCross[0] && (q[1] - p.ox) * way < -THUMB.lowCross[1]); // out of a carve to the other side: from there only a real swipe counts
  const risen = (p, t) => { if (p.fwd && api.steady) return; p.from ||= p.deep && t - p.deep.t < THUMB.upMsMax && p.deep.d > THUMB.upFrom ? { ...p.deep } : null; };
  /* where the weight goes in a slide: 0 standing, thumb back; 1 squatting; 2 thumb forward, leaned in on a hand */
  const tallness = (p) => (p.from ? Math.min(depth(p), Math.max(THUMB.standAt, p.from.d - ((p.y - p.from.y) / (p.fwd ? Math.max(foreRoom(p) * p.from.d * THUMB.upPart, 30) : RISE * THUMB.upFar)) * (p.from.d - THUMB.standAt))) : depth(p));
  const height = (p) => { const y = tallness(p); return y < 0 ? 1 - Math.min(1, y / THUMB.standAt) : y < THUMB.squatTo ? 1 : 1 + Math.min(1, (y - THUMB.squatTo) / ((rises ? THUMB.handSoon : THUMB.handAt) - THUMB.squatTo)); };

  const api = {
    /** Screen size, where the deck begins (px from the top), and how tall it is beside a longboard's (1): on a shorter one the same thumb does more, so it is quicker and twitchier. */
    size(w, h, deckTop, tall = 1) { W = w; H = h; top = deckTop; if (!right) { R = api.travel ? Math.min(THUMB.wide * api.travel, w * 0.36) : THUMB.reach * (0.5 + 0.5 * tall); RISE = Math.max(THUMB.rise * tall, THUMB.riseMin); } },
    /** Is the skater in the air? Told once a frame, with how far round his slide is and the board's angle to its way (rad, + right). A thumb still down on landing steers again, or can push or pop. */
    feel(inAir, sliding = false, turned = 0, slip = 0) { lies = slip; const n = turned && round ? turned - round : 0; swing = turned ? swing + (clamp(n * 60, -8, 8) - swing) * 0.4 : 0; round = turned; loose = sliding; flying = !!inAir; if (wasFlying && !flying) { twirl = 0; if (air) { const p = air, n = p.trail[p.trail.length - 1]; air = null; p.trail = [n]; p.ky = p.y; p.kx = p.x; p.kt = n[0]; p.kicked = false; if (right || p.y >= top) settle(p, p.y); else p.zone = 'zone'; } } wasFlying = flying; },
    down(id, x, y, t) {
      if (foot) { if (!deck) deck = { ox: x, oy: y, x, y, id }; return; }
      const p = { id, zone: right || y >= top - (rises ? THUMB.band : 0) ? 'deck' : 'zone', ox: x, oy: y, x, y, y0: y, t0: t, moved: 0, trail: [[t, x, y]], popped: false, fx: x, hx: x, held: t, ky: y, kx: x, kt: t, kicked: false, gx: x, gy: y, path: null, loose: [-1e9, -1e9], mid: clamp(x, W * 0.35, W * 0.65) }; touches.set(id, p); // gx, gy: where a hand for the board came down
      if (rises && sliding()) { reach(p); slidT = t; return; } // loose: a hard carve slides too, without a swipe
      if (flying) { p.zone = 'air'; p.again = true; air = p; return; }
      if (api.letGo && t - freeAt < THUMB.keepMs) { queue.push({ steer: 0, thr: 0, btn: B.TRICK }); freeAt = -1e9; }
      if (p.zone === 'deck' && !deck) { settle(p, y); if (thrown && t - thrownAt < THUMB.againMs) p.keep = thrown; thrown = 0; }
    },
    move(id, x, y, t) {
      if (foot) { if (!deck || deck.id !== id) return; deck.x = x; deck.y = y; const dx = x - deck.ox, dy = y - deck.oy, far = Math.hypot(dx, dy) / THUMB.walkPx; if (far > 1) { deck.ox = x - dx / far; deck.oy = y - dy / far; } return; } // the middle comes after a thumb that goes further
      const p = touches.get(id); if (!p) return;
      p.x = x; p.y = y; p.moved = Math.max(p.moved, Math.hypot(x - p.trail[0][1], y - p.trail[0][2]), Math.hypot(x - p.ox, 0));
      if (api.letGo) { const u = p.path ||= []; u.push([t, x, y]); while (t - u[0][0] > THUMB.uMs + THUMB.uSwept) u.shift(); }
      if (p.whirl) { const [t1, x1, y1] = p.at, d = Math.hypot(x - x1, y - y1); if (d >= THUMB.sStep) { const h = Math.atan2(y - y1, x - x1); let a = h - p.head; a -= 2 * Math.PI * Math.round(a / (2 * Math.PI)); if (!p.check) p.gone += Math.abs(a) * 180 / Math.PI * sgn(a * p.sense); p.head = h; p.at = [t, x, y]; } p.trail = [[t, x, y]]; return; }
      p.trail.push([t, x, y]); while (p.trail.length > 2 && t - p.trail[1][0] > 200) p.trail.shift();
      if (p.zone === 'grab') { p.way = wayOf(p); return; }
      if (p === deck && past90()) return;
      if (p.zone === 'zone' || (right && p.zone === 'deck')) { const v = flying || backwards() ? 0 : flicked(p, t) || flat(p, t); if (v) { pop(p, t, v); return; } }
      if (p.zone === 'zone' && !flying) { kicked(p, t); if (p.y >= top + 24 && quickest(p, t, 2, 60) < 0.25) settle(p, p.y); else rested(p, t); }
      if (p === air && p.popped) { p.hi = Math.min(p.hi, y); if (t - popAt < THUMB.spinMs) p.hx = x; }
      if (p !== deck) return;
      // the ball's middle follows a thumb that goes past the end, so turning back is felt at once. But never forward: a thumb that strayed up over the line
      // and eased back would then be behind the middle, standing up and braking, still far above where it came down
      if (p.fwd && api.steady) { homeward(p); if (slide) { p.lx = p.x; p.r = R; } else steadied(p, t); }
      else if (p.fwd) { // a slow thumb has the whole way for its fine work, a quick one gets there sooner; that lasts until it is back in the middle
        const q = clamp((Math.abs(quickest(p, t, 1, THUMB.swipeMs)) - THUMB.slowV) / (THUMB.quickV - THUMB.slowV), 0, 1), r = R + (Math.min(G(), R) - R) * q; p.r = Math.abs(p.x - p.ox) < THUMB.stay * G() ? r : Math.min(p.r || R, r);
      }
      if (slide) p.loose[slide > 0 ? 1 : 0] = t; // when the wheels were last loose to each side
      if (api.letGo && !flying && whirled(p, t, THUMB.sPast[0])) return; // the board goes round while the thumb is still at it
      const full = p.r || R; if (!(p.fwd && api.steady) && Math.abs(p.x - p.ox) > full) { const ox = p.x - sgn(p.x - p.ox) * full; p.ox = p.fwd ? within(ox, p.oy)[0] : ox; }
      p.trail[p.trail.length - 1][3] = lean(p); // how far over it was, for a turn carried into the air
      if (!right && !(p.fwd && api.steady) && p.y - p.oy > (p.bak || RISE)) p.oy = p.fwd ? Math.max(p.oy, within(p.x, p.y - p.bak)[1]) : p.y - (p.bak || RISE);
      if (!right && !p.fwd && p.oy > H - 2 - THUMB.room) p.oy = Math.min(p.oy, Math.max(p.y, H - 2 - THUMB.room)); // begun at the very foot of the screen: come up a little and there is room behind to go back to
      const v = quickest(p, t, 1, THUMB.swipeMs), s = (p.x - p.ox) / G();
      if (rises && !slide) { if (Math.abs(s) < THUMB.stay) { if (p.from) { const y = tallness(p); p.from = null; if (p.fwd) { const q = clamp(sgn(y) * (THUMB.rest + Math.abs(y) * (1 - THUMB.rest)), -1, 0.95), L = top + THUMB.line; p.oy = within(p.x, y < 0 ? p.y + q * p.bak : (p.y - q * L) / (1 - q))[1]; } else p.oy = p.y + (y ? sgn(y) * (THUMB.still + Math.abs(y) * (1 - THUMB.still)) * (y < 0 ? backRoom(p) : foreRoom(p)) : 0); } } else if (Math.abs(s) >= THUMB.upOut && !p.from && !(p.fwd && api.steady)) risen(p, t); } // leaning out slowly is a way into a slide too
      if (rises && p.deep && p.trail[p.trail.length - 2][2] <= p.deep.y + 2) p.deep.t = t; // it rested there until now
      if (rises && !slide && (!p.deep || p.y <= p.deep.y || t - p.deep.t > THUMB.upMsMax)) p.deep = { y: p.y, t, d: depth(p) };
      if (api.letGo) { const a = slide || p.hold ? swirl(p, t) : 0; p.hold = a && (slide || p.hold) === sgn(a) ? sgn(a) : 0; if (p.hold) { slide = p.hold; return; } if (slide && s * slide < THUMB.stay) { held = slide; gripAt = calm = t; slide = 0; p.from = null; } } // on its way round, the board is held out until it is clear whether he goes on or comes home
      const rise = -quickest(p, t, 2, THUMB.swipeMs), side = Math.abs(v) >= (api.follow && depth(p) > THUMB.lowFrom && !crossed(p, t, sgn(s)) ? THUMB.swipeLow : THUMB.swipe) && sgn(v) === sgn(s) && Math.abs(s) >= THUMB.swipeOut, maybe = rises && !slide && rise >= Math.abs(v) * THUMB.off;
      if (side && maybe) p.want = { t, v, slide: rise < Math.abs(v), lean: p.want ? p.want.lean : before(p, t) }; // up and to a side: a flick if it goes on over the line and lifts, a slide if not and it went more to the side than up. Until that is clear he leans as he did before
      else if (side && rise < Math.abs(v)) breakLoose(p, t, v, sgn(s));
      if (p.keep && (p.x - p.ox) * p.keep < -THUMB.hangPx) { p.hang = p.keep; p.keep = 0; p.cx = p.x; }
      if (p.hang) { // caught: small moves trim the angle, a fast one back throws it
        if (v * p.hang < -THUMB.backV && (p.x - p.cx) * p.hang < -G() * 0.35) { slide = -p.hang; p.hang = 0; far = 1; p.ox = p.x - slide * R; }
        return;
      }
      const from = past(p, t, THUMB.swipeMs)[1];
      if (slide && v * slide < -THUMB.backV && (p.x - from) * slide < -G() * THUMB.backOut) { slide = -slide; pace = 0; far = 1; p.mid0 = p.ox; p.ox = p.x - slide * R; return; }
      if (!slide && held && t - gripAt < THUMB.reMs && s * held > THUMB.reOut) { slide = held; far = 0.8; }
      if (slide) far = Math.max(far, s * slide);
      if (slide && s * slide < THUMB.stay) { held = slide; gripAt = calm = t; slide = 0; p.from = null; }
    },
    up(id, t) {
      if (foot) { if (deck && deck.id === id) deck = null; return; }
      const p = touches.get(id); if (!p) return; touches.delete(id);
      if (p.whirl) { if (p === deck) deck = null; if (!p.check && p.gone + p.more < THUMB.sLess && t - p.whirl < 400) queue.push({ steer: 0, thr: 0, btn: B.TRICK }); return; }
      if (rises && p === deck && !flying && !p.hang && !p.keep && (!slide || t - slidAt < THUMB.offLate) && leaving(p, t)) { deck = null; thrownOff(p, t); }
      else if (api.letGo && p === deck && !flying && !past90()) {
        const s = (p.x - p.ox) / G(), n = p.trail[p.trail.length - 1], v = t - n[0] > THUMB.freeRest ? 0 : quickest(p, n[0], 1, THUMB.swipeMs) * sgn(s);
        const turned = drawnU(p, t) ? sgn(s) : v !== 0 && Math.hypot(v, quickest(p, n[0], 2, THUMB.swipeMs)) >= THUMB.uFlick ? Math.sign(swirl(p, t)) : 0;
        if (turned) { queue.push({ steer: turned * THUMB.uTurn, thr: 0, btn: B.SLIDE | B.TRICK }); freeAt = t; deck = null; slide = 0; for (const q of touches.values()) if (q.zone === 'deck') { deck = q; break; } return; }
      }
      if (p === deck && !right && !flying && !slide && !p.hang && !p.keep) thrownOff(p, t);
      if (p === deck) {
        thrown = slide; thrownAt = t; if (tuck) tucked = t; deck = null; slide = 0;
        for (const q of touches.values()) if (q.zone === 'deck') { deck = q; break; }
      } else if (p.zone === 'air') {
        const quick = p.again ? t - p.t0 <= THUMB.flickMs && p.y - p.oy < 20 && Math.hypot(p.x - p.ox, p.y - p.oy) > 26 : t - popAt <= THUMB.flickMs, f = quick ? (p.again ? flickFlip(p.x - p.ox, p.y - p.oy, api.stance) || flickFlip(1, -1) : flipOf(p, t)) : null;
        if (f) { queue.push({ steer: f.steer, thr: f.thr, btn: B.TRICK }); p.flip = f; told = f.name; toldAt = t; if (Math.abs(p.x - p.fx) > 8) api.side = sgn(p.x - p.fx); }
        if (air === p) air = null;
      }
    },
    cancel() { touches.clear(); queue.length = 0; push = null; deck = air = null; slide = twirl = thrown = held = 0; tuck = false; tucked = calm = -1e9; },
    stance: 1, // 1 goofy, -1 regular
    /** On foot (skater/rider.js) the thumb is a plain stick from wherever it comes down: which way it points and how far. aimOnFoot in input.js makes him go there. No swipe means anything. */
    get foot() { return foot; }, set foot(v) { if (!!v !== foot) { api.cancel(); foot = !!v; } },
    /** With travel: how far forward there is from a thumb whose middle is at y. */
    fore: (y) => Math.max(THUMB.fwdMin, y - top - THUMB.line),
    letGo: false,
    /** Trial, 0 is off (the game): the whole deck is the range, standing tall at its foot and a full tuck at the line. 1 is the usual way out to a full lean, more is longer. Set before size(). */
    travel: 0,
    /** Only with travel: how far the deck may move itself to where the thumb is. 0 stays put, so a place on the glass is always the same height and lean; 1 begins under the thumb wherever it lands. */
    free: 0.4,
    /** Trial, only with travel: up-and-down strokes leave the lean alone, the way to a full lean and the middle stay as they are once the thumb is out there, and a place on the glass is the same height whether leaning, sliding or neither. */
    steady: false,
    /** For the realistic skater (skater/sim2.js): in a slide the thumb is his shoulders, and intent() sends how fast they turn (`turn`, rad/s, + right). A swipe is a check. Where the thumb comes to rest is its middle: around it
        twitches do little, on outward turns the board further, back closes the angle. Past square the thumb's place says how far round he is, up to rolling backwards at the edge of the screen; there a little back is a tighter
        line and all the way home swings him round to regular. Lifting leaves him in switch. One sweep over nearly half the screen goes past square without a stop. docs/game/SKATING.md, "Control during a slide". */
    follow: false,
    side: 1, // the way the last flick went, for a hold that does not move
    /** The input for one tick. t in ms. */
    read(t) {
      if (rises && !foot) hands(t); const i = api.steer(t); if (rises && !(i.btn & (B.JUMP | B.TRICK | B.GRAB))) for (const p of touches.values()) if (p.zone === 'grab' && (p.way || t - p.t0 > THUMB.grabMs)) { i.btn = (i.btn & B.SLIDE) | B.HOLD | (p.way & 3) | (p.way & 4 ? B.KICK : 0); break; } // which grab: 0 the nearest, 1 forward, 2 back, 3 the way the slide leans, 4 the other way. JUMP, TRICK and KICK are its bits as long as HOLD is there
      return i;
    },
    /** The first thumb alone. */
    steer(t) {
      if (foot) { if (!deck) return { steer: 0, thr: 0, btn: 0 }; const x = deck.x - deck.ox, y = deck.oy - deck.y, d = Math.hypot(x, y) / THUMB.walkPx, k = d <= THUMB.walkDead ? 0 : (Math.min(1, d) - THUMB.walkDead) / (1 - THUMB.walkDead) / d / THUMB.walkPx * 127; return { steer: Math.round(x * k) || 0, thr: Math.round(y * k) || 0, btn: 0 }; }
      if (rises) {
        now = t; for (const p of touches.values()) if (p.zone === 'zone' && !flying) rested(p, t);
        armed = !!deck && !flying && !deck.hang && (!slide || t - slidAt < THUMB.offLate) && leaving(deck, t) > 0 ? wouldBe(deck, t) : '';
        const q = deck?.want; if (q && t - q.t > THUMB.wantMs) { const s = (deck.x - deck.ox) / G(); if (q.slide && Math.abs(s) >= THUMB.swipeOut && sgn(s) === sgn(q.v) && !slide) breakLoose(deck, t, q.v, sgn(s)); deck.want = null; }
      }
      if (queue.length) return queue.shift();
      if (push && (flying || air || slide)) { if (slide && backwards() && !flying && !air) ridesOn(deck); else push = null; }
      if (push) { const { f, foot } = push; if (--push.n <= 0) push = null; return { steer: deck ? Math.round(lean(deck) * 127) : 0, thr: Math.max(1, Math.round(f * 100)), btn: B.GRAB | foot }; }
      if (flying || air) {
        let s = twirl;
        if (air) {
          const d = air.x - (air.again ? air.ox : air.hx), v = clamp(d / THUMB.spinPx, -1, 1);
          if (Math.abs(v) > THUMB.spinDead) { s = v; if (v * twirl < 0) twirl = 0; } else if (air.again && t - air.t0 > 90) s = twirl || api.side; // touched again and held still
        }
        return { steer: Math.round(s * 127), thr: 0, btn: 0 };
      }
      if (!deck) { last.x = last.y = 0; return { steer: 0, thr: t - tucked < THUMB.coilMs ? Math.round((api.travel ? kept : THUMB.low) * 127) : 0, btn: 0 }; }
      if (deck.keep && deck.moved < 24 && t - deck.t0 < THUMB.keepMs) return { steer: deck.keep * 127, thr: 0, btn: 0 }; // still pulling round
      if (api.letGo && !past90() && deck.path?.length && t - deck.path[deck.path.length - 1][0] > THUMB.sRest / 2) whirled(deck, t, THUMB.sPast[1]);
      if (deck.whirl && !deck.check && t - deck.at[0] > THUMB.sRest && deck.gone + deck.more < THUMB.sStop && loose) { deck.check = true; deck.cx = deck.x; } // stopped short of the full circle, and stays: a 270, held as a check
      if (deck.check) { const s = clamp(THUMB.sHold + ((deck.x - deck.cx) * deck.way) / R, 0, 1); if (s > THUMB.stay && (loose || t - deck.whirl < THUMB.keepMs)) return { steer: Math.round(deck.way * s * 127), thr: 0, btn: B.SLIDE }; deck.check = false; deck.whirl = -1e9; }
      if (deck.whirl) { if (t - deck.whirl < 200 || (loose && t - deck.whirl < THUMB.keepMs)) return { steer: 0, thr: 0, btn: 0 }; const p = deck; deck = null; p.whirl = 0; settle(p, p.y); } // round and riding again: it steers from where it is
      deck.keep = 0; if (deck.hang) return { steer: Math.round(clamp((deck.x - deck.cx) / R, -0.9, 0.9) * 127), thr: 0, btn: B.SLIDE };
      let s = deck.want && !slide ? deck.want.lean : lean(deck); let y = tallness(deck);
      last.x = s; last.y = y;
      if (slide && deck.hold) { if (t - deck.path[deck.path.length - 1][0] > THUMB.sRest) { deck.hold = 0; if ((deck.x - deck.ox) * slide / G() < THUMB.stay) { held = slide; gripAt = calm = t; slide = 0; deck.from = null; } } else s = slide; }
      else if (slide) { const back = clamp((far - (deck.x - deck.ox) * slide / G()) / Math.max(0.15, far - THUMB.stay), 0, 1); s = slide * (1 - back * 1.9); if (pace) { went += slide * pace * 1000 / 60; if ((s - went) * slide > 0) s = went; else pace = 0; } } // as far out as it went digs in, coming back eases the drift across the street. It gets there no faster than the thumb swept: that is the swing going in
      const sit = slide ? height(deck) : 1, asked = sit < 1 ? THUMB.tall + (THUMB.squat - THUMB.tall) * sit : THUMB.squat + (THUMB.low - THUMB.squat) * (sit - 1);
      tuck = !right && !slide && y > THUMB.tuck; if (slide) calm = t;
      if (y > -THUMB.back || Math.abs(s) > THUMB.backLean || t - calm < THUMB.backRest) backAt = t;
      const down = y > 0 ? (deck.fwd ? 1 - (1 - y) ** THUMB.even : rises ? Math.min(1, y * THUMB.lowSoon) : y) * THUMB.low : rises ? y * THUMB.low : t - backAt < THUMB.backMs ? Math.max(y / THUMB.back, -1) * THUMB.stand : -THUMB.stand - (1 - THUMB.stand) * Math.min(1, (t - backAt - THUMB.backMs) / 200); // standing up is not braking until the thumb stays there
      kept = down;
      if (right) return { steer: slide ? Math.round(clamp(s, -1, 1) * 127) : 0, thr: slide ? 0 : y < 0 ? Math.round(-y * THUMB.low * 127) : 0, btn: slide ? B.SLIDE : 0 };
      if (slide) return { steer: Math.round(clamp(s, -1, 1) * 127), thr: Math.round((rises ? down : asked) * 127), btn: s * slide > 0.15 || !pace ? B.SLIDE : 0 };
      return { steer: Math.round(clamp(s, -1, 1) * 127), thr: Math.round(down * 127), btn: 0 };
    },
    /** Continuous Biomechanical Pose Intent for sim2.js (no binary SLIDE mode):
        Maps thumb position & lateral swipe speed directly into { leanTarget, heightTarget, foreAftTarget,
        twistTarget, gloveIntent, grabIntent, kickUrgency, push, footBrake }. */
    intent(t, speed = 0) {
      if (foot) return { leanTarget: 0, heightTarget: 0.9, foreAftTarget: 0, twistTarget: 0, gloveIntent: 0, grabIntent: 0, kickUrgency: 0, push: 0, footBrake: 0 };
      if (push) {
        const f = clamp(push.f || 0.5, 0.1, 1); // read(), asked on the same tick, counts the push down
        return { leanTarget: deck ? lean(deck) : 0, heightTarget: 0.72, foreAftTarget: 0.2, twistTarget: 0, gloveIntent: 0, grabIntent: 0, kickUrgency: 0, push: f, footBrake: 0 };
      }
      if (!deck) {
        return { leanTarget: 0, heightTarget: t - tucked < THUMB.coilMs ? 0.12 : 0.64, foreAftTarget: 0.15, twistTarget: 0, gloveIntent: 0, grabIntent: 0, kickUrgency: 0, push: 0, footBrake: 0 };
      }
      const s = lean(deck); // -1..+1 continuous lateral lean
      const y = tallness(deck); // +1 forward (tuck/glove), 0 athletic, -1 back (upright airbrake)
      const heightTarget = clamp(0.64 - y * 0.60, 0.04, 1.0);
      // Lateral swipe speed (px/ms) raises dynamic kickUrgency & opposing shoulder wind-up, but only once the thumb is a swipe that breaks
      // the wheels loose (breakLoose), as for the other skater. A brisk carve from side to side is none.
      const vLat = quickest(deck, t, 1, THUMB.swipeMs), swung = slide ? Math.max(Math.abs(vLat), t - slidAt < THUMB.swungMs ? THUMB.swipe : 0) : 0;
      const kickUrgency = clamp((swung - 0.25) / 0.75, 0, 1) * clamp((Math.abs(s) - 0.22) / 0.45, 0, 1) * clamp((speed - 3.0) / 5.0, 0, 1);
      const twistTarget = clamp(-sgn(vLat || s || 1) * kickUrgency * 0.85, -1, 1);
      const lowCrouch = clamp((0.40 - heightTarget) / 0.34, 0, 1);
      const gloveIntent = clamp(lowCrouch * (0.4 + 0.6 * Math.abs(s)), 0, 1);
      const foreAftTarget = clamp(0.18 + y * 0.28, -0.45, 0.65);
      // Holding thumb straight back upright engages airbrake; at low speed (< 5.5 m/s) adds trailing-shoe footbrake!
      const footBrake = y < -0.72 && Math.abs(s) < 0.35 && speed < 6.0 ? clamp((-y - 0.72) / 0.28, 0, 1) : 0;
      let grabIntent = 0;
      if (rises) for (const p of touches.values()) if (p.zone === 'grab') { grabIntent = 1; break; }
      const it = { leanTarget: s, heightTarget, foreAftTarget, twistTarget, gloveIntent, grabIntent, kickUrgency, push: 0, footBrake };
      if (api.follow && slide) {
        const T = THUMB, o = past(deck, t, T.turnMs), v = t - deck.trail[deck.trail.length - 1][0] > 40 ? 0 : (deck.x - o[1]) / Math.max(16, t - o[0]); // px/ms, now
        if (deck.goes !== slidAt || deck.to !== slide) { // a new slide, or thrown over to the other side: nothing of the last one counts
          deck.after = deck.to === -slide; const mid = deck.mid0 ?? deck.ox, from = deck.trail[0][1]; deck.mid0 = null; deck.begun = deck.goes !== slidAt ? slidAt : t; deck.old = true; deck.goes = slidAt; deck.to = slide; deck.set2 = false; deck.aim = deck.roll = null; deck.owed = 0;
          deck.org = slide > 0 ? Math.max(from, mid) : Math.min(from, mid); // coming from the other side the thumb crosses the whole deck: only what it goes beyond the middle is the sweep of this slide
        }
        if (lies * slide > -T.oldTo) deck.old = false; const turned = deck.old ? 0 : round; // the board still lies in the last slide, the other way: that is no way round in this one
        if (!deck.set2 && (t - deck.begun > T.enterMs || (t - deck.begun > 50 && v * slide < 0.2))) { deck.set2 = true; rests(deck, t); }
        // Wherever the thumb comes to rest is a new middle: around it small twitches do little, and further away every px counts in full.
        if (deck.set2 && !past90()) { if (Math.abs(deck.x - deck.still) > T.restsPx) { deck.still = deck.x; deck.stillAt = t; } else if (t - deck.stillAt > T.restsMs && deck.x !== deck.nest) rests(deck, t); }
        // The thumb's way is an angle to turn. His shoulders can't go as fast as a flick, so what they still owe comes after it; the other way first takes that back.
        const dt = clamp((t - (deck.owedAt ?? t)) / 1000, 0, 0.05), dx = deck.x - (deck.wasX ?? deck.x); deck.owedAt = t; deck.wasX = deck.x;
        // New ground outwards can count for more than the way back and out again: a trembling thumb must not pump him round.
        // From square on he goes round to riding backwards in the rest of the way to the edge of the screen, and back in the same.
        // deck.aim: how far round the thumb means him to be. From square on it is a place, not a push: as far out as the thumb is, so far round he goes, up to riding backwards at the edge of the screen.
        const far = deck.x * slide, over = past90();
        if (!deck.set2) { const sw = (deck.x - deck.org) * slide - Math.min(T.sweep, W * T.sweepOf); if (sw > 0) deck.owed = slide * (T.tips - T.first + sw * T.goesPx); } // a swipe is a check, a long one too; only a sweep over nearly half the screen goes on
        else {
          const wide = Math.max(1, T.turnRoom / soft(deck.room)), seen = turned + deck.owed * slide; let add;
          // Quite backwards the wheels roll and he leans for his line: straight on with the thumb all the way out, tighter the further it comes back, and past T.pull px it throws the board out again.
          if (over && turned > (deck.aim > T.whole ? T.nearly : T.rolling)) deck.roll ??= far; else if (!over || turned < T.nearly - 0.35) deck.roll = null; if (deck.roll != null) deck.roll = Math.max(deck.roll, far);
          const bent = deck.roll == null ? 0 : (deck.roll - far) / T.pull, rolls = deck.roll != null && bent < 1; if (deck.roll != null && !rolls && deck.aim > T.loosened) deck.aim = T.loosened;
          deck.bent = rolls ? bent : null;
          deck.aim ??= Math.max(T.first, turned) + deck.owed * slide; if (!over && deck.aim < T.square && !dx && t - deck.begun > T.settles) deck.aim = seen + (deck.aim - seen) * Math.max(0, 1 - dt / T.lags);
          if (rolls) add = 0; else if (over || deck.aim > T.square) { add = dx * T.pastPx * wide; deck.eased = soft(deck.x - deck.nest); deck.far = Math.max(deck.far, deck.eased * slide); }
          else { const e = soft(deck.x - deck.nest), de = e - deck.eased, more = Math.max(0, e * slide - deck.far) * slide; add = more * T.turnPx * wide + (de - more) * T.turnBack; deck.eased = e; deck.far = Math.max(deck.far, e * slide); }
          deck.aim = clamp(deck.aim + add * slide, 0, Math.PI); if (over && (deck.x - deck.ox) * slide / G() < THUMB.stay) deck.aim = 0; // home again: all the way back to regular
          if (over || deck.aim > T.square) { const off = (!over && deck.aim < T.tips ? Math.min(deck.aim, T.square - 0.05) : deck.aim > T.whole ? Math.PI + 0.2 : deck.aim) - turned - (over && deck.aim <= T.whole ? swing * T.sees : 0); /* he sees the board swinging and eases off before it is there */ deck.owed = slide * sgn(off) * Math.max(0, Math.abs(off) - T.slack); }
          else { if (add * deck.owed < 0) deck.owed = 0; deck.owed += add; }
        }
        it.turn = !deck.set2 ? 0 : deck.bent != null ? slide * clamp((Math.PI + 0.1 - deck.bent * 0.4 - turned) / T.turnSoon, 0, T.turnMost) : clamp(deck.owed / T.turnSoon, -T.turnMost, T.turnMost); if (!over && deck.aim > T.square - 0.1 && deck.aim < T.tips) it.turn = slide * Math.min(it.turn * slide, 0.7); if (deck.set2) deck.owed -= it.turn * dt; // just short of square he goes gently, so that it takes a clear push to tip him over
        // coming round to backwards he stands up out of the lean, or the wheels never roll
        if (over) { it.leanTarget = slide * (deck.bent != null ? clamp(0.15 + 0.75 * deck.bent, 0.15, 1) : deck.aim > T.whole ? clamp(0.15 + (Math.PI - turned) * T.eases, 0.15, 1) : 1); it.kickUrgency = 0; it.twistTarget = 0; }
        const g = clamp((T.handFrom[0] - heightTarget) / T.handFrom[1], 0, 1); it.gloveIntent = Math.max(gloveIntent, g * (over || !deck.after ? 1 : clamp((lies * slide - T.handWith[0]) / T.handWith[1], 0, 1))); /* swinging over from a slide the other way (`after`) the hand goes down as the board comes through straight: put down with the swipe, before his body had crossed over, he leaned on it the wrong way and the slide ran on past square. Out of plain riding it goes down at once, or short swipes don't slide */ it.heightTarget += (Math.min(heightTarget, T.handLow) - heightTarget) * g * clamp((t - deck.begun - T.sinkMs[0]) / T.sinkMs[1], 0, 1); // a hand on the road means he goes down there with his whole body
        if (kickUrgency > 0 && y > T.lowFrom) it.kickUrgency = Math.max(kickUrgency, 0.5);
      }
      return it;
    },
    /** For drawing: the thumb on the deck and what it is doing. trick (only with rise): what lifting the thumb now would do, or what it just did. */
    get view() { return { aim: deck?.aim, top, hand: rises ? other(now) : null, home: api.travel ? home() : null, free: api.travel && deck ? { fore: foreRoom(deck), bak: deck.bak } : null, reach: R, rise: RISE, deck: deck && { ox: deck.ox, oy: deck.oy, x: deck.x, y: deck.y }, sliding: !!slide || !!(deck && deck.hang), grip: slide && deck ? deck.ox + slide * THUMB.stay * R : null, tucked: tuck && !!deck, back: deck ? backRoom(deck) : RISE, flicking: !!air, trick: armed || (now - toldAt < THUMB.toldMs ? told : '') }; },
  };
  return api;
}
