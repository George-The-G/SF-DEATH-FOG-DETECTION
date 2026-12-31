/* The WebGPU port (site/v3/gpu): its translator on small shaders, the room it hands out in shared buffers, and that nobody gets it without asking. Pictures are compared in a browser: tools/gpu/shots.cjs. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { preprocess, parse } from '../../site/v3/gpu/glsl.js';
import { toWGSL, LOWEST } from '../../site/v3/gpu/wgsl.js';
import { toGLSL } from '../../site/v3/gpu/fallback.js';
import { createRoom, createPools, keepShared } from '../../site/v3/gpu/pool.js';
import { GPU, createRenderer, fallBack } from '../../site/v3/gpu/index.js';
import { CHUNKS, LIB } from '../../site/v3/gpu/chunks.js';
import { KIND } from '../../site/v3/gpu/bridge.js';

const outside = (n, g) => (g && g.kind !== 'const' && g.kind ? { type: g.type, code: `in_${n}` } : n === 'gl_FragColor' ? { type: 'vec4', code: 'colour' } : null);
const both = (text) => { const tree = () => parse(preprocess(text)); return [toWGSL(tree(), { outside, stage: 'fragment' }), toGLSL(tree(), { outside })]; };

test('without a way the page gets the renderer it always had, and every page asks for its way before anything loads', async () => {
  class Old { constructor(o) { this.o = o; } } assert.equal(GPU, false); const r = await createRenderer({ WebGLRenderer: Old }, { a: 1 }); assert.ok(r instanceof Old); assert.equal(r.o.a, 1); assert.equal(fallBack('x'), false);
  for (const page of ['index.html', 'game.html']) {
    const s = readFileSync(new URL(`../../site/v3/${page}`, import.meta.url), 'utf8'), line = s.split('\n').filter((l) => l.includes('gpu/map.js')); assert.equal(line.length, 1); assert.ok(s.indexOf('gpu/map.js') < s.indexOf('"importmap"'), 'the first map wins');
    assert.match(line[0], /^<script src="gpu\/map\.js"><\/script>$/);
  }
});
test('every page takes WebGPU by itself where the browser has it, a device where it failed not for a week', () => {
  const code = readFileSync(new URL('../../site/v3/gpu/map.js', import.meta.url), 'utf8');
  const way = (search, { gpu = {}, failed = null } = {}) => { const made = [], node = () => ({ after(e) { made.push(e); } }), window = {}; new Function('window', 'location', 'navigator', 'localStorage', 'document', code)(window, { search }, { gpu }, { getItem: () => failed }, { currentScript: { src: 'https://x/v3/gpu/map.js?v=1', ...node() }, createElement: node }); assert.equal(made.some((e) => e.type === 'importmap'), !!window.__gpu, 'a new three.js only with a way'); return window.__gpu; };
  assert.equal(way('?beta=1'), 'auto'); assert.equal(way('?beta=1', { gpu: null }), ''); assert.equal(way('?beta=1', { failed: String(Date.now() - 1000) }), ''); assert.equal(way('?beta=1', { failed: String(Date.now() - 8 * 864e5) }), 'auto');
  assert.equal(way('?beta=1', { failed: 'chosen' }), '', 'chosen in the settings: for good'); assert.equal(way('?beta=1&gpu=1', { failed: 'chosen' }), '1');
  assert.equal(way(''), 'auto'); assert.equal(way('?gpu=0'), ''); assert.equal(way('', { gpu: null }), ''); assert.equal(way('?bench=1'), ''); assert.equal(way('?track=a', { failed: 'chosen' }), ''); assert.equal(way('?beta=1&gpu=0'), ''); assert.equal(way('?gpu=1'), '1'); assert.equal(way('?gpu=1', { failed: String(Date.now()) }), '1'); assert.equal(way('?beta=1&gpu=webgl'), 'webgl');
  assert.equal(way('?beta=1&play=clouds'), ''); assert.equal(way('?beta=1&bench=1'), ''); assert.equal(way('?beta=1&bench=ride'), 'auto');
});
test('WebGPU that was not asked for and does not start: remembered, and the page starts again', async () => {
  const had = {}, put = (o) => { for (const k in o) { if (!(k in had)) had[k] = Object.getOwnPropertyDescriptor(globalThis, k); Object.defineProperty(globalThis, k, { value: o[k], configurable: true, writable: true }); } };
  const kept = new Map(); let loads = 0, to = null; const location = { href: 'https://x/v3/?beta=1', reload: () => loads++, replace: (u) => { to = u; } };
  try {
    put({ __gpu: 'auto', location, navigator: { gpu: { requestAdapter: async () => null } }, localStorage: { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, String(v)) }, console: { ...console, warn() {} } });
    const I = await import('../../site/v3/gpu/index.js?auto'); assert.equal(I.GPU, true); I.createRenderer({}, {}); await new Promise((r) => setTimeout(r, 20)); assert.equal(loads, 1); assert.ok(Date.now() - kept.get('deathfog.nogpu') < 5000);
    assert.equal(I.fallBack('x'), true); assert.equal(loads, 1, 'the page leaves once');
    const page = async (name, o) => { put(o); to = null; loads = 0; return import(`../../site/v3/gpu/index.js?${name}`); }, blocked = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); }, removeItem() { throw new Error('blocked'); } }, box = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, String(v)), removeItem: (k) => kept.delete(k) };
    assert.equal((await page('blocked', { localStorage: blocked })).fallBack('x'), true); assert.deepEqual([loads, to], [0, 'https://x/v3/?beta=1&gpu=0']);
    kept.clear(); assert.equal((await page('once', { localStorage: box })).fallBack('x', true), true); assert.deepEqual([kept.size, to], [0, 'https://x/v3/?beta=1&gpu=0'], 'a failed download: this visit only');
    const S = (await page('straws', {})).straws(3); for (const _ of [1, 2, 3]) assert.equal(S.bad('e'), false); S.good(); for (const _ of [1, 2, 3]) assert.equal(S.bad('e'), false); assert.equal(loads, 0); assert.equal(S.bad('e'), true); assert.equal(loads, 1);
    assert.equal(I.engine, null, 'no choice where the page offers none'); kept.clear();
    let E = (await page('pick', { __gpuPick: true })).engine; assert.equal(E.get(), 'new'); E.set('new'); assert.equal(loads, 0); E.set('old'); assert.deepEqual([kept.get('deathfog.nogpu'), loads], ['chosen', 1]);
    location.href = 'https://x/v3/?beta=1&gpu=0'; E = (await page('back', { __gpu: '' })).engine; assert.equal(E.get(), 'old'); E.set('new'); assert.deepEqual([kept.size, to], [0, 'https://x/v3/?beta=1'], 'the word in the address would win, so it goes');
  } finally { for (const k in had) if (had[k]) Object.defineProperty(globalThis, k, had[k]); else delete globalThis[k]; }
});
test('conditions of the preprocessor are worked out, and loops of three.js unrolled', () => {
  const s = preprocess('#define A 2\n#if A > 1 && defined( B )\nyes\n#elif A == 2\nmaybe\n#else\nno\n#endif\n#include <x>', { B: '' }, { x: 'chunk A' }); assert.match(s, /yes/); assert.doesNotMatch(s, /maybe|\bno\b/); assert.match(s, /chunk 2/);
});
test('GLSL becomes WGSL: mixed whole numbers and floats, swizzles that are written to, out parameters, mod', () => {
  const [w, g] = both(`uniform float k; uniform vec3 tint; varying vec2 vUv;
    void split(in float a, out float b, inout vec2 c) { b = a * 2.; c.x += b; }
    float pick(float a) { return a > .5 ? mod(a, .3) : 0.; }
    void main() { vec2 p = vUv; float b; split(k, b, p); for (int i = 0; i < 3; i++) { if (i == 1) continue; p.yx = p.xy * float(i); } vec4 c = vec4(tint, 1); c.rgb *= pick(b) + p.x; gl_FragColor = c; }`);
  assert.match(w.code, /mod_float/); assert.match(w.code, /ptr<function/); assert.match(w.code, /in_tint/); assert.doesNotMatch(w.code, /\?|undefined|\bvec4\(/); assert.match(g.code, /in_tint/); assert.match(g.code, /colour/); assert.equal((w.code.match(/{/g) || []).length, (w.code.match(/}/g) || []).length);
});
test('clouds: the depth of a smoothed pixel is the one WebGL takes, and a function that is handed a texture is written once a texture', () => {
  const tex = { uDeep: { type: 'sampler2D', code: 'deep', sampler: 'deep_s', depth: true, many: true, flip: true }, uA: { type: 'sampler3D', code: 'volA', sampler: 'volA_s', flat: true }, uB: { type: 'sampler3D', code: 'volB', sampler: 'volB_s', flat: true } };
  const w = toWGSL(parse(preprocess(`precision highp sampler3D; uniform sampler2D uDeep; uniform sampler3D uA, uB; float thick(sampler3D v, vec3 p) { return p.x > .5 ? texture(v, p).r : 0.; }
    void main() { float d = texelFetch(uDeep, ivec2(gl_FragCoord.xy), 0).r; gl_FragColor = vec4(thick(uA, vec3(d)), thick(uB, vec3(d)), d, 1.); }`)), { outside: (n, g) => tex[n] || (n === 'gl_FragCoord' ? { type: 'vec4', code: 'at' } : outside(n, g)), stage: 'fragment' }).code;
  assert.match(w, new RegExp(`textureLoad\\(deep, .*, ${LOWEST}\\)`)); assert.match(w, /textureSampleLevel\(volA/); assert.match(w, /textureSampleLevel\(volB/); assert.doesNotMatch(w, /undefined|sampler3D/);
});
test('a word the translator does not know stops it, instead of drawing something else', () => { assert.throws(() => both('void main() { gl_FragColor = nothing(1.); }')); });
test('the shaders it starts from are complete: every part they ask for is there', () => {
  for (const s of [...Object.values(LIB).flatMap((l) => [l.vertexShader, l.fragmentShader]), ...Object.values(CHUNKS)]) for (const m of s.matchAll(/#include +<(\w+)>/g)) assert.ok(CHUNKS[m[1]] !== undefined, m[1]);
});
test('every kind of material the game makes can be drawn: the board on the skater page was of one that WebGPU did not know, and was not there', () => {
  const root = new URL('../../site/v3/', import.meta.url), used = new Map(); for (const f of readdirSync(root, { recursive: true })) if (/\.js$/.test(f)) for (const m of readFileSync(new URL(f.replaceAll('\\', '/'), root), 'utf8').matchAll(/new [\w.]*?\b(\w+Material)\(/g)) if (!/^((Raw)?Shader|Line)Material$|Node/.test(m[1])) /* those bring their own shader */ used.set(m[1], f);
  assert.ok(used.has('MeshPhongMaterial') && used.size > 4, 'they are found'); for (const [k, f] of used) assert.ok(LIB[KIND[k]], `${k} in ${f}: add it to KIND in gpu/bridge.js and to tools/gpu/chunks.mjs`);
});
test('room in a shared buffer: nothing overlaps, and what is given back is joined again', () => {
  const R = createRoom(1000), live = new Map(); let seed = 5; const dice = (n) => (seed = seed * 16807 % 2147483647) % n;
  for (let i = 0; i < 3000; i++) {
    if (dice(5) < 3) { const n = 1 + dice(60), at = R.take(n); if (at < 0) continue; for (const [a, k] of live) assert.ok(at + n <= a || a + k <= at); assert.ok(at + n <= R.size); live.set(at, n); } else if (live.size) { const [a, n] = [...live][dice(live.size)]; live.delete(a); R.give(a, n); }
    if (i === 1500) R.grow(1500);
  }
  for (const [a, n] of live) R.give(a, n); assert.equal(R.take(1500), 0); assert.equal(R.take(1), -1);
});

