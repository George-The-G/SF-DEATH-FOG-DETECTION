/* What the pages get as `three` with gpu=1: three's WebGPU build, and the few names of the WebGL build that the game asks for and that one leaves out. */
import * as W from 'three/webgpu';
export * from 'three/webgpu';
const v = (value) => ({ value });
export const UniformsLib = { fog: { fogDensity: v(0.00025), fogNear: v(1), fogFar: v(2000), fogColor: v(new W.Color(0xffffff)) } };
const copy = (u) => Object.fromEntries(Object.entries(u).map(([k, x]) => [k, { ...x, value: Array.isArray(x.value) ? x.value.slice() : x.value?.clone && !x.value.isRenderTargetTexture ? x.value.clone() : x.value }]));
export const UniformsUtils = { clone: copy, merge: (all) => Object.assign({}, ...all.map(copy)) };
export class WebGLRenderTarget extends W.RenderTarget { constructor(w, h, o) { super(w, h, o); this.isWebGLRenderTarget = true; } }
export class WebGL3DRenderTarget extends W.RenderTarget3D {}
/// A target with several pictures: the older three.js has them as an array in `texture`.
export class WebGLMultipleRenderTargets extends W.RenderTarget { constructor(w, h, n, o) { super(w, h, { ...o, count: n }); this.isWebGLMultipleRenderTargets = true; this.textures.forEach((t, i) => { this.textures[0][i] = t; }); } }
/// Three's new renderer cannot make the smaller sizes of a 3D texture. The clouds' noise asks for them but is read with LinearFilter, where WebGL never looks at them: nothing is lost.
export class Data3DTexture extends W.Data3DTexture { get generateMipmaps() { return false; } set generateMipmaps(v) { void v; } }
