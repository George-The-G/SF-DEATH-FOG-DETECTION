/* Clouds trial: the game's own clouds over Old San Marcos in thick fog, drawn by today's WebGL, by WebGPU and by the WebGL fallback of three's new renderer. All three get the same finished picture of the road with its
   depth (taken once from today's renderer), so what is timed is the clouds alone. Made for George's "start with the clouds" (2026-12-29). Not part of the game. */
import * as OLD from 'three';
import * as W from 'three/webgpu';
import POSES from '../poses.json';
import { loadLevel, buildScene } from '../scene.js';
import { createPlaceClouds } from '../../../site/v3/clouds/anywhere.js';
import { madeUp } from '../../../site/v3/clouds/madeup.js';
import { createSky } from '../../../site/v3/game/render/sky.js';
import { VIEW_EX } from '../../../site/v3/game/render/scale.js';
import { portTHREE, likeWebGL } from './pass.js';

export const SIZE = [550, 1050], VERSION = 1, PICTURES = 8;
export const WAYS = [['today', 'Today\'s renderer'], ['webgpu', 'WebGPU'], ['fallback', 'WebGL fallback of the new renderer']];
const WHEN = Date.UTC(2026, 11, 28, 23, 0), now = () => performance.now(), nap = (ms) => new Promise((ok) => setTimeout(ok, ms)); // three in the afternoon
const road = (k) => POSES[k].poses.slice(0, PICTURES);
/* where the camera is and how high the fog reaches (m above the sea) */
export const VIEWS = [
  { id: 'street', name: 'On the road, in the fog', poses: road(3), sea: (y) => y + 90 },
  { id: 'edge', name: 'On the road, above the fog', poses: road(1), sea: (y) => y - 120 },
  { id: 'above', name: 'From above', poses: road(1).map((p, i) => { const q = new OLD.Quaternion().setFromEuler(new OLD.Euler(-.42, 2.2, 0, 'YXZ')); return [p[0] + i * 3, p[1] + 900, p[2] + i * 2, q.x, q.y, q.z, q.w, 60, p[8], p[9], p[10]]; }), sea: (y) => y - 60 },
];
const aim = (camera, p) => { camera.position.set(p[0], p[1], p[2]); camera.quaternion.set(p[3], p[4], p[5], p[6]); if (camera.fov !== p[7]) { camera.fov = p[7]; camera.updateProjectionMatrix(); } camera.updateMatrixWorld(); };
const eye = () => [60, SIZE[0] / SIZE[1], .3, 58000];

