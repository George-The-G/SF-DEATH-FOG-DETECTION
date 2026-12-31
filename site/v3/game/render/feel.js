/** How fast it looks: the follow cam at speed and the blur over the whole picture. Drawing only; the simulation never reads any of it.
      FEEL: the sliders of the Camera screen, each 0 (off) to 1.5, 1 as designed; the two timings run from quick to slow (timeOf). What stands here is what everybody starts with, set by George on his phone (2026-12-29); LIKED is the same for his Camera angle, Field of view and Distance.
      blur = createSpeedBlur({ THREE, renderer, camera }); blur.draw(riders)   // last of all, over the finished picture of whichever page drew it
    The picture comes without depth, so the blur works it out from what a road looks like: a flat street under the lens and walls some metres to either side. What is far
    ahead therefore stays sharp, the asphalt under the lens and the roadside run, and the riders (`riders`: spots in drawn space) are left sharp like in a film shot at their own speed.
    camera.userData.rush, left by camera.js, says how much. */
export const FEEL = { rush: 1.05, blur: 1, shake: 0.5, wind: 1.5, ahead: 0.5, bank: 0.65, slide: 0.65, turnTime: 1, headTime: 1 }, LIKED = { tilt: -0.7, lens: 0.8, reach: -0.8 }, FEEL_KEYS = Object.keys(FEEL), FEEL_MOST = 1.5;
/** How many times as long the new camera (camera.setFollow) takes over a turn or a change of height as its first preview did, from the slider: half at 0, the same at 0.5, twice at 1 (where it starts), four times at 1.5. */
export const timeOf = (v) => 2 ** (2 * (v - 0.5));
/** Choices with everything missing or odd made good. */
export const feelOf = (f) => Object.fromEntries(FEEL_KEYS.map((k) => [k, typeof f?.[k] === 'number' && Number.isFinite(f[k]) ? Math.min(FEEL_MOST, Math.max(0, f[k])) : FEEL[k]]));

/* The follow cam at 50 mph, read off films of downhill skaters: at hip height, close, a very wide lens, the street running to a point a little above the middle and the rider under it.
   up and back in drawn metres, there `soon` times earlier than 50 (`upright`: more of both on a phone held up, where he would hide the street), look = height over the board it is aimed at, tall and wide = the lens at most (degrees). */
export const FAST = { full: 22.35, bend: 1.1, up: 1.15, back: 2.8, look: 0.7, lens: 62, tall: 112, wide: 128, soon: 1.4, upright: 0.45,
  see: 1.1, seeMost: [0.35, 0.8], bear: 1.2, straight: 0.12, road: 0.5, lean: 0.5, gentle: 0.35, held: [0.1, 0.55], turns: 0.12, settle: 2.2, lead: 1, bearMost: 0.9, corner: [0.35, 1], round: 0.8, bank: 0.32, bankMost: 0.15, // see = seconds ahead the view turns to, never moving the rider further than this share of the way to the edge, on a straight and in a hairpin; bear = how much of the way to where the turn takes them in a moment; straight = what is left of it all on a straight; corner = turning this fast (rad/s) for a while is a bend too. From the road (render/bend.js): road = the share a bend brings by itself, early and gently; their lean into it brings the rest, all of it at `lean` (of a full carve), and in a bend that is not sharp up to `gentle`. Following the skater (camera.setFollow): their lean opens the view from nothing at held[0] to all of it at held[1], held for about 1/`settle` s so that weaving cancels out, and only while they turn that way (all of it from `turns` rad/s); bear = the turn of the next `lead` s, at most `bearMost` rad; round = how far it swings round him in a hairpin (rad); bank = share of the real lean, and most (rad)
  steep: [1.2, 3], warp: 7, // m/s2 gained from the hill where the rush of a very steep street begins, and where it is whole; it opens the lens this much. Nothing else happens at any one speed: all of it grows evenly
  room: 1.7, touch: 1.5, inSlide: 0.25, // the player's own Distance and a slide bring the lens no nearer to the middle of the rider than about `room`, and nothing, a wall behind him neither, nearer than `touch`: from there it goes up over him. In a slide both are this much less, times the slider Slide zoom
  head: { usual: 1.3, down: -0.65, up: 0.35, cam: 0.6, look: 0.4, rate: 3, hold: 0.5 } }; // following the skater, in drawn m: how high their head is riding easy (a tuck is about 0.65 under that, braking 0.3 over), how far off that is followed, the share the camera and the point it looks at go along, and how quickly (1/s); hold = s after a push before the height is followed again
