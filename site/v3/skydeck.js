/* The one sky (beta): the wide clouds and the city's fog as one body of cloud, drawn by one ray march (fog2.js uses this when the build has a sky/ folder,
   microclimate/live/skyfield.py). Two pieces:
   - createSkyDeck: loads sky/index.json and the frames around the shown time, and bakes the "deck": two flat textures of the whole low cloud at the shown moment,
     138 km across and, finer, 26 km around the city. R = cloud water of the column (1 = full coastal fog, optical depth tau_full), G = how much the city's own fog is thinned or
     thickened here, B = how much sun the cloud top here gets (its bumps shade each other), A = height of the top. Everything smaller than the satellite can see comes from hashed noise that
     has no period, and it moves with the wind the data gives. The city's 3D fog (from the wind simulation) is multiplied by the same field, so the pattern runs through the border.
   - SKY_FS: the ray march through both. Brightness follows from the optical depth (two-stream), so a cloud is as bright as the satellite measured it.
   Pure parts (tests_js/test_skydeck.mjs): parseSky, skyBracket, drift. */

const DECK_FADE_M = [56000, 68000];       // the field ends softly before the edge of the data (it is 138 km wide)
const DECK_FADE_SOFT_M = [42000, 68000];  // the same for the column march: far cloud thins out into the haze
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
  }
  float puffs(vec2 p, uint s){ // a heap of round domes of different sizes, 0 in the creases to 1 on the crowns: what makes a cloud look soft is that it bulges out and only creases inwards
    vec2 i = floor(p), f = p - i; float a = 0.; // (2 x 2 cells would do for less scattered domes, but then their grid shows)
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 o = vec2(float(x), float(y)), r = h2(i + o, s), d = o + .15 + .7 * r - f; float k = max(1. - dot(d, d) / (.62 + .5 * fract(r.x * 7.3 + r.y * 3.7)), 0.); a += k * k * k * k; }
    return sqrt(sqrt(min(a, 1.)));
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
const VEIL_FROM_M = [3000, 5000]; // the high layer is a veil of ice from about this height, below it an ordinary deck (m)
const DECK = `precision highp float; precision highp int; varying vec2 vUv;
  uniform sampler2D uA, uB, uWind; uniform vec4 uRect, uSky, uCity; uniform float uMix, uSynth, uGapS, uN, uBaseM, uTopM, uWindOn, uWindScale, uFine, uHiPass, uVeilB; uniform vec2 uDrift, uDriftHi, uVelA, uVelB;` + NOISE + `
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
#ifdef PUFFS
    float fade = uHiPass > .5 ? 1. : 1. - smoothstep(${DECK_FADE_SOFT_M[0].toFixed(1)}, ${DECK_FADE_SOFT_M[1].toFixed(1)}, length(xz - uSky.xy - .5 * uSky.zw)); // the high layer goes on past the data as its mirror image (skyShader)
#else
    float fade = 1. - smoothstep(${DECK_FADE_M[0].toFixed(1)}, ${DECK_FADE_M[1].toFixed(1)}, length(xz - uSky.xy - .5 * uSky.zw));
#endif
    if (uHiPass > .5) { // high cloud: opacity broken up by streaks along its wind, and its height
      vec2 q = xz - uDriftHi; float n = gn(q / vec2(5200., 2600.), 91u) + .6 * gn(q / vec2(2300., 1200.), 92u) + .4 * gn(q / vec2(900., 520.), 93u);
      n *= 1. - uVeilB * smoothstep(${VEIL_FROM_M[0]}., ${VEIL_FROM_M[1]}., mix(a.b, b.b, uMix) * 15000.); // the veil gets its streaks where it is drawn, finer than this map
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
#ifdef PUFFS
    // four sizes of domes, small ones riding on big ones. Each keeps the mean water of the column (the satellite's), and only the big ones grow stronger where the cloud is thin: no grain there.
    // They ride with the wind; the bending of the flow round the hills moves them only a little, it would pull them into streaks
    vec2 qp = mix(xz - uDrift, q, .18), wp = qp + 620. * vec2(gn(qp / 4700., 11u), gn(qp / 4700., 12u)) + 150. * vec2(gn(qp / 900., 13u), gn(qp / 900., 14u)) + 20. * vec2(gn(qp / 170., 15u), gn(qp / 170., 16u)); float thin = 1. - smoothstep(.05, .7, e);
    float p0 = puffs(wp / vec2(2100., 1700.), 20u), p1 = puffs(wp / vec2(820., 740.), 21u), p2 = uFine > .2 ? puffs(wp / 340., 22u) : .81, p3 = uFine > .5 ? puffs(wp / 150., 23u) : .81, p4 = uFine > .5 ? puffs(wp / 78., 24u) : .81;
    float lump = clamp(.75 + 1.1 * gn(wp / 3300., 24u) + .7 * gn(wp / 1500., 25u), .4, 1.6); // some parts bulge, others lie flat: no even carpet of bumps
    p1 = .81 + (p1 - .81) * lump; p2 = .81 + (p2 - .81) * lump; p3 = .81 + (p3 - .81) * mix(1., lump, .5);
    float heap = p0 * .16 + p1 * .28 + p2 * .26 + p3 * .18 + p4 * .12, s = mix(1.8, .55, 1. - thin), m0 = exp(s * (big * (.25 + .75 * uSynth) + (.6 * gn(wp / 1050., 4u) + .15 * gn(wp / 410., 5u)) * thin) - (.022 + .036 * uSynth) * s * s), r0 = heap / .81; // .81: the mean of a dome field
    float m = m0 * mix(mix(1., r0, .55), r0 * r0 * r0, thin), water = e * t * m;
    float left = smoothstep(.0, 1., water / (.012 + .05 * thin)); left = mix(1., left, 1. - smoothstep(.1, .4, e)); float col = water * fade * left; // the last wisps evaporate, softly
    float top = uBaseM + max(uTopM - uBaseM, 60.) * (.3 + .7 * sqrt(clamp(e * t * m0, 0., 2.2))) + (90. * (p0 - .81) + 110. * (p1 - .81) + 70. * (p2 - .81) + 36. * (p3 - .81) + 15. * (p4 - .81)) * (1. - .25 * thin) * smoothstep(0., .25, col);
    gl_FragColor = vec4(clamp(col, 0., 2.5), clamp(t * m * left, 0., 3.), heap, top);
#else
    float cel = cells(w / vec2(1500., 1250.), 6u);
    float fine = uFine > .5 ? .22 * gn(w / 190., 7u) + .11 * gn(w / 92., 8u) : 0.;
    float n0 = big * (.25 + .75 * uSynth) + cel * (.25 + .5 * uSynth) + .66 * gn(w / 870., 4u), n = n0 + .42 * gn(w / 410., 5u) + fine;
    float s = mix(1.5, .62, smoothstep(.05, .7, e)); // a thin layer breaks up into patches, a thick one only undulates
    float m = exp(s * n - .11 * s * s);
    float col = e * t * m * fade;
    float left = max(1. - .035 * (1. - smoothstep(.0, .3, e)) / max(e * t * m, 1e-4), 0.); col *= left; // the last wisps evaporate, over the city as well
    float top = uBaseM + max(uTopM - uBaseM, 60.) * (.3 + .7 * pow(clamp(e * t * exp(s * mix(n0, n, .45) - .11 * s * s), 0., 2.2), .5)); // more water means a deeper layer; the smallest billows stand up less
    gl_FragColor = vec4(clamp(col, 0., 2.5), clamp(t * m * left, 0., 3.), 1., top);
#endif
  }`;

