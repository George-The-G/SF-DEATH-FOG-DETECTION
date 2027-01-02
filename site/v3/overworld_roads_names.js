/* Where the names of roads and places go on the map of overworld_roads.js. A road's name lies on the road where the road is straight enough to read it there. On a road that only winds, it stands beside it with a line to it. No DOM. */
const SNAP = 4e-3, REPEAT = 380, SIGN = 260, BEND = 0.42, TALL = 17, ROOM = 34000, ASIDE = 84, CELL = 24; // how near two ends are one road, in tiles; how far apart the same name comes again, and a road's number (px); the sharpest bend between two letters; room that a line of letters takes; how much of the picture (square px) there is for each name that stands beside its road, or a town would be full of them, and how far apart those are at least; the squares in which taken places are kept (px)

/** The names of all tiles, each road in one piece as far as its parts meet: [{ text, kind: its rank, sign, xy: [x, y, ..] in the map's square }]. */
export function joined(all, want) {
  const by = new Map(), out = [];
  for (const t of all) { const n = 2 ** t.z; for (const q of t.names) { if (!want(q.rank)) continue; const xy = new Float64Array(q.line.length); for (let i = 0; i < xy.length; i += 2) { xy[i] = (t.x + q.line[i]) / n; xy[i + 1] = (t.y + q.line[i + 1]) / n; }
    for (const [text, sign] of [[q.name, false], [q.rank < 2 ? q.ref.split(';')[0] : '', true]]) if (text) { const k = `${sign}/${text}`; if (!by.has(k)) by.set(k, []); by.get(k).push({ text, sign, kind: q.rank, xy, near: SNAP / n }); } } }
  for (const parts of by.values()) {
    while (parts.length) {
      let a = parts.pop(); for (let more = true; more;) { more = false; for (let i = 0; i < parts.length; i++) { const b = parts[i], e = a.xy.length, g = b.xy.length, near = Math.max(a.near, b.near), meet = (x, y, u, w) => Math.abs(x - u) < near && Math.abs(y - w) < near; let first = null, second = null;
        if (meet(a.xy[e - 2], a.xy[e - 1], b.xy[0], b.xy[1])) [first, second] = [a.xy, b.xy]; else if (meet(a.xy[0], a.xy[1], b.xy[g - 2], b.xy[g - 1])) [first, second] = [b.xy, a.xy]; else if (meet(a.xy[e - 2], a.xy[e - 1], b.xy[g - 2], b.xy[g - 1])) [first, second] = [a.xy, turned(b.xy)]; else if (meet(a.xy[0], a.xy[1], b.xy[0], b.xy[1])) [first, second] = [turned(a.xy), b.xy]; else continue;
        const xy = new Float64Array(first.length + second.length - 2); xy.set(first); xy.set(second.subarray(2), first.length); a = { ...a, xy, kind: Math.min(a.kind, b.kind), near }; parts.splice(i, 1); more = true; break; } }
      out.push(a);
    }
  } return out;
}
const turned = (xy) => { const out = new Float64Array(xy.length); for (let i = 0; i < xy.length; i += 2) { out[i] = xy[xy.length - 2 - i]; out[i + 1] = xy[xy.length - 1 - i]; } return out; };

/** A road as it runs through the picture around one of its places (between points i and i + 1, f of the way): s(d) -> [x, y] d px along it from there. null where it is not seen for `half` px to both sides. */
export function sampler(line, i, f, half, where) {
  const P = (k) => (k < 0 || k * 2 >= line.xy.length ? null : where(line.xy[k * 2], line.xy[k * 2 + 1], line, k)), a = P(i), b = P(i + 1); if (!a || !b) return null; const mid = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
  const walk = (k, step) => { const pts = [mid], far = [0]; while (far.at(-1) < half) { const q = P(k); if (!q) return null; const p = pts.at(-1); far.push(far.at(-1) + Math.hypot(q[0] - p[0], q[1] - p[1])); pts.push(q); k += step; } return { pts, far }; }, on = walk(i + 1, 1), off = on && walk(i, -1); if (!off) return null;
  return (d) => { const { pts, far } = d < 0 ? off : on, s = Math.abs(d); let k = 1; while (k < far.length - 1 && far[k] < s) k++; const t = far[k] > far[k - 1] ? (s - far[k - 1]) / (far[k] - far[k - 1]) : 0; return [pts[k - 1][0] + (pts[k][0] - pts[k - 1][0]) * t, pts[k - 1][1] + (pts[k][1] - pts[k - 1][1]) * t]; };
}

/** Chooses the names of a picture, the more important first. was: those of the picture before, which stay where they are if they still fit.
    -> [{ text, kind, sign, line, i, f, along, straight }] on a road, with { x, y, dx, dy } where it stands beside its place */