let THREE = null; for (const p of [process.env.THREE_PATH, 'three'].filter(Boolean)) try { THREE = await import(p); break; } catch { /* not installed */ }
test('shared buffers: each thing finds its own numbers, also when two share a list, when a colour comes later, and after a long time out of sight', { skip: !THREE && 'three is not installed (set THREE_PATH)' }, () => {
  const seen = [], renderer = { _attributes: { delete() {} }, backend: { _draw() {} }, _renderObjects() {}, _currentRenderObjectFunction(q) { seen.push(q); } }; createPools(THREE, renderer);
  const mat = new THREE.MeshBasicMaterial(), I = (v, n = 1) => new THREE.InstancedBufferAttribute(new Float32Array(v), n), item = (o) => ({ object: o, geometry: o.geometry, material: o.material, group: null, groupOrder: 0 });
  const draw = (...things) => { seen.length = 0; renderer._renderObjects(things.map(item), null, {}, null); };
  const has = (o, name, values) => { const q = seen.find((k) => k.gpuKind.list.some((i) => i.object === o)), s = q.gpuKind.list.find((i) => i.object === o).gpuSlot, a = name === 'instanceColor' ? q.instanceColor : q.geometry.attributes[name]; assert.ok(a, `${name} is there`); for (let i = 0; i < s.n; i++) for (let j = 0; j < values.length / s.n; j++) assert.equal(a.array[(s.at + i) * a.itemSize + j], values[i * values.length / s.n + j], name); };
  const at = I([1, 2, 3]), shape = (b) => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3)); g.setAttribute('aAt', at); g.setAttribute('aSize', I(b)); g.instanceCount = 3; const m = new THREE.Mesh(g, mat); m.updateMatrixWorld(); return m; };
  const A = shape([4, 5, 6]), B = shape([7, 8, 9]); for (let i = 0; i < 3; i++) { draw(A, B); has(A, 'aSize', [4, 5, 6]); has(B, 'aSize', [7, 8, 9]); has(A, 'aAt', [1, 2, 3]); has(B, 'aAt', [1, 2, 3]); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3)); const home = I([5, 6]); g.setAttribute('aHome', home);
  const M = new THREE.InstancedMesh(g, mat, 2), many = Array.from({ length: 5 }, () => new THREE.InstancedMesh(g, mat, 2)); draw(M); M.instanceColor = I([1, 0, 0, 0, 1, 0], 3); draw(M); has(M, 'instanceColor', [1, 0, 0, 0, 1, 0]); has(M, 'aHome', [5, 6]);
  draw(M, ...many); for (let i = 0; i < 1300; i++) draw(M); draw(M, ...many); for (const m of [M, ...many]) has(m, 'aHome', [5, 6]); draw(A, B); has(A, 'aSize', [4, 5, 6]); has(B, 'aSize', [7, 8, 9]);
});
test('shared buffers: a thing that moves all the time is drawn on its own, not laid out anew for each picture, and joins the others when it stands still', { skip: !THREE && 'three is not installed (set THREE_PATH)' }, () => {
  let shared = [], alone = []; const made = new Set(), renderer = { _attributes: { delete() {} }, backend: { _draw() {} }, _renderObjects(list) { alone.push(...list.map((i) => i.object)); }, _currentRenderObjectFunction(q) { made.add(q); shared.push(...q.gpuKind.list.map((i) => i.object)); } }; createPools(THREE, renderer);
  const mat = new THREE.MeshBasicMaterial(), g = new THREE.BoxGeometry(), [still, mover, twin] = [0, 1, 2].map((x) => { const m = new THREE.Mesh(g, mat); m.position.x = x; m.updateMatrixWorld(); return m; }), all = [still, mover, twin]; // three of one shape: standing apart is no move
  const draw = () => { shared = []; alone = []; renderer._renderObjects(all.map((o) => ({ object: o, geometry: g, material: mat, group: null, groupOrder: 0 })), null, {}, null); assert.deepEqual(new Set([...shared, ...alone]), new Set(all)); assert.equal(shared.length + alone.length, 3, 'each once'); };
  for (let i = 0; i < 100; i++) draw(); assert.equal(alone.length, 0); assert.equal(made.size, 3);
  for (let i = 0; i < 300; i++) { mover.position.y += 0.01; mover.updateMatrixWorld(); draw(); } assert.deepEqual(alone, [mover]); assert.ok(made.size < 12, `${made.size} made`);
  for (let i = 0; i < 200; i++) draw(); assert.equal(alone.length, 0);
});

