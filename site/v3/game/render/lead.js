/* Draws the way down a run (open/lead.js): one line lying on the street ahead of the rider, which breaks into arrow heads before a corner, and arrow heads
   standing across the street that would be the wrong one. In the run's own colour, like its line on the map. Render only. */
import { sample } from './sample.js';
import { drawY, VIEW_EX, ENTITY_SCALE } from './scale.js';

const NEAR = 3, SECS = 6, LEAST = 70, MOST = 170;    // the line starts this far ahead of the rider (m) and reaches this many seconds on, within these limits (m)
const THIN = 0.22, WIDE = 0.95, BEFORE = 45, PAST = 6; // half width of the line, and of the arrow heads from BEFORE a corner to PAST it (m)
const HEADS = 5, GAP = 2.1, SEEN = 8, SEEN_LEAST = 90; // arrow heads across a wrong street, how far apart (m), and from how many seconds or metres off they show

const VERT = `
  attribute vec2 aOff; attribute vec2 aInfo;   // sideways, unit length; distance along, how near a corner (0..1)
  uniform float uPx; varying float vX, vArc, vHead;
  void main(){
    float w = (projectionMatrix * viewMatrix * vec4(position, 1.)).w, wide = max(mix(${THIN}, ${WIDE}, aInfo.y), uPx * w * mix(2., 3.5, aInfo.y));
    vX = float(gl_VertexID & 1) * 2. - 1.; vArc = aInfo.x; vHead = aInfo.y;
    gl_Position = projectionMatrix * viewMatrix * vec4(position + vec3(aOff.x, 0., aOff.y) * wide, 1.);
    gl_Position.z += projectionMatrix[3].z * (.12 + .004 * w) / max(gl_Position.w, 1.);   // a little toward the eye, so the street never shows through
  }`;
const FRAG = `
  precision highp float;
  uniform vec3 uCol; uniform float uFrom, uTo, uT, uShow; varying float vX, vArc, vHead;
  void main(){
    float x = abs(vX), f = fract((vArc + x * 1.1 - uT * 5.) / 3.4), aa = clamp(fwidth(vArc) / 3.4, .01, .25), head = smoothstep(.0, aa, f) * (1. - smoothstep(.45, .45 + aa, f));
    float a = mix(1., head, smoothstep(.25, .6, vHead)) * smoothstep(uFrom, uFrom + 3., vArc) * (1. - smoothstep(mix(uFrom, uTo, .55), uTo, vArc)) * uShow;
    if (a < .02) discard; gl_FragColor = vec4(mix(uCol, vec3(.03, .06, .11), smoothstep(.62, .85, x)), a * .92);   // a dark edge, to read on wet streets and in bright fog
  }`;

const OVER = VERT.replace('(.12 +', '(35. +'); // seen from above: also over the treetops beside the road, but not over a hill

