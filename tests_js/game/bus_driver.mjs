/* A scripted bus driver for tests: shortest way over the streets to the next stop, slower for corners, stops on it. Test code, so Math is fine. */
export function driver(graph) {
  let goal = '', path = [], at = 0, stuck = 0, back = 0, lost = 0;
  const P = (e) => { const o = []; for (let i = graph.polyOff[e]; i < graph.polyOff[e + 1]; i++) o.push([graph.px[i], graph.pz[i]]); return o; };
  function nearestNode(x, z) { let b = 0, bd = 1e18; for (let n = 0; n < graph.nNodes; n++) { const d = (graph.nodeX[n] - x) ** 2 + (graph.nodeZ[n] - z) ** 2; if (d < bd && graph.nodeOff[n + 1] > graph.nodeOff[n]) { bd = d; b = n; } } return b; }
  function plan(x, z, tx, tz) {
    const a = nearestNode(x, z), b = nearestNode(tx, tz), dist = new Map([[a, 0]]), from = new Map(), open = [[0, a]];
    while (open.length) {
      let k = 0; for (let i = 1; i < open.length; i++) if (open[i][0] < open[k][0]) k = i;
      const [, n] = open.splice(k, 1)[0]; if (n === b) break;
      for (let i = graph.nodeOff[n]; i < graph.nodeOff[n + 1]; i++) {
        const e = graph.nodeEdge[i]; if (graph.edgeFlags[e] & 4) continue;
        const m = graph.edgeA[e] === n ? graph.edgeB[e] : graph.edgeA[e], rise = Math.abs(graph.nodeY[m] - graph.nodeY[n]) / graph.edgeLen[e];
        const d = dist.get(n) + graph.edgeLen[e] * (rise > 0.16 ? 4 : 1); if (d < (dist.get(m) ?? 1e18)) { dist.set(m, d); from.set(m, [n, e]); open.push([d + Math.hypot(graph.nodeX[m] - graph.nodeX[b], graph.nodeZ[m] - graph.nodeZ[b]), m]); }
      }
    }
    const legs = []; for (let n = b; from.has(n); n = from.get(n)[0]) { const [prev, e] = from.get(n), p = P(e); legs.unshift(graph.edgeA[e] === prev ? p : p.reverse()); }
    const pts = [[x, z], ...legs.flat(), [tx, tz]], out = [pts[0]];
    for (let k = 1; k < pts.length; k++) { const [ax, az] = pts[k - 1], [bx, bz] = pts[k], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 3)); for (let j = 1; j <= n; j++) out.push([ax + (bx - ax) * j / n, az + (bz - az) * j / n]); }
    return out;
  }
  return (g) => {
    const s = g.mode.body.s, mk = g.mode.gates;
    if (!mk || !mk.n) return { steer: 0, thr: 0, btn: 0 };
    const tx = mk.x[0], tz = mk.z[0], key = tx.toFixed(1) + ',' + tz.toFixed(1);
    if (key !== goal || ++lost > 600) { goal = key; path = plan(s.x, s.z, tx, tz); at = 0; lost = 0; }
    for (let i = at; i < Math.min(path.length, at + 40); i++) if (Math.hypot(path[i][0] - s.x, path[i][1] - s.z) < Math.hypot(path[at][0] - s.x, path[at][1] - s.z)) at = i;
    let ahead = 7 + s.speed * 0.8, i = at, aim = path[at];
    while (i < path.length - 1) { const L = Math.hypot(path[i + 1][0] - path[i][0], path[i + 1][1] - path[i][1]); if (ahead <= L) { const t = ahead / (L || 1); aim = [path[i][0] + (path[i + 1][0] - path[i][0]) * t, path[i][1] + (path[i + 1][1] - path[i][1]) * t]; break; } ahead -= L; i++; aim = path[i]; }
    let d = Math.atan2(aim[1] - s.z, aim[0] - s.x) - s.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
    let turn = 0; const head = (k) => Math.atan2(path[Math.min(path.length - 1, k + 1)][1] - path[Math.min(path.length - 2, k)][1], path[Math.min(path.length - 1, k + 1)][0] - path[Math.min(path.length - 2, k)][0]);
    for (let k = at + 2; k < Math.min(path.length - 2, at + 9); k++) turn = Math.max(turn, Math.abs(Math.atan2(Math.sin(head(k) - head(at)), Math.cos(head(k) - head(at)))));
    const goalD = Math.hypot(tx - s.x, tz - s.z), want = goalD < 7 ? 0 : Math.min(Math.abs(d) > 0.5 || turn > 0.8 ? 4.5 : Math.abs(d) > 0.2 || turn > 0.3 ? 8 : 13, 2 + goalD * 0.28);
    if (back === 0 && Math.abs(d) > 1.7 && s.speed < 3) back = 70;
    if (back > 0) { back--; return { steer: d > 0 ? -127 : 127, thr: -127, btn: 0 }; }
    stuck = want > 1 && s.speed < 0.7 ? stuck + 1 : 0; if (stuck > 90) { stuck = 0; back = 100; goal = ''; }
    return { steer: Math.max(-127, Math.min(127, Math.round(d * 220))), thr: s.speed > want + 0.5 ? (s.speed > 0.8 ? -127 : 0) : want === 0 ? (s.speed > 0.6 ? -127 : 0) : 127, btn: 0 };
  };
}
