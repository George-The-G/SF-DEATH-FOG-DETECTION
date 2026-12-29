/* WebGPU trial: the shaders of a level's plants, ground and road written again for three.js' WebGPU renderer. The game's own modules (trees.js, brush.js, city.js, roads.js, edge.js) are used as they are:
   they get a THREE whose materials are these. The words of each shader follow the GLSL next to it in site/v3/game/render, line by line, so the picture stays the same. */
import * as W from 'three/webgpu';
const { TSL } = W, { wgslFn, wgsl, Fn, attribute, uniform, varyingProperty, vec4, vec3, float, cameraPosition, cameraProjectionMatrix, positionGeometry, normalGeometry, positionLocal, positionView, modelViewMatrix, screenCoordinate, texture, sampler, renderGroup, output, uv } = TSL;

const f = (v) => { const s = String(+(+v).toPrecision(9)); return /[.e]/.test(s) ? s : s + '.'; }, v3 = (c) => `vec3f(${[c.r ?? c.x, c.g ?? c.y, c.b ?? c.z].map(f)})`, arr = (t, l) => `array<${t}, ${l.length}>(${l})`;

// @sec: light and air, the same for every material. L: { sky, ground, key: linear colours as in three's lights, dir, fog (sRGB), density }
export const airOf = (L) => wgsl(`
const L_SKY = ${v3(L.sky)}; const L_GROUND = ${v3(L.ground)}; const L_KEY = ${v3(L.key)}; const L_DIR = ${v3(L.dir)}; const L_FOG = ${v3(L.fog)};
fn toSrgb(c: vec3f) -> vec3f { return select(pow(max(c, vec3f(0.)), vec3f(.41666)) * 1.055 - .055, c * 12.92, c <= vec3f(.0031308)); }
fn air(c: vec3f, viewZ: f32) -> vec4f { let k = ${f(L.density)}; return vec4f(mix(toSrgb(c), L_FOG, 1. - exp(-k * k * viewZ * viewZ)), 1.); }
fn lit(albedo: vec3f, glow: vec3f, n: vec3f) -> vec3f { return albedo * .3183098861837907 * (mix(L_GROUND, L_SKY, n.y * .5 + .5) * 2.2 + L_KEY * 1.6 * max(dot(n, L_DIR), 0.)) + glow; }
fn seat(p: vec2f, low: f32, ring: vec4f) -> f32 { let rim = min(p - ring.xy, ring.zw - p); return low * (1. - smoothstep(0., 140., min(rim.x, rim.y))); }
`);

