/* The sky one looks up at (beta, off with ?feat=-nightsky): a larger sun and moon, the moon's real seas and phase, 12,000 stars in their true order of brightness, the five planets the eye can see, the Milky Way,
   and the constellations with their names. All of it stands where it stands over the place and at the time shown (ephemeris and eq2w in sky.js, which draws with what is made here).
   How much one sees depends on the lights of the towns around the place, worked out from where they are and how many people live there, so every new level has its own night by itself.
   Sources: nightsky.bin (tools/pack_nightsky.py): d3-celestial (BSD-3) with the Hipparcos and Yale Bright Star catalogues, GeoNames (CC BY 4.0). Planets: "Approximate Positions of the Planets", NASA JPL. */
const R = Math.PI / 180, TILT = 23.43928 * R, clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const BIG = { sun: 3.6, moon: 5 }; // times their true size: on a screen the true one is a dot

// @sec: file
export function readSky(buf) {
  const dv = new DataView(buf); if (dv.getUint32(0, false) !== 0x534b5931) throw new Error('not a night sky'); // "SKY1"
  const size = dv.getUint32(4, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, size))), { stars: n, lines: m, towns: k, milky: [w, h] } = head; let o = 8 + size;
  const put = (out, i, at) => { const ra = dv.getUint16(at, true) / 65535 * 360, de = dv.getInt16(at + 2, true) / 32767 * 90; out.set(toward(ra, de), i * 3); };
  const pos = new Float32Array(n * 3), mag = new Float32Array(n), bv = new Float32Array(n); for (let i = 0; i < n; i++, o += 6) { put(pos, i, o); mag[i] = dv.getUint8(o + 4) / 25 - 2; bv[i] = dv.getInt8(o + 5) / 60; }
  const from = new Float32Array(m * 3), to = new Float32Array(m * 3); for (let i = 0; i < m; i++, o += 8) { put(from, i, o); put(to, i, o + 4); }
  const towns = new Float32Array(k * 3); for (let i = 0; i < k; i++, o += 6) towns.set([dv.getInt16(o, true) / 32767 * 90, dv.getInt16(o + 2, true) / 32767 * 180, dv.getUint16(o + 4, true) * 1000], i * 3);
  return { pos, mag, bv, from, to, towns, names: head.names, milky: { w, h, data: new Uint8Array(buf.slice(o, o + w * h)) } };
}
/// A place in the sky (degrees) as a direction: x to ra 0, z to the pole.
export const toward = (ra, de) => [Math.cos(de * R) * Math.cos(ra * R), Math.cos(de * R) * Math.sin(ra * R), Math.sin(de * R)];

// @sec: town lights
/** The glow of the towns around a place. glow: how many times brighter than a natural night they make the sky; limit: the faintest star one sees there; domes: the strongest directions, [east, south, strength].
    Walker's law (1977): people * distance^-2.5 / 100, facing the town; over the whole sky about a quarter of that, which puts San Francisco at 18 and Mount Hamilton at 20.7 magnitudes a square second, near what is measured there. */
export function townGlow(towns, { lat, lon }) {
  let sum = 0; const to = new Float64Array(12), cl = Math.cos(lat * R);
  for (let i = 0; i < towns.length; i += 3) {
    const dy = (towns[i] - lat) * 111.2; if (dy > 250 || dy < -250) continue; const dx = (((towns[i + 1] - lon + 540) % 360) - 180) * 111.3 * cl, d = Math.hypot(dx, dy); if (d > 250) continue;
    const p = towns[i + 2], b = 0.01 * p * Math.max(d, Math.sqrt(p / 9000), 1) ** -2.5; sum += b; // inside a town: its own radius at 2,900 people a km2
    if (d > 3) to[Math.floor(((Math.atan2(dx, dy) / R + 360) % 360) / 30)] += b;
  }
  const glow = sum / 4, order = [...to.keys()].sort((a, b) => to[b] - to[a]).slice(0, 3), sky = 21.9 - 2.5 * Math.log10(1 + glow); // magnitudes a square second of arc
  return { glow, limit: 7.93 - 5 * Math.log10(10 ** (4.316 - sky / 5) + 1), domes: order.map((k) => { const a = (k * 30 + 15) * R; return [Math.sin(a), -Math.cos(a), clamp(Math.log10(1 + to[k] / 2) * 0.8)]; }) };
}

