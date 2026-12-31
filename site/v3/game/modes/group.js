/* Group run: bomb the hill in formation with a crew of five. They ride a diamond with a pocket in the middle for you, slide when you slide, and
   wait when you drop back. Staying in the pocket builds the pack multiplier, which pays every second and on every drift you land together.
   Or race ahead, stop in a crossing and hold the traffic (block.js) while the crew comes through behind you. */
import { TICK_HZ, EV, STATE } from '../core/const.js';
import { clamp } from '../core/dmath.js';
import { TRICKS } from '../sim/tricks.js';
import { createPack } from '../npc/pack.js';
import { createHill, ms } from './hill.js';
import { MODE, ranksOf } from '../sim/points.js';
import { short } from '../core/units.js';

export const meta = { id: 'group', name: 'Group run', blurb: 'Bomb the hill with a crew. Stay in the pocket, slide together, hold crossings for them.', kind: 'skater', needsRoute: true, order: 12, density: 1, camera: 'pack' };

/* the crew around the pocket: metres ahead of it, metres to the right. The first one leads. */
export const SLOTS = [[7, 0], [3.5, -1.8], [3.5, 1.8], [-3.5, -1.8], [-3.5, 1.8]];
const FREE = [SLOTS[0], SLOTS[1], SLOTS[2], SLOTS[4], SLOTS[3]]; // with friends: who is still there when they take the last places
const RIGHT = 1.3, CRUISE = 11.5, NEAR = 11, NEED = 3; // the pocket is this far right of the middle (m), the leader's speed (m/s); how near counts as with you (m), and how many make a pack
const LEVEL = 4 * TICK_HZ, TOP = 5, SPILL = 3;     // ticks in the pocket for each step of the multiplier, its top, and how much faster it drains
const { rate: RATE, home: HOME } = MODE.group;                      // points a second for each step, and for every one of the crew home with you
const RANKS = ranksOf('group'); // points per metre of route

export function create(ctx) {
  const slots = ctx.match ? FREE.slice(0, Math.max(1, SLOTS.length + 1 - ctx.match.n)) : SLOTS, need = Math.min(NEED, slots.length); // friends take places of the crew, never the leader's
  const pack = createPack(ctx, { count: slots.length }), { route } = ctx, lead = pack.riders[0];
  let fill = 0, near = 0, inPack = 0, together = 0, togetherPts = 0, slid = 0, side = 1, note = 0, notePts = 0, earned = 0, frac = 0;
  const level = () => 1 + Math.min(TOP - 1, Math.floor(fill / LEVEL));
  /* a drift you land pays again for everyone who was sliding with you */
  const emit = (type, a, b) => {
    ctx.emit(type, a, b); if (type !== EV.TRICK || !TRICKS[a] || TRICKS[a].kind !== 'drift' || !H) return;
    const s = H.p.body.s; let n = 0; for (const o of pack.actors) if ((o.state === STATE.SLIDE || o.linkT > 0) && (o.x - s.x) * (o.x - s.x) + (o.z - s.z) * (o.z - s.z) < 4 * NEAR * NEAR) n++;
    if (n < 2) return; const pts = Math.round(b * MODE.group.drift * n) * level(); together++; togetherPts += pts; notePts = pts; note = 90; H.p.score.add(pts);
  };
  let H = null;
  H = createHill({ ...ctx, emit }, pack, {
    pack(tick, ghost, go) {
      const s = H.p.body.s, gap = lead.s - SLOTS[0][0] - H.s, done = H.m.done; // + when the pocket is ahead of the player
      if (s.state === STATE.SLIDE) { slid++; side = s.slideDir; } else slid = 0;
      pack.step(tick, ghost, s, (r, k) => {
        const [ds, lat] = slots[k]; r.lane = lat + RIGHT;
        r.slide = slid > 4 + k * 5 && Math.abs(r.s - H.s) < 25 ? side : 0; // the slide runs back through the crew
        if (!go || route.length - r.s < 4) { r.want = 0; return; }
        if (k === 0) r.want = done ? CRUISE : gap > 8 ? CRUISE * clamp(1 - (gap - 8) / 30, 0, 1) : Math.max(CRUISE, gap < 0 ? s.speed - gap * 0.4 : 0); // hold back for you, or give chase
        else { const back = lead.s - SLOTS[0][0] + ds - r.s; r.want = Math.max(0, lead.body.s.speed + clamp(back * 0.7, -5, 6)); if (back > 12) r.body.addBoost(0.002); }
      });
    },
    after() {
      const s = H.p.body.s; near = 0; for (const o of pack.actors) if (o.state !== STATE.BAIL && (o.x - s.x) * (o.x - s.x) + (o.z - s.z) * (o.z - s.z) < NEAR * NEAR) near++;
      const ok = near >= need && s.speed > 3 && s.state !== STATE.BAIL;
      if (ok) { inPack++; fill = Math.min(LEVEL * TOP - 1, fill + 1); frac += RATE * level(); if (frac >= 600) { const pts = Math.floor(frac / TICK_HZ); frac -= pts * TICK_HZ; earned += pts; H.p.score.add(pts); } }
      else if (!H.block.gesture && s.state !== STATE.BLOCKING) fill = Math.max(0, fill - SPILL); // holding a crossing for them keeps your place
      if (note > 0) note--;
    },
    fill(st) {
      if (H.t < 0) return; if (H.block.gesture) { H.block.fill(st); return; }
      const gap = lead.s - SLOTS[0][0] - H.s;
      st.goal = note > 0 ? `Pack drift +${notePts}` : near >= need ? `Pack ×${level()}` : gap > 0 ? `Crew ${short(gap)} ahead` : `Crew ${short(-gap)} behind`;
    },
    finish() {
      const home = pack.riders.filter((r) => route.length - r.s < 60).length, bonus = home * HOME; H.p.score.add(bonus);
      const score = H.p.score.total, share = Math.round(100 * inPack / Math.max(1, H.endT));
      return { title: home === slots.length ? 'The whole crew made it' : 'Run finished', timeMs: ms(H.endT), score, bestCombo: H.p.stats.best, rank: RANKS.find((r) => score >= r[0] * route.length)[1], ranks: RANKS.map(([perM, letter]) => [Math.ceil(perM * route.length), letter]),
        rows: [['In the pack', `${share}%`], ['Pack points', earned], ['Drifts together', together], ['Drift bonus', togetherPts], ['Let through', H.block.stats.let], ['Crew home', `${home} of ${slots.length}`]] };
    },
    save: () => [fill, near, inPack, together, togetherPts, slid, side, note, notePts, earned, frac],
    load(o) { [fill, near, inPack, together, togetherPts, slid, side, note, notePts, earned, frac] = o; },
  });
  const m = H.m, start = m.start;
  m.start = () => { pack.grid(slots.map(([ds, lat]) => [3.5 + ds, lat + RIGHT])); start(); };
  return m;
}
