/* Low cloud that lies on the real hills. The sky's picture (skydeck.js) says how much fog arrives and how high it reaches; near the camera a sheet of cool, heavy air then runs
   over the land as water would: held back by a ridge, piled up on its windward side, through the lowest gaps first, down the far side, and dry again as it sinks. The wind that
   pushes it is the wind simulation's where there is one (fogflow.js), the forecast's elsewhere. The clouds' own march draws the result (skydeck.js, `spill`): no second fog.
   One step stands for a second or so and is one small picture, so it costs next to nothing beside the drawing. While no low cloud touches the hills around, nothing is done. */

export const SPILL = { n: 384, cell: 16, dt: .5, warm: 800, jump: 24, reach: 90 }; // cells a side, metres, seconds a step, steps before it is shown as settled, cells the camera moves before the window follows, how far (m) fog climbs a hill above its own top
const HEAD = `precision highp float; precision highp int; precision highp sampler3D; varying vec2 vUv;
  uniform sampler2D uS, uG; uniform vec4 uRectS; uniform vec2 uWindS, uGone; /* how far the wind has carried what arrives */ uniform vec2 uGo, uGs; uniform sampler2D uWind; uniform float uFlowOn, uWindScale, uTS;
  const int N = ${SPILL.n}; const float CELL = ${SPILL.cell}.;
  float ground(ivec2 p){ return texelFetch(uG, clamp(p, ivec2(0), ivec2(N - 1)), 0).r; }
  vec2 windAt(vec2 xz){ vec2 w = uWindS, g = (xz - uGo) / uGs, e = min(g, 1. - g); if (uFlowOn > .5) { vec2 v = (texture2D(uWind, clamp(g, 0., 1.)).rg * 255. - 128.) * uWindScale; w = mix(w, vec2(v.x, -v.y), smoothstep(0., .05, min(e.x, e.y))); } return w; }
  uniform sampler3D uNoise;
  float patchy(vec2 xz){ vec2 q = xz - uGone; return smoothstep(.5, .78, .6 * textureLod(uNoise, vec3(q / 760., .37), 0.).g + .4 * textureLod(uNoise, vec3(q.yx / 310., .81), 0.).g); } // drier spots, which the flow draws out into gaps between fingers
  float swell(vec2 xz){ vec2 q = xz - uGone; return (textureLod(uNoise, vec3(q / 2900., .21), 0.).r - .5) + .6 * (textureLod(uNoise, vec3(q.yx / 1300., .63), 0.).r - .5); } // fog arrives in long waves, not as a level sheet
`;
/* San Francisco's own fog over a point: how high it reaches (m), and how surely there is some */
const SIM = `
  uniform sampler3D uVolA, uVolB; uniform float uVHa, uVHb, uMixT, uEX, uCityOn;
  vec2 simFog(vec2 q){
    float top = 0., most = 0.; for (int k = 0; k < 14; k++) { float z = 25. + 40. * float(k), y = z * uEX, v = mix(y < uVHa ? textureLod(uVolA, vec3(q, y / uVHa), 0.).r : 0., y < uVHb ? textureLod(uVolB, vec3(q, y / uVHb), 0.).r : 0., uMixT); most = max(most, v); top = max(top, (z + 20.) * smoothstep(.02, .12, v)); }
    return vec2(top, smoothstep(.04, .25, most));
  }`;