test('a level that loses the graphics chip starts again twice and says so, and then stops with a button', async () => {
  const kept = globalThis, had = {}, box = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
  let loads = 0; const made = [], node = (tag) => ({ tag, style: {}, listeners: {}, setAttribute() {}, append() {}, remove() { this.gone = true; }, focus() {} }), body = { append: (e) => made.push(e) };
  const fake = { localStorage: box(), sessionStorage: box(), location: { reload: () => loads++ }, document: { hidden: false, body, createElement: node, addEventListener() {} }, setTimeout: (f, ms) => { if (ms < 5000) f(); } };
  for (const k in fake) { had[k] = Object.getOwnPropertyDescriptor(kept, k); Object.defineProperty(kept, k, { value: fake[k], configurable: true, writable: true }); }
  try {
    const { watchLost } = await import('../../site/v3/gpu/lost.js'), visit = (o = {}) => { let lost, words = ''; const start = { hidden: true, classList: { add() {} }, button: null, querySelector() { return this.button; }, querySelectorAll: () => [], append(b) { this.button = b; } }, said = made.length; watchLost({ canvas: { addEventListener: (_, f) => { lost = f; } }, box: start, say: (t) => { words = t; }, ...o }); const told = made.length > said; lost(); return { told, words, start }; };
    const a = visit(); assert.deepEqual([a.told, loads], [false, 1]); const b = visit(); assert.deepEqual([b.told, loads], [true, 2]);
    const c = visit(); assert.deepEqual([c.told, loads, c.start.hidden], [true, 2, false]); assert.match(c.words, /keeps losing/); c.start.button.onclick(); assert.equal(loads, 3);
    let gone = 0; visit({ unseen: () => true, gone: () => gone++ }); assert.deepEqual([gone, loads], [1, 3]); // it only waited under the map
    fake.localStorage.getItem = () => { throw new Error('blocked'); }; assert.match(visit().words, /keeps losing/); assert.equal(loads, 3);
  } finally { for (const k in had) if (had[k]) Object.defineProperty(kept, k, had[k]); else delete kept[k]; }
});
test('numbers that shapes share stay on the graphics card when one of the shapes goes', () => {
  const gone = [], renderer = { _geometries: { attributes: { delete: (a) => gone.push(a.name) } }, backend: { getBufferAttribute: (a) => a } }; keepShared(renderer);
  const corners = { name: 'corners' }, places = { name: 'places', isInstancedBufferAttribute: true }, tint = { name: 'tint', isInstancedBufferAttribute: true }, thing = (object, attributes) => ({ object, geometry: { attributes }, getAttributes: () => [corners, places, tint] });
  renderer._geometries.deleteNodeAttributes(thing({ gpuKind: {} }, {})); assert.deepEqual(gone, []); // drawn together: all of it belongs to others too
  renderer._geometries.deleteNodeAttributes(thing({}, { tint })); assert.deepEqual(gone, ['places']); // its corners were taken off before it went, so they are somebody else's
});
