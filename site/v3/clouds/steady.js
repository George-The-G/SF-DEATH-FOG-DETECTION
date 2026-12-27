/* Clouds that move on every frame without being drawn anew on every frame. Each frame traces a part of the pixels, at another spot in each of them; the picture so far is carried along
   with the camera and the wind and takes the new ones in. So the work is the same on every frame, and a picture that stands still gets sharper until it is finished. */
const RESOLVE = `precision highp float; varying vec2 vUv;
  layout(location = 1) out highp vec4 pc_depth;
  uniform sampler2D uNew, uNewD, uHist, uHistD, uDepthR; uniform mat4 uInvProjR, uPrevVP; uniform mat3 uCamRotR; uniform vec3 uCamR, uMove; uniform float uNearR, uFarR, uEndR, uW, uHas, uCam_; uniform vec2 uNewN, uFullN, uSpot, uAt; uniform float uExact;
  const vec2 AROUND[8] = vec2[8](vec2(1., 0.), vec2(1.), vec2(0., 1.), vec2(-1., 1.), vec2(-1., 0.), vec2(-1.), vec2(0., -1.), vec2(1., -1.));
  vec4 hist(vec2 uv){ // Catmull-Rom: plain bilinear softens the picture a little more on every frame it is reused
    vec2 sz = uFullN, pos = uv * sz, c = floor(pos - .5) + .5, f = pos - c;
    vec2 w0 = f * (-.5 + f * (1. - .5 * f)), w1 = 1. + f * f * (-2.5 + 1.5 * f), w2 = f * (.5 + f * (2. - 1.5 * f)), w3 = f * f * (-.5 + .5 * f), wm = w1 + w2, o = w2 / wm, p0 = (c - 1.) / sz, p3 = (c + 2.) / sz, pm = (c + o) / sz;
    vec4 r = texture2D(uHist, vec2(pm.x, p0.y)) * wm.x * w0.y + texture2D(uHist, vec2(p0.x, pm.y)) * w0.x * wm.y + texture2D(uHist, pm) * wm.x * wm.y + texture2D(uHist, vec2(p3.x, pm.y)) * w3.x * wm.y + texture2D(uHist, vec2(pm.x, p3.y)) * wm.x * w3.y;
    float s = wm.x * w0.y + w0.x * wm.y + wm.x * wm.y + w3.x * wm.y + wm.x * w3.y; return max(r / s, 0.);
  }
  bool alike(float a, vec2 uv){ float b = 1. / (1.0001 - texture2D(uDepthR, uv).r); return abs(a - b) < .1 * min(a, b); }
  void main(){
    vec2 at = vUv - uSpot, cell = (floor(at * uNewN) + .5) / uNewN; // where this pixel lies in the new part, and the traced pixel next to it
    vec4 m1 = vec4(0.), m2 = m1; float dn = 1e9, nn = 0., far = 0., dpx = texture2D(uDepthR, vUv + uAt).r, a0 = 1. / (1.0001 - dpx); // a0: about the distance of what stands in the scene here
    float db = 1e9; // the clouds' distance: among neighbors that are about as far away as this place, and at the farthest neighbor. A roof next to it has only the air before it, much nearer
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
      vec2 o = vec2(float(i), float(j)) / uNewN, u = at + o; vec4 q = texture2D(uNew, u), d = texture2D(uNewD, u); float dd = d.r + d.g / 255.; dd = dd < .98 ? dd * 40000. : 1e9; m1 += q; m2 += q * q;
      if (uExact < .5) { dn = min(dn, dd); continue; }
      float a = 1. / (1.0001 - texture2D(uDepthR, cell + o + uSpot + uAt).r); if (a > far) { far = a; db = dd; }
      if (abs(a - a0) < .1 * min(a, a0)) { nn++; dn = min(dn, dd); }
    }
    if (uExact > .5 && nn < .5) dn = db;
    bool alone = nn < .5 && a0 < far; // a wire or a pole that no ray has met this time
    vec4 v = uInvProjR * vec4(vUv * 2. - 1., 1., 1.); vec3 dv = normalize(v.xyz / v.w), rd = normalize(uCamRotR * dv);
    float t0 = min(dn, 40000.), t = t0, ts = 1e6; if (dpx < uEndR) { ts = uNearR * uFarR / ((uFarR - uNearR) * dpx - uFarR) / dv.z; t = min(t, ts); } // ts: how far away the scene is
    vec4 c = uPrevVP * vec4(uCamR + rd * t - uMove, 1.); vec2 p = c.xy / c.w * .5 + .5; pc_depth = vec4(t0 / 40000., a0, 0., 1.);
    bool other = false; // something else stood here a moment ago, or right beside it
    if (uExact > .5 && uExact < 1.5) for (int k = 0; k < 8; k++) { float b = texture2D(uHistD, p + (k % 2 == 0 ? 2. : 1.) * AROUND[k] / uFullN).g; other = other || abs(b - a0) > .3 * min(a0, b); }
    if (nn > .5 && (nn < 8.5 || other)) { // the sky beside a roof is no neighbor of the roof, and where a roof has just uncovered the sky, what was there before is not kept. Whole traced pixels here: between two of them the texture mixes both
      m1 = m2 = vec4(0.);
      for (int k = 0; k < 9; k++) { vec2 u = cell + vec2(float(k % 3 - 1), float(k / 3 - 1)) / uNewN; if (alike(a0, u + uSpot + uAt)) { vec4 q = texture2D(uNew, u); m1 += q; m2 += q * q; } }
    } else if (nn < .5) {
      nn = 9.;
      if (uExact > .5 && !alone) { // sky that a tree has just uncovered, and all rays around it have met the tree: look a few steps further
        vec4 r = vec4(0.); float rn = 0.;
        for (int k = 0; k < 24 && (rn < .5 || k % 8 > 0); k++) { vec2 u = cell + (k < 8 ? 2. : k < 16 ? 4. : 8.) * AROUND[k % 8] / uNewN; if (alike(a0, u + uSpot + uAt)) { r += texture2D(uNew, u); rn++; } }
        if (rn > .5) { m1 = r / rn; m2 = m1 * m1 * nn; m1 *= nn; }
      }
    }
    m1 /= nn; vec4 sig = sqrt(max(m2 / nn - m1 * m1, 0.)), cur = texture2D(uNew, at);
    if (uExact > .5 && alone) { gl_FragColor = m1 * (1. - exp(-ts / max(t0, 1.))); return; } // the part of its neighbors' cloud that lies in front of it
    if (uHas < .5 || c.w <= 0. || any(lessThan(p, vec2(0.))) || any(greaterThan(p, vec2(1.)))) { gl_FragColor = mix(cur, m1, .6); return; }
    vec4 h = hist(p), w = other ? vec4(.012) : sig * uCam_ + .012; h = clamp(h, m1 - w, m1 + w);
    if (uExact < .5) { gl_FragColor = mix(h, cur, uW); return; }
    vec2 off = (at - cell) * uFullN; float d = dot(off, off); // a pixel takes in what was traced at its own place, its neighbors a little while things move: more would blur
    gl_FragColor = mix(h, texture2D(uNew, cell), uW * (uExact > 1.5 || !alike(a0, cell + uSpot + uAt) ? step(d, .1) : exp(-1.6 * d)));
  }`;

