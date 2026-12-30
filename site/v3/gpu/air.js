/* Low fog on the road that moves: it opens in front of a rider, curls in behind them, and cars and other skaters push it aside. Only with gpu=1, because the graphics chip works out the moving air itself
   (compute shaders, which WebGL does not have). Only with `air=1` in the address: George liked the effect and saw no use for it on the road (2026-12-30).
   A box of small cells goes along with the rider. It lies on the ground and follows its slopes. Every picture: the air carries itself and the fog along, is pushed by who moves through it, and is
   made to flow around instead of piling up (pressure); then each cell gets its light. The fog is drawn as curtains across the view, one behind the other, each standing on the road. */
const NX = 128, NY = 12, NZ = 128, CELL = 0.45, RISE = 0.2; // cells, and their size along the ground and upwards (m)
const AHEAD = 17, MOVERS = 16, ROUNDS = 5; // the box lies mostly in front (m); who pushes the air, at most; rounds of pressure a picture
const HN = 64, HSIZE = NX * CELL / HN, CURTAINS = 26, NEAREST = 1.1, FARTHEST = 44; // heights of the ground under the box; the curtains and where they stand (m)
const LOW = 0.3, FULL = 0.7; // fog in the weather (0..1): from where on some lies on the road, and all of it

// @sec: the moving air
const HEAD = `
struct Mover { at : vec4f, go : vec4f, way : vec4f } // x, height over the ground, z, half width | speed x, up, z, half length | heading x, z, height, how bright its lights are
struct Step { mid : vec4i, wind : vec4f, sun : vec4f, sky : vec4f, key : vec4f, n : vec4f, who : array<Mover, ${MOVERS}> } // middle cell now and before | wind x, z, time, seconds | towards the light, fog 0..1 | colors | movers
@group(0) @binding(0) var<uniform> S : Step;
@group(0) @binding(1) var was : texture_3d<f32>;
@group(0) @binding(2) var goes : texture_storage_3d<rgba16float, write>;
@group(0) @binding(3) var smooth3 : sampler;
@group(0) @binding(4) var<storage, read_write> press : array<f32>;
@group(0) @binding(5) var<storage, read_write> spread : array<f32>;
const N = vec3i(${NX}, ${NY}, ${NZ}); const D = vec3f(${CELL}, ${RISE}, ${CELL});
fn wrap(c : vec3i) -> vec3i { return vec3i(c.x & ${NX - 1}, clamp(c.y, 0, ${NY - 1}), c.z & ${NZ - 1}); }
fn slot(c : vec3i) -> u32 { let q = wrap(c); return u32(q.x + ${NX} * (q.y + ${NY} * q.z)); }
/// The cell of the world that this place of the box holds: the box is reused around its edges as it moves on.
fn world(id : vec3u, mid : vec2i) -> vec3i { let i = vec3i(id); let h = vec2i(${NX / 2}, ${NZ / 2}); let r = (i.xz - mid + h) & vec2i(${NX - 1}, ${NZ - 1}); let w = r + mid - h; return vec3i(w.x, i.y, w.y); }
fn inside(c : vec2i, mid : vec2i) -> bool { let r = c - mid + vec2i(${NX / 2}, ${NZ / 2}); return all(r >= vec2i(0)) && all(r < vec2i(${NX}, ${NZ})); }
fn load(c : vec3i) -> vec4f { return textureLoad(was, wrap(c), 0); }
fn hash(p : vec3i) -> f32 { var n = (u32(p.x) * 73856093u) ^ (u32(p.y) * 19349663u) ^ (u32(p.z) * 83492791u); n = (n ^ (n >> 13u)) * 1274126177u; return f32((n ^ (n >> 16u)) & 65535u) / 65535.; }
fn noise(p : vec3f) -> f32 { let i = vec3i(floor(p)); let f = fract(p); let u = f * f * (3. - 2. * f);
  let a = mix(mix(hash(i), hash(i + vec3i(1, 0, 0)), u.x), mix(hash(i + vec3i(0, 1, 0)), hash(i + vec3i(1, 1, 0)), u.x), u.y);
  let b = mix(mix(hash(i + vec3i(0, 0, 1)), hash(i + vec3i(1, 0, 1)), u.x), mix(hash(i + vec3i(0, 1, 1)), hash(i + vec3i(1, 1, 1)), u.x), u.y); return mix(a, b, u.z); }
/// The fog that lies there when nobody has come through: banks of different height that drift with the wind.
fn still(p : vec3f) -> f32 { let q = p - vec3f(S.wind.x, 0., S.wind.y) * S.wind.z; let bank = noise(vec3f(q.x, S.wind.z * .35, q.z) * .13); let fine = noise(vec3f(q.x * .55, p.y * 1.3 - S.wind.z * .12, q.z * .55)) * .62 + noise(vec3f(q.x * 1.35, p.y * 2.2 - S.wind.z * .2, q.z * 1.35)) * .38;
  let top = .22 + 1.15 * smoothstep(.2, .85, bank); let h = p.y / top; return max(0., exp(-h * h) * (.35 + .95 * smoothstep(.25, .8, bank)) - .75 * (1. - fine) * smoothstep(.0, 1.1, h)) * smoothstep(.2, .62, fine + .22 * bank) * 1.2; }
`;
const ADVECT = HEAD + `
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) id : vec3u) {
  let c = world(id, S.mid.xy); let p = (vec3f(c) + .5) * D; let dt = S.wind.w; let calm = vec3f(S.wind.x, 0., S.wind.y); let rest = still(p);
  if (!inside(c.xz, S.mid.zw)) { textureStore(goes, id, vec4f(calm, rest)); return; }
  let v = load(c).xyz; let q = p - v * dt; let qc = vec3i(floor(q / D)); var a = vec4f(calm, rest);
  if (inside(qc.xz, S.mid.zw)) { a = textureSampleLevel(was, smooth3, q / D / vec3f(N), 0.); }
  var u = mix(a.xyz, calm, 1. - exp(-dt * .55)); var d = mix(a.w, rest, 1. - exp(-dt * .3));
  // a little swirl of its own wherever the air already moves
  let quick = length(u - calm); let e = vec3f(p.x * .9, p.y * 1.4, p.z * .9) + vec3f(0., S.wind.z * .8, 0.);
  u += (vec3f(noise(e), noise(e + 31.7), noise(e + 77.3)) - .5) * vec3f(1., .6, 1.) * min(quick, 7.) * 13. * dt;
  for (var i = 0; i < i32(S.n.x); i++) { let m = S.who[i]; let r = p.xz - m.at.xz; let f = m.way.xy; let along = dot(r, f); let side = dot(r, vec2f(-f.y, f.x)); let back = length(m.go.xz) * dt; // the way since the last picture counts too
    let far = vec2f(max(0., max(along - m.go.w, -along - m.go.w - back)), max(0., abs(side) - m.at.w)); let over = max(0., max(p.y - m.at.y - m.way.z, m.at.y - p.y)); let off = length(vec3f(far, over)); if (off > 1.7) { continue; } let w = 1. - smoothstep(.15, 1., off);
    let speed = length(m.go.xz); let out = vec2f(-f.y, f.x) * clamp(side / (m.at.w + .3), -1., 1.); let push = vec3f(m.go.x * .55 + out.x * speed * .32, m.go.y * .5 + speed * .06, m.go.z * .55 + out.y * speed * .32);
    u = mix(u, push, w * min(1., speed * .4)); d *= 1. - w * min(1., speed * dt * 1.6);
    let rim = smoothstep(.75, 1.15, off) * (1. - smoothstep(1.2, 1.7, off)) * smoothstep(-m.go.w - back - .2, -m.go.w, along) * exp(-p.y * p.y * .9); d = max(d, mix(d, min(1.2, rest * 1.7), rim * min(speed * dt * 1.4, .6))); u.y += rim * min(speed, 14.) * .09; } // what it pushes away stands beside it and rolls over
  if (id.y == 0u) { u.y = max(u.y, 0.) * .5; }
  textureStore(goes, id, vec4f(clamp(u, vec3f(-24.), vec3f(24.)), clamp(d, 0., 3.)));
}`;
const SPREAD = HEAD + `
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) id : vec3u) {
  let c = vec3i(id); let up = select(load(c + vec3i(0, 1, 0)).y, 0., id.y == ${NY - 1}u); let down = select(load(c - vec3i(0, 1, 0)).y, 0., id.y == 0u);
  spread[slot(c)] = (load(c + vec3i(1, 0, 0)).x - load(c - vec3i(1, 0, 0)).x + load(c + vec3i(0, 0, 1)).z - load(c - vec3i(0, 0, 1)).z) / (2. * D.x) + (up - down) / (2. * D.y);
  if (!inside(world(id, S.mid.xy).xz, S.mid.zw)) { press[slot(c)] = 0.; }
}`;
/// One half of the cells, those that touch only the other half.
const PRESS = (odd) => HEAD + `
fn at(c : vec3i) -> f32 { return select(0., press[slot(c)], inside(c.xz, S.mid.xy)); }
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) id : vec3u) {
  if (((id.x + id.y + id.z) & 1u) != ${odd}u) { return; } let c = world(id, S.mid.xy); let a = 1. / (D.x * D.x); let b = 1. / (D.y * D.y); let top = select(at(c + vec3i(0, 1, 0)), 0., id.y == ${NY - 1}u);
  let next = ((at(c + vec3i(1, 0, 0)) + at(c - vec3i(1, 0, 0)) + at(c + vec3i(0, 0, 1)) + at(c - vec3i(0, 0, 1))) * a + (top + at(c - vec3i(0, 1, 0))) * b - spread[slot(c)]) / (4. * a + 2. * b);
  let s = slot(c); press[s] = mix(press[s], next, 1.25);
}`;
const FLOW = HEAD + `
fn at(c : vec3i) -> f32 { return select(0., press[slot(c)], inside(c.xz, S.mid.xy)); }
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) id : vec3u) {
  let c = world(id, S.mid.xy); let a = load(c); let top = select(at(c + vec3i(0, 1, 0)), 0., id.y == ${NY - 1}u);
  let g = vec3f(at(c + vec3i(1, 0, 0)) - at(c - vec3i(1, 0, 0)), top - at(c - vec3i(0, 1, 0)), at(c + vec3i(0, 0, 1)) - at(c - vec3i(0, 0, 1))) / (2. * D);
  textureStore(goes, id, vec4f(a.xyz - g, a.w));
}`;
/// What the curtains read: the light that reaches a cell, and its fog.
const LIGHT = HEAD + `
fn fog(p : vec3f) -> f32 { return textureSampleLevel(was, smooth3, p / D / vec3f(N), 0.).w * step(p.y, ${(NY * RISE).toFixed(2)}); }
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) id : vec3u) {
  let c = world(id, S.mid.xy); let p = (vec3f(c) + .5) * D; let d = load(c).w; let L = normalize(vec3f(S.sun.x, max(S.sun.y, .3), S.sun.z));
  let above = fog(p + L * .35) * .35 + fog(p + L * .8) * .5 + fog(p + L * 1.5) * .7; let open = exp(-above * 2.2); var light = S.sky.rgb * (.5 + .5 * exp(-above * 1.3)) + S.key.rgb * open;
  for (var i = 0; i < i32(S.n.x); i++) { let m = S.who[i]; if (m.way.w <= 0.) { continue; } let r = p.xz - m.at.xz; let f = m.way.xy; let along = dot(r, f); let side = dot(r, vec2f(-f.y, f.x)); let ahead = along - m.go.w;
    if (ahead > 0.) { let wide = .7 + ahead * .3; let up = (p.y - .55) / (.45 + ahead * .09); light += vec3f(1., .86, .62) * m.way.w * exp(-side * side / (wide * wide) - up * up) / (1. + ahead * ahead * .035); }
    let tail = -along - m.go.w; if (tail > -.3) { let q = vec3f(tail, side * .8, p.y - .7); light += vec3f(1., .07, .03) * m.way.w * .55 / (1. + 2.2 * dot(q, q)); } }
  let edge = abs(vec2f(c.xz - S.mid.xy)) / vec2f(${NX / 2}., ${NZ / 2}.); let near = 1. - smoothstep(.72, .97, max(edge.x, edge.y));
  textureStore(goes, id, vec4f(light, d * near * S.sun.w));
}`;

