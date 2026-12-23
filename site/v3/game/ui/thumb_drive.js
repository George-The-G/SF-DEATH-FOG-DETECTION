/* One thumb for a car or a bus. No DOM; drive_ui.js feeds it and draws it, tests_js/game/thumb_drive.test.mjs drives it.
   The bottom of the screen drives: a weight that the thumb pushes and that swings back to the middle by itself, heavier on a bus.
     forward = gas, pushed right up = cruise (stays on until you pull back below the middle, and for a moment after you lift)
     back = brake, then reverse; a hard sideways flick = break loose into a drift, until the thumb comes back to the middle
   Above it, where the skater does tricks: swipe up and hold = boost, down and hold = brake hard, sideways = doors. The horn has its
   own button (horn()). One more thing is not written on the screen. */
import { BTN } from '../core/const.js';

export const DRIVE = {
  reach: 80, rise: 62,          // px of thumb travel to full lock, and to full gas or brake
  dead: 0.1, curve: 1.35,       // of the weight's travel
  cruise: 0.78, unlock: -0.2,   // thumb this far forward locks the gas; this far back lets it go
  grace: 78,                    // ticks (1.3 s) cruise holds after the thumb lifts, long enough to use it above
  swipe: 0.8, swipeOut: 0.6, swipeMs: 90, stay: 0.3, // px/ms and travel that start a drift, and how far out it stays one
  act: 32, tap: 240, twice: 380, boostMin: 30,       // px that make a swipe; ms of a tap and between two; least ticks of boost
  car: { w: 11, z: 0.72, home: 6 }, bus: { w: 7, z: 0.78, home: 4 }, // spring of the weight under the thumb, and home on its own
};
const DT = 1 / 60;
const clamp = (v) => (v > 1 ? 1 : v < -1 ? -1 : v);
const shaped = (v) => { const a = Math.abs(v); return a <= DRIVE.dead ? 0 : Math.sign(v) * ((a - DRIVE.dead) / (1 - DRIVE.dead)) ** DRIVE.curve; };

export function createDriveThumb({ kind = 'car' } = {}) {
  let deckTop = 0, P = DRIVE[kind] || DRIVE.car;
  let steer = null, act = null;                 // the two kinds of touch; one thumb only ever has one of them
  let x = 0, y = 0, vx = 0, vy = 0;             // the weight, -1..1
  let cruise = false, grace = 0, slide = 0, latch = 0, boost = 0, lastTap = -1e9;
  const view = { x: 0, y: 0, down: null, cruise: false, drift: 0, act: '' };

  const cancel = () => { steer = act = null; x = y = vx = vy = 0; cruise = false; grace = slide = latch = boost = 0; lastTap = -1e9; };

  return {
    view,
    size(w, h, top) { deckTop = top; },
    setKind(k) { if ((DRIVE[k] || DRIVE.car) !== P) { P = DRIVE[k] || DRIVE.car; cancel(); } },
    down(id, px, py, t) {
      if (py >= deckTop) { if (!steer) { steer = { id, ox: px, oy: py, tx: 0, ty: 0, trail: [[t, px]] }; grace = 0; } } else if (!act) act = { id, ox: px, oy: py, t, kind: '' };
    },
    move(id, px, py, t) {
      if (steer && id === steer.id) {
        const s = steer;
        if (px - s.ox > DRIVE.reach) s.ox = px - DRIVE.reach; else if (s.ox - px > DRIVE.reach) s.ox = px + DRIVE.reach; // the middle follows a thumb that overshoots, sideways only
        s.tx = clamp((px - s.ox) / DRIVE.reach); s.ty = clamp((s.oy - py) / DRIVE.rise);
        s.trail.push([t, px]); while (s.trail.length > 2 && t - s.trail[1][0] >= DRIVE.swipeMs) s.trail.shift();
        const [t0, x0] = s.trail[0], v = (px - x0) / Math.max(16, t - t0);
        if (Math.abs(v) >= DRIVE.swipe && Math.abs(s.tx) >= DRIVE.swipeOut && v * s.tx > 0) slide = Math.sign(s.tx);
        if (slide && s.tx * slide < DRIVE.stay) slide = 0;
        if (s.ty >= DRIVE.cruise) cruise = true; else if (s.ty <= DRIVE.unlock) cruise = false;
      } else if (act && id === act.id && !act.kind) {
        const dx = px - act.ox, dy = py - act.oy;
        if (Math.hypot(dx, dy) < DRIVE.act) return;
        act.kind = Math.abs(dx) > Math.abs(dy) ? 'doors' : dy < 0 ? 'boost' : 'brake';
        if (act.kind === 'doors') latch |= BTN.GRAB;
        else if (act.kind === 'boost') boost = DRIVE.boostMin;
        else cruise = false;
        lastTap = -1e9;
      }
    },
    up(id, t) {
      if (steer && id === steer.id) { steer = null; slide = 0; grace = cruise ? DRIVE.grace : 0; } else if (act && id === act.id) {
        if (!act.kind && t - act.t <= DRIVE.tap) { if (act.t - lastTap <= DRIVE.twice) { latch |= BTN.JUMP; lastTap = -1e9; } else lastTap = t; }
        act = null;
      }
    },
    horn() { latch |= BTN.HORN; },
    cancel,
    /** Once a tick. */
    read() {
      const w = steer ? P.w : P.home, z = steer ? P.z : 1, tx = steer ? steer.tx : 0, ty = steer ? steer.ty : 0;
      vx += ((tx - x) * w * w - 2 * z * w * vx) * DT; x = clamp(x + vx * DT);
      vy += ((ty - y) * w * w - 2 * z * w * vy) * DT; y = clamp(y + vy * DT);
      if (!steer && cruise) { if (grace > 0) { if (!act) grace--; } else cruise = false; }
      const braking = act && act.kind === 'brake';
      let thr = braking ? -1 : cruise && (!steer || steer.ty > DRIVE.unlock) ? 1 : steer ? shaped(y) : 0;
      let btn = latch; latch = 0;
      if (slide && x * slide > DRIVE.stay) btn |= BTN.SLIDE;
      if (boost > 0 || (act && act.kind === 'boost')) { btn |= BTN.BOOST; if (boost > 0) boost--; }
      view.x = x; view.y = y; view.down = steer; view.cruise = cruise; view.drift = slide; view.act = act ? act.kind : '';
      return { steer: Math.round(shaped(x) * 127) || 0, thr: Math.round(thr * 127) || 0, btn };
    },
  };
}
