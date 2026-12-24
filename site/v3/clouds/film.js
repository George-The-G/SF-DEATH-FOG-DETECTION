/* "Film" clouds: the way big games draw them (Horizon's Nubis, Frostbite), fed with the measured field of skydeck.js instead of made-up weather.
   - Shape: the measured water, base and top say where cloud is and how much. Round domes push the top up and the base down in the same place, as rising air does, so the
     cloud has relief from above and from below; finer noise eats its edges and drifts with the wind simulation.
   - Light: a short second march from every sample toward the sun (or moon) shades the relief; the wide two-stream light of skydeck.js does the rest.
   - Cost: few samples with a new random start on every frame, averaged over time. The history is moved with the camera AND with the wind, so it stays sharp while clouds drift.
   fog2.js runs it through `tech`: march = GLSL put in the place of MARCH, create(env).frame(f) = what to draw on a frame. */

export const FILM_MARCH = `
    float hd = length(rd.xz), t = t0, len = t1 - t0, dMin = uFine3, dt = 0., grow = 1.; bool inside = false; int left = uSteps;
    float lvl = rd.y > 0. ? 1. - smoothstep(.02, .08, rd.y) : 1. - smoothstep(.004, .02, -rd.y), fA = mix(.6 * FARM, 3000., lvl), fB = mix(FARM, 17000., lvl);
    if (low) for (int i = 0; i < 160; i++) {
      if (left <= 0 || t >= t1) break;
      float big = max(70., t * .035), small = max(dMin, t * .015);
      if (!inside) { // clear air: long steps until there is cloud, then one step back
        float wet = filmWet(ro + rd * (t + big * jit), t);
        if (wet <= 0.) { t += big; continue; }
        inside = true; t = max(t - big * .5, t0);
      }
      dt = min(small * grow * (1. + 1.6 * (1. - T)), t1 - t); grow *= 1.085; float tm = t + dt * jit; left--;
      if (!hiDone && tm > tH) { C += T * aH * LH; T *= 1. - aH; hiDone = true; }
      vec3 p = ro + rd * tm; float foot = max(tm * uPix, .3 * dt), tAb, tot, wc, sg = filmAt(p, tm, foot, true, tAb, tot, wc);
      if (sg <= 1e-6) { t += dt; if (filmWet(ro + rd * t, t) <= 0.) inside = false; continue; }
      float tau = sg * dt * uTauLen * uDens3, a = (1. - exp(-tau)) * (1. - smoothstep(fA, fB, tm - t0));
      if (T * a > .002) {
        float ts = 0., q0 = 0., x1, x2, x3; // what stands between this sample and the sun, near by
        for (int k = 0; k < 4; k++) { if (k >= uSunN) break; float q1 = k == 0 ? 25. : q0 * 2.4, qm = .5 * (q0 + q1); ts += filmAt(p + uKey3 * qm * vec3(1., uEX, 1.), tm, max(foot, .3 * (q1 - q0)), false, x1, x2, x3) * (q1 - q0); q0 = q1; }
        ts *= uDens3; float lit = .62 * exp(-ts * .34) + .38 * exp(-ts * .07); // light that came straight, and light that was scattered on the way
        lit = mix(1., clamp(1.75 * lit, .12, 1.7), uShadow);
        vec3 L = lightIn(tAb * uDens3, tot * uDens3, lit, .5 + .5 * rd.y, wc);
        L *= pow(1. + dot(L * L, vec3(.26)) * dot(L * L, vec3(.26)), -.25);
        L = mix(L, hz, 1. - exp(-hazePath(ro.y, rd.y, tm) / 45000.));
        C += T * a * L; WD += T * a * tm;
      }
      T *= 1. - a; t += dt; if (T < .02) break;
      if (left <= 0) { float r = exp(-sg * min(t1 - t, 1200.) * uTauLen * uDens3 * .5 * (1. - smoothstep(.25, .6, T))), b = (1. - r) * (1. - smoothstep(fA, fB, t - t0)); C *= 1. + T * b / max(1. - T, .05); WD *= 1. + T * b / max(1. - T, .05); T *= 1. - b; } // out of samples inside a cloud: what is behind it looks like what is in front
    }
`;

