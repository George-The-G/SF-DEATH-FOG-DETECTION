/* A place on the Overworld builds itself while one flies there: from the same files and with the same code as the game, one kind of part after the other: ground, streets, buildings and freeways, trees, poles and
   wires. Every part comes in as a wave that runs out from the spot the camera goes to (`heart`), as soon as its file is here: streets are drawn along, houses and trees grow out of the ground. Nothing is swapped in view.
     const b = createBuild({ THREE, parent, camera, place, at, ex, heart, reach, read, touch, changed });
     b.wear(material, 'under')     the map's own ground makes way for the city's
     b.update(eye) before each picture -> whether something is still growing; b.end()
   Every place goes through the same list, PARTS; a new kind of part is one more entry there: make(c, data, wave) is a generator that builds in small steps. Where the files of a place lie says its source (citySource, roadSource). */
import { setViewEx } from './game/render/scale.js';
import { loadStreets, createRoadSurface } from './game/world/roads.js';

const EDGE = { street: 260, house: 900, tree: 700, ground: 500, wire: 400 }; // m over which a wave grows what it reaches
const CROSS = 6.5, GAP = 1.1, STEP = 5, SIDE = 256;       // s a wave takes to the far end, slow at first, where one looks; s from the start of one part to the next, at least; ms a picture may spend on building; the heights the shaders know: SIDE x SIDE
const GLOW = 'vec3(.12, .72, .85)';

const DUSK = 'dot(diffuseColor.rgb, vec3(.3, .5, .2)) * vec3(.16, .3, .46)'; // the land around the city, in the city's own light
const PLAIN_RAMP = 'vec3 ramp(float v){ return vec3(.25, .28, .34); }'; // the streets' colours without weather

/** Work that is done in slices: jobs = generators, one after the other. */
function createWork() {
  const list = []; return { add: (g) => new Promise((ok, no) => list.push({ g, ok, no })), get busy() { return list.length > 0; }, clear() { list.length = 0; }, run(ms) {
    const stop = performance.now() + ms; while (list.length && performance.now() < stop) { const j = list[0]; try { const s = j.g.next(); if (s.done) { list.shift(); j.ok(s.value); } } catch (e) { list.shift(); j.no(e); } }
  } };
}