/* second pass: how much sun the top gets here, from the shape of the top around it */
const SHADE = `precision highp float; varying vec2 vUv; uniform sampler2D uD; uniform vec4 uRect; uniform vec2 uPx; uniform vec3 uS; uniform float uBaseM, uRel;
  float hgt(vec2 uv){ vec4 d = texture2D(uD, uv); return uBaseM + (d.a - uBaseM) * smoothstep(0., .12, d.r); }
  void main(){
    vec4 d = texture2D(uD, vUv); float h = hgt(vUv), sh = 0.;
    vec2 px = uPx * uRect.zw; // metres per texel
#ifdef PUFFS
    vec2 st = max(px, vec2(34.)), o = st / uRect.zw;
#else
    vec2 st = max(px, vec2(135.)), o = st / uRect.zw; // slopes over 270 m, the same in both decks
#endif
    vec2 gr = vec2(hgt(vUv + vec2(o.x, 0.)) - hgt(vUv - vec2(o.x, 0.)), hgt(vUv + vec2(0., o.y)) - hgt(vUv - vec2(0., o.y))) / (2. * st) * uRel;
    vec3 nrm = normalize(vec3(-gr.x, 1., -gr.y));
    float el = max(uS.y, .06), lam = clamp(dot(nrm, uS) / max(uS.y, .12), 0., 2.4);
#ifdef PUFFS
    lam = clamp(1. + (lam - 1.) * mix(.55, 1., smoothstep(.1, .5, uS.y)), 0., 1.8); // under a low sun the light of the sky and of the cloud itself fills the shadows
#endif
    vec2 dir = uS.xz / max(length(uS.xz), 1e-3); float tn = el / max(length(uS.xz), .05), len = 110.;
    for (int k = 0; k < 8; k++) { sh = max(sh, (hgt(vUv + dir * len / uRect.zw) - h) * uRel - tn * len); len *= 1.55; }
#ifdef PUFFS
    float lit = mix(1., lam, .55) * exp(-max(sh, 0.) / 70.) * mix(.42, 1.07, smoothstep(.45, .95, d.b)); // creases see less of the sky
#else
    float lit = mix(1., lam, .7) * exp(-max(sh, 0.) / 55.);
#endif
    gl_FragColor = vec4(d.r, d.g, clamp(lit, 0., 2.5), d.a);
  }`;

const HAZE = `
  uniform float uAirK; // how much hazier the air is than on the clearest day (1), from the weather near the street (fog2.js setAir)
  uniform vec4 uAirC; // its color at night, and how much of it
  vec3 airC(vec3 c){ return mix(c, uAirC.rgb, uAirC.a); }
  float hazePath(float y, float dy, float t){ // metres of the haze of the lowest 1500 m on the first t metres of a ray
    float H = 1500. * uEX, y1 = max(y + dy * t, 0.); y = max(y, 0.);
    return max(abs(dy) > .002 ? (exp(-y1 / H) - exp(-y / H)) / -dy * H : t * exp(-y / H), 0.);
  }
`;
/// For the last pass of fog2.js, at full resolution: the land and sea at the end of a ray (tS metres away) sink into the haze, and the edge of the terrain with them. uSkyC: centre x, z of the data, 1 = on, exaggeration
export const LAND_HAZE = `
  uniform mat4 uInvProj; uniform mat3 uCamRot; uniform vec3 uCam, uHaze, uHazeLo; uniform vec4 uSkyC;` + HAZE.replaceAll('uEX', 'uSkyC.w') + `
  /// land: 1 = land or sea vz away, 0 = open sky, where only the haze of the night shows (by day it has the sky's own color)
  vec3 landHaze(vec3 c, vec2 uv, float vz, float land, float k){
    vec4 v = uInvProj * vec4(uv * 2. - 1., 1., 1.); vec3 dv = normalize(v.xyz / v.w), rd = normalize(uCamRot * dv); float tS = mix(1e5, vz / -dv.z, land);
    float a = 1. - exp(-hazePath(uCam.y, rd.y, tS) * uAirK / 52000.);
    a = mix(a * uAirC.a, max(a, smoothstep(50000., 61000., length(uCam.xz + rd.xz * tS - uSkyC.xy))), land);
    return mix(c, airC(mix(uHaze, uHazeLo, smoothstep(0., .35, -rd.y))), a * k); // the colour of the sky dome there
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

/* The first march: a fixed number of steps from a start that differs from pixel to pixel, with noise in the density. */
const MARCH = `    int steps = int(ceil(N * mix(1., .6, smoothstep(9000., 18000., t0) * (1. - smoothstep(1500., 6000., t1 - t0))))); N = float(steps); // from far above the crossing is short and its detail smaller than a pixel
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
      L = mix(L, hz, 1. - exp(-hazePath(ro.y, rd.y, t) * uAirK / 70000.));
      C += T * a * L; WD += T * a * t; T *= 1. - a;
      if (T < .015) break;
    }
