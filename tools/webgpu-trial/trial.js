/* WebGPU trial: one road's scenery, drawn five ways along the same few metres of a ride, taking turns. Made for George's question whether to move the game to WebGPU (2026-12-29). Not part of the game. */
import * as OLD from 'three';
import * as W from 'three/webgpu';
import POSES from './poses.json';
import { loadLevel, buildScene } from './scene.js';
import { webgpuTHREE } from './port.js';
import { createCull } from './cull.js';
import { createFiner } from './finer.js';

export const SIZE = [550, 1050], VERSION = 1; // as his iPhone draws the game
export const WAYS = [
  ['today', 'Today\'s renderer', 'WebGL, three.js 0.160, as the game does it'],
  ['todayFiner', 'Today\'s renderer, trees picked one by one', 'WebGL, but trees out of view are left out one at a time'],
  ['webgpu', 'WebGPU, same work', 'three.js 0.187, nothing else changed'],
  ['webgpuStill', 'WebGPU, still objects recorded once', 'ground, road, houses and power lines are recorded once and replayed'],
  ['webgpuPick', 'WebGPU, the graphics chip picks the plants', 'as above, and the chip itself leaves out plants that are out of view'],
];
/* the light of the game at that hour, read from the running game: three in the afternoon, clear */
const LIGHT = { key: [1.0946711938, .8897920413, .6115067578], dir: [-.5410624797, .6573701006, .5245149606], sky: [.541288865, .7121606382, 1.0451050371], ground: [.1636601266, .1339190921, .0957391903], fog: [.3132476941, .4979421665, .7669470734], density: .00008782578875 };
const now = () => performance.now(), r2 = (v) => Math.round(v * 100) / 100, med = (l) => { const a = [...l].sort((x, y) => x - y); return a.length ? (a[(a.length - 1) >> 1] + a[a.length >> 1]) / 2 : null; }, breathe = () => new Promise((ok) => setTimeout(ok, 30));

function lightOf(T) { const c = (a) => new T.Color(a[0], a[1], a[2]); return { key: c(LIGHT.key), keyDir: new T.Vector3(...LIGHT.dir).normalize(), sky: c(LIGHT.sky), ground: c(LIGHT.ground), night: 0, litFraction: .15 }; }
function lamps(T, scene) { const L = lightOf(T), hemi = new T.HemisphereLight(0xffffff, 0x444444, 2.2), key = new T.DirectionalLight(0xffffff, 1.6); hemi.color.copy(L.sky); hemi.groundColor.copy(L.ground); key.color.copy(L.key); key.position.copy(L.keyDir).multiplyScalar(100); scene.add(hemi, key); }

/* a shape's own columns side by side in one buffer; the plants' columns stay as the game keeps them */
function oneBuffer(group) {
  const made = new Map(); group.traverse((o) => { const g = o.geometry; if (!g) return; const key = g.attributes.position; if (key.isInterleavedBufferAttribute) return;
    const names = Object.keys(g.attributes).filter((n) => !g.attributes[n].isInstancedBufferAttribute); let one = made.get(key);
    if (!one) { const width = names.reduce((s, n) => s + g.attributes[n].itemSize, 0), n = key.count, data = new Float32Array(width * n), buf = new W.InterleavedBuffer(data, width); one = {}; let at = 0; for (const name of names) { const a = g.attributes[name]; for (let i = 0; i < n; i++) for (let q = 0; q < a.itemSize; q++) data[i * width + at + q] = a.getComponent(i, q); one[name] = new W.InterleavedBufferAttribute(buf, a.itemSize, at); at += a.itemSize; } made.set(key, one); }
    for (const n of names) g.setAttribute(n, one[n]); });
}