/* R depth of the cool air (m), GB its speed (m/s, x and z), A how far the height at which it turns to cloud has risen by drying (m) */
const step = (deckFn) => HEAD + SIM + deckFn + `
  uniform vec2 uGrab; uniform float uFresh, uDt, uDry;
  vec4 cell(ivec2 p){ return texelFetch(uS, clamp(p, ivec2(0), ivec2(N - 1)), 0); }
  vec4 arrives(vec2 xz, float g){
    vec4 d = deckAt(xz, 260. / uPix); float c = smoothstep(.03, .3, d.r); vec2 q = (xz - uGo) / uGs, e = min(q, 1. - q); float in_ = uCityOn * smoothstep(0., .03, min(e.x, e.y));
    if (in_ > 0.) { // San Francisco: where fog is and how high it reaches is the city's own simulation, column by column
      vec2 f = simFog(q); float top = f.x, w = f.y;
      d.a = mix(d.a, top, in_); c = mix(c, w, in_); return vec4(max(d.a + 20. * swell(xz) * w - g, 0.) * mix(1., w, in_), windAt(xz), (1. - c) * 350. + 110. * patchy(xz)); }
    return vec4(max(d.a + 34. * swell(xz) - g, 0.), windAt(xz), (1. - c) * 350. + 110. * patchy(xz)); }
  vec4 between(vec2 q){ q -= .5; vec2 f = fract(q); ivec2 i = ivec2(floor(q)); return mix(mix(cell(i), cell(i + ivec2(1, 0)), f.x), mix(cell(i + ivec2(0, 1)), cell(i + ivec2(1, 1)), f.x), f.y); }
  float slope(float a, float ha, float ga, float b, float hb, float gb){ return (hb < .5 && gb > a) || (ha < .5 && ga > b) ? 0. : b - a; } // a dry hillside does not push
  void main(){
    ivec2 at = ivec2(gl_FragCoord.xy), p = at + ivec2(uGrab); vec2 xz = uRectS.xy + (vec2(at) + .5) * CELL; float g = ground(at); vec4 r = arrives(xz, g);
    if (uFresh > .5 || any(lessThan(p, ivec2(0))) || any(greaterThanEqual(p, ivec2(N)))) { gl_FragColor = r; return; }
    vec4 c = cell(p), l = cell(p - ivec2(1, 0)), q = cell(p + ivec2(1, 0)), u = cell(p - ivec2(0, 1)), d = cell(p + ivec2(0, 1));
    if (any(notEqual(at, p))) { gl_FragColor = c; return; } // the window has moved: only carried over
    float k = uDt / CELL, gw = ground(at - ivec2(1, 0)), gr = ground(at + ivec2(1, 0)), gu = ground(at - ivec2(0, 1)), gd = ground(at + ivec2(0, 1));
    float ul = .5 * (l.g + c.g), ur = .5 * (c.g + q.g), vu = .5 * (u.b + c.b), vd = .5 * (c.b + d.b); // what flows through the four sides
    float h = c.r + k * ((ul > 0. ? l.r : c.r) * ul - (ur > 0. ? c.r : q.r) * ur + (vu > 0. ? u.r : c.r) * vu - (vd > 0. ? c.r : d.r) * vd); h = max(h, 0.);
    vec4 b = between(vec2(p) + .5 - c.gb * k); vec2 v = b.gb; float dry = b.a;
    v += .08 * (l.gb + q.gb + u.gb + d.gb - 4. * c.gb);
    float e = g + c.r, ex = .5 * (slope(gw + l.r, l.r, gw, e, c.r, g) + slope(e, c.r, g, gr + q.r, q.r, gr)), ez = .5 * (slope(gu + u.r, u.r, gu, e, c.r, g) + slope(e, c.r, g, gd + d.r, d.r, gd));
    v -= k * .25 * vec2(ex, ez); // cool air under warm air: a fortieth of its weight counts
    v += (windAt(xz) - v) * min(uDt / 400., 1.); float sp = length(v); v /= 1. + uDt * .012 * sp / max(h, 3.); v *= min(1., 15. / max(length(v), 1e-3));
    vec2 m = min(vec2(at), vec2(float(N - 1)) - vec2(at)); h *= 1. - .002 * uDt * (1. - smoothstep(0., 20., r.r)); float edge = 1. - smoothstep(0., 14., min(m.x, m.y)), low = clamp(r.r / 90., 0., 1.);
    float in_ = max(edge * .3, .003 * low) * uDt; h += (r.r - h) * in_; dry += (r.a - dry) * min(in_ * 2., 1.);
    dry = min(dry + uDt * uDry * (1. + sp / 5.) * min(1600. / max(h * h, 100.), 6.) * (.4 + 1.6 * textureLod(uNoise, vec3((xz - v * uTS) / 700., .4), 0.).g), 900.); // thin and fast air mixes with the dry air above
    gl_FragColor = vec4(h, v, dry);
  }`;
