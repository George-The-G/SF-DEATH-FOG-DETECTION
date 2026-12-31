/* A place on the Overworld builds itself while one flies there: from the same files and with the same code as the game, one kind of part after the other: ground, streets, buildings and freeways, trees, poles and
   wires. Every part comes in as a wave that runs out from the spot the camera goes to (`heart`), as soon as its file is here: streets are drawn along, houses and trees grow out of the ground. Nothing is swapped in view.
     const b = createBuild({ THREE, parent, camera, place, at, ex, heart, reach, read, touch, changed });
     b.wear(material, 'under')     the map's own ground makes way for the city's
     b.update(eye) before each picture -> whether something is still growing; b.end()
   Every place goes through the same list, PARTS; a new kind of part is one more entry there: make(c, data, wave) is a generator that builds in small steps. Where the files of a place lie, and all the heavy work on them, is in overworld_prepare.js, which runs beside the page. */
import { setViewEx } from './game/render/scale.js';
import { besideThePage, landTint, steady } from './overworld_prepare.js';
import { build } from './city/laser.js';
import { loadGround, Files } from './city/ground.js';
import { createStreets } from './city/streets.js';
import { createTrees } from './game/render/trees.js';
import { levelGround } from './game/render/city.js';

export { landTint, levelGround, steady };
/** Start what gets the files ready, as early as one knows where one goes: { THREE, sf, dir, ex, read }. */
export const prepare = (o) => { const p = besideThePage(o); p.catch(() => {}); return p; };
const EDGE = { street: 260, house: 900, tree: 700, ground: 500, wire: 400 }; // m over which a wave grows what it reaches
const SCANNED = .07, RISEN = .02, CROSS = 6, GAP = .6, STEP = 5, SIDE = 256;       // the least size of the scan, and of the town that rises in it, soon after their start, as a share of the picture: so both show from high above (the city's own land is small there: `most` keeps the scan a circle on it); s a wave takes to the far end, slow at first, where one looks; s from the start of one part to the next, at least; ms a picture may spend on building, four times that while nothing moves; the heights the shaders know: SIDE x SIDE
const GLOW = 'vec3(.12, .72, .85)';

const SCAN = `gl_FragColor.rgb += ${GLOW} * pow(1. - k_, 4.);`; // the bright line where a wave is just now
const PLAIN_RAMP = 'vec3 ramp(float v){ return vec3(.25, .28, .34); }'; // the streets' colours without weather

/** Work that is done in slices: jobs = generators, taking turns; one that yields true waits for something. */
function createWork() {
  const list = []; return { add: (g) => new Promise((ok, no) => list.push({ g, ok, no })), get busy() { return list.length > 0; }, clear() { list.length = 0; }, run(ms) {
    const stop = performance.now() + ms; let idle = 0; while (idle < list.length && performance.now() < stop) { const j = list.shift(); try { const s = j.g.next(); if (s.done) { j.ok(s.value); idle = 0; } else { list.push(j); idle = s.value === true ? idle + 1 : 0; } } catch (e) { j.no(e); } }
  } };
}

// @sec: the wave
/** The heights of a place as a picture for the shaders. */
function heightMap(THREE, at, [x0, z0, x1, z1]) {
  const h = new Float32Array(SIDE * SIDE); for (let j = 0; j < SIDE; j++) for (let i = 0; i < SIDE; i++) { const y = at(x0 + (x1 - x0) * (i + .5) / SIDE, z0 + (z1 - z0) * (j + .5) / SIDE); h[j * SIDE + i] = y === y ? y : 0; }
  const t = new THREE.DataTexture(h, SIDE, SIDE, THREE.RedFormat, THREE.FloatType); t.needsUpdate = true; return t;
}
const HEAD = `uniform vec2 uHeart; uniform float uFront, uEdge; uniform highp sampler2D uLow; uniform vec4 uBox;
float reached(vec2 p) { return clamp((uFront - distance(p, uHeart)) / uEdge, 0., 1.); }
float lowAt(vec2 p) { vec2 q = clamp((p - uBox.xy) / (uBox.zw - uBox.xy) * ${SIDE}. - .5, 0., ${SIDE - 1}.001), f = fract(q); ivec2 i = ivec2(q); // by hand: phones do not smooth such pictures
  float a = texelFetch(uLow, i, 0).r, b = texelFetch(uLow, min(i + ivec2(1, 0), ${SIDE - 1}), 0).r, c = texelFetch(uLow, min(i + ivec2(0, 1), ${SIDE - 1}), 0).r, d = texelFetch(uLow, min(i + 1, ${SIDE - 1}), 0).r; return mix(mix(a, b, f.x), mix(c, d, f.x), f.y); }
`;
const VARY = 'varying vec2 vAt; varying float vUp;\n', RISE = 'float k_ = reached(at_); vUp = k_; k_ = 1. - pow(1. - k_, 3.);';

