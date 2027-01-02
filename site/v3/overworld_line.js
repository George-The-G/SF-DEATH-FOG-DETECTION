/* A road as a line of the same width near and far, over ground in 3D (overworld_flyover.js, overworld_relief.js). Three layers: where a hill hides it a thin faint one, each pixel painted once (the pieces of a line overlap, which showed as a row of discs); then a dark rim and the line itself, both hiding what is
   behind them, so that where two parts cross one sees which is nearer. `nearer` is the share of the way to the camera that a layer counts as nearer than it is,
   or the ground would bite into the line, and the rim of one piece into the next. */
import * as THREE from 'three';
import { Line2 } from 'three/addons/lines/Line2.js';
import { LineGeometry } from 'three/addons/lines/LineGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';

/** points: [[x, y, z], ..]; wide: px; strong: how solid, 0 to 1; once(): a number of its own, 1 to 255, for each layer in the stencil. -> the layers, lowest first. Their materials need the `resolution` of the picture. */
export function roadLine(points, color, wide, strong, once) {
  const g = new LineGeometry(); g.setPositions(points.flat());
  return [[color, wide * 0.5, 0.3 * strong, false, 0], ['#06131f', wide + 2.5, 0.8 * strong, true, 0.002], [color, wide, strong, true, 0.03]].map(([ink, width, opacity, seen, nearer]) => {
    const m = new LineMaterial({ color: ink, linewidth: width, transparent: true, opacity, depthTest: seen, depthWrite: seen }), l = new Line2(g, m);
    Object.assign(m, { stencilWrite: true, stencilRef: once(), stencilFunc: THREE.NotEqualStencilFunc, stencilZPass: THREE.ReplaceStencilOp, onBeforeCompile: (q) => { q.vertexShader = q.vertexShader.replace('#include <logdepthbuf_vertex>', `gl_Position.z += projectionMatrix[3][2] * ${(1 / (1 - nearer) - 1).toFixed(5)};\n#include <logdepthbuf_vertex>`); }, customProgramCacheKey: () => `nearer${nearer}` }); l.frustumCulled = false; if (!seen) l.userData.faint = opacity; return l;
  });
}