`;
/* The second (beta): "column march". The water of a column is known (the deck), and so is how it is spread over its height, so the water on a piece of a ray is the
   difference of two known sums and not a sample: C(h) = h^3 (4 - 3h) is the share of the column under the height h (0 base .. 1 top). A step can then be as long as the cloud
   stays alike, no pixel needs a random start (that was the grain), and the deck is read blurred to
   the length of the step. (Steps that adapt to the distance from the top were tried: cheaper still, but neighbouring pixels then step differently and edges appear.) */
const SUMC = `
  float under(float h){ h = clamp(h, 0., 1.); return h * h * h * (4. - 3. * h); }
  uniform int uFind; uniform vec3 uKey; // uClose 1: creases near a low camera and the brown of an overcast afternoon put right (setting "close" in fog2.js)
  vec3 sunC(){ return mix(uSunCol, vec3(dot(uSunCol, vec3(.2126, .7152, .0722))), mix(.7 * smoothstep(.12, .42, uSun.y), .8 * smoothstep(.03, .27, uSun.y), uClose)); } // cloud in a high sun is white, only a low sun colours it
  float topAt(vec4 d){ return uBaseM + (d.a - uBaseM) * smoothstep(0., .1, d.r); }
  float puff3(vec3 q, float w){ float l = log2(max(w / 13.7, 1e-3)); vec3 a = vec3(q.x * .8 - q.z * .6, q.y, q.x * .6 + q.z * .8) / 880.; return textureLod(uNoise, a, max(l, 0.)).a; } // domes of 220 to 55 m, near the camera
  float fluff(vec3 q, float t, float w){ float near = 1. - smoothstep(2500., 6000., t); return near > 0. ? (puff3(q, w) - .52 + .5 * (textureLod(uNoise, q.zxy / 410., max(log2(max(w / 6.4, 1e-3)), 0.)).g - .5)) * near * uDetail : 0.; } // t: how far away, w: blurred to so many metres
  uniform float uUnder; // 1: the patches lie at one height and fade toward the horizon, 0: they reach up through the cloud, which far away adds up to long bands
  uniform float uBelly; // how much a cloud's underside is told apart: cells of thicker and thinner cloud, as one sees them from below (0: beta)
  float belly(vec3 q, float w){ // -.5 (thin, bright) to .5 (thick, dark): cells of 1.5 km to 200 m. Two turned scales that never line up, so no pattern repeats in sight
    float l = log2(max(w, 1.)); vec3 a = vec3(q.x * .28 - q.z * .96, q.y * .4, q.x * .96 + q.z * .28) / 5300., b = vec3(q.x * .9 + q.z * .44, q.y * .7, q.z * .9 - q.x * .44) / 1910.;
    a += .02 * (textureLod(uNoise, b.zxy * .6, 1.).rgb - .5);
    return 1.5 * (.62 * textureLod(uNoise, a, max(l - 6.4, 0.)).a + .38 * textureLod(uNoise, b, max(l - 4.9, 0.)).a - .5);
  }
  uniform float uHiDist; // 1: the high cloud counts for how far away the cloud in a pixel is. 0: only the low cloud does, and a trace of it before a high sheet puts the whole sheet near the eye: steady.js then carries the picture along wrongly, in blocks
  uniform float uVeil; uniform vec2 uHiDir; // 1: the high cloud is a veil of ice, drawn out along its wind (0: beta)
  float veil(vec2 q, float w){ // how much of the forecast's thickness is here: patches of 20 to 60 km, bands, and fibres down to 200 m, all long along the wind and slowly bent
    vec2 p = vec2(dot(q, uHiDir), dot(q, vec2(-uHiDir.y, uHiDir.x)));
    vec3 s = textureLod(uNoise, vec3(p / vec2(210000., 130000.), .31), 0.).rgb - .5; p.y += 9000. * s.r + 2600. * s.g; float l = log2(max(w, 1.));
    float a = textureLod(uNoise, vec3(p / vec2(170000., 74000.), .77), max(l - 10.2, 0.)).r - .5, b = textureLod(uNoise, vec3(p / vec2(97000., 19000.), .13), max(l - 8.2, 0.)).b - .5,
      c = textureLod(uNoise, vec3(p.x / 61000. + .1 * p.y / 7100., p.y / 7100., .59), max(l - 6.8, 0.)).g - .5, d = textureLod(uNoise, vec3(p.x / 23000. - .1 * p.y / 2300., p.y / 2300., .91), max(l - 5.2, 0.)).g - .5;
    return exp(2.8 * (.8 * a + .7 * b + (.8 * c + .8 * d) * mix(.25, 1., smoothstep(-.3, .3, a + b + .5 * s.b))));
  }
  float inCity(vec2 q){ vec2 e = min(q - uGo, uGo + uGs - q); return uCityOn * smoothstep(0., ${CITY_BLEND_M.toFixed(1)}, min(e.x, e.y)); }
  float above(vec3 p, float t){ vec4 d = deckAt(p.xz, t); return p.y / uEX - mix(topAt(d), d.a, uClose * step(1e-3, inCity(p.xz))) - 38. * uDetail * (1. - smoothstep(2500., 6000., t)) - 30. * uClose * inCity(p.xz); } // metres over the top of the cloud, with room for the small domes and, over the city, for its soft upper edge: cut that off and the cloud ends like folded paper