/** Put a wave on a material. how: 'house' grows out of the ground, 'ground' and 'line' appear where the wave has been, 'under' disappears there, 'tree' grows, 'own' = a shader of its own whose points lie in the scene. */
function wear(m, wave, how) {
  if (m.isShaderMaterial) {
    Object.assign(m.uniforms, wave.uniforms); m.vertexShader = m.vertexShader.replace('void main(){', `${VARY}void main(){ vAt = position.xz; vUp = 0.;`);
    m.fragmentShader = m.fragmentShader.replace('void main(){', `${VARY}${HEAD.replace('uniform highp', 'uniform highp')}void main(){ float k_ = reached(vAt); if (k_ <= 0.) discard;`).replace(/\}\s*$/, `  gl_FragColor.rgb += ${GLOW} * pow(1. - k_, 3.);\n}`); m.needsUpdate = true; return m;
  }
  const before = m.onBeforeCompile, key = m.customProgramCacheKey?.bind(m), was = key ? key() : '';
  m.onBeforeCompile = (s, r) => {
    before?.call(m, s, r); Object.assign(s.uniforms, wave.uniforms); let v = s.vertexShader, f = s.fragmentShader;
    if (how === 'tree') v = v.replaceAll('* uBorn', '* uBorn * grownAt()').replace('float grown(', 'float grownAt() { vec2 at_ = aTree.xz; float k = reached(at_); return k * k * (3. - 2. * k); }\nfloat grown(');
    else v = v.replace('#include <project_vertex>', how === 'house' ? `
      vec4 mvPosition = vec4(transformed, 1.);
      #ifdef USE_INSTANCING
        mvPosition = instanceMatrix * mvPosition; vec2 at_ = HOME;
      #else
        vec2 at_ = mvPosition.xz;
      #endif
      ${RISE} vAt = at_; { float low = lowAt(at_) - 1.; if (k_ < 1.) mvPosition.y = low + (mvPosition.y - low) * k_; }
      mvPosition = modelViewMatrix * mvPosition; gl_Position = projectionMatrix * mvPosition; if (k_ <= 0.) gl_Position = vec4(2., 2., 2., 1.);` : `#include <project_vertex>\n vAt = transformed.xz; vUp = 0.;`);
    s.vertexShader = `${HEAD}${how === 'tree' ? '' : VARY}#ifdef HAS_HOME\n attribute vec2 aHome;\n#define HOME aHome\n#else\n#define HOME instanceMatrix[3].xz\n#endif\n${v}`;
    if (how === 'house') f = `${VARY}${f.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n totalEmissiveRadiance += ${GLOW} * .5 * pow(1. - vUp, 2.);`)}`;
    else if (how !== 'tree') f = `${HEAD}${VARY}${f.replace('#include <color_fragment>', `#include <color_fragment>\n float k_ = reached(vAt); ${how === 'under' ? 'if (k_ > 0.) discard;' : how === 'show' ? 'if (k_ <= 0.) discard;' : how === 'ground' ? 'if (k_ <= 0.) discard; diffuseColor.a *= smoothstep(0., 420., min(min(vAt.x - uBox.x, uBox.z - vAt.x), min(vAt.y - uBox.y, uBox.w - vAt.y)));' : 'if (k_ <= 0.) discard; diffuseColor.a *= k_;'}`)}`;
    if (how === 'ground' || how === 'show') f = f.replace('#include <dithering_fragment>', `#include <dithering_fragment>\n ${SCAN}`);
    s.fragmentShader = f;
  };
  m.customProgramCacheKey = () => `${was}|wave-${how}-${m.name}-${m.defines?.HAS_HOME ? 1 : 0}-${before ? String(before).length : 0}`; m.needsUpdate = true; return m;
}