/* the functions the march needs; after skydeck.js SUMC */
export const FILM_FUN = `
  uniform float uFine3, uRelief, uWisp; uniform int uSunN; uniform vec3 uKey3;
  float filmWet(vec3 p, float t){ // is there cloud near here? The coarse field with room for the relief
    float z = p.y / uEX; vec4 k = deckAt(p.xz, max(t, 40. / uPix)); float b = uBaseM < 30. ? -1. : uBaseM - 90. * uRelief, wc = inCity(p.xz), d = z > b && z < k.a + 110. * uRelief + 20. ? k.r - .002 : 0.;
    if (wc > .5) { vec2 g = (p.xz - uGo) / uGs; float dz = 60. * uRelief * uEX; d = 0.;
      for (int s = -1; s <= 1; s++) { float va = (p.y + float(s) * dz) / uVHa; if (va > 0. && va <= 1.) d = max(d, texture(uVolA, vec3(g, va)).r); float vb = (p.y + float(s) * dz) / uVHb; if (uMixT > .001 && vb > 0. && vb <= 1.) d = max(d, texture(uVolB, vec3(g, vb)).r); }
      d -= .004; }
    return d;
  }
  float filmAt(vec3 p, float t, float foot, bool fine, out float tAb, out float tot, out float wc){ // extinction per metre; tAb: cloud over this point, tot: of the whole column
    vec4 dk = deckAt(p.xz, foot / uPix); float z = p.y / uEX; tAb = tot = 0.; wc = uCityOn * inCity(p.xz) * (1. - smoothstep(560., 600., z));
    if (dk.r < .002 && wc <= 0.) return 0.;
    vec3 qn = vec3(p.x - uNoff.x, z * 1.3, p.z - uNoff.y);
    float far = 1. - smoothstep(9000., 22000., t), pn = far > 0. ? (puff3(qn, foot) - .52 + .7 * (textureLod(uNoise, qn.zxy / 1700., 0.).r - .5)) * far : 0.;
    float mid = .5 * (uBaseM + dk.a), s = clamp((z - mid) / 70., -1., 1.), zs = z - s * pn * uRelief * (s > 0. ? 170. : 130.); // domes: the top goes up and the base down in the same place
    float edge = 0., sg = 0.;
    float H = max(dk.a - uBaseM, 40.), b0 = uBaseM - (uBaseM < 30. ? .3 * H : 0.), h; H = dk.a - b0; h = (zs - b0) / H;
    float thin = clamp(1. + pn * 1.3 * uRelief, .15, 2.2);
    if (wc < 1. && h > 0. && h < 1.) { tot = dk.r * uTau * thin; sg = tot * 12. * h * h * (1. - h) / H; tAb = tot * (1. - under(h)); edge = 1. - smoothstep(0., .45, min(h * 1.2, 1. - h)); }
    else if (h <= 0.) { tot = dk.r * uTau * thin; tAb = tot; }
    if (wc > 0.) {
      vec2 g = (p.xz - uGo) / uGs; float ps = zs * uEX, va = ps / uVHa, vb = ps / uVHb;
      vec3 sA = va <= 1. ? texture(uVolA, vec3(g, va)).rgb : vec3(0., 1., 1.), sB = uMixT > .001 ? (vb <= 1. ? texture(uVolB, vec3(g, vb)).rgb : vec3(0., 1., 1.)) : sA, v = mix(sA, sB, uMixT);
      float ztc = dk.a + 40., df = v.r * uSig * uEX * dk.g * thin * clamp((uTopM - uBaseM) / max(dk.a + 15. - uBaseM, 60.), .8, 3.), dc = df * (1. - smoothstep(-75., 25., zs - ztc));
      float tc = uTcS * dk.g * thin * (1. / max(v.b, .02) - 1.) / .075, tu = uTcS * dk.g * thin * (1. / max(v.g, .02) - 1.) / .075;
      sg = mix(sg, dc, wc); tot = mix(tot, tc, wc); tAb = mix(tAb, mix(min(tu, df * max(ztc - 25. - zs, 0.)), tu, smoothstep(40., 160., ztc - zs)), wc); edge = mix(edge, 1. - smoothstep(.1, .75, v.r), wc);
    }
    if (sg <= 0.) return 0.;
    float nr = 1. - smoothstep(1800., 5000., t), er = edge * uWisp; // the edges are eaten away by finer noise, drifting with the wind simulation near by
    float n = n3(qn, max(t, foot / uPix)) * .5 + .5; if (fine && nr > 0.) n += nr * .9 * nFine(vec3(p.x, z, p.z), (p.xz - uGo) / uGs);
    return sg * clamp(1. + (n - .5) * 5. * (er + .3 * uWisp), 0., 2.6); // as much is added as is taken away: the measured water stays
  }
`;

