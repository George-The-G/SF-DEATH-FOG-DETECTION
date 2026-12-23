/* The one sky (beta): the wide clouds and the city's fog as one body of cloud, drawn by one ray march (fog2.js uses this when the build has a sky/ folder,
   microclimate/live/skyfield.py). Two pieces:
   - createSkyDeck: loads sky/index.json and the frames around the shown time, and bakes the "deck": two flat textures of the whole low cloud at the shown moment,
     138 km across and, finer, 26 km around the city. R = cloud water of the column (1 = full coastal fog, optical depth tau_full), G = how much the city's own fog is thinned or
     thickened here, B = how much sun the cloud top here gets (its bumps shade each other), A = height of the top. Everything smaller than the satellite can see comes from hashed noise that
     has no period, and it moves with the wind the data gives. The city's 3D fog (from the wind simulation) is multiplied by the same field, so the pattern runs through the border.
   - SKY_FS: the ray march through both. Brightness follows from the optical depth (two-stream), so a cloud is as bright as the satellite measured it.
   Pure parts (tests_js/test_skydeck.mjs): parseSky, skyBracket, drift. */

const DECK_FADE_M = [56000, 68000];       // the field ends softly before the edge of the data (it is 138 km wide)
export const GAMMA = 0.075;               // (1 - g) / 2 of cloud droplets: reflectance = G tau / (1 + G tau)
const CITY_TOP_M = 600;                   // the grid of the city's 3D fog ends here (24 levels of 25 m, live/fog3d.py)
const CITY_BLEND_M = 2600;                // the city's 3D fog takes over from the wide field over this distance inside its box

/* @sec: data ------------------------------------------------------------------ */
/// sky/index.json -> { frames: [{ ms, file, kind, synth, wind: [x, z], windHi, base, top, dx, dz }], ... } with dx, dz = metres the wind has carried the air since the first frame; null when unusable.
export function parseSky(j) {
  if (!j || j.schema !== 1 || !Array.isArray(j.frames) || !(j.n > 8) || !(j.cell_m > 0)) return null;
  const fr = [];
  for (const f of j.frames) {
    const ms = Date.parse(f.t);
    if (!Number.isFinite(ms) || !/^s_\d{8}T\d{4}_[0-9a-f]{8}\.webp$/.test(f.file || '') || (fr.length && ms <= fr[fr.length - 1].ms)) return null;
    const w = f.wind || [0, 0], h = f.wind_hi || [0, 0];
    fr.push({ ms, file: f.file, kind: f.kind, synth: f.synth == null ? 1 : f.synth, wind: [w[0], -w[1]], windHi: [h[0], -h[1]], base: f.base || 0, top: f.top || 300, dx: 0, dz: 0 });
  }
  if (!fr.length) return null;
  for (let i = 1; i < fr.length; i++) {
    const a = fr[i - 1], b = fr[i], s = (b.ms - a.ms) / 1000;
    b.dx = a.dx + (a.wind[0] + b.wind[0]) / 2 * s; b.dz = a.dz + (a.wind[1] + b.wind[1]) / 2 * s;
  }
  return { x0: j.x0, y0: j.y0, cell: j.cell_m, n: j.n, tauFull: j.tau_full || 22, generated: j.generated_iso || '', frames: fr };
}

/// The two frames around a time and the blend; held at both ends. -> { a, b, mix, i }
export function skyBracket(frames, ms) {
  let lo = 0, hi = frames.length - 1;
  if (ms <= frames[0].ms) return { a: frames[0], b: frames[0], mix: 0, i: 0 };
  if (ms >= frames[hi].ms) return { a: frames[hi], b: frames[hi], mix: 0, i: hi };
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (frames[m].ms <= ms) lo = m; else hi = m; }
  return { a: frames[lo], b: frames[hi], mix: (ms - frames[lo].ms) / (frames[hi].ms - frames[lo].ms), i: lo };
}

/// Metres (x east, z south) the air of the fog layer has travelled at ms since the first frame: what the noise is shifted by.
export function drift(br, ms) {
  const { a, b } = br, s = (ms - a.ms) / 1000, T = Math.max((b.ms - a.ms) / 1000, 1);
  if (a === b) return [a.dx + a.wind[0] * s, a.dz + a.wind[1] * s];
  return [0, 1].map((k) => (k ? a.dz : a.dx) + a.wind[k] * s + (b.wind[k] - a.wind[k]) * s * s / (2 * T)); // the wind changes evenly between the frames
}

/* @sec: shaders ---------------------------------------------------------------- */
const NOISE = `
  uvec2 pcg2(uvec2 v){ v = v * 1664525u + 1013904223u; v.x += v.y * 1664525u; v.y += v.x * 1664525u; v ^= v >> 16u; v.x += v.y * 1664525u; v.y += v.x * 1664525u; v ^= v >> 16u; return v; }
  vec2 h2(vec2 i, uint s){ return vec2(pcg2(uvec2(ivec2(i)) + s * uvec2(7919u, 104729u))) * (1. / 4294967295.); } // integer hash: no period anywhere
  float gn(vec2 p, uint s){ // gradient noise, about -.7 .. .7
    vec2 i = floor(p), f = p - i, u = f * f * f * (f * (f * 6. - 15.) + 10.);
    vec4 r; vec2 c[4]; c[0] = vec2(0.); c[1] = vec2(1., 0.); c[2] = vec2(0., 1.); c[3] = vec2(1.);
    for (int k = 0; k < 4; k++) { float a = h2(i + c[k], s).x * 6.2831853; r[k] = dot(vec2(cos(a), sin(a)), f - c[k]); }
    return mix(mix(r.x, r.y, u.x), mix(r.z, r.w, u.x), u.y);
  }
  float cells(vec2 p, uint s){ // rounded cells: high in the middle, low at the rims
    vec2 i = floor(p), f = p - i; float a = 0.;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 o = vec2(float(x), float(y)), d = o + h2(i + o, s) - f; a += exp(-7. * dot(d, d)); }
    return clamp(log(a + 1e-4) * .22 + .5, -.6, .8);
  }`;

