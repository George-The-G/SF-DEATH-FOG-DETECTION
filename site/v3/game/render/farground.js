/* The ground of a level far from the camera: one mesh for the whole level, with small triangles where the land bends and large ones where it is even, so that ridges and gullies keep their
   height. (An even grid of 60 m cut them off by 7 m on average and up to 45, and what stands on them hung in the air.) Right triangles halved again and again, as in "RTIN" (Evans, 1997): two that
   meet always share their corners, so there are no cracks. Built when the level loads, from the heights the game has anyway. No DOM, no three.js. */

export const OFF = 2, OFF_ROAD = .4; // m the mesh may be off at a point of the grid, and within ROAD of a street, which it must not cover
export const BAND = 140;             // m, over which the fine ground around the camera turns into this one
/// How far something that stands on the ground moves with it, for a vertex shader: low = the far ground here minus the real one (drawn space), uRing = the square that has fine ground.
export const SEAT = `uniform vec4 uRing;
float seat(vec2 p, float low) { vec2 rim = min(p - uRing.xy, uRing.zw - p); return low * (1. - smoothstep(0., ${BAND.toFixed(1)}, min(rim.x, rim.y))); }
`;
/// Makes a material stand on whatever ground is drawn. Its mesh needs aStand: [how much lower the far ground is here (world.farGround.low), how much deeper what lies under 0 of an instance goes], drawn metres.
export function standing(mat, ground) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uRing = ground.ring;
    sh.vertexShader = `${SEAT}attribute vec2 aStand;\n${sh.vertexShader}`.replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
      if (position.y < 0.) transformed.y -= aStand.y; transformed.y += seat(instanceMatrix[3].xz, aStand.x);
      #else
      transformed.y += seat(position.xz, aStand.x);
      #endif`);
  };
  return mat;
}
/// The lowest ground that is drawn at a place, near or far: how deep a foot has to go. at: the ground of the level, far: what farGround() gave. True metres, NaN off the level.
export const footOf = (at, far) => (x, z) => { const y = at(x, z), f = far.height(x, z); return y < f ? y : Number.isFinite(y) ? f : NaN; };
const ROAD = 15, MOST = 1025;        // m; points along one side of the grid at most, or the step doubles

/** The mesh over a terrain grid t ({ x0, z0, cell, nx, nz }) with heights at(x, z). graph: the streets. Its last points lie exactly on the grid's edge.
    { position (true metres), index, step, height(x, z), surface(x, z, out): out[0..2] = the three corners it lies between, out[3..5] = how much of each } */
