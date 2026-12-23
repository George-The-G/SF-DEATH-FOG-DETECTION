/* The 3D model of the story page: city block, wind, fog, satellite sky, streets. It knows nothing about the text; story.js tells it what to show.
   Units: kilometres, x east, z south, middle of the city box at 0, 0. Heights are drawn VEX times too tall. Data: data/ (made by tools/make_data.py) and ../data/ (the app's own files). */
import * as THREE from 'three';

const VEX = 3, HX = 8.55, HZ = 8.11, Y = VEX / 1000;
const WIDE = [-75.45, -60.39, 49.35, 62.81]; // west, north, east, south edge of the wide terrain
const ease = (t) => t * t * (3 - 2 * t), clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// @sec:shaders
const LIGHT = `
const vec3 SUN = vec3(-.62, .52, -.35);
vec3 lit(vec3 c, vec3 n){ float s = max(dot(n, normalize(SUN)), 0.); return c * (vec3(.42, .48, .62) * (.78 + .47 * n.y) + vec3(1.0, .86, .70) * s * 1.15); }
vec3 speedRamp(float v){ v = clamp(v / 1.2, 0., 1.); vec3 a = vec3(.10, .13, .34), b = vec3(.12, .45, .62), c = vec3(.45, .85, .66), d = vec3(.99, .95, .62);
  return v < .33 ? mix(a, b, v / .33) : v < .66 ? mix(b, c, (v - .33) / .33) : mix(c, d, (v - .66) / .34); }`;
const GROUND_V = `
attribute float h; uniform float uVox; varying vec3 vP; varying float vH;
void main(){ float q = h < .8 ? 0. : ceil(h / 20.) * 20.; vH = mix(h, q, uVox); vP = vec3(position.x, vH * ${Y}, position.z); gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.); }`;
const GROUND_F = `${LIGHT}
uniform sampler2D uSpeedMap; uniform float uSpeed, uDim, uVox, uWide; uniform vec4 uRect; varying vec3 vP; varying float vH;
void main(){
  if (uWide > .5) { if (abs(vP.x) < ${HX} && abs(vP.z) < ${HZ}) discard; if (vP.x < uRect.x || vP.z < uRect.y || vP.x > uRect.z || vP.z > uRect.w) discard; }
  vec3 n = normalize(cross(dFdx(vP), dFdy(vP))); if (n.y < 0.) n = -n; n = normalize(vec3(n.x, n.y * 1.6, n.z));
  float land = smoothstep(.3, 1.6, vH);
  vec3 c = lit(mix(vec3(.29, .35, .42), vec3(.52, .52, .50), clamp(vH / 380., 0., 1.)), n);
  float e = vH / 50., w = fwidth(e); c += .10 * (1. - smoothstep(0., 1.5, abs(fract(e - .5) - .5) / max(w, 1e-4))) * (1. - smoothstep(.25, .8, w)) * (1. - uVox);
  if (uVox > .01) { vec2 g = vP.xz * 50., d = fwidth(g), l = abs(fract(g - .5) - .5) / max(d, 1e-4); c += uVox * .16 * (1. - min(min(l.x, l.y), 1.)) * (1. - smoothstep(.2, .7, max(d.x, d.y))); }
  c = mix(vec3(.055, .10, .19), c, land);
  if (uWide < .5) c = mix(c, speedRamp(texture2D(uSpeedMap, vec2((vP.x + ${HX}) / ${2 * HX}, (vP.z + ${HZ}) / ${2 * HZ})).r) * (.75 + .4 * n.y * land), uSpeed);
  gl_FragColor = vec4(c * uDim, 1.);
}`;
const BUILD_V = `
attribute vec4 iA; attribute vec3 iB; uniform float uBuild, uVox; varying vec3 vN, vP; varying float vUp;
void main(){
  float a = iB.z * (1. - uVox), ca = cos(a), sa = sin(a); vec2 cell = (floor(iA.xy / .02) + .5) * .02, dim = max(vec2(.02), floor(iB.xy / .02 + .5) * .02);
  float g = clamp(uBuild * 1.7 - .7 * clamp(length(iA.xy - vec2(3.6, -4.4)) / 14., 0., 1.), 0., 1.); g = g * g * (3. - 2. * g);
  vec2 d = mix(iB.xy, dim, uVox), at = mix(iA.xy, cell, uVox), p = position.xz * d; p = vec2(ca * p.x + sa * p.y, -sa * p.x + ca * p.y) + at;
  float top = mix(iA.z + iA.w, ceil((iA.z + iA.w) / 20.) * 20., uVox), foot = iA.z - 6.;
  vP = vec3(p.x, mix(foot, mix(foot, top, g), position.y) * ${Y}, p.y); vUp = position.y * (top - iA.z);
  vN = vec3(ca * normal.x + sa * normal.z, normal.y, -sa * normal.x + ca * normal.z);
  gl_Position = g < .004 ? vec4(2., 2., 2., 1.) : projectionMatrix * viewMatrix * vec4(vP, 1.);
}`;
const BUILD_F = `${LIGHT}
uniform sampler2D uSpeedMap; uniform float uSpeed, uDim; varying vec3 vN, vP; varying float vUp;
void main(){
  vec3 c = lit(mix(vec3(.60, .64, .74), vec3(.90, .90, .92), clamp(vN.y, 0., 1.)), normalize(vN));
  c += vec3(1., .62, .30) * .06 * exp(-vUp / 14.) * (1. - clamp(vN.y, 0., 1.));
  c = mix(c, speedRamp(texture2D(uSpeedMap, vec2((vP.x + ${HX}) / ${2 * HX}, (vP.z + ${HZ}) / ${2 * HZ})).r) * (.6 + .5 * clamp(vN.y, 0., 1.)), uSpeed * .85);
  gl_FragColor = vec4(c * uDim, 1.);
}`;
const WALL_V = `
attribute vec3 side; uniform vec4 uRect; uniform sampler2D uH; uniform vec4 uHBox; varying float vY; varying float vTop;
void main(){ vec2 p = mix(uRect.xy, uRect.zw, side.xy), uv = (p - uHBox.xy) / (uHBox.zw - uHBox.xy); vTop = max(texture2D(uH, clamp(uv, .002, .998)).r, 0.) * ${Y};
  float y = side.z > .5 ? vTop : -1.1; vY = y; gl_Position = projectionMatrix * viewMatrix * vec4(p.x, y, p.y, 1.); }`;
