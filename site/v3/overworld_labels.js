/* Where the names on the Overworld map go. Each place gets its name beside it, the line under the name running on to its place; where places crowd together a name moves to free ground near by and the line bends back. No DOM. */
const HIGH = 21, BASE = 9, UNDER = 20, GAP = 4, RINGS = [30, 48, 70, 96, 126, 160], TURNS = 16; // height of a name, how much of it is above its middle and above its line; room between names; how far off a name may stand (px), and in how many directions

const hit = (a, b, gap = 0) => a.x0 < b.x1 + gap && a.x1 > b.x0 - gap && a.y0 < b.y1 && a.y1 > b.y0;
/** Whether a line from (ax, ay) to (bx, by) touches a box. */
export function lineHits(ax, ay, bx, by, q) {
  let t0 = 0, t1 = 1; const dx = bx - ax, dy = by - ay;
  for (const [p, r] of [[-dx, ax - q.x0], [dx, q.x1 - ax], [-dy, ay - q.y0], [dy, q.y1 - ay]]) { if (Math.abs(p) < 1e-9) { if (r < 0) return false; continue; } const t = r / p; if (p < 0) t0 = Math.max(t0, t); else t1 = Math.min(t1, t); if (t0 > t1) return false; }
  return true;
}
const cross = (a, b) => { const side = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])), [p, q, r, s] = [a.slice(0, 2), a.slice(2), b.slice(0, 2), b.slice(2)]; return side(p, q, r) !== side(p, q, s) && side(r, s, p) !== side(r, s, q); };

const PILL = { x: 8, top: 3, bottom: 4 }; // how far the pill around the chosen place stands off what it holds
/** The box around a place, its name and the line between them: what a tap takes and what the pill goes round. */
export function around(p, q) { return { x0: Math.min(q.x0, p.x - p.r - 2), x1: Math.max(q.x1, p.x + p.r + 2), y0: Math.min(q.y0, p.y - p.r - 2), y1: Math.max(q.y1, p.y + p.r + 2) }; }
/** The pill of the chosen place. */
export function pill(p, q) { const b = around(p, q); return { x0: b.x0 - PILL.x, x1: b.x1 + PILL.x, y0: b.y0 - PILL.top, y1: b.y1 + PILL.bottom }; }

/** pins: [{ key, x, y, chosen: it gets a pill, which the others keep off, r: half its size, gap: from its middle to its name, label, wide: of the name }], the one that matters most first. go = { w, h, blocks: [{ x0, y0, x1, y1 }] nothing goes there, road: [[x, y], ..] better not on it, last: Map key -> slot of the picture before, so that names stay where they are while the map moves }.
    -> [{ pin, x0, y0, x1, y1, line: [from x, from y, to x, to y], from the line under the name to the square }]. The chosen place always has its name, where need be with the pill over its neighbours' squares. A name for which there is no room at all is left out. */
