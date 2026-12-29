/** What the road does in front of a rider, for the camera to look into. Read by the drawing only.
      const ahead = createBend(world); const b = ahead(s);   // s: { x, z, y, h, vx, vz }, true metres
    b = { sharp, turn, bear }: how much of a bend is coming, 0 on a straight to 1 before a hairpin, how far it turns (rad, + to the right), and the heading (rad) of the place on the road he will be at in a moment. null off the roads.
    It follows the middle of the street he is on through the road map, over joints and past side streets. Where the street itself turns at a crossing nobody can know which way he goes: it looks no further. */
export const BEND = { step: 3, time: 3.8, least: 30, most: 90, soon: 1.9, soonLeast: 13, soonMost: 42, from: 0.3, full: 1.4, guess: 0.6 }; // m between looks, s and m it looks along, s and m to the place he will be at, the turn (rad) that starts to count and that is a hairpin, the turn at a crossing it still follows
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const sharpOf = (turn) => { const k = clamp((Math.abs(turn) - BEND.from) / (BEND.full - BEND.from), 0, 1); return k * k * (3 - 2 * k); };

export function createBend(world) {
  const g = world.graph, o = {}, p = {}, out = { sharp: 0, turn: 0, bear: 0 };
  /* the way on from the end of an edge: { edge, way } with way 1 from its A to its B, or null */
  const next = { edge: -1, way: 1 };
  function on(edge, way, h) {
    const node = way > 0 ? g.edgeB[edge] : g.edgeA[edge], from = g.nodeOff[node], to = g.nodeOff[node + 1]; let best = -1, off = Infinity, dir = 1;
    for (let i = from; i < to; i++) {
      const e = g.nodeEdge[i]; if (e === edge) continue; const w = g.edgeA[e] === node ? 1 : -1; world.along(e, w > 0 ? 0 : g.edgeLen[e], 0, p);
      const d = Math.abs(wrap(Math.atan2(p.tz * w, p.tx * w) - h)); if (d < off) { off = d; best = e; dir = w; }
    }
    if (best < 0 || (to - from > 2 && off > BEND.guess)) return null; next.edge = best; next.way = dir; return next;
  }
  return (s) => {
    const v = Math.hypot(s.vx || 0, s.vz || 0), h0 = v > 1.5 ? Math.atan2(s.vz, s.vx) : s.h; world.surface(s.x, s.z, Math.cos(h0), Math.sin(h0), o, s.y); if (!(o.edge >= 0)) return null;
    let edge = o.edge, at = o.s; world.along(edge, at, 0, p); let way = p.tx * o.tx + p.tz * o.tz < 0 ? -1 : 1;
    const long = clamp(v * BEND.time, BEND.least, BEND.most), soon = clamp(v * BEND.soon, BEND.soonLeast, BEND.soonMost), lat = clamp(o.lat || 0, -o.halfW, o.halfW); let h = Math.atan2(o.tz, o.tx), turn = 0, most = 0, bear = h;
    for (let d = BEND.step; d <= long; d += BEND.step) {
      at += way * BEND.step;
      for (let k = 0; k < 8 && (at < 0 || at > g.edgeLen[edge]); k++) { // on to the next street, with what is left of the step
        const left = way > 0 ? at - g.edgeLen[edge] : -at; world.along(edge, way > 0 ? g.edgeLen[edge] : 0, 0, p); const q = on(edge, way, Math.atan2(p.tz * way, p.tx * way)); if (!q) { d = Infinity; break; }
        edge = q.edge; way = q.way; at = way > 0 ? left : g.edgeLen[edge] - left;
      }
      if (d === Infinity) break;
      world.along(edge, at, lat * way, p); const now = Math.atan2(p.tz * way, p.tx * way); turn += wrap(now - h); h = now; // + to the right, as headings go
      const near = turn * Math.min(1, 2 * (1 - d / (long + BEND.step))); if (Math.abs(near) > Math.abs(most)) most = near; // what is only just in sight counts little, so a bend comes in softly
      if (d <= soon) bear = Math.atan2(p.z - s.z, p.x - s.x);
    }
    out.sharp = sharpOf(most); out.turn = most; out.bear = bear; return out;
  };
}
