/* A WebGPURenderer that the game can use where it uses a WebGLRenderer today: the same colours, the same names. */
import { bridge } from './bridge.js'; import { pointsAsQuads } from './points.js';

export async function createGPURenderer(W, opt, webgl = false) {
  const renderer = new W.WebGPURenderer({ canvas: opt.canvas, antialias: opt.antialias !== false, powerPreference: opt.powerPreference, forceWebGL: webgl, alpha: false, trackTimestamp: false }); await renderer.init();
  renderer.outputColorSpace = W.LinearSRGBColorSpace; // each material writes sRGB itself when it draws to the screen, as today: three's own way is one more pass over the whole picture, and it blends in other colours
  const B = bridge(W, renderer), draw = renderer.render.bind(renderer), back = new W.Color(), was = new W.Color(), points = pointsAsQuads(W);
  renderer.render = (scene, camera) => {
    const bg = scene.background, screen = renderer.getRenderTarget() === null; let alpha = 1;
    if (screen) { if (bg && bg.isColor) scene.background = back.copy(bg).convertLinearToSRGB(); else { renderer.getClearColor(was); alpha = renderer.getClearAlpha(); renderer.setClearColor(back.copy(was).convertLinearToSRGB(), alpha); } }
    points.before(scene); try { draw(scene, camera); } finally { points.after(); if (screen) { if (bg && bg.isColor) scene.background = bg; else renderer.setClearColor(was, alpha); } }
  };
  renderer.gpu = { ...B, W, name: renderer.backend.isWebGPUBackend ? 'webgpu' : 'webgl' };
  return renderer;
}