/** How far the view has gone from the ordinary place behind him to the film's, 0 to 1, without a corner anywhere on the way. */
export const nearing = (x) => x / (1 + Math.max(0, x) ** 6) ** (1 / 6);
/** How much of a rush gaining speed like this (m/s2) is. */
export const steepAt = (a) => { const k = Math.min(1, Math.max(0, (a - FAST.steep[0]) / (FAST.steep[1] - FAST.steep[0]))); return k * k * (3 - 2 * k); };
/* What shakes the picture: never speed, only what the board and the road do to him. Turns of the picture in radians at their most, with the slider Shake at 1. */
export const SHAKE = { grip: 0.006, slide: 0.004, balance: 0.03, rough: 0.012, off: 0.5 }; // off = how rough it is beside the street
/** Each 0 to 1. s.near: how near the wheels are to letting go in a carve, s.wobble: how near he is to losing his balance (both from the ride, skater/player2.js), s.rough: how rough the road is under him; no road says so yet, so it is 0 on every street. */
export function trouble(s, out = {}) {
  const c = (v) => Math.min(1, Math.max(0, v || 0)), v = s.speed || 0, down = s.air > 0.05 ? 0 : 1, sliding = c(Math.abs(s.slide || 0) / 0.6) * c((v - 2) / 6);
  out.grip = down * c(s.near) * (1 - sliding); out.slide = down * sliding; out.balance = c(s.wobble) * c(v / 4); out.rough = down * c(s.rough) * c(v / 10); return out;
}
/** 0 at a standstill, 0.26 at 15 mph, 0.57 at 30, 1 at 50. */
export const paceAt = (v) => Math.min(1.25, (Math.max(0, (v || 0) - 0.45) / (FAST.full - 0.45)) ** FAST.bend);

export const RIDERS = 5; // as many are kept sharp: you and those beside you
const BLUR = { shutter: 0.034, wall: 4.5, most: 0.1, from: 0.12 }; // s the picture is exposed, m to the walls, longest smear as a share of the height, pace it starts at
const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const FS = `precision highp float; varying vec2 vUv;
  uniform sampler2D uTex; uniform vec2 uTan; uniform vec3 uMove, uUp, uSide, uAlong; uniform float uHigh, uWall, uMost, uAmt, uWay, uGrain; uniform vec4 uWho[${RIDERS}];
  float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + 1.), f.x), f.y); }
  float who(vec2 uv){ float m = 0.; for (int i = 0; i < ${RIDERS}; i++) { vec4 w = uWho[i]; if (w.z > 0.) m = max(m, 1. - smoothstep(.75, 1.2, length((uv - w.xy) / w.zw))); } return m; }
  void main(){
    vec3 p = vec3((vUv * 2. - 1.) * uTan, -1.);
    float down = -dot(uUp, p) / uHigh, near = max(down, abs(dot(uSide, p)) / uWall);              // one over the distance: the street, or a wall
    vec2 flow = (uMove.xy + p.xy * uMove.z) * near / uTan * .5;                                      // how far this spot of the picture moves while it is exposed
    vec2 tall = vec2(uTan.x / uTan.y, 1.); float len = length(flow * tall), keep = who(vUv);
    flow *= (uMost * (1. - exp(-len / uMost))) / max(len, 1e-5) * (1. - keep);
    vec3 c = texture2D(uTex, vUv).rgb;
    if (length(flow * tall) > .0012) {
      float at = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))); vec4 sum = vec4(c, 1.) * .5;
      for (int i = 0; i < 12; i++) { vec2 q = vUv + flow * ((float(i) + at) / 12. - .5); float w = 1. - who(q); sum += vec4(texture2D(uTex, clamp(q, 0., 1.)).rgb, 1.) * w; }
      c = sum.rgb / sum.a;
      vec2 split = flow * .1 * uAmt; c.r = mix(c.r, texture2D(uTex, clamp(vUv + split, 0., 1.)).r, .3 * uAmt); c.b = mix(c.b, texture2D(uTex, clamp(vUv - split, 0., 1.)).b, .3 * uAmt);
    }
    if (down > 0.) { // the grain of the asphalt, drawn out along the way
      float t = 1. / down, side = dot(uSide, p) * t, along = dot(uAlong, p) * t;
      float g = noise(vec2(side * 16., (along + uWay) * .22)) * .6 + noise(vec2(side * 41., (along + uWay) * .4)) * .4 - .5;
      c *= 1. + g * uGrain * smoothstep(.12, .5, down) * (1. - smoothstep(3.5, 6., abs(side))) * (1. - keep);
    }
    vec2 e = vUv * 2. - 1.; c *= 1. - .16 * uAmt * smoothstep(.55, 1.9, dot(e, e));
    gl_FragColor = vec4(c, 1.);
  }`;

