/* A controller (Xbox layout) for the skater. A stick is no thumb on glass: it springs back to the middle and can't be lifted. So it does not draw the thumb's strokes, but it asks the
   body for the same things, in the same { steer, thr, btn, intent }: the physics never knows which controls you use. createPad() has no DOM and is tested by tests_js/game/pad.test.mjs.

     left stick       his weight: lean. On foot, where to go
     triggers         his height: right is low (a tuck, a hand down in a slide), left is tall (stand up, the air brake)
     right stick      his shoulders and feet
       flick to a side          the wheels let go to that side. The left stick to the same side then holds the slide, and back in the middle ends it
       in a slide               at rest the shoulders are still; further round turns the board on, into a 180 and a 360; the other way holds against it
       down, then flick         crouch, then an ollie or a flip, by the way it went (flickFlip in thumb.js). Up without the crouch is a small ollie
     A, X             push with the back foot, the front foot. Held it grows, and goes on pushing
     RB               a hand on the board in a slide; the right stick says where
     LB               a manual; the triggers balance it */
import { flickFlip } from './thumb.js';

const B = { JUMP: 1, TRICK: 2, SLIDE: 4, KICK: 8, GRAB: 16, RESPAWN: 32, HORN: 64, HOLD: 128 }, MAX = 127, DT = 1 / 60;
/** Buttons of the standard mapping, by the name on an Xbox controller. */
export const PADS = { A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7, VIEW: 8, MENU: 9, LS: 10, RS: 11 };
/** In a car or bus: button to bit. The triggers are gas and brake (input.js). RS is the hidden hop: never name it on screen. */
export const DRIVE_BUTTONS = { [PADS.A]: B.SLIDE, [PADS.RB]: B.SLIDE, [PADS.LB]: B.KICK, [PADS.X]: B.GRAB, [PADS.VIEW]: B.RESPAWN, [PADS.LS]: B.HORN, [PADS.RS]: B.JUMP };
export const PAD = {
  led: false,                  // true once the body follows `turn` past square by itself (CONTROL in skater/biomech.js); until then the stick asks for a 180 with the thumb's U
  dead: 0.12, full: 0.95,      // share of a stick's way that does nothing, and from where on it is all the way
  curve: 1.5,                  // finer near the middle
  out: 0.7, flat: 0.75,        // how far out a flick is, and how much up or down it may have for each bit to the side
  quick: 2, slow: 10, soft: 0.4, // ticks from the middle to out there: a hard kick, a soft one, and how hard that is
  kickFor: 7, enter: 16, lean: 0.8, // ticks a kick is asked for, as the thumb's; ticks in which the flick alone holds the slide, and with how much lean
  stay: 0.2,                   // lean below which the slide is let go
  turn: 5, still: 0.2, bend: 1.6, late: 0.15, // rad/s with the stick all the way, share of its way in which the shoulders are still, and how much finer it is near there: he only goes past square above 0.8; s in which that dies away once the stick is back, because a quick push is over before his shoulders have started
  sink: [0.03, 0.08],          // how much of his height he may change a tick, down and up: dropping on to his hand at once throws him
  round: [1.2, 2.9],           // rad turned on into the slide that make a 180 (only without led), and then a 360
  load: 0.6, coil: 24,         // how far down is a crouch, and ticks it is remembered for
  pop: 0.8, settle: 0.3, wait: 5, again: 18, // how far out pops; rad a tick below which the stick has got there, and ticks at most to wait for it; ticks in which pulling straight back down makes an impossible
  up: 0.55,                    // rad from straight up that pops without a crouch
  push: [0.3, 21, 27, 60], tap: 3, // the softest push, ticks until it is the hardest, ticks it is held, ticks to the next; least ticks of a tap
  air: 0.5,                    // lean that turns him in the air
  brake: 0.8, brakeFor: 24,    // left trigger this far for this many ticks is the air brake of today's skater
};
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), sgn = (v) => (v < 0 ? -1 : 1), R = (v) => Math.round(v) || 0;
export const pressed = (b) => !!b && (b.pressed || b.value > 0.5);
const value = (b) => (b ? clamp(b.value ?? (b.pressed ? 1 : 0), 0, 1) : 0);

/** A stick without its dead middle, which is round: [x, y], y up. */
export function stick(x = 0, y = 0) {
  const d = Math.hypot(x || 0, y || 0); if (!(d > PAD.dead)) return [0, 0];
  const k = Math.min(1, (d - PAD.dead) / (PAD.full - PAD.dead)) / d; return [x * k, -y * k || 0];
}
/** What on it is being used, a bit for each button and stick axis: 0 for nothing. */
export function touched(gp) { let m = 0; if (!gp) return m; (gp.buttons || []).slice(0, 20).forEach((b, i) => { if (pressed(b) || value(b) > 0.2) m |= 1 << i; }); for (let i = 0; i < 4; i++) if (Math.abs(gp.axes?.[i] || 0) > 0.35) m |= 1 << (20 + i); return m; }