const RESOLVE = `precision highp float; varying vec2 vUv;
  layout(location = 1) out highp vec4 pc_depth;
  uniform sampler2D uNew, uNewD, uHist, uDepthR; uniform mat4 uInvProjR, uPrevVP; uniform mat3 uCamRotR; uniform vec3 uCamR, uMove; uniform float uNearR, uFarR, uW, uHas, uCam_; uniform vec2 uNewN, uFullN;
  vec4 hist(vec2 uv){ // Catmull-Rom: plain bilinear softens the picture a little more on every frame it is reused
    vec2 sz = uFullN, pos = uv * sz, c = floor(pos - .5) + .5, f = pos - c;
    vec2 w0 = f * (-.5 + f * (1. - .5 * f)), w1 = 1. + f * f * (-2.5 + 1.5 * f), w2 = f * (.5 + f * (2. - 1.5 * f)), w3 = f * f * (-.5 + .5 * f), wm = w1 + w2, o = w2 / wm, p0 = (c - 1.) / sz, p3 = (c + 2.) / sz, pm = (c + o) / sz;
    vec4 r = texture2D(uHist, vec2(pm.x, p0.y)) * wm.x * w0.y + texture2D(uHist, vec2(p0.x, pm.y)) * w0.x * wm.y + texture2D(uHist, pm) * wm.x * wm.y + texture2D(uHist, vec2(p3.x, pm.y)) * w3.x * wm.y + texture2D(uHist, vec2(pm.x, p3.y)) * wm.x * w3.y;
    float s = wm.x * w0.y + w0.x * wm.y + wm.x * wm.y + w3.x * wm.y + wm.x * w3.y; return max(r / s, 0.);
  }
  void main(){
    vec4 m1 = vec4(0.), m2 = vec4(0.); float dn = 1e9;
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 u = vUv + vec2(float(i), float(j)) / uNewN; vec4 q = texture2D(uNew, u); m1 += q; m2 += q * q; vec4 d = texture2D(uNewD, u); float dd = d.r + d.g / 255.; if (dd < .98) dn = min(dn, dd * 40000.); }
    m1 /= 9.; vec4 sig = sqrt(max(m2 / 9. - m1 * m1, 0.)), cur = texture2D(uNew, vUv);
    vec4 v = uInvProjR * vec4(vUv * 2. - 1., 1., 1.); vec3 dv = normalize(v.xyz / v.w), rd = normalize(uCamRotR * dv);
    float dpx = texture2D(uDepthR, vUv).r, t = min(dn, 40000.); if (dpx < .99999) { float vz = uNearR * uFarR / ((uFarR - uNearR) * dpx - uFarR); t = min(t, vz / dv.z); }
    vec4 c = uPrevVP * vec4(uCamR + rd * t - uMove, 1.); vec2 p = c.xy / c.w * .5 + .5; pc_depth = vec4(0.);
    if (uHas < .5 || c.w <= 0. || any(lessThan(p, vec2(0.))) || any(greaterThan(p, vec2(1.)))) { gl_FragColor = mix(cur, m1, .6); return; }
    vec4 h = hist(p), w = sig * uCam_ + .012; gl_FragColor = mix(clamp(h, m1 - w, m1 + w), cur, uW);
  }`;