/* unpack one downloaded frame: R = sqrt(low / 2.5), G = high opacity, B = high top / 15 km, A = R smoothed over about 4 km (the envelope) */
const UNPACK = `precision highp float; varying vec2 vUv; uniform sampler2D uSrc; uniform float uN;
  float lowAt(vec2 q){ q = clamp(q, .5 / uN, 1. - .5 / uN); float r = texture2D(uSrc, vec2(q.x / 1.5, q.y)).r; return 2. * r * r; }
  float hiAt(vec2 q, float o){ q = clamp(q, 1. / uN, 1. - 1. / uN); return texture2D(uSrc, vec2(2. / 3. + q.x / 3., (q.y + o) * .5)).r; }
  void main(){
    float e = 0., w = 0.;
    for (int y = -3; y <= 3; y++) for (int x = -3; x <= 3; x++) { float k = exp(-float(x * x + y * y) / 6.); e += k * lowAt(vUv + vec2(float(x), float(y)) * 2. / uN); w += k; }
    gl_FragColor = vec4(sqrt(lowAt(vUv) / 2.5), hiAt(vUv, 0.), hiAt(vUv, 1.) * 255. * 60. / 15000., sqrt(e / w / 2.5));
  }`;

/* the deck, first pass. World: scene metres (x east, z south). uRect = x0, z0 (north), width, height of this deck; uSky the same of the data */
const DECK = `precision highp float; precision highp int; varying vec2 vUv;
  uniform sampler2D uA, uB, uWind; uniform vec4 uRect, uSky, uCity; uniform float uMix, uSynth, uGapS, uN, uBaseM, uTopM, uWindOn, uWindScale, uFine, uHiPass; uniform vec2 uDrift, uDriftHi, uVelA, uVelB;` + NOISE + `
  vec4 bic(sampler2D t, vec2 uv){ // cubic B-spline by four bilinear reads: no diamond shapes from the 480 m cells
    vec2 p = uv * uN - .5, i = floor(p), f = p - i, f2 = f * f, f3 = f2 * f;
    vec2 w0 = (1. - f) * (1. - f) * (1. - f) / 6., w1 = (4. - 6. * f2 + 3. * f3) / 6., w3 = f3 / 6., w2 = 1. - w0 - w1 - w3;
    vec2 g0 = w0 + w1, g1 = w2 + w3, a = (i - .5 + w1 / g0) / uN, b = (i + 1.5 + w3 / g1) / uN;
    return (texture2D(t, a) * g0.x + texture2D(t, vec2(b.x, a.y)) * g1.x) * g0.y + (texture2D(t, vec2(a.x, b.y)) * g0.x + texture2D(t, b) * g1.x) * g1.y;
  }
  float tex(sampler2D t, vec2 xz){ vec4 s = bic(t, (xz - uSky.xy) / uSky.zw); return clamp((s.r * s.r) / max(s.a * s.a, .006), 0., 3.); } // the frame's own texture: field over envelope
  void main(){
    vec2 xz = uRect.xy + vUv * uRect.zw, uv = (xz - uSky.xy) / uSky.zw;
    vec4 a = texture2D(uA, uv), b = texture2D(uB, uv);
    float fade = 1. - smoothstep(${DECK_FADE_M[0].toFixed(1)}, ${DECK_FADE_M[1].toFixed(1)}, length(xz - uSky.xy - .5 * uSky.zw));
    if (uHiPass > .5) { // high cloud: opacity broken up by streaks along its wind, and its height
      vec2 q = xz - uDriftHi; float n = gn(q / vec2(5200., 2600.), 91u) + .6 * gn(q / vec2(2300., 1200.), 92u) + .4 * gn(q / vec2(900., 520.), 93u);
      float oa = bic(uA, uv).g * (1. - uMix), ob = bic(uB, uv).g * uMix, o = oa + ob, wa = oa * step(.03, a.b), wb = ob * step(.03, b.b);
      gl_FragColor = vec4(clamp(o * (1. + 1.5 * n * (1.2 - o)), 0., 1.) * fade, wa * a.b + wb * b.b, wa + wb, 1.); return; // height x opacity and opacity: blurred copies then give the height of the cloud in them, not of the gaps
    }
    float e = mix(bic(uA, uv).a, bic(uB, uv).a, uMix); e = e * e * 2.5;
    // the seen texture is carried by the wind from both frames to now, so it moves instead of fading from one picture to the next
    float t = mix(tex(uA, xz - uVelA), tex(uB, xz + uVelB), uMix);
    vec2 q = xz - uDrift;
    if (uWindOn > .5) { // over the city the flow of the wind simulation bends the pattern round the hills
      vec2 g = (xz - uCity.xy) / uCity.zw;
      if (all(greaterThan(g, vec2(0.))) && all(lessThan(g, vec2(1.)))) {
        vec2 v = (texture2D(uWind, g).rg * 255. - 128.) * uWindScale, m = min(g, 1. - g) * uCity.zw;
        q -= clamp(vec2(v.x, -v.y) * 90., -900., 900.) * smoothstep(0., 2000., min(m.x, m.y));
      }
    }
    // turbulence: amplitude goes with the cube root of the size (Kolmogorov); what the satellite has seen (> 1 km) is left out by uSynth
    vec2 w = q + 420. * vec2(gn(q / 2900., 11u), gn(q / 2900., 12u)) + 110. * vec2(gn(q / 640., 13u), gn(q / 640., 14u));
    float big = .95 * gn(w / vec2(9100., 6700.), 1u) + .85 * gn(w / vec2(4300., 3400.), 2u) + .70 * gn(w / 1900., 3u);
    float cel = cells(w / vec2(1500., 1250.), 6u);
    float fine = uFine > .5 ? .22 * gn(w / 190., 7u) + .11 * gn(w / 92., 8u) : 0.;
    float n0 = big * (.25 + .75 * uSynth) + cel * (.25 + .5 * uSynth) + .66 * gn(w / 870., 4u), n = n0 + .42 * gn(w / 410., 5u) + fine;
    float s = mix(1.5, .62, smoothstep(.05, .7, e)); // a thin layer breaks up into patches, a thick one only undulates
    float m = exp(s * n - .11 * s * s);
    float col = e * t * m * fade;
    float left = max(1. - .035 * (1. - smoothstep(.0, .3, e)) / max(e * t * m, 1e-4), 0.); col *= left; // the last wisps evaporate, over the city as well
    float top = uBaseM + max(uTopM - uBaseM, 60.) * (.3 + .7 * pow(clamp(e * t * exp(s * mix(n0, n, .45) - .11 * s * s), 0., 2.2), .5)); // more water means a deeper layer; the smallest billows stand up less
    gl_FragColor = vec4(clamp(col, 0., 2.5), clamp(t * m * left, 0., 3.), 1., top);
  }`;