export function createSpeedBlur({ THREE, renderer, camera }) {
  const uni = { uTex: { value: null }, uTan: { value: new THREE.Vector2(1, 1) }, uMove: { value: new THREE.Vector3() }, uUp: { value: new THREE.Vector3() }, uSide: { value: new THREE.Vector3() }, uAlong: { value: new THREE.Vector3() },
    uHigh: { value: 1 }, uWall: { value: BLUR.wall }, uMost: { value: BLUR.most }, uAmt: { value: 0 }, uWay: { value: 0 }, uGrain: { value: 0 }, uWho: { value: Array.from({ length: RIDERS }, () => new THREE.Vector4()) } };
  const mat = new THREE.ShaderMaterial({ uniforms: uni, vertexShader: VS, fragmentShader: FS, depthTest: false, depthWrite: false, toneMapped: false });
  const geo = new THREE.PlaneGeometry(2, 2), quad = new THREE.Mesh(geo, mat), scene = new THREE.Scene(), flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), size = new THREE.Vector2(), zero = new THREE.Vector2(), v = new THREE.Vector3(), up = new THREE.Vector3(), side = new THREE.Vector3(), back = new THREE.Quaternion();
  quad.frustumCulled = false; scene.add(quad); let copy = null, made = null;
  const over = () => { const clear = renderer.autoClear, target = renderer.getRenderTarget(); renderer.autoClear = false; renderer.setRenderTarget(null); renderer.render(scene, flat); renderer.setRenderTarget(target); renderer.autoClear = clear; };
  const room = () => { renderer.getDrawingBufferSize(size); const w = Math.floor(size.x), h = Math.floor(size.y); if (!copy || copy.image.width !== w || copy.image.height !== h) { copy?.dispose(); copy = new THREE.FramebufferTexture(w, h); copy.minFilter = copy.magFilter = THREE.LinearFilter; copy.generateMipmaps = false; uni.uTex.value = copy; } };
  return {
    /** riders: [{ x, y, z }], the middle of each in drawn space, the player first. True when it drew. */
    draw(riders = []) {
      const r = camera.userData.rush, amt = r ? Math.min(1.5, (r.blur || 0) * Math.max(0, (r.pace || 0) - BLUR.from) / (1 - BLUR.from)) : 0; if (!(amt > 0.01)) return false;
      const speed = Math.hypot(r.vx, r.vz); if (!(speed > 0.5)) return false;
      room();
      renderer.copyFramebufferToTexture(zero, copy);
      const tan = Math.tan(camera.fov * Math.PI / 360); uni.uTan.value.set(tan * camera.aspect, tan); back.copy(camera.quaternion).invert();
      v.set(r.vx / speed, r.slope || 0, r.vz / speed).normalize(); side.set(-r.vz / speed, 0, r.vx / speed); up.crossVectors(side, v); if (up.y < 0) up.negate();
      uni.uSide.value.copy(side).applyQuaternion(back); uni.uUp.value.copy(up).applyQuaternion(back); uni.uAlong.value.copy(v).applyQuaternion(back);
      uni.uMove.value.copy(uni.uAlong.value).multiplyScalar(-speed * BLUR.shutter * amt); uni.uHigh.value = Math.max(0.5, r.high || 1.4);
      uni.uMost.value = BLUR.most * Math.min(1.4, 0.35 + 0.65 * amt); uni.uAmt.value = Math.min(1, amt); uni.uGrain.value = 0.3 * Math.min(1, amt); uni.uWay.value = (r.way || 0) % 4096;
      for (let i = 0; i < RIDERS; i++) {
        const q = riders[i], out = uni.uWho.value[i]; if (!q) { out.set(0, 0, 0, 0); continue; }
        v.set(q.x, q.y, q.z).applyMatrix4(camera.matrixWorldInverse); const d = -v.z; if (d < 0.5) { out.set(0, 0, 0, 0); continue; }
        out.set(v.x / d / uni.uTan.value.x * 0.5 + 0.5, v.y / d / tan * 0.5 + 0.5, 1.2 / d / uni.uTan.value.x * 0.5, 1.3 / d / tan * 0.5);
      }
      over(); return true;
    },
    /** Its shader, made before anyone is fast: a phone stood still for a quarter of a second when the blur first came. To be called once, right after a picture; nothing is drawn. -> { left: how many are still being made }, null where that cannot be done beside the pictures. */
    early() { if (made || renderer.gpu?.name !== 'webgpu') return made; made = mat.userData.ahead = { left: 0, seen: false }; room(); over(); delete mat.userData.ahead; return made; },
    dispose() { copy?.dispose(); geo.dispose(); mat.dispose(); },
  };
}