// @sec: what a place consists of. Each maker takes what overworld_prepare.js made of the files
const meshOf = (T, { pos, col, normal, index }, m) => { const g = new T.BufferGeometry(); for (const [n, a, unit] of [['position', pos], ['normal', normal], ['color', col, true]]) g.setAttribute(n, new T.BufferAttribute(a, 3, !!unit)); g.setIndex(new T.BufferAttribute(index, 1)); return new T.Mesh(g, m); };
function* makeGround(c, d, wave) {
  const T = c.THREE, m = wear(new T.MeshLambertMaterial({ vertexColors: true, transparent: true }), wave, 'ground'), o = meshOf(T, d, m), files = new Files(d.files); let G = null; // a worker hands over a plain Map: the names in the published page carry a version
  loadGround(async (n) => { const b = files.get(n); if (!b) throw new Error(`${n} is not there`); return b; }).then((g) => { G = g; }, (e) => { if (files.size) console.warn('finer ground left out:', e.message); G = { at: c.at }; });
  while (!G) yield true; c.at = G.at; o.renderOrder = 1; o.frustumCulled = false; c.root.add(o); c.ends.push(() => { o.geometry.dispose(); m.dispose(); });
}
function* makeStreets(c, { arrays, graph }, wave) {
  const S = createStreets({ THREE: c.THREE, scene: c.root, camera: c.camera, graph, routes: [], EX: c.ex, glslRamp: PLAIN_RAMP, arrays }); yield; S.setPlain(true); S.setLook(1, 0); if (S.lines) S.lines.visible = false;
  const m = S.mesh.children[0].material; if (c.asphalt) { m.fragmentShader = m.fragmentShader.replace('uniform float uMode', 'uniform vec3 uAsphalt; uniform float uMode').replace('vec3(.25, .28, .34) :', 'uAsphalt :'); m.uniforms.uAsphalt = c.asphalt; } // as bright as in the game
  wear(m, wave, 'own'); c.each.push((v) => { S.setLod(v.far, v.high); }); c.ends.push(() => S.dispose());
}
function* makeFreeways(c, tiles, wave) {
  const T = c.THREE, mat = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide, emissive: 0x070a12 }), over = Object.assign(mat.clone(), { polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -40 }), made = []; wear(mat, wave, 'line'); wear(over, wave, 'line'); // as in laser_roads.js
  c.ends.push(() => { for (const o of made) o.geometry.dispose(); mat.dispose(); over.dispose(); }); for (const t of tiles) { const o = meshOf(T, t, t.over ? over : mat); made.push(o); c.root.add(o); yield; }
}
function* makeHouses(c, squares, wave) {
  const group = build([], { THREE: c.THREE, later: true, ground: (x, z) => c.at(x, z) - 4, /* they may stand there before the finer ground does */ warm: c.warm, tall: true, roofs: squares.some((q) => q.roof) }), away = (q) => Math.hypot(q.x0 + 250 - c.heart[0], -q.y0 - 250 - c.heart[1]); group.scale.y = c.ex; c.root.add(group);
  const dressed = new Set(), dress = (from) => { for (let i = from; i < group.children.length; i++) { const o = group.children[i], m = o.material; if (dressed.has(m)) continue; dressed.add(m); if (o.geometry.attributes.aHome) m.defines = { ...m.defines, HAS_HOME: 1 }; m.color.multiplyScalar(c.warm ? 1 : 1.2); wear(m, wave, 'house'); } };
  const list = [...squares].sort((a, b) => away(a) - away(b)); c.each.push((v) => lod(group, v)); c.ends.push(() => group.traverse((o) => { o.geometry?.dispose(); o.dispose?.(); }));
  for (const q of list) { const n = group.children.length; wave.upTo = Math.max(0, away(q) - 360); group.userData.add(q); dress(n); yield; } wave.upTo = Infinity;
}
/** Far houses are roofs only, as in the app (updateBuildingLod); near ones get all their parts, one square a picture. */
function lod(group, { eye, high, fov, still }) {
  if (still) group.userData.refine(eye); const far = 16 * high / (2 * Math.tan(fov * Math.PI / 360) * 4); let changed = false;
  for (const t of group.userData.lod) {
    const d = Math.hypot(Math.max(t.x0 - eye.x, 0, eye.x - t.x1), eye.y - t.yBase * group.scale.y, Math.max(t.z0 - eye.z, 0, eye.z - t.z1)), sin = Math.min(1, Math.abs(eye.y) / Math.max(1, d)), side = 1 - sin * sin, k = far * Math.min(2.5, Math.max(1, Math.sqrt(t.hmax / 30))) * (1 + 1.2 * side * side), want = d > k * (t.isFar ? .9 : 1.1);
    if (want !== t.isFar) { t.isFar = want; changed = true; for (const m of t.near) m.visible = !want; for (const m of t.far) m.visible = want; }
  } return changed;
}
function* makeTrees(c, stand, wave) {
  const T = createTrees({ THREE: c.THREE, parent: c.root, world: { trees: { stand }, biome: c.biome }, quality: c.touch ? 'low' : 'med', touch: (m) => wear(m, wave, 'tree') }); wave.upTo = 0; let up = true;
  c.each.push((v) => { up = T.update(v.eye, c.camera); if (!T.stats().building) wave.upTo = Infinity; return up; }); c.ends.push(() => T.dispose()); yield;
}
function* makePoles(c, p, wave) {
  const g = new c.THREE.BufferGeometry(); g.setAttribute('position', new c.THREE.BufferAttribute(p, 3)); const m = new c.THREE.LineBasicMaterial({ color: 0x171b24, transparent: true }); wear(m, wave, 'line'); const l = new c.THREE.LineSegments(g, m); l.frustumCulled = false; c.root.add(l);
  c.each.push((v) => { m.opacity = .8 * Math.min(1, Math.max(0, (2600 - v.far) / 1400)); l.visible = m.opacity > .01; }); c.ends.push(() => { g.dispose(); m.dispose(); }); yield;
}