/* second pass: how much sun the top gets here, from the shape of the top around it */
const SHADE = `precision highp float; varying vec2 vUv; uniform sampler2D uD; uniform vec4 uRect; uniform vec2 uPx; uniform vec3 uS; uniform float uBaseM, uRel;
  float hgt(vec2 uv){ vec4 d = texture2D(uD, uv); return uBaseM + (d.a - uBaseM) * smoothstep(0., .12, d.r); }
  void main(){
    vec4 d = texture2D(uD, vUv); float h = hgt(vUv), sh = 0.;
    vec2 px = uPx * uRect.zw; // metres per texel
    vec2 st = max(px, vec2(135.)), o = st / uRect.zw; // slopes over 270 m, the same in both decks
    vec2 gr = vec2(hgt(vUv + vec2(o.x, 0.)) - hgt(vUv - vec2(o.x, 0.)), hgt(vUv + vec2(0., o.y)) - hgt(vUv - vec2(0., o.y))) / (2. * st) * uRel;
    vec3 nrm = normalize(vec3(-gr.x, 1., -gr.y));
    float el = max(uS.y, .06), lam = clamp(dot(nrm, uS) / max(uS.y, .12), 0., 2.4);
    vec2 dir = uS.xz / max(length(uS.xz), 1e-3); float tn = el / max(length(uS.xz), .05), len = 110.;
    for (int k = 0; k < 8; k++) { sh = max(sh, (hgt(vUv + dir * len / uRect.zw) - h) * uRel - tn * len); len *= 1.55; }
    float lit = mix(1., lam, .7) * exp(-max(sh, 0.) / 55.);
    gl_FragColor = vec4(d.r, d.g, clamp(lit, 0., 2.5), d.a);
  }`;

const HAZE = `
  float hazePath(float y, float dy, float t){ // metres of the haze of the lowest 1500 m on the first t metres of a ray
    float H = 1500. * uEX, y1 = max(y + dy * t, 0.); y = max(y, 0.);
    return max(abs(dy) > .002 ? (exp(-y1 / H) - exp(-y / H)) / -dy * H : t * exp(-y / H), 0.);
  }
`;
/// For the last pass of fog2.js, at full resolution: the land and sea at the end of a ray (tS metres away) sink into the haze, and the edge of the terrain with them. uSkyC: centre x, z of the data, 1 = on, exaggeration
export const LAND_HAZE = `
  uniform mat4 uInvProj; uniform mat3 uCamRot; uniform vec3 uCam, uHaze, uHazeLo; uniform vec4 uSkyC;` + HAZE.replaceAll('uEX', 'uSkyC.w') + `
  vec3 landHaze(vec3 land, vec2 uv, float vz, float k){
    vec4 v = uInvProj * vec4(uv * 2. - 1., 1., 1.); vec3 dv = normalize(v.xyz / v.w), rd = normalize(uCamRot * dv); float tS = vz / -dv.z;
    float a = 1. - exp(-hazePath(uCam.y, rd.y, tS) / 52000.);
    a = max(a, smoothstep(50000., 61000., length(uCam.xz + rd.xz * tS - uSkyC.xy)));
    return mix(land, mix(uHaze, uHazeLo, smoothstep(0., .35, -rd.y)), a * k); // the colour of the sky dome there
  }`;

