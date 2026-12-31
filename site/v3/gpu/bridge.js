/* The game's materials on three.js' WebGPURenderer. The game keeps making the materials it makes today (ShaderMaterial, and three's own with lines added in onBeforeCompile). Here each one's shader is put together
   as three's WebGLRenderer 0.160 does it, translated (gpu/glsl.js, gpu/wgsl.js), and handed over with its uniforms, attributes and textures. On the WebGL 2 fallback the same text is used as it is.
     bridge(W, renderer)   W: three.webgpu.js as a module. From then on the renderer draws the game's materials. */
import { preprocess, parse } from './glsl.js'; import { toWGSL, LOWEST } from './wgsl.js'; import { toGLSL } from './fallback.js'; import { LIB, CHUNKS } from './chunks.js';

/// Every kind of material the game makes has to be here: one that is not is left out of the picture, and the console says so.
export const KIND = { MeshLambertMaterial: 'lambert', MeshPhongMaterial: 'phong', MeshBasicMaterial: 'basic', LineBasicMaterial: 'basic', MeshStandardMaterial: 'standard', PointsMaterial: 'points', SpriteMaterial: 'sprite' };
const LIGHTS = ['DIR', 'HEMI', 'POINT', 'SPOT'], SRGB = 'vec4 linearToOutputTexel( vec4 value ) { return vec4( mix( pow( value.rgb, vec3( 0.41666 ) ) * 1.055 - vec3( 0.055 ), value.rgb * 12.92, vec3( lessThanEqual( value.rgb, vec3( 0.0031308 ) ) ) ), value.a ); }\n', LINEAR = 'vec4 linearToOutputTexel( vec4 value ) { return value; }\n';
const VERT = `uniform mat4 modelMatrix; uniform mat4 modelViewMatrix; uniform mat4 projectionMatrix; uniform mat4 viewMatrix; uniform mat3 normalMatrix; uniform vec3 cameraPosition; uniform bool isOrthographic;
#ifdef USE_INSTANCING
attribute mat4 instanceMatrix;
#endif
#ifdef USE_INSTANCING_COLOR
attribute vec3 instanceColor;
#endif
attribute vec3 position; attribute vec3 normal; attribute vec2 uv;
#if defined( USE_COLOR_ALPHA )
attribute vec4 color;
#elif defined( USE_COLOR )
attribute vec3 color;
#endif
`, FRAG = 'uniform mat4 viewMatrix; uniform vec3 cameraPosition; uniform bool isOrthographic;\n';

