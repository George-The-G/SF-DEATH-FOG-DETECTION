/* The world geometry playground over a level (game.html?track=<id>&beta=1&play=world): versions of its road to compare, each a folder of a built level in game/tracks/. play/roads.json, written by
   tools/play/build.mjs, names them: { <level id>: [{ id: <folder>, name, how }, ...] }, the old one first; without it there is only the level itself. Each version has a ground of its own,
   so the page starts again with the other one, at the same camera. The chart shows slope and camber of both along the road, and the views are the places where they differ most. */
import { loadStreets, createRoadSurface } from '../game/world/roads.js';
import { createWorld, loadWorld } from '../game/world/index.js';
import { parse, fetcher, COLS, SOLID } from '../city/laser_parts.js';
import { ridesOf, rideAddress } from './ride.js';
import { go } from './go.js';
import { POST_OUT } from '../game/world/edge.js';
import { strands } from '../game/world/power.js';

const STEP = 4, HALF = 1.6; // m: between the places compared, and to each side of the middle for the camber
const TURN = 1 / 200, OFF = 2; // a bend tighter than 200 m; camber (%) from which a bend counts as leaning the wrong way
const COLORS = { A: '#ff9a62', B: '#5ef2ff' };
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };

/// The road that was asked for: a cut run goes by the road it is part of (`of`). The first one when there is none of that name.
export function routeOf(routes, id) { const r = routes.find((q) => q.id === id); return (r && r.of && routes.find((q) => q.id === r.of)) || r || routes[0]; }
/// Slope and camber along a level's route, the first or the one named: rows { s, x, y, z, slope %, bank % (right side up), bend 1/m (right is positive) }.
export function profile({ graph, routes }, route = '') {
  const surf = createRoadSurface(graph), r = routeOf(routes, route), out = [], a = {}, b = {}, m = {}; let s = 0;
  r.edges.forEach(([e, d], k) => {
    const L = graph.edgeLen[e]; let from = d > 0 ? 0 : L, to = d > 0 ? L : 0; if (k === 0) from = r.s0; if (k === r.edges.length - 1) to = r.s1;
    for (let q = 0, n = Math.max(1, Math.round(Math.abs(to - from) / STEP)); q < n; q++, s += Math.abs(to - from) / n) {
      const at = from + (to - from) * q / n; surf.along(e, at, 0, m); surf.along(e, at, HALF, a); surf.along(e, at, -HALF, b);
      out.push({ s, x: m.x, y: m.y, z: m.z, slope: 0, bank: d * (a.y - b.y) / (2 * HALF) * 100, bend: 0 });
    }
  });
  const N = 3, H = (i, j) => Math.hypot(out[j].x - out[i].x, out[j].z - out[i].z) || 1; // over 12 m to each side
  for (let i = 0; i < out.length; i++) {
    const p = Math.max(0, i - N), n = Math.min(out.length - 1, i + N), P = out[p], M = out[i], Q = out[n]; M.slope = (Q.y - P.y) / (H(p, i) + H(i, n)) * 100; if (p === i || n === i) continue;
    const ax = M.x - P.x, az = M.z - P.z, bx = Q.x - M.x, bz = Q.z - M.z; M.bend = 2 * (ax * bz - az * bx) / (H(p, i) * H(i, n) * H(p, n));
  }
  return out;
}
/// Camber as a rider feels it in a bend: above 0 it leans into the turn, below 0 away from it. null on a straight.
export const lean = (p) => (Math.abs(p.bend) < TURN ? null : -Math.sign(p.bend) * p.bank);
/// What to say of a road in numbers.
export function sums(P) {
  const bends = P.filter((p) => lean(p) !== null), wrong = bends.filter((p) => lean(p) < -OFF), up = P.filter((p) => p.slope > .3), m = (l) => Math.round(l.length * STEP);
  return { up: m(up), steepest: Math.max(...P.map((p) => p.slope)), bends: m(bends), wrong: m(wrong), worst: Math.min(0, ...wrong.map(lean)) };
}
/// Up to n places where two versions differ most in slope and camber, at least 150 m apart, down the road.
export function differences(A, B, n = 5) {
  const near = (p) => B.reduce((m, q) => { const d = (q.x - p.x) ** 2 + (q.z - p.z) ** 2; return d < m[0] ? [d, q] : m; }, [Infinity, null])[1];
  const all = A.map((p) => { const q = near(p), up = p.slope > .3 && q.slope < .3; return { p, q, up, d: Math.abs(p.slope - q.slope) * (up ? 4 : 1.5) + Math.abs(p.bank - q.bank) * (Math.abs(q.bend) > TURN ? 1 : .5) }; }).sort((a, b) => b.d - a.d), out = [];
  for (const c of all) { if (out.length === n || c.d < 4) break; if (out.every((o) => Math.abs(o.p.s - c.p.s) > 150)) out.push(c); }
  return out.sort((a, b) => a.p.s - b.p.s);
}
/// Up to n places where the ground beside the road differs most between two worlds, at least 300 m apart, down the road: { p, d: metres, side }. P in A's metres; ox, oz: from those to B's.
export function besides(A, B, P, ox = 0, oz = 0, n = 6) {
  const all = P.map((p, i) => {
    const q = P[Math.min(P.length - 1, i + 1)], o = P[Math.max(0, i - 1)], l = Math.hypot(q.x - o.x, q.z - o.z) || 1, rx = -(q.z - o.z) / l, rz = (q.x - o.x) / l; let d = 0, side = 1;
    for (const r of [-10, -8, -6, 6, 8, 10]) { const x = p.x + rx * r, z = p.z + rz * r, e = Math.abs(A.surface(x, z, 0, 0, {}).y - B.surface(x + ox, z + oz, 0, 0, {}).y); if (e > d) { d = e; side = Math.sign(r); } }
    return { p, d, side };
  }).sort((a, b) => b.d - a.d), out = [];
  for (const c of all) { if (out.length === n || c.d < 2) break; if (out.every((o) => Math.abs(o.p.s - c.p.s) > 300)) out.push(c); }
  return out.sort((a, b) => a.p.s - b.p.s);
}

