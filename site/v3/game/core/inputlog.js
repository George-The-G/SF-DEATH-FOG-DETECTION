/* Input log: run-length coded (count, steer, thr, btn), four integers a run. A log plus its session and events replays a run exactly. */
const MAX = 65535;
const cl = (v) => (v < -127 ? -127 : v > 127 ? 127 : Math.round(v) || 0);

/// Force an input into the contract's integer ranges, in place. The simulation only ever sees inputs that went through this.
export function cleanInput(i) { i.steer = cl(i.steer); i.thr = cl(i.thr); i.btn = (i.btn | 0) & 127; return i; }

export function createInputLog(runs = []) {
  const r = Array.from(runs); let ticks = 0;
  if (r.length % 4) throw new Error('input log length is not a multiple of 4');
  for (let k = 0; k < r.length; k += 4) {
    if (!(Number.isInteger(r[k]) && r[k] > 0 && r[k] <= MAX)) throw new Error(`bad run length at ${k}`);
    if (cl(r[k + 1]) !== r[k + 1] || cl(r[k + 2]) !== r[k + 2] || ((r[k + 3] | 0) & 127) !== r[k + 3]) throw new Error(`bad input at ${k}`);
    ticks += r[k];
  }
  return {
    push(i) {
      const k = r.length - 4; ticks++;
      if (k >= 0 && r[k] < MAX && r[k + 1] === i.steer && r[k + 2] === i.thr && r[k + 3] === i.btn) r[k]++;
      else r.push(1, i.steer, i.thr, i.btn);
    },
    get ticks() { return ticks; },
    get runs() { return r; },
    /// Call fn(input) once per tick, in order. The object is reused. Return false from fn to stop.
    replay(fn) {
      const i = { steer: 0, thr: 0, btn: 0 };
      for (let k = 0; k < r.length; k += 4) for (let n = 0; n < r[k]; n++) { i.steer = r[k + 1]; i.thr = r[k + 2]; i.btn = r[k + 3]; if (fn(i) === false) return; }
    },
  };
}