// @sec: trees (trees.js, a level's look)
const LUMP = { head: '' }, KIND = 'let kind = i32(M.y % 16. + .5);';
function treeCode(U) {
  const n = U.uShape.value.length, V = (l) => l.map((v) => `vec4f(${v.toArray().map(f)})`), V3 = (l) => l.map(v3);
  return `
const T_SHAPE = ${arr('vec4f', V(U.uShape.value))}; const T_LEAF = ${arr('vec3f', V3(U.uLeaf.value))}; const T_BARK = ${arr('vec3f', V3(U.uBark.value))}; const T_FOOT = ${arr('f32', U.uFoot.value.map(f))}; const T_ROOM = ${arr('f32', U.uRoom.value.map(f))};
struct Grown { R: f32, H: f32, g: f32 };
fn grown(d: f32, T: vec4f, M: vec4f, hold: f32, born: f32) -> Grown {
  var R = M.x / 25.; var H = T.w; let wood = step(15.5, M.y % 32.); let full = hold * sqrt(R * H); let end = full / sqrt((M.w + 1.) / 256.); let far = max(1., d / full); R *= 1. + .12 * wood;
  if (wood > .5) { let room = T_ROOM[i32(M.y / 32. + .01)]; R = min(R * pow(far, 1.15), max(R, room)); H = min(H * pow(far, .55), max(H, .5 * room)); return Grown(R, H, (1. - smoothstep(.8 * end, end, d)) * born); }
  R = min(R * pow(far, 1.15), min(1.6 * R, R + 2.)); H = min(H * pow(far, .55), 1.3 * H); return Grown(R, H, (1. - smoothstep(.75 * end, end, d)) * born);
}
fn turn(p: vec2f, M: vec4f) -> vec2f { let a = M.z / 256. * 6.2831853; let c = cos(a); let s = sin(a); return vec2f(c * p.x - s * p.y, s * p.x + c * p.y); }
fn oval(p: vec2f, M: vec4f) -> vec2f { let q = fract(M.z / 256. * 13.7); let sx = .86 + .28 * q; return vec2f(p.x * sx, p.y / sx); }
fn leanOf(M: vec4f) -> vec2f { let q = M.z / 256.; let a = fract(q * 23.1) * 6.2831853; let m = (fract(q * 41.3) - .5) * .16; return vec2f(cos(a), sin(a)) * m; }
fn tint(k: i32, bark: f32, shade: f32, C: vec4f, M: vec4f) -> vec3f {
  let q = M.z / 256.; let v = fract(q * 7.13); let base = select(T_LEAF[k], pow(max(C.rgb, vec3f(.01)), vec3f(2.2)), C.w > .5);
  return mix(base * (.82 + .36 * v) * mix(vec3f(1.08, 1., .86), vec3f(.92, 1., 1.06), fract(q * 31.7)), T_BARK[k], bark) * shade;
}
fn thick(T: vec4f) -> f32 { return .07 + .011 * T.w; }
fn root(T: vec4f, low: f32, ring: vec4f) -> vec3f { return vec3f(T.x, T.y + seat(T.xz, low, ring), T.z); }
const GONE = vec3f(0., -9000., 0.);
struct Ring { at: vec2f, up: f32, bark: f32, shade: f32 };
fn ringOf(ring: f32, kind: i32, C: vec4f, P: vec2f) -> Ring {
  let S = T_SHAPE[kind]; let has = step(.5, C.w); let foot = mix(T_FOOT[kind], P.x, has * .65); let rTop = mix(S.w, mix(.42, 1.05, P.y), has * .6);
  if (ring < -.5) { return Ring(vec2f(select(-.04, foot + .1, ring < -1.5), 1.), 0., 1., .8); }
  if (ring < .5) { return Ring(vec2f(foot, 0.), -1.2, 0., .55); }
  if (ring < 1.5) { return Ring(vec2f(max(foot + .08, S.x), S.y), -.1, 0., .82); }
  if (ring < 2.5) { return Ring(vec2f(S.z, rTop), .7, 0., 1.02); }
  return Ring(vec2f(1., 0.), 2.5, 0., 1.02);
}
fn safeNormal(v: vec3f) -> vec3f { return v / max(length(v), 1e-9); }`;
}
// Each returns four columns: place and how much shows; normal; tint; where on the tree and how much of the leaf pattern
const treeArgs = 'T: vec4f, M: vec4f, C: vec4f, P: vec2f, low: f32, eye: vec3f, A: vec4f, B: vec4f, ring4: vec4f'; // A: hold, lumps, plain, under. B: born, wave, wind
const lumpVert = (fine) => `fn ${fine ? 'treeFine' : 'treeLump'}(pos: vec3f, nor: vec3f, limb: vec3f, shade2: vec2f, to: vec3f, toN: vec4f, ${treeArgs}) -> mat4x4f {
  ${KIND} let rt = root(T, low, ring4); let far = distance(eye, rt); let G = grown(far, T, M, A.x, B.x); let R = G.R; let H = G.H;
  ${fine ? 'let k = smoothstep(.55 * A.y, .97 * A.y, far); let at = mix(vec3f(pos.xz, limb.z), to, k); let nn = mix(nor, toN.xyz, k); let shade = mix(shade2.x, toN.w, k);' : 'let at = vec3f(pos.xz, limb.z); let nn = nor; let shade = shade2.x;'}
  let lift = select(min(1.92 * sqrt(R * H), 1.3 * H), H, kind == 5); var n = normalize(select(nn / vec3f(R, lift * .4, R), nn, shade2.y > .5)); let nt = turn(n.xz, M); n = vec3f(nt.x, n.y, nt.y);
  let show = ${fine ? '1.' : '1. - smoothstep(.8 * A.z, A.z, far)'}; let yRel = pos.y; let hasM = step(.5, C.w);
  let taper = mix(1., mix(.76, 1.24, P.y), hasM * smoothstep(.45, .95, yRel) * (1. - shade2.y));
  var xy = turn(oval(at.xy, M) * R * taper + limb.xy * thick(T), M); let measured = P.x; let usual = T_FOOT[kind]; let yLocal = clamp(yRel + hasM * (measured - usual) * .55 * smoothstep(.02, .38, yRel), -.04, 1.08) * H + at.z * lift;
  xy += leanOf(M) * max(0., yLocal); var p = vec3f(xy.x, yLocal, xy.y);
  let bend = max(0., pos.y - .2) * H * (1. - smoothstep(.5 * A.z, .8 * A.z, far)); let w = B.zw * .009 * bend * (.6 + .4 * sin(B.y * 2.1 + T.x + T.z) + .15 * sin(B.y * 5.3 + pos.x * 5. + T.x)); p += vec3f(w.x, 0., w.y);
  let leaf = vec4f(p, select((1. - shade2.y) * (1. - smoothstep(95., 240., far)), -(1. - smoothstep(25., 95., far)), shade2.y > .5));
  p = p * G.g + rt; if (show <= 0. || G.g <= 0.) { p = GONE; }
  return mat4x4f(vec4f(p, show), vec4f(n, 0.), vec4f(tint(kind, shade2.y, shade, C, M), 0.), leaf);
}`;
const lowVert = `fn treeLow(pos: vec3f, nor: vec3f, limb: vec3f, shade2: vec2f, ${treeArgs}) -> mat4x4f {
  ${KIND} let R = M.x / 25.; let H = T.w; let rt = root(T, low, ring4); let far = distance(eye, rt); let end = M.w / 255. * 4. * A.w; let g = (1. - smoothstep(.65 * end, end, far)) * B.x;
  var n = normalize(nor); let nt = turn(n.xz, M); n = vec3f(nt.x, n.y, nt.y); let q = turn(pos.xz * R, M); var p = vec3f(q.x, pos.y * H + limb.z * H, q.y);
  let w = B.zw * .012 * pos.y * H * (.6 + .4 * sin(B.y * 2.6 + T.x + T.z)); p += vec3f(w.x, 0., w.y); p = p * g + rt; if (g <= 0.) { p = GONE; }
  return mat4x4f(vec4f(p, 1.), vec4f(n, 0.), vec4f(tint(kind, shade2.y, shade2.x, C, M), 0.), vec4f(0.));
}`;
const plainVert = `fn treePlain(pos: vec3f, ${treeArgs}) -> mat4x4f {
  ${KIND} let rt = root(T, low, ring4); let far = distance(eye, rt); let G = grown(far, T, M, A.x, B.x); let ring = pos.y; let Q = ringOf(ring, kind, C, P); let side = turn(pos.xz, M);
  let ns = select(side, vec2f(0.), ring > -.5 && (ring < .5 || ring > 2.5)); let n = safeNormal(vec3f(ns.x, Q.up, ns.y)); let slim = smoothstep(.7 * A.z, .8 * A.z, far);
  let o = side * select(Q.at.y * G.R, thick(T), ring < -.5) * slim; var p = vec3f(o.x, Q.at.x * G.H, o.y) * G.g + rt; if (slim <= 0. || G.g <= 0.) { p = GONE; }
  return mat4x4f(vec4f(p, 1.), vec4f(n, 0.), vec4f(tint(kind, Q.bark, Q.shade, C, M), 0.), vec4f(0.));
}`;
const flatVert = `fn treeFlat(pos: vec3f, ${treeArgs}) -> mat4x4f {
  ${KIND} let rt = root(T, low, ring4); let far = distance(eye, rt); let G = grown(far, T, M, A.x, B.x); let ring = pos.y; let Q = ringOf(ring, kind, C, P);
  let e = normalize(eye - rt); let side = normalize(vec3f(e.z, 0., -e.x) + vec3f(1e-4, 0., 0.)); let over = cross(e, side); let n = normalize(side * pos.x * select(1., .5, ring < -.5) + vec3f(0., Q.up, 0.) + e * .7);
  let deep = select(select(select(select(.8, .45, ring < 2.5), -.45, ring < 1.5), -.8, ring < .5), 0., ring < -.5);
  var p = (side * pos.x * select(Q.at.y * G.R * .95, thick(T), ring < -.5) + vec3f(0., Q.at.x * G.H, 0.) + over * deep * G.R * abs(e.y)) * G.g + rt; if (G.g <= 0.) { p = GONE; }
  return mat4x4f(vec4f(p, 1.), vec4f(n, 0.), vec4f(tint(kind, Q.bark, Q.shade, C, M), 0.), vec4f(0.));
}`;
const SPECK = `
fn r3(p: vec3f) -> f32 { return fract(sin(dot(p, vec3f(12.9898, 78.233, 37.719))) * 4375.5453); }
fn speck(p: vec3f) -> f32 { let i = floor(p); var q = fract(p); q = q * q * (3. - 2. * q);
  return mix(mix(mix(r3(i), r3(i + vec3f(1., 0., 0.)), q.x), mix(r3(i + vec3f(0., 1., 0.)), r3(i + vec3f(1., 1., 0.)), q.x), q.y), mix(mix(r3(i + vec3f(0., 0., 1.)), r3(i + vec3f(1., 0., 1.)), q.x), mix(r3(i + vec3f(0., 1., 1.)), r3(i + vec3f(1., 1., 1.)), q.x), q.y), q.z); }`;