export function placeLabels(pins, go) {
  /* one after the other, each where it is best; when some find no room, those choose first in another try */
  const last = go.last || new Map(); let order = pins, best = null;
  for (let k = 0; k < 12; k++) {
    const one = inTurn(order, { blocks: [], road: [], ...go, last, squaresOf: pins }); if (!best || one.lost.length < best.lost.length) best = one; if (!one.lost.length) break;
    const next = [...one.lost, ...order.filter((p) => !one.lost.includes(p))].sort((a, b) => !!b.chosen - !!a.chosen); order = next.every((p, i) => p === order[i]) ? [...next.slice(1), next[0]].sort((a, b) => !!b.chosen - !!a.chosen) : next;
  }
  last.clear(); for (const [k, v] of best.slots) last.set(k, v);
  return best.out;
}
function inTurn(pins, { w, h, blocks, road, last, squaresOf }) {
  const lost = [], out = [], squares = squaresOf.map((p) => ({ p, x0: p.x - p.r - 2, x1: p.x + p.r + 2, y0: p.y - p.r - 2, y1: p.y + p.r + 2 })), slots = new Map();
  for (const p of pins) {
    if (!p.label || p.x < 0 || p.x > w || p.y < 0 || p.y > h || blocks.some((b) => p.x > b.x0 && p.x < b.x1 && p.y > b.y0 && p.y < b.y1)) continue;
    const box = (x0, y0) => ({ x0, x1: x0 + p.wide, y0, y1: y0 + HIGH }); let best = null;
    const tryIt = (slot, q, cost, crowded) => { // crowded: the chosen name found no free ground, so it may lie over a square
      if (last.get(p.key) === slot) cost -= 22; if (best && cost >= best.cost) return;
      /* the line: from the end of the name's underline that is nearer the place, or from right above a place below the name, to the edge of its square */
      const fy = q.y0 + UNDER, fx = p.y > fy && p.x > q.x0 && p.x < q.x1 ? p.x : p.x < (q.x0 + q.x1) / 2 ? q.x0 : q.x1, l = Math.hypot(p.x - fx, fy - p.y), end = p.r + 2; if (l < end + 2) return;
      const line = [fx, fy, p.x + (fx - p.x) / l * end, p.y + (fy - p.y) / l * end], room = p.chosen ? pill(p, q) : q;
      if (lineHits(...line, { x0: q.x0 + 1, x1: q.x1 - 1, y0: q.y0, y1: q.y1 - 3 })) return; // never through its own name
      if (room.x0 < 2 || room.x1 > w - 2 || q.x0 < 4 || q.x1 > w - 4 || q.y0 < 4 || q.y1 > h - 4 || blocks.some((b) => hit(q, b, GAP)) || (!crowded && squares.some((s) => s.p !== p && hit(q, s, GAP)))) return;
      /* a line may run into the pill to reach a square that lies under it, but not through the name in it */
      if (out.some((o) => hit(room, o.room, GAP) || lineHits(...o.line, room) || lineHits(...line, hit(squares.find((s) => s.p === p), o.room) ? o : o.room) || cross(line, o.line))) return;
      if (p.chosen) for (const s of squares) if (s.p !== p && hit(room, s, GAP)) cost += hit(q, s, GAP) ? 200 : 25; // better not over another place
      for (const s of squares) if (s.p !== p && lineHits(...line, s)) cost += 14; // it may lead past another place only where there is no other way
      for (const [x, y] of road) if (x > q.x0 - 3 && x < q.x1 + 3 && y > q.y0 - 3 && y < q.y1 + 3) { cost += 24; break; }
      if (!best || cost < best.cost) best = { cost, slot, q, line, room };
    };
    const all = (crowded) => { tryIt('right', box(p.x + p.gap, p.y - UNDER), 0, crowded); tryIt('left', box(p.x - p.gap - p.wide, p.y - UNDER), 5, crowded);
    if (p.chosen) tryIt('over', box(p.x - p.wide / 2, p.y - p.r - 7 - UNDER), 12, crowded); // close above its square, so the pill stays low
    RINGS.forEach((far, i) => { for (let k = 0; k < TURNS; k++) {
      const a = k / TURNS * 2 * Math.PI, c = Math.cos(a), s = Math.sin(a), d = far + p.gap - 13, ex = p.x + c * d, ey = p.y + s * d, side = Math.abs(c) < 0.3 ? 0.5 : c > 0 ? 0 : 1;
      tryIt(`${i}/${k}`, box(ex - side * p.wide, ey - BASE + (side === 0.5 ? Math.sign(s) * 8 : 0)), 30 + far * (p.chosen ? 1.2 : 0.4) + (Math.abs(s) > 0.95 ? 6 : 0), crowded); // a pill looks better round a name that is near
    } }); };
    all(false); if (!best && p.chosen) all(true);
    if (best) { out.push({ pin: p, ...best.q, line: best.line, room: best.room }); slots.set(p.key, best.slot); } else lost.push(p);
  }
  return { out, lost, slots };
}