const WALL_F = `uniform float uDim; varying float vY; varying float vTop;
void main(){ float d = -vY / 1.1; vec3 c = vY > 0. ? vec3(.20, .24, .31) : mix(vec3(.17, .25, .39), vec3(.06, .09, .17), d);
  float e = abs(fract(vY / .3 - .5) - .5) / fwidth(vY / .3); c += .05 * (1. - min(e, 1.)); c += .35 * (1. - smoothstep(0., 1.6, (vTop - vY) / fwidth(vY)));
  gl_FragColor = vec4(c * uDim, 1.); }`;
const FLOW_V = `
attribute vec3 dir; attribute vec4 info; uniform vec2 uPx; uniform float uWidth; varying vec4 vI; varying float vSide;
void main(){ vec4 a = projectionMatrix * viewMatrix * vec4(position, 1.), b = projectionMatrix * viewMatrix * vec4(position + dir * .05, 1.);
  vec2 t = (b.xy / b.w - a.xy / a.w) * uPx; t = length(t) > 1e-6 ? normalize(t) : vec2(1., 0.); a.xy += vec2(-t.y, t.x) * info.w * uWidth / uPx * a.w; vI = info; vSide = info.w; gl_Position = a; }`;
const FLOW_F = `${LIGHT} uniform float uTime, uAlpha; varying vec4 vI; varying float vSide;
void main(){ float p = fract(vI.x * .22 - uTime * .16 + vI.y), t = pow(p, 5.); float a = uAlpha * (.10 + .90 * t) * (1. - abs(vSide) * .5); vec3 c = mix(speedRamp(vI.z + .25), vec3(1.), .45 + .4 * t); gl_FragColor = vec4(c, a); }`;
const DOT_V = `
attribute vec2 wet; uniform float uMix, uPx; varying float vW;
void main(){ vW = mix(wet.x, wet.y, uMix); vec4 m = viewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * m; gl_Position.z -= .0004 * gl_Position.w; gl_PointSize = clamp(uPx * .034 / -m.z, 1.4, 9.); }`;
const DOT_F = `uniform float uAlpha; varying float vW;
vec3 ramp(float v){ vec3 c = vec3(.227, .525, .588); c = mix(c, vec3(.435, .690, .624), smoothstep(.0, .18, v)); c = mix(c, vec3(.957, .878, .302), smoothstep(.18, .24, v)); c = mix(c, vec3(.949, .761, .188), smoothstep(.24, .5, v));
  c = mix(c, vec3(.933, .541, .173), smoothstep(.5, .65, v)); c = mix(c, vec3(.851, .325, .118), smoothstep(.65, .8, v)); c = mix(c, vec3(.702, .125, .184), smoothstep(.8, .9, v)); return mix(c, vec3(.478, .059, .231), smoothstep(.9, 1., v)); }
void main(){ gl_FragColor = vec4(ramp(vW) * 1.12, uAlpha); }`;
const QUAD_V = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
/* One march of light through the city's fog (3D picture) and the wide clouds (flat picture of cloud water, given a base and a top). */
const FOG_F = `precision highp sampler3D;
uniform sampler2D tDepth, skyA, skyB; uniform sampler3D fogA, fogB, tNoise; uniform float uMix, uSkyMix, uFog, uSky, uWater, uSoft, uCut, uTop, uBase, uYMax, uTime, uScan, uSteps; uniform vec4 uRect; uniform vec3 uEye; uniform vec2 uWind; uniform mat4 uInv; varying vec2 vUv;
float g_n;
float dens(vec3 p){
  vec3 q = vec3(p.x - uWind.x, p.y * 1.3, p.z - uWind.y);
  vec3 q2 = vec3(q.x * .8 - q.z * .6, q.y, q.x * .6 + q.z * .8), q3 = vec3(q.x * .28 + q.z * .96, q.y, q.z * .28 - q.x * .96);
  float n = texture(tNoise, q * .42).r * .65 + texture(tNoise, q2 * 1.37 + .3).r * .35, away = smoothstep(18., 70., distance(p, uEye));
  if (away > 0.) n = mix(n, texture(tNoise, vec3(q3.x * .043, .37, q3.z * .043)).r * .5 + texture(tNoise, vec3(q2.x * .117, .71, q2.z * .117)).r * .5, away); g_n = n;
  float y = p.y + (n - .5) * .16, d = 0., in_ = 1., thin = 1.;
  if (uFog > .001) {
    vec2 e = vec2(${HX}, ${HZ}) - abs(p.xz); in_ = smoothstep(0., 2.2, min(e.x, e.y)); 
    if (e.x > 0. && e.y > 0.) { vec3 c = vec3((p.x + ${HX}) / 17.12, (p.z + ${HZ}) / 16.24, y / ${(600 * Y).toFixed(3)});
      d = c.z < 0. ? 0. : mix(texture(fogA, c).r, texture(fogB, c).r, uMix); if (uWater > .001 && d > .01) { vec2 k = vec2((p.x + 80.55) / 138.24 * .6667, (p.z + 70.13) / 138.24); float v = mix(texture(skyA, k).r, texture(skyB, k).r, uSkyMix); thin = mix(1., clamp(1.7 * v * v, .12, 1.), uSky * uWater); d *= mix(1., clamp(2.2 * v * v, .0, 1.), uWater); }
      if (uCut > .001) d *= mix(1., smoothstep(uBase - .04, uBase + .08, y), uCut);
      d = clamp(pow(d, uSoft) * 1.75 - n * 1.15 * uSoft, 0., 1.) * uFog * 5.5 * thin; if (uSky < .001) in_ = 1.; }
    else in_ = 0.;
  }
  if (uSky > .001 && in_ < 1.) {
    vec2 c = vec2((p.x + 80.55) / 138.24, (p.z + 70.13) / 138.24) * vec2(.6667, 1.); c.x = min(c.x, .6655);
    float v = mix(texture(skyA, c).r, texture(skyB, c).r, uSkyMix), a = 2. * v * v, m = smoothstep(uBase - .05, uBase + .06, y) * (1. - smoothstep(uTop - .10, uTop + .05, y + (1. - min(a, 1.)) * .12));
    d = mix(clamp(a * 1.35 - n * .28, 0., 1.4) * m * 5. * uSky, d, uFog > .001 ? in_ : 0.);
  }
  return uScan < 1. ? d * step(p.z, mix(uRect.y, uRect.w, uScan)) : d;
}
void main(){
  float z = texture2D(tDepth, vUv).r; vec4 w = uInv * vec4(vec3(vUv, z) * 2. - 1., 1.); vec3 end = w.xyz / w.w, rd = end - uEye; float far = z >= 1. ? 1e4 : length(rd); rd = normalize(rd);
  vec3 lo = vec3(uRect.x, 0., uRect.y), hi = vec3(uRect.z, uYMax, uRect.w), t0 = (lo - uEye) / rd, t1 = (hi - uEye) / rd, a = min(t0, t1), b = max(t0, t1);
  float s = max(max(a.x, a.y), max(a.z, 0.)), e = min(min(b.x, min(b.y, b.z)), far); vec4 o = vec4(0.);
  if (e > s && uFog + uSky > .001) {
    float dt = (e - s) / uSteps, j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))), T = 1.; vec3 C = vec3(0.);
    for (float i = 0.; i < uSteps; i++) {
      vec3 p = uEye + rd * (s + (i + j) * dt); float d = dens(p); if (d < .01) continue; float n = g_n;
      float sh = dens(p + vec3(-.12, .10, -.07)), k = 1. - exp(-d * dt), l = exp(-sh * .16) * (.55 + .45 * smoothstep(uBase - .1, uTop, p.y));
      vec3 c = mix(vec3(.40, .48, .64), vec3(1.0, .965, .92), clamp(l * 1.05 + (n - .5) * .25, 0., 1.)); C += T * k * c; T *= 1. - k; if (T < .02) break;
    }
    o = vec4(C, 1. - T);
  }
  if (uScan < 1. && z < 1.) { float g = exp(-abs(end.z - mix(uRect.y, uRect.w, uScan)) * 1.3); o.rgb += vec3(.55, .9, 1.) * g * .8; }
  gl_FragColor = o;
}`;
const MIX_F = `uniform sampler2D tScene, tFog, tDepth; uniform vec2 uHalf; uniform float uNear, uFar; varying vec2 vUv;
float lin(float z){ return uNear * uFar / (uFar - z * (uFar - uNear)); }
void main(){
  float z = texture2D(tDepth, vUv).r, d = lin(z); vec4 s = texture2D(tScene, vUv), f = vec4(0.); float W = 0.;
  vec2 g = vUv * uHalf - .5, b = floor(g), r = g - b;
  for (int i = 0; i < 4; i++) { vec2 o = vec2(i & 1, i >> 1), uv = (b + o + .5) / uHalf; float w = mix(1. - r.x, r.x, o.x) * mix(1. - r.y, r.y, o.y) * (1. / (.02 + abs(lin(texture2D(tDepth, uv).r) - d) / d)) + 1e-5; f += texture2D(tFog, uv) * w; W += w; }
  f /= W; float v = length((vUv - vec2(.5, .62)) * vec2(1.1, 1.)); vec3 bg = mix(vec3(.125, .19, .31), vec3(.035, .058, .115), smoothstep(0., .85, v));
  vec3 c = s.rgb + bg * (1. - s.a); gl_FragColor = vec4(c * (1. - f.a) + f.rgb, 1.);
}`;