`;
const MARCH_SOFT = `
    float bel = rd.y > 0. && uBaseM > 30. ? uBelly * smoothstep(0., .05, rd.y) * (1. - smoothstep(uBaseM - 40., uBaseM + 20., ro.y / uEX)) : 0.; // only from below
    float patches = 0.;
    if (bel > 0. && uUnder > .5) { float tb = max((uBaseM * uEX - ro.y) / rd.y, 0.), w = tb * uPix * 1.5; vec3 b = ro + rd * tb; bel *= smoothstep(.03, .3, rd.y); patches = belly(vec3(b.x - uNoff.x, uBaseM, b.z - uNoff.y), w); }
    float hd = length(rd.xz), ts = t0, len = t1 - t0, s0 = len / N;
    if (low) { // first where the ray meets the top of the cloud: the light is decided there, so the short steps go there
      float ta = t0, tb = t0, ga = above(ro + rd * t0, t0), gb = 1.;
      if (ga > 0.) {
        for (int i = 0; i < 48; i++) { if (i >= uFind || tb >= t1) break; // as far as the top is away, for bumps up to this steep; how the steps fall does not show, only where they end
          tb = min(ta + max(ga * uEX / (abs(min(rd.y, 0.)) + mix(.4, .12, smoothstep(.1, .5, -rd.y)) * hd), max(20., .03 * ta)), t1); gb = above(ro + rd * tb, tb);
          if (gb <= 0.) break; ta = tb; ga = gb; }
        if (gb <= 0.) {
          for (int k = 0; k < 4; k++) { float tm = mix(ta, tb, clamp(ga / max(ga - gb, 1e-3), .15, .85)); float gm = above(ro + rd * tm, tm); if (gm > 0.) { ta = tm; ga = gm; } else { tb = tm; gb = gm; } }
          ta = mix(ta, tb, clamp(ga / max(ga - gb, 1e-3), 0., 1.));
        }
        if (uDown > .5) jit *= smoothstep(.02, .15, -rd.y);
        float lead = min(18. * uEX / (abs(rd.y) + .25 * hd), .5 * t1); ts = max(ta - lead, t0); len = max(t1 - ts, 1.); s0 = max(lead * .8, 1.5 * ta * uPix);
      } else { s0 = 16.; if (uDown > .5) jit = 0.; } // the eye is in the cloud or under it: the steps are long there, and another start changes the brightness of the whole sky
    }
    s0 = min(s0, len / N); float rest = len - s0 * N; // even short steps where the light is decided, then ever longer ones to the end of the ray
    float lvl = rd.y > 0. ? 1. - smoothstep(.02, .08, rd.y) : 1. - smoothstep(.004, .02, -rd.y), fA = mix(.6 * FARM, 3000., lvl), fB = mix(FARM, 17000., lvl); // a thin layer far away at the height of the eye is a hard bar across the sky: at that angle the haze takes it sooner
    if (low) for (int i = 0; i < 40; i++) {
      if (i >= uSteps) break;
      float u0 = float(i) / N, u1 = u0 + 1. / N, t = ts + s0 * float(i) + rest * u0 * u0 * u0 * u0 * u0, te = ts + s0 * float(i + 1) + rest * u1 * u1 * u1 * u1 * u1, dt = te - t;
      float tm = t + (.5 + jit) * dt, foot = max(tm * uPix, hd * dt * .35);
      if (!hiDone && tm > tH) { C += T * aH * LH; WD += uHiDist * T * aH * tH; T *= 1. - aH; hiDone = true; }
      vec3 p = ro + rd * tm; float z = p.y / uEX, dz = abs(rd.y) * dt / uEX;
      vec4 dk = deckAt(p.xz, foot / uPix);
      vec2 g = (p.xz - uGo) / uGs, em = min(p.xz - uGo, uGo + uGs - p.xz);
      vec3 qn = vec3(p.x - uNoff.x, z * 1.3, p.z - uNoff.y); float fw = max(tm * uPix, foot * .5), pn = dk.r > .002 && z < dk.a + 90. && tm < 6000. ? fluff(qn, tm, fw) : 0.;
      float zt = dk.a + pn * 80., wc = uCityOn * smoothstep(0., ${CITY_BLEND_M.toFixed(1)}, min(em.x, em.y)) * (1. - smoothstep(${(CITY_TOP_M - 40).toFixed(1)}, ${CITY_TOP_M.toFixed(1)}, z));
      float tau = 0., tAb = 0., tot = 0., ed = clamp(1. + pn * .8, .2, 2.);
      float H = max(zt - uBaseM, 40.), b0 = uBaseM - (uBaseM < 30. ? .3 * H : 0.), hw = max(dz, 6.) * .5; H = zt - b0;
      if (wc < 1.) { tot = dk.r * uTau; tau = tot * ed * (under((z + hw - b0) / H) - under((z - hw - b0) / H)) * dt * uTauLen / (2. * hw); tAb = tot * (1. - under((z - b0) / H)); }
      if (wc > 0.) { // the city: the wind simulation says where the fog is, the deck how it billows
        float va = p.y / uVHa, vb = p.y / uVHb;
        vec3 sA = va <= 1. ? texture(uVolA, vec3(g, va)).rgb : vec3(0., 1., 1.), sB = uMixT > .001 ? (vb <= 1. ? texture(uVolB, vec3(g, vb)).rgb : vec3(0., 1., 1.)) : sA, v = mix(sA, sB, uMixT);
        float ztc = zt + 40., df = v.r * uSig * uEX * dk.g * ed * clamp((uTopM - uBaseM) / max(dk.a + 15. - uBaseM, 60.), .8, 3.), dc = df * (1. - smoothstep(-75. - hw, 25. + hw, z - ztc));
        float tc = uTcS * dk.g * (1. / max(v.b, .02) - 1.) / ${GAMMA.toFixed(3)}, tu = uTcS * dk.g * (1. / max(v.g, .02) - 1.) / ${GAMMA.toFixed(3)};
        tau = mix(tau, dc * dt * uTauLen, wc); tot = mix(tot, tc, wc); tAb = mix(tAb, mix(min(tu, df * max(ztc - 25. - z, 0.)), tu, smoothstep(40., 160., ztc - z)), wc);
      }
      if (bel > 0. && tau > 1e-5) { // seen from below: less light comes through where a cell is thick. The fog itself only ever gets thinner by it, so it hides no more than was forecast
        float c = exp(bel * 4.5 * (uUnder > .5 ? patches : belly(vec3(p.x - uNoff.x, z, p.z - uNoff.y), max(tm * uPix, .3 * foot)))); tot *= c; tAb *= c; tau *= mix(1., min(c, 1.), .6);
      }
      tau *= uDens3;
      if (tau > 1e-5) {
        float a = (1. - exp(-tau)) * (1. - smoothstep(fA, fB, tm - t0)), relief = 1.; // far cloud seen edge-on is opaque however thin: so its opacity fades, not its water
        if (pn != 0. && T * a > .02) relief = mix(1., clamp(1. + .9 * pn + 1.5 * (pn - fluff(qn + 26. * vec3(uKey.x, uKey.y * 1.3, uKey.z), tm, fw)), .35, 1.7), smoothstep(.02, .06, T * a)); // the small domes shade themselves
        vec3 L = lightIn(tAb * uDens3, tot * uDens3, mix(1., dk.b * relief, uShadow * (.5 + .5 * (1. - exp(-.16 * tot * uDens3)))), .5 + .5 * rd.y, wc);
        L *= pow(1. + dot(L * L, vec3(.26)) * dot(L * L, vec3(.26)), -.25); // bright crowns stay short of pure white
        L = mix(L, hz, 1. - exp(-hazePath(ro.y, rd.y, tm) * uAirK / 45000.));
        C += T * a * L; WD += T * a * tm; T *= 1. - a; if (T < .015) break;
      }
    }