// @sec: planets
/* a, e, inclination, mean longitude, perihelion, node at J2000, and what each gains a century (JPL, table 1, 1800 to 2050) */
const ORBITS = {
  Earth: [1.00000261, 0.01671123, -0.00001531, 100.46457166, 102.93768193, 0, 0.00000562, -0.00004392, -0.01294668, 35999.37244981, 0.32327364, 0],
  Mercury: [0.38709927, 0.20563593, 7.00497902, 252.2503235, 77.45779628, 48.33076593, 0.00000037, 0.00001906, -0.00594749, 149472.67411175, 0.16047689, -0.12534081],
  Venus: [0.72333566, 0.00677672, 3.39467605, 181.9790995, 131.60246718, 76.67984255, 0.0000039, -0.00004107, -0.0007889, 58517.81538729, 0.00268329, -0.27769418],
  Mars: [1.52371034, 0.0933941, 1.84969142, -4.55343205, -23.94362959, 49.55953891, 0.00001847, 0.00007882, -0.00813131, 19140.30268499, 0.44441088, -0.29257343],
  Jupiter: [5.202887, 0.04838624, 1.30439695, 34.39644051, 14.72847983, 100.47390909, -0.00011607, -0.00013253, -0.00183714, 3034.74612775, 0.21252668, 0.20469106],
  Saturn: [9.53667594, 0.05386179, 2.48599187, 49.95424423, 92.59887831, 113.66242448, -0.0012506, -0.00050991, 0.00193609, 1222.49362201, -0.41897216, -0.28867794],
};
export const PLANETS = ['Venus', 'Jupiter', 'Mars', 'Saturn', 'Mercury'], TINT = { Venus: 0.1, Jupiter: 0.55, Mars: 1.5, Saturn: 0.75, Mercury: 0.5 }; // colour as B-V
/// Magnitude at 1 au from both, by the angle at the planet (degrees).
const SHINE = { Venus: (i) => -4.4 + 0.0009 * i + 0.000239 * i * i - 6.5e-7 * i ** 3, Jupiter: () => -9.4, Mars: (i) => -1.52 + 0.016 * i, Saturn: () => -8.6, Mercury: (i) => -0.42 + 0.038 * i - 0.000273 * i * i + 2e-6 * i ** 3 };
function around(name, T) { // from the sun, in the ecliptic of J2000, au
  const q = ORBITS[name], [a, e, inc, L, peri, node] = [0, 1, 2, 3, 4, 5].map((k) => q[k] + q[k + 6] * T), M = (L - peri) * R; let E = M; for (let k = 0; k < 8; k++) E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
  const x = a * (Math.cos(E) - e), y = a * Math.sqrt(1 - e * e) * Math.sin(E), w = (peri - node) * R, n = node * R, i = inc * R, u = x * Math.cos(w) - y * Math.sin(w), v = x * Math.sin(w) + y * Math.cos(w);
  return [u * Math.cos(n) - v * Math.sin(n) * Math.cos(i), u * Math.sin(n) + v * Math.cos(n) * Math.cos(i), v * Math.sin(i)];
}
/** The planets one can see, as the stars are kept: [{ name, dir (J2000), mag }]. */
export function planets(ms) {
  const T = (ms / 86400000 + 2440587.5 - 2451545) / 36525, home = around('Earth', T), ce = Math.cos(TILT), se = Math.sin(TILT), len = (v) => Math.hypot(...v);
  return PLANETS.map((name) => {
    const p = around(name, T), g = p.map((v, k) => v - home[k]), r = len(p), d = len(g), i = Math.acos(clamp((p[0] * g[0] + p[1] * g[1] + p[2] * g[2]) / (r * d), -1, 1)) / R;
    return { name, dir: [g[0] / d, (g[1] * ce - g[2] * se) / d, (g[1] * se + g[2] * ce) / d], mag: SHINE[name](i) + 5 * Math.log10(r * d) };
  });
}
const shown = (limit) => 5.1 + (limit - 3.8) * 0.68; // a screen may show more than the eye sees outside, most of all in the city: 5.1 in San Francisco, 7 where there is no town
/** What the hour leaves to see: `limit`, the faintest star, falls with the light of the sun and of the moon. */
export function seeing(limit, sunEl, moonAlt, illum) { return shown(limit) - Math.max(0, sunEl + 15) * 0.55 - 1.1 * illum * illum * clamp(Math.sin(moonAlt * R) * 2); }

