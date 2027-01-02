/* The last seconds of a ride, kept so that you can go back to any moment of them and ride on from there.
     past = createPast(); after every tick: past.tick(game, input, riding); past.back(game, row) puts the game back to that row, and what came after it is forgotten.
   Alone, all of the game goes back, cars and everybody included: its whole state is kept every WHOLE ticks, with the inputs since, and those are ridden again, so the moment is exact.
   With others the city can't go back, so only you do: your own part of the state is kept every GRID ticks, which is why a moment can be chosen in steps of GRID.
   What was seen of you is kept on every tick, for the pictures along the way (picks(), render/echoes.js). No DOM, no three.js, no clock. */
import { TICK_HZ } from './const.js';
import { SELF, putSelf, readSelf } from './clip.js';

export const PAST = Object.freeze({ seconds: 20, least: 0.5, most: 60 }); // how far back one can go unless createPast is told otherwise (?rewind=30 in the address), the least there must be to go back to, and the most that is kept (s)
export const GRID = 6, WHOLE = 2 * TICK_HZ;                      // ticks between moments that can be chosen; ticks between whole states (about 2 ms and 0.4 MB each on a computer)
const W = SELF.length, IDLE = -1;

const sq = (v) => v * v;
const copy = (i) => ({ steer: i.steer, thr: i.thr, btn: i.btn, ...(i.intent ? { intent: { ...i.intent } } : {}) });

export function createPast(seconds = PAST.seconds) {
  const KEEP = Math.max(2, Math.min(PAST.most, Math.round(seconds) || PAST.seconds)) * TICK_HZ, ROOM = KEEP + 2 * WHOLE;
  const me = new Float32Array(ROOM * W), inputs = new Array(ROOM).fill(null), at = (row) => row % ROOM;
  let figure = null, wide = 0, game = null, first = 0, next = 0, states = [], tick = IDLE, fresh = true, along = new Float64Array(ROOM); // rows first..next - 1 are kept; states: { row, whole, o }, the state right after that row; along: metres ridden
  const clear = () => { first = next; states = []; game = null; tick = IDLE; fresh = true; };
  const api = {
    /// Right after every tick, with the input it got. riding: on your own board, with nothing in the way of going back.
    tick(g, input, riding) {
      const s = g.mode.body.s, online = !!g.parts.net.online, far = s.figure ? s.figure.length : 0;
      if (!riding) { if (game) clear(); return; }
      if (g !== game || far !== wide || (!online && g.tick !== tick + 1)) { clear(); game = g; if (far !== wide) { wide = far; figure = new Float32Array(ROOM * wide); } }
      tick = g.tick; const row = next++, k = at(row), last = row > first ? at(row - 1) * W : -1; putSelf(s, me, k * W); if (wide) figure.set(s.figure, k * wide); inputs[k] = copy(input);
      const d = last < 0 ? 0 : Math.sqrt(sq(me[k * W + 1] - me[last + 1]) + sq(me[k * W + 3] - me[last + 3])); along[k] = last < 0 ? 0 : along[at(row - 1)] + (d < 5 ? d : 0); // x and z are 1 and 3 in SELF
      if (online ? fresh || row % GRID === 0 : fresh || row - states[states.length - 1].row >= WHOLE) states.push(online ? { row, tick, o: g.mode.save() } : { row, whole: true, o: g.save() }); fresh = false;
      while (next - first > KEEP && states.length > 1 && (next - states[1].row >= KEEP || next - first >= ROOM)) { states.shift(); first = states[0].row; }
    },
    /// Something other than the inputs changed the state (another board, a car more): it can't be ridden again across that, so a state is kept right after.
    changed() { fresh = true; },
    clear,
    get first() { return first; }, get last() { return next - 1; }, /** Is there enough to go back to? */ get ready() { return next - 1 - first >= PAST.least * TICK_HZ; },
    /// The nearest row one can go back to.
    snap(row) {
      const r = Math.max(first, Math.min(next - 1, Math.round(row))); if (!states.length || states[0].whole) return r;
      let best = states[0].row; for (const q of states) if (Math.abs(q.row - r) < Math.abs(best - r)) best = q.row; return best;
    },
    /// With others: the tick of the city at which a row (one that snap() gave) was ridden.
    when(row) { return states.find((q) => q.row === row)?.tick; },
    /// You at a row, with a fraction for the time between two ticks: the fields of SELF and figure on out.
    body(row, out) {
      const p = Math.max(first, Math.min(next - 1, row)), i = Math.floor(p), f = p - i, a = at(i), b = i + 1 < next ? at(i + 1) : -1; readSelf(me, a * W, b < 0 ? -1 : b * W, f, out);
      if (wide) { const o = out.kept && out.kept.length === wide ? out.kept : (out.kept = new Float32Array(wide)); for (let k = 0; k < wide; k++) { const v = figure[a * wide + k], w = b < 0 ? v : figure[b * wide + k]; o[k] = Math.abs(w - v) < 0.6 ? v + (w - v) * f : v; } out.figure = o; } else out.figure = undefined;
      out.kind = 'skater'; return out;
    },
    /// Metres ridden up to a row.
    way(row) { const r = Math.max(first, Math.min(next - 1, Math.floor(row))), u = Math.max(0, Math.min(1, row - r)), a = along[at(r)]; return r + 1 < next ? a + (along[at(r + 1)] - a) * u : a; },
    /// Back to a row (one that snap() gave). Alone the game is as it was then; with others only you are, and with `now`, the tick the city is at, your clock has run on all the same, by the ticks since that state was kept (rows would not do: some were ridden twice). keep: what came after stays for the pictures, until cut(). Returns how many rows were undone.
    back(g, row, { now, keep = false } = {}) {
      if (g !== game || row < first || row >= next) return 0; let k = states.length - 1; while (k > 0 && states[k].row > row) k--; const q = states[k];
      if (q.whole) { g.load(q.o); for (let r = q.row + 1; r <= row; r++) g.step(copy(inputs[at(r)])); g.takeEvents(); tick = g.tick; }
      else g.mode.load(onlyMe(q.o, g.mode.save().block, now === undefined ? 0 : Math.max(0, now - q.tick)));
      return keep ? next - 1 - row : api.cut(row);
    },
    /// Forget everything after a row. Returns how many rows that were.
    cut(row) { const undone = next - 1 - row; if (row < first || undone < 0) return 0; next = row + 1; while (states.length > 1 && states[states.length - 1].row > row) states.pop(); return undone; },
    /// A moment to keep for as long as you like (one that snap() gave), with what led up to it: also once it is too long ago to be chosen. Alone the game has to be at that very moment now, so that coming back costs nothing.
    mark(g, row) {
      if (g !== game || row < first || row >= next) return null; const q = states.filter((o) => o.row <= row); if (q[0].whole && q[q.length - 1].row < row) q.push({ row, whole: true, o: g.save() });
      return { game: g, row, first, wide, me: me.slice(), figure: figure && figure.slice(), inputs: inputs.slice(), along: along.slice(), states: q };
    },
    /// The past as it was at a mark. The game itself comes back with back(g, mark.row). False for a mark of another game.
    recall(g, m) {
      if (!m || g !== m.game) return false; clear(); if (m.wide !== wide || !figure) { wide = m.wide; figure = new Float32Array(ROOM * wide); } me.set(m.me); if (m.figure) figure.set(m.figure); along.set(m.along); m.inputs.forEach((v, i) => { inputs[i] = v; });
      game = g; tick = g.tick; first = m.first; next = m.row + 1; states = [...m.states]; fresh = false; return true;
    },
  };
  return api;
}