/** Reads a controller once a tick. s, once a frame: { speed, air, sliding, afoot, stance, fakie }. */
export function createPad() {
  const s = { speed: 0, air: false, sliding: false, afoot: false, stance: 1, fakie: false }, queue = [];
  let blocked = 0, was = 0, slide = 0, since = 0, kick = 0, entering = false, gone = 0, spun = 0; // the slide asked for: side, ticks, how hard; whether the flick is still on its way out; rad turned on into it; half turns asked for
  let rest = true, out = 0, coil = 0, aim = null, angle = 0, popped = 99, backT = 0; // the right stick: has it been in the middle; ticks since then; ticks a crouch is remembered; where a pop is going
  let pushT = -1, foot = 0, lean = 0, tallAt = 0, shoulders = 0; // tallAt: his height in a slide, on its way to where the triggers are; shoulders: rad/s

  const begin = (side, hard) => { slide = side; since = 0; kick = hard; entering = true; gone = spun = shoulders = 0; };
  const end = () => { slide = 0; kick = gone = 0; entering = false; };
  /* front or back foot, as LEFT and RIGHT of skater/rider.js: none is the back one */
  const front = () => ((s.stance > 0) !== !!s.fakie ? B.SLIDE : B.KICK);

  function pop(x, y, hard) { // jump on this tick, let go on the next, and then what the board does
    const steer = R(lean * MAX), snap = R((0.45 + 0.55 * hard) * MAX), f = flickFlip(x, -y, s.stance);
    queue.push({ steer, thr: 102, btn: B.JUMP }, { steer, thr: snap, btn: 0 }); if (f) queue.push({ steer: f.steer, thr: f.thr, btn: B.TRICK });
    popped = f ? 99 : 0; aim = null; coil = 0; rest = false; end();
  }

  /** The right stick while he rolls: a crouch, a pop, or the start of a slide. */
  function flicks(rx, ry, x) {
    const d = Math.hypot(rx, ry), a = Math.atan2(rx, ry); // from straight up, + right
    if (d < 0.3) { rest = true; out = 0; aim = null; } else out++;
    if (coil) coil--; if (ry < -PAD.load && Math.abs(rx) < -ry && !slide) { coil = PAD.coil; out = 0; aim = null; rest = true; return; }
    if (!rest || d < 0.3) return;
    if (aim || (d >= PAD.pop && (coil || Math.abs(a) < PAD.up) && !s.sliding)) { // wait until the stick has got where it is going: on the way it passes the sides
      if (!aim) aim = { t: 0, out: out }; const moved = Math.abs(Math.atan2(Math.sin(a - angle), Math.cos(a - angle))); angle = a;
      if (++aim.t > 1 && (moved < PAD.settle || aim.t > PAD.wait)) pop(rx, ry, clamp(1 - (aim.out - PAD.quick) / (PAD.slow - PAD.quick), 0, 1)); return;
    }
    angle = a; if (coil || (slide && (rx * slide > 0 || x * slide > PAD.stay))) return; // in a slide he holds, the stick turns the board; let go or thrown across, the next slide begins
    if (Math.abs(rx) >= PAD.out && Math.abs(ry) < Math.abs(rx) * PAD.flat) { rest = false; begin(sgn(rx), PAD.soft + (1 - PAD.soft) * clamp(1 - (out - PAD.quick) / (PAD.slow - PAD.quick), 0, 1)); }
  }

  const api = {
    s,
    /** Everything held stays without meaning until it is let go, so that a press in a menu does nothing in the game. */
    reset(gp) { blocked = mask(gp); was = blocked; queue.length = 0; end(); rest = false; coil = 0; aim = null; pushT = -1; popped = 99; backT = 0; lean = 0; },
    /** What the controller asks for on this tick. */
    read(gp) {
      const now = mask(gp); blocked &= now; const down = now & ~blocked, fresh = down & ~was; was = now; const on = (k) => !!(down & (1 << k)), hit = (k) => !!(fresh & (1 << k)), ax = gp.axes || [];
      const [lx, ly] = stick(ax[0], ax[1]), [rx, ry] = stick(ax[2], ax[3]), tall = blocked & (1 << PADS.LT) ? 0 : value(gp.buttons[PADS.LT]), low = blocked & (1 << PADS.RT) ? 0 : value(gp.buttons[PADS.RT]);
      let btn = (on(PADS.VIEW) ? B.RESPAWN : 0); const x = sgn(lx) * Math.abs(lx) ** PAD.curve; popped++;
      if (s.afoot) { end(); queue.length = 0; pushT = -1; return give(R(lx * MAX), R(ly * MAX), btn, null); }
      if (queue.length) { const q = queue.shift(); return give(q.steer, q.thr, q.btn | btn, body(q.btn & B.TRICK ? 0 : q.steer / MAX, 0.8)); }
      if (popped < PAD.again && ry < -PAD.load && Math.abs(rx) < -ry) { popped = 99; return give(0, -MAX, B.TRICK | btn, body(0, 0)); } // up and straight back down
      if (s.air) {
        end(); coil = 0; aim = null; pushT = -1; lean = Math.abs(lx) > PAD.air ? x : 0;
        if (Math.hypot(rx, ry) < 0.3) rest = true;
        return give(R(lean * MAX), 0, btn, body(lean, 0));
      }
      const pushing = !slide && !s.sliding && pushT >= 0;
      if (!slide && !s.sliding) for (const k of [PADS.A, PADS.X]) if (hit(k)) { pushT = 0; foot = k; }
      if (!pushing) lean = x;
      const hand = on(PADS.RB) && (slide || s.sliding); if (!hand) flicks(rx, ry, x);
      if (queue.length) { const q = queue.shift(); return give(q.steer, q.thr, q.btn | btn, body(q.steer / MAX, 0.8)); }
      let y = low - tall; if (coil) y = Math.max(y, 0.8);
      tallAt += clamp(y - tallAt, -PAD.sink[1], coil ? 1 : PAD.sink[0]);
      if (slide) return sliding(x, rx, ry, tallAt, hand, btn);
      if (pushT >= 0) { // held it grows, and held on he pushes again
        const [least, grow, held, beat] = PAD.push, t = pushT % beat, f = least + (1 - least) * Math.min(1, t / grow), still = on(foot); pushT++;
        if (!still && t >= PAD.tap) pushT = -1; else if (t < held) return give(R(x * MAX), Math.max(1, R(f * 100)), btn | B.GRAB | (foot === PADS.X ? front() : 0), { ...body(x, 0), heightTarget: 0.72, push: f });
      }
      backT = tall >= PAD.brake && low < 0.1 && Math.abs(x) < 0.45 ? backT + 1 : 0;
      if (on(PADS.LB)) return give(R(x * MAX), hit(PADS.LB) ? -40 : R((low - tall) * MAX), btn | B.TRICK, body(x, tallAt)); // weight back lifts the nose
      return give(R(x * MAX), height(y), btn | (hand ? B.HOLD | way(rx, ry) : 0), body(x, tallAt, s.sliding ? turned(rx) : 0, hand));
    },
    /** For the tests and the drawing. */
    get view() { return { slide, spun, coil: coil > 0, pushing: pushT >= 0 }; },
  };

  function sliding(x, rx, ry, y, hand, btn) {
    since++; if (entering && (since > PAD.enter || rx * slide < 0.4)) entering = false;
    // the flick alone holds it at first; after that either stick to that side does
    const hold = Math.max(x * slide, hand ? 0 : rx * slide, since <= PAD.enter ? PAD.lean : 0); lean = clamp(hold, -1, 1) * slide;
    const kicks = since <= PAD.kickFor ? kick * clamp((s.speed - 3) / 5, 0, 1) : 0, turn = entering || hand ? 0 : turned(rx);
    if (hold < PAD.stay || (since > 45 && !s.sliding)) { end(); lean = x; return give(R(x * MAX), height(y), btn, body(x, y, turn, hand)); }
    if (s.sliding) { // a body that does not follow `turn` goes round only when it is asked in one word; and any does so for the second time round
      gone = Math.max(0, gone + turn * slide * DT); if (spun < 2 && gone > PAD.round[spun] && ++spun > (PAD.led ? 1 : 0)) { return give(slide * MAX, height(y), btn | B.SLIDE | B.TRICK | (spun > 1 ? B.KICK : 0), body(lean, y, turn)); }
    }
    return give(R(lean * MAX), height(y), btn | B.SLIDE | (hand ? B.HOLD | way(rx, ry) : 0), body(lean, y, turn, hand, kicks));
  }
  const turned = (rx) => { const a = Math.abs(rx), v = a < PAD.still ? 0 : sgn(rx) * ((a - PAD.still) / (1 - PAD.still)) ** PAD.bend * PAD.turn; shoulders *= 1 - DT / PAD.late; if (v * shoulders < 0 || Math.abs(v) > Math.abs(shoulders)) shoulders = v; return Math.abs(shoulders) < 0.05 ? 0 : shoulders; };
  const way = (x, y) => (Math.hypot(x, y) < 0.5 ? 0 : Math.abs(y) > Math.abs(x) ? (y > 0 ? 1 : 2) : x > 0 ? 3 : B.KICK); // which grab: GRAB_AT in sim/tricks.js
  /* the height for the skater of the live page, short of a push forward and of the brake back */
  const height = (y) => R((y >= 0 ? y * 0.8 : backT > PAD.brakeFor ? -1 : y * 0.5) * MAX);
  /* and for the realistic one, as intent() in thumb.js has it. y: 1 low to -1 tall */
  function body(leanTo, y, turn = 0, hand = false, kicks = 0) {
    const h = clamp(0.64 - y * 0.6, 0.04, 1), k = kicks * clamp((Math.abs(leanTo) - 0.22) / 0.45, 0, 1);
    const it = { leanTarget: clamp(leanTo, -1, 1), heightTarget: h, foreAftTarget: clamp(0.18 + y * 0.28, -0.45, 0.65), twistTarget: -sgn(leanTo) * k * 0.85 || 0, gloveIntent: hand ? 0 : clamp((0.4 - h) / 0.34, 0, 1) * (0.4 + 0.6 * Math.abs(leanTo)), grabIntent: hand ? 1 : 0, kickUrgency: k, push: 0,
      footBrake: y < -0.72 && Math.abs(leanTo) < 0.35 && s.speed < 6 ? clamp((-y - 0.72) / 0.28, 0, 1) : 0, turn }; // always: a body turning a slide on needs it to the end
    return it;
  }
  const give = (steer, thr, btn, intent) => ({ steer, thr, btn, intent });
  const mask = (gp) => { let m = 0; (gp?.buttons || []).forEach((b, i) => { if (pressed(b)) m |= 1 << i; }); return m; };
  return api;
}