const treeFrag = (name, leaves, dither) => `fn ${name}(col: vec4f, nor: vec3f, leaf: vec4f, viewZ: f32, at: vec2f, glow: vec3f) -> vec4f {
  var c = col.rgb;
  ${leaves ? `if (leaf.w > 0.) { let d = speck(leaf.xyz * 1.9) * .48 + speck(leaf.xyz * 4.8) * .34 + speck(leaf.xyz * 10.5) * .18; let sun = smoothstep(.42, .88, d) * leaf.w; c *= mix(1., .64 + .86 * d, leaf.w); c += c * vec3f(.34, .30, .10) * sun; }
  else if (leaf.w < 0.) { let grain = speck(vec3f(leaf.x * 16., leaf.y * 1.4, leaf.z * 16.)) * .65 + speck(vec3f(leaf.x * 34., leaf.y * 2.8, leaf.z * 34.)) * .35; c *= mix(1., .62 + .74 * grain, -leaf.w); }` : ''}
  ${dither ? 'if (col.w < .999 && col.w <= fract(52.9829189 * fract(dot(at, vec2f(.06711056, .00583715))))) { discard; }' : ''}
  return air(lit(c, glow, normalize(nor)), viewZ);
}`;

// @sec: bushes (brush.js)
const brushVert = `fn bush(pos: vec3f, nor: vec3f, card: vec4f, S: vec4f, C: vec4f, more: vec3f, eye: vec3f, hold: f32, ring4: vec4f) -> mat4x4f {
  let a = C.w * 6.2832; let c = cos(a); let s = sin(a); let n = normalize(vec3f(c * nor.x - s * nor.z, nor.y, s * nor.x + c * nor.z) + vec3f(0., .35, 0.));
  let foot = S.xyz + vec3f(0., seat(S.xz, more.y, ring4), 0.); let d = distance(eye, foot); let m = clamp(1360. / max(d, 1.), 3., 34.);
  let full = hold * sqrt(S.w * more.x); let end = full * more.z; let far = clamp(d / full, 1., 1.7); let all = 1. - smoothstep(.7 * end, end, d);
  var p = card.xyz + (pos - card.xyz) * pow(34. / m, .42) * clamp(m - card.w, 0., 1.); p = vec3f(c * p.x - s * p.z, p.y, s * p.x + c * p.z);
  let inside = length(vec3f(p.x, (p.y - .4) * 1.6, p.z)) * .75 + p.y * .45;
  return mat4x4f(vec4f(p * vec3f(S.w * far, more.x * (.5 + .5 * far), S.w * far) * all + foot, inside), vec4f(n, 0.), vec4f(C.rgb, 0.), vec4f(0.));
}`;
const brushFrag = `fn bushLeaf(col: vec3f, nor: vec3f, inside: f32, at: vec2f, viewZ: f32, tex: texture_2d<f32>, smp: sampler) -> vec4f {
  let l = textureSample(tex, smp, at); let far = clamp(length(fwidth(at)) * 24., 0., 1.); if (l.a < mix(.5, .3, far)) { discard; }
  return air(lit(col * (.35 + 1.15 * l.r) * mix(.38, 1.18, smoothstep(.25, 1.25, inside)), vec3f(0.), normalize(nor)), viewZ);
}`;