export function farGround(t, at, { graph = null, off = OFF, offRoad = OFF_ROAD } = {}) {
  const w = (t.nx - 1) * t.cell, d = (t.nz - 1) * t.cell; let step = t.cell; while (Math.max(w, d) / step + 1 > MOST) step *= 2;
  const ex = Math.ceil(w / step), ez = Math.ceil(d / step), xAt = (i) => Math.min(t.x0 + i * step, t.x0 + w), zAt = (j) => Math.min(t.z0 + j * step, t.z0 + d);
  let N = 2; while (N < Math.max(ex, ez)) N *= 2; const M = N + 1; // the square that is halved; what lies beyond ex and ez is left out
  const H = new Float32Array(M * M), E = new Float32Array(M * M), strict = new Uint8Array(M * M);
  for (let j = 0; j <= ez; j++) for (let i = 0; i <= ex; i++) H[j * M + i] = at(xAt(i), zAt(j));
  if (graph) { // points beside a street
    const r = Math.ceil(ROAD / step);
    for (let e = 0; e < graph.nEdges; e++) for (let p = graph.polyOff[e]; p < graph.polyOff[e + 1] - 1; p++) {
      const n = Math.max(1, Math.ceil(Math.hypot(graph.px[p + 1] - graph.px[p], graph.pz[p + 1] - graph.pz[p]) / step));
      for (let q = 0; q <= n; q++) {
        const ci = Math.round((graph.px[p] + (graph.px[p + 1] - graph.px[p]) * q / n - t.x0) / step), cj = Math.round((graph.pz[p] + (graph.pz[p + 1] - graph.pz[p]) * q / n - t.z0) / step);
        for (let j = Math.max(0, cj - r); j <= Math.min(ez, cj + r); j++) for (let i = Math.max(0, ci - r); i <= Math.min(ex, ci + r); i++) strict[j * M + i] = 1;
      }
    }
  }
  /* E: how far off the mesh is, as a share of what it may be, if the two triangles whose long side has this point in its middle are not halved there. From the smallest up, each at least as much as the ones inside it. */
  const cross = (c, s, b) => c - s < b && b < c + s, own = (k, a, b) => Math.abs(H[k] - (H[a] + H[b]) / 2) / (strict[k] ? offRoad : off);
  for (let s = 1; s < N; s *= 2) {
    const h = s >> 1;
    for (let j = 0; j <= N; j += s) for (let i = (j / s) & 1 ? 0 : s; i <= N; i += 2 * s) { // the long side runs along x or z
      const k = j * M + i, alongX = !((j / s) & 1); let e = i <= ex && j <= ez ? own(k, alongX ? k - s : k - s * M, alongX ? k + s : k + s * M) : 0;
      if ((alongX ? cross(i, s, ex) : i !== ex && cross(i, s, ex)) || (alongX ? j !== ez && cross(j, s, ez) : cross(j, s, ez))) e = Infinity; // it reaches over the edge of the land
      if (h) for (const [a, b] of [[-h, -h], [h, -h], [-h, h], [h, h]]) if (i + a >= 0 && i + a <= N && j + b >= 0 && j + b <= N) e = Math.max(e, E[(j + b) * M + i + a]);
      E[k] = e;
    }
    for (let j = s; j < N; j += 2 * s) for (let i = s; i < N; i += 2 * s) { // the long side runs across a square
      const k = j * M + i, down = (((i - s) + (j - s)) / (2 * s)) & 1 ? -1 : 1; let e = i <= ex && j <= ez ? own(k, k - s * M - s * down, k + s * M + s * down) : 0;
      if (cross(i, s, ex) || cross(j, s, ez)) e = Infinity;
      E[k] = Math.max(e, E[k - s], E[k + s], E[k - s * M], E[k + s * M]);
    }
  }
  const halve = new Uint8Array(M * M); for (let k = 0; k < E.length; k++) halve[k] = E[k] > 1 ? 1 : 0;

  const id = new Int32Array(M * M).fill(-1), pos = [], index = [];
  const point = (i, j) => { const k = j * M + i; if (id[k] < 0) { id[k] = pos.length / 3; pos.push(xAt(i), H[k], zAt(j)); } return id[k]; };
  function part(ai, aj, bi, bj, ci, cj) { // a, b: the ends of the long side, c: the corner across from it
    const mi = (ai + bi) >> 1, mj = (aj + bj) >> 1;
    if (Math.min(ai, bi, ci) >= ex || Math.min(aj, bj, cj) >= ez) return;
    if (Math.abs(ai - ci) + Math.abs(aj - cj) > 1 && halve[mj * M + mi]) { part(ci, cj, ai, aj, mi, mj); part(bi, bj, ci, cj, mi, mj); } else index.push(point(ai, aj), point(bi, bj), point(ci, cj));
  }
  part(0, 0, N, N, N, 0); part(N, N, 0, 0, 0, N);

  const along = (v, size, n) => { const last = (n - 1) * step; return v <= last ? v / step : n - 1 + (v - last) / (size - last); }; // the last cell may be narrower
  const clamp = (v, hi) => (v < 0 ? 0 : v > hi ? hi : v);
  /// The triangle over a place: its corners in out[0..2], how much of each in out[3..5]. Beyond the mesh: the nearest place on its edge.
  function surface(x, z, out) {
    const u = clamp(along(x - t.x0, w, ex), ex - 1e-6), v = clamp(along(z - t.z0, d, ez), ez - 1e-6); let ai = 0, aj = 0, bi = N, bj = N, ci = N, cj = 0; if (v > u) { ai = aj = N; bi = bj = 0; ci = 0; cj = N; }
    for (;;) {
      const mi = (ai + bi) >> 1, mj = (aj + bj) >> 1; if (Math.abs(ai - ci) + Math.abs(aj - cj) <= 1 || !halve[mj * M + mi]) break;
      const inA = (u - mi) * (ai - bi) + (v - mj) * (aj - bj) > 0; // on a's side of the line from the middle to c
      if (inA) { const i = ai, j = aj; ai = ci; aj = cj; bi = i; bj = j; } else { ai = bi; aj = bj; bi = ci; bj = cj; } ci = mi; cj = mj;
    }
    const D = (ai - ci) * (bj - cj) - (bi - ci) * (aj - cj); out[3] = ((u - ci) * (bj - cj) - (bi - ci) * (v - cj)) / D; out[4] = ((ai - ci) * (v - cj) - (u - ci) * (aj - cj)) / D; out[5] = 1 - out[3] - out[4];
    out[0] = id[aj * M + ai]; out[1] = id[bj * M + bi]; out[2] = id[cj * M + ci]; return out;
  }
  if (graph) for (let pass = 0; pass < 4; pass++) for (let e = 0, o = new Float32Array(6); e < graph.nEdges; e++) for (let p = graph.polyOff[e]; p < graph.polyOff[e + 1]; p++) { // a street in a cut narrower than a triangle: press the corners down
    const x = graph.px[p], z = graph.pz[p]; if (x < t.x0 || z < t.z0 || x > t.x0 + w || z > t.z0 + d) continue; surface(x, z, o);
    const over = o[3] * pos[o[0] * 3 + 1] + o[4] * pos[o[1] * 3 + 1] + o[5] * pos[o[2] * 3 + 1] - graph.py[p]; if (over > 0) for (let q = 0; q < 3; q++) pos[o[q] * 3 + 1] -= over * o[3 + q] / (o[3] * o[3] + o[4] * o[4] + o[5] * o[5]);
  }
  const position = Float32Array.from(pos), h = new Float32Array(6);
  return { position, index: Uint32Array.from(index), step, surface, /** true metres */ height(x, z) { surface(x, z, h); return h[3] * position[h[0] * 3 + 1] + h[4] * position[h[1] * 3 + 1] + h[5] * position[h[2] * 3 + 1]; } };
}