// @sec:files
/// Bytes of one channel of a picture: { w, h, d }.
async function gray(url) {
  const img = new Image(); img.src = url; await img.decode();
  const cv = document.createElement('canvas'); cv.width = img.naturalWidth; cv.height = img.naturalHeight;
  const g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
  const s = g.getImageData(0, 0, cv.width, cv.height).data, d = new Uint8Array(cv.width * cv.height);
  for (let i = 0; i < d.length; i++) d[i] = s[i * 4];
  return { w: cv.width, h: cv.height, d };
}
/// A file as bytes; throws when it is missing.
async function bytes(url) { const r = await fetch(url); if (!r.ok) throw new Error(url + ' ' + r.status); return r.arrayBuffer(); }
/// 3D texture of w x h x n values.
function volume(d, w, h, n) {
  const t = new THREE.Data3DTexture(d, w, h, n); t.format = THREE.RedFormat; t.minFilter = t.magFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true;
  let top = 0; for (let k = n - 1; k >= 0 && !top; k--) for (let i = k * w * h, e = i + w * h; i < e; i += 7) if (d[i] > 12) { top = k + 1; break; }
  t.userData = { top: (top + 1.5) * 25 * Y }; return t;
}
/// Flat texture of one byte (or float) per cell.
function flat(d, w, h, type = THREE.UnsignedByteType) { const t = new THREE.DataTexture(d, w, h, THREE.RedFormat, type); t.minFilter = t.magFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true; return t; }
/// Tileable cloud noise, 32 cells wide, two sizes of billow.
function noise() {
  const N = 32, d = new Uint8Array(N ** 3), lat = (n, seed) => { const g = new Float32Array(n ** 3); let s = seed; for (let i = 0; i < g.length; i++) { s = (s * 16807) % 2147483647; g[i] = s / 2147483647; } return g; };
  const sample = (g, n, x, y, z) => { const f = (v) => { const a = Math.floor(v); return [a % n, (a + 1) % n, ease(v - a)]; }, [x0, x1, u] = f(x * n / N), [y0, y1, v] = f(y * n / N), [z0, z1, w] = f(z * n / N), at = (a, b, c) => g[(c * n + b) * n + a], m = (a, b, t) => a + (b - a) * t;
    return m(m(m(at(x0, y0, z0), at(x1, y0, z0), u), m(at(x0, y1, z0), at(x1, y1, z0), u), v), m(m(at(x0, y0, z1), at(x1, y0, z1), u), m(at(x0, y1, z1), at(x1, y1, z1), u), v), w); };
  const A = lat(4, 7), B = lat(8, 11), C = lat(16, 5); let i = 0;
  for (let z = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) d[i++] = clamp(((sample(A, 4, x, y, z) * .5 + sample(B, 8, x, y, z) * .32 + sample(C, 16, x, y, z) * .18) - .5) * 1.7 + .5, 0, 1) * 255;
  const t = volume(d, N, N, N); t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; return t;
}