/* the city's 3D fog as data only: R = share of full fog in the voxel, from the 25 m levels of the simulation's files. Layer v of the volume = height v * uVH (scene units) */
export const CITY_A = `precision highp float; varying vec2 vUv; uniform sampler2D uTex3; uniform float uDz, uNz, uLayer, uD, uVH, uEX; uniform vec2 uAt, uT3;
  float lay3(float k, vec2 q){ float c = mod(k, uAt.x), r = floor(k / uAt.x); vec2 tp = clamp(q * uT3, vec2(.5), uT3 - .5); return texture2D(uTex3, (vec2(c * uT3.x, r * uT3.y) + tp) / (uAt * uT3)).r; }
  void main(){ float f = clamp((uLayer + .5) / uD * uVH / uEX / uDz - .5, 0., uNz - 1.), k0 = floor(f), k1 = min(k0 + 1., uNz - 1.);
    gl_FragColor = vec4(mix(lay3(k0, vUv), lay3(k1, vUv), f - k0), 0., 0., 1.); }`;
/* and with it G = 1 / (1 + GAMMA tau above), B = 1 / (1 + GAMMA tau of the whole column) */
export const CITY_B = `precision highp float; precision highp sampler3D; varying vec2 vUv; uniform sampler3D uA; uniform float uLayer, uD, uVH, uSig;
  void main(){ float v = (uLayer + .5) / uD, up = 0., all_ = 0.;
    for (int k = 0; k < 24; k++) { float z = (float(k) + .5) / 24., s = texture(uA, vec3(vUv, z)).r; all_ += s; up += s * clamp((z - v) * 24. + .5, 0., 1.); }
    float K = uVH * uSig / 24. * ${GAMMA.toFixed(3)};
    gl_FragColor = vec4(texture(uA, vec3(vUv, v)).r, 1. / (1. + up * K), 1. / (1. + all_ * K), 1.); }`;