// @sec: dome
/* The moon's seas as one sees them: longitude, latitude, radius (degrees), how dark */
const SEAS = [[-17, 34, 19, 1], [18, 27, 11, 1], [31, 8, 13, 1], [59, 17, 7.5, 1], [51, -6, 11, 0.9], [34, -15, 6, 0.8], [-16, -20, 11, 0.8], [-39, -24, 6.5, 0.9], [-57, 20, 17, 0.9], [-45, 1, 15, 0.9], [-24, -9, 8, 0.7], [0, 57, 7, 0.5], [-30, 57, 6, 0.5]];
const V = (lo, la) => [Math.cos(la * R) * Math.sin(lo * R), Math.sin(la * R), Math.cos(la * R) * Math.cos(lo * R)].map((v) => v.toFixed(4)).join(', ');
const seas = SEAS.map(([lo, la, r, k]) => `s = max(s, ${k.toFixed(2)} * sea(q, vec3(${V(lo, la)}), ${Math.cos(r * 1.45 * R).toFixed(4)}, ${Math.cos(r * 0.55 * R).toFixed(4)}));`).join('\n    ');
export const DOME_FS = `
  precision highp float;
  varying vec2 vNdc;
  uniform mat4 uInvProj; uniform mat3 uCamRot, uW2e; uniform sampler2D uMilky;
  uniform vec3 uSun, uSunCol, uMoon, uZen, uHor, uPole, uTown0, uTown1, uTown2;
  uniform float uMoonE, uSunEl, uIllum, uSize, uExpo, uGamma, uDeep, uTowns;
  float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
    return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + vec2(1., 1.)), f.x), f.y); }
  float h3(vec3 p){ p = fract(p * vec3(.1031, .103, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
  float v3(vec3 p){ vec3 i = floor(p) + 200., f = fract(p); f = f * f * (3. - 2. * f); vec2 o = vec2(0., 1.); // without a direction, on the whole sky
    return mix(mix(mix(h3(i), h3(i + o.yxx), f.x), mix(h3(i + o.xyx), h3(i + o.yyx), f.x), f.y), mix(mix(h3(i + o.xxy), h3(i + o.yxy), f.x), mix(h3(i + o.xyy), h3(i + o.yyy), f.x), f.y), f.z); }
  vec3 aces(vec3 x){ return clamp((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0., 1.); }
  float sea(vec3 q, vec3 at, float rim, float core){ return smoothstep(rim, core, dot(q, at)); }
  float face(vec3 n){ // how bright the ground of the moon is there: highlands 1, seas dark, a few young craters with rays
    vec3 q = normalize(n + .09 * vec3(vn(n.xy * 5. + 3.) - .5, vn(n.xy * 5. + 17.) - .5, 0.)); float s = 0.;
    ${seas}
    float a = 1. - .7 * s; a *= .88 + .24 * vn(n.xy * 11. + 5.);
    float ty = dot(n, vec3(${V(-11, -43)})), co = dot(n, vec3(${V(-20, 10)}));
    return a + .3 * smoothstep(.992, .999, ty) + .16 * smoothstep(.86, 1., ty) * vn(n.xy * 9. + 31.) + .22 * smoothstep(.985, .998, co);
  }
  float town(vec3 rd, vec3 t, float low){ vec2 h = rd.xz / max(length(rd.xz), 1e-3); return t.z * smoothstep(.1, 1., dot(h, t.xy)) * low; }
  void main(){
    vec4 v = uInvProj * vec4(vNdc, 1., 1.);
    vec3 rd = normalize(uCamRot * (v.xyz / v.w));
    float h = max(rd.y, 0.), t = pow(1. - h, 3.5);
    vec3 col = mix(uZen, uHor, t);
    if (rd.y < 0.) col = uHor * mix(1., .55, smoothstep(0., .35, -rd.y)); // below the horizon: haze, only visible past the terrain edge
    float night = clamp(-(uSunEl + 5.) / 10., 0., 1.);
    if (uDeep > .003 && rd.y > 0.) { // the Milky Way: its glow from the map, broken up finer than the map is
      vec3 e = uW2e * rd; vec2 at = vec2(atan(e.y, e.x) / 6.2831853, .5 - asin(clamp(e.z, -1., 1.)) / 3.1415927);
      float m = texture2D(uMilky, at).r, core = smoothstep(.45, 1., m);
      if (m > .004) { float wide = v3(e * 13.), fine = v3(e * 37.), dust = v3(e * 150.); m *= .3 + .9 * wide * (.5 + fine) + .3 * fine * dust; col += mix(vec3(.55, .68, 1.), vec3(1., .86, .7), core) * m * uDeep * smoothstep(0., .3, rd.y); }
    }
    if (uTowns > .003) { float low = exp(-max(rd.y, 0.) * 7.); col += vec3(1., .62, .33) * uTowns * (town(rd, uTown0, low) + town(rd, uTown1, low) + town(rd, uTown2, low)); }
    float cs = max(dot(rd, uSun), 0.), angS = acos(clamp(dot(rd, uSun), -1., 1.)), rs = .00465 * uSize * ${BIG.sun.toFixed(2)};
    float glow = pow(cs, 8.) * .25 + pow(cs, 64.) * .45 + 1.5 * exp(-angS / .09) + 5. * exp(-max(angS - rs, 0.) / .018);
    col += uSunCol * glow * (.55 + .8 * (1. - clamp(uSunEl / 30., 0., 1.))) * (uSunEl > -8. ? 1. : 0.);
    col += uSunCol * (1. - smoothstep(rs * .94, rs * 1.03, angS)) * 60. * (uSunEl > -1. ? 1. : 0.);
    float am = acos(clamp(dot(rd, uMoon), -1., 1.)), rm = .0045 * uSize * ${BIG.moon.toFixed(2)}, up = smoothstep(-.02, .03, rd.y);
    col += vec3(.72, .8, 1.) * (.13 * exp(-max(am - rm, 0.) / .025) + .05 * exp(-am / .13) + .012 * exp(-am / .5)) * uIllum * night * up;
    if (am < rm * 1.06) {
      vec3 mu = normalize(uPole - uMoon * dot(uPole, uMoon)), mr = cross(uMoon, mu), d = rd - uMoon * dot(rd, uMoon); vec2 pq = vec2(dot(d, mr), dot(d, mu)) / sin(rm); float r2 = dot(pq, pq), cov = 1. - smoothstep(.95, 1.01, sqrt(r2));
      if (cov > 0.) {
        vec3 n = vec3(pq, sqrt(max(1. - r2, 0.))), ms = uSun - uMoon * dot(uSun, uMoon); ms /= max(length(ms), 1e-4);
        vec3 L = vec3(vec2(dot(ms, mr), dot(ms, mu)) * sin(uMoonE), -cos(uMoonE));
        float lit = smoothstep(-.03, .22, dot(n, L) + .05 * (vn(pq * 13.) - .5));
        col += vec3(1., .96, .88) * face(n) * (lit * mix(.42, .8, night) + .03 * night) * cov * up; // light added to the sky before it: by day the dark part is as blue as the rest
      }
    }
    col = aces(col * uExpo);
    gl_FragColor = vec4(pow(col, vec3(uGamma)), 1.);
  }`;