/* what the march reads: R water, as in the deck, G the cloud's lower edge (m), B light, A its top (m) */
const SHOW = HEAD + SIM + `
  uniform vec3 uSunS; uniform float uBaseM, uWispy, uBulge;
  vec4 at(ivec2 p){ return texelFetch(uS, clamp(p, ivec2(0), ivec2(N - 1)), 0); }
  float frayed(vec2 xz){ return .55 * textureLod(uNoise, vec3(xz / 900., .47), 0.).g + .45 * textureLod(uNoise, vec3(xz.yx / 420., .13), 0.).g; }
  float torn(vec2 xz, vec2 v){ // threads that go along with the flow: two copies, each carried for a while and faded out before it is stretched too far
    float x = uTS / 14., a = fract(x), b = fract(x + .5), w = 1. - abs(2. * a - 1.); return mix(frayed(xz - v * b * 14. + 91. * floor(x + .5)), frayed(xz - v * a * 14. + 57. * floor(x)), w); }
  float hollow(float fray, float deep){ return uBulge * min(60., .55 * deep) * (1. - smoothstep(.3, .7, fray)); } // billows: how far the top lies below the smooth one
  float top(ivec2 p){ vec4 s = at(p); return ground(p) + s.r - hollow(torn(uRectS.xy + (vec2(p) + .5) * CELL, s.gb), s.r); }
  void main(){
    ivec2 p = ivec2(gl_FragCoord.xy); vec4 s = at(p); float g = ground(p), t = 0., w = 0.;
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { float k = (i == 0 ? 2. : 1.) * (j == 0 ? 2. : 1.); t += k * at(p + ivec2(i, j)).r; w += k; } float hs = t / w; t = g + hs;
    float lo = max(uBaseM + s.a, g), deep = max(t - lo, 0.);
    float water = min(deep / 80., 1.5), fray = torn(uRectS.xy + gl_FragCoord.xy * CELL, s.gb); float veil = smoothstep(-.1, .8, 1.2 * water + 1.5 * uWispy * (fray - .5)); water *= veil * veil * veil; t -= hollow(fray, deep); // thin fog tears into threads, thick fog only gets hollows
    vec2 q = (uRectS.xy + gl_FragCoord.xy * CELL - uGo) / uGs; float own = uCityOn > .5 && all(greaterThan(q, vec2(0.))) && all(lessThan(q, vec2(1.))) ? 1. - simFog(q).y : 1.; // where the city's simulation has fog itself, that is drawn
    vec2 gr = vec2(top(p + ivec2(1, 0)) - top(p - ivec2(1, 0)), top(p + ivec2(0, 1)) - top(p - ivec2(0, 1))) / (2. * CELL); vec3 n = normalize(vec3(-gr.x, .8, -gr.y));
    float lit = mix(1., clamp(dot(n, uSunS) / max(uSunS.y, .15), .2, 1.7), .9);
    gl_FragColor = vec4(own * water * smoothstep(0., 6., deep) * (1. - smoothstep(60., 220., s.a) * (1. - .85 * smoothstep(50., 160., hs))), min(lo, t), lit, t);
  }`;
/// For the march: the deck where the sheet is known is the sheet, with the deck's own billows on it. bAt: the lower edge here, in the place of the one height of the deck
export const SPILL_MARCH = `
  uniform sampler2D uSpA, uSpB; uniform vec4 uSpR; uniform float uSpOn, uSpT; float bAt = 0., spK = 0.; vec4 spS = vec4(0.); // spS, spK: the sheet over the city and its share. There the simulation's own fog stays as it is, and the sheet adds what runs out of it
  vec4 deckSky(vec2 xz, float t);
  vec4 deckAt(vec2 xz, float t){
    vec4 d = deckSky(xz, t); bAt = uBaseM; spK = 0.; if (uSpOn < .001) return d; vec2 u = (xz - uSpR.xy) / uSpR.zw, m = min(u, 1. - u); float k = uSpOn * smoothstep(.01, .07, min(m.x, m.y)); if (k <= 0.) return d;
    float l = max(log2(max(t * uPix, 1.) / ${SPILL.cell}.), 0.); vec4 s = mix(textureLod(uSpA, u, l), textureLod(uSpB, u, l), uSpT), a = deckSky(xz, max(t, 420. / uPix)); float deep = s.a - s.g;
    s.a += clamp(d.a - a.a, -.45 * deep, .45 * deep); s.r *= clamp(d.r / max(a.r, .05), .5, 1.5); s.b *= d.b;
    vec2 e = min(xz - uGo, uGo + uGs - xz); float city = uCityOn * smoothstep(0., 600., min(e.x, e.y)); spS = s; spK = k * city; k *= 1. - city;
    bAt = mix(uBaseM, s.g, k); return mix(d, vec4(s.r, d.g, s.b, s.a), k);
  }
  float under(float h);
  /// The sheet over the city, on a piece of a ray at the height z: x what it adds to tau, y the water over it, z that of its whole column
  vec3 sheetAt(float z, float hw, float pn){ float H = max(spS.a + pn * min(80., .8 * (spS.a - spS.g)) - spS.g, 12.), tot = spS.r * uTau * spK; return vec3(tot * clamp(1. + pn * .8, .2, 2.) * (under((z + hw - spS.g) / H) - under((z - hw - spS.g) / H)) / (2. * hw), tot * (1. - under((z - spS.g) / H)), tot); }
`;