/* the ray march. commonU, rayHead and rayTail are fog2.js's: the same camera, depth, jitter and 1-in-16 set-up */
export const skyShader = (commonU, rayHead, rayTail, maxDist) => commonU + `
  uniform sampler3D uVolA, uVolB; uniform sampler2D uDeckW, uDeckN, uHiT, uWind;
  uniform vec4 uDeckRW, uDeckRN; uniform float uVHa, uVHb, uMixT, uSig, uTau, uBaseM, uTopM, uCityOn, uFlowOn, uFlowT, uWindScale, uShadow, uPix, uHiOn, uGlowC, uDens3, uTcS; uniform vec2 uNoff; uniform vec3 uHaze, uHazeLo; float phS = 0., phM = 0., day_ = 0.;
#ifdef MRT
  layout(location = 1) out highp vec4 pc_depth;
#endif
  float n3(vec3 q, float t){ // billows of 140 to 30 m: two copies of the noise at odd sizes and angles, so neither its tile nor a beat of the two shows; blurred to the size of a pixel
    float l = log2(max(t * uPix / 18., 1e-3)); vec3 a = vec3(q.x * .8 - q.z * .6, q.y, q.x * .6 + q.z * .8) / 1130., b = vec3(q.x * .28 + q.z * .96, q.y * 1.13, q.z * .28 - q.x * .96) / 787.;
    return textureLod(uNoise, a, max(l, 0.)).g + textureLod(uNoise, b + .37, max(l + .5, 0.)).g - 1.;
  }
  float nFine(vec3 q, vec2 qg){ // 30 to 7 m, near the camera; over the city it runs with the wind simulation's flow
    if (uFlowOn < .5 || uOct < 3) return texture(uNoise, (q - vec3(uNoff.x, 0., uNoff.y)) / 230.).g - .5;
    vec2 wv = (texture(uWind, qg).rg * 255. - 128.) * uWindScale; vec3 vel = vec3(wv.x, 0., -wv.y);
    float x = uFlowT / 120., f0 = fract(x), f1 = fract(x + .5), w0 = 1. - abs(2. * f0 - 1.), w1 = 1. - w0;
    float a = texture(uNoise, (q - vel * f0 * 120.) / 230. + fract(vec3(.7548776, .5698403, .4142136) * floor(x))).g, b = texture(uNoise, (q - vel * f1 * 120.) / 230. + fract(vec3(.7548776, .5698403, .4142136) * (floor(x + .5) + 37.))).g;
    return (w0 * (a - .5) + w1 * (b - .5)) * inversesqrt(w0 * w0 + w1 * w1);
  }
  vec4 deckAt(vec2 xz, float t){
    vec2 n = (xz - uDeckRN.xy) / uDeckRN.zw, m = min(n, 1. - n); float k = smoothstep(.01, .16, min(m.x, m.y)), l = log2(max(t * uPix, 1.)); // l: metres per pixel
    vec4 w = vec4(0.); if (k < 1.) { vec2 u = (xz - uDeckRW.xy) / uDeckRW.zw; if (all(greaterThan(u, vec2(0.))) && all(lessThan(u, vec2(1.)))) w = textureLod(uDeckW, u, max(l - log2(uDeckRW.z / float(textureSize(uDeckW, 0).x)), 0.)); }
    return k > 0. ? mix(w, textureLod(uDeckN, n, max(l - log2(uDeckRN.z / float(textureSize(uDeckN, 0).x)), 0.)), k) : w;
  }
  vec3 lightIn(float ta, float tot, float lit, float up, float city){ // two-stream: light sent back up by the cloud below, and what comes through from above; up = 1 looking up, 0 looking down
    float q = 1. / (1. + ${GAMMA.toFixed(3)} * tot), U = ${GAMMA.toFixed(3)} * max(tot - ta, 0.) * q, D = q * (.25 + .75 * up), nearTop = exp(-ta * .16);
    float rel = mix(1., .3 + .7 * lit, nearTop), mu = max(uSun.y, 0.), dir = exp(-ta * .32 / max(mu, .12));
    vec3 L = uSunCol * uSunI * sqrt(mu + .04) * ((U * 2.25 + D * 1.) * rel + .13 * dir * phS * lit);
    L += uMoonCol * ((U * 1.6 + D) * rel + .1 * phM) * max(uMoon.y, 0.);
    vec3 am = mix(uAmb, vec3(dot(uAmb, vec3(.2126, .7152, .0722))), .35 + .45 * day_); // by day the light of the sky has been through a lot of cloud: nearly white
    L += am * (U * 1.05 + D * .85 + .12) * mix(1., .72 + .28 * lit, nearTop) * mix(1., .36, day_);
    return L + vec3(1., .56, .24) * uCity * uGlowC * city / (1. + .22 * max(tot - ta, 0.));
  }
` + HAZE + `  void main(){
#ifdef MRT
    pc_depth = vec4(1., 0., 0., 1.);
#endif
` + rayHead + `
    if (tScene < 1e8 && tScene > 7000. && rd.y < -.02) { // the streets are drawn in front of the ground by up to 1.26 % of the distance (city/streets.js). From far that is more than the depth of the fog: go on to the ground, or they show through it
      vec3 ps = ro + rd * tScene; vec2 qs = (ps.xz - uGo) / uGs;
      if (all(greaterThan(qs, vec2(0.))) && all(lessThan(qs, vec2(1.)))) tScene += clamp((ps.y - texture2D(uHt, qs).r * uHtMax) / -rd.y, 0., .0126 * tScene * smoothstep(7000., 14000., tScene));
    }
    float t0 = 1., t1 = 0.; // the slab of the low cloud; the high layer is drawn even where the ray misses it
    if (abs(rd.y) < 1e-4) { if (ro.y >= 0. && ro.y <= uYmax) { t0 = 0.; t1 = 1e9; } }
    else { float a = (0. - ro.y) / rd.y, b = (uYmax - ro.y) / rd.y; t0 = max(min(a, b), 0.); t1 = max(a, b); }
    t1 = min(min(t1, tScene), t0 + ${maxDist});
    bool low = t1 > t0;
` + rayTail + `
    day_ = smoothstep(-.05, .15, uSun.y); phS = min(hg(cs, .6) * 6.3, 4.); phM = min(hg(cm, .55) * 6.3, 4.);
    // the high layer: one sheet at one height
    float tH = 1e9, aH = 0.; vec3 LH = vec3(0.);
    if (uHiOn > .5 && abs(rd.y) > .004) {
      vec2 all_ = textureLod(uHiT, vec2(.5), 9.).gb; // one height for the whole map, the mean of what there is: a height that changes from place to place folds over at flat angles
      float h = all_.x / max(all_.y, 1e-5) * 15000.; tH = (h * uEX - ro.y) / rd.y;
      vec2 u = (ro.xz + rd.xz * tH - uDeckRW.xy) / uDeckRW.zw;
      vec4 s = textureLod(uHiT, clamp(u, 0., 1.), clamp(log2(tH * uPix / abs(rd.y) / (uDeckRW.z / 512.)), 0., 5.));
      if (all(greaterThan(u, vec2(0.))) && all(lessThan(u, vec2(1.))) && tH < tScene && tH > 0. && all_.y > 1e-5) {
        float o = s.r / mix(1., max(abs(rd.y), .25), .6); aH = (1. - exp(-o * 1.6)) * smoothstep(0., 900., abs(h - ro.y / uEX)); // the eye passing through the layer
        float mu = max(uSun.y, 0.); LH = uSunCol * uSunI * sqrt(mu + .04) * (.8 + .3 * phS) + mix(uAmb, vec3(dot(uAmb, vec3(.2126, .7152, .0722))), .7 * day_) * mix(.75, .4, day_) + uMoonCol * (.5 + .3 * phM) * max(uMoon.y, 0.);
        LH = mix(LH, uHaze, 1. - exp(-hazePath(ro.y, rd.y, tH) / 60000.));
      } else tH = 1e9;
    }
    vec3 hz = mix(uHaze, uHazeLo, smoothstep(0., .35, -rd.y)); // as the sky dome under the horizon
    float WD = 0.; bool hiDone = aH <= 0.; 
    int steps = int(ceil(N * mix(1., .6, smoothstep(9000., 18000., t0) * (1. - smoothstep(1500., 6000., t1 - t0))))); N = float(steps); // from far above the crossing is short and its detail smaller than a pixel
    if (low) for (int i = 0; i < 48; i++) {
      if (i >= steps) break;
      float u0 = (float(i) + jit) / N, u1 = (float(i) + 1. + jit) / N;
      float ta = t0 + (t1 - t0) * u0 * u0, tb = t0 + (t1 - t0) * u1 * u1, dt = tb - ta, t = .5 * (ta + tb);
      if (!hiDone && t > tH) { C += T * aH * LH; T *= 1. - aH; hiDone = true; }
      vec3 p = ro + rd * t; float z = p.y / uEX;
      vec4 dk = deckAt(p.xz, t); if ((dk.r < .002 && dk.g < .002) || z > dk.a + 100.) continue; // no cloud in this column, or above its top
      vec2 g = (p.xz - uGo) / uGs, em = min(p.xz - uGo, uGo + uGs - p.xz);
      float wc = uCityOn * smoothstep(0., ${CITY_BLEND_M.toFixed(1)}, min(em.x, em.y)) * (1. - smoothstep(${(CITY_TOP_M - 40).toFixed(1)}, ${CITY_TOP_M.toFixed(1)}, z)); // above the grid of the simulation the wide field goes on
      vec3 q = vec3(p.x - uNoff.x, z * 1.6, p.z - uNoff.y);
      float fd = 1. - smoothstep(70., 130., t * uPix), nz = uDetail * fd > 0. ? n3(q, t) * uDetail * fd : 0.; // billows smaller than a pixel are not looked up
      if (nz != 0. && dt < 220. && t < 5000.) nz += .7 * nFine(vec3(p.x, z * 2., p.z), clamp(g, 0., 1.)) * uDetail * (1. - smoothstep(60., 220., dt)) * (1. - smoothstep(2500., 5000., t));
      float d = 0., tAb = 0., tot = 0.;
      if (wc < 1.) { // the wide field: a column of water spread from the base to the top, denser towards the top as in a real stratus
        float zt = dk.a + nz * 55., hh = (z - uBaseM) / max(zt - uBaseM, 40.), ed = clamp(1. + nz * 1.1, .1, 2.);
        tot = dk.r * uTau; float in_ = smoothstep(0., .1, hh + (uBaseM < 30. ? .1 : 0.)) * (1. - smoothstep(.86, 1.02, hh)), hc = clamp(hh, 0., 1.);
        d = tot / max(zt - uBaseM, 40.) * 1.56 * sqrt(hc + .02) * in_ * ed; tAb = tot * (1. - pow(hc, 1.5));
      }
      if (wc > 0.) { // the city: the wind simulation says where the fog is, the deck how it billows
        vec3 v = vec3(0., 1., 1.); float va = p.y / uVHa, vb = p.y / uVHb;
        vec3 sA = va <= 1. ? texture(uVolA, vec3(g, va)).rgb : vec3(0., 1., 1.), sB = uMixT > .001 ? (vb <= 1. ? texture(uVolB, vec3(g, vb)).rgb : vec3(0., 1., 1.)) : sA;
        v = mix(sA, sB, uMixT);
        float zt = dk.a + 40. + nz * 55., ed = clamp(1. + nz * 1.1, .1, 2.);
        float df = v.r * uSig * uEX * dk.g * ed * clamp((uTopM - uBaseM) / max(dk.a + 15. - uBaseM, 60.), .8, 3.), dc = df * (1. - smoothstep(-70., 20., z - zt)), /* thin fog has a lower top, and the same water below it, as in the wide field */ tc = uTcS * dk.g * (1. / max(v.b, .02) - 1.) / ${GAMMA.toFixed(3)}, tu = uTcS * dk.g * (1. / max(v.g, .02) - 1.) / ${GAMMA.toFixed(3)};
        d = mix(d, dc, wc); tot = mix(tot, tc, wc); tAb = mix(tAb, mix(min(tu, df * max(zt - 25. - z, 0.)), tu, smoothstep(40., 160., zt - z)), wc); // the bumps take water off the top: near it, what is above is counted from there
      }
      d *= uDens3; if (d < 1e-6) continue;
      float a = 1. - exp(-d / uEX * dt);
      vec3 L = lightIn(tAb * uDens3, tot * uDens3, mix(1., dk.b, uShadow), .5 + .5 * rd.y, wc);
      L = mix(L, hz, 1. - exp(-hazePath(ro.y, rd.y, t) / 70000.));
      C += T * a * L; WD += T * a * t; T *= 1. - a;
      if (T < .015) break;
    }
    if (!hiDone) { C += T * aH * LH; T *= 1. - aH; }
    gl_FragColor = vec4(C, 1. - T);
#ifdef MRT
    { float fa = 1. - T, td = WD > 0. && fa > .02 ? clamp(WD / fa / ${maxDist}, 0., .9) : 1., sc = td * 255.; pc_depth = vec4(floor(sc) / 255., fract(sc), 0., 1.); }
#endif
  }`;