/* What every place is built from, in this order: the buildings come first, right behind the scan (George). One list for all of them: a place that lacks a part (a road without freeways) leaves it out, and only where the files lie differs (overworld_prepare.js). */
const PARTS = [
  { name: 'buildings', edge: EDGE.house, least: RISEN, make: makeHouses }, { name: 'ground', edge: EDGE.ground, make: makeGround }, { name: 'streets', edge: EDGE.street, make: makeStreets },
  { name: 'freeways', edge: EDGE.house, make: makeFreeways }, { name: 'trees', edge: EDGE.tree, make: makeTrees }, { name: 'poles', edge: EDGE.wire, make: makePoles },
];

// @sec: the building site
/** at(x, z) -> height in true metres; box: [x0, z0, x1, z1] of the place; heart: [x, z]; reach: m from there to its far end; beyond: how far the land goes on behind it; prepared: what prepare() gave; touch: a phone; asphalt: a uniform with the colour of a level's streets, or null; changed(): draw again soon. */
export function createBuild({ THREE, parent, camera, sf, dir, meta, at, box, ex, heart, reach, beyond = 0, touch, changed, prepared, asphalt = null }) {
  setViewEx(ex); const root = new THREE.Group(), work = createWork(), low = heightMap(THREE, at, box), state = { done: [], left: null, failed: [] }, waves = []; root.name = 'build'; parent.add(root);
  const c = { THREE, root, camera, at, ex, heart, touch, asphalt, warm: !sf, biome: meta.biome || null, // warm: the walls' colours by day, as in the levels
    each: [], ends: [] }; const roughs = []; let gone = false, quick = false, was = 0, clock = 0;
  const wave = (edge) => { const w = { upTo: Infinity, front: 0, t: 0, pace: (reach + edge) / CROSS ** 2, from: Math.max(clock, (waves.at(-1)?.from ?? -GAP) + GAP), end: reach + edge, uniforms: { uHeart: { value: new THREE.Vector2(...heart) }, uFront: { value: 0 }, uEdge: { value: edge }, uLow: { value: low }, uBox: { value: new THREE.Vector4(...box) } } }; return w; };
  const first = wave(EDGE.ground); first.end += beyond; first.least = SCANNED; if (sf) first.most = first.end * .16; waves.push(first); // the scan: it begins at once, over what is known of the land already
  (async () => {
    const P = await prepared; if (gone) { P.end(); return; } c.ends.push(() => P.end());
    const parts = PARTS.filter((p) => P.parts.includes(p.name)); state.left = parts.length;
    state.beside = !!P.worker; const coming = []; for (const p of parts) { const l = Promise.resolve(coming.at(-1)).catch(() => {}).then(() => (gone ? null : P.ask(p.name))); l.catch(() => {}); coming.push(l); } // all of them one after the other, while the map still flies
    await Promise.all(parts.map(async (p, i) => {
      try { const data = await coming[i]; if (gone) return; if (data) { const w = wave(p.edge); w.least = p.least || 0; if (p.name === 'ground') w.then = () => { for (const o of roughs) o.visible = false; }; waves.push(w); changed(); await work.add(p.make(c, data, w)); } state.done.push(p.name); } catch (e) { console.warn(`${p.name} left out:`, e); state.failed.push(p.name); }
      state.left--; changed();
    }));
    if (!gone) P.end(); // the worker's memory is free again
  })().catch((e) => { console.warn('the place stays as the map has it:', e); state.failed.push('all'); });
  return {
    state, /** Is every part here and made, whether or not it has grown? */ get made() { return state.left === 0 && !work.busy; }, /** Has every part grown to its end? */ get done() { return state.left === 0 && waves.every((w) => w.front >= w.end); },
    /** The land as far as it is known at first: it goes once the city's own ground lies there. */ rough(o) { roughs.push(o); },
    /** The map's own ground, which the city's takes the place of ('under'), and the ground a road brings along ('show'). */ wear: (m, how) => wear(m, first, how),
    /** No waves: each part stands at once, for who wants no animations. */ atOnce() { quick = true; },
    /** Before each picture. v = { eye, far: m from the camera to what it looks at, high: of the picture in CSS px, fov, still: nothing else moves } */
    update(v) {
      const now = performance.now(), dt = Math.min(.05, (now - was) / 1000); was = now; clock += dt; work.run(v?.idle || quick ? STEP * 4 : STEP); let more = work.busy; for (const f of c.each) if (f(v) === true) more = true;
      for (const w of waves) {
        if (w.front < w.end) { more = true; if (quick) w.front = Math.min(w.end, w.upTo); else if (clock >= w.from) { w.t += dt; w.front = Math.min(w.end, w.upTo, w.pace * w.t ** 2); if (w.least && v) w.front = Math.min(w.end, w.upTo, Math.max(w.front, Math.min(w.most || Infinity, w.least * v.far * Math.tan(v.fov * Math.PI / 360) * 2) * Math.min(1, (clock - w.from) / .5))); if (w === first || w.front === w.upTo) w.t = Math.sqrt(w.front / w.pace); } } // a wave that waits for its next houses goes on at its own pace afterwards
        w.uniforms.uFront.value = w.front; if (w.then && w.front >= w.end) { w.then(); w.then = null; }
      }
      return more;
    },
    end() { gone = true; work.clear(); for (const f of c.ends) f(); low.dispose(); parent.remove(root); },
  };
}