export function bestPlaces({ lines, spots, was, w, h, zoom, where, hidden, blocks, order, size, measure }) {
  const out = [], dots = new Map(), cell = (x, y) => Math.floor(x / CELL) * 4096 + Math.floor(y / CELL), aside = [], before = new Map(was.map((q) => [`${q.sign ? '#' : ''}${q.text}`, q])), same = new Map();
  const free = (pts, r = TALL) => pts.every(([x, y]) => x > 8 && x < w - 8 && y > 8 && y < h - 8 && !blocks.some((b) => x > b.x0 - 9 && x < b.x1 + 9 && y > b.y0 - 10 && y < b.y1 + 10) && !crowded(x, y, r));
  const crowded = (x, y, r) => { for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (const d of dots.get(cell(x + i * CELL, y + j * CELL)) || []) if (Math.abs(d[0] - x) < r && Math.abs(d[1] - y) < r) return true; return false; };
  const row = (x, y, wide) => { const n = Math.max(1, Math.ceil(wide / 12)); return Array.from({ length: n + 1 }, (_, i) => [x - wide / 2 + wide * i / n, y]); }, take = (q, pts) => { out.push(q); for (const d of pts) { const k = cell(...d); if (!dots.has(k)) dots.set(k, []); dots.get(k).push(d); } };
  const jobs = [...spots.map((s) => ({ s, p: order[s.kind] + Math.min(s.rank, 90) / 100 })), ...lines.map((l) => ({ l, p: order[l.kind] + (l.sign ? 0.5 : 0) }))];
  for (const j of jobs) if (j.l) { const l = j.l, n = l.xy.length / 2, p = [], far = new Float64Array(n); let seen = 0; for (let i = 0; i < n; i++) { p.push(where(l.xy[i * 2], l.xy[i * 2 + 1], l, i)); const d = i && p[i] && p[i - 1] ? Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]) : 0; far[i] = (i ? far[i - 1] : 0) + d; if (p[i] && p[i][0] > 0 && p[i][0] < w && p[i][1] > 0 && p[i][1] < h) seen += d; } Object.assign(j, { pts: p, far, seen }); j.p -= Math.min(0.49, seen / 4000); }
  jobs.sort((a, b) => a.p - b.p);
  const beside = []; for (const j of jobs) {
    if (j.s) { // a town, a top, a lake
      const s = j.s, at = where(s.x, s.y); if (!at || hidden(s.x, s.y)) continue; const wide = measure(s.name, size[s.kind]).wide, dy = s.kind === 'peak' ? 14 : 0, pts = row(at[0], at[1] + dy, wide); if (free(pts, 22)) take({ text: s.name, kind: s.kind, x: s.x, y: s.y, dx: 0, dy }, pts); continue;
    }
    const { l, pts, far, seen } = j, wide = measure(l.text, size[l.kind]).wide, key = `${l.sign ? '#' : ''}${l.text}`, total = far.at(-1), mine = same.get(key) || same.set(key, []).get(key), apart = l.sign ? SIGN : REPEAT; if (seen < 24) continue;
    const at = (s, from = 0) => { let k = from || 1; if (!from) for (let hi = far.length - 1; k < hi;) { const m = (k + hi) >> 1; if (far[m] < s) k = m + 1; else hi = m; } while (k < far.length - 1 && far[k] < s) k++; const a = pts[k - 1], b = pts[k]; if (!a || !b) return null; const t = far[k] > far[k - 1] ? (s - far[k - 1]) / (far[k] - far[k - 1]) : 0; return { x: a[0] + (b[0] - a[0]) * t, y: a[1] + (b[1] - a[1]) * t, k, t }; };
    const old = before.get(key), oldAt = old?.line && where(old.x, old.y), stay = (x, y) => (oldAt && Math.hypot(oldAt[0] - x, oldAt[1] - y) < 26 ? -1.2 : 0), middle = (x, y) => Math.hypot(x - w / 2, y - h / 2) / (w + h), tries = [];
    const put = (q, p) => { const k = p.k - 1, x = l.xy[k * 2] + (l.xy[k * 2 + 2] - l.xy[k * 2]) * p.t, y = l.xy[k * 2 + 1] + (l.xy[k * 2 + 3] - l.xy[k * 2 + 1]) * p.t; if (hidden(x, y)) return false; take({ text: l.text, kind: l.kind, sign: l.sign, line: l, i: k, f: p.t, x, y, dx: 0, dy: 0, ...q }, q.pts); mine.push([p.x, p.y]); return true; };
    const alone = (p) => mine.every(([x, y]) => Math.hypot(x - p.x, y - p.y) > apart);
    if (l.sign) { for (let s = total / 2, k = 0; k < 24 && s > 0 && s < total; k++, s = total / 2 + (k & 1 ? 1 : -1) * Math.ceil(k / 2) * 40) { const p = at(s); if (p) tries.push({ p, c: middle(p.x, p.y) + stay(p.x, p.y), pts: row(p.x, p.y, wide + 8) }); } tries.sort((a, b) => a.c - b.c); for (const q of tries) if (alone(q.p) && free(q.pts, 24)) put({ pts: q.pts }, q.p); continue; }
    const step = Math.max(14, wide / 7, total / 160), n = Math.max(3, Math.ceil(wide / 9));
    for (let s = wide / 2 + 3; s < total - wide / 2 - 3; s += step) { // on the road itself
      let prev = null, turn = 0, most = 0, a0 = null, k = 1, ok = true; const row2 = []; for (let i = 0; i <= n; i++) { const p = at(s - wide / 2 + wide * i / n, i ? k : 0); if (!p) { ok = false; break; } k = p.k; row2.push([p.x, p.y]); if (prev) { const a = Math.atan2(p.y - prev.y, p.x - prev.x); if (a0 !== null) { const d = Math.abs(Math.atan2(Math.sin(a - a0), Math.cos(a - a0))); turn += d; most = Math.max(most, d); } a0 = a; } prev = p; }
      if (!ok || most > BEND || Math.hypot(row2[0][0] - row2[n][0], row2[0][1] - row2[n][1]) < wide * 0.86) continue; const p = at(s), steep = Math.abs(row2[n][1] - row2[0][1]) / wide; tries.push({ p, pts: row2, straight: turn < 0.1, c: turn * 0.5 + steep * 0.25 + middle(p.x, p.y) + stay(p.x, p.y) });
    }
    tries.sort((a, b) => a.c - b.c); let done = 0; for (const q of tries) if (alone(q.p) && free(q.pts) && put({ along: true, straight: q.straight, pts: q.pts }, q.p) && ++done > 2) break;
    if (mine.length || seen < (l.kind < 3 ? 70 : 110) || (zoom < 12 && l.kind > 2)) continue; // it has its name, or is too short for a line of its own
    const ends = [pts.find((p) => p), pts.findLast((p) => p)]; beside.push({ worth: seen * Math.min(3, total / (Math.hypot(ends[0][0] - ends[1][0], ends[0][1] - ends[1][1]) + 1)) * (l.kind < 3 ? 1.3 : 1), go() {
    if (aside.length >= w * h / ROOM) return; const mids = []; for (let s = step; s < total; s += Math.max(30, total / 40)) { const p = at(s); if (p && p.x > 0 && p.x < w && p.y > 0 && p.y < h) mids.push({ ...p, s }); } mids.sort((a, b) => middle(a.x, a.y) + stay(a.x, a.y) - middle(b.x, b.y) - stay(b.x, b.y)); let best = null;
    for (const p of mids.slice(0, 10)) { if (mine.some(([x, y]) => Math.hypot(x - p.x, y - p.y) < REPEAT * 1.6)) continue; const close = []; let was = null; for (const q of pts) if (q && Math.abs(q[0] - p.x) < wide + 30 && Math.abs(q[1] - p.y) < 60 && (!was || Math.hypot(q[0] - was[0], q[1] - was[1]) > 6)) close.push(was = q); for (const [dx, dy] of [[0, -26], [0, 26], [wide / 2 + 16, -20], [-wide / 2 - 16, -20], [wide / 2 + 16, 20], [-wide / 2 - 16, 20], [0, -44], [0, 44]]) { const r = row(p.x + dx, p.y + dy, wide); if (!free(r) || aside.some((a) => Math.hypot(a[0] - p.x - dx, a[1] - p.y - dy) < ASIDE)) continue; const end = p.x + dx + Math.max(-wide / 2, Math.min(wide / 2, -dx)), way = [[p.x, p.y], [(p.x + end) / 2, p.y + dy / 2]]; if (!free(way, 11)) continue; r.push(...way); const over = r.reduce((n, [x, y]) => n + close.some((q) => Math.abs(q[0] - x) < 9 && Math.abs(q[1] - y) < 9), 0), c = over * 0.3 + Math.abs(p.s / total - 0.5) * 0.5 + Math.abs(dy) * 0.006 + middle(p.x, p.y) + stay(p.x, p.y) + (old && !old.along && old.dx === dx && old.dy === dy ? -0.3 : 0); if (!best || c < best.c) best = { c, p, q: { dx, dy, pts: r } }; } }
    if (best && put(best.q, best.p)) aside.push([best.p.x + best.q.dx, best.p.y + best.q.dy]);
    } });
  }
  for (const q of beside.sort((a, b) => b.worth - a.worth)) q.go(); // the longest and most winding roads first: a name has nowhere else to go there, and they are what one looks for
  return out;
}