// @sec: stars
const AT = 'gl_Position.z = gl_Position.w;'; // behind everything that stands in the world
const STAR_VS = `
  uniform mat3 uM; uniform float uLim, uDpr, uT; uniform vec3 uMoon;
  attribute float aMag; attribute float aBv;
  varying vec3 vCol; varying float vA; varying float vHalo;
  void main(){
    vec3 d = uM * position; vec4 vv = viewMatrix * vec4(d, 0.);
    gl_Position = projectionMatrix * vec4(vv.xyz, 1.); ${AT}
    float x = uLim - .9 * (1. - smoothstep(0., .3, d.y)) - aMag, f = fract(sin(dot(position, vec3(12.99, 78.23, 37.72))) * 43758.5);
    float blink = aMag < -9. ? 0. : (.1 + .22 * (1. - smoothstep(.1, .6, d.y))) * sin(uT * (3. + 5. * f) + f * 40.);
    vA = clamp(.3 + .3 * x, 0., 1.5) * smoothstep(-.35, .35, x) * smoothstep(0., .03, d.y) * (1. + blink) * (1. - step(${Math.cos(0.0045 * BIG.moon).toFixed(7)}, dot(d, uMoon)));
    vHalo = smoothstep(3.2, 6.6, x);
    gl_PointSize = uDpr * (clamp(1.9 + .62 * x, 2., 5.2) + 11. * vHalo); if (vA < .004) gl_Position = vec4(2., 2., 2., 1.);
    float k = clamp((aBv + .3) / 2., 0., 1.);
    vCol = k < .35 ? mix(vec3(.62, .76, 1.), vec3(1., .97, .92), k / .35) : mix(vec3(1., .97, .92), vec3(1., .6, .34), (k - .35) / .65);
  }`;