// @sec: the curtains
const VS = `attribute vec2 aAt; attribute vec2 aStand; uniform sampler2D uHigh; uniform vec3 uEye, uAlong; uniform float uWide, uTall; varying vec3 vAt; varying vec4 vRay; varying float vKeep;
  float high(vec2 p){ vec2 g = p / ${HSIZE.toFixed(4)} - .5, f = fract(g); ivec2 i = ivec2(floor(g)); ivec2 j = i + 1; i &= ivec2(${HN - 1}); j &= ivec2(${HN - 1});
    return mix(mix(texelFetch(uHigh, i, 0).r, texelFetch(uHigh, ivec2(j.x, i.y), 0).r, f.x), mix(texelFetch(uHigh, ivec2(i.x, j.y), 0).r, texelFetch(uHigh, j, 0).r, f.x), f.y); }
  void main(){
    float z = aStand.x; vec2 side = vec2(-uAlong.z, uAlong.x), p = uEye.xz + uAlong.xz * z + side * aAt.x * (z * uWide + 1.); float g = high(p), y = aAt.y * uTall;
    vec2 fall = vec2(high(p + vec2(1., 0.)) - high(p - vec2(1., 0.)), high(p + vec2(0., 1.)) - high(p - vec2(0., 1.))) * .5; vKeep = 1. - smoothstep(.22, .5, length(fall)); // it runs off steep ground
    vAt = vec3(p.x, y, p.y); vec3 w = vec3(p.x, g + y, p.y), r = (w - uEye) / z; // the way of the look for each metre forward
    vRay = vec4(r.xz, ((g + y - uEye.y) - (g - high(uEye.xz))) / z, aStand.y); gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.);
  }`;
