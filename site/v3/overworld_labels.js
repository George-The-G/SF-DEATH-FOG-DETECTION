/* Where the names on the Overworld map go. Each place gets its name beside it; where places crowd together a name moves to free ground near by and an arrow leads back to its place. No DOM. */
const HIGH = 21, BASE = 9, GAP = 4, RINGS = [30, 48, 70, 96, 126, 160], TURNS = 16; // height of a name and how much of it is above its middle; room between names; how far off a name may stand (px), and in how many directions

const hit = (a, b, gap = 0) => a.x0 < b.x1 + gap && a.x1 > b.x0 - gap && a.y0 < b.y1 && a.y1 > b.y0;
/** Whether a line from (ax, ay) to (bx, by) touches a box. */
export function lineHits(ax, ay, bx, by, q) {
  let t0 = 0, t1 = 1; const dx = bx - ax, dy = by - ay;
  for (const [p, r] of [[-dx, ax - q.x0], [dx, q.x1 - ax], [-dy, ay - q.y0], [dy, q.y1 - ay]]) { if (Math.abs(p) < 1e-9) { if (r < 0) return false; continue; } const t = r / p; if (p < 0) t0 = Math.max(t0, t); else t1 = Math.min(t1, t); if (t0 > t1) return false; }
  return true;
}
const cross = (a, b) => { const side = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])), [p, q, r, s] = [a.slice(0, 2), a.slice(2), b.slice(0, 2), b.slice(2)]; return side(p, q, r) !== side(p, q, s) && side(r, s, p) !== side(r, s, q); };

/** pins: [{ key, x, y, r: half its size, gap: from its middle to its name, label, wide: of the name }], the one that matters most first. go = { w, h, blocks: [{ x0, y0, x1, y1 }] nothing goes there, road: [[x, y], ..] better not on it, last: Map key -> slot of the picture before, so that names stay where they are while the map moves }.
    -> [{ pin, x0, y0, x1, y1, arrow: null or [from x, from y, to x, to y] }]. A name for which there is no room at all is left out. */
export function placeLabels(pins, go) {
  /* one after the other, each where it is best; when some find no room, those choose first in another try */
  const last = go.last || new Map(); let order = pins, best = null;
  for (let k = 0; k < 12; k++) {
    const one = inTurn(order, { blocks: [], road: [], ...go, last, squaresOf: pins }); if (!best || one.lost.length < best.lost.length) best = one; if (!one.lost.length) break;
    const next = [...one.lost, ...order.filter((p) => !one.lost.includes(p))]; order = next.every((p, i) => p === order[i]) ? [...next.slice(1), next[0]] : next;
  }
  last.clear(); for (const [k, v] of best.slots) last.set(k, v);
  return best.out;
}
function inTurn(pins, { w, h, blocks, road, last, squaresOf }) {
  const lost = [], out = [], squares = squaresOf.map((p) => ({ p, x0: p.x - p.r - 2, x1: p.x + p.r + 2, y0: p.y - p.r - 2, y1: p.y + p.r + 2 })), slots = new Map();
  for (const p of pins) {
    if (!p.label || p.x < 0 || p.x > w || p.y < 0 || p.y > h || blocks.some((b) => p.x > b.x0 && p.x < b.x1 && p.y > b.y0 && p.y < b.y1)) continue;
    const box = (x0, y) => ({ x0, x1: x0 + p.wide, y0: y - BASE, y1: y + HIGH - BASE }); let best = null;
    const tryIt = (slot, q, arrow, cost) => {
      if (last.get(p.key) === slot) cost -= 22; if (best && cost >= best.cost) return;
      if (q.x0 < 4 || q.x1 > w - 4 || q.y0 < 4 || q.y1 > h - 4 || blocks.some((b) => hit(q, b, GAP)) || squares.some((s) => s.p !== p && hit(q, s, GAP))) return;
      if (out.some((o) => hit(q, o, GAP) || (o.arrow && lineHits(...o.arrow, q)) || (arrow && (lineHits(...arrow, o) || (o.arrow && cross(arrow, o.arrow)))))) return;
      if (arrow) for (const s of squares) if (s.p !== p && lineHits(...arrow, s)) cost += 14; // it may lead past another place only where there is no other way
      for (const [x, y] of road) if (x > q.x0 - 3 && x < q.x1 + 3 && y > q.y0 - 3 && y < q.y1 + 3) { cost += 24; break; }
      if (!best || cost < best.cost) best = { cost, slot, q, arrow };
    };
    tryIt('right', box(p.x + p.gap, p.y), null, 0); tryIt('left', box(p.x - p.gap - p.wide, p.y), null, 5);
    RINGS.forEach((far, i) => { for (let k = 0; k < TURNS; k++) {
      const a = k / TURNS * 2 * Math.PI, c = Math.cos(a), s = Math.sin(a), d = far + p.gap - 13, ex = p.x + c * d, ey = p.y + s * d, side = Math.abs(c) < 0.3 ? 0.5 : c > 0 ? 0 : 1, q = box(ex - side * p.wide, ey + (side === 0.5 ? Math.sign(s) * 8 : 0));
      const fx = side === 0.5 ? ex : side ? q.x1 + 3 : q.x0 - 3, fy = side === 0.5 ? (s > 0 ? q.y0 - 1 : q.y1 + 2) : (q.y0 + q.y1) / 2, l = Math.hypot(p.x - fx, p.y - fy) || 1, end = p.r + 4; if (l < end + 8) continue;
      tryIt(`${i}/${k}`, q, [fx, fy, p.x - (p.x - fx) / l * end, p.y - (p.y - fy) / l * end], 30 + far * 0.4 + (Math.abs(s) > 0.95 ? 6 : 0));
    } });
    if (best) { out.push({ pin: p, ...best.q, arrow: best.arrow }); slots.set(p.key, best.slot); } else lost.push(p);
  }
  return { out, lost, slots };
}