// @sec: road (roads.js; a level has no wetness file, so its sheen is left out)
const roadCode = `
fn h21(q: vec2f) -> f32 { var p = fract(q * vec2f(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
fn vn(p: vec2f) -> f32 { let i = floor(p); var q = fract(p); q = q * q * (3. - 2. * q); return mix(mix(h21(i), h21(i + vec2f(1., 0.)), q.x), mix(h21(i + vec2f(0., 1.)), h21(i + vec2f(1., 1.)), q.x), q.y); }
fn band(x: f32, a: f32, b: f32, w: f32) -> f32 { return smoothstep(a - w, a + w, x) * (1. - smoothstep(b - w, b + w, x)); }
fn modf_(a: f32, b: f32) -> f32 { return a - b * floor(a / b); }`;
const roadFrag = `fn road(A: vec4f, Bq: vec4f, pad: vec2f, wp: vec3f, nor: vec3f, viewZ: f32, front: bool, look: vec3f) -> vec4f {
  let uPaint = look.x; let uRural = look.y; let uForest = look.z; let px = max(fwidth(wp.x), fwidth(wp.z)); let g1 = 1. - smoothstep(.05, .12, px); let g2 = 1. - smoothstep(.25, .7, px); let g3 = 1. - smoothstep(.12, .35, px);
  let lat = A.x; let s = A.y; let hw = A.z; let len = A.w; let wx = max(fwidth(lat), .012); let wy = max(fwidth(s), .012);
  var gr = .5; if (g1 > 0.) { gr = mix(.5, vn(wp.xz * 6.), g1); } var gr2 = .5; if (g2 > 0.) { gr2 = mix(.5, vn(wp.xz * 1.1), g2); } let grain = gr * .5 + gr2 * .5; let patchy = vn(wp.xz * .13);
  var col = vec3f(.215, .225, .25) * (.86 + .2 * grain + .16 * patchy); let dA = s - pad.x; let dB = len - pad.y - s; let d = min(dA, dB);
  if (hw > 0. && d > 0. && uPaint > 0.) {
    let F = floor(Bq.x + .5); let B = floor(Bq.y + .5); let mark = floor(Bq.z + .5); let cls = modf_(mark, 4.); let mid = modf_(floor(mark / 4.), 4.); let rims = floor(mark / 16.); let code = floor(Bq.w + .5); let cA = modf_(code, 4.); let cB = floor(code / 4.);
    let LW = min(3.3, 2. * hw / (F + B)); let c = (B - F) * LW * .5; var white = 0.; var yellow = 0.; let run = step(10., len - pad.x - pad.y); let ctl = select(cB, cA, dA < dB); let past = step(5.2, d) * run;
    if (B > 0. && (mid > 2.5 || (mid < .5 && cls > .5))) { yellow = max(band(lat - c, -.20, -.08, wx), band(lat - c, .08, .20, wx)) * past; }
    else if (B > 0. && mid > 1.5) { yellow = band(lat - c, -.06, .06, wx) * mix(.25, band(modf_(s, 12.), 0., 3., wy), 1. - smoothstep(1.5, 4., wy)) * past; }
    let k = floor((lat - c) / LW + .5); let e = lat - c - k * LW; let inner = step(.5, abs(k)) * step(k, F - .5) * step(-B + .5, k);
    white = inner * band(e, -.06, .06, wx) * mix(.25, band(modf_(s, 12.), 0., 3., wy), 1. - smoothstep(1.5, 4., wy)) * past;
    if (cls < .5 && hw > 4.6) { white = max(white, .35 * band(abs(lat), hw - 2.25, hw - 2.15, wx) * past); }
    if (uRural > .5 && hw > 2.2 && (rims < .5 || rims > 1.5)) { let rim = .85 * band(abs(lat), hw - .26, hw - .12, wx) * past; if (B < .5 && lat < 0.) { yellow = max(yellow, rim); } else { white = max(white, rim); } }
    let comes = select(step(.5, F), step(.5, B), dA < dB); var side = select(lat - c, c - lat, dA < dB); if (B < .5) { side = 1.; }
    if (ctl > .5 && uRural < .5) { white = max(white, run * comes * smoothstep(0., .1, side) * band(d, 4.1, 4.5, wy) * step(abs(lat), hw - .3)); }
    if (ctl > 1.5 && uRural < .5) { white = max(white, run * band(d, .4, 3.4, wy) * mix(.5, band(modf_(lat + 60., 1.2), 0., .6, wx), 1. - smoothstep(.15, .45, wx)) * step(abs(lat), hw - .3)); }
    else if (ctl > .5 && cls > .5 && uRural < .5) { white = max(white, run * max(band(d, .4, .65, wy), band(d, 3.1, 3.35, wy)) * step(abs(lat), hw - .3)); }
    var we = .5; if (g3 > 0.) { we = mix(.5, smoothstep(.25, .7, vn(wp.xz * 2.3)), g3); } let wear = (.62 + .38 * we) * uPaint; col = mix(col, vec3f(.78, .8, .82), white * wear); col = mix(col, vec3f(.78, .55, .1), yellow * wear);
  }
  if (hw > 0.) { col *= 1. - .22 * smoothstep(hw - .7, hw, abs(lat)) * smoothstep(0., 1.5, d); }
  if (hw < -3.5) { col = vec3f(.21, .155, .105) * (.82 + .34 * grain); }
  else if (hw < -2.5) { col = vec3f(.43, .46, .49) * (.84 + .24 * sin(A.x * 9.4248) + .16 * grain); }
  else if (hw < -1.5) { if (uRural > .5) { col = mix(vec3f(.26, .21, .16), vec3f(.14, .10, .068), uForest) * (.85 + .25 * grain); } else { col = vec3f(.22, .225, .235) * (.9 + .2 * grain); } }
  else if (hw < 0.) { if (uRural > .5) { col = mix(vec3f(.31, .25, .185), vec3f(.17, .12, .082), uForest) * (.80 + .28 * grain + .16 * patchy); }
    else { let j = max(band(modf_(A.y, 1.5), 0., .04, wy) * (1. - smoothstep(.08, .3, wy)), band(modf_(lat, 1.5), 0., .04, wx) * (1. - smoothstep(.08, .3, wx))); col = vec3f(.37, .37, .375) * (.86 + .2 * grain) * (1. - .22 * j * uPaint); } }
  var n = normalize(nor); if (hw >= 0. && !front) { n = -n; }
  return air(lit(col, vec3f(0.), n), viewZ);
}`;

