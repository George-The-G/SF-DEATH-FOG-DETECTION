/* SPIKE, not for release. Leaves out the buildings that other buildings and hills hide from the camera, and the ones beside and behind the view.
   The idea (a skyline kept for many directions, in shells of distance) is from asadbekdev/ride-around-sf, src/core/unseen.ts (MIT, (c) 2026 Asadbek Noyibjonov); written anew here for boxes in instanced meshes.
   For RAYS directions it knows how steeply one has to look up to see over the walls that end within each SHELL of distance. A group of buildings that starts beyond a shell and whose top stays below that line is hidden.
   Every estimate errs towards drawing: a wall counts with its farthest corner, a group with its nearest edge, highest top and all the directions it covers.
     const H = createHider({ squares, solidTop, EX, heightAt });  H.add(mesh, list);  H.look(camera) -> true when something changed  */
const NOW = performance.now.bind(performance); // the benchmark stops the page's own clock
const RAYS = 2048, TAU = Math.PI * 2, PER = RAYS / TAU, SHELL = [40, 90, 180, 320], N = SHELL.length, REACH = SHELL[N - 1], OPEN = -9;
const HILL = [250, 450, 800, 1400, 2400, 4000, 7000], HR = RAYS / 4, SLACK = 4 /* m, stretched: hills count so much lower */;