const FS = `precision highp float; precision highp sampler3D; uniform sampler3D uAir, uGrain; uniform vec3 uDrift; uniform float uThick, uTall; varying vec3 vAt; varying vec4 vRay; varying float vKeep;
  void main(){
    float deep = vRay.w, down = max(-vRay.z, 0.), part = clamp(vAt.y / max(down * deep, .001), 0., 1.);  // this curtain stands for the air behind it up to the next one, or up to the road
    float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy + deep * 61., vec2(.06711056, .00583715)))), go = deep * part * (.3 + .4 * grain);
    vec3 p = vAt + vec3(vRay.x, vRay.z, vRay.y) * go; vec4 a = texture(uAir, vec3(p.x / ${(NX * CELL).toFixed(3)}, p.y / ${(NY * RISE).toFixed(3)}, p.z / ${(NZ * CELL).toFixed(3)}));
    vec3 q = p * vec3(.33, .5, .33) - uDrift; float n = texture(uGrain, q).r * .6 + texture(uGrain, q * 2.7 + .37).r * .4, body = clamp(a.a - (1. - n) * .95 * smoothstep(1.5, .2, a.a), 0., 1.) * 1.7; // wisps: finer than the cells
    float top = 1. - smoothstep(.75, 1., p.y / uTall), k = 1. - exp(-body * vKeep * top * uThick * deep * part * length(vRay.xyz)); if (k < .002) discard;
    gl_FragColor = vec4(a.rgb, k);
    #include <colorspace_fragment>
  }`;