// @sec: ground (GND_FS in city.js, as a level compiles it: LEVEL, ALBEDO, NEAR_COLOR, HAS_VISTA, or VISTA)
const groundCode = `
fn h12(p: vec2f) -> f32 { var q = fract(vec3f(p.x, p.y, p.x) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
fn vns(p: vec2f) -> f32 { let i = floor(p); var q = fract(p); q = q * q * (3. - 2. * q); return mix(mix(h12(i), h12(i + vec2f(1., 0.)), q.x), mix(h12(i + vec2f(0., 1.)), h12(i + vec2f(1., 1.)), q.x), q.y); }
fn sides(p: vec3f, w: vec3f) -> f32 { return vns(p.zy) * w.x + vns(p.xz) * w.y + vns(p.xy + 31.) * w.z; }
fn vistaTone(xz: vec2f, h: f32, ny: f32, uMaxElev: f32, uForest: f32) -> vec3f {
  let nFar = vns(xz * .0025); let nMid = vns(xz * .014); let slope = clamp(1. - ny, 0., 1.); let e = clamp(h / max(uMaxElev, 300.), 0., 1.);
  let valley = mix(vec3f(.28, .25, .17), vec3f(.075, .125, .078), uForest); let grassHill = mix(vec3f(.32, .27, .165), vec3f(.062, .112, .072), uForest);
  let chapHill = mix(vec3f(.14, .185, .115), vec3f(.048, .092, .062), uForest); let highRidge = mix(vec3f(.22, .21, .165), vec3f(.095, .135, .092), uForest);
  var b = mix(valley, grassHill, smoothstep(.04, .22, e)); b = mix(b, chapHill, smoothstep(.24, .72, nFar * .7 + nMid * .3) * smoothstep(.08, .35, e)); b = mix(b, highRidge, smoothstep(.62, .95, e) * .45);
  b = mix(b, mix(vec3f(.26, .23, .19), vec3f(.12, .125, .095), uForest), smoothstep(.18, .48, slope) * .55); return b * (.82 + .36 * nMid);
}`;
const groundFrag = (name, vista, nearColor) => `fn ${name}(wp: vec3f, nor: vec3f, viewZ: f32, eye: vec3f, hole: vec4f, look: vec4f, key: vec3f, keyDir: vec3f, sky: vec3f, gnd: vec3f${vista ? '' : ', albedo: texture_2d<f32>, albedoS: sampler, box: vec4f'}${nearColor ? ', nearC: texture_2d<f32>, nearS: sampler, nearAt: texture_2d<f32>, nBox: vec4f, nTile: vec4f, nSheet: vec2f' : ''}) -> vec4f {
  let uLap = look.x; let uMaxElev = look.y; let uHasOcean = look.z; let uForest = look.w;
  ${vista ? '' : `let auv = clamp((wp.xz - box.xy) * box.zw, vec2f(.001), vec2f(.999)); let alb = textureSample(albedo, albedoS, vec2f(auv.x, 1. - auv.y)).rgb; let px = max(fwidth(wp.x), fwidth(wp.z));`}
  let dX = dpdx(wp); let dY = dpdy(wp);
  if (wp.x > hole.x + uLap && wp.x < hole.z - uLap && wp.z > hole.y + uLap && wp.z < hole.w - uLap) { discard; }
  var n = normalize(nor); if (n.y < 0.) { n = -n; } let h = wp.y; var base = vec3f(0.); var nBump = n;
  ${vista ? 'base = vistaTone(wp.xz, h, n.y, uMaxElev, uForest);' : `
  let fFine = 1. - smoothstep(.18, .9, px); let fMed = 1. - smoothstep(1.2, 5.5, px);
  let nFar = vns(wp.xz * .055); var nMed = .5; if (fMed > 0.) { nMed = mix(.5, vns(wp.xz * .38), fMed); } var nFin = .5; var nGrn = .5; if (fFine > 0.) { nFin = mix(.5, vns(wp.xz * 2.1), fFine); nGrn = mix(.5, vns(wp.xz * 6.5), fFine); }
  let micro = (nFar - .5) * .28 + (nMed - .5) * .36 + (nFin - .5) * .30 + (nGrn - .5) * .18; let slope = clamp(1. - n.y, 0., 1.);
  let warp = vns(wp.xz * .06) * 2.4 + nMed * .8; let beds = .5 + .5 * sin(h * 1.35 + warp * 3.1); let crack = vns(vec2f(wp.x * .32 + wp.z * .32, h * .95));
  let dryRock = mix(vec3f(.19, .165, .135), vec3f(.34, .295, .235), beds * .65 + crack * .35); var wetRock = mix(vec3f(.11, .095, .072), vec3f(.16, .145, .105), beds * .6 + crack * .4);
  wetRock = mix(wetRock, vec3f(.065, .115, .048), smoothstep(.42, .78, nFar * .6 + nMed * .4) * .55); var rock = mix(dryRock, wetRock, uForest) * (.82 + .36 * nFin); rock *= .76 + .32 * smoothstep(.18, .65, crack);
  let dryGrass = vec3f(.34, .285, .155) * (.80 + .40 * nFin); let forestFloor = mix(vec3f(.135, .092, .058), vec3f(.068, .118, .048), smoothstep(.30, .74, nFar * .55 + nMed * .45)) * (.78 + .44 * nFin);
  let dryMix = smoothstep(.04, .22, alb.r - alb.b) * (1. - smoothstep(.18, .44, slope)) * .28 * (1. - uForest); let duffMix = uForest * smoothstep(.02, .22, alb.g - alb.b + .08) * (1. - smoothstep(.24, .52, slope)) * .46;
  base = mix(mix(alb, dryGrass, dryMix), forestFloor, duffMix) * clamp(1. + micro, .58, 1.44); let rockMask = smoothstep(.14, .44, slope + (nMed - .5) * .12); base = mix(base, rock, rockMask * mix(.86, .68, uForest));
  var seen = 0.; var relief = 0.;
  ${nearColor ? `
  let sq = (wp.xz - nBox.xy) / nTile.x; let cell = floor(sq);
  if (all(cell >= vec2f(0.)) && all(cell < nBox.zw)) {
    let k = floor(textureLoad(nearAt, vec2i(cell), 0).rg * 255. + .5); let no = k.x + k.y * 256. - 1.;
    if (no >= 0.) {
      let side = nTile.y + 2. * nTile.z; let row = nTile.w; let at = vec2f(no - row * floor(no / row), floor(no / row)) * side + nTile.z + (sq - cell) * nTile.y; let m = textureSampleLevel(nearC, nearS, at / nSheet, 0.);
      var w = n * n; w *= w; w /= w.x + w.y + w.z; let q = wp * vec3f(1., 2.2, 1.); let bank = smoothstep(.10, .34, slope) * fMed; let bold = smoothstep(.30, .58, slope) * fMed;
      let a2 = sides(q * 1.7 + 9., w); var a3 = .5; var a4 = .5; if (fFine > 0.) { a3 = mix(.5, sides(wp * 6.3, w), fFine); a4 = mix(.5, sides(wp * 14.7 + 5., w), fFine); }
      let a1 = sides(q * .55 + (a2 - .5) * 1.5 + (a3 - .5) * .5, w); let edge = abs(a1 - .5); relief = ((a2 * .42 + a3 * .2 + a4 * .09) * bank + edge * .8 * bold) * m.a;
      let shade = mix(mix(1. + (nFin - .5) * .4 + (nGrn - .5) * .25, .46 + .5 * a2 + .38 * a3 + .2 * a4, bank), .42 + 1.1 * edge + .6 * a2 + .42 * a3, bold); seen = m.a; base = mix(base, m.rgb * clamp(shade, .45, 1.8), seen);
    }
  }` : ''}
  let boxSize = 1. / max(box.zw, vec2f(1e-6)); let rimD = min(wp.xz - box.xy, box.xy + boxSize - wp.xz); let rimFade = 1. - smoothstep(40., 720., min(rimD.x, rimD.y)); base = mix(base, vistaTone(wp.xz, h, n.y, uMaxElev, uForest), rimFade);
  nBump = normalize(n + vec3f((nFin - .5) * .35 + (beds - .5) * rockMask * .42 * (1. - seen), 0., (nGrn - .5) * .35) * max(fMed, .15));
  ${nearColor ? `let rx = dpdx(relief); let ry = dpdy(relief);
  if (seen > 0.) { let r1 = cross(dY, n); let r2 = cross(n, dX); let det = dot(dX, r1); let g = sign(det) * (rx * r1 + ry * r2); if (abs(det) > 1e-9) { nBump = normalize(mix(nBump, normalize(abs(det) * n - g * .55), step(1e-4, relief))); } }` : ''}`}
  var seaMask = 0.; var seaSpec = 0.;
  if (uHasOcean > .5) {
    let w1 = vns(wp.xz * .035); let w2 = vns(wp.xz * .14); let w3 = vns(wp.xz * .48); let wave = w1 * .45 + w2 * .35 + w3 * .20;
    let sea = mix(vec3f(.012, .052, .115), vec3f(.024, .118, .168), smoothstep(-.35, 1.5, h) * .72 + wave * .22); let shore = (1. - smoothstep(.18, 1.35, h)) * smoothstep(.04, .30, h) * smoothstep(.38, .75, wave);
    seaMask = 1. - smoothstep(.35, 1.6, h); base = mix(base, mix(sea, vec3f(.78, .83, .85), shore * .65), seaMask);
    if (seaMask > .05) { let nSea = normalize(vec3f((w2 - .5) * .18, 1., (w3 - .5) * .18)); let H = normalize(keyDir + normalize(eye - wp)); seaSpec = pow(max(dot(nSea, H), 0.), 72.) * seaMask; }
  }
  let nLit = mix(nBump, vec3f(0., 1., 0.), seaMask); let light = mix(gnd, sky, nLit.y * .5 + .5) + key * max(dot(nLit, keyDir), 0.);
  return air(base * light + key * seaSpec * 1.15, viewZ);
}`;
const groundVert = `fn groundNear(pos: vec3f, nor: vec3f, far: vec4f, ring: vec4f) -> mat4x4f {
  let rim = min(pos.xz - ring.xy, ring.zw - pos.xz); let k = 1. - smoothstep(0., 140., min(rim.x, rim.y)); return mat4x4f(vec4f(pos.x, mix(pos.y, far.x, k), pos.z, 1.), vec4f(normalize(mix(nor, far.yzw, k)), 0.), vec4f(0.), vec4f(0.));
}`;