/* Your part of the state, to be put into a city that has moved on: what the others have been told about junctions is what they were told last, so that the next tick can take it back, and the clock of an event with friends keeps running (own[0], modes/run.js and hill.js). */
function onlyMe(o, now, late) {
  const q = { ...o }; if (o.block && now) { const own = [...o.block.own]; own[4] = now.own[4]; own[5] = now.own[5]; /* toldNode, toldBlock (modes/block.js) */ q.block = { ...o.block, own }; } if (late && q.own) { q.own = [...q.own]; q.own[0] += late; } return q;
}

// @sec: which moments are drawn
/** The moments drawn along the way while one is chosen: up to 10 a second right at it, and down to about 1 further off. Even steps in time, so that how far apart they stand shows how fast you were, but never so near that they
    stand in each other. Always the same ones for the same place, so that they stay put while the choice moves. sel: the chosen row; gap: metres they stand apart at least; most: how many. Returns rows, nearest first. */
const STEPS = [6, 12, 24, 48], NEAR = [0.8, 2.5, 6]; // ticks between two, each a part of the next; seconds from the choice up to which the first ones will do
export function picks(past, sel, { gap = 0.95, most = 40 } = {}) {
  const out = [], mid = past.way(sel);
  for (const way of [-1, 1]) {
    let last = mid; for (let r = way < 0 ? Math.ceil(sel / GRID) * GRID - GRID : Math.floor(sel / GRID) * GRID + GRID; way < 0 ? r >= past.first : r <= past.last; r += way * GRID) {
      const far = Math.abs(r - sel) / TICK_HZ, block = Math.floor(r / 48) * 48, v = (past.way(block + 48) - past.way(block)) / Math.max(1, Math.min(past.last, block + 48) - Math.max(past.first, block)), wide = gap * (1 + far / 8); // v: metres a tick thereabouts
      let k = NEAR.findIndex((q) => far <= q); if (k < 0) k = 3; while (k < 3 && v * STEPS[k] < wide) k++; if (r % STEPS[k]) continue;
      const m = past.way(r); if (Math.abs(m - last) < wide * 0.9) continue; last = m; out.push(r);
    }
  }
  return out.sort((a, b) => Math.abs(a - sel) - Math.abs(b - sel)).slice(0, most);
}