/// Soft noise in a small box that repeats, 0..1: for the wisps.
function grainOf(W, n = 32) {
  const cell = (f) => Float32Array.from({ length: f ** 3 }, (_, i) => { const s = Math.sin(i * 127.1 + f * 311.7) * 43758.5453; return s - Math.floor(s); }), layers = [[4, 0.55], [8, 0.3], [16, 0.15]].map(([f, w]) => [f, w, cell(f)]), out = new Uint8Array(n ** 3), ease = (t) => t * t * (3 - 2 * t);
  for (let z = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { let v = 0; for (const [f, w, a] of layers) { const s = f / n, i = Math.floor(x * s), j = Math.floor(y * s), k = Math.floor(z * s), u = ease(x * s - i), t = ease(y * s - j), r = ease(z * s - k); for (let c = 0; c < 8; c++) { const p = c & 1, q = (c >> 1) & 1, o = c >> 2; v += w * (p ? u : 1 - u) * (q ? t : 1 - t) * (o ? r : 1 - r) * a[((k + o) % f * f + (j + q) % f) * f + (i + p) % f]; } } out[(z * n + y) * n + x] = 255 * Math.min(1, Math.max(0, (v - 0.5) * 1.7 + 0.5)); }
  const t = new W.Data3DTexture(out, n, n, n); t.format = W.RedFormat; t.type = W.UnsignedByteType; t.minFilter = t.magFilter = W.LinearFilter; t.wrapS = t.wrapT = t.wrapR = W.RepeatWrapping; t.unpackAlignment = 1; t.needsUpdate = true; return t;
}
/// The strips of all curtains, the farthest first. aAt: across (-1..1) and up (0..1), aStand: how far away, and how far to the next one.
function curtains(W) {
  const across = 28, at = [], stand = [], index = [], where = (k) => NEAREST * (FARTHEST / NEAREST) ** (k / CURTAINS);
  for (let k = CURTAINS - 1; k >= 0; k--) { const z = where(k), deep = where(k + 1) - z, n = at.length / 2; for (let i = 0; i <= across; i++) for (const y of [0, 1]) { at.push(i / across * 2 - 1, y); stand.push(z, deep); } for (let i = 0; i < across; i++) { const a = n + i * 2; index.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } }
  const g = new W.BufferGeometry(); g.setAttribute('position', new W.Float32BufferAttribute(new Float32Array(at.length / 2 * 3), 3)); g.setAttribute('aAt', new W.Float32BufferAttribute(at, 2)); g.setAttribute('aStand', new W.Float32BufferAttribute(stand, 2)); g.setIndex(index); return g;
}

// @sec: once a picture
/// The moving road fog of a game. groundAt(x, z, y) -> true height, drawY(y, air) -> drawn height. watch(entities): everybody drawn there pushes the air.
export function createAir({ THREE: W, renderer, scene, camera, groundAt, drawY, up = 1, always = false }) {
  const device = renderer.backend.device, box = () => { const t = new W.Storage3DTexture(NX, NY, NZ); t.type = W.HalfFloatType; t.format = W.RGBAFormat; t.wrapS = t.wrapR = W.RepeatWrapping; t.wrapT = W.ClampToEdgeWrapping; t.generateMipmaps = false; renderer.initTexture(t); return t; };
  const lit = box(), size = { size: [NX, NY, NZ], dimension: '3d', format: 'rgba16float', usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING }, pair = [device.createTexture(size), device.createTexture(size)], shown = renderer.backend.get(lit).texture;
  const cells = NX * NY * NZ, hold = (n) => device.createBuffer({ size: n, usage: GPUBufferUsage.STORAGE }), press = hold(cells * 4), spread = hold(cells * 4), raw = new ArrayBuffer(96 + MOVERS * 48), F = new Float32Array(raw), I = new Int32Array(raw), step = device.createBuffer({ size: raw.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const smooth3 = device.createSampler({ magFilter: 'linear', minFilter: 'linear', addressModeU: 'repeat', addressModeV: 'clamp-to-edge', addressModeW: 'repeat' }), C = GPUShaderStage.COMPUTE;
  const layout = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: C, buffer: { type: 'uniform' } }, { binding: 1, visibility: C, texture: { viewDimension: '3d' } }, { binding: 2, visibility: C, storageTexture: { format: 'rgba16float', viewDimension: '3d' } }, { binding: 3, visibility: C, sampler: {} }, { binding: 4, visibility: C, buffer: { type: 'storage' } }, { binding: 5, visibility: C, buffer: { type: 'storage' } }] });
  const pipe = (code) => device.createComputePipeline({ layout: device.createPipelineLayout({ bindGroupLayouts: [layout] }), compute: { module: device.createShaderModule({ code }), entryPoint: 'main' } }), P = { advect: pipe(ADVECT), spread: pipe(SPREAD), even: pipe(PRESS(0)), odd: pipe(PRESS(1)), flow: pipe(FLOW), light: pipe(LIGHT) };
  const group = (a, b) => device.createBindGroup({ layout, entries: [{ binding: 0, resource: { buffer: step } }, { binding: 1, resource: a.createView() }, { binding: 2, resource: b.createView() }, { binding: 3, resource: smooth3 }, { binding: 4, resource: { buffer: press } }, { binding: 5, resource: { buffer: spread } }] }), there = group(pair[0], pair[1]), back = group(pair[1], pair[0]), show = group(pair[0], shown);

  const grain = grainOf(W), highs = new Float32Array(HN * HN), known = new Int32Array(HN * HN * 2).fill(1 << 30), high = new W.DataTexture(highs, HN, HN, W.RedFormat, W.FloatType); high.minFilter = high.magFilter = W.NearestFilter;
  const uni = { uAir: { value: lit }, uGrain: { value: grain }, uDrift: { value: new W.Vector3() }, uHigh: { value: high }, uEye: { value: new W.Vector3() }, uAlong: { value: new W.Vector3(1, 0, 0) }, uWide: { value: 1 }, uTall: { value: NY * RISE }, uThick: { value: 1.1 } };
  const geo = curtains(W), mat = new W.ShaderMaterial({ name: 'road-air', uniforms: uni, vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, side: W.DoubleSide }), mesh = new W.Mesh(geo, mat); mesh.name = 'road-air'; mesh.frustumCulled = false; mesh.renderOrder = 20; mesh.visible = false; scene.add(mesh); // the speed test finds the fog by this name

  const who = []; let time = 0, wild = null, on = 1, amount = always ? 1 : 0; const before = { x: 1 << 30, z: 1 << 30 }, side = new W.Vector3(), group4 = [NX / 4, NY / 4, NZ / 4];
  /// Heights of the ground under the box: only the rows that are new to it.
  function ground(x, z, y) {
    const i0 = Math.round(x / HSIZE) - HN / 2, j0 = Math.round(z / HSIZE) - HN / 2; let some = false;
    for (let j = j0; j < j0 + HN; j++) for (let i = i0; i < i0 + HN; i++) { const k = (((j % HN) + HN) % HN) * HN + ((i % HN) + HN) % HN; if (known[k * 2] === i && known[k * 2 + 1] === j) continue; known[k * 2] = i; known[k * 2 + 1] = j; highs[k] = drawY(groundAt((i + 0.5) * HSIZE, (j + 0.5) * HSIZE, y) || 0); some = true; }
    if (some) high.needsUpdate = true;
  }
  const api = {
    mesh, get amount() { return amount; },
    /// Everybody who is drawn pushes the air.
    watch(entities) { const { begin, skater, vehicle } = entities; entities.begin = () => { who.length = 0; begin(); }; entities.skater = (p) => { who.push(p, 0); skater(p); }; entities.vehicle = (p) => { who.push(p, 1); vehicle(p); }; },
    /// For speed tests: 1 all of it, 2 worked out but not drawn, 0 off.
    show(v) { on = v; if (v !== 1) mesh.visible = false; },
    /// Out of the picture until the next update.
    hide() { mesh.visible = false; },
    /// focus: where the player is, in drawn space. air: { wx, wz, real } of the weather, or null. fog: 0..1 where there is none.
    update(focus, dt, air, fog) {
      const there0 = always ? 1 : Math.min(1, Math.max(0, ((air ? air.real : fog) - LOW) / (FULL - LOW))); amount += (there0 - amount) * Math.min(1, dt * 0.7 + (dt ? 0 : 1)); const some = on && amount > 0.01; mesh.visible = on === 1 && some; wild ||= scene.getObjectByName('wisps'); if (wild && mesh.visible) wild.visible = false; // one fog, not two
      if (!some) return; dt = Math.min(dt, 1 / 24); time += dt;
      camera.updateMatrixWorld(); const eye = camera.position, a = uni.uAlong.value; camera.getWorldDirection(a); a.y = 0; a.normalize(); uni.uEye.value.copy(eye); side.set(1, 1, 0.5).applyMatrix4(camera.projectionMatrixInverse); uni.uWide.value = Math.abs(side.x / side.z) * 1.35 + 0.1;
      const x = eye.x + a.x * AHEAD, z = eye.z + a.z * AHEAD, cx = Math.floor(x / CELL), cz = Math.floor(z / CELL); ground(x, z, focus.y / up + 1);
      I.set([cx, cz, before.x, before.z]); before.x = cx; before.z = cz; const L = scene.userData.gameLight, wx = air ? air.wx * 0.25 : 0.7, wz = air ? air.wz * 0.25 : 0.25; F.set([wx, wz, time % 4000, dt], 4); uni.uDrift.value.set((wx * time * 0.33) % 1, (time * 0.06) % 1, (wz * time * 0.33) % 1);
      F.set([L.keyDir.x, L.keyDir.y, L.keyDir.z, amount], 8); const f = L.fogColor, day = 1 - L.night; const own = 1.05 + 1.1 * L.night, air0 = 0.05 + 0.3 * L.night; /* the night's fog has the color of the road: a little brighter, or nobody sees it */ F.set([f.r * own + L.sky.r * air0, f.g * own + L.sky.g * air0, f.b * own + L.sky.b * air0, 0], 12); F.set([L.key.r * (0.05 + 0.3 * day), L.key.g * (0.05 + 0.3 * day), L.key.b * (0.05 + 0.3 * day), 0], 16);
      const near = []; for (let i = 0; i < who.length; i += 2) { const p = who[i], d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < 1500) near.push([d - (who[i + 1] ? 100 : 0), p, who[i + 1]]); } near.sort((p, q) => p[0] - q[0]); const n = Math.min(MOVERS, near.length); F[20] = n;
      for (let i = 0; i < n; i++) {
        const [, p, car] = near[i], bus = p.kind === 'bus' || p.kind === 2, h = p.h || 0, v = p.speed || 0, hx = Math.cos(h), hz = Math.sin(h);
        F.set([p.x, (p.air || 0) * 1.25, p.z, car ? bus ? 1.5 : 1.1 : 0.32, p.vx ?? hx * v, p.vy > 0 ? p.vy : 0, p.vz ?? hz * v, car ? bus ? 6.5 : 2.6 : 0.3, hx, hz, car ? bus ? 3 : 1.4 : 1.7, car && v > 0.3 ? L.night * 0.9 : 0], 24 + i * 12);
      }
      device.queue.writeBuffer(step, 0, raw); const e = device.createCommandEncoder(), c = e.beginComputePass(), go = (p, g) => { c.setPipeline(p); c.setBindGroup(0, g); c.dispatchWorkgroups(...group4); };
      if (dt) { go(P.advect, there); go(P.spread, back); for (let i = 0; i < ROUNDS; i++) { go(P.even, back); go(P.odd, back); } go(P.flow, back); } go(P.light, show); c.end(); device.queue.submit([e.finish()]);
    },
    dispose() { scene.remove(mesh); geo.dispose(); mat.dispose(); lit.dispose(); high.dispose(); grain.dispose(); for (const q of [...pair, press, spread, step]) q.destroy(); },
  };
  mesh.userData.air = api; return api;
}