/* one three.js with its canvas and scene. draw(spot, i): the i-th picture of the ride at a spot, with all the page's own work the game does for it */
async function engine(kind, level, { offscreen = false } = {}) {
  const gpu = kind === 'webgpu', canvas = document.createElement('canvas'); [canvas.width, canvas.height] = SIZE; let R, T, port = null, target = null;
  if (gpu) {
    if (!(navigator.gpu && await navigator.gpu.requestAdapter())) throw new Error('this browser has no WebGPU');
    R = new W.WebGPURenderer({ canvas, antialias: false, powerPreference: 'high-performance' }); await R.init(); R.info.autoReset = false; if (!R.backend.isWebGPUBackend) throw new Error('WebGPU did not start');
    R.outputColorSpace = W.LinearSRGBColorSpace; /* the materials turn to the screen's colours themselves, or three draws every picture twice over */ if (offscreen) R.setRenderTarget(target = new W.RenderTarget(...SIZE));
    const fog = new W.Color(...LIGHT.fog), s = (v) => (v <= .0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - .055); port = webgpuTHREE({ ...lightOf(W), dir: new W.Vector3(...LIGHT.dir).normalize(), fog: { r: s(fog.r), g: s(fog.g), b: s(fog.b) }, density: LIGHT.density }); T = port.THREE;
  } else { T = OLD; R = new T.WebGLRenderer({ canvas, antialias: false, stencil: false, powerPreference: 'high-performance' }); R.info.autoReset = true; }
  R.setPixelRatio(1); R.setSize(...SIZE, false); canvas.style.cssText = 'height:100%;max-width:100%;display:block;margin:auto';
  const made = await buildScene(T, level, lightOf(T)), { scene } = made; lamps(T, scene); const fogC = new T.Color(...LIGHT.fog);
  if (gpu) { const s = fogC.clone().convertLinearToSRGB(); scene.background = s; } else { scene.fog = new T.FogExp2(fogC, LIGHT.density); scene.background = fogC; }
  const camera = new T.PerspectiveCamera(60, SIZE[0] / SIZE[1], .3, 58000), focus = { x: 0, y: 0, z: 0, eye: camera.position, camera, alpha: 1 }, still = gpu ? new W.BundleGroup() : null; let cull = null, finer = null, id = '';
  const pose = (p) => { camera.position.set(p[0], p[1], p[2]); camera.quaternion.set(p[3], p[4], p[5], p[6]); if (camera.fov !== p[7]) { camera.fov = p[7]; camera.updateProjectionMatrix(); } camera.updateMatrixWorld(); focus.x = p[8]; focus.y = p[9]; focus.z = p[10]; };
  async function settle(p) { const t = now(); let calm = 0; while (now() - t < 20000 && calm < 6) { pose(p); const was = made.trees?.off; if (made.trees) made.trees.off = false; const more = made.update(focus); if (made.trees) made.trees.off = was; calm = more || !made.trees || !made.brush ? 0 : calm + 1; await new Promise((ok) => setTimeout(ok, 15)); } }
  await settle(POSES[0].poses[0]); await Promise.all([...level.pictures?.(made) || []]);
  const plants = [made.find('dress-trees'), made.find('brush')];
  if (gpu) {
    const parts = [made.scene.children.find((o) => o.name === 'city'), made.houses, made.roads.group, made.edge?.group, made.power?.group].filter(Boolean); scene.add(plants[1]); still.name = 'still'; for (const p of parts) still.add(p); scene.add(still); still.isBundleGroup = false;
    cull = createCull({ renderer: R, made, scene, port }); const chip = new W.BundleGroup(); chip.add(cull.group); chip.visible = false; scene.add(chip); cull.bundle = chip;
    oneBuffer(plants[0]); // the detailed trees read 11 buffers, WebGPU promises 8
  } else finer = createFiner({ THREE: T, made });
  const loose = new Map(), gl = gpu ? null : R.getContext(), px = new Uint8Array(4);
  function use(way) {
    id = way; finer?.off(); const pick = way === 'webgpuPick', rec = way === 'webgpuStill' || pick; made.trees.off = pick; for (const g of plants) g.visible = !pick; if (!gpu) return;
    still.isBundleGroup = rec; still.traverse((o) => { if (o.isMesh || o.isLine) { if (!loose.has(o)) loose.set(o, o.frustumCulled); o.frustumCulled = rec ? false : loose.get(o); } }); still.needsUpdate = true; cull.bundle.visible = pick; cull.bundle.needsUpdate = true;
  }
  function draw(p) { pose(p); made.update(focus); if (id === 'todayFiner') finer.run(camera, camera.position); if (gpu) { port.tick(); if (id === 'webgpuPick') cull.run(camera, camera.position); R.info.reset(); } R.render(scene, camera); }
  const done = () => (gpu ? R.backend.device.queue.onSubmittedWorkDone() : gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px));
  async function pixels(p) { draw(p); if (gpu) { await done(); return new Uint8Array(await R.readRenderTargetPixelsAsync(target, 0, 0, ...SIZE)); } const q = new Uint8Array(SIZE[0] * SIZE[1] * 4); gl.readPixels(0, 0, ...SIZE, gl.RGBA, gl.UNSIGNED_BYTE, q); return q; }
  return { kind, gpu, R, T, canvas, made, scene, camera, cull, use, draw, done, settle, pixels, info: () => ({ calls: R.info.render.drawCalls ?? R.info.render.calls, triangles: R.info.render.triangles }) };
}

export async function start({ base, say = () => {}, slot, offscreen = false, only = null }) {
  say('Loading the road'); const level = await loadLevel(base), out = { engines: {}, failed: [] };
  for (const kind of ['webgl', 'webgpu']) { if (only && only !== kind) continue; say(kind === 'webgl' ? 'Building the road for today\'s renderer' : 'Building the road for WebGPU'); await breathe(); try { const t = now(), E = out.engines[kind] = await engine(kind, level, { offscreen }); E.readyMs = Math.round(now() - t); } catch (e) { console.error(e); out.failed.push({ kind, why: String(e?.message || e).slice(0, 300) }); } }
  return out;
}
const engineOf = (S, way) => S.engines[way.startsWith('webgpu') ? 'webgpu' : 'webgl'];

