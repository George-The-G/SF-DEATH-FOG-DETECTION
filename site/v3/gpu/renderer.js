/* A WebGPURenderer that the game can use where it uses a WebGLRenderer today: the same colours, the same names. */
import { createReveal } from './reveal.js';
import { bridge } from './bridge.js'; import { fitObjects } from './objects.js'; import { createPools, keepShared } from './pool.js';

export async function createGPURenderer(W, opt, webgl = false) {
  const renderer = new W.WebGPURenderer({ canvas: opt.canvas, antialias: opt.antialias !== false, powerPreference: opt.powerPreference, forceWebGL: webgl, alpha: false, trackTimestamp: false }); await renderer.init();
  Object.defineProperty(renderer.backend, 'coordinateSystem', { get: () => W.WebGLCoordinateSystem }); // depth stays -1 to 1 for the game, in its shaders and its cameras; the bridge halves it at the very end
  renderer.outputColorSpace = W.LinearSRGBColorSpace; // each material writes sRGB itself when it draws to the screen, as today: three's own way is one more pass over the whole picture, and it blends in other colours
  const B = bridge(W, renderer), draw = renderer.render.bind(renderer), back = new W.Color(), was = new W.Color(); fitObjects(W, renderer); const pools = renderer.backend.isWebGPUBackend && !/[?&]pool=0(&|$)/.test(location.search) ? createPools(W, renderer, (o) => !!calm && calm.quiet.size > 0 && calm.quiet.has(o)) : null;
  let open = null, calm = null; // see opening() and ahead()
  renderer.render = (scene, camera) => {
    const bg = scene.background, screen = renderer.getRenderTarget() === null; let alpha = 1; if (open && scene === open.scene && screen && open.skip()) return;
    if (screen) { if (bg && bg.isColor) scene.background = back.copy(bg).convertLinearToSRGB(); else { renderer.getClearColor(was); alpha = renderer.getClearAlpha(); renderer.setClearColor(back.copy(was).convertLinearToSRGB(), alpha); } }
    B.check(); const hide = open && scene === open.scene ? open.reveal.show(scene) : calm && calm.asked && scene === calm.scene ? calm.show() : null; try { draw(scene, camera); } finally { if (hide) hide(); if (screen) { if (bg && bg.isColor) scene.background = bg; else renderer.setClearColor(was, alpha); } }
  };
  const copy = renderer.copyFramebufferToTexture.bind(renderer), SCREEN = { renderTarget: null, textures: null, depth: true, stencil: false };
  /// (where, texture) as it was in 0.160, also after the picture is done.
  renderer.copyFramebufferToTexture = (at, texture) => { const held = renderer._currentRenderContext; if (!held && renderer.getRenderTarget() === null) renderer._currentRenderContext = SCREEN; try { copy(texture, at); } finally { renderer._currentRenderContext = held; } };
  old(renderer);
  /// Targets that are drawn in one go (once: true) need no samples and no depth afterwards. Not storing them saves a phone's chip some memory traffic: 4 samples of colour and depth are 32 bytes a pixel.
  const begin = renderer.backend.beginRender.bind(renderer.backend); renderer.backend.beginRender = (context) => { const t = context.renderTarget; if (t && t.once) t.storeMultisampledColorBuffer = t.storeMultisampledDepthBuffer = t.storeMultisampledStencilBuffer = renderer.gpu.keep; begin(context); };
  keepShared(renderer);
  /// Shaders made beside the pictures instead of in one: for a material with userData.ahead = { left: 0, seen: false }. Until they are there, what wears it is not drawn, so this is only for things that are drawn in every picture and may come later. left: how many are still being made.
  if (renderer.backend.isWebGPUBackend) { const P = renderer._pipelines, now = P.updateForRender.bind(P); P.updateForRender = (o) => { const A = o.material.userData?.ahead || (open && o.scene === open.scene ? open : calm && still(o.object) ? calm : null); if (!A) { now(o); return; } const made = []; P.getForRender(o, made); A.seen = true; if (made.length) { A.left++; Promise.all(made).finally(() => { A.left--; }); } }; }
  /// Whether nothing of a thing is meant to be seen: it is only here for its shaders.
  const still = (o) => calm.quiet.size > 0 && (calm.quiet.has(o) || calm.quiet.has(o.points) || (!!o.gpuKind && o.gpuKind.list.length > 0 && o.gpuKind.list.every((i) => calm.quiet.has(i.object))));
  if (renderer.backend.isWebGPUBackend) { const P = renderer._pipelines, is = P.isReady.bind(P); P.isReady = (o) => !(calm && still(o.object)) && is(o); }
  /// The chip's own clock, for speed tests. clock(true) -> whether there is one; took() -> milliseconds of the pictures since the last took().
  const clock = (on) => { const b = renderer.backend; return b.trackTimestamp = !!(on && b.isWebGPUBackend && b.device.features.has('timestamp-query')); }, took = async () => { await Promise.race([renderer.resolveTimestampsAsync('render'), new Promise((r) => setTimeout(r, 1000))]); let ms = 0; const q = renderer.backend.timestampQueryPool?.render; for (const v of q?.timestamps.values() || []) ms += v; q?.timestamps.clear(); return ms; };
  /// Resolves when the graphics chip has drawn all it was given, for speed tests.
  const gl = renderer.backend.gl, px = new Uint8Array(4), done = () => { if (!gl) return renderer.backend.device.queue.onSubmittedWorkDone(); const at = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, at); };
  /// The graphics chip was taken away. three.js then draws nothing for ever, also when the chip comes back. So the page hears what it hears from WebGL, and nothing of a return: it starts itself again (app.js in San Francisco, lost.js on a level).
  const gone = renderer.onDeviceLost; let lost = false; renderer.onDeviceLost = (info) => { gone.call(renderer, info); if (lost) return; lost = true; if (info.api === 'WebGPU') opt.canvas.gpuLost = true, opt.canvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true })); };
  opt.canvas.addEventListener('webglcontextrestored', (e) => e.stopImmediatePropagation());
  /// The same for all that is in a scene, also what is out of sight (reveal.js), for the pictures behind a loading screen; null: that is over. skip() -> true: do not draw it to the screen now, it will soon go through a target, for which all its shaders are other ones. -> { left, seen }, or null where shaders cannot be made beside the pictures.
  const opening = (scene, skip = () => false) => (open = scene && renderer.backend.isWebGPUBackend ? { scene, skip, reveal: createReveal(), left: 0, seen: false } : null);
  /// The shaders of what is hidden in a scene, while the scene is in use: a few kinds at a time, and nothing of it is seen. step(n): the next picture takes n kinds along. found: how many it took, 0: there are no more. left: how many shaders are still being made. null where they cannot be made beside the pictures.
  const ahead = (scene) => { if (!renderer.backend.isWebGPUBackend) return null; const reveal = createReveal(), quiet = new Set(), A = { scene, quiet, left: 0, seen: false, asked: 0, found: -1, step(n = 1) { A.asked = n; A.found = -1; }, show() { const back = reveal.show(scene, A.asked, quiet); A.asked = 0; A.found = quiet.size; return () => { back(); quiet.clear(); }; }, end() { if (calm === A) calm = null; } }; return calm = A; };
  renderer.gpu = { ...B, opening, ahead, W, done, clock, took, keep: false, pools: pools?.stats, lists: pools?.lists, name: renderer.backend.isWebGPUBackend ? 'webgpu' : 'webgl' };
  return renderer;
}