/* @sec: controller ------------------------------------------------------------- */
/// ortho, quad: fog2.js's full-screen pass helpers. getOrigin() -> { x0, y0 } (UTM of the scene's origin).
export function createSkyDeck({ THREE, EX, isTouch, quad, ortho, getOrigin }) {
  const st = { src: null, sky: null, fetching: false, poll: null, bad: false, tex: new Map(), pending: new Set(), failed: new Set(), sig: '', cur: null, off: [0, 0], stamp: 0 };
  const V4 = () => new THREE.Vector4(), V2 = () => new THREE.Vector2();
  const sizeW = isTouch ? 640 : 1024, sizeN = isTouch ? 640 : 1280;
  const UU = { uSrc: { value: null }, uN: { value: 288 } };
  const DU = { uA: { value: null }, uB: { value: null }, uWind: { value: null }, uRect: { value: V4() }, uSky: { value: V4() }, uCity: { value: V4() }, uMix: { value: 0 }, uSynth: { value: 1 }, uGapS: { value: 0 }, uN: { value: 288 }, uBaseM: { value: 0 }, uTopM: { value: 300 },
    uWindOn: { value: 0 }, uWindScale: { value: .1 }, uFine: { value: 0 }, uHiPass: { value: 0 }, uDrift: { value: V2() }, uDriftHi: { value: V2() }, uVelA: { value: V2() }, uVelB: { value: V2() } };
  const SU = { uD: { value: null }, uRect: DU.uRect, uPx: { value: V2() }, uS: { value: new THREE.Vector3(0, 1, 0) }, uBaseM: DU.uBaseM, uRel: { value: 1.15 } };
  const unpackS = quad(UNPACK, UU), deckS = quad(DECK, DU), shadeS = quad(SHADE, SU);
  /// uniforms the ray march adds (fog2.js merges them into its own)
  const U = { uDeckW: { value: null }, uDeckN: { value: null }, uHiT: { value: null }, uDeckRW: { value: V4() }, uDeckRN: { value: V4() }, uSig: { value: .06 }, uTau: { value: 22 }, uBaseM: DU.uBaseM, uTopM: DU.uTopM, uCityOn: { value: 1 },
    uPix: { value: .001 }, uHiOn: { value: 0 }, uNoff: DU.uDrift, uHaze: { value: new THREE.Vector3(.5, .55, .6) }, uHazeLo: { value: new THREE.Vector3(.35, .4, .45) }, uGlowC: { value: .05 }, uDens3: { value: 1 }, uTcS: { value: 1 } };
  const SIG_BAKE = 22 / 300 / EX; // the extinction the city volumes are integrated with (CITY_B); uTcS brings it to the shown hour's
  let rt = null;
  const opt = (type) => ({ depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, type, format: THREE.RGBAFormat, wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping, generateMipmaps: false });
  function ensureRT(renderer) {
    if (rt) return;
    const half = renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float'); if (!half) { st.bad = true; return; }
    const mk = (n, mip) => new THREE.WebGLRenderTarget(n, n, { ...opt(THREE.HalfFloatType), ...(mip ? { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter } : {}) });
    rt = { tw: mk(sizeW), tn: mk(sizeN), w: mk(sizeW, 1), n: mk(sizeN, 1), hi: new THREE.WebGLRenderTarget(512, 512, { ...opt(THREE.HalfFloatType), generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }) };
    U.uDeckW.value = rt.w.texture; U.uDeckN.value = rt.n.texture; U.uHiT.value = rt.hi.texture;
  }
  async function fetchIndex() {
    if (!st.src || st.fetching) return; st.fetching = true; const src = st.src;
    try {
      const r = await fetch(src.url, { cache: 'no-store' }); if (!r.ok) throw new Error('http ' + r.status);
      const p = parseSky(await r.json()); if (src !== st.src) return;
      if (!p) { if (!st.sky) st.bad = true; return; }
      if (st.sky && !(p.generated > st.sky.generated)) return;
      const now = st.ms; // a newer run: keep the noise where it is
      if (st.sky && now) { const o = drift(skyBracket(st.sky.frames, now), now), n = drift(skyBracket(p.frames, now), now); st.off = [st.off[0] + o[0] - n[0], st.off[1] + o[1] - n[1]]; }
      st.sky = p; st.bad = false; st.failed.clear(); st.sig = '';
    } catch (e) { if (!st.sky) st.bad = true; } finally { st.fetching = false; }
  }
  function load(f) {
    if (st.tex.has(f.file) || st.pending.has(f.file) || st.failed.has(f.file)) return;
    st.pending.add(f.file); const src = st.src;
    fetch(src.url.replace(/[^/]*$/, '') + f.file).then((r) => { if (!r.ok) throw new Error('http ' + r.status); return r.blob(); })
      .then((b) => createImageBitmap(b, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }).catch(() => createImageBitmap(b)))
      .then((bmp) => { st.pending.delete(f.file); if (src !== st.src) { bmp.close(); return; } st.tex.set(f.file, { bmp, rt: null, used: 0 }); if (st.onload) st.onload(); })
      .catch(() => { st.pending.delete(f.file); st.failed.add(f.file); });
  }
  function frameTex(renderer, f) { // the unpacked frame, or null while it loads
    const e = st.tex.get(f.file); if (!e) { load(f); return null; }
    e.used = ++st.stamp;
    if (!e.rt) {
      const t = new THREE.Texture(e.bmp); t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.needsUpdate = true;
      e.rt = new THREE.WebGLRenderTarget(st.sky.n, st.sky.n, opt(THREE.UnsignedByteType)); UU.uSrc.value = t; UU.uN.value = st.sky.n;
      renderer.setRenderTarget(e.rt); renderer.render(unpackS, ortho); t.dispose(); e.bmp.close(); e.bmp = null;
      const old = [...st.tex.entries()].filter(([, v]) => v.rt).sort((a, b) => b[1].used - a[1].used).slice(8); for (const [k, v] of old) { v.rt.dispose(); st.tex.delete(k); }
    }
    return e.rt.texture;
  }
  /* the deck for the shown moment. ctx: { ms, sunDir, moonDir, wind: { tex, scale } | null, city: { x, z, w, h } | null }. -> a signature of what is drawn, or null when there is nothing yet */
  function prep(renderer, ctx) {
    if (!st.sky || st.bad) return null;
    ensureRT(renderer); if (!rt) return null;
    const S = st.sky, br = skyBracket(S.frames, ctx.ms), A = frameTex(renderer, br.a), B = br.a === br.b ? A : frameTex(renderer, br.b), nx = S.frames[Math.min(S.frames.length - 1, br.i + 2)]; load(nx);
    if (!A || !B) return st.sig || null; // still loading: what is up stays up
    st.ms = ctx.ms;
    const day = ctx.sunDir[1] > -.02, s = day ? ctx.sunDir : ctx.moonDir, o = getOrigin(), c = ctx.city, sg = s.map((v) => v.toFixed(2)).join();
    const sig = [br.a.file, br.b.file, Math.round(ctx.ms / 5000), sg, ctx.wind ? ctx.wind.key : '', c ? c.x : '', S.generated].join('|');
    if (sig === st.sig) return sig;
    const m = br.mix, [dx, dz] = drift(br, ctx.ms), gap = (br.b.ms - br.a.ms) / 1000, dtA = (ctx.ms - br.a.ms) / 1000, near = gap <= 660 ? 1 : 0; // frames an hour apart fade; 5-minute ones move
    DU.uA.value = A; DU.uB.value = B; DU.uMix.value = m; DU.uN.value = S.n; DU.uSynth.value = Math.max(near ? 0 : Math.min(1, 4 * m * (1 - m)), br.a.synth + (br.b.synth - br.a.synth) * m);
    DU.uSky.value.set(S.x0 - o.x0, -(S.y0 - o.y0), S.n * S.cell, S.n * S.cell);
    DU.uDrift.value.set(dx + st.off[0], dz + st.off[1]); DU.uDriftHi.value.set(br.a.windHi[0], br.a.windHi[1]).multiplyScalar((ctx.ms - S.frames[0].ms) / 1000);
    DU.uVelA.value.set(br.a.wind[0], br.a.wind[1]).multiplyScalar(dtA * near); DU.uVelB.value.set(br.b.wind[0], br.b.wind[1]).multiplyScalar((gap - dtA) * near);
    DU.uBaseM.value = br.a.base + (br.b.base - br.a.base) * m; DU.uTopM.value = Math.max(br.a.top + (br.b.top - br.a.top) * m, DU.uBaseM.value + 120);
    DU.uWindOn.value = ctx.wind && c ? 1 : 0; if (ctx.wind) { DU.uWind.value = ctx.wind.tex; DU.uWindScale.value = ctx.wind.scale; }
    if (c) DU.uCity.value.set(c.x, c.z, c.w, c.h);
    SU.uS.value.set(...s).normalize();
    const cx = c ? c.x + c.w / 2 : DU.uSky.value.x + S.n * S.cell / 2, cz = c ? c.z + c.h / 2 : DU.uSky.value.y + S.n * S.cell / 2, NW = 26000;
    const pass = (tmp, dst, x, z, w, n, fine) => {
      DU.uRect.value.set(x, z, w, w); DU.uFine.value = fine; DU.uHiPass.value = 0; renderer.setRenderTarget(tmp); renderer.render(deckS, ortho);
      SU.uD.value = tmp.texture; SU.uPx.value.set(1 / n, 1 / n); renderer.setRenderTarget(dst); renderer.render(shadeS, ortho);
    };
    const W = S.n * S.cell; pass(rt.tw, rt.w, DU.uSky.value.x, DU.uSky.value.y, W, sizeW, 0); U.uDeckRW.value.copy(DU.uRect.value);
    pass(rt.tn, rt.n, cx - NW / 2, cz - NW / 2, NW, sizeN, 1); U.uDeckRN.value.copy(DU.uRect.value);
    DU.uRect.value.copy(U.uDeckRW.value); DU.uHiPass.value = 1; renderer.setRenderTarget(rt.hi); renderer.render(deckS, ortho); U.uHiOn.value = 1;
    U.uTau.value = S.tauFull; U.uSig.value = S.tauFull / Math.max(DU.uTopM.value - DU.uBaseM.value, 120) / EX; U.uTcS.value = U.uSig.value / SIG_BAKE;
    st.cur = br; st.sig = sig;
    return sig;
  }
  return {
    uniforms: U, prep, SIG_BAKE,
    /// { url } of sky/index.json or null
    setSource(src, onload) {
      if (st.poll) { clearInterval(st.poll); st.poll = null; }
      for (const e of st.tex.values()) { if (e.rt) e.rt.dispose(); if (e.bmp) e.bmp.close(); } st.tex.clear(); st.pending.clear(); st.failed.clear();
      st.src = src; st.sky = null; st.bad = false; st.sig = ''; st.off = [0, 0]; st.onload = onload || null; st.cur = null;
      if (src) { fetchIndex(); st.poll = setInterval(fetchIndex, 300000); }
    },
    get on() { return !!(st.src && st.sky && !st.bad); },
    get waiting() { return !!(st.src && !st.sky && !st.bad) || st.pending.size > 0; },
    get maxTopM() { return DU.uBaseM.value + Math.max(DU.uTopM.value - DU.uBaseM.value, 60) * 1.34 + 90; },
    get frame() { return st.cur; },
  };
}