/** Today's renderer takes the pictures: color as the screen has it, and depth 0..1, first row at the bottom. */
async function photos(level, say) {
  const T = OLD, R = new T.WebGLRenderer({ antialias: false }); R.setPixelRatio(1); R.setSize(...SIZE, false); const scene0 = { night: 0, litFraction: .15, key: new T.Color(1.0946711938, .8897920413, .6115067578), keyDir: new T.Vector3(-.5410624797, .6573701006, .5245149606).normalize(), sky: new T.Color(.541288865, .7121606382, 1.0451050371), ground: new T.Color(.1636601266, .1339190921, .0957391903) };
  const made = await buildScene(T, level, scene0), camera = new T.PerspectiveCamera(...eye()), { scene } = made, sky = createSky({ THREE: T, scene, camera, renderer: R, starsUrl: new URL('stars.bin', level.base).href, quality: 'low', place: { lat: level.meta.lat, lon: level.meta.lon } }); sky.setClear(true); sky.setBright(true); sky.setTime(WHEN); await sky.ready; sky.setFog(.1);
  const depth = new T.DepthTexture(...SIZE); depth.type = T.UnsignedIntType; const rt = new T.WebGLRenderTarget(...SIZE, { depthTexture: depth, type: T.UnsignedByteType, colorSpace: T.SRGBColorSpace }), pack = new T.WebGLRenderTarget(...SIZE, { depthBuffer: false });
  const q = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({ uniforms: { d: { value: depth } }, vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: 'varying vec2 u; uniform highp sampler2D d; void main(){ highp float v = min(texture2D(d, u).r, .99999994) * 255.; highp float a = floor(v), b = floor(fract(v) * 255.), c = floor(fract(fract(v) * 255.) * 255.); gl_FragColor = vec4(a, b, c, texture2D(d, u).r >= 1. ? 255. : 0.) / 255.; }', depthTest: false })), qs = new T.Scene(); q.frustumCulled = false; qs.add(q); const oc = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1), n = SIZE[0] * SIZE[1], out = {};
  for (const v of VIEWS) {
    say(`Taking pictures of the road: ${v.name.toLowerCase()}`); const f = (p) => ({ x: p[8], y: p[9], z: p[10], eye: camera.position, camera, alpha: 1 }), t = now(); let calm = 0; while (now() - t < 15000 && calm < 6) { aim(camera, v.poses[0]); calm = made.update(f(v.poses[0])) ? 0 : calm + 1; await nap(15); }
    out[v.id] = v.poses.map((p) => { aim(camera, p); made.update(f(p)); sky.update(now()); R.setRenderTarget(rt); R.render(scene, camera); const color = new Uint8Array(n * 4), b = new Uint8Array(n * 4), d = new Float32Array(n); R.readRenderTargetPixels(rt, 0, 0, ...SIZE, color); R.setRenderTarget(pack); R.render(qs, oc); R.readRenderTargetPixels(pack, 0, 0, ...SIZE, b); for (let i = 0; i < n; i++) { d[i] = b[i * 4 + 3] ? 1 : (b[i * 4] + (b[i * 4 + 1] + b[i * 4 + 2] / 255) / 255) / 255; color[i * 4 + 3] = 255; } return { color, d }; });
  }
  const light = JSON.parse(JSON.stringify(sky.dome)); R.setRenderTarget(null); R.dispose(); R.forceContextLoss?.(); return { out, light };
}