/// What the game asks a WebGLRenderer about its machine. Speed tests ask for the graphics card's own clock and get none.
function old(renderer) {
  const native = renderer.backend.gl, most = { MAX_SAMPLES: 4, MAX_TEXTURE_SIZE: 8192, MAX_ARRAY_TEXTURE_LAYERS: 256, MAX_3D_TEXTURE_SIZE: 2048 }, gl = native || { ...Object.fromEntries(Object.keys(most).map((k) => [k, k])), getParameter: (k) => (k === 'name' ? chip() : most[k] ?? null), getExtension: (k) => (k === 'WEBGL_debug_renderer_info' ? { UNMASKED_RENDERER_WEBGL: 'name' } : null), isContextLost: () => false, finish() {}, flush() {}, readPixels() {} };
  if (!native) renderer.getContext = () => gl; const caps = { isWebGL2: true, maxTextureSize: 8192, maxSamples: 4, precision: 'highp', getMaxAnisotropy: () => renderer.getMaxAnisotropy() }; renderer.capabilities = caps; renderer.extensions = { has: () => true, get: () => null };
}
/// The name of the graphics chip. WebGPU tells only its family, and the page looks for old phones by name: a small WebGL picture is asked for it and given back.
let known = null; function chip() { if (known !== null) return known; known = ''; try { const gl = document.createElement('canvas').getContext('webgl'), x = gl.getExtension('WEBGL_debug_renderer_info'); known = String(gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : gl.RENDERER)); gl.getExtension('WEBGL_lose_context')?.loseContext(); } catch { /* not told */ } return known; }