/// The same places in another version's metres. A level's zero point (meta.json) is the corner of its land, so two versions with more and less land around the road have different ones.
export const moved = (P, from, to) => P.map((p) => ({ ...p, x: p.x + from.x0 - to.x0, z: p.z + to.y0 - from.y0 }));

/// The largest buildings with rounded or tapered parts, at least 60 m apart: { x, z, foot, wide, high }, metres. laser: parse() of a level's city.bin.
export function landmarks(laser, n = 4) {
  const all = [], out = [];
  for (const { parts: P, foot } of laser.squares) for (let k = 0; k < P.length; k += COLS) if (P[k + 7] >= SOLID) all.push({ x: P[k], z: P[k + 1], foot: foot[P[k + 8]], wide: Math.max(P[k + 3], P[k + 4]), high: P[k + 5] + P[k + 6], size: P[k + 3] * P[k + 4] * (P[k + 5] + P[k + 6]) });
  for (const b of all.sort((a, c) => c.size - a.size)) { if (out.length === n) break; if (out.every((o) => Math.hypot(o.x - b.x, o.z - b.z) > 60)) out.push(b); }
  return out;
}

export default async function road(host) {
  const id = host.level, get = (u) => fetch(new URL(u, import.meta.url)).then((r) => (r.ok ? r.json() : null)).catch(() => null), named = await get('./roads.json') || {};
  const family = Object.values(named).find((l) => l.some((v) => v.id === id)) || [{ id, name: 'As it is now' }], list = family.map((v) => ({ ...v, reload: true }));
  const zero = new Map(await Promise.all(list.map(async (v) => [v.id, await get(`../game/tracks/${v.id}/meta.json`) || { x0: 0, y0: 0 }])));
  const roads = new Map(await Promise.all(list.map(async (v) => [v.id, moved(profile(await loadStreets({ dataDir: `game/tracks/${v.id}/` }), host.route), zero.get(v.id), zero.get(id))]))); // all in this version's metres
  const rides = await ridesOf(list.map((v) => v.id));
  const other = list.find((v) => v.id !== id) || list[0], q = host.q, known = (k) => list.some((v) => v.id === q.get(k)) && q.get(k);
  const sides = { A: known('a') || list[0].id, B: known('b') || (list.length > 1 ? list.at(-1) : other).id };
  const mine = roads.get(id), PA = roads.get(sides.A), PB = roads.get(sides.B), say = (v, d = 0) => v.toFixed(d);
  const see = (i, back = 5, up = 2.2) => { const a = mine[Math.max(0, i - back)], b = mine[Math.min(mine.length - 1, i + 5)]; return { p: [a.x, a.y + up, a.z], t: [b.x, b.y + .6, b.z] }; };
  const spot = (p) => mine.reduce((m, r, i) => { const d = (r.x - p.x) ** 2 + (r.z - p.z) ** 2; return d < m[0] ? [d, i] : m; }, [Infinity, 0])[1];
  const views = differences(PA, PB).map(({ p, q: r, up }, k) => ({ id: `d${k}`, name: up ? `${Math.round(p.s)} m: uphill before` : lean(r) !== null && lean(p) !== null && lean(p) < -OFF && lean(r) > 0 ? `${Math.round(p.s)} m: a bend leaning the wrong way` : `${Math.round(p.s)} m: different shape`, ...see(spot(p)) }));
  if (list.length === 1) for (const f of [.2, .4, .6, .8]) { const i = Math.round(f * (mine.length - 1)); views.push({ id: `s${i}`, name: `${Math.round(mine[i].s)} m down`, ...see(i) }); }
  if (!views.length && sides.A !== sides.B) { // the same road on another ground
    const [a, b] = await Promise.all([sides.A, sides.B].map(async (v) => createWorld(await loadWorld({ drawn: true, dataDir: `game/tracks/${v}/`, buildings: null })))), za = zero.get(sides.A), zb = zero.get(sides.B);
    for (const [k, { p, d, side }] of besides(a, b, moved(PA, zero.get(id), za), za.x0 - zb.x0, zb.y0 - za.y0).entries()) views.push({ id: `g${k}`, name: `${Math.round(p.s)} m: ground ${side < 0 ? 'left' : 'right'} off by ${Math.round(d)} m`, ...see(spot(moved([p], za, zero.get(id))[0])) });
    const [z, list_] = b.barriers ? [zb, b.barriers] : [za, a.barriers || []], what = { stone: 'stone wall', krail: 'concrete barrier', parapet: 'concrete parapet' }; // the longest of each kind of wall found beside it
    const long = list_.map((w) => ({ w, n: w.pts.length })).sort((u, v) => v.n - u.n), some = ['stone', 'krail', 'parapet', 'stone', 'krail'].map((kind) => { const i = long.findIndex((l) => l.w.kind === kind); return i < 0 ? null : long.splice(i, 1)[0].w; }).filter(Boolean);
    for (const [k, w] of some.entries()) { const m = w.pts[w.pts.length >> 1], i = spot(moved([{ x: m[0], y: m[2], z: m[1] }], z, zero.get(id))[0]); views.push({ id: `w${k}`, name: `${Math.round(mine[i].s)} m: ${what[w.kind]}`, ...see(Math.max(0, i - 3)) }); }
    const wired = b.poles ? [zb, b.poles] : a.poles ? [za, a.poles] : null, seen = []; // poles that the survey shows, nearest to the road first, 400 m apart
    if (wired) for (const { i } of wired[1].poles.map((o) => { const [m] = moved([{ x: o[0], y: 0, z: o[1] }], wired[0], zero.get(id)), i = spot(m); return { i, d: Math.hypot(mine[i].x - m.x, mine[i].z - m.z) }; }).filter((o) => o.d < 25).sort((u, v) => u.d - v.d)) {
      if (seen.length === 3) break; if (seen.some((k) => Math.abs(mine[k].s - mine[i].s) < 400)) continue; seen.push(i);
    }
    for (const [k, i] of seen.sort((u, v) => u - v).entries()) views.push({ id: `o${k}`, name: `${Math.round(mine[i].s)} m: poles and wires`, ...see(Math.max(0, i - 7)) });
  }
  try { // curbs, turnouts and posts of the newest version (game/world/edge.js), the longest first
    const last = list.at(-1).id, { graph, meta } = await loadStreets({ dataDir: `game/tracks/${last}/` }), E = meta.edge && await get(`../game/tracks/${last}/${meta.edge}`);
    if (E) {
      const road = createRoadSurface(graph), big = (l, size, n) => l.map((o) => [size(o), o]).sort((a, b) => b[0] - a[0]).slice(0, n), P = {};
      const from = (e, s, lat, up) => { road.along(e, Math.min(graph.edgeLen[e], Math.max(0, s)), lat, P); const [q] = moved([P], zero.get(last), zero.get(id)); return [q.x, q.y + up, q.z]; }; // a place on that street, in this version's metres
      const look = (id2, name, e, side, s, out) => { const hw = graph.edgeHalfW[e], k = s > 14 ? 1 : -1; views.push({ id: id2, name, p: from(e, s - k * 13, 0, 1.6), t: from(e, s, side * (hw + out) * 0.7, 0.3) }); };
      for (const [k, [m, [e, side, a2, b2]]] of big(E.curbs, (c) => c[3] - c[2], 4).entries()) look(`c${k}`, `Curb, ${Math.round(m)} m long`, e, side, (a2 + b2) / 2, 0);
      for (const [k, [, [e, side, from, wide, step]]] of big(E.turnouts, (t) => t[3].reduce((a2, w) => a2 + w, 0), 4).entries()) look(`t${k}`, `Turnout, ${Math.round((wide.length - 1) * step)} m long`, e, side, from + wide.length * step / 2, 2);
      for (const [k, [, [e, side, s2]]] of big(E.posts, (o) => E.posts.filter((r) => r[0] === o[0] && r[1] === o[1] && Math.abs(r[2] - o[2]) < 30).length, 200).filter((o, i) => i % 66 === 0).slice(0, 3).entries()) look(`p${k}`, 'Marker posts in a bend', e, side, s2, POST_OUT);
    }
    const N = meta.fences && await get(`../game/tracks/${last}/${meta.fences}`), called = { wire: 'Ranch fence', boards: 'Board fence', chain: 'Chain link', gate: 'Gate' }; // the two longest of each kind
    if (N) {
      const road = createRoadSurface(graph), P = {};
      for (const kind of Object.keys(called)) for (const [k, [, e, side, a2, b2, out]] of N.fences.filter((f) => f[0] === kind).sort((u, v) => v[4] - v[3] - u[4] + u[3]).slice(0, 2).entries()) {
        const s = (a2 + b2) / 2, lat = side * (graph.edgeHalfW[e] + out), from = (s2, l, up) => { road.along(e, Math.min(graph.edgeLen[e], Math.max(0, s2)), l, P); const [q] = moved([P], zero.get(last), zero.get(id)); return [q.x, q.y + up, q.z]; };
        views.push({ id: `f${kind}${k}`, name: `${called[kind]}${kind === 'gate' ? '' : `, ${Math.round(b2 - a2)} m long`}`, p: from(s - (s > 14 ? 13 : -13), 0, 1.7), t: from(s, lat * 0.8, 0.7) });
      }
    }
  } catch (e) { console.warn('no views of the road edge:', e); }
  try { // high-voltage lines of the newest version (game/render/power.js): the towers nearest to the road, seen from it, and where the wires cross it
    const last = list.at(-1).id, f = await get(`../game/tracks/${last}/roads.json`), W = f && f.power && await get(`../game/tracks/${last}/${f.power}`), here = (x, y, z) => { const [q] = moved([{ x, y, z }], zero.get(last), zero.get(id)); return [q.x, q.y, q.z]; };
    if (W) {
      const T = W.towers.map(([x, z, foot, top, deg]) => { const [a, , b] = here(x, 0, z), d = (r) => Math.hypot(r.x - a, r.z - b), r = mine.reduce((m, q) => (d(q) < d(m) ? q : m)); return { x: a, z: b, foot, top, deg, d: d(r), r }; }).sort((a, b) => a.d - b.d), seen = [];
      for (const t of T) {
        if (seen.length === 4 || t.d > 700) break; if (seen.some((o) => Math.hypot(o.x - t.x, o.z - t.z) < 100)) continue; seen.push(t);
        const high = t.top - t.foot, to = (q) => Math.hypot(t.x - q.x, t.z - q.z); let r = t.r, best = Infinity; // seen from where the road runs towards it, far enough away to see all of it
        for (let i = 0; i + 3 < mine.length; i++) { const q = mine[i], n = mine[i + 3], d = to(q), l = Math.hypot(n.x - q.x, n.z - q.z) || 1; if (d < high * 1.6 || d > high * 12) continue; const turn = Math.acos(Math.min(1, Math.abs((n.x - q.x) * (t.x - q.x) + (n.z - q.z) * (t.z - q.z)) / l / d)), c = turn + d / high * 0.05; if (c < best) { best = c; r = q; } }
        views.push({ id: `l${seen.length - 1}`, name: `Tower ${Math.round(t.top - t.foot)} m high, ${Math.round(t.d)} m from the road`, p: [r.x, r.y + 2.2, r.z], t: [t.x, t.foot + (t.top - t.foot) * 0.6, t.z] });
      }
      for (const [k, t] of seen.slice(0, 3).entries()) { const a = (t.deg + 68) * Math.PI / 180; views.push({ id: `h${k}`, name: `Tower ${k + 1}: where its wires hang`, p: [t.x + Math.cos(a) * 24, t.top + 1, t.z + Math.sin(a) * 24], t: [t.x, t.top - 2.5, t.z] }); }
      const over = strands(W).flatMap((s) => s.map((p) => here(...p))).map((p) => { const i = spot({ x: p[0], z: p[2] }); return [Math.hypot(mine[i].x - p[0], mine[i].z - p[2]), i, p]; }).sort((a, b) => a[0] - b[0])[0];
      if (over && over[0] < 15) { const a = mine[Math.max(0, over[1] - 22)]; views.push({ id: 'x0', name: `${Math.round(mine[over[1]].s)} m: wires over the road`, p: [a.x, a.y + 2.2, a.z], t: [over[2][0], (over[2][1] + a.y) / 2 + 4, over[2][2]] }); }
    }
  } catch (e) { console.warn('no views of the power lines:', e); }
  try { // the same buildings in both versions: they are looked up in the newest one
    const last = list.at(-1).id, m = await get(`../game/tracks/${last}/laser.json`);
    if (m && m.city) {
      const laser = parse(await fetcher((f) => fetch(new URL(`../game/tracks/${last}/${f}`, import.meta.url)).then((r) => r.arrayBuffer()))(m.city.file, m.city.bytes));
      for (const [k, b] of moved(landmarks(laser), zero.get(last), zero.get(id)).entries()) { // seen from the side of the road, a little from above, low in the picture so that the panels leave it free
        const r = mine[spot(b)], d = Math.hypot(r.x - b.x, r.z - b.z) || 1, far = b.wide * 2 + 30; views.push({ id: `b${k}`, name: `Building ${Math.round(b.wide)} m wide, ${Math.round(b.high)} m high`, p: [b.x + (r.x - b.x) / d * far, b.foot + b.high + 8, b.z + (r.z - b.z) / d * far], t: [b.x, b.foot + b.high * 1.1, b.z] });
      }
    }
  } catch (e) { console.warn('no views of buildings:', e); }
  views.unshift({ id: 'top', name: 'At the top', ...see(0) });

  /// Slope above, camber in the bends below. A tap goes there.
  function chart() {
    const W = 600, H = 300, c = el('canvas', { width: W, height: H }), g = c.getContext('2d'), end = Math.max(PA.at(-1).s, PB.at(-1).s), X = (s) => s / end * W, two = [[-14, 10, 0, 140], [-22, 18, 160, 140]];
    c.style.cssText = 'width:100%;display:block;cursor:pointer;margin:6px 0'; c.setAttribute('role', 'img'); c.setAttribute('aria-label', 'Slope and camber along the road, both versions');
    const Y = ([lo, hi, top, h], v) => top + h - (Math.min(hi, Math.max(lo, v)) - lo) / (hi - lo) * h; g.font = '600 17px system-ui';
    for (const [k, r] of two.entries()) {
      g.fillStyle = 'rgba(255,90,90,.16)'; if (k) g.fillRect(0, Y(r, 0), W, r[2] + r[3] - Y(r, 0)); else g.fillRect(0, r[2], W, Y(r, 0) - r[2]);
      g.fillStyle = 'rgba(255,255,255,.55)'; g.fillRect(0, Y(r, 0), W, 1); g.fillStyle = '#fff'; g.fillText(k ? 'leans away from the bend' : 'uphill', 6, k ? r[2] + r[3] - 6 : r[2] + 18); g.fillText(k ? 'camber into the bend' : 'downhill', 6, k ? r[2] + 16 : r[2] + r[3] - 6);
    }
    for (const [P, col] of [[PA, COLORS.A], [PB, COLORS.B]].slice(list.length === 1 ? 1 : 0)) for (const [k, r] of two.entries()) {
      g.strokeStyle = col; g.lineWidth = 2.5; g.beginPath(); let on = false; for (const p of P) { const v = k ? lean(p) : p.slope; if (v === null) { on = false; continue; } if (on) g.lineTo(X(p.s), Y(r, v)); else g.moveTo(X(p.s), Y(r, v)); on = true; } g.stroke();
    }
    c.onclick = (e) => { const b = c.getBoundingClientRect(), v = see(Math.min(mine.length - 1, Math.round((e.clientX - b.left) / b.width * end / STEP))); host.fly(v.p, v.t, 1000); };
    return c;
  }
  const row = (k, P) => { const n = sums(P), t = el('tr', {}, ...[list.find((v) => v.id === sides[k]).name, `${n.up} m`, `${n.wrong} of ${n.bends} m`, n.worst ? `${say(-n.worst)} %` : 'none'].map((s) => el('td', { textContent: s }))); t.firstChild.style.color = COLORS[k]; return t; };
  const api = {
    title: 'Road playground', intro: list.length === 1 ? 'Tap the chart to go to a place on the road.' : 'The same road, built two ways. Flip between them, or tap the chart to go to a place.', param: 'track', list, start: { ...sides }, both: false, views,
    use() {}, id: (k) => sides[k], set() {}, values: () => ({}),
    show(m) { // another road is another ground: the page starts again, with the camera as high over that road as it was over this one
      const to = sides[m]; if (!to || to === id) return; const c = host.camera.position, t = host.controls.target, near = (P, p) => P.reduce((n, r) => { const d = (r.x - p.x) ** 2 + (r.z - p.z) ** 2; return d < n[0] ? [d, r.y] : n; }, [Infinity, 0])[1];
      const up = (p) => near(roads.get(to), p) - near(mine, p), there = (p) => { const [q] = moved([p], zero.get(id), zero.get(to)); return [q.x, p.y + up(p), q.z]; }; api.restart({ track: to, ...(c.distanceTo(t) > .1 ? { cam: [...there(c), ...there(t)].map((v) => v.toFixed(1)).join() } : {}) });
    },
    extra(box) {
      const roads_ = Object.entries(named); if (roads_.length > 1) box.append(el('h3', { textContent: 'Road' }), ...roads_.map(([k, l]) => el('button', { type: 'button', textContent: k.split('-').map((w) => w[0].toUpperCase() + w.slice(1)).join(' '), disabled: l === family, onclick: () => api.restart({ track: l.at(-1).id, side: 'B', a: null, b: null, cam: null }) })));
      const head = el('tr', {}, ...['', 'Uphill', 'Bends leaning away', 'Worst'].map((s) => el('td', { textContent: s })));
      const ride = el('button', { type: 'button', textContent: 'Ride this one', onclick: () => host.ride(id) }); box.append(el('h3', { textContent: 'Along the road' }), el('table', {}, head, ...(list.length === 1 ? [] : [row('A', PA)]), row('B', PB)), chart(), ride, ...rides.map((r) => el('button', { type: 'button', textContent: `Watch: ${r.name}`, title: r.road === host.ground ? '' : 'Ridden on another build of this road', onclick: () => go(rideAddress(r)) }))); if (host.extra) host.extra(box);
    },
  };
  return api;
}