`;

/// The deck over a point: R water, G the city's share, B light, A top (m); blurred to t * uPix metres
export const DECK_AT = `  vec4 deckAt(vec2 xz, float t){
    vec2 n = (xz - uShift - uDeckRN.xy) / uDeckRN.zw, m = min(n, 1. - n); float k = smoothstep(.01, .16, min(m.x, m.y)), l = log2(max(t * uPix, 1.)); // l: metres per pixel
    vec4 w = vec4(0.); if (k < 1.) { vec2 u = (xz - uShiftW - uDeckRW.xy) / uDeckRW.zw; if (all(greaterThan(u, vec2(0.))) && all(lessThan(u, vec2(1.)))) w = textureLod(uDeckW, u, max(l - log2(uDeckRW.z / float(textureSize(uDeckW, 0).x)), 0.)); }
    return k > 0. ? mix(w, textureLod(uDeckN, n, max(l - log2(uDeckRN.z / float(textureSize(uDeckN, 0).x)), 0.)), k) : w;
  }
`;
export const DECK_U = `uniform sampler2D uDeckW, uDeckN; uniform vec4 uDeckRW, uDeckRN; uniform float uPix; uniform vec2 uShift, uShiftW;
`;
/// The march on fog that lies on the hills (clouds/spill.js): its lower edge is the ground's or its own, not one height for the whole deck, and it may be thin
const laid = (glsl) => glsl.slice(0, glsl.indexOf('vec4 dk = deckAt')) + glsl.slice(glsl.indexOf('vec4 dk = deckAt')).replaceAll('uBaseM', 'bAt').replace('max(zt - bAt, 40.)', 'max(zt - bAt, 12.)').replace("      if (bel > 0. && tau > 1e-5)", "      if (spK > 0.) { vec3 q = sheetAt(z, hw, pn); q.x *= dt * uTauLen; if (q.x > tau) { float w = q.x / (q.x + tau); tot = mix(tot, max(tot, q.z), w); tAb = mix(tAb, q.y, w); dk.b = mix(dk.b, spS.b, w); tau = q.x; } }\n      if (bel > 0. && tau > 1e-5)").replace('dk.a + pn * 80.', 'dk.a + pn * min(80., .8 * (dk.a - bAt))').replace('hw = max(dz, 6.) * .5', 'hw = max(dz, clamp(.15 * hd * dt, 6., 60.)) * .5');
/* the ray march. commonU, rayHead and rayTail are fog2.js's: the same camera, depth, jitter and 1-in-16 set-up */
/// tech (with soft): another march in the place of MARCH_SOFT, as { march, fun } (clouds/film.js); without a march of its own it draws MARCH_SOFT its own way (clouds/steady.js)
export const skyShader = (commonU, rayHead, rayTail, maxDist, soft = false, tech = null, spill = null) => commonU + `
  uniform sampler3D uVolA, uVolB; uniform sampler2D uDeckW, uDeckN, uHiT, uWind;
  uniform vec4 uDeckRW, uDeckRN; uniform float uVHa, uVHb, uMixT, uSig, uTau, uBaseM, uTopM, uCityOn, uFlowOn, uFlowT, uWindScale, uShadow, uPix, uHiOn, uGlowC, uDens3, uTcS, uTauLen; uniform vec2 uNoff, uShift, uShiftW, uShiftHi, uHiAt; uniform vec3 uHaze, uHazeLo; float phS = 0., phM = 0., day_ = 0.;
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
${spill ? spill.fun + DECK_AT.replace('deckAt(', 'deckSky(') : DECK_AT}${soft ? '  vec3 sunC(); uniform float uClose, uBright;\n' : ''}  vec3 lightIn(float ta, float tot, float lit, float up, float city){ // two-stream: light sent back up by the cloud below, and what comes through from above; up = 1 looking up, 0 looking down
    float q = 1. / (1. + ${GAMMA.toFixed(3)} * tot), U = ${GAMMA.toFixed(3)} * max(tot - ta, 0.) * q, D = q * (.25 + .75 * up), nearTop = exp(-ta * .16);
    float rel = mix(1., .3 + .7 * lit, nearTop), mu = max(uSun.y, 0.), dir = exp(-ta * .32 / max(mu, .12));
${soft ? `    float Us = ${GAMMA.toFixed(3)} * max(tot - ta, 0.) / (min(.35 + mu, 1.) + ${GAMMA.toFixed(3)} * tot); // the sun crosses a thin layer at a slant and meets more of it
    vec3 L = sunC() * uSunI * sqrt(mu + .04) * ((Us * 2.25 + max(D, .7 * q)) * rel + .13 * dir * phS * lit);`
  : `    vec3 L = uSunCol * uSunI * sqrt(mu + .04) * ((U * 2.25 + D * 1.) * rel + .13 * dir * phS * lit);`}
    L += uMoonCol * ((U * 1.6 + D) * rel + .1 * phM) * max(uMoon.y, 0.);
    vec3 am = mix(uAmb, vec3(dot(uAmb, vec3(.2126, .7152, .0722))), .35 + .45 * day_); // by day the light of the sky has been through a lot of cloud: nearly white
    L += am * (U * 1.05 + D * .85 + .12) * mix(1., .72 + .28 * lit, nearTop) * mix(1., ${soft ? 'mix(.36, .42, uClose)' : '.36'}, day_);
${soft ? '    L *= 1. + uBright * day_ * smoothstep(.45, .95, ta / max(tot, .01)); // the underside of a cloud by day, as bright next to the street as in photos\n' : ''}    return L + vec3(1., .56, .24) * uCity * uGlowC * city / (1. + .22 * max(tot - ta, 0.));
  }
