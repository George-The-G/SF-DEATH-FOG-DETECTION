/* Input log: run-length coded (count, steer, thr, btn), four integers a run. A log plus its session and events replays a run exactly.
   The realistic skater (skater/player2.js) also gets an intent: what the thumb or the controller asks of his body, the numbers of MIND. They are kept beside the runs, as many integers for each. */
const MAX = 65535;
/// The numbers of an intent: name, what it is when nobody says it (ZERO_INTENT in skater/biomech.js; null: then it is left out, which means something else than 0), and the most it can be either way.
/// A number that is not in here never reaches the physics (cleanInput).
export const MIND = Object.freeze([['leanTarget', 0], ['heightTarget', 0.65], ['foreAftTarget', 0.14], ['twistTarget', 0], ['gloveIntent', 0], ['grabIntent', 0], ['kickUrgency', 0], ['push', 0], ['footBrake', 0], ['turn', null, 5]]);
export const NO_MIND = -128; // in the first place: this input had no intent; in another: that number was left out
const cl = (v) => (v < -127 ? -127 : v > 127 ? 127 : Math.round(v) || 0);

/// Force an input into the contract's integer ranges, in place. The simulation only ever sees inputs that went through this.
export function cleanInput(i) { i.steer = cl(i.steer); i.thr = cl(i.thr); i.btn = (i.btn | 0) & 255; if (i.intent) i.intent = tidy(i.intent); return i; }
/// An intent in steps of 1 / 127 of the most it can be, so that whoever replays the ride gets the very same one. Doing it twice changes nothing.
function tidy(it) { const o = {}; for (const [k, or, most = 1] of MIND) { const v = it[k] ?? or; if (v !== null) o[k] = (cl((v / most) * 127) / 127) * most; } return o; }
const whole = (it, n) => { const [k, or, most = 1] = MIND[n], v = it[k] ?? or; return v === null ? NO_MIND : cl((v / most) * 127); };

const NONE = Object.freeze([NO_MIND, ...new Array(MIND.length - 1).fill(0)]);
const said = (m, o) => { const it = {}; for (let n = 0; n < MIND.length; n++) { const [k, , most = 1] = MIND[n]; if (m[o + n] !== NO_MIND) it[k] = (m[o + n] / 127) * most; } return it; };
/// The intents of several logs one after the other, or empty when none has any.
export const joinMinds = (logs) => (logs.some((l) => l.minds.length) ? logs.flatMap((l) => (l.minds.length ? l.minds : new Array(l.runs.length / 4).fill(NONE).flat())) : []);

/// minds: the intents, MIND.length integers for each run, or empty when there are none.
export function createInputLog(runs = [], minds = []) {
  const r = Array.from(runs), N = MIND.length; let m = minds, ticks = 0;
  if (r.length % 4) throw new Error('input log length is not a multiple of 4');
  for (let k = 0; k < r.length; k += 4) {
    if (!(Number.isInteger(r[k]) && r[k] > 0 && r[k] <= MAX)) throw new Error(`bad run length at ${k}`);
    if (cl(r[k + 1]) !== r[k + 1] || cl(r[k + 2]) !== r[k + 2] || ((r[k + 3] | 0) & 255) !== r[k + 3]) throw new Error(`bad input at ${k}`);
    ticks += r[k];
  }
  if (m.length && m.length !== (r.length / 4) * N) throw new Error('the intents do not fit the inputs');
  for (let k = 0; k < m.length; k++) if (cl(m[k]) !== m[k] && !(m[k] === NO_MIND && (k % N === 0 || MIND[k % N][1] === null))) throw new Error(`bad intent at ${k}`);
  const same = (it) => { const o = m.length - N; if (!m.length) return !it; if (!it || m[o] === NO_MIND) return !it && m[o] === NO_MIND; for (let n = 0; n < N; n++) if (m[o + n] !== whole(it, n)) return false; return true; };
  return {
    push(i) {
      const k = r.length - 4; ticks++;
      if (k >= 0 && r[k] < MAX && r[k + 1] === i.steer && r[k + 2] === i.thr && r[k + 3] === i.btn && same(i.intent)) r[k]++;
      else {
        if (i.intent && !m.length) { m = []; for (let n = 0; n < r.length / 4; n++) m.push(...NONE); }
        r.push(1, i.steer, i.thr, i.btn); if (i.intent) for (let n = 0; n < N; n++) m.push(whole(i.intent, n)); else if (m.length) m.push(...NONE);
      }
    },
    get ticks() { return ticks; },
    get runs() { return r; },
    get minds() { return m; },
    /// Call fn(input) once per tick, in order. The object is reused. Return false from fn to stop.
    replay(fn) {
      const i = { steer: 0, thr: 0, btn: 0 };
      for (let k = 0; k < r.length; k += 4) {
        const o = (k / 4) * N, it = m.length && m[o] !== NO_MIND ? said(m, o) : null;
        for (let n = 0; n < r[k]; n++) { i.steer = r[k + 1]; i.thr = r[k + 2]; i.btn = r[k + 3]; if (it) i.intent = it; else delete i.intent; if (fn(i) === false) return; }
      }
    },
  };
}