/** What the hands feel. Chrome and Edge shake an Xbox controller; where a browser can't, nothing happens. */
export const SHAKE = { every: 90, lasts: 130, edge: 0.35, slide: [0.1, 0.3], land: 0.7, fall: 1 }; // ms between calls and how long each lasts; the light motor as the wheels come near to letting go; the same in a slide, slow and fast; the heavy one for a landing and a fall
export function createShake() {
  let next = 0, was = 0, hit = 0;
  return {
    /** s: the skater as drawn. t: ms. on: does the player want it? */
    frame(gp, s, t, on = true) {
      const st = s.state; if (was === 1 && st !== 1 && st !== 4) hit = SHAKE.land; if (st === 4 && was !== 4) hit = SHAKE.fall; was = st;
      const v = gp?.vibrationActuator; if (!on || !v?.playEffect || (t < next && !hit)) return null;
      const weak = st === 2 ? SHAKE.slide[0] + (SHAKE.slide[1] - SHAKE.slide[0]) * clamp((s.speed || 0) / 18, 0, 1) : st === 0 ? SHAKE.edge * clamp(s.near || 0, 0, 1) ** 2 : 0, strong = hit; hit = 0; next = t + SHAKE.every; if (weak < 0.02 && !strong) return null;
      const say = { startDelay: 0, duration: strong ? 180 : SHAKE.lasts, weakMagnitude: Math.max(weak, strong * 0.5), strongMagnitude: strong }; if (strong) next = t + 180;
      try { v.playEffect('dual-rumble', say)?.catch?.(() => {}); } catch { /* not this controller */ } return say;
    },
    stop(gp) { hit = 0; try { gp?.vibrationActuator?.reset?.()?.catch?.(() => {}); } catch { /* not this controller */ } },
  };
}