const STAR_FS = `
  precision highp float; varying vec3 vCol; varying float vA; varying float vHalo; uniform float uLin;
  void main(){ float r = min(length(gl_PointCoord - .5) * 2., 1.);
    float core = exp(-r * r * mix(3., 14., vHalo)), a = (core + .22 * vHalo * exp(-r * 3.2)) * (1. - smoothstep(.8, 1., r)); vec3 c = mix(vCol, vec3(1.), .45 * core) * a * vA; gl_FragColor = vec4(uLin > .5 ? pow(c, vec3(2.2)) : c, 1.); }`;
/* A line of a figure: four corners between two stars, moved apart on the screen, and ending short of both */
const LINE_VS = `
  uniform mat3 uM; uniform float uDpr; uniform vec2 uPix;
  attribute vec3 aTo; attribute vec2 aAt; varying float vSide; varying float vUp;
  void main(){
    vec3 p = uM * position, q = uM * aTo, s = normalize(q - p) * min(.013, .25 * length(q - p)); p += s; q -= s;
    vec4 a = projectionMatrix * vec4((viewMatrix * vec4(p, 0.)).xyz, 1.), b = projectionMatrix * vec4((viewMatrix * vec4(q, 0.)).xyz, 1.);
    vSide = aAt.y; vUp = smoothstep(0., .12, mix(p.y, q.y, aAt.x));
    if (min(a.w, b.w) < .05) gl_Position = vec4(2., 2., 2., 1.);
    else { vec2 w = normalize((b.xy / b.w - a.xy / a.w) * uPix + vec2(1e-5, 0.)); gl_Position = aAt.x < .5 ? a : b; gl_Position.xy += vec2(-w.y, w.x) * aAt.y * uDpr * 1.3 / uPix * 2. * gl_Position.w; ${AT} }
  }`;
