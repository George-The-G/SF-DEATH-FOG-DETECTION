/* A WebGPURenderer that the game can use where it uses a WebGLRenderer today: the same colours, the same names. */
import { bridge } from './bridge.js'; import { fitObjects } from './objects.js'; import { createPools } from './pool.js';

export async function createGPURenderer(W, opt, webgl = false) {
  const renderer = new W.WebGPURenderer({ canvas: opt.canvas, antialias: opt.antialias !== false, powerPreference: opt.powerPreference, forceWebGL: webgl, alpha: false, trackTimestamp: false }); await renderer.init();
  Object.defineProperty(renderer.backend, 'coordinateSystem', { get: () => W.WebGLCoordinateSystem }); // depth stays -1 to 1 for the game, in its shaders and its cameras; the bridge halves it at the very end
  renderer.outputColorSpace = W.LinearSRGBColorSpace; // each material writes sRGB itself when it draws to the screen, as today: three's own way is one more pass over the whole picture, and it blends in other colours
  const B = bridge(W, renderer), draw = renderer.render.bind(renderer), back = new W.Color(), was = new W.Color(); fitObjects(W, renderer); const pools = renderer.backend.isWebGPUBackend && !/[?&]pool=0(&|$)/.test(location.search) ? createPools(W, renderer) : null;
  renderer.render = (scene, camera) => {
    const bg = scene.background, screen = renderer.getRenderTarget() === null; let alpha = 1;
    if (screen) { if (bg && bg.isColor) scene.background = back.copy(bg).convertLinearToSRGB(); else { renderer.getClearColor(was); alpha = renderer.getClearAlpha(); renderer.setClearColor(back.copy(was).convertLinearToSRGB(), alpha); } }
    B.check(); try { draw(scene, camera); } finally { if (screen) { if (bg && bg.isColor) scene.background = bg; else renderer.setClearColor(was, alpha); } }
  };
  const copy = renderer.copyFramebufferToTexture.bind(renderer), SCREEN = { renderTarget: null, textures: null, depth: true, stencil: false };
  /// (where, texture) as it was in 0.160, also after the picture is done.
  renderer.copyFramebufferToTexture = (at, texture) => { const held = renderer._currentRenderContext; if (!held && renderer.getRenderTarget() === null) renderer._currentRenderContext = SCREEN; try { copy(texture, at); } finally { renderer._currentRenderContext = held; } };
  old(renderer);
  /// Targets that are drawn in one go (once: true) need no samples and no depth afterwards. Not storing them saves a phone's chip some memory traffic: 4 samples of colour and depth are 32 bytes a pixel.
  const begin = renderer.backend.beginRender.bind(renderer.backend); renderer.backend.beginRender = (context) => { const t = context.renderTarget; if (t && t.once) t.storeMultisampledColorBuffer = t.storeMultisampledDepthBuffer = t.storeMultisampledStencilBuffer = renderer.gpu.keep; begin(context); };
  /// The chip's own clock, for speed tests. clock(true) -> whether there is one; took() -> milliseconds of the pictures since the last took().
  const clock = (on) => { const b = renderer.backend; return b.trackTimestamp = !!(on && b.isWebGPUBackend && b.device.features.has('timestamp-query')); }, took = async () => { await Promise.race([renderer.resolveTimestampsAsync('render'), new Promise((r) => setTimeout(r, 1000))]); let ms = 0; const q = renderer.backend.timestampQueryPool?.render; for (const v of q?.timestamps.values() || []) ms += v; q?.timestamps.clear(); return ms; };
  /// Resolves when the graphics chip has drawn all it was given, for speed tests.
  const gl = renderer.backend.gl, px = new Uint8Array(4), done = () => { if (!gl) return renderer.backend.device.queue.onSubmittedWorkDone(); const at = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, at); };
  /// The graphics chip was taken away. three.js then draws nothing for ever, also when the chip comes back. So the page hears what it hears from WebGL, and nothing of a return: it starts itself again and puts the player back (app.js).
  const gone = renderer.onDeviceLost; let lost = false; renderer.onDeviceLost = (info) => { gone.call(renderer, info); if (lost) return; lost = true; if (info.api === 'WebGPU') opt.canvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true })); if (opt.alone) again(); };
  opt.canvas.addEventListener('webglcontextrestored', (e) => e.stopImmediatePropagation());
  renderer.gpu = { ...B, W, done, clock, took, keep: false, pools: pools?.stats, name: renderer.backend.isWebGPUBackend ? 'webgpu' : 'webgl' };
  return renderer;
}

/// Starts a page again that has no way of its own to do so (levels), once somebody looks at it, and not more than once in two minutes: a phone that keeps losing the picture must not go round in circles.
function again() {
  const go = () => { let last = 0; try { last = +sessionStorage.getItem('df-gpu-lost') || 0; sessionStorage.setItem('df-gpu-lost', Date.now()); } catch { return; } if (Date.now() - last > 120000) location.reload(); };
  setTimeout(() => { if (!document.hidden) go(); else document.addEventListener('visibilitychange', go, { once: true }); }, 1500);
}

/// What the game asks a WebGLRenderer about its machine. Speed tests ask for the graphics card's own clock and get none.
function old(renderer) {
  const native = renderer.backend.gl, most = { MAX_SAMPLES: 4, MAX_TEXTURE_SIZE: 8192, MAX_ARRAY_TEXTURE_LAYERS: 256, MAX_3D_TEXTURE_SIZE: 2048 }, gl = native || { ...Object.fromEntries(Object.keys(most).map((k) => [k, k])), getParameter: (k) => most[k] ?? null, getExtension: () => null, isContextLost: () => false, finish() {}, flush() {}, readPixels() {} };
  if (!native) renderer.getContext = () => gl; const caps = { isWebGL2: true, maxTextureSize: 8192, maxSamples: 4, precision: 'highp', getMaxAnisotropy: () => renderer.getMaxAnisotropy() }; renderer.capabilities = caps; renderer.extensions = { has: () => true, get: () => null };
}