// @sec: the wave
/** The heights of a place as a picture for the shaders. */
function heightMap(THREE, at, [x0, z0, x1, z1]) {
  const h = new Float32Array(SIDE * SIDE); for (let j = 0; j < SIDE; j++) for (let i = 0; i < SIDE; i++) { const y = at(x0 + (x1 - x0) * (i + .5) / SIDE, z0 + (z1 - z0) * (j + .5) / SIDE); h[j * SIDE + i] = y === y ? y : 0; }
  const t = new THREE.DataTexture(h, SIDE, SIDE, THREE.RedFormat, THREE.FloatType); t.needsUpdate = true; return t;
}
const HEAD = `uniform vec2 uHeart; uniform float uFront, uEdge, uAll; uniform highp sampler2D uLow; uniform vec4 uBox;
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
    else if (how !== 'tree') f = `${HEAD}${VARY}${f.replace('#include <color_fragment>', `#include <color_fragment>\n float k_ = reached(vAt); ${how === 'around' ? `diffuseColor.rgb = mix(diffuseColor.rgb, ${DUSK}, smoothstep(0., .45, uAll));` : how === 'under' ? `if (k_ >= 1.) discard; diffuseColor.rgb = mix(diffuseColor.rgb, ${DUSK}, smoothstep(0., .45, uAll));` : how === 'ground' ? 'if (k_ <= 0.) discard; diffuseColor.a *= k_ * smoothstep(0., 420., min(min(vAt.x - uBox.x, uBox.z - vAt.x), min(vAt.y - uBox.y, uBox.w - vAt.y)));' : 'if (k_ <= 0.) discard; diffuseColor.a *= k_;'}`)}`;
    s.fragmentShader = f;
  };
  m.customProgramCacheKey = () => `${was}|wave-${how}-${m.name}-${m.defines?.HAS_HOME ? 1 : 0}-${before ? String(before).length : 0}`; m.needsUpdate = true; return m;
}

// @sec: what a place consists of
const text = (b) => JSON.parse(new TextDecoder().decode(b));
/** What the parts need to know of a place's streets and ground: surface() as the game's world has it, only coarser. */
function surfaceOf(graph, at, terrain) { const R = createRoadSurface(graph); return { terrain, surface(x, z, a, b, o) { const r = R.at(x, z, 0, 0), y = at(x, z); o.onRoad = !!r.found && Math.abs(r.lat) <= graph.edgeHalfW[r.edge]; o.y = o.onRoad ? r.y : y === y ? y : 0; return o; } }; }

function* makeGround(c, { ground, G, graph }, wave) {
  const T = c.THREE; yield; c.at = G.at; c.world = surfaceOf(graph, G.at, G.terrain); const { geometry: g } = ground.groundGeometry(T, G, c.ex, graph); yield;
  const p = g.attributes.position, col = new Float32Array(p.count * 3), lo = new T.Color(.075, .125, .115), hi = new T.Color(.17, .25, .18), q = new T.Color(); for (let k = 0; k < p.count; k++) { const y = p.getY(k) / c.ex; q.copy(lo).lerp(hi, Math.min(1, Math.max(0, y / 260))); if (y < .6) q.set('#10263f'); col.set([q.r, q.g, q.b], k * 3); }
  g.setAttribute('color', new T.BufferAttribute(col, 3)); const m = new T.MeshLambertMaterial({ vertexColors: true, transparent: true }); wear(m, wave, 'ground'); const o = new T.Mesh(g, m); o.renderOrder = 1; o.frustumCulled = false; c.root.add(o); c.ends.push(() => { g.dispose(); m.dispose(); });
}
function* makeFreeways(c, { build, list }, wave) {
  const g = build(c.THREE, list, c.world), seen = new Set(); c.root.add(g); for (const o of g.children) if (!seen.has(o.material)) { seen.add(o.material); wear(o.material, wave, 'line'); }
  c.ends.push(() => { for (const o of g.children) o.geometry.dispose(); seen.forEach((m) => m.dispose()); }); yield;
}
function* makeStreets(c, { graph, routes }, wave) {
  const S = c.streets.createStreets({ THREE: c.THREE, scene: c.root, camera: c.camera, graph, routes, EX: c.ex, glslRamp: PLAIN_RAMP }); yield; S.setPlain(true); S.setLook(1, 0); if (S.lines) S.lines.visible = false;
  wear(S.mesh.children[0].material, wave, 'own'); c.each.push((v) => S.setLod(v.far, v.high)); c.ends.push(() => S.dispose());
}
function* makeHouses(c, city, wave) {
  const group = c.laser.build([], { THREE: c.THREE, later: true, ground: (x, z) => c.at(x, z), warm: c.warm, tall: true }), away = (q) => Math.hypot(q.x0 + 250 - c.heart[0], -q.y0 - 250 - c.heart[1]); group.scale.y = c.ex; c.root.add(group);
  const dressed = new Set(), dress = (from) => { for (let i = from; i < group.children.length; i++) { const o = group.children[i], m = o.material; if (dressed.has(m)) continue; dressed.add(m); if (o.geometry.attributes.aHome) m.defines = { ...m.defines, HAS_HOME: 1 }; m.color.multiplyScalar(c.warm ? 1 : 1.2); wear(m, wave, 'house'); } };
  const list = [...city.squares].sort((a, b) => away(a) - away(b)); c.each.push((v) => lod(group, v)); c.ends.push(() => group.traverse((o) => { o.geometry?.dispose(); o.dispose?.(); }));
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
  const T = c.trees.createTrees({ THREE: c.THREE, parent: c.root, world: { trees: { stand }, biome: c.biome }, quality: c.touch ? 'low' : 'med', touch: (m) => wear(m, wave, 'tree') }); wave.upTo = 0; let up = true;
  c.each.push((v) => { up = T.update(v.eye, c.camera); if (!T.stats().building) wave.upTo = Infinity; return up; }); c.ends.push(() => T.dispose()); yield;
}
function* makePoles(c, { poles, wires }, wave) {
  const p = new Float32Array((poles.length + wires.length) * 6); let n = 0; const put = (...v) => { p.set(v, n); n += v.length; };
  for (let i = 0; i < poles.length; i++) { const [x, z, top] = poles[i], y = c.at(x, z); put(x, (y === y ? Math.min(y, top) : top - 9) * c.ex, z, x, top * c.ex, z); if (i % 2000 === 1999) yield; }
  for (const [x, y, z, u, v, w] of wires) put(x, y * c.ex, z, u, v * c.ex, w);
  const g = new c.THREE.BufferGeometry(); g.setAttribute('position', new c.THREE.BufferAttribute(p, 3)); const m = new c.THREE.LineBasicMaterial({ color: 0x171b24, transparent: true }); wear(m, wave, 'line'); const l = new c.THREE.LineSegments(g, m); l.frustumCulled = false; c.root.add(l);
  c.each.push((v) => { m.opacity = .8 * Math.min(1, Math.max(0, (2600 - v.far) / 1400)); l.visible = m.opacity > .01; }); c.ends.push(() => { g.dispose(); m.dispose(); });
}

/* What every place is built from, in this order. One list for all of them: a place that lacks a part (a road without freeways) leaves it out, and only where the files lie differs (citySource, roadSource). */
const PARTS = [
  { name: 'ground', edge: EDGE.ground, make: makeGround }, { name: 'streets', edge: EDGE.street, make: makeStreets }, { name: 'freeways', edge: EDGE.house, make: makeFreeways },
  { name: 'buildings', edge: EDGE.house, make: makeHouses }, { name: 'trees', edge: EDGE.tree, make: makeTrees }, { name: 'poles', edge: EDGE.wire, make: makePoles },
];

/** Where San Francisco's files lie (app.js loadMeshes, city/join.js). -> { part: load() } */
async function citySource(c, get) {
  const [{ pickCity }, ground] = await Promise.all([import('./city/cities.js'), import('./city/ground.js')]), F = await c.laser.filesOf(c.read, pickCity(true, new URLSearchParams()).name); let streets = null;
  return {
    async ground() { const land = c.laser.parseGround(await get(F.GROUND, F.GROUND_BYTES)), read = async (u) => land.get(u.replace(/^\.\//, '')) || c.read(u); streets = await loadStreets({ base: './', read }); return { ground, G: await ground.loadGround(read), graph: streets.graph }; },
    streets: async () => streets,
    async freeways() { const m = await import('./city/laser_roads.js'); return { build: m.buildRoads, list: m.parseRoads(await get(F.ROADS, F.ROADS_BYTES)) }; },
    buildings: async () => c.laser.parse(await get(F.FILE, F.BYTES)),
    async trees() { const { STAND, STAND_BYTES } = await import('./city/stand_files.js'); return c.trees.readStand(await (F.STAND ? get(F.STAND, F.STAND_BYTES) : get(STAND, STAND_BYTES))); },
    async poles() { const [{ parsePoles }, { FILE, BYTES }] = await Promise.all([import('./city/poles.js'), import('./city/poles_file.js')]); return parsePoles(await (F.POLES ? get(F.POLES, F.POLES_BYTES) : get(FILE, BYTES))); },
  };
}
/** Where a generated road's files lie (game/app.js). Its ground is there already: the map draws the road's own. */
async function roadSource(c, get, dir) {
  const list = c.read(`${dir}laser.json`).then(text), of = async (k, as) => { const f = (await list)[k]; return f ? as(await get(dir + f.file, f.bytes)) : null; }; list.catch(() => {});
  return { streets: () => loadStreets({ base: './', dataDir: dir, read: c.read }), buildings: () => of('city', c.laser.parse), trees: () => of('stand', c.trees.readStand) };
}

// @sec: the building site
/** at(x, z) -> height in true metres; box: [x0, z0, x1, z1] of the place; heart: [x, z]; reach: m from there to its far end; read(path) -> ArrayBuffer; touch: a phone; changed(): draw again soon. */
export function createBuild({ THREE, parent, camera, sf, dir, meta, at, box, ex, heart, reach, touch, changed, read }) {
  setViewEx(ex); const root = new THREE.Group(), work = createWork(), low = heightMap(THREE, at, box), state = { done: [], left: null, failed: [] }, waves = []; root.name = 'build'; parent.add(root);
  const c = { THREE, root, camera, at, ex, heart, read, touch, warm: !sf, biome: meta.biome || null, // warm: the walls' colours by day, as in the levels
    each: [], ends: [] }; let gone = false, was = 0, clock = 0;
  const wave = (edge) => { const w = { upTo: Infinity, front: 0, t: 0, from: Math.max(clock, (waves.at(-1)?.from ?? -GAP) + GAP), end: reach + edge, uniforms: { uHeart: { value: new THREE.Vector2(...heart) }, uFront: { value: 0 }, uAll: { value: 0 }, uEdge: { value: edge }, uLow: { value: low }, uBox: { value: new THREE.Vector4(...box) } } }; return w; };
  const first = wave(EDGE.ground); 
  (async () => {
    const [laser, streets, trees, { fetcher }] = await Promise.all([import('./city/laser.js'), import('./city/streets.js'), import('./game/render/trees.js'), import('./city/laser_parts.js')]); Object.assign(c, { laser, streets, trees });
    const get = fetcher(read), files = await (sf ? citySource(c, get) : roadSource(c, get, dir)), parts = PARTS.filter((p) => files[p.name]); if (gone) return; state.left = parts.length; let ahead = null; const start = (p) => { const l = p && files[p.name](); l?.catch(() => {}); return l; };
    for (let i = 0; i < parts.length && !gone; i++) { // the next file comes while this part is being built
      const p = parts[i], now = ahead || start(p); ahead = null;
      try { const data = await now; if (gone) return; ahead = start(parts[i + 1]); if (data) { const w = p.name === 'ground' ? first : wave(p.edge); waves.push(w); changed(); await work.add(p.make(c, data, w)); } state.done.push(p.name); } catch (e) { console.warn(`${p.name} left out:`, e); state.failed.push(p.name); if (p.name === 'ground') return; }
      state.left--; changed();
    }
  })().catch((e) => { console.warn('the place stays as the map has it:', e); state.failed.push('all'); });
  return {
    state, /** Has every part grown to its end? */ get done() { return state.left === 0 && waves.every((w) => w.front >= w.end); },
    /** The map's own ground, which the city's takes the place of ('under'), and the land around it ('around'). */ wear: (m, how) => wear(m, first, how),
    /** Before each picture. v = { eye, far: m from the camera to what it looks at, high: of the picture in CSS px, fov, still: nothing else moves } */
    update(v) {
      const now = performance.now(), dt = Math.min(.05, (now - was) / 1000); was = now; clock += dt; work.run(STEP); let more = work.busy; for (const f of c.each) if (f(v) === true) more = true;
      for (const w of waves) {
        if (w.front < w.end) { more = true; if (clock >= w.from) { w.t += dt; w.front = Math.min(w.end, w.upTo, w.end * (w.t / CROSS) ** 2); if (w.front === w.upTo) w.t = CROSS * Math.sqrt(w.front / w.end); } } // a wave that waits for its next houses goes on at its own pace afterwards
        w.uniforms.uFront.value = w.front; w.uniforms.uAll.value = w.front / w.end;
      }
      return more;
    },
    end() { gone = true; work.clear(); for (const f of c.ends) f(); low.dispose(); parent.remove(root); },
  };
}