export const film = {
  id: 'film', march: FILM_MARCH, fun: FILM_FUN,
  uniforms: (THREE, deck) => ({ uFine3: { value: 14 }, uRelief: { value: 1 }, uWisp: { value: .8 }, uSunN: { value: 3 }, uKey3: deck.uKey }),
  set(U, P) { U.uRelief.value = P.relief ?? 1; U.uWisp.value = P.wisp ?? .8; U.uSunN.value = P.sunSteps ?? 3; U.uFine3.value = P.fineStep ?? 14; },
  /* env: { THREE, quad, ortho, U, deck, params() } */
  create({ THREE, quad, ortho, U, deck, params }) {
    const o = { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, type: THREE.HalfFloatType };
    const mrt = (w, h) => { const r = new THREE.WebGLMultipleRenderTargets(w, h, 2, o); r.texture[1].minFilter = r.texture[1].magFilter = THREE.NearestFilter; r.texture[1].type = THREE.UnsignedByteType; return r; };
    const R = { uNew: { value: null }, uNewD: { value: null }, uHist: { value: null }, uDepthR: { value: null }, uInvProjR: U.uInvProj, uPrevVP: { value: new THREE.Matrix4() }, uCamRotR: U.uCamRot, uCamR: U.uCam, uMove: { value: new THREE.Vector3() }, uNearR: U.uNear, uFarR: U.uFar, uW: { value: 1 }, uHas: { value: 0 }, uCam_: { value: 1 }, uNewN: { value: new THREE.Vector2() }, uFullN: { value: new THREE.Vector2() } };
    const resolve = quad(RESOLVE, R), VP = new THREE.Matrix4();
    let small = null, hist = null, cur = 0, n = 0, frame = 0, size = '', at = null, key = '';
    const drop = () => { if (small) small.dispose(); if (hist) hist.forEach((h) => h.dispose()); small = hist = null; size = ''; };
    return {
      dispose() { drop(); },
      frame(f) {
        const P = params(), k = P.spread === 0 ? 1 : P.spread || 2, w = Math.max(2, Math.round(f.w)), h = Math.max(2, Math.round(f.h)), sw = Math.ceil(w / k), sh = Math.ceil(h / k), sz = `${w}x${h}/${k}`;
        if (sz !== size) { drop(); small = mrt(sw, sh); hist = [new THREE.WebGLMultipleRenderTargets(w, h, 2, o), new THREE.WebGLMultipleRenderTargets(w, h, 2, o)]; size = sz; n = 0; }
        const same = f.key === key && !f.moved; key = f.key; const full = 28; if (!same) n = Math.min(n, 9);
        const out = () => ({ tex: hist[cur].texture[0], w, h, blur: 0, phase: n >= full ? 'still (fog reused)' : same ? 'refining' : 'every frame' });
        if (n >= full) return out();
        frame = (frame + 1) % 64; const jx = ((frame * .7548776662) % 1 - .5) / sw, jy = ((frame * .5698402910) % 1 - .5) / sh; // another spot in the pixel on every frame
        U.uAA.value.set(jx, jy); f.trace(small, P.steps > 0 ? P.steps : [0, 18, 26, 40][f.tier], (frame * .61803399) % 1); U.uAA.value.set(0, 0);
        const m = f.moveNow, mv = at ? [m[0] - at[0], m[1] - at[1]] : [0, 0], far = Math.hypot(mv[0], mv[1]) > 400; at = m; if (far) n = 0; // the clouds jumped (another hour): start again
        R.uNew.value = small.texture[0]; R.uNewD.value = small.texture[1]; R.uHist.value = hist[cur].texture[0]; R.uDepthR.value = f.depth; R.uPrevVP.value.copy(VP); R.uMove.value.set(mv[0], 0, mv[1]);
        R.uHas.value = n > 0 ? 1 : 0; R.uW.value = Math.max(1 / (n + 1), 1 / full); R.uCam_.value = same ? 6 : 1.6; R.uNewN.value.set(sw, sh); R.uFullN.value.set(w, h);
        f.renderer.setRenderTarget(hist[cur ^ 1]); f.renderer.render(resolve, ortho); cur ^= 1; n++; VP.copy(f.vp);
        return out();
      },
    };
  },
};