` + HAZE + (soft ? (spill ? SUMC.replace('uBaseM + (d.a - uBaseM) * smoothstep(0., .1, d.r)', 'bAt + (d.a - bAt) * smoothstep(0., .02, d.r)').replace('30. * uClose * inCity(p.xz); }', '30. * uClose * inCity(p.xz) + 70. * (1. - smoothstep(0., .015, d.r)); }').replace('float above(vec3 p, float t){ vec4 d = deckAt(p.xz, t); return', 'float above(vec3 p, float t){ vec4 d = deckAt(p.xz, t); return min(spK > 0. ? p.y / uEX - spS.a - 38. * uDetail * (1. - smoothstep(2500., 6000., t)) + 70. * (1. - smoothstep(0., .015, spS.r * spK)) : 1e6,').replace('smoothstep(0., .015, d.r)); }', 'smoothstep(0., .015, d.r))); }') : SUMC) : '') + (tech && tech.fun || '') + `  void main(){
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
      vec2 u = (ro.xz + rd.xz * tH - uShiftHi - uDeckRW.xy) / uDeckRW.zw;
${soft ? `      float far = tH * length(rd.xz); vec4 s = textureLod(uHiT, u, clamp(log2(tH * uPix / abs(rd.y) / (uDeckRW.z / 512.)), 0., 6.)); s.r *= 1. - smoothstep(60000., 240000., far); // past the edge of the data its mirror image, ever fainter: no line across the sky
      if (tH < tScene && tH > 0. && all_.y > 1e-5) {`
  : `      vec4 s = textureLod(uHiT, clamp(u, 0., 1.), clamp(log2(tH * uPix / abs(rd.y) / (uDeckRW.z / 512.)), 0., 5.));
      if (all(greaterThan(u, vec2(0.))) && all(lessThan(u, vec2(1.))) && tH < tScene && tH > 0. && all_.y > 1e-5) {`}
        float o = s.r / mix(1., max(abs(rd.y), .25), .6);
${soft ? `        float ve = uVeil * smoothstep(${VEIL_FROM_M[0]}., ${VEIL_FROM_M[1]}., h); // the forecast's opacity as a thickness; the exp keeps the mean opacity what it was (counted over 4000 km)
        if (ve > 0.) o = mix(o, -log(1. - min(s.r, .95)) * exp(.03 + .55 * s.r) / 1.6 * veil(ro.xz + rd.xz * tH - uShiftHi - uHiAt, tH * uPix / max(abs(rd.y), .1)) / mix(1., max(abs(rd.y), .25), .6), ve);
` : ''}        aH = (1. - exp(-o * 1.6)) * smoothstep(0., 900., abs(h - ro.y / uEX)); // the eye passing through the layer
        float mu = max(uSun.y, 0.); LH = ${soft ? 'sunC()' : 'uSunCol'} * uSunI * sqrt(mu + .04) * (.8 + .3 * phS) + mix(uAmb, vec3(dot(uAmb, vec3(.2126, .7152, .0722))), .7 * day_) * mix(.75, .4, day_) + uMoonCol * (.5 + .3 * phM) * max(uMoon.y, 0.);
${soft ? '        LH *= mix(1., mix(.72, 1.5, day_), ve); // by day ice crystals send most of the sun on toward the eye: whiter than the sky, not a gray sheet\n' : ''}        LH = mix(LH, airC(uHaze), 1. - exp(-hazePath(ro.y, rd.y, tH) * uAirK / 60000.));
      } else tH = 1e9;
    }
    vec3 hz = airC(mix(uHaze, uHazeLo, smoothstep(0., .35, -rd.y))); // as the sky dome under the horizon
    float WD = 0.; bool hiDone = aH <= 0.; 
${soft ? (tech && tech.march || (spill ? laid(MARCH_SOFT) : MARCH_SOFT)).replaceAll('FARM', maxDist) : MARCH}    if (!hiDone) { C += T * aH * LH;${soft ? ` WD += uHiDist * T * aH * min(tH, ${maxDist});` : ''} T *= 1. - aH; }
    gl_FragColor = vec4(C, 1. - T);
#ifdef MRT
    { float fa = 1. - T, td = WD > 0. && fa > .02 ? clamp(WD / fa / ${maxDist}, 0., .9) : 1., sc = td * 255.; pc_depth = vec4(floor(sc) / 255., fract(sc), 0., 1.); }
