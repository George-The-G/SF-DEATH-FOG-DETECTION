/* Trick score and combos. Fed by the events a body emits; integer points only. No DOM, no three.js, deterministic.
   Combo rules: every landed trick joins the open combo. A drift round a corner, or one worth GOOD_DRIFT points or more, adds 1 to the multiplier (up to 10)
   every time. Any other trick, small drifts included, adds 1 the first time only, and each repeat is worth half the last. The combo banks after 1.8 s of plain riding. Air, drifts and
   manuals hold the clock, so they link tricks together. A bail or a respawn
   loses the multiplier, so the combo pays its bare points once; banked points are never lost. */
import { STATE, EV } from '../core/const.js';
import { HASH0, hashArray } from '../core/hash.js';
import { T, TRICK_MAX, TRICKS } from './tricks.js';

export const COMBO_TICKS = 108;
export const MULT_MAX = 10;
export const GOOD_DRIFT = 350; // about 0.9 s of drift at 12 m/s, or 3 s at 6 m/s

/** createScore(emit?): emits COMBO_BANK (points, multiplier) when a combo pays out and COMBO_LOST (points) when it is lost. */
export function createScore(emit = () => {}) {
  const used = new Int32Array(TRICK_MAX);
  const s = { total: 0, base: 0, mult: 0, tricks: 0, clock: 0, best: 0, landed: 0, lastTrick: 0, alsoTrick: 0, lastPoints: 0, fresh: 0, bails: 0 };
  const KEYS = Object.keys(s);

  function close() { s.base = 0; s.mult = 0; s.tricks = 0; s.clock = 0; used.fill(0); }
  function drop() {
    if (s.tricks) { s.total += s.base; emit(EV.COMBO_LOST, s.base * (s.mult - 1), s.mult); }
    close();
  }

  const api = {
    s,
    get total() { return s.total; },
    /** Tricks in the open combo. */
    get combo() { return s.tricks; },
    get multiplier() { return Math.max(1, s.mult); },
    /** Points in the open combo before the multiplier. */
    get pending() { return s.base; },
    get bestCombo() { return s.best; },
    /** Tricks landed in the whole run. */
    get tricks() { return s.landed; },
    /** Name of the last trick while its combo is open; two landed at once are joined. */
    get label() { return s.tricks ? (s.alsoTrick ? TRICKS[s.alsoTrick].name + ' + ' : '') + TRICKS[s.lastTrick].name : ''; },
    /** 1..0, time left before the open combo banks. */
    get clock() { return s.clock / COMBO_TICKS; },
    /** Pass every event the body emits. */
    on(type, a, b) {
      if (type === EV.TRICK) {
        const rep = used[a]++, drift = a === T.CORNER || ((a === T.DRIFT || a === T.LONG_DRIFT || a === T.MONSTER) && b >= GOOD_DRIFT);
        if ((rep === 0 || drift) && s.mult < MULT_MAX) s.mult++;
        const pts = drift ? b : rep > 5 ? 0 : Math.floor(b / (1 << rep));
        s.base += pts; s.tricks++; s.clock = COMBO_TICKS; s.landed++;
        s.alsoTrick = s.fresh ? s.lastTrick : 0; s.lastTrick = a; s.lastPoints = pts; s.fresh = 1;
      } else if (type === EV.BAIL) { s.bails++; drop(); } else if (type === EV.RESPAWN) drop();
    },
    /** Once per tick, after the body's step. */
    step(body) {
      s.fresh = 0;
      if (!s.tricks) return;
      const st = body.state;
      if (st === STATE.AIR || st === STATE.SLIDE || st === STATE.MANUAL) return;
      if (--s.clock <= 0) api.bank();
    },
    /** Pay out the open combo now (also call it at the finish line). */
    bank() {
      if (!s.tricks) return 0;
      const pts = s.base * s.mult;
      s.total += pts; if (pts > s.best) s.best = pts;
      emit(EV.COMBO_BANK, pts, s.mult); close();
      return pts;
    },
    /** Points from a mode (blocking, finish bonus), outside the combo. */
    add(points) { s.total += Math.round(points); },
    save() { const o = new Float64Array(KEYS.length + TRICK_MAX); for (let i = 0; i < KEYS.length; i++) o[i] = s[KEYS[i]]; o.set(used, KEYS.length); return o; },
    load(a) { for (let i = 0; i < KEYS.length; i++) s[KEYS[i]] = a[i]; for (let i = 0; i < TRICK_MAX; i++) used[i] = a[KEYS.length + i]; },
    hash() { return hashArray(HASH0, api.save()); },
  };
  return api;
}
