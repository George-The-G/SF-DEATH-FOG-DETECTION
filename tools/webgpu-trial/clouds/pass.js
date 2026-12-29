/* The game's full-screen shaders on three's WebGPURenderer. portTHREE() is a THREE for fog2.js, skydeck.js and clouds/steady.js, which take theirs as a parameter: they run unchanged, on WebGPU with the
   shaders that translate.mjs made of theirs, and on the WebGL fallback of the same renderer with their own text. */
import * as W from 'three/webgpu'; import { prepare, forWebGL, keyOf } from './prep.js';
const { TSL } = W, { wgsl, wgslFn, glsl, glslFn, Fn, texture, texture3D, uniform, varying, positionGeometry, vec4, screenCoordinate, outputStruct, objectGroup } = TSL;

export function portTHREE({ gpu, passes, onMissing = () => {} }) {
  const flat = new W.DataTexture(new Uint8Array(4), 1, 1), deep = new W.Data3DTexture(new Uint8Array(4), 1, 1, 1); deep.format = W.RGBAFormat; for (const t of [flat, deep]) t.minFilter = t.magFilter = W.LinearFilter; /* three declares a sampler only for textures that are filtered */ flat.needsUpdate = deep.needsUpdate = true; let made = 0;
  function build(m) {
    const defines = m.defines, P = prepare(m.fragmentShader, defines), key = keyOf(m.fragmentShader, defines), T = gpu ? passes[key] : null, name = 'pass' + made++, U = m.uniforms; if (gpu && !T) { onMissing({ fs: m.fragmentShader, defines }); throw new Error('no translation of a shader: run translate.mjs again (' + key + ')'); }
    const uv = varying(positionGeometry.xy.mul(.5).add(.5), 'vPass'), flip = gpu && !P.textures.some((t) => t.scene); // into a texture everything is drawn upside down, so that its first row is the bottom one as in WebGL; the last pass, which reads the scene, is not
    m.vertexNode = vec4(positionGeometry.x, flip ? positionGeometry.y.negate() : positionGeometry.y, 0, 1);
    const tex = P.textures.map((t) => { const v = U[t.name].value || (t.dim === 3 ? deep : flat), n = t.dim === 3 ? texture3D(v, TSL.vec3(0)) : texture(v, TSL.vec2(0)); n.setName(t.name); n.getUniformHash = () => name + t.name; /* three would give two uniforms that hold the same texture one name */ m.tex.push(() => { const now = U[t.name].value; if (now && n.value !== now) n.value = now; }); return n; });
    const num = P.uniforms.map((u) => { const src = U[u.name]; if (!src) throw new Error('no uniform ' + u.name); let v = src.value; const plain = typeof v === 'number' || typeof v === 'boolean', t = { float: 'float', int: 'int' }[u.type], n = plain ? uniform(+v, t) : uniform(v); n.setGroup(objectGroup); n.setName('n_' + u.name); m.tex.push(() => { const now = src.value; n.value = plain ? +now : now; }); return n; });
    const args = {}; P.uniforms.forEach((u, i) => { args['i_' + u.name] = num[i]; }); let call;
    if (gpu) {
      const ty = { float: 'f32', int: 'i32', vec2: 'vec2<f32>', vec3: 'vec3<f32>', vec4: 'vec4<f32>', mat3: 'mat3x3<f32>', mat4: 'mat4x4<f32>' }, g = T.globals, tx = P.textures.map((t) => `, T${t.name}: ${t.dim === 3 ? 'texture_3d<f32>' : t.depth ? 'texture_depth_2d' : 'texture_2d<f32>'}`);
      let code = T.wgsl; for (const u of P.uniforms) { const q = g[u.name]; if (q) code = code.replace(new RegExp(`var<private> ${q}: [^;]+;\\n?`), '').replace(new RegExp(`(?<![\\w.])${q}\\b`, 'g'), `object.n_${u.name}`); } // read where three keeps them, no copies
      P.textures.forEach((t, i) => { // a texture that is not filtered has no sampler in three: its points are read directly, which gives the same value
        const v = tex[i].value; if (t.dim === 3 || t.depth || v.minFilter !== W.NearestFilter || v.magFilter !== W.NearestFilter) return; if (v.wrapS !== W.ClampToEdgeWrapping || v.wrapT !== W.ClampToEdgeWrapping) throw new Error('an unfiltered texture that repeats: ' + t.name);
        code = code.replaceAll(`textureSampleLevel(${t.name}, ${t.name}_sampler, `, `near_${t.name}(`) + `\nfn near_${t.name}(uv: vec2<f32>, level: f32) -> vec4<f32> { let s = vec2<i32>(textureDimensions(${t.name})); return textureLoad(${t.name}, clamp(vec2<i32>(floor(uv * vec2<f32>(s))), vec2(0i), s - 1i), 0); }`;
      });
      // the textures are handed over although the code reads them by name: that is what makes three declare them
      call = wgslFn(`fn ${name}(uv_: vec2<f32>, at_: vec4<f32>${P.uniforms.map((u) => `, i_${u.name}: ${ty[u.type]}`).join('')}${tx.join('')}) -> mat4x4<f32> { ${g.vUv ? `${g.vUv} = uv_;` : ''} ${g.passAt ? `${g.passAt} = at_;` : ''} ${T.main}(); return mat4x4<f32>(${g.passColor}, ${P.mrt ? g.pc_depth : 'vec4<f32>()'}, vec4<f32>(), vec4<f32>()); }`, [wgsl(code)]);
      P.textures.forEach((t, i) => { args['T' + t.name] = tex[i]; });
    } else { const G = forWebGL(P, name); call = glslFn(G.entry, [glsl(G.head)]); P.textures.forEach((t, i) => { args['T' + t.name] = tex[i]; }); } // reading a texture once is what makes three declare it; the value is not used
    m.fragmentNode = P.mrt ? null : Fn(() => { return call({ uv_: uv, at_: vec4(screenCoordinate.xy, 0, 1), ...args }).element(0); })();
    if (P.mrt) { const r = Fn(() => { return call({ uv_: uv, at_: vec4(screenCoordinate.xy, 0, 1), ...args }).toVar(); })(); m.fragmentNode = outputStruct(r.element(0), r.element(1)); }
  }
  class Pass extends W.NodeMaterial {
    constructor(p) { super(); const { uniforms, vertexShader, fragmentShader, defines, ...rest } = p; this.setValues(rest); this.fog = false; this.side = W.DoubleSide; this.blending = W.NoBlending; Object.assign(this, { uniforms, fragmentShader, defines: defines || {}, tex: [], ready: false }); void vertexShader; }
    customProgramCacheKey() { if (!this.ready) { this.ready = true; build(this); } return super.customProgramCacheKey() + this.uuid; }
  }
  class Many extends W.RenderTarget { constructor(w, h, n, o) { super(w, h, { ...o, count: n }); this.isWebGLMultipleRenderTargets = true; this.textures.forEach((t, i) => { this.textures[0][i] = t; }); } }
  /* three cannot make the smaller levels of a 3D texture on WebGPU. Nothing is lost: with LinearFilter, which the noise has, WebGL never reads them, although fog2.js asks for them */
  class Solid extends W.Data3DTexture { get generateMipmaps() { return false; } set generateMipmaps(v) { void v; } }
  return { ...W, ...(gpu ? { Data3DTexture: Solid } : {}), ShaderMaterial: Pass, WebGLRenderTarget: W.RenderTarget, WebGLMultipleRenderTargets: Many, WebGL3DRenderTarget: W.RenderTarget3D };
}
/** The few things of a WebGLRenderer that the clouds ask for by another name. */
export function likeWebGL(R) {
  const render = R.render.bind(R); R.extensions = { has: () => true };
  R.render = (scene, camera) => { for (const o of scene.children) if (o.material?.tex) for (const f of o.material.tex) f(); render(scene, camera); }; // what the uniforms say now
  return R;
}