// @sec: the materials
/** THREE for the game's modules, with materials that WebGPU can draw. L: light and air (airOf). frame: called before each picture, to take over what the game's uniforms say now. */
export function webgpuTHREE(L) {
  const air = airOf(L), lit = [air], ticks = [], V = (t, n) => varyingProperty(t, n), at = (n, t) => attribute(n, t), viewZ = positionView.z;
  const uni = (v) => uniform(v).setGroup(renderGroup), num = (o) => { const u = uni(o.value); ticks.push(() => { u.value = o.value; }); return u; }; // vectors are shared with the game's uniform, numbers copied
  let tree = null; // what all tree materials share
  const treeShared = (U) => tree || (tree = (() => {
    const A = new W.Vector4(), B = new W.Vector4(); ticks.push(() => { A.set(U.uHold.value, U.uLumps.value, U.uPlain.value, U.uUnder.value); B.set(U.uBorn.value, U.uWave.value, U.uWind.value.x, U.uWind.value.y); });
    return { code: wgsl(treeCode(U), [air]), A: uni(A), B: uni(B), ring: uni(U.uRing.value), Av: A, Bv: B, speck: wgsl(SPECK) };
  })());
  /// from: null for the game's own attributes, or { T, M, C, P, low } nodes that read a plant elsewhere (cull.js)
  function treeNodes(m, level, U, from = null) {
    const S = treeShared(U), I = from || { T: at('aTree', 'vec4'), M: at('aMore', 'vec4'), C: at('aTint', 'vec4'), P: at('aMorph', 'vec2'), low: at('aLow', 'float') }, eye = cameraPosition, args = { T: I.T, M: I.M, C: I.C, P: I.P, low: I.low, eye, A: S.A, B: S.B, ring4: S.ring };
    const leaves = level === 'fine' || level === 'lump', body = leaves || level === 'low', vert = wgslFn({ fine: lumpVert(true), lump: lumpVert(false), low: lowVert, plain: plainVert, flat: flatVert }[level], [S.code]);
    const vC = V('vec4', 'vTreeCol'), vN = V('vec3', 'vTreeNor'), vL = V('vec4', 'vTreeLeaf');
    m.positionNode = Fn(() => {
      const r = vert({ pos: positionGeometry, ...(body ? { nor: normalGeometry, limb: at('aLimb', 'vec3'), shade2: at('aShade', 'vec2') } : {}), ...(level === 'fine' ? { to: at('aTo', 'vec3'), toN: at('aToN', 'vec4') } : level === 'lump' ? { to: vec3(0), toN: vec4(0) } : {}), ...args }).toVar('tree');
      vC.assign(vec4(r.element(2).xyz, r.element(0).w)); vN.assign(r.element(1).xyz); if (leaves) vL.assign(r.element(3)); return r.element(0).xyz;
    })();
    m.fragmentNode = wgslFn(treeFrag(`tree_${level}`, leaves, level === 'lump'), [air, S.speck])({ col: vC, nor: vN, leaf: leaves ? vL : vec4(0), viewZ, at: screenCoordinate.xy, glow: vec3(m.emissive.r, m.emissive.g, m.emissive.b) });
  }
  function brushNodes(m, u, from = null) {
    const vC = V('vec4', 'vBushCol'), vN = V('vec3', 'vBushNor'), vU = V('vec2', 'vBushAt'), I = from || { S: at('aBush', 'vec4'), C: at('aTint', 'vec4'), more: at('aMore', 'vec3') }, vert = wgslFn(brushVert, [air]), tex = texture(u.uSprig.value), hold = num(u.uHold), ring4 = uni(u.uRing.value);
    m.positionNode = Fn(() => { const r = vert({ pos: positionGeometry, nor: normalGeometry, card: at('aCard', 'vec4'), ...I, eye: cameraPosition, hold, ring4 }).toVar('bush4'); vC.assign(vec4(r.element(2).xyz, r.element(0).w)); vN.assign(r.element(1).xyz); vU.assign(uv()); return r.element(0).xyz; })();
    m.fragmentNode = wgslFn(brushFrag, [air])({ col: vC.xyz, nor: vN, inside: vC.w, at: vU, viewZ, tex, smp: sampler(tex) });
  }
  function roadNodes(m, u) {
    const vA = V('vec4', 'vRoadA'), vB = V('vec4', 'vRoadB'), vP = V('vec2', 'vRoadPad'), vW = V('vec3', 'vRoadAt'), vN = V('vec3', 'vRoadNor'), look = new W.Vector3(); ticks.push(() => look.set(u.uPaint.value, u.uRural.value, u.uForest.value));
    m.vertexNode = Fn(() => { vA.assign(at('aA', 'vec4')); vB.assign(at('aB', 'vec4')); vP.assign(at('aPad', 'vec2')); vW.assign(positionGeometry); vN.assign(normalGeometry); const p = cameraProjectionMatrix.mul(modelViewMatrix.mul(vec4(positionGeometry, 1))).toVar(); p.z.addAssign(cameraProjectionMatrix.element(3).z.mul(at('aSpot', 'vec4').w).mul(p.w.mul(.0003).add(.008)).div(p.w.max(1))); return p; })();
    m.fragmentNode = wgslFn(roadFrag, [wgsl(roadCode), air])({ A: vA, Bq: vB, pad: vP, wp: vW, nor: vN, viewZ, front: TSL.frontFacing, look: uni(look) });
  }
  let groundLook = null;
  function groundNodes(m) {
    const u = m.uniforms, d = m.defines, near = m.vertexShader.startsWith('#define NEAR\n'), vista = !!d.VISTA, nc = !!d.NEAR_COLOR, vN = V('vec3', 'vGroundNor'), vW = V('vec3', 'vGroundAt'), c3 = (o) => uni(o.value);
    groundLook ||= (() => { const q = new W.Vector4(); ticks.push(() => q.set(u.uLap.value, u.uMaxElev.value, u.uHasOcean.value, u.uForest.value)); return uni(q); })();
    const vert = near && wgslFn(groundVert), world = TSL.modelWorldMatrix;
    m.positionNode = Fn(() => { if (near) { const r = vert({ pos: positionGeometry, nor: normalGeometry, far: at('aFar', 'vec4'), ring: uni(u.uRing.value) }).toVar('gnd'); vN.assign(r.element(1).xyz); vW.assign(r.element(0).xyz); return r.element(0).xyz; } vN.assign(normalGeometry); vW.assign(world.mul(vec4(positionGeometry, 1)).xyz); return positionGeometry; })();
    const args = { wp: vW, nor: vN, viewZ, eye: cameraPosition, hole: uni(u.uHole.value), look: groundLook, key: c3(u.uKey), keyDir: c3(u.uKeyDir), sky: c3(u.uSkyLight), gnd: c3(u.uGround) };
    if (!vista) { const t = texture(u.uAlbedo.value); Object.assign(args, { albedo: t, albedoS: sampler(t), box: uni(u.uAlbedoBox.value) }); }
    if (nc) { const a = texture(u.uNearColor.value), b = texture(u.uNearAt.value); Object.assign(args, { nearC: a, nearS: sampler(a), nearAt: b, nBox: uni(u.uNearBox.value), nTile: uni(u.uNearTile.value), nSheet: uni(u.uNearSheet.value) }); }
    m.fragmentNode = wgslFn(groundFrag(vista ? 'groundVista' : nc ? 'groundNearColor' : 'groundFar', vista, nc), [wgsl(groundCode), air])(args);
  }
  /* everything else keeps three's own material; only the last step is ours: to the screen's colours, then the air, in the order WebGL does it */
  const finish = wgslFn('fn finish(c: vec4f, viewZ: f32) -> vec4f { return vec4f(air(c.rgb, viewZ).rgb, c.a); }', [air]);
  const uniformsOf = (m) => { const s = { uniforms: {}, vertexShader: '', fragmentShader: '' }; if (Object.hasOwn(m, 'onBeforeCompile')) m.onBeforeCompile(s); return s; };
  function port(m) { // once, when the material is first drawn: by then the game's module has said what it is
    const s = uniformsOf(m), u = s.uniforms, tr = /^trees-(\w+)$/.exec(m.name);
    if (tr) return treeNodes(m, { fine: 'fine', lumps: 'lump', plain: 'plain', flat: 'flat', under: 'low' }[tr[1]], u);
    if (u.uSprig) return brushNodes(m, u); if (u.uPaint) return roadNodes(m, u);
    m.fog = false; m.outputNode = finish({ c: output, viewZ });
    if (u.uRing) { // stands on whatever ground is drawn (standing() in farground.js)
      const seat = wgslFn('fn seatOf(p: vec3f, raw: f32, stand: vec2f, ring: vec4f, inst: f32) -> vec3f { var q = p; if (inst > .5) { if (raw < 0.) { q.y -= stand.y; } } else { q.y += seat(p.xz, stand.x, ring); } return q; }', [air]), ring = uni(u.uRing.value);
      m.positionNode = Fn((_, b) => seat({ p: positionLocal, raw: positionGeometry.y, stand: at('aStand', 'vec2'), ring, inst: float(b.object.isInstancedMesh ? 1 : 0) }))();
    }
  }
  // The game's materials bring their own customProgramCacheKey; the setter lets it go by, or they would never be ported.
  const lazy = (Base) => class extends Base { get customProgramCacheKey() { return () => { if (!this.ported) { this.ported = true; port(this); } return Base.prototype.customProgramCacheKey.call(this) + this.name + this.uuid; }; } set customProgramCacheKey(_) {} };
  class Ground extends W.NodeMaterial { // the level's ShaderMaterials; only the ground's is known here
    constructor(p) { super(); const { uniforms, vertexShader, fragmentShader, defines = {}, fog, ...rest } = p; this.setValues(rest); this.fog = false; this.uniforms = uniforms; this.vertexShader = vertexShader; this.defines = defines; }
    customProgramCacheKey() { if (!this.ported) { this.ported = true; if (this.uniforms.uHole) groundNodes(this); } return super.customProgramCacheKey() + this.uuid; }
  }
  const THREE = { ...W, MeshLambertMaterial: lazy(W.MeshLambertNodeMaterial), LineBasicMaterial: lazy(W.LineBasicNodeMaterial), ShaderMaterial: Ground, UniformsLib: { fog: {} }, UniformsUtils: { clone: () => ({}) } };
  return { THREE, treeNodes, brushNodes, treeShared, tick: () => { for (const t of ticks) t(); } };
}