#endif
  }`;

/* @sec: controller ------------------------------------------------------------- */
/// ortho, quad: fog2.js's full-screen pass helpers. getOrigin() -> { x0, y0 } (UTM of the scene's origin).
export function createSkyDeck({ THREE, EX, isTouch, quad, ortho, getOrigin, soft = false }) {
  const st = { src: null, sky: null, fetching: false, poll: null, bad: false, tex: new Map(), pending: new Set(), failed: new Set(), sig: '', cur: null, off: [0, 0], stamp: 0, bakes: 0, dW: { at: [0, 0] }, dN: { at: [0, 0] } }; // dW, dN: when and where the wide and the near deck were baked
  const V4 = () => new THREE.Vector4(), V2 = () => new THREE.Vector2();
  const sizeW = isTouch ? 640 : soft ? 1440 : 1024, sizeN = isTouch ? 640 : 1280;
  const UU = { uSrc: { value: null }, uN: { value: 288 } };
  const DU = { uA: { value: null }, uB: { value: null }, uWind: { value: null }, uRect: { value: V4() }, uSky: { value: V4() }, uCity: { value: V4() }, uMix: { value: 0 }, uSynth: { value: 1 }, uGapS: { value: 0 }, uN: { value: 288 }, uBaseM: { value: 0 }, uTopM: { value: 300 },
    uWindOn: { value: 0 }, uWindScale: { value: .1 }, uFine: { value: 0 }, uHiPass: { value: 0 }, uVeilB: { value: 0 }, uDrift: { value: V2() }, uDriftHi: { value: V2() }, uVelA: { value: V2() }, uVelB: { value: V2() } };
  const SU = { uD: { value: null }, uRect: DU.uRect, uPx: { value: V2() }, uS: { value: new THREE.Vector3(0, 1, 0) }, uBaseM: DU.uBaseM, uRel: { value: soft ? 1.5 : 1.15 } };
  const unpackS = quad(UNPACK, UU), PUFF = soft ? { PUFFS: 1 } : undefined, deckS = quad(DECK, DU, PUFF), shadeS = quad(SHADE, SU, PUFF);
  /// uniforms the ray march adds (fog2.js merges them into its own)
  const U = { uDeckW: { value: null }, uDeckN: { value: null }, uHiT: { value: null }, uDeckRW: { value: V4() }, uDeckRN: { value: V4() }, uSig: { value: .06 }, uTau: { value: 22 }, uBaseM: DU.uBaseM, uTopM: DU.uTopM, uCityOn: { value: 1 },
    uPix: { value: .001 }, uHiOn: { value: 0 }, uNoff: DU.uDrift, uHaze: { value: new THREE.Vector3(.5, .55, .6) }, uHazeLo: { value: new THREE.Vector3(.35, .4, .45) }, uGlowC: { value: .05 }, uDens3: { value: 1 }, uTcS: { value: 1 }, uTauLen: { value: 1 / EX }, uFind: { value: 40 }, uAirK: { value: 1 }, uAirC: { value: new THREE.Vector4() }, uBelly: { value: 0 }, uBright: { value: 0 }, uUnder: { value: 0 }, uVeil: { value: 0 }, uHiDist: { value: 0 }, uHiDir: { value: new THREE.Vector2(1, 0) }, uHiAt: { value: V2() }, uClose: { value: 0 }, uKey: SU.uS, uShift: { value: V2() }, uShiftW: { value: V2() }, uShiftHi: { value: V2() } };
  const SIG_BAKE = 22 / 300 / EX; // the extinction the city volumes are integrated with (CITY_B); uTcS brings it to the shown hour's
  if (soft) U.uNoff = { value: V2() }; // the small domes slide without waiting for a new deck
  let rt = null;
  const opt = (type) => ({ depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, type, format: THREE.RGBAFormat, wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping, generateMipmaps: false });
  function ensureRT(renderer) {
    if (rt) return;
    const half = renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float'); if (!half) { st.bad = true; return; }
    const mk = (n, mip) => new THREE.WebGLRenderTarget(n, n, { ...opt(THREE.HalfFloatType), ...(mip ? { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter } : {}) });
    rt = { tw: mk(sizeW), tn: mk(sizeN), w: mk(sizeW, 1), n: mk(sizeN, 1), hi: new THREE.WebGLRenderTarget(512, 512, { ...opt(THREE.HalfFloatType), ...(soft ? { wrapS: THREE.MirroredRepeatWrapping, wrapT: THREE.MirroredRepeatWrapping } : {}), generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }) };
    U.uDeckW.value = rt.w.texture; U.uDeckN.value = rt.n.texture; U.uHiT.value = rt.hi.texture;
  }
  async function fetchIndex() {
    const src = st.src; if (!src || (st.fetching && (!src.index || st.fetching === src))) return; st.fetching = src; // a source that makes its own index (a level's weather) does not wait for the one before it
    try {
      const get = async () => { const r = await fetch(src.url, { cache: 'no-store' }); if (!r.ok) throw new Error('http ' + r.status); return r.json(); };
      const p = parseSky(await (src.index ? src.index() : get())); if (src !== st.src) return;
      if (!p) { if (!st.sky) st.bad = true; return; }
      if (st.sky && !(p.generated > st.sky.generated)) return;
      const now = st.ms; // a newer run: keep the noise where it is
      if (st.sky && now) { const o = drift(skyBracket(st.sky.frames, now), now), n = drift(skyBracket(p.frames, now), now); st.off = [st.off[0] + o[0] - n[0], st.off[1] + o[1] - n[1]]; }
      st.sky = p; st.bad = false; st.failed.clear(); st.sig = '';
    } catch (e) { if (!st.sky && (src === st.src || !src.index)) st.bad = true; } finally { if (st.fetching === src) st.fetching = false; }
  }
  function load(f) {
    if (st.tex.has(f.file) || st.pending.has(f.file) || st.failed.has(f.file)) return;
    st.pending.add(f.file); const src = st.src;
    (src.frame ? src.frame(f.file) : fetch(src.url.replace(/[^/]*$/, '') + f.file).then((r) => { if (!r.ok) throw new Error('http ' + r.status); return r.blob(); })
      .then((b) => createImageBitmap(b, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }).catch(() => createImageBitmap(b))))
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
    const [dx, dz] = drift(br, ctx.ms), at = [dx + st.off[0], dz + st.off[1]], hi = (ctx.ms - S.frames[0].ms) / 1000;
    let doW = true, doN = true;
    if (soft) { // Between two bakes a deck slides along with the wind. A new one is made when it has slid too far or something else has changed, one deck at a time and not too often: in fast playback the bakes cost more than the drawing
      const now = performance.now(), other = [br.a.file, br.b.file, sg, ctx.wind ? ctx.wind.key : '', c ? c.x : '', S.generated, U.uVeil.value].join('|');
      const need = (d, far, wait) => { d.s = [at[0] - d.at[0], at[1] - d.at[1]]; const l = Math.hypot(d.s[0], d.s[1]); return !d.sig || l > 900 || d.gen !== S.generated ? 2 : (l > far || other !== d.sig || Math.abs(ctx.ms - d.ms) > 60000) && now - d.t > wait ? 1 : 0; };
      const W = need(st.dW, 250, 200), N = need(st.dN, 80, 80); doW = W === 2 || (W === 1 && !(N === 1 && st.dN.t < st.dW.t)); doN = N === 2 || (N === 1 && !doW);
      U.uNoff.value.set(at[0], at[1]);
      for (const [d, go] of [[st.dW, doW], [st.dN, doN]]) if (go) { Object.assign(d, { at, ms: ctx.ms, t: now, sig: other, gen: S.generated, s: [0, 0], hi }); st.bakes++; }
      U.uShift.value.set(...st.dN.s); U.uShiftW.value.set(...st.dW.s); U.uShiftHi.value.set(br.a.windHi[0], br.a.windHi[1]).multiplyScalar(hi - st.dW.hi);
      if (!doW && !doN) return st.sig;
    } else { const sig = [br.a.file, br.b.file, Math.round(ctx.ms / 5000), sg, ctx.wind ? ctx.wind.key : '', c ? c.x : '', S.generated].join('|'); if (sig === st.sig) return sig; st.sig = sig; }
    const m = br.mix, gap = (br.b.ms - br.a.ms) / 1000, dtA = (ctx.ms - br.a.ms) / 1000, near = gap <= 660 ? 1 : 0; // frames an hour apart fade; 5-minute ones move
    DU.uA.value = A; DU.uB.value = B; DU.uMix.value = m; DU.uN.value = S.n; DU.uSynth.value = Math.max(near ? 0 : Math.min(1, 4 * m * (1 - m)), br.a.synth + (br.b.synth - br.a.synth) * m);
    DU.uSky.value.set(S.x0 - o.x0, -(S.y0 - o.y0), S.n * S.cell, S.n * S.cell);
    DU.uDrift.value.set(at[0], at[1]); DU.uDriftHi.value.set(br.a.windHi[0], br.a.windHi[1]).multiplyScalar((ctx.ms - S.frames[0].ms) / 1000);
    { const w = br.a.windHi, l = Math.hypot(w[0], w[1]); if (l > 1) U.uHiDir.value.set(w[0] / l, w[1] / l); if (doW) U.uHiAt.value.copy(DU.uDriftHi.value); DU.uVeilB.value = U.uVeil.value; }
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
    const W = S.n * S.cell; if (doW) { pass(rt.tw, rt.w, DU.uSky.value.x, DU.uSky.value.y, W, sizeW, soft && !isTouch ? .3 : 0); U.uDeckRW.value.copy(DU.uRect.value); }
    if (doN) { pass(rt.tn, rt.n, cx - NW / 2, cz - NW / 2, NW, sizeN, 1); U.uDeckRN.value.copy(DU.uRect.value); }
    if (doW) { DU.uRect.value.copy(U.uDeckRW.value); DU.uHiPass.value = 1; renderer.setRenderTarget(rt.hi); renderer.render(deckS, ortho); U.uHiOn.value = 1; }
    U.uTau.value = S.tauFull; U.uSig.value = S.tauFull / Math.max(DU.uTopM.value - DU.uBaseM.value, 120) / EX; U.uTcS.value = U.uSig.value / SIG_BAKE;
    st.cur = br; if (soft) st.sig = 'bake ' + st.bakes;
    return st.sig;
  }
  return {
    uniforms: U, prep, SIG_BAKE,
    /// { url } of sky/index.json, or { index(), frame(file) } that make the same index and pictures here (clouds/anywhere.js), or null
    setSource(src, onload) {
      if (st.poll) { clearInterval(st.poll); st.poll = null; }
      for (const e of st.tex.values()) { if (e.rt) e.rt.dispose(); if (e.bmp) e.bmp.close(); } st.tex.clear(); st.pending.clear(); st.failed.clear();
      st.src = src; st.sky = null; st.bad = false; st.sig = ''; st.dW = { at: [0, 0] }; st.dN = { at: [0, 0] }; st.off = [0, 0]; st.onload = onload || null; st.cur = null;
      if (src) { fetchIndex(); st.poll = setInterval(fetchIndex, 300000); }
    },
    dispose() { if (rt) { Object.values(rt).forEach((r) => { if (r && r.dispose) r.dispose(); }); rt = null; } },
    get on() { return !!(st.src && st.sky && !st.bad); },
    get waiting() { return !!(st.src && !st.sky && !st.bad) || st.pending.size > 0; },
    get maxTopM() { return DU.uBaseM.value + Math.max(DU.uTopM.value - DU.uBaseM.value, 60) * 1.34 + (soft ? 130 : 90); },
    get frame() { return st.cur; },
    /// metres the clouds have travelled since the first frame of the index: x, z
    get moved() { return U.uNoff.value.toArray(); },
    /// metres the picture has slid since its deck was baked
    get shift() { return U.uShift.value; },
  };
}