const LINE_FS = `
  precision highp float; varying float vSide; varying float vUp; uniform float uShow, uLin;
  void main(){ vec3 c = vec3(.5, .68, 1.) * uShow * vUp * (1. - smoothstep(.25, 1., abs(vSide))); gl_FragColor = vec4(uLin > .5 ? pow(c, vec3(2.2)) : c, 1.); }`;
const NAME_VS = `
  uniform mat3 uM; uniform float uDpr; uniform vec2 uPix;
  attribute vec2 aAt; attribute vec2 aUv; varying vec2 vUv; varying float vUp;
  void main(){
    vec3 p = uM * position; gl_Position = projectionMatrix * vec4((viewMatrix * vec4(p, 0.)).xyz, 1.); vUv = aUv; vUp = smoothstep(.02, .14, p.y);
    if (gl_Position.w < .05) gl_Position = vec4(2., 2., 2., 1.); else { gl_Position.xy += aAt * uDpr / uPix * 2. * gl_Position.w; ${AT} }
  }`;
const NAME_FS = `
  precision highp float; varying vec2 vUv; varying float vUp; uniform sampler2D uText; uniform float uName, uLin;
  void main(){ vec3 c = vec3(.66, .78, 1.) * texture2D(uText, vUv).r * uName * vUp; gl_FragColor = vec4(uLin > .5 ? pow(c, vec3(2.2)) : c, 1.); }`;

/// All names on one picture, white on black.
function sheet(THREE, words, doc = document) {
  const W = 1024, H = 1024, w = 256, h = 40, cv = doc.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, W, H); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = '500 25px Barlow, system-ui, sans-serif'; try { g.letterSpacing = '2px'; } catch { /* older browsers */ }
  words.forEach((s, i) => g.fillText(s, (i % 4 + 0.5) * w, (Math.floor(i / 4) + 0.5) * h, w - 8)); const t = new THREE.CanvasTexture(cv); t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; return { t, w, h, W, H };
}