export function bridge(W, renderer) {
  const { TSL, Node } = W, gpu = !!renderer.backend.isWebGPUBackend, blank2 = new W.DataTexture(new Uint8Array(4), 1, 1), blank3 = new W.Data3DTexture(new Uint8Array(4), 1, 1, 1); for (const t of [blank2, blank3]) { t.minFilter = t.magFilter = W.LinearFilter; t.needsUpdate = true; } // filtered like most: a texture without a filter gets no sampler
  const stats = { shaders: 0, ms: 0, failed: [] }, toScreen = () => renderer.getRenderTarget() === null;

  // @sec: the shader as three 0.160 puts it together
  /// What three calls the parameters of a program, as #defines.
  function definesOf(m, object, geometry, scene, lights) {
    const D = {}, on = (k, v = '') => { D[k] = v; }, color = geometry.attributes.color, fog = m.fog === true && scene.fog, map = (k, w) => { if (m[k]) { on('USE_' + w); on(w + '_UV', m[k].channel ? 'uv' + m[k].channel : 'uv'); } };
    if (object.isInstancedMesh) { on('USE_INSTANCING'); if (object.instanceColor) on('USE_INSTANCING_COLOR'); }
    if (fog) { on('USE_FOG'); if (fog.isFogExp2) on('FOG_EXP2'); }
    map('map', 'MAP'); map('alphaMap', 'ALPHAMAP'); map('emissiveMap', 'EMISSIVEMAP'); map('normalMap', 'NORMALMAP'); map('roughnessMap', 'ROUGHNESSMAP'); map('metalnessMap', 'METALNESSMAP'); if (m.normalMap) on('USE_NORMALMAP_TANGENTSPACE');
    if (m.isPointsMaterial && (m.map || m.alphaMap) && geometry.attributes.uv) on('USE_POINTS_UV'); if (m.vertexColors) { on('USE_COLOR'); if (color && color.itemSize === 4) on('USE_COLOR_ALPHA'); }
    if (m.flatShading) on('FLAT_SHADED'); if (m.side === W.DoubleSide) on('DOUBLE_SIDED'); if (m.side === W.BackSide) on('FLIP_SIDED'); if (m.sizeAttenuation) on('USE_SIZEATTENUATION'); if (m.alphaTest > 0) on('USE_ALPHATEST'); if (m.premultipliedAlpha) on('PREMULTIPLIED_ALPHA'); if (m.dithering) on('DITHERING');
    if (m.transparent === false && m.blending === W.NormalBlending && !m.alphaToCoverage) on('OPAQUE');
    const n = { DIR: lights.dir.length, HEMI: lights.hemi.length, POINT: lights.point.length, SPOT: lights.spot.length }; for (const k of LIGHTS) on(`NUM_${k}_LIGHTS`, n[k]); for (const k of ['RECT_AREA_LIGHTS', 'DIR_LIGHT_SHADOWS', 'POINT_LIGHT_SHADOWS', 'SPOT_LIGHT_SHADOWS', 'SPOT_LIGHT_MAPS', 'SPOT_LIGHT_COORDS', 'SPOT_LIGHT_SHADOWS_WITH_MAPS', 'LIGHT_PROBES', 'CLIPPING_PLANES']) on('NUM_' + k, 0); on('UNION_CLIPPING_PLANES', 0);
    return { ...D, ...(m.defines || {}) };
  }
  const lightsOf = (list) => ({ ambient: list.filter((l) => l.isAmbientLight), dir: list.filter((l) => l.isDirectionalLight), hemi: list.filter((l) => l.isHemisphereLight), point: list.filter((l) => l.isPointLight), spot: list.filter((l) => l.isSpotLight) });
  function shaderOf(m, defines) {
    const kind = KIND[m.type]; let s = { uniforms: m.uniforms || {}, vertexShader: m.vertexShader, fragmentShader: m.fragmentShader };
    if (!m.isShaderMaterial) { if (!kind) throw new Error('no shader for ' + m.type); s = { uniforms: {}, ...LIB[kind] }; }
    m.onBeforeCompile(s, renderer); const raw = m.isRawShaderMaterial, back = toScreen() ? SRGB : LINEAR;
    return { uniforms: s.uniforms, vertex: preprocess((raw ? '' : VERT) + s.vertexShader, defines, CHUNKS), fragment: preprocess((raw ? '' : FRAG + back) + s.fragmentShader, 'USE_INSTANCING_COLOR' in defines ? { ...defines, USE_COLOR: '' } : defines, CHUNKS) };
  }

  // @sec: uniforms
  const v3 = new W.Vector3(), m4 = new W.Matrix4(), size = new W.Vector2(), own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  /// Three's own uniforms: [how often they change, what they are]. f: the frame, with camera, object, material and scene.
  const ENGINE = {
    projectionMatrix: ['render', (f) => f.camera.projectionMatrix], viewMatrix: ['render', (f) => f.camera.matrixWorldInverse], cameraPosition: ['render', (f) => v3.setFromMatrixPosition(f.camera.matrixWorld)], isOrthographic: ['render', (f) => f.camera.isOrthographicCamera === true],
    modelMatrix: ['object', (f) => f.object.matrixWorld], modelViewMatrix: ['object', (f) => f.object.modelViewMatrix.multiplyMatrices(f.camera.matrixWorldInverse, f.object.matrixWorld)], normalMatrix: ['object', (f) => f.object.normalMatrix.getNormalMatrix(m4.multiplyMatrices(f.camera.matrixWorldInverse, f.object.matrixWorld))],
    receiveShadow: ['object', () => false], toneMappingExposure: ['render', () => renderer.toneMappingExposure],
  };
  const fogColor = new W.Color(), FOG = { fogColor: ['render', (f) => { fogColor.copy(f.scene.fog.color); return toScreen() ? fogColor.convertLinearToSRGB() : fogColor; }], fogDensity: ['render', (f) => f.scene.fog.density || 0], fogNear: ['render', (f) => f.scene.fog.near || 0], fogFar: ['render', (f) => f.scene.fog.far || 0] };
  const matrixOf = (t) => { if (t && t.matrixAutoUpdate) t.updateMatrix(); return t ? t.matrix : new W.Matrix3(); }, tint = new W.Color();
  const BUILT = {
    diffuse: (m) => m.color, opacity: (m) => m.opacity, emissive: (m) => tint.copy(m.emissive).multiplyScalar(m.emissiveIntensity), specular: (m) => m.specular, shininess: (m) => Math.max(m.shininess, 1e-4), alphaTest: (m) => m.alphaTest, roughness: (m) => m.roughness, metalness: (m) => m.metalness, normalScale: (m) => m.normalScale, reflectivity: (m) => m.reflectivity ?? 1, ior: () => 1.5,
    size: (m) => m.size * renderer.getPixelRatio(), scale: () => renderer.getDrawingBufferSize(size).y / renderer.getPixelRatio() * .5, rotation: (m) => m.rotation, center: (m, f) => f.object.center || new W.Vector2(.5, .5),
    map: (m) => m.map, alphaMap: (m) => m.alphaMap, emissiveMap: (m) => m.emissiveMap, normalMap: (m) => m.normalMap, roughnessMap: (m) => m.roughnessMap, metalnessMap: (m) => m.metalnessMap,
    mapTransform: (m) => matrixOf(m.map), alphaMapTransform: (m) => matrixOf(m.alphaMap), emissiveMapTransform: (m) => matrixOf(m.emissiveMap), normalMapTransform: (m) => matrixOf(m.normalMap), roughnessMapTransform: (m) => matrixOf(m.roughnessMap), metalnessMapTransform: (m) => matrixOf(m.metalnessMap), uvTransform: (m) => matrixOf(m.map || m.alphaMap),
  };
  const a = new W.Vector3(), b = new W.Vector3(), aim = (l, f) => { a.setFromMatrixPosition(l.matrixWorld); if (l.target) a.sub(b.setFromMatrixPosition(l.target.matrixWorld)); return a.transformDirection(f.camera.matrixWorldInverse); }, bright = (c, l) => tint.copy(c).multiplyScalar(l.intensity);
  /// Values of the lights, as three's WebGLLights lays them out.
  function lightValue(name, i, field, L) {
    if (name === 'ambientLightColor') return () => { tint.setRGB(0, 0, 0); for (const l of L.ambient) { tint.r += l.color.r * l.intensity; tint.g += l.color.g * l.intensity; tint.b += l.color.b * l.intensity; } return tint; };
    const l = { directionalLights: L.dir, hemisphereLights: L.hemi, pointLights: L.point, spotLights: L.spot }[name][i]; if (!l) throw new Error(name + ' ' + i);
    const F = { direction: (f) => aim(l, f), color: () => bright(l.color, l), skyColor: () => bright(l.color, l), groundColor: () => bright(l.groundColor, l), position: (f) => a.setFromMatrixPosition(l.matrixWorld).applyMatrix4(f.camera.matrixWorldInverse), distance: () => l.distance, decay: () => l.decay, coneCos: () => Math.cos(l.angle), penumbraCos: () => Math.cos(l.angle * (1 - l.penumbra)) }; return F[field];
  }
  const VEC = { vec2: W.Vector2, vec3: W.Vector3, vec4: W.Vector4, ivec2: W.Vector2, ivec3: W.Vector3, ivec4: W.Vector4 }, MAT = { mat2: W.Matrix2, mat3: W.Matrix3, mat4: W.Matrix4 };
  const fill = (to, v) => { if (v === undefined || v === null) return to; if (v.isColor) { to.x = v.r; to.y = v.g; if ('z' in to) to.z = v.b; return to; } if (Array.isArray(v) || ArrayBuffer.isView(v)) return to.fromArray(v); to.x = v.x; to.y = v.y; if ('z' in to) to.z = v.z ?? 0; if ('w' in to) to.w = v.w ?? 0; return to; };
  const updated = (node, often, go) => (often === 'object' ? node.setGroup(TSL.objectGroup).onObjectUpdate(go) : node.setGroup(TSL.renderGroup).onRenderUpdate(go));
  /// A node for a uniform of a GLSL type. get(frame) gives its value now.
  function uniformOf(type, get, often) {
    const arr = /^(\w+)\[(\d+)\]$/.exec(type); if (arr) { const [, of, n] = arr, C = VEC[of] || MAT[of], list = Array.from({ length: +n }, () => (C ? new C() : 0)), node = TSL.uniformArray(list, of); return node[often === 'object' ? 'onObjectUpdate' : 'onRenderUpdate']((f) => { const v = get(f) || []; for (let i = 0; i < list.length; i++) { const q = v[i]; if (q === undefined) continue; if (VEC[of]) fill(list[i], q); else if (MAT[of]) list[i].copy(q); else node.array[i] = +q; } }); }
    if (type in VEC) { const v = new VEC[type](); return updated(TSL.uniform(v, type), often, (f) => { fill(v, get(f)); }); } if (type in MAT) { const v = new MAT[type](); return updated(TSL.uniform(v, type), often, (f) => { const now = get(f); if (now) v.copy(now); }); }
    return updated(TSL.uniform(0, type === 'float' ? 'float' : type === 'uint' ? 'uint' : 'int'), often, (f) => +get(f));
  }
  let count = 0;
  function textureOf(type, get) {
    const deep = type === 'sampler3D', first = get(null) || (deep ? blank3 : blank2), id = 'tex' + count++, node = deep ? TSL.texture3D(first, TSL.vec3(0)) : TSL.texture(first, TSL.vec2(0)); node.getUniformHash = () => id; // two uniforms may hold the same texture
    return node.onObjectUpdate((f) => { const now = get(f) || (deep ? blank3 : blank2); if (now !== node.value) node.value = now; });
  }

  // @sec: one stage of a shader as a node of three's
  class Stage extends Node {
    static get type() { return 'GameShaderStage'; }
    constructor(tree, stage, inputs) { super('vec4'); this.tree = tree; this.stage = stage; this.inputs = inputs; this.global = true; this.nodes = [...inputs.values()].map((q) => q.node).filter(Boolean); }
    generateNodeType() { return 'vec4'; }
    generate(builder, output) {
      const { tree, stage, inputs } = this, P = new Map(), before = [], heads = [], outs = [], T = gpu ? { let: (n, t) => `var<private> ${n} : ${builder.getType(t)};` } : { let: (n, t) => `${t} ${n};` }, cast = (t, s) => (gpu ? `${builder.getType(t)}(${s})` : `${t}(${s})`);
      const priv = (n, t) => { heads.push(T.let(n, t)); return n; };
      const reach = (n, g) => {
        if (P.has(n)) return P.get(n); const q = inputs.get(n); let r = null;
        if (n === 'gl_Position') r = { type: 'vec4', code: priv('outAt', 'vec4') }; else if (n === 'gl_PointSize') r = { type: 'float', code: priv('outSize', 'float') };
        else if (g && g.kind === 'out' && g.location === 1) r = { type: 'vec4', code: priv('outColor1', 'vec4') }; else if (n === 'gl_FragColor' || (g && g.kind === 'out')) r = { type: 'vec4', code: priv('outColor', 'vec4') }; else if (n === 'gl_FragDepth' || n === 'gl_FragDepthEXT') { r = { type: 'float', code: priv('outDepth', 'float') }; outs.push([builder.getFragDepth(), 'outDepth']); }
        else if (n === 'gl_PointCoord') { const c = priv('inPoint', 'vec2'), k = inputs.get('#point'); before.push(`${c} = ${k ? k.node.build(builder, 'vec2') : gpu ? 'vec2<f32>(.5)' : 'gl_PointCoord'}`); r = { type: 'vec2', code: c }; }
        else if (n === 'gl_FrontFacing') { const c = priv('inFront', 'bool'); before.push(`${c} = ${builder.getFrontFacing()}`); r = { type: 'bool', code: c }; }
        else if (n === 'gl_VertexID' || n === 'gl_InstanceID') { const c = priv('in' + n.slice(3), 'int'); before.push(`${c} = ${cast('int', n === 'gl_VertexID' ? builder.getVertexIndex() : builder.getInstanceIndex())}`); r = { type: 'int', code: c }; }
        else if (n === 'gl_FragCoord') { const c = priv('inCoord', 'vec4'); if (gpu) { builder.getFragCoord(); before.push(`${c} = vec4<f32>(fragCoord.x, ${inputs.get('#high').node.build(builder, 'float')} - fragCoord.y, fragCoord.zw)`); } else before.push(`${c} = gl_FragCoord`); r = { type: 'vec4', code: c }; }
        else if (q && q.kind === 'varying') { const s = q.node.build(builder, q.type), c = priv('v_' + n, q.type); if (stage === 'vertex') outs.push([s, c]); else before.push(`${c} = ${s}`); r = { type: q.type, code: c }; }
        else if (q && q.kind === 'attribute') { const c = priv('a_' + n, q.type); let s = q.node ? q.node.build(builder, q.real || q.type) : null; if (s && q.real) s = cast(q.type, s); if (!s) s = q.type === 'vec4' ? cast('vec4', '0., 0., 0., 1.') : cast(q.type, '0.'); before.push(`${c} = ${s}`); r = { type: q.type, code: c }; }
        else if (q && q.kind === 'sampler') { const s = q.node.build(builder, 'property'), tex = q.node.value; r = { type: q.type, code: s, sampler: s + '_sampler', node: q.node, depth: gpu && tex.isDepthTexture, flip: gpu && !!(tex.isRenderTargetTexture || tex.isFramebufferTexture || tex.isDepthTexture), raw: gpu && builder.isUnfilterable(tex), many: gpu && many(tex), flat: gpu && !tex.generateMipmaps && !(tex.mipmaps && tex.mipmaps.length) }; }
        else if (q && q.kind === 'uniform') { const arr = /^(\w+)\[/.exec(q.type), s = q.node.build(builder, arr ? 'property' : q.type === 'bool' ? 'int' : q.type), pad = arr ? { float: '.x', int: '.x', vec2: '.xy', vec3: '.xyz' }[arr[1]] || '' : undefined; r = q.type === 'bool' ? { type: 'bool', code: `(${s} != 0)` } : { type: q.type, code: s, pad }; }
        P.set(n, r); return r;
      };
      let made; try { made = (gpu ? toWGSL : toGLSL)(tree, { stage, outside: reach, texel: (o) => (o && o.raw ? near(o, heads, builder) : null) }); } catch (e) { e.message += ` [${stage} of ${this.label}]`; throw e; }
      const code = builder.getCodeFromNode(this, 'code'); code.code = heads.join('\n') + '\n' + made.code; if (!(builder.codes[builder.shaderStage] || []).includes(code)) (builder.codes[builder.shaderStage] ||= []).push(code);
      const main = stage === 'vertex' ? 'outAt' : 'outColor'; if (!P.has(stage === 'vertex' ? 'gl_Position' : 'gl_FragColor') && !heads.some((h) => h.includes(main))) code.code = T.let(main, 'vec4') + '\n' + code.code;
      const quad = stage === 'vertex' && inputs.get('#corner'); let after = null; // a point as a square: move this corner away from the point
      if (quad) { const c = quad.node.build(builder, 'vec2'), view = inputs.get('#view').node.build(builder, 'vec2'), pc = inputs.get('#point').node.build(builder, 'vec2'); if (!P.has('gl_PointSize')) heads.push(T.let('outSize', 'float')), before.push('outSize = 1.'), code.code = T.let('outSize', 'float') + '\n' + code.code; const [V2, V4] = gpu ? ['vec2<f32>', 'vec4<f32>'] : ['vec2', 'vec4']; after = [`outAt = ${V4}(outAt.xy + ${c} * max(outSize, 1.) / ${view} * outAt.w, outAt.zw)`, `${pc} = ${V2}(${c}.x, -${c}.y) * .5 + .5`]; }
      for (const l of before) builder.addLineFlowCode(l, this); builder.addLineFlowCode(`${made.main}()`, this); if (after) for (const l of after) builder.addLineFlowCode(l, this); if (gpu && stage === 'vertex') builder.addLineFlowCode('outAt.z = (outAt.z + outAt.w) * .5', this); /* WebGPU's depth is 0 to 1 */ for (const [to, c] of outs) builder.addLineFlowCode(`${to} = ${c}`, this); return builder.format(main, 'vec4', output);
    }
  }
  /// The second picture of a shader that draws two at once (the clouds: color, and how far away). It is there once the stage is written.
  class Second extends Node { static get type() { return 'GameShaderSecond'; } constructor(first) { super('vec4'); this.first = first; } generateNodeType() { return 'vec4'; } generate(builder, output) { this.first.build(builder, 'vec4'); return builder.format('outColor1', 'vec4', output); } }
  /// Depth of a target with several samples a pixel: WebGPU does not melt it down, so one of its samples is read (LOWEST).
  const many = (t) => gpu && renderer.backend.utils.getTextureSampleData(t).primarySamples > 1;
  /// Reads a texture that has no sampler (nearest pixel, or numbers the chip cannot smooth): smoothing by hand where the texture asks for it.
  function near(o, heads, builder) {
    const t = o.node.value, smooth = t.magFilter !== W.NearestFilter, name = 'read_' + o.code.replace(/\W/g, '_'); if (heads.some((h) => h.includes(`fn ${name}(`))) return name; const comp = builder.getComponentTypeFromTexture(t), deep = o.depth, W3 = (w, c, n) => (w === W.RepeatWrapping ? `((${c} % ${n}) + ${n}) % ${n}` : `clamp(${c}, 0, ${n} - 1)`), type = deep ? (many(t) ? 'texture_depth_multisampled_2d' : 'texture_depth_2d') : `texture_2d<${comp.charAt(0)}32>`;
    if (o.type !== 'sampler2D') throw new Error('a 3D texture without a sampler'); const load = (x, y) => (deep ? `textureLoad(t, vec2<i32>(${x}, ${y}), ${many(t) ? LOWEST : 0})` : `vec4<f32>(textureLoad(t, vec2<i32>(${x}, ${y}), 0))`), R = deep ? 'f32' : 'vec4<f32>';
    heads.push(`fn ${name}(t : ${type}, uv : vec2<f32>) -> ${R} { let n = vec2<i32>(textureDimensions(t)); let p = uv * vec2<f32>(n)${smooth ? ' - .5' : ''}; let i = vec2<i32>(floor(p)); let x0 = ${W3(t.wrapS, 'i.x', 'n.x')}; let y0 = ${W3(t.wrapT, 'i.y', 'n.y')}; ${smooth ? `let f = fract(p); let x1 = ${W3(t.wrapS, '(i.x + 1)', 'n.x')}; let y1 = ${W3(t.wrapT, '(i.y + 1)', 'n.y')}; return mix(mix(${load('x0', 'y0')}, ${load('x1', 'y0')}, f.x), mix(${load('x0', 'y1')}, ${load('x1', 'y1')}, f.x), f.y);` : `return ${load('x0', 'y0')};`} }`); return name;
  }

  // @sec: a material
  const view = () => updated(TSL.uniform(new W.Vector2()), 'render', (() => { const v = new W.Vector2(); return () => { const t = renderer.getRenderTarget(); return t ? v.set(t.width, t.height) : renderer.getDrawingBufferSize(v); }; })());
  const high = () => TSL.uniform(0).setGroup(TSL.renderGroup).onRenderUpdate(() => { const t = renderer.getRenderTarget(); return t ? t.height : renderer.getDrawingBufferSize(size).y; });
  function build(m, builder) {
    if (!gpu) smallNumbers(builder); const t0 = performance.now(), { object, geometry, scene } = builder, L = lightsOf(builder.lightsNode ? builder.lightsNode.getLights() : []), src = shaderOf(m, definesOf(m, object, geometry, scene, L)), often = own(object, 'onBeforeRender') ? 'object' : 'render', shared = new Map(), nodes = {};
    /// One node a uniform, whichever stage asks first.
    const uni = (name, type) => {
      if (shared.has(name)) return shared.get(name); let how = null; const lit = /^(\w+)__(\d+)__(\w+)$/.exec(name);
      if (lit) how = ['render', lightValue(lit[1], +lit[2], lit[3], L)]; else if (name === 'ambientLightColor') how = ['render', lightValue(name, 0, '', L)]; else if (name in ENGINE) how = ENGINE[name]; else if (name in FOG && scene.fog && (m.fog || !(name in src.uniforms))) how = FOG[name];
      else if (src.uniforms[name] && !/^sampler/.test(type)) { const u = src.uniforms[name]; how = [often, () => u.value]; } else if (src.uniforms[name]) { const u = src.uniforms[name]; how = ['object', () => u.value]; } else if (name in BUILT && !m.isShaderMaterial) how = ['object', (f) => BUILT[name](m, f)];
      if (!how) throw new Error(`no value for ${name}`); const node = /^sampler/.test(type) ? textureOf(type, how[1]) : uniformOf(type, how[1], how[0]), r = { kind: /^sampler/.test(type) ? 'sampler' : 'uniform', type, node }; shared.set(name, r); return r;
    };
    const vary = new Map(), T = {}; for (const stage of ['vertex', 'fragment']) T[stage] = parse(flatLights(src[stage]));
    const seen = new Set(wordsOf(T.fragment)); // a varying nobody reads is not handed on
    for (const stage of ['vertex', 'fragment']) {
      const inputs = new Map(), said = new Set(wordsOf(T[stage]));
      for (const g of T[stage].globals) {
        if (!said.has(g.name)) continue; if (g.kind === 'uniform') inputs.set(g.name, uni(g.name, g.type));
        else if (g.kind === 'varying' || (stage === 'fragment' && g.kind === 'attribute')) { if (stage === 'vertex' && !seen.has(g.name)) continue; if (!vary.has(g.name)) vary.set(g.name, TSL.varyingProperty(g.type, 'v_' + g.name + 'x')); inputs.set(g.name, { kind: 'varying', type: g.type, node: vary.get(g.name) }); }
        else if (g.kind === 'attribute') inputs.set(g.name, { kind: 'attribute', type: g.type, ...attributeOf(g.name, g.type, builder) });
      }
      if (gpu && said.has('gl_FragCoord')) inputs.set('#high', { kind: 'uniform', type: 'float', node: high() });
      if (object.isPointSquares) { if (!vary.has('#point')) vary.set('#point', TSL.varyingProperty('vec2', 'v_pointx')); inputs.set('#point', { kind: 'varying', type: 'vec2', node: vary.get('#point') }); if (stage === 'vertex') { inputs.set('#corner', { kind: 'attribute', type: 'vec2', node: TSL.attribute('gpuCorner', 'vec2') }); inputs.set('#view', { kind: 'uniform', type: 'vec2', node: view() }); } }
      nodes[stage] = new Stage(T[stage], stage, inputs); nodes[stage].label = m.name || m.type; if (stage === 'fragment' && T.fragment.globals.some((g) => g.kind === 'out' && g.location === 1 && said.has(g.name))) nodes.fragment = TSL.outputStruct(nodes.fragment, new Second(nodes.fragment));
    }
    stats.shaders++; stats.ms += performance.now() - t0; return nodes;
  }
  /// Lights come as arrays of structs: each of their numbers becomes a uniform of its own.
  function flatLights(text) {
    let s = text; const used = new Map();
    s = s.replace(/uniform\s+(DirectionalLight|HemisphereLight|PointLight|SpotLight)\s+(\w+)\s*\[\s*(\d+)\s*\]\s*;/g, (_, type, name, n) => { const f = new RegExp(`struct\\s+${type}\\s*{([^}]*)}`).exec(text)[1], fields = [...f.matchAll(/(\w+)\s+(\w+)\s*;/g)].map((q) => [q[1], q[2]]); used.set(name, { type, fields }); return Array.from({ length: +n }, (_q, i) => fields.map(([t, k]) => `uniform ${t} ${name}__${i}__${k};`).join(' ')).join('\n'); });
    for (const [name, { type, fields }] of used) s = s.replace(new RegExp(`\\b${name}\\s*\\[\\s*(\\d+)\\s*\\]`, 'g'), (_, i) => `${type}(${fields.map(([, k]) => `${name}__${i}__${k}`).join(', ')})`); return s;
  }
  const wordsOf = (tree) => { const F = new Map(); for (const f of tree.functions) if (f.k === 'fn') F.set(f.name, [...(F.get(f.name) || []), f]); const W2 = new Set(), go = (name) => { for (const f of F.get(name) || []) { if (f.seen) continue; f.seen = true; for (let i = f.from; i < f.to; i++) { const t = tree.tokens[i]; if (t.k !== 'word' || W2.has(t.s)) continue; W2.add(t.s); if (F.has(t.s)) go(t.s); } } }; for (const f of tree.functions) f.seen = false; go('main'); for (const g of tree.globals) if (g.v) for (let i = g.from; i < g.to; i++) if (tree.tokens[i].k === 'word' && W2.has(g.name)) W2.add(tree.tokens[i].s); return W2; };
  /// On the fallback a single whole number of less than 32 bits comes in as a float, but three's builder calls it an int.
  function smallNumbers(builder) { const B = Object.getPrototypeOf(builder); if (B.gameTypes) return; B.gameTypes = true; const was = B.getTypeFromAttribute; B.getTypeFromAttribute = function (a) { const t = was.call(this, a), of = (a.isInterleavedBufferAttribute ? a.data : a).array; return t === 'int' && a.gpuType !== W.IntType && !(of instanceof Int32Array || of instanceof Uint32Array) ? 'float' : t; }; }
  function attributeOf(name, type, builder) {
    if (name === 'instanceMatrix') return { node: TSL.referenceAttribute('instanceMatrix', 'mat4') }; if (name === 'instanceColor') return { node: TSL.referenceAttribute('instanceColor', 'vec3') };
    const at = builder.geometry.getAttribute(name); if (!at) return { node: null }; const real = builder.getTypeFromAttribute(at), n = /^vec(\d)$/.exec(type); if (!/^[iu]/.test(real)) return { node: TSL.attribute(name, type) }; // whole numbers are read as such and turned into floats, as WebGL does by itself
    const whole = real.startsWith('u') ? 'uint' : 'int', t = n ? `${whole[0]}vec${n[1]}` : whole; return { node: TSL.attribute(name, t), real: t };
  }

  // @sec: into the renderer
  const plain = renderer.library.fromMaterial.bind(renderer.library), grey = (e, m) => { stats.failed.push(`${m.name || m.type}: ${e.message}`); console.error('gpu: ' + (m.name || m.type) + ': ' + e.message); };
  renderer.library.fromMaterial = (m) => (m.isNodeMaterial ? plain(m) : { isNodeMaterial: true, build(builder) {
    let n; watch(m); try { n = build(m, builder); } catch (e) { grey(e, m); n = { vertex: TSL.vec4(0, 0, 0, 1), fragment: TSL.vec4(1, 0, 1, 1) }; }
    for (const stage of ['vertex', 'fragment']) { builder.addStack(); builder.stack.outputNode = n[stage]; builder.addFlow(stage, builder.removeStack()); } builder.observer = ALWAYS;
  } });
  const ALWAYS = { needsRefresh: () => FULL }, FULL = 2;
  /// How a shader reads a texture is written into it: which row is on top, how many samples, filtered or not. A uniform may get another kind later (smooth edges switched off, a target where nothing was): then its material is written anew.
  const WHOLE = [W.RedIntegerFormat, W.RGIntegerFormat, W.RGBIntegerFormat, W.RGBAIntegerFormat], watched = new Map(), kindOf = (t) => (t && t.isTexture ? [!!t.isDepthTexture, !!(t.isRenderTargetTexture || t.isFramebufferTexture || t.isDepthTexture), many(t), t.type === W.FloatType, WHOLE.includes(t.format), t.magFilter, t.minFilter, !t.generateMipmaps && !t.mipmaps?.length].join() : '');
  function watch(m) {
    if (!gpu || !m.isShaderMaterial) return; const seen = Object.values(m.uniforms).filter((u) => u && (u.value === null || u.value?.isTexture)).map((u) => ({ u, kind: kindOf(u.value) })); if (!seen.length) return;
    if (!watched.has(m)) { const gone = () => { watched.delete(m); m.removeEventListener('dispose', gone); }; m.addEventListener('dispose', gone); } watched.set(m, seen);
  }
  /// Before a picture: is every shader still right for its textures?
  function check() { for (const [m, seen] of watched) { let other = false; for (const s of seen) { const k = kindOf(s.u.value); if (k !== s.kind) { s.kind = k; other = true; } } if (other) m.needsUpdate = true; } }
  const N = renderer._nodes, key = N.getCustomProgramCacheKey.bind(N); N.getCustomProgramCacheKey = (m, scene) => (m.isNodeMaterial ? key(m, scene) : `${m.uuid}${JSON.stringify(m.defines || '')}${toScreen() ? 's' : 'l'}${m.version}`);
  return { stats, check };
}