async function engine(kind, level, shots, { offscreen, passes, onMissing }) {
  const old = kind === 'today', gpu = kind === 'webgpu', canvas = document.createElement('canvas'); [canvas.width, canvas.height] = SIZE; canvas.style.cssText = 'height:100%;max-width:100%;display:block;margin:auto'; let R, T, target = null;
  if (old) { T = OLD; if (globalThis.__shaders) T = { ...OLD, ShaderMaterial: class extends OLD.ShaderMaterial { constructor(p) { super(p); globalThis.__shaders.push({ fs: p.fragmentShader, defines: p.defines || {} }); } } }; R = new OLD.WebGLRenderer({ canvas, antialias: false, stencil: false, powerPreference: 'high-performance' }); }
  else { if (gpu && !(navigator.gpu && await navigator.gpu.requestAdapter())) throw new Error('this browser has no WebGPU'); R = new W.WebGPURenderer({ canvas, antialias: false, powerPreference: 'high-performance', forceWebGL: !gpu }); await R.init(); if (gpu !== !!R.backend.isWebGPUBackend) throw new Error(gpu ? 'WebGPU did not start' : 'the fallback did not start'); R.outputColorSpace = W.LinearSRGBColorSpace; likeWebGL(R); T = portTHREE({ gpu, passes, onMissing }); }
  R.setPixelRatio(1); R.setSize(...SIZE, false); if (offscreen && gpu) target = new W.RenderTarget(...SIZE);
  /* the photo as the scene: one triangle that writes color and depth */
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(...eye()), geo = new T.BufferGeometry(); geo.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)); let mat, set; const [w, h] = SIZE;
  if (old) { const u = { c: { value: null }, d: { value: null } }; mat = new OLD.ShaderMaterial({ uniforms: u, vertexShader: 'void main(){ gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: 'uniform sampler2D c; uniform highp sampler2D d; void main(){ ivec2 p = ivec2(gl_FragCoord.xy); gl_FragColor = texelFetch(c, p, 0); gl_FragDepth = texelFetch(d, p, 0).r; }', depthFunc: OLD.AlwaysDepth }); set = (p) => { u.c.value = p.c; u.d.value = p.d; }; }
  else { const { TSL } = W, pos = TSL.positionGeometry, blank = new W.DataTexture(new Float32Array(4), 1, 1, W.RedFormat, W.FloatType), at = TSL.varying(pos.xy.mul(.5).add(.5)), c = TSL.texture(shots.first.c, at), d = TSL.texture(shots.first.d, at); void blank; mat = new W.NodeMaterial(); mat.vertexNode = TSL.vec4(pos.xy, 0, 1); mat.fragmentNode = c; mat.depthNode = d.r; mat.depthFunc = W.AlwaysDepth; mat.side = W.DoubleSide; mat.blending = W.NoBlending; set = (p) => { c.value = p.c; d.value = p.d; }; }
  const mesh = new T.Mesh(geo, mat); mesh.frustumCulled = false; scene.add(mesh);
  const gl = gpu ? null : R.getContext(), px = new Uint8Array(4), rt = () => R.setRenderTarget(target); let clouds = null, view = null;
  const tex = (s) => { const c = new T.DataTexture(s.color, w, h, T.RGBAFormat, T.UnsignedByteType), d = new T.DataTexture(s.d, w, h, T.RedFormat, T.FloatType); c.colorSpace = T.SRGBColorSpace; for (const t of [c, d]) { t.minFilter = t.magFilter = T.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true; } return { c, d }; };
  let pics = [];
  async function show(v) { // a view: its photos and its weather
    view = v; for (const p of pics) { p.c.dispose(); p.d.dispose(); } pics = shots.out[v.id].map(tex); const day = (place) => madeUp('sea', { ...place, sea: v.sea(v.poses[0][10] === undefined ? 0 : v.ground) });
    if (!clouds) clouds = await createPlaceClouds({ THREE: T, renderer: R, scene, camera, EX: VIEW_EX, isTouch: true, meta: level.meta, first: day, hiDist: true, q: new URLSearchParams() }); else clouds.swap(day(clouds.place));
    const t = now(); let n = 0; while (now() - t < 20000 && n < 3) { draw(0); n = clouds.fog.oneSky && /every|refin|still/.test(clouds.fog.info?.() || clouds.fog.phase || 'every') ? n + 1 : 0; await nap(60); } return n >= 3;
  }
  function draw(i) { aim(camera, view.poses[i]); set(pics[i]); rt(); clouds.render(WHEN, shots.light, 0); }
  const done = () => (gpu ? R.backend.device.queue.onSubmittedWorkDone() : gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px));
  async function pixels(i) { draw(i); if (target) { await done(); const raw = new Uint8Array((await R.readRenderTargetPixelsAsync(target, 0, 0, ...SIZE)).buffer), s = raw.length === w * h * 4 ? w * 4 : Math.ceil(w * 4 / 256) * 256, q = new Uint8Array(w * h * 4); for (let y = 0; y < h; y++) q.set(raw.subarray(y * s, y * s + w * 4), y * w * 4); return q; } const f = new Uint8Array(w * h * 4), q = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, f); for (let y = 0; y < h; y++) q.set(f.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4); return q; } // first row on top
  return { kind, gpu, R, canvas, show, draw, done, pixels, get clouds() { return clouds; } };
}

export async function start({ base, passes = {}, say = () => {}, offscreen = false, only = null, onMissing }) {
  say('Loading the road'); const level = await loadLevel(base); for (const v of VIEWS) v.ground = v.poses[0][9] / VIEW_EX - (v.id === 'above' ? 0 : 0);
  const shots = await photos(level, say), S = { engines: {}, failed: [], shots }; const f = Object.values(shots.out)[0][0], mk = (T, d, F, ty) => { const t = new T.DataTexture(d, ...SIZE, F, ty); t.minFilter = t.magFilter = T.NearestFilter; t.needsUpdate = true; return t; }; shots.first = { c: mk(W, f.color, W.RGBAFormat, W.UnsignedByteType), d: mk(W, f.d, W.RedFormat, W.FloatType) }; shots.first.c.colorSpace = W.SRGBColorSpace;
  for (const [id, name] of WAYS) { if (only && !only.includes(id)) continue; say(`Starting: ${name}`); try { const E = await engine(id, level, shots, { offscreen, passes, onMissing }); if (!await E.show(VIEWS[0])) throw new Error('the clouds did not come up'); S.engines[id] = E; } catch (e) { console.error(e); S.failed.push({ id, why: String(e?.message || e).slice(0, 300) }); } }
  return S;
}