/* a strip along a way, as wide as VERT makes it */
function ribbon(THREE, way) {
  const { n } = way, P = new Float32Array(n * 6), O = new Float32Array(n * 4), I = new Float32Array(n * 4), idx = new Uint32Array(Math.max(0, n - 1) * 6);
  for (let i = 0; i < n; i++) {
    let near = 0; for (const t of way.turns) { const d = way.s[i] - t.s; near = Math.max(near, d < -BEFORE || d > PAST ? 0 : Math.min(1, (d + BEFORE) / 8, (PAST - d) / 5)); }
    for (let k = 0; k < 2; k++) { const v = i * 2 + k, sd = k * 2 - 1; P.set([way.x[i], drawY(way.y[i]) + 0.05, way.z[i]], v * 3); O.set([-way.tz[i] * sd, way.tx[i] * sd], v * 2); I.set([way.s[i], near], v * 2); }
    if (i) { const v = i * 2; idx.set([v - 2, v - 1, v, v - 1, v + 1, v], (i - 1) * 6); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('aOff', new THREE.BufferAttribute(O, 2)); g.setAttribute('aInfo', new THREE.BufferAttribute(I, 2)); g.setIndex(new THREE.BufferAttribute(idx, 1));
  return g;
}

export function createLeadView({ THREE, scene, camera, pixels = () => 800 }) {
  const uniforms = { uCol: { value: new THREE.Color() }, uFrom: { value: 0 }, uTo: { value: 0 }, uT: { value: 0 }, uShow: { value: 0 }, uPx: { value: 0.001 } };
  const mat = new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  const line = new THREE.Mesh(new THREE.BufferGeometry(), mat); line.frustumCulled = false; line.renderOrder = 11; line.matrixAutoUpdate = false;
  /* the heads write depth: the map's fog is drawn afterwards, as thick as the depth behind it says.
     a standing arrow head pointing along +x, seen from -z: the dark one behind is its edge */
  const head = (k) => { const g = new THREE.BufferGeometry(), t = 0.5 + k, a = 0.62, h = 0.95 + k; g.setAttribute('position', new THREE.Float32BufferAttribute([a + k, 0, 0, a - t, 0, 0, -a - k, h, 0, -a + t - k, h, 0, -a - k, -h, 0, -a + t - k, -h, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3, 0, 4, 1, 0, 5, 4]); return g; };
  const glow = new THREE.MeshBasicMaterial({ transparent: true, toneMapped: false, fog: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 }), dark = new THREE.MeshBasicMaterial({ color: 0x080f1c, transparent: true, toneMapped: false, fog: false, side: THREE.DoubleSide });
  const heads = [[head(0.14), dark, 12], [head(0), glow, 13]].map(([g, m, order]) => { const q = new THREE.InstancedMesh(g, m, HEADS); q.frustumCulled = false; q.renderOrder = order; return q; });
  const group = new THREE.Group(), o = new THREE.Object3D(), c = new THREE.Color(); group.name = 'lead'; group.visible = false; group.add(line, ...heads, sample(THREE, mat, { position: 3, aOff: 2, aInfo: 2 }, { index: true })); scene.add(group);
  let drawn = null, show = 0;

  function build(way) { line.geometry.dispose(); line.geometry = ribbon(THREE, way); drawn = way; }
  return {
    /// c = what createLead().look() returned, or null for nothing. color: the run's. speed in m/s, t in seconds.
    update(c, color, speed, dt, t) {
      group.visible = !!(c && c.way); if (!group.visible) { show = 0; return; }
      if (c.way !== drawn) { build(c.way); show = 0; } show = Math.min(1, show + dt * 2.5);
      const v = uniforms; v.uCol.value.set(color); v.uFrom.value = c.s + NEAR; v.uTo.value = c.s + Math.min(MOST, Math.max(LEAST, speed * SECS)); v.uT.value = t % 3400; v.uShow.value = show;
      v.uPx.value = Math.tan(camera.fov * Math.PI / 360) * 2 / Math.max(200, pixels());
      const q = c.turn, near = q ? (Math.max(SEEN_LEAST, speed * SEEN) - c.dist) / 25 : 0; for (const m of heads) m.visible = near > 0; if (near <= 0) return;
      const a = Math.min(1, near) * show, right = q.angle > 0 ? 1 : -1, big = ENTITY_SCALE * (1 + Math.min(1, c.dist / 90)); glow.opacity = a; dark.opacity = a * 0.75;
      const sx = -Math.sin(q.h), sz = Math.cos(q.h), y = drawY(q.y) + 1.7 * big; // to the rider's right
      for (let i = 0; i < HEADS; i++) {
        const off = (i - (HEADS - 1) / 2) * GAP * right; o.position.set(q.x + sx * off, y, q.z + sz * off); o.rotation.set(0, -q.h - Math.PI / 2 + (right > 0 ? 0 : Math.PI), 0); o.scale.setScalar(big); o.updateMatrix();
        for (const m of heads) m.setMatrixAt(i, o.matrix); heads[1].setColorAt(i, c1(color, 0.62 + 0.38 * Math.max(0, Math.sin(t * 6 - i * 0.9))));
      }
      for (const m of heads) m.instanceMatrix.needsUpdate = true; heads[1].instanceColor.needsUpdate = true;
    },
    dispose() { scene.remove(group); line.geometry.dispose(); for (const m of heads) { m.geometry.dispose(); m.dispose(); } for (const m of [mat, glow, dark]) m.dispose(); },
  };
  function c1(color, k) { return c.set(color).multiplyScalar(k); }
}

/** Whole roads as lines, for the map of a level (open/aloft.js): the line of the run guide from end to end, and faint where a hill hides it. ways: [{ way, color }], way as open/lead.js layWay() makes it.
    show(k): how strong, 0 to 1. Two draws a road. */
export function createRoadLines({ THREE, scene, camera, pixels, ways }) {
  const group = new THREE.Group(), all = []; group.name = 'road-lines'; group.visible = false; scene.add(group);
  for (const { way, color, over = 0 } of ways) { // over: 2 = on top of the other lines where they share a street
    const g = ribbon(THREE, { ...way, turns: [] });
    for (const seen of [false, true]) {
      const mat = new THREE.ShaderMaterial({ uniforms: { uCol: { value: new THREE.Color(color) }, uFrom: { value: -9 }, uTo: { value: way.length * 3 + 99 }, uT: { value: 0 }, uShow: { value: 0 }, uPx: { value: 0.001 } }, vertexShader: OVER, fragmentShader: FRAG, transparent: true, depthWrite: false, depthTest: seen, side: THREE.DoubleSide, toneMapped: false });
      const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.matrixAutoUpdate = false; m.renderOrder = (seen ? 11 : 10) + over; group.add(m); all.push([mat, seen ? 1 : 0.28]);
    }
  }
  return {
    show(k) { group.visible = k > 0.01; const px = Math.tan(camera.fov * Math.PI / 360) * 2 / Math.max(200, pixels()); for (const [m, part] of all) { m.uniforms.uShow.value = k * part; m.uniforms.uPx.value = px; } },
    dispose() { scene.remove(group); for (const m of group.children) m.geometry.dispose(); for (const [m] of all) m.dispose(); },
  };
}