/** Is the page offering these controls, and is a controller what the player used last? input.js keeps it on the page, for the button names. */
export const padHere = (doc) => doc.body?.dataset.dfPad !== undefined, padInUse = (doc) => doc.body?.dataset.dfPad === 'on';
/** The controllers that count, each at its own place, null for the others. Only the standard mapping says which button is which: on another one a trigger at rest can look like a stick pushed over. The page without these controls takes them all, as before. */
export function padsOf(win, doc) { try { return [...(win.navigator.getGamepads?.() || [])].map((g) => (g && (!padHere(doc) || (g.connected !== false && g.mapping === 'standard')) ? g : null)); } catch { return []; } }

/** A controller on a page of buttons, once a frame: { move, side, press, back, scroll }. move: 1 to the next, -1 to the one before. side: 1 right, -1 left, for sliders and tabs; with `again` it repeats while it is held. */
const NAV = { down: 1, up: 2, right: 4, left: 8, press: 16, back: 32 }, AGAIN = [400, 110]; // ms until it repeats, and between repeats
export function createNav(win, doc, { again = false } = {}) {
  let prev = 63, since = Infinity;
  const mask = (list) => {
    let m = 0; for (const g of list) {
      if (!g) continue; const b = (i) => pressed(g.buttons[i]), [x, y] = padHere(doc) ? [g.axes[0] || 0, g.axes[1] || 0] : [0, 0], up = Math.abs(y) >= Math.abs(x);
      if (b(13) || (up && y > 0.6)) m |= NAV.down; if (b(12) || (up && y < -0.6)) m |= NAV.up; if (b(15) || (!up && x > 0.6)) m |= NAV.right; if (b(14) || (!up && x < -0.6)) m |= NAV.left; if (b(PADS.A)) m |= NAV.press; if (b(PADS.B) || b(PADS.MENU)) m |= NAV.back;
    } return m;
  };
  return {
    /** The page has just opened: what is held means nothing until it is let go. */
    arm() { prev = 63; since = Infinity; },
    read(t = 0) {
      const list = padsOf(win, doc), m = mask(list), now = m & ~prev, ways = NAV.right | NAV.left; let go = now & ways; prev = m;
      if (go) since = t + AGAIN[0]; else if (again && m & ways && t >= since) { go = m & ways; since = t + AGAIN[1]; }
      const way = (v, a, b) => (v & a ? 1 : v & b ? -1 : 0); let scroll = 0; if (padInUse(doc)) for (const g of list) if (g && Math.abs(g.axes[3] || 0) > 0.2) scroll = g.axes[3];
      return { move: way(now, NAV.down, NAV.up), side: way(go, NAV.right, NAV.left), press: !!(now & NAV.press), back: !!(now & NAV.back), scroll };
    },
  };
}
/** Can the player get to it? Not to what is hidden, nor to what is in a closed fold, except the line that opens it. */
export const reachable = (b) => { if (b.disabled || b.tabIndex < 0 || b.closest('[hidden]')) return false; const fold = b.closest('details:not([open])'); return !fold || (b.tagName === 'SUMMARY' && b.parentElement === fold && !fold.parentElement?.closest('details:not([open])')); };
/** How to play with it: for Help. */
export const PAD_HELP = [
  ['Push', 'A. A tap is a small push, hold it for a big one. X pushes with the front foot'], ['Steer', 'Left stick'], ['Tuck', 'Right trigger, as low as you press it'], ['Stand tall, slow down', 'Left trigger'],
  ['Slide', 'Flick the right stick to a side, then hold the left stick to that side. Back to the middle ends it'], ['Hand down, stand-up', 'In a slide, right trigger goes down on the glove, left trigger stands up'],
  ['Slide angle', 'Right stick on into the slide turns the board further, the other way holds against it'], ['180, 360', 'Keep the right stick pushed on into the slide'],
  ['Ollie', 'Right stick down, then flick it up'], ['Turn in the air', 'Left stick to a side'],
];
/** The flips, for a goofy rider; a regular one mirrors left and right. */
export const PAD_FLIPS = [['Kickflip', 'up and right', 'up and left'], ['Heelflip', 'up and left', 'up and right'], ['Pop shove-it', 'right', 'left'], ['360 flip', 'left', 'right'], ['Impossible', 'up and straight back down', 'up and straight back down']];
export const PAD_MORE = [
  ['Grab the board', 'Hold RB in a slide. Right stick up is Nose, down Tail, left Indy, right Stalefish'], ['Manual', 'Hold LB, and balance with the triggers'], ['Pivot', 'Rolling slowly, left trigger and the left stick hard to a side'],
  ['Walk, skate', 'B, once you are slow enough'], ['Join in, get in', 'Y'], ['Reset', 'View'], ['Pause', 'Menu'],
];
export const PAD_DRIVING = { Gas: 'Right trigger', 'Brake, reverse': 'Left trigger', Steer: 'Left stick', Drift: 'RB or A', Boost: 'LB', Doors: 'X', Horn: 'Left stick in', Stuck: 'View', 'Get out': 'B' };
export const padHelp = (stance = 1) => [...PAD_HELP.filter((r) => PAD.led || r[0] !== 'Slide angle'), ...PAD_FLIPS.map(([n, a, b]) => [n, `Right stick down, then flick it ${stance < 0 ? b : a}`]), ...PAD_MORE];