const HOLD = 24; // frames without a change before it counts as standing still: with the clock running the app reports a change only once per pixel of motion, and switching each time would pulse
const STRIDE = [0, 1, 3, 5, 7]; // visits all places of a coarse pixel, neighbors in time far apart
/// env: { THREE, quad, ortho, U, deck, params() } from fog2.js. o: steps for each quality level (without it the app's own), start: the samples start at random, so many frames are averaged against the grain. Without it a sample is exact, and each pixel of the picture is traced in its turn.
export function temporal({ THREE, quad, ortho, U, params }, { steps = null, start = false } = {}) {
  const o = { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, type: THREE.HalfFloatType };
  const mrt = (w, h) => { const r = new THREE.WebGLMultipleRenderTargets(w, h, 2, o); r.texture[1].minFilter = r.texture[1].magFilter = THREE.NearestFilter; r.texture[1].type = THREE.UnsignedByteType; return r; };
  const R = { uNew: { value: null }, uNewD: { value: null }, uHist: { value: null }, uHistD: { value: null }, uDepthR: { value: null }, uInvProjR: U.uInvProj, uPrevVP: { value: new THREE.Matrix4() }, uCamRotR: U.uCamRot, uCamR: U.uCam, uMove: { value: new THREE.Vector3() }, uNearR: U.uNear, uFarR: U.uFar, uEndR: U.uEnd, uW: { value: 1 }, uHas: { value: 0 }, uCam_: { value: 1 }, uNewN: { value: new THREE.Vector2() }, uFullN: { value: new THREE.Vector2() }, uSpot: { value: new THREE.Vector2() }, uAt: { value: new THREE.Vector2() }, uExact: { value: 0 } };
  const resolve = quad(RESOLVE, R), VP = new THREE.Matrix4();
  let small = null, hist = null, cur = 0, n = 0, frame = 0, count = 0, stood = 0, held = 0, size = '', at = null, key = '';
  const drop = () => { if (small) small.dispose(); if (hist) hist.forEach((h) => h.dispose()); small = hist = null; size = ''; };
  return {
    dispose: drop,
    frame(f) {
      const P = params(), k = P.spread === 0 ? 1 : P.spread || 2, sw = Math.max(2, Math.ceil(f.w / k)), sh = Math.max(2, Math.ceil(f.h / k)), w = sw * k, h = sh * k, sz = `${w}x${h}/${k}`;
      if (sz !== size) { drop(); small = mrt(sw, sh); hist = [0, 1].map(() => { const r = new THREE.WebGLMultipleRenderTargets(w, h, 2, o); r.texture[1].minFilter = r.texture[1].magFilter = THREE.NearestFilter; return r; }); size = sz; n = 0; }
      held = f.key === key && !f.moved ? held + 1 : 0; key = f.key; const same = held > (start ? 0 : HOLD); const full = 28; if (!same) { n = Math.min(n, 9); stood = 0; } const done = start ? n >= full : stood >= 4 * k * k;
      const W = f.depth.image.width, ex = !start && w < W ? .25 / W : 0, ey = ex * w / h; // with half the pixels the middle of one lies on a corner of four of the scene's: a little to the side, so that all look at the same one
      const out = () => ({ tex: hist[cur].texture[0], w, h, blur: 0, dist: start ? null : hist[cur].texture[1], at: ex, phase: done ? 'still (fog reused)' : same ? 'refining' : 'every frame' });
      if (done) return out();
      frame = (frame + 1) % (start ? 64 : 4 * k * k); const spot = frame * STRIDE[k] % (k * k); // another spot in the coarse pixel on every frame: anywhere, or one after the other the places of the picture's own pixels
      const jx = (start ? (frame * .7548776662) % 1 - .5 : (spot % k + .5) / k - .5) / sw, jy = (start ? (frame * .5698402910) % 1 - .5 : (Math.floor(spot / k) + .5) / k - .5) / sh;
      U.uDown.value = !same && P.starts ? 1 : 0; // other starts only for rays that come down onto the clouds
      U.uAA.value.set(jx + ex, jy + ey); f.trace(small, P.steps > 0 ? P.steps : (steps ? steps[f.tier] : f.steps), start ? (frame * .61803399) % 1 : !same ? (P.starts ? .01 + .98 * (count++ * .6180339887 % 1) : 0) : [0, .5, .25, .75][Math.floor(stood / (k * k)) % 4]); U.uAA.value.set(0, 0); U.uDown.value = 0; // standing still the samples start elsewhere each time around, which is averaged, so the steps leave no lines; within one round, and while things move, they all start alike, or neighboring pixels would differ
      const m = f.moveNow, mv = at ? [m[0] - at[0], m[1] - at[1]] : [0, 0], far = Math.hypot(mv[0], mv[1]) > 400; at = m; if (far) n = 0; // the clouds jumped (another hour): start again
      R.uNew.value = small.texture[0]; R.uNewD.value = small.texture[1]; R.uHist.value = hist[cur].texture[0]; R.uHistD.value = hist[cur].texture[1]; R.uDepthR.value = f.depth; R.uPrevVP.value.copy(VP); R.uMove.value.set(mv[0], 0, mv[1]);
      R.uHas.value = n > 0 ? 1 : 0; R.uW.value = start ? Math.max(1 / (n + 1), 1 / full) : same ? 1 / (Math.floor(stood / (k * k)) + (P.starts ? 4 : 1)) : P.starts || .75; R.uExact.value = start ? 0 : same ? 2 : 1; if (!start) { R.uSpot.value.set(jx, jy); R.uAt.value.set(ex, ey); } R.uCam_.value = same ? 6 : 1.6; R.uNewN.value.set(sw, sh); R.uFullN.value.set(w, h);
      f.renderer.setRenderTarget(hist[cur ^ 1]); f.renderer.render(resolve, ortho); cur ^= 1; n++; stood++; VP.copy(f.vp);
      return out();
    },
  };
}

/// Beta's column march (skydeck.js MARCH_SOFT), drawn that way.
export const steady = { id: 'steady', even: true, uniforms: () => ({}), create: (env) => temporal(env) };