/** The timing. Each round every way draws the same 24 pictures of the ride at a spot; the ways take turns, there and back. hidden(): how often the page was away or turned. */
export async function measure(S, { slot, say = () => {}, rounds = 8, warm = 350, hidden = () => 0, ready = async () => {}, poses: few = 99, spots: some = 99, step = () => {} }) {
  const ways = WAYS.filter(([w]) => engineOf(S, w)), spots = []; let first = {};
  for (const { m, poses: all } of POSES.slice(0, some)) {
    const poses = all.slice(0, few);
    say(`${m} m down the road: getting ready`); for (const E of Object.values(S.engines)) await E.settle(poses[0]);
    const got = ways.map(([id]) => ({ id, ms: [], cpu: [], n: null })); let k = 0;
    while (k < rounds) {
      const seen = hidden(), turn = [];
      for (const g of k % 2 ? [...got].reverse() : got) {
        await ready(); const E = engineOf(S, g.id); if (slot.firstChild !== E.canvas) slot.replaceChildren(E.canvas); say(`${m} m down the road, round ${k + 1} of ${rounds}: ${WAYS.find((w) => w[0] === g.id)[1]}`); E.use(g.id); await breathe();
        const t = now(); E.draw(poses[0]); await E.done(); first[g.id] ??= r2(now() - t); g.n ||= E.info();
        const w = now(); do { for (let i = 0; i < 6; i++) E.draw(poses[i % poses.length]); await E.done(); } while (now() - w < warm); // a phone's chip runs slowly until it is asked for much
        const a = now(); for (const p of poses) E.draw(p); const b = now(); await E.done(); turn.push([g, (now() - a) / poses.length, (b - a) / poses.length]);
      }
      if (hidden() !== seen) continue; for (const [g, ms, cpu] of turn) { g.ms.push(ms); g.cpu.push(cpu); } k++; step((spots.length + k / rounds) / Math.min(some, POSES.length));
    }
    spots.push({ m, ways: got.map((g) => ({ id: g.id, ms: r2(med(g.ms)), swing: r2(Math.max(...g.ms) - Math.min(...g.ms)), cpu: r2(med(g.cpu)), all: g.ms.map(r2), ...g.n })) });
  }
  return { what: 'WebGPU trial, Old San Marcos', version: VERSION, size: SIZE.join('x'), pictures: Math.min(few, POSES[0].poses.length), first, failed: S.failed, ready: Object.fromEntries(Object.entries(S.engines).map(([k, E]) => [k, E.readyMs])), ways: ways.map(([id, name]) => ({ id, name })), spots };
}
/** How the ways compare with today, over all spots: each round against today's of the same round, so that a chip that changes speed counts for both. */
export function verdict(R) {
  return R.ways.map(({ id, name }) => { const ms = [], share = []; for (const s of R.spots) { const t = s.ways.find((w) => w.id === R.ways[0].id), w = s.ways.find((q) => q.id === id); ms.push(w.ms); w.all.forEach((v, k) => share.push(v / t.all[k])); } share.sort((a, b) => a - b); const at = (q) => share[Math.min(share.length - 1, Math.floor(q * share.length))]; return { id, name, ms: r2(ms.reduce((a, b) => a + b, 0) / ms.length), worst: Math.max(...ms), share: r2(med(share)), low: r2(at(.1)), high: r2(at(.9)) }; });
}
/** What stood on the screen, way by way at one place: the share of points that differ from today's picture by more than 10 of 255, and the pictures at half size. */
export async function compare(S, k = 1) {
  const p = POSES[k].poses[12], out = [], big = document.createElement('canvas'); [big.width, big.height] = SIZE; const c = big.getContext('2d', { willReadFrequently: true }); let first = null;
  for (const [id] of WAYS) { const E = engineOf(S, id); if (!E) continue; await E.settle(p); E.use(id); E.draw(p); await E.done(); E.draw(p); c.clearRect(0, 0, ...SIZE); c.drawImage(E.canvas, 0, 0); /* in the same go: the browser may empty the canvas after it */
    const d = c.getImageData(0, 0, ...SIZE).data, small = document.createElement('canvas'); [small.width, small.height] = SIZE.map((v) => v / 2); small.getContext('2d').drawImage(big, 0, 0, small.width, small.height); let off = 0; if (first) for (let i = 0; i < d.length; i += 4) if (Math.max(Math.abs(d[i] - first[i]), Math.abs(d[i + 1] - first[i + 1]), Math.abs(d[i + 2] - first[i + 2])) > 10) off++; first ||= d; out.push({ id, off: r2(400 * off / d.length), jpg: small.toDataURL('image/jpeg', .7) }); }
  return out;
}
export { POSES };