// @sec:model
/// Build the model on a canvas. Throws when WebGL 2 or the ground data is missing; every other part is optional and only leaves a gap.
export async function createModel(canvas, { facts, reduced = false, small = false, onFrame = () => {} }) {
  THREE.ColorManagement.enabled = false;
  const gl = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  if (!gl.capabilities.isWebGL2) throw new Error('WebGL 2 is missing');
  gl.outputColorSpace = THREE.LinearSRGBColorSpace; gl.autoClear = false; gl.setClearColor(0, 0);
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(32, 1, .2, 600), over = {}, U = (v) => ({ value: v });
  const [meta, ter, windPic] = await Promise.all([fetch('data/model.json').then((r) => r.json()), gray('data/terrain.png'), gray('data/wind.png')]);
  const H = new Float32Array(ter.d.length); for (let i = 0; i < H.length; i++) H[i] = ter.d[i] * meta.terrain_step_m;
  /// Ground height in metres at a place in the city box.
  const ground = (x, z) => { const u = clamp((x + HX) / (2 * HX) * ter.w - .5, 0, ter.w - 1.001), v = clamp((z + HZ) / (2 * HZ) * ter.h - .5, 0, ter.h - 1.001), a = u | 0, b = v | 0, i = b * ter.w + a, f = u - a, g = v - b;
    return (H[i] * (1 - f) + H[i + 1] * f) * (1 - g) + (H[i + ter.w] * (1 - f) + H[i + ter.w + 1] * f) * g; };
  const speedTex = flat(new Uint8Array(meta.wind.w * meta.wind.h), meta.wind.w, meta.wind.h), speedTex2 = speedTex;
  const u = { uVox: U(0), uDim: U(1), uSpeed: U(0), uSpeedMap: U(speedTex2), uBuild: U(0), uRect: U(new THREE.Vector4(-HX, -HZ, HX, HZ)) };
  const shader = (v, f, extra = {}, opt = {}) => new THREE.ShaderMaterial({ vertexShader: v, fragmentShader: f, uniforms: { ...u, ...extra }, extensions: { derivatives: true }, ...opt });
  const add = (o) => { o.frustumCulled = false; scene.add(o); return o; };

  // ---- ground
  /// Grid of points with a height each: the city's ground, or the wide one.
  const sheet = (w, h, x0, z0, dx, dz, at, stride, wide) => {
    const nx = Math.floor((w - 1) / stride) + 1, nz = Math.floor((h - 1) / stride) + 1, p = new Float32Array(nx * nz * 3), hh = new Float32Array(nx * nz), id = new Uint32Array((nx - 1) * (nz - 1) * 6);
    for (let j = 0, k = 0; j < nz; j++) for (let i = 0; i < nx; i++, k++) { const a = i === nx - 1 ? w - 1 : i * stride, b = j === nz - 1 ? h - 1 : j * stride; p[k * 3] = x0 + dx * a / (w - 1); p[k * 3 + 2] = z0 + dz * b / (h - 1); hh[k] = at[b * w + a]; }
    for (let j = 0, k = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) { const a = j * nx + i; id.set([a, a + nx, a + 1, a + 1, a + nx, a + nx + 1], k); k += 6; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('h', new THREE.BufferAttribute(hh, 1)); g.setIndex(new THREE.BufferAttribute(id, 1));
    return add(new THREE.Mesh(g, shader(GROUND_V, GROUND_F, { uWide: U(wide), ...(wide ? { uVox: U(0) } : {}) })));
  };
  sheet(ter.w, ter.h, -HX, -HZ, 2 * HX, 2 * HZ, H, small ? 2 : 1, 0);
  const hTex = flat(H, ter.w, ter.h, THREE.FloatType); hTex.minFilter = hTex.magFilter = THREE.NearestFilter;
  const wallU = { uH: U(hTex), uHBox: U(new THREE.Vector4(-HX, -HZ, HX, HZ)) }, sides = [], wallId = [], M = 420;
  for (const f of [(t) => [t, 1], (t) => [1, 1 - t], (t) => [1 - t, 0], (t) => [0, t]]) for (let i = 0; i <= M; i++) { const [a, b] = f(i / M), k = sides.length / 3; sides.push(a, b, 1, a, b, 0); if (i < M) wallId.push(k, k + 1, k + 2, k + 2, k + 1, k + 3); }
  const wg = new THREE.BufferGeometry(); wg.setAttribute('side', new THREE.Float32BufferAttribute(sides, 3)); wg.setAttribute('position', new THREE.Float32BufferAttribute(sides, 3)); wg.setIndex(wallId);
  add(new THREE.Mesh(wg, shader(WALL_V, WALL_F, wallU, { side: THREE.DoubleSide })));
  let wideTex = null, wideMesh = null;
  const loadWide = once(async () => {
    const b = await bytes('../data/terrain_wide.bin'), v = new DataView(b), w = v.getUint16(4, true), h = v.getUint16(6, true), q = new Uint16Array(b.slice(32, 32 + w * h * 2)), f = new Float32Array(w * h);
    for (let i = 0; i < f.length; i++) f[i] = Math.max(0, q[i] * .5);
    wideMesh = sheet(w, h, WIDE[0], WIDE[1], WIDE[2] - WIDE[0], WIDE[3] - WIDE[1], f, 1, 1); wideTex = flat(f, w, h, THREE.FloatType); wideTex.minFilter = wideTex.magFilter = THREE.NearestFilter;
  });

  // ---- buildings
  let blocks = null;
  const loadBuildings = once(async () => {
    const b = await bytes('../data/buildings.bin'), v = new DataView(b), n = v.getUint32(4, true), xy = v.getFloat32(16, true) / 1000, hq = v.getFloat32(20, true), wd = v.getFloat32(24, true) / 1000; let o = 28;
    const pad = (k) => { o += k; o += (4 - o % 4) % 4; }, u16 = () => { const a = new Uint16Array(b, o, n); pad(n * 2); return a; }, u8 = () => { const a = new Uint8Array(b, o, n); pad(n); return a; };
    const cx = u16(), cn = u16(), base = u16(), hgt = u16(), w = u8(), d = u8(), ang = u8(), A = [], B = [];
    for (let i = 0; i < n; i++) { const x = cx[i] * xy - HX, z = HZ - cn[i] * xy, h = hgt[i] * hq; if (Math.abs(x) > HX - .02 || Math.abs(z) > HZ - .02 || (small && h < 8 && i % 2)) continue; A.push(x, z, base[i] * hq, h); B.push(w[i] * wd, d[i] * wd, ang[i] * Math.PI / 256); }
    const box = new THREE.BoxGeometry(1, 1, 1).translate(0, .5, 0), g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', box.attributes.position); g.setAttribute('normal', box.attributes.normal);
    g.setIndex([...box.index.array].filter((_, i) => i < 18 || i >= 24)); // no floors
    g.setAttribute('iA', new THREE.InstancedBufferAttribute(new Float32Array(A), 4)); g.setAttribute('iB', new THREE.InstancedBufferAttribute(new Float32Array(B), 3)); g.instanceCount = A.length / 4;
    blocks = add(new THREE.Mesh(g, shader(BUILD_V, BUILD_F)));
  });

  // ---- wind
  const flowU = { uTime: U(0), uAlpha: U(0), uPx: U(new THREE.Vector2(1, 1)), uWidth: U(1.5) };
  const flow = add(new THREE.Mesh(new THREE.BufferGeometry(), shader(FLOW_V, FLOW_F, flowU, { transparent: true, depthWrite: false, side: THREE.DoubleSide }))); flow.renderOrder = 3;
  let windDir = -1;
  /// Trace lines through the stored wind of one of the 15 runs.
  function setWind(deg) {
    const D = meta.wind.dirs; let k = 0; const gap = (a) => Math.abs((a - deg + 540) % 360 - 180); D.forEach((a, i) => { if (gap(a) < gap(D[k])) k = i; });
    if (k === windDir) return; windDir = k;
    const { w, h, scale } = meta.wind, off = k * 2 * h * w, S = speedTex.image.data, P = windPic.d;
    for (let i = 0; i < w * h; i++) S[i] = clamp(Math.hypot((P[off + i] - 128) / scale, (P[off + w * h + i] - 128) / scale) * 255, 0, 255);
    speedTex.needsUpdate = true;
    const at = (x, z, c) => { const a = clamp((x + HX) / (2 * HX) * w - .5, 0, w - 1.001), b = clamp((z + HZ) / (2 * HZ) * h - .5, 0, h - 1.001), i = a | 0, j = b | 0, f = a - i, g = b - j, q = off + c * w * h + j * w + i; return ((P[q] * (1 - f) + P[q + 1] * f) * (1 - g) + (P[q + w] * (1 - f) + P[q + w + 1] * f) * g - 128) / scale; };
    const lines = small ? 650 : 1500, L = 46, pos = [], dir = [], info = [], id = []; let r = 12345; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
    for (let n = 0; n < lines; n++) {
      let x = (rnd() * 2 - 1) * HX, z = (rnd() * 2 - 1) * HZ, t = 0; const ph = rnd(), pts = [], lift = 45 + 50 * rnd();
      for (let s = 0; s < L; s++) { const a = at(x, z, 0), b = -at(x, z, 1), v = Math.hypot(a, b); if (v < .02 || Math.abs(x) > HX || Math.abs(z) > HZ) break; pts.push([x, (ground(x, z) + lift) * Y, z, t, v]); x += a / v * .11; z += b / v * .11; t += .11 / Math.max(v, .12) * .5; }
      if (pts.length < 6) continue;
      const k0 = pos.length / 3;
      pts.forEach((p, i) => { const q = pts[Math.min(i + 1, pts.length - 1)], o = pts[Math.max(i - 1, 0)], d = [q[0] - o[0], q[1] - o[1], q[2] - o[2]], m = Math.hypot(...d) || 1; for (const sd of [-1, 1]) { pos.push(p[0], p[1], p[2]); dir.push(d[0] / m, d[1] / m, d[2] / m); info.push(p[3], ph, p[4], sd); } if (i) { const e = k0 + i * 2; id.push(e - 2, e - 1, e, e, e - 1, e + 1); } });
    }
    flow.geometry.dispose(); const g = flow.geometry = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('dir', new THREE.Float32BufferAttribute(dir, 3)); g.setAttribute('info', new THREE.Float32BufferAttribute(info, 4)); g.setIndex(id);
  }

  // ---- thin lines and dots: box frame, forecast points, stations, the lattice cell, top and base
  const lineSet = (p, dots) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); const o = add(dots ? new THREE.Points(g, new THREE.PointsMaterial({ size: dots, sizeAttenuation: false, transparent: true, map: disc(), alphaTest: .3 })) : new THREE.LineSegments(g, new THREE.LineBasicMaterial({ transparent: true }))); o.renderOrder = 4; o.visible = false; return o; };
  const boxLines = (x, y0, y1, z) => { const c = [[-x, -z], [x, -z], [x, z], [-x, z]], p = []; c.forEach((a, i) => { const b = c[(i + 1) % 4]; p.push(a[0], y0, a[1], b[0], y0, b[1], a[0], y1, a[1], b[0], y1, b[1], a[0], y0, a[1], a[0], y1, a[1]); }); return p; };
  const stems = (list, y) => list.flatMap((q) => [q[0], 0, q[1], q[0], y(q), q[1]]), tips = (list, y) => list.flatMap((q) => [q[0], y(q), q[1]]);
  over.frame = [lineSet(boxLines(HX, 0, 800 * Y, HZ))];
  over.lattice = [lineSet(stems(facts.lattice, () => 2.2)), lineSet(tips(facts.lattice, () => 2.2), 7)];
  const pinY = (s) => (s.h + 420) * Y, st = facts.stations.map((s) => Object.assign([...s.at], s));
  over.pins = [lineSet(stems(st, pinY)), lineSet(tips(st, pinY), 8)];
  const cellAt = [0, 4.1, 0], dirs19 = []; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let c = -1; c < 2; c++) { const n = a * a + b * b + c * c; if (n === 1 || n === 2) dirs19.push([a, b, c]); }
  const S0 = 1.15, shift = (p) => p.map((v, i) => v + cellAt[i % 3]);
  over.cell = [lineSet(shift(boxLines(S0, -S0, S0, S0))), lineSet(shift(dirs19.flatMap((d) => [0, 0, 0, ...d.map((v) => v * S0)]))), lineSet(shift(dirs19.flatMap((d) => d.map((v) => v * S0)).concat(0, 0, 0)), 9), lineSet([-S0, S0, -S0, S0].flatMap((x, i) => [x + cellAt[0], cellAt[1] - S0, i < 2 ? -S0 : S0, .01, .3, .01]))];
  over.cell[1].material.color.set(0x9fdcf0); over.cell[3].material.opacity = .25;
  const plane = (c) => { const o = lineSet(boxLines(HX, 0, 0, HZ)), f = add(new THREE.Mesh(new THREE.PlaneGeometry(2 * HX, 2 * HZ).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: .07, side: THREE.DoubleSide, depthWrite: false }))); o.material.color.set(c); f.visible = false; return [o, f]; };
  over.top = plane(0xffffff); over.base = plane(0x9fdcf0);

  // ---- streets
  const dotU = { uMix: U(0), uPx: U(900), uAlpha: U(0) }; let streets = null, streetH = -1;
  const loadStreets = once(async () => {
    const b = await bytes(`data/${nights.low}/streets.bin`), [n, f] = new Uint32Array(b, 0, 2), x = new Uint16Array(b, 8, n), y = new Uint16Array(b, 8 + n * 2, n), z = new Uint16Array(b, 8 + n * 4, n), p = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) p.set([x[i] / 65535 * 2 * HX - HX, (z[i] / 100 + 6) * Y, HZ - y[i] / 65535 * 2 * HZ], i * 3);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('wet', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    streets = add(new THREE.Points(g, shader(DOT_V, DOT_F, dotU, { transparent: true }))); streets.renderOrder = 2; streets.userData = { n, f, w: new Uint8Array(b, 8 + n * 6) };
  });
  /// Wetness of two neighbouring hours into the points.
  function setStreets(h) { if (!streets) return; const { n, f, w } = streets.userData, a = clamp(Math.floor(h), 0, f - 1), b = Math.min(a + 1, f - 1); dotU.uMix.value = h - a; if (a === streetH) return; streetH = a; const q = streets.geometry.attributes.wet; for (let i = 0; i < n; i++) { q.array[i * 2] = w[a * n + i] / 100; q.array[i * 2 + 1] = w[b * n + i] / 100; } q.needsUpdate = true; }

  // ---- fog
  const nights = { night: '2026-10-09', low: '2026-10-01' }, info = {}, cache = new Map(), empty = volume(new Uint8Array(8), 2, 2, 2), noSky = flat(new Uint8Array(4), 2, 2);
  await Promise.all(Object.entries(nights).map(async ([k, d]) => { info[k] = await fetch(`data/${d}/night.json`).then((r) => r.json()); }));
  let bandPic = null; const loadBands = once(async () => { bandPic = await gray('data/bands.png'); });
  /// One hour of 3D fog, or one step of the build-up, as a texture (loaded once).
  function fogTex(src, name) {
    const key = src + name; if (cache.has(key)) return cache.get(key);
    const e = { t: null }; cache.set(key, e);
    gray(`data/${nights[src]}/${name}.png`).then((p) => { const w = p.w / 6, h = p.h / 4, d = new Uint8Array(w * h * 24); for (let k = 0; k < 24; k++) for (let y = 0; y < h; y++) d.set(p.d.subarray((((k / 6 | 0) * h + y) * p.w) + (k % 6) * w, (((k / 6 | 0) * h + y) * p.w) + (k % 6) * w + w), (k * h + y) * w); e.t = volume(d, w, h, 24); }).catch(() => {});
    return e;
  }
  /// One hour of the wide cloud field.
  function skyTex(h) { const key = 'sky' + h; if (cache.has(key)) return cache.get(key); const e = { t: null }; cache.set(key, e); gray(`data/${nights.night}/sky_${String(h).padStart(2, '0')}.webp`).then((p) => { e.t = flat(p.d, p.w, p.h); }).catch(() => {}); return e; }
  /// Fog of one height layer, or of all layers up to it.
  function bandTex(b, stack) {
    const key = 'b' + b + stack; if (cache.has(key)) return cache.get(key); if (!bandPic) { loadBands(); return { t: null }; }
    const { h, w } = meta.bands, d = new Uint8Array(w * h * 24), W = bandPic.w;
    for (let k = 0; k < 24; k++) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = 0; for (let j = stack ? 0 : b; j <= b; j++) s += bandPic.d[(j * h + y) * W + k * w + x]; d[(k * h + y) * w + x] = Math.min(255, s * 1.15); }
    const e = { t: volume(d, w, h, 24) }; cache.set(key, e); return e;
  }
  const fogU = { tDepth: U(null), skyA: U(noSky), skyB: U(noSky), fogA: U(empty), fogB: U(empty), tNoise: U(noise()), uMix: U(0), uSkyMix: U(0), uFog: U(0), uSky: U(0), uWater: U(0), uSoft: U(1), uCut: U(0), uTop: U(.8), uBase: U(.6), uYMax: U(1.8), uTime: U(0), uScan: U(1), uSteps: U(small ? 34 : 52), uRect: u.uRect, uEye: U(new THREE.Vector3()), uWind: U(new THREE.Vector2()), uInv: U(new THREE.Matrix4()) };
  const mixU = { tScene: U(null), tFog: U(null), tDepth: U(null), uHalf: U(new THREE.Vector2()), uNear: U(cam.near), uFar: U(cam.far) };
  const quad = (f, un) => { const s = new THREE.Scene(), m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ vertexShader: QUAD_V, fragmentShader: f, uniforms: un, depthTest: false, depthWrite: false })); m.frustumCulled = false; s.add(m); return s; };
  const fogPass = quad(FOG_F, fogU), mixPass = quad(MIX_F, mixU), flatCam = new THREE.Camera(); let rtScene = null, rtFog = null, W = 1, Hh = 1, scale = 1; const lens = { x: 0, y: 0, fit: 1 }, lensWant = { x: 0, y: 0, fit: 1 };

  // @sec:state
  const now = { build: 0, vox: 0, wind: 0, speed: 0, dim: 1, reach: 0, fog: 0, sky: 0, streets: 0, top: .8, base: .6 }, want = { ...now };
  const line = { frame: 0, lattice: 0, pins: 0, cell: 0, top: 0, base: 0 }, lineWant = { ...line };
  const view = { az: 262, el: 21, d: 25, x: 0, z: 0, y: 0 }, goal = { ...view }, user = { az: 0, el: 0, zoom: 1 };
  let show = {}, hour = 0, fade = null, fogKey = '', last = 0, time = 0, scan = 1, gapBase = null, slow = 0, running = true;

  /// Show a step: what is drawn (show) and from where (v = bearing, height angle, distance, x, z, y).
  function set(next, v) {
    show = next; if (next.hour !== undefined) hour = next.hour;
    want.build = next.build ?? 1; want.vox = next.vox || 0; want.wind = next.wind || 0; want.speed = next.speed ? .86 : 0; want.dim = next.dim ? .42 : 1; want.reach = clamp((next.reach || 0) / 75, 0, 1); want.streets = next.streets || 0; want.sky = next.sky ? 1 : 0;
    Object.assign(lineWant, { frame: next.vox || next.wind || next.fog === 'bands' ? .3 : 0, lattice: next.lattice || 0, pins: next.pins || 0, cell: next.cell || 0, top: next.top || 0, base: next.base || 0 }); gapBase = null;
    if (next.wind) setWind(next.dir ?? 270); if (want.build) loadBuildings(); if (want.reach) loadWide(); if (next.streets) loadStreets(); if (next.fog === 'bands') loadBands(); if (next.scan && !reduced) scan = 0; else scan = 1;
    if (v) { const turn = ((v[0] - view.az + 540) % 360) - 180; Object.assign(goal, { az: view.az + turn, el: v[1], d: v[2], x: v[3] || 0, z: v[4] || 0, y: v[5] || 0 }); user.az = user.el = 0; user.zoom = 1; if (reduced || !last) Object.assign(view, goal); }
  }
  /// The pair of fog textures for the moment and the share of the second.
  function fogNow() {
    const f = show.fog; if (!f) return null;
    if (f === 'bands') { const e = bandTex(show.band || 0, !!show.stack); return [e, e, 0, 'bands' + show.band + show.stack]; }
    if (f === 'steer' || f === 'amount' || f === 'base') { const e = fogTex('night', 'step_' + f); return [e, e, 0, f]; }
    const n = info[f].hours.length, a = clamp(Math.floor(hour), 0, n - 1), b = Math.min(a + 1, n - 1), nm = (h) => 'fog_' + String(h).padStart(2, '0'); if (show.play && a + 2 < n) fogTex(f, nm(a + 2)); return [fogTex(f, nm(a)), fogTex(f, nm(b)), hour - a, f];
  }
  /// Move everything a little towards what is wanted.
  function advance(dt) {
    time += dt; const k = reduced ? 1 : 1 - Math.exp(-dt * 2.6), kc = reduced ? 1 : 1 - Math.exp(-dt * 2.1);
    if (show.play && !reduced && !held) hour = (hour + dt * .42) % 14;
    const f = fogNow(), H0 = info[show.fog === 'low' ? 'low' : 'night'].hours, a = clamp(Math.floor(hour), 0, H0.length - 1), b = Math.min(a + 1, H0.length - 1), t = hour - a, L = (n) => H0[a][n] + (H0[b][n] - H0[a][n]) * t;
    want.top = Math.min(L('top'), 560) * Y; want.base = (gapBase ?? Math.min(L('base'), L('top') - 40)) * Y;
    if (f && f[0].t && f[1].t) {
      if (f[3] !== fogKey && !fade && fogKey && now.fog > .05) fade = { from: fogU.uMix.value < .5 ? fogU.fogA.value : fogU.fogB.value, t: 0 };
      fogKey = f[3]; const y = Math.max(f[0].t.userData.top, f[1].t.userData.top);
      if (fade) { fade.t += dt / .9; fogU.fogA.value = fade.from; fogU.fogB.value = f[2] < .5 ? f[0].t : f[1].t; fogU.uMix.value = ease(clamp(fade.t, 0, 1)); fogU.uYMax.value = Math.max(fade.from.userData.top, y); if (fade.t >= 1) fade = null; } else { fogU.fogA.value = f[0].t; fogU.fogB.value = f[1].t; fogU.uMix.value = f[2]; fogU.uYMax.value = y; }
      want.fog = 1;
    } else want.fog = f ? now.fog : 0;
    const water = show.fog === 'night' || show.fog === 'amount' || show.fog === 'base'; if (want.sky || water) { const p = skyTex(a), q = skyTex(b); if (p.t && q.t) { fogU.skyA.value = p.t; fogU.skyB.value = q.t; fogU.uSkyMix.value = t; now.water = 1; } else { want.sky = now.sky; now.water = 0; } }
    fogU.uCut.value = show.cut || 0; fogU.uSoft.value += ((show.fog === 'bands' ? .5 : 1) - fogU.uSoft.value) * k; fogU.uWater.value += ((water ? now.water : 0) - fogU.uWater.value) * k;
    for (const n in want) now[n] += (want[n] - now[n]) * k; for (const n in line) line[n] += (lineWant[n] - line[n]) * k;
    if (show.sky && !want.sky && fogU.skyA.value !== noSky) want.sky = 1; else if (show.sky) want.sky = 1;
    if (!wideTex) now.reach = 0; const r = now.reach < .003 ? 0 : now.reach, R = u.uRect.value; R.set(-HX + (WIDE[0] + HX) * r, -HZ + (WIDE[1] + HZ) * r, HX + (WIDE[2] - HX) * r, HZ + (WIDE[3] - HZ) * r);
    wallU.uH.value = r ? wideTex : hTex; if (r) wallU.uHBox.value.set(...WIDE); else wallU.uHBox.value.set(-HX, -HZ, HX, HZ); if (wideMesh) wideMesh.visible = r > 0;
    if (scan < 1 && now.reach > .9) scan = Math.min(1, scan + dt / 4.5);
    Object.assign(u.uVox, { value: now.vox }); u.uDim.value = now.dim; u.uSpeed.value = now.speed; u.uBuild.value = now.build; if (blocks) blocks.visible = now.build > .01;
    flowU.uTime.value = time; flowU.uAlpha.value = now.wind; flow.visible = now.wind > .02; dotU.uAlpha.value = now.streets; if (streets) { streets.visible = now.streets > .02; if (show.streets) setStreets(hour); }
    fogU.uFog.value = now.fog; fogU.uSky.value = r ? now.sky : 0; fogU.uTop.value = now.top; fogU.uBase.value = now.base; if (r && now.sky > .01) fogU.uYMax.value = Math.max(fogU.uYMax.value * (now.fog > .02 ? 1 : 0), now.top + .1); fogU.uScan.value = show.scan ? scan : 1; fogU.uTime.value = time;
    const uv = H0[a].uv; fogU.uWind.value.x += uv[0] * dt * .012; fogU.uWind.value.y -= uv[1] * dt * .012;
    for (const n in over) for (const o of over[n]) { o.visible = line[n] > .02; if (o.visible) o.material.opacity = line[n] * (o === over.cell[3] ? .25 : o.isMesh ? .08 : 1); }
    over.top.forEach((o) => { o.position.y = now.top; }); over.base.forEach((o) => { o.position.y = now.base; });
    if (over.cell[2].visible) { const p = over.cell[2].geometry.attributes.position, s = ease((time * .55) % 1) * S0; dirs19.forEach((d, i) => p.setXYZ(i, cellAt[0] + d[0] * s, cellAt[1] + d[1] * s, cellAt[2] + d[2] * s)); p.needsUpdate = true; }
    const da = goal.az - view.az; view.az += da * kc; for (const n of ['el', 'd', 'x', 'z', 'y']) view[n] += (goal[n] - view[n]) * kc; for (const n in lens) lens[n] += (lensWant[n] - lens[n]) * kc;
  }
  /// Point the camera.
  function aim() {
    const sway = reduced ? 0 : Math.sin(time * .09) * 5, az = (view.az + user.az + sway) * Math.PI / 180, el = clamp(view.el + user.el, 4, 88) * Math.PI / 180, d = view.d * lens.fit * user.zoom;
    const at = new THREE.Vector3(view.x, view.y + .25, view.z); cam.position.set(at.x + Math.sin(az) * Math.cos(el) * d, at.y + Math.sin(el) * d, at.z - Math.cos(az) * Math.cos(el) * d); cam.lookAt(at);
    cam.near = Math.max(.1, d * .04); cam.far = d + 260; cam.aspect = W / Hh; cam.setViewOffset(W, Hh, -lens.x, -lens.y, W, Hh); cam.updateMatrixWorld(); mixU.uNear.value = cam.near; mixU.uFar.value = cam.far;
    fogU.uEye.value.copy(cam.position); fogU.uInv.value.multiplyMatrices(cam.matrixWorld, cam.projectionMatrixInverse);
  }
  /// The free part of the window, in CSS pixels, where the model should sit; it glides there.
  function room(box) { const W = innerWidth, H = innerHeight; lensWant.x = box.x + box.w / 2 - W / 2; lensWant.y = box.y + box.h / 2 - H / 2; lensWant.fit = 1.42 * Math.max(H / box.h, Math.min(1.25 * H / box.w, 2.1 * H / box.h)); }
  /// Size the pictures; box as in room().
  function resize(box) {
    W = innerWidth; Hh = innerHeight; const dpr = Math.min(devicePixelRatio || 1, small ? 1.6 : 2) * scale; gl.setPixelRatio(dpr); gl.setSize(W, Hh, false);
    if (box) { room(box); Object.assign(lens, lensWant); }
    const w = Math.round(W * dpr), h = Math.round(Hh * dpr), f = small ? .42 : .5; rtScene?.dispose(); rtScene?.depthTexture.dispose(); rtFog?.dispose();
    rtScene = new THREE.WebGLRenderTarget(w, h, { samples: 4, depthTexture: new THREE.DepthTexture(w, h, THREE.UnsignedIntType) }); rtFog = new THREE.WebGLRenderTarget(Math.round(w * f), Math.round(h * f), { depthBuffer: false, type: THREE.HalfFloatType });
    mixU.tScene.value = rtScene.texture; mixU.tDepth.value = fogU.tDepth.value = rtScene.depthTexture; mixU.tFog.value = rtFog.texture; mixU.uHalf.value.set(rtFog.width, rtFog.height); flowU.uPx.value.set(W / 2, Hh / 2); flowU.uWidth.value = small ? 1.1 : 1.3; dotU.uPx.value = h * 1.75;
  }
  function draw() {
    aim(); gl.setRenderTarget(rtScene); gl.clear(); gl.render(scene, cam); gl.setRenderTarget(rtFog); gl.clear(); if (now.fog > .01 || fogU.uSky.value > .01 || fogU.uScan.value < 1) gl.render(fogPass, flatCam); gl.setRenderTarget(null); gl.render(mixPass, flatCam);
  }
  /// One frame; a slow machine gets a smaller picture instead of a stuttering one.
  function frame(ms) {
    if (!running) return; requestAnimationFrame(frame); if (document.hidden) { last = ms; return; }
    const raw = last ? (ms - last) / 1000 : .016, dt = Math.min(raw, .1); last = ms; advance(dt); draw(); onFrame(dt);
    slow = raw > .034 && raw < .5 ? slow + raw : Math.max(0, slow - raw * .5); if (slow > 1.6 && scale > .55) { scale *= .8; slow = 0; resize(); }
  }
  let held = false;
  const v3 = new THREE.Vector3();
  setWind(270); resize({ x: 0, y: 0, w: innerWidth, h: innerHeight });
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); running = false; canvas.dispatchEvent(new Event('modellost')); });
  return {
    set, resize, room, info, nights, ground, start: () => requestAnimationFrame(frame), step: (dt) => { advance(dt); draw(); onFrame(dt); }, dirs: meta.wind.dirs, edges: meta.bands.edges,
    turn: (x, y) => { user.az += x; user.el = clamp(user.el + y, -60, 60); }, zoom: (f) => { user.zoom = clamp(user.zoom * f, .45, 2); },
    get hour() { return hour; }, set hour(h) { hour = h; }, hold: (v) => { held = v; }, change: (o) => { Object.assign(show, o); if ('dir' in o) setWind(o.dir); if ('vox' in o) want.vox = o.vox; }, base: (m) => { gapBase = m; },
    get top() { return now.top / Y; }, get floor() { return now.base / Y; }, get reach() { return now.reach; }, busy: () => [...cache.values()].some((e) => !e.t),
    /// Where a place (km, km, metres) is on the screen, and how far it is.
    project: (x, z, m) => { v3.set(x, m * Y, z).project(cam); return { x: (v3.x + 1) / 2 * W, y: (1 - v3.y) / 2 * Hh, on: v3.z < 1 }; }, cell: () => ({ at: cellAt, s: S0 }), Y
  };
}
/// Run an async loader at most once; a failure leaves that part out.
function once(f) { let p = null; return () => (p ??= f().catch((e) => console.warn('story: part left out:', e.message))); }
/// Round dot for the point sets.
function disc() { const c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.beginPath(); g.arc(16, 16, 15, 0, 7); g.fill(); return new THREE.CanvasTexture(c); }