const LINES = { riding: 0.12, still: 0.3 }, STILL = 1.5, CALM = 900, LONG = 8000, FADE = 1400, DOWN = -0.5; // how strong the figures are; metres a second that count as standing; ms until the names come up, and until everything does where the figures are off; how long that takes; a view steeper than this looks at the ground
const KEY = 'deathfog.figures';
/** The player's choice, kept on the device: the figures always, or (as it comes; George, 2026-12-30) only after standing still for longer with the sky in view. */
export function createFigures(storage = (() => { try { return globalThis.localStorage; } catch { return null; } })()) {
  const read = () => { try { return storage?.getItem(KEY) === 'on'; } catch { return false; } }; let on = read();
  return { get on() { return on; }, set(v) { on = !!v; try { if (on) storage?.setItem(KEY, 'on'); else storage?.removeItem(KEY); } catch { /* blocked */ } }, /** Chosen in another frame of the same site. */ again() { on = read(); } };
}
/** How strong the lines and the names are, 0 to 1. k: how far they have come up after a stop. */
export const strength = (on, k) => ({ line: on ? LINES.riding + (LINES.still - LINES.riding) * k : LINES.still * k, name: k * 0.75 });
/** Do they come up now? rest: ms of standing still; ahead: how far the view points up, -1 to 1. */
export const comesUp = (on, rest, ahead) => rest > (on ? CALM : LONG) && ahead > DOWN;
/** The things that sky.js draws beside its dome. d: readSky(). place: { lat, lon }. */
export function createNight({ THREE, scene, renderer, d, place }) {
  const town = townGlow(d.towns, place), dark = clamp((town.limit - 4) / 2.5), v2 = new THREE.Vector2(), calm = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const milky = new THREE.DataTexture(d.milky.data, d.milky.w, d.milky.h, THREE.RedFormat); milky.wrapS = THREE.RepeatWrapping; milky.minFilter = milky.magFilter = THREE.LinearFilter; milky.needsUpdate = true;
  const u = { uM: { value: new THREE.Matrix3() }, uLin: { value: 0 }, uDpr: { value: 1 }, uT: { value: 0 }, uLim: { value: -9 }, uMoon: { value: new THREE.Vector3(0, 1, 0) }, uPix: { value: new THREE.Vector2(1, 1) }, uShow: { value: 0 }, uName: { value: 0 }, uText: { value: null } };
  const dome = { uMilky: { value: milky }, uW2e: { value: new THREE.Matrix3() }, uPole: { value: new THREE.Vector3(0, 1, 0) }, uDeep: { value: 0 }, uTowns: { value: 0 } };
  town.domes.forEach((t, i) => { dome['uTown' + i] = { value: new THREE.Vector3(...t) }; });
  const all = [], made = [], attr = (g, k, a, n) => g.setAttribute(k, new THREE.BufferAttribute(a, n)), keep = (o, order) => { o.frustumCulled = false; o.renderOrder = order; o.visible = false; o.name = 'night-sky'; scene.add(o); all.push(o); return o; };
  const paint = (vertexShader, fragmentShader) => { const m = new THREE.ShaderMaterial({ uniforms: u, vertexShader, fragmentShader, transparent: true, blending: THREE.AdditiveBlending, depthTest: true, depthWrite: false, side: THREE.DoubleSide }); made.push(m); return m; };
  const dots = paint(STAR_VS, STAR_FS), points = (pos, mag, bv) => { const g = new THREE.BufferGeometry(); attr(g, 'position', pos, 3); attr(g, 'aMag', mag, 1); attr(g, 'aBv', bv, 1); return keep(new THREE.Points(g, dots), -999); };
  const stars = points(d.pos, d.mag, d.bv), N = PLANETS.length, wander = points(new Float32Array(N * 3), new Float32Array(N), Float32Array.from(PLANETS, (k) => TINT[k]));
  const quads = (n, order, mat, fill) => { const g = new THREE.BufferGeometry(), ix = new Uint16Array(n * 6); for (let i = 0; i < n; i++) ix.set([0, 1, 2, 2, 1, 3].map((k) => i * 4 + k), i * 6); g.setIndex(new THREE.BufferAttribute(ix, 1)); fill(g); return keep(new THREE.Mesh(g, mat), order); };
  const n = d.from.length / 3, lines = quads(n, -998, paint(LINE_VS, LINE_FS), (g) => {
    const a = new Float32Array(n * 12), b = new Float32Array(n * 12), c = new Float32Array(n * 8); for (let i = 0; i < n; i++) { for (let k = 0; k < 4; k++) { a.set(d.from.subarray(i * 3, i * 3 + 3), (i * 4 + k) * 3); b.set(d.to.subarray(i * 3, i * 3 + 3), (i * 4 + k) * 3); } c.set([0, -1, 0, 1, 1, -1, 1, 1], i * 8); }
    attr(g, 'position', a, 3); attr(g, 'aTo', b, 3); attr(g, 'aAt', c, 2);
  });
  const titled = d.names.filter((q) => q[3] < 3), words = [...PLANETS, ...titled.map((q) => q[2].toUpperCase())], text = sheet(THREE, words); u.uText.value = text.t; // the 27 faintest figures keep their lines and have no name
  const names = quads(words.length, -997, paint(NAME_VS, NAME_FS), (g) => {
    const m = words.length, a = new Float32Array(m * 12), at = new Float32Array(m * 8), uv = new Float32Array(m * 8), hw = text.w * 0.23, hh = text.h * 0.23;
    for (let i = 0; i < m; i++) { const lift = i < N ? -16 : 0, x = i % 4 * text.w / text.W, y = 1 - Math.floor(i / 4) * text.h / text.H, w = text.w / text.W, h = text.h / text.H; for (let k = 0; k < 4 && i >= N; k++) a.set(toward(titled[i - N][0], titled[i - N][1]), (i * 4 + k) * 3); at.set([-hw, lift - hh, hw, lift - hh, -hw, lift + hh, hw, lift + hh], i * 8); uv.set([x, y - h, x + w, y - h, x, y, x + w, y], i * 8); }
    attr(g, 'position', a, 3); attr(g, 'aAt', at, 2); attr(g, 'aUv', uv, 2);
  });
  let lim = -9, was = null, last = 0, rest = 0, k = 0, see = 0, ahead = -1; const figures = createFigures(), other = (e) => { if (e.key === KEY || e.key === null) figures.again(); }; globalThis.addEventListener?.('storage', other);
  return {
    town, dark, dome, lin: u.uLin, figures,
    /// The sky of another moment. E: ephemeris(); returns how strong the towns' light is on the sky, for its colours.
    setTime(ms, E) {
      lim = seeing(town.limit, E.sun.alt, E.moon.alt, E.illum); u.uLim.value = lim; u.uM.value.set(...E.eq2w); dome.uW2e.value.copy(u.uM.value).transpose(); dome.uPole.value.set(...[0, 3, 6].map((r) => E.eq2w[r + 2] * Math.cos(TILT) - E.eq2w[r + 1] * Math.sin(TILT))); /* the pole of the ecliptic: the moon's axis stands within 1.5 degrees of it */ u.uMoon.value.set(...E.moonDir);
      dome.uDeep.value = 0.17 * clamp((lim - 5.3) / 1.7) ** 1.3; dome.uTowns.value = 0.04 * clamp(-(E.sun.alt + 6) / 9);
      const g = wander.geometry.attributes, p = names.geometry.attributes.position; planets(ms).forEach((q, i) => { g.position.array.set(q.dir, i * 3); g.aMag.array[i] = q.mag; for (let c = 0; c < 4; c++) p.array.set(q.mag < lim ? q.dir : [0, 0, 0], (i * 4 + c) * 3); }); g.position.needsUpdate = g.aMag.needsUpdate = p.needsUpdate = true;
      stars.visible = wander.visible = lim > -4.6; return clamp(-(E.sun.alt + 6) / 10);
    },
    /// Once a picture. The figures and their names come up while the camera stands still; chosen to be always there, the lines are faint while one moves.
    update(now, camera) {
      const gap = last ? Math.max(0, now - last) : 0, dt = Math.min(200, gap), at = camera.matrixWorld.elements; last = now; renderer.getDrawingBufferSize(v2); u.uPix.value.copy(v2); u.uDpr.value = renderer.getPixelRatio(); if (!calm) u.uT.value = now / 1000 % 3600;
      if (was && gap > 0) rest = Math.hypot(at[12] - was[0], at[13] - was[1], at[14] - was[2]) * 1000 / gap < STILL ? rest + gap : 0; /* the real time: the map draws a picture only every few seconds while nothing moves */ was = [at[12], at[13], at[14]];
      k = clamp(k + (comesUp(figures.on, rest, -at[9]) ? dt : -2 * dt) / FADE); ahead = -at[9]; see = clamp((lim - 2.9) / 1.4); const s = strength(figures.on, k); u.uShow.value = see * s.line; u.uName.value = see * s.name; lines.visible = u.uShow.value > 0.005; names.visible = u.uName.value > 0.01;
    },
    /// Do they come up or go away just now? For a page that draws only when something changes; false while one waits for them and once they stand.
    busy: (now) => see > 0 && (comesUp(figures.on, rest + now - last, ahead) ? k < 1 : k > 0),
    dispose() { globalThis.removeEventListener?.('storage', other); for (const o of all) { scene.remove(o); o.geometry.dispose(); } for (const m of made) m.dispose(); milky.dispose(); text.t.dispose(); },
  };
}