export function createHider({ squares, topOf, COLS, EX, heightAt, cell = 62.5, turn = true, hide = true }) {
  const near = [], stats = { ms: 0, sky: 0, groups: 0, hidden: 0, aside: 0, uploads: 0, bytes: 0 }, meshes = [];
  // occluders: one box a part, in a grid
  const G = 160, grid = new Map(), key = (a, b) => a * 100003 + b;
  for (const q of squares) for (let k = 0, P = q.parts; k < P.length; k += COLS) {
    const top = topOf(P, k); if (top < 3.5 || P[k + 3] * P[k + 4] < 12) continue; const c = Math.cos(P[k + 2]), s = Math.sin(P[k + 2]), w = P[k + 3] / 2, d = P[k + 4] / 2, x = P[k], z = P[k + 1], y = (q.foot[P[k + 8]] + top) * EX;
    const o = { x, z, r: Math.hypot(w, d), y, p: [[w, d], [w, -d], [-w, -d], [-w, d]].flatMap(([u, v]) => [x + u * c + v * s, z - u * s + v * c]) }; // rotation.y = angle, as three.js turns
    const g = key(Math.floor(x / G), Math.floor(z / G)); let l = grid.get(g); if (!l) grid.set(g, l = []); l.push(o);
  }
  const low = SHELL.map(() => new Float32Array(RAYS)), hill = HILL.map(() => new Float32Array(HR)); let px = 1e9, py = 0, pz = 0, pa = 9, hx = 1e9, hy = 0, hz = 0, boxesN = 0;

  function skyline(x, y, z) {
    for (const o of low) o.fill(OPEN); boxesN = 0;
    for (let a = Math.floor((x - REACH) / G); a <= Math.floor((x + REACH) / G); a++) for (let b = Math.floor((z - REACH) / G); b <= Math.floor((z + REACH) / G); b++) for (const o of grid.get(key(a, b)) || []) {
      const mx = o.x - x, mz = o.z - z, dm = Math.hypot(mx, mz); if (dm > REACH || dm < o.r + 1) continue; const p = o.p; let far = 0; boxesN++;
      for (let i = 0; i < 8; i += 2) far = Math.max(far, Math.hypot(p[i] - x, p[i + 1] - z)); if (far > REACH) continue;
      const up = o.y - y, t = up > 0 ? up / far : up / Math.max(1, dm - o.r), m = Math.atan2(mx, -mz); let lo = 0, hi = 0; // the box as a whole: directions from its first to its last corner
      for (let i = 0; i < 8; i += 2) { const cx = p[i] - x, cz = p[i + 1] - z, v = Math.atan2(-(mz * cx - mx * cz), mx * cx + mz * cz); if (v < lo) lo = v; if (v > hi) hi = v; }
      let s = 0; while (far > SHELL[s]) s++; const L = low[s]; for (let k = Math.ceil((m + lo) * PER), e = Math.floor((m + hi) * PER); k <= e; k++) { const q = k & (RAYS - 1); if (L[q] < t) L[q] = t; }
    }
    for (let s = 1; s < N; s++) for (let k = 0; k < RAYS; k++) if (low[s - 1][k] > low[s][k]) low[s][k] = low[s - 1][k];
  }
  function ridges(x, y, z) {
    for (let k = 0; k < HR; k++) { const a = k / HR * TAU, dx = Math.sin(a), dz = -Math.cos(a); let top = OPEN, d = 40; for (let b = 0; b < HILL.length; b++) { for (; d < HILL[b]; d = d * 1.07 + 4) { const t = (heightAt(x + dx * d, z + dz * d) - SLACK - y) / d; if (t > top) top = t; } hill[b][k] = top; } }
  }
  /** Is what stands in this box (scene metres) out of sight? */
  function behind(x0, z0, x1, z1, top) {
    const dx = Math.max(x0 - px, 0, px - x1), dz = Math.max(z0 - pz, 0, pz - z1), d = Math.hypot(dx, dz); if (d <= SHELL[0]) return false;
    let s = 0; while (s < N - 1 && d > SHELL[s + 1]) s++; let h = -1; while (h < HILL.length - 1 && d > HILL[h + 1] + 5) h++;
    const up = top - py, t = up > 0 ? up / d : up / Math.hypot(Math.max(px - x0, x1 - px), Math.max(pz - z0, z1 - pz)), L = low[s], H = h < 0 ? null : hill[h], cx = (x0 + x1) / 2 - px, cz = (z0 + z1) / 2 - pz; let lo = 0, hi = 0;
    for (let i = 0; i < 4; i++) { const x = (i & 1 ? x1 : x0) - px, z = (i & 2 ? z1 : z0) - pz, v = Math.atan2(cx * z - cz * x, cx * x + cz * z); if (v < lo) lo = v; if (v > hi) hi = v; }
    const m = Math.atan2(cx, -cz); for (let k = Math.floor((m + lo) * PER) - 1, e = Math.ceil((m + hi) * PER) + 1; k <= e; k++) if (L[k & (RAYS - 1)] <= t) { const q = k >> 2; if (!H || H[q & (HR - 1)] <= t || H[(q + 1) & (HR - 1)] <= t) return false; } return true;
  }

  let turnNo = 0; const grow = (o, g) => { o.x0 = Math.min(o.x0, g.x0); o.x1 = Math.max(o.x1, g.x1); o.z0 = Math.min(o.z0, g.z0); o.z1 = Math.max(o.z1, g.z1); o.top = Math.max(o.top, g.top); o.bot = Math.min(o.bot, g.bot); }, empty = () => ({ x0: 1e9, x1: -1e9, z0: 1e9, z1: -1e9, top: -1e9, bot: 1e9 });
  const unite = (list) => { const by = new Map(), all = empty(); for (const m of list) for (const g of m.userData.hide.groups) { let c = by.get(g.key); if (!c) by.set(g.key, c = empty()); grow(c, g); grow(all, g); } return { by, all, at: -1 }; };
  return {
    stats, set(o) { if ('turn' in o) turn = o.turn; if ('hide' in o) hide = o.hide; px = 1e9; hx = 1e9; }, get boxes() { return boxesN; },
    /** list: [x, y, z, angle, w, h, d, ..] in metres; topY(i): the highest point over the foot. Sorts the instances into groups and keeps a full copy. */
    add(m, list, high) {
      const by = new Map(); list.forEach((p, i) => { const a = Math.floor(p[0] / cell), b = Math.floor(p[2] / cell), g = key(a, b); let c = by.get(g); if (!c) by.set(g, c = { x0: 1e9, x1: -1e9, z0: 1e9, z1: -1e9, top: -1e9, bot: 1e9, ids: [], key: g }); const r = Math.hypot(p[4], p[6]) / 2; c.x0 = Math.min(c.x0, p[0] - r); c.x1 = Math.max(c.x1, p[0] + r); c.z0 = Math.min(c.z0, p[2] - r); c.z1 = Math.max(c.z1, p[2] + r); c.top = Math.max(c.top, (p[1] + p[5] * high) * EX); c.bot = Math.min(c.bot, p[1] * EX - 6); c.ids.push(i); });
      const at = []; for (const n of ['aHome', 'aCap']) if (m.geometry.attributes[n]) at.push(m.geometry.attributes[n]); at.push(m.instanceMatrix, m.instanceColor);
      m.userData.hide = { full: m.count, groups: [...by.values()], src: at.map((a) => a.array.slice()), at, was: null };
    },
    look(camera, tiles) {
      if (!turn && !hide) { if (tiles.every((tl) => tl.near.every((m) => m.userData.hide.n === m.userData.hide.full))) return false; } const c = camera.position, t0 = NOW(); camera.updateMatrixWorld(); const e = camera.matrixWorld.elements, moved = Math.abs(c.x - px) + Math.abs(c.z - pz) + Math.abs(c.y - py) > .05; let changed = false;
      if (moved) { px = c.x; py = c.y; pz = c.z; if (hide) { if (Math.hypot(c.x - hx, c.z - hz) > 4 || Math.abs(c.y - hy) > 1) { hx = c.x; hy = c.y; hz = c.z; ridges(hx, hy, hz); } skyline(px, py, pz); } } stats.sky = NOW() - t0;
      // the four sides of the view, as planes through the eye, a little wider than it is
      const T = Math.tan(camera.fov * Math.PI / 360) * 1.06 + .02, A = T * camera.aspect + .02, ax = (i) => [e[i * 4], e[i * 4 + 1], e[i * 4 + 2]], R = ax(0), U = ax(1), B = ax(2), pl = [[1, A, R], [-1, A, R], [1, T, U], [-1, T, U]].map(([s, k, v]) => [0, 1, 2].map((i) => s * v[i] - k * B[i]));
      const aside = (g) => { for (const n of pl) if ((n[0] > 0 ? g.x1 - px : g.x0 - px) * n[0] + (n[1] > 0 ? g.top - py : g.bot - py) * n[1] + (n[2] > 0 ? g.z1 - pz : g.z0 - pz) * n[2] < 0) return true; return false; };
      const judge = (C) => { const o = C.all; stats.groups++; const none = (g) => { if (turn && aside(g)) { stats.aside++; return true; } if (hide && behind(g.x0, g.z0, g.x1, g.z1, g.top)) { stats.hidden++; return true; } return false; }, dead = none(o); for (const g of C.by.values()) { if (dead) { g.seen = false; continue; } stats.groups++; g.seen = !none(g); } }; turnNo++;
      stats.groups = stats.hidden = stats.aside = stats.uploads = stats.bytes = 0;
      for (const tl of tiles) { if (tl.isCut) continue; const far = tl.isFar;
        for (let mi = 0; mi < tl.near.length; mi++) { const m = tl.near[mi], h = m.userData.hide; if (!h) continue; let sig = 0, n = 0; const show = [];
          const cells = tl.near === tl.plain ? tl.cp ||= unite(tl.near) : tl.near.cells ||= unite(tl.near); if (cells.at !== turnNo) { cells.at = turnNo; judge(cells); }
          for (let gi = 0; gi < h.groups.length; gi++) { const g = h.groups[gi]; if (!cells.by.get(g.key).seen) continue; show.push(gi); sig = (Math.imul(sig, 31) + gi + 1) | 0; n += g.ids.length; }
          if (h.was === sig && h.n === n) continue; h.was = sig; h.n = n; changed = true; m.count = n; if (tl.near === tl.plain && tl.far[mi]) tl.far[mi].count = n; if (!n) continue; let o = 0;
          for (const gi of show) for (const i of h.groups[gi].ids) { for (let a = 0; a < h.at.length; a++) { const S = h.at[a].itemSize, D = h.at[a].array, Q = h.src[a]; for (let k = 0; k < S; k++) D[o * S + k] = Q[i * S + k]; } o++; }
          for (const a of h.at) { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; stats.bytes += n * a.itemSize * 4; } stats.uploads++;
        } }
      stats.ms = NOW() - t0; return changed;
    },
  };
}