/// env: { THREE, quad, ortho, U, deck } of fog2.js; landAt(x, z): the ground in metres, NaN where it is not known; landVersion(): another number when more of it has come.
export function createSpill({ THREE, quad, ortho, U, deck, deckFn, landAt, landVersion = () => 0, params = () => ({}) }) {
  const { n, cell, dt, warm, jump } = SPILL, W = n * cell, land = new Float32Array(n * n), spare = new Float32Array(n * n);
  const tex = new THREE.DataTexture(land, n, n, THREE.RedFormat, THREE.FloatType); tex.minFilter = tex.magFilter = THREE.NearestFilter;
  const mk = (o) => new THREE.WebGLRenderTarget(n, n, { depthBuffer: false, format: THREE.RGBAFormat, wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping, ...o });
  const flow = [0, 1].map(() => mk({ type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter })), show = [0, 1].map(() => mk({ type: THREE.HalfFloatType, magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true }));
  Object.assign(U, { uSpA: { value: show[0].texture }, uSpB: { value: show[1].texture }, uSpR: { value: new THREE.Vector4(0, 0, W, W) }, uSpOn: { value: 0 }, uSpT: { value: 0 } });
  const S = { ...U, uS: { value: null }, uG: { value: tex }, uRectS: U.uSpR, uWindS: { value: new THREE.Vector2() }, uTS: { value: 0 }, uGone: { value: new THREE.Vector2() }, uGrab: { value: new THREE.Vector2() }, uFresh: { value: 1 }, uDt: { value: dt }, uDry: { value: .35 }, uWispy: { value: 1 }, uBulge: { value: 1 }, uSunS: U.uKey };
  const stepS = quad(step(deckFn), S), showS = quad(SHOW, S);
  let cur = 0, face = 0, at = null, seen = -1, highest = 0, off = false, done = 0, last = 0, due = 0;
  const pass = (renderer, scene, target) => { renderer.setRenderTarget(target); renderer.render(scene, ortho); };
  /// The land under the window, whose corner lies at cell (i, j); what was there already is moved over.
  function lay(i, j) {
    const old = at && seen === landVersion() ? at : null, di = old ? i - old[0] : n, dj = old ? j - old[1] : n; highest = 0;
    for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) {
      const p = a + di, q = b + dj; let y = p >= 0 && q >= 0 && p < n && q < n ? land[q * n + p] : NaN;
      if (y !== y) { y = landAt((i + a + .5) * cell, (j + b + .5) * cell); y = y > 0 ? y : 0; } spare[b * n + a] = y; if (y > highest) highest = y;
    }
    land.set(spare); tex.needsUpdate = true; seen = landVersion(); U.uSpR.value.set(i * cell, j * cell, W, W); at = [i, j]; return [di, dj];
  }
  function one(renderer, grab) { S.uS.value = flow[cur].texture; S.uGrab.value.set(...grab); pass(renderer, stepS, flow[cur ^ 1]); cur ^= 1; S.uFresh.value = 0; }
  return {
    /// Before the march. cam: where the middle of the window belongs; now: ms; wind: m/s to the east and to the north. -> true while it changes
    frame(renderer, cam, now, wind) {
      if (off) return false;
      const i = Math.round(cam.x / cell - n / 2), j = Math.round(cam.z / cell - n / 2); let moved = null;
      if (!at || Math.max(Math.abs(i - at[0]), Math.abs(j - at[1])) > jump || seen !== landVersion()) moved = lay(i, j);
      const low = U.uBaseM.value < highest && deck.on; if (!low) { U.uSpOn.value = 0; done = 0; return false; } // the clouds are above every hill
      const P = params(); S.uDry.value = .35 / (P.hillFar || 1); S.uWispy.value = P.hillWisp ?? 1; S.uBulge.value = P.hillBulge ?? 1; S.uWindS.value.set(wind[0], -wind[1]); let go = 0;
      if (!done || (moved && Math.abs(moved[0]) >= n)) { S.uFresh.value = 1; done = 0; last = now; due = 0; } else if (moved) one(renderer, moved);
      due += Math.min((now - last) / 1000, .25); last = now; if (done < warm) go = 12; else if (due >= dt) { go = 1; due %= dt; }
      for (let k = 0; k < go; k++) { S.uTS.value += dt; S.uGone.value.addScaledVector(S.uWindS.value, dt); one(renderer, [0, 0]); done++; }
      if (go || moved) { S.uS.value = flow[cur].texture; if (done >= warm && !moved) face ^= 1; for (const k of done < warm || moved ? [0, 1] : [face ^ 1]) pass(renderer, showS, show[k]); U.uSpA.value = show[face].texture; U.uSpB.value = show[face ^ 1].texture; }
      U.uSpT.value = done < warm ? 0 : Math.min(due / dt, 1); U.uSpOn.value = Math.min(1, U.uSpOn.value + (done < warm / 3 ? 0 : .02)); return true;
    },
    /// On or off at once, for comparing
    show(v) { off = !v; U.uSpOn.value = v && done >= warm ? 1 : 0; },
    get highest() { return highest; }, state: S, rts: [...flow, ...show],
    dispose() { flow.concat(show).forEach((t) => t.dispose()); tex.dispose(); },
  };
}
