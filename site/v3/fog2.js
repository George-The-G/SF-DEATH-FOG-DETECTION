/* Volumetric fog (beta, ?beta=1). Two techniques behind one interface, picked by params.mode:
   - 'march': procedural ray march through a fog slab (what beta shows today).
   - 'voxel': the fog is baked into 3D textures over the whole fog grid (density in R, light reaching each voxel from above in G),
     one volume per data hour, and the screen pass samples the two hours around the shown time and blends them. The baked noise covers
     the whole grid without tiling and self-shadowing is free.
   Voxel speed-ups (each has a lab switch):
     cache  - a volume is baked once per data hour (two layer passes on the GPU) and reused while the time moves inside that hour;
     skip   - a coarse occupancy grid (320 m cells, from the data) lets rays jump over fog-free columns;
     motion - while the camera moves, the fog pass runs at half resolution with fewer steps;
     accum  - when the camera and time stand still, a few jittered full-quality passes are averaged, then the fog pass stops
              entirely and the averaged image is reused (cost close to zero, and no dither grain).
   With one sky and soft (beta) the picture has no random part (skydeck.js, column march): drawn only when something has moved, half resolution while it moves, then a few passes for smooth outlines.
   Same public interface as fog.js (build, clear, ready, setVisible, setDensity, setFrame, update) plus renderFrame() which app.js calls instead of
   renderer.render, setParams()/params for the fog menu (foglab.js), setWeather() for the fog top series, bench() for the fog benchmark.
   Pipeline per frame: scene -> render target with depth texture; fog pass at 50-100% resolution reading that depth; composite to the canvas.
   A frame-time governor steps down tiers 3 -> 2 -> 1 -> 0; tier 0 is the old sheets (fog.js). */
import { createFog as createSheets } from './fog.js';
import { solveWind } from './fogflow.js';
import { colMax, volumeHeight, usable, createLru, emptyEntry } from './fog3dview.js';
import { createSkyDeck, skyShader, DECK_AT, DECK_U, LAND_HAZE, CITY_A, CITY_B } from './skydeck.js';
import { parseIndex, buildLine, bracket, strideFor, kindAt, swapIsInvisible, isNewer } from './fogtravel.js';

const PX_REF = 16; // sprite value that maps to full density after the sqrt stretch (same as fog.js)
const OCC_CELLS = 4; // occupancy cell = 4 x 4 fog cells (320 m)
const MAX_RAY_DIST_M = 40000.0;          // maximum ray-march distance (40 km) and 16-bit fog depth normalization scale
const BASE_EXTINCTION_PER_M = 0.0105 * 2.2 * 1.5; // volumetric extinction coefficient sigma_t (0.03465 m^-1 before vertical exaggeration uEX)
const SHADOW_EXTINCTION_RATIO = 0.55;    // shadow uses lower extinction because forward scattering lets more sun through
const FLOW_CYCLE_SEC = 120.0;            // two-phase Vlachos flow-map reset period (s)
const DETAIL_NOISE_TILE_M = 230.0;       // 3D detail noise spatial period (m)
const GROUND_BILLOW_BIAS = 0.12;         // near-ground density boost in 2D tile mode only (0 in 3D mode so it never fights the 3D cloud floor)
const MAX_VOLUME_SHIFT_FRAC = 0.35;      // maximum UV advection shift (fraction of city grid) during hourly blends to avoid pulling mirrored copies across the city
const MOTION_LINGER_MS = 150;            // ms after camera motion stops before still-frame accumulation starts
const STILL_REFRESH_MS = 3000;           // ms interval for periodic refresh when still-frame accumulation is complete
const SOFT_PASSES = 4, SOFT_AA = [[0, 0], [.25, -.25], [-.25, .25], [.25, .25]]; // column march (skydeck.js): passes when nothing moves, and where in the pixel
const TIERS = [null, // 0 = old sheets
  { scale: 0.5, steps: 5, vsteps: 10, ssteps: 9, csteps: 9, oct: 1, ms: 0 },
  { scale: 0.5, steps: 10, vsteps: 18, ssteps: 14, csteps: 13, oct: 2, ms: 0 },
  { scale: 1.0, steps: 12, vsteps: 26, ssteps: 24, csteps: 18, oct: 3, ms: 4 }];

// @sec: settings & defaults
/* Settings. DEFAULTS is what beta shows (George's chosen look, 2026-11-14); foglab.js offers presets and edits them live. */
export const DEFAULTS = {
  mode: 'voxel',   // 'march' | 'voxel' | 'sheets'
  follow: 0.3,       // fog top: 0 = flat inversion at a fixed altitude (hills poke out), 1 = constant depth above the ground
  topSrc: 'data',  // 'data' = hourly fog_top_m, 'fixed' = topFixed
  topFixed: 200,   // m
  topMin: 90, topMax: 900, // m; fog_top_m is often a 62 m floor or a 900 m cap value, not a real top
  smooth: 3.5,       // h; 0 = the rounded hour (old, jumps at the half hour), >0 = gaussian blend over neighbouring hours
  soft: 1,      // top and edge softness 0..1
  bump: 0.25,      // voxel: how lumpy the top surface is 0..1
  detail: 0.9,       // fine noise strength 0..1
  warp: 1.25,         // domain warp 0..1.5 (breaks straight lines into billows)
  advect: 1.0,       // voxel: noise drift with the mean wind, as a fraction of the wind speed (moves with simulation time, not wall time). 1 = the real wind speed (George, 2026-11-14: realism wins; was 0.1)
  dither: 1,       // ray start jitter 0..1 (0 = banding, 1 = fine grain the blur removes)
  blur: 1,         // depth-aware blur of the fog buffer
  steps: 0,        // 0 = tier default
  res: 0,          // fog buffer scale; 0 = tier default
  vres: 0,         // voxel: horizontal voxels per fog cell (1 = 80 m, 2 = 40 m); 0 = auto (phone 1, computer 2)
  vlayers: 0,      // voxel: vertical layers; 0 = auto (phone 16, computer 24)
  shadow: 0.8,       // voxel: self-shadow strength
  sun: 0.5,          // sunlight multiplier
  night: 1,        // night ambient floor multiplier
  auto: false,      // frame-time governor
  skip: 1,         // voxel: empty-space skipping
  accum: 6,        // voxel: still-frame refinement passes (0 = off: the fog is drawn every frame)
  motion: 1,       // voxel: half resolution and fewer steps while the camera moves
  motionSteps: 0.6, // voxel: step multiplier while moving
  flow: 1,         // voxel: fine detail drifts along a terrain-aware wind field (fogflow.js), solved per data hour
  flowSpeed: 1.0, // voxel: detail drift as a fraction of the real wind speed, in simulation time (1 = real speed; was 0.042)
  eddy: 0.2,       // voxel: curl-noise eddies added to the wind field (fraction of the wind speed)
  taa: 1,          // voxel: while the camera moves, trace 1 pixel in 16 per frame and reproject the rest
  edgeFade: 3000,  // voxel: how far (m) past the edge of the data the fog carries on before it has faded out. It was 8000 with a mirrored copy of the volume, which drew straight seams and repeated panels far out at sea; shorter and with a noisy edge it reads as a cloud bank ending (the macro view of guide 09 is the real answer beyond the data)
  macro: 1,        // beta: the wide-area view (macro.js, guide 09): wide terrain, the satellite cloud bank out to 60 km, longer camera range; the voxel fog stays the truth inside the city grid. Live data only; the camera range and the wide data load only when the camera is pulled back
  sky: 0,          // beta (guide 13): sky layers above the fog (macro.js keeps upper satellite cloud decks when top > fogTop + 100..250 m). Off by default
  travel: 1,       // voxel: 1 = inside the 5-minute window of fog5/index.json (guide 08) the fog is blended between 5-minute frames; outside it the hourly data as before. On in beta (George 2026-11-16); when the build has no fog5/ folder it changes nothing. Live data only
  under: 0,        // 1 = the patches of `belly` lie at one height and fade toward the horizon, so they do not add up to bands
  starts: 0,       // clouds/steady.js while things move: above 0, every frame's steps start at another depth where one looks down onto the clouds, and this is the share a new sample gets (0: all start alike, which shows the steps as slices)
  belly: 0,        // column march: thick and thin patches in a cloud seen from below, 1 = as designed (clouds/registry.js, "Beta clouds, improved")
  veil: 0,         // column march: high cloud as a thin veil of ice, drawn out along its wind, instead of a sheet with a grain
  hiDist: 0,       // column march: 1 = the distance of the cloud in a pixel counts the high cloud too, or it moves in blocks where a trace of low cloud lies before it. On for beta's roads (clouds/anywhere.js)
  air: 1,          // strength of the weather's haze near the street, 1 = as the weather says
  close: 0,        // column march: 1 = no creases in cloud close to a low camera, and less brown on an overcast afternoon (the shape and colour changes of PR 165, waiting for George's pick)
  redraw: 'moved', // column march: 'moved' = drawn again once the cloud has moved about a pixel (saves power, moves in small jumps), 'always' = on every frame while the clock runs
  quality: 'auto', // short menu (beta): 'auto' = by device, 'sharp', 'saver'
  oneSky: 1,       // voxel: 1 = when the build has a sky/ folder (skydeck.js), the wide clouds and the city's fog are one cloud field in one march; 0 = the city's fog alone
  data3d: 1,       // voxel: 1 = the fog takes its shape from the live 3D fog files (index.json fog3d: a cloud floor, a data top, holes behind hills; an hour without a file has NO fog); 0 = the 2D tile with a guessed top. Live data only; replay nights have no 3D files and keep the 2D tile (George 2026-11-16: realism, no fog columns from sky to ground)
};

// @sec: shaders (ray setup, march, voxel bake, TAA, composite)
const VERT = `varying vec2 vUv; void main(){ vUv = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }`;

const TILE = `
  float tile(float k, vec2 q){ // q = (x 0..1, s 0..1 from north); same atlas layout as fog.js
    k = clamp(k, 0., uNT - 1.); float r = floor(k / uTiles.x), c = k - r * uTiles.x;
    vec2 tp = clamp(vec2(q.x * uTiles.z, q.y * uTiles.w), vec2(.5), uTiles.zw - .5);
    return texture2D(uTex, (vec2(c * uTiles.z, r * uTiles.w) + tp) * uTexel).r;
  }`;

/* shared ray setup: view ray, scene depth, slab entry/exit between y = 0 and uYmax */
const RAY_HEAD = `
    vec2 uvR = uSubOn > .5 ? (floor(gl_FragCoord.xy) * 4. + uSub + .5) / uFull : vUv + uAA; // 1-in-16 mode: this low-res pixel traces one sub-pixel of its 4x4 block
    float dpx = texture2D(uDepth, uvR).r;
    vec4 v = uInvProj * vec4(uvR * 2. - 1., 1., 1.); vec3 dv = normalize(v.xyz / v.w);
    vec3 rd = normalize(uCamRot * dv), ro = uCam;
    float tScene = 1e9;
    if (dpx < uEnd) { float vz = (uNear * uFar) / ((uFar - uNear) * dpx - uFar); tScene = -vz / -dv.z; }`;
const RAY_SLAB = `
    float t0, t1;
    if (abs(rd.y) < 1e-4) { if (ro.y < 0. || ro.y > uYmax) { gl_FragColor = vec4(0.); return; } t0 = 0.; t1 = 1e9; }
    else { float a = (0. - ro.y) / rd.y, b = (uYmax - ro.y) / rd.y; t0 = max(min(a, b), 0.); t1 = max(a, b); }
    t1 = min(min(t1, tScene), t0 + ${MAX_RAY_DIST_M.toFixed(1)});
    if (t1 <= t0) { gl_FragColor = vec4(0.); return; }`;
const RAY_TAIL = `
    float N = float(uSteps);
    float jit = uDither < 0. ? uJit - .5 * step(1e-5, uJit) : mix(.5, fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))) + uJit), uDither);
    float T = 1.; vec3 C = vec3(0.);
    float cs = dot(rd, uSun), ph = .3 + 1.7 * hg(cs, .6) * 12.566 * .35;
    float cm = dot(rd, uMoon), phm = .3 + 1.2 * hg(cm, .55) * 12.566 * .3;`;
const RAY = RAY_HEAD + RAY_SLAB + RAY_TAIL;

const COMMON_U = `
  precision highp float; varying vec2 vUv;
  precision highp sampler3D;
  uniform sampler2D uDepth, uTex, uHt; uniform sampler3D uNoise;
  uniform mat4 uInvProj; uniform mat3 uCamRot; uniform vec3 uCam;
  uniform vec2 uAA; uniform float uNear, uFar, uEnd, uTime, uDens, uH, uYmax, uHtMax, uFrame, uNT, uJit, uDown, uSubOn; uniform vec2 uSub, uFull;
  uniform vec4 uTiles; uniform vec2 uTexel, uGo, uGs;
  uniform vec3 uSun, uSunCol, uMoon, uAmb, uMoonCol, uOff;
  uniform float uSunI, uCity, uEX, uDbg, uFollow, uSoft, uDetail, uWarp, uDither;
  uniform int uSteps, uOct;
  float hg(float c, float g){ return (1. - g * g) / pow(1. + g * g - 2. * g * c, 1.5) / 12.566; }`;

/* ---- technique 1: procedural ray march (beta today) */
const FOG_FS = COMMON_U + TILE + `
  void main(){` + RAY + `
    float fa = floor(uFrame), ft = uFrame - fa;
    for (int i = 0; i < 48; i++) {
      if (i >= uSteps) break;
      float u0 = (float(i) + jit) / N, u1 = (float(i) + 1. + jit) / N;
      float ta = t0 + (t1 - t0) * u0 * u0, tb = t0 + (t1 - t0) * u1 * u1, dt = tb - ta, t = .5 * (ta + tb);
      vec3 p = ro + rd * t;
      vec2 g = (p.xz - uGo) / uGs, qg = clamp(g, 0., 1.);
      float inside = 1. - smoothstep(0., 8000., length((g - qg) * uGs)); // fog keeps going over the ocean beyond the grid edge, fading over 8 km
      float gh = texture2D(uHt, qg).r * uHtMax;
      if (p.y < gh) continue;
      float hh = (p.y - gh * uFollow) / uH;
      if (hh < 0. || hh > 1.) continue;
      float px = mix(tile(fa, qg), tile(fa + 1., qg), ft) * 255.;
      float d = clamp(sqrt(px / ${PX_REF.toFixed(1)}) * uDens, 0., 1.) * inside;
      d = max(d, uDbg * inside);
      if (d < .003) continue;
      float prof = pow(1. - hh, 1.15) * smoothstep(0., .03, hh + .02);
      vec3 wp = vec3(p.x, p.y / uEX, p.z);
      // baked tileable 3D noise (R low fbm, G detail fbm, B warp). Detail fades out where the step is wider than the detail
      vec3 drift = vec3(uTime * .003, 0., uTime * .001);
      vec3 wq = wp;
      if (uOct > 1) wq.xz += (texture(uNoise, wp * vec3(1. / 3500., 1. / 1200., 1. / 3500.)).b - .5) * 500. * uWarp;
      float nL = texture(uNoise, wq * vec3(1. / 2200., 1. / 700., 1. / 2200.) + drift).r;
      float n = nL;
      if (uOct > 1) { float wD = 1. - smoothstep(120., 500., dt); n = mix(nL, .55 * nL + .45 * texture(uNoise, wq * vec3(1. / 520., 1. / 200., 1. / 520.) + 3.1).g, wD * .8 * uDetail); }
      if (uOct > 2) { float wF = 1. - smoothstep(40., 160., dt); n = mix(n, n * .7 + .3 * texture(uNoise, wq / 150. + 8.2).g, wF * .6 * uDetail); }
      float shape = smoothstep(.5 - uSoft, .5 + uSoft, n + .3 * d);
      float dens = d * prof * (.5 + .8 * shape);
      float sig = dens * ${BASE_EXTINCTION_PER_M.toFixed(5)} / uEX;
      float lt = exp(-d * .0105 * 2.2 / uEX * .5 * (uH * (1. - hh)) / max(uSun.y, .18) * .6 * 1.5);
      vec3 L = uAmb * (.55 + .45 * (1. - hh)) + uSunCol * lt * ph * uSunI;
      L += uMoonCol * phm * max(uMoon.y, 0.);
      L += vec3(1., .55, .22) * uCity * .02 * (1. - hh) * (.4 + .6 * d);
      float a = 1. - exp(-sig * dt);
      C += T * a * L; T *= 1. - a;
      if (T < .02) break;
    }
    gl_FragColor = vec4(C, 1. - T);
  }`;

/* ---- technique 2: voxel volume. Bake A: density per voxel for ONE data hour (uFrame is an integer here).
   Volume layer v (0..1) sits at y = ground * uFollow + v * uVH (scene units). */
const BAKE_A = `
  precision highp float; precision highp sampler3D; varying vec2 vUv;
  uniform sampler2D uTex, uHt; uniform sampler3D uNoise;
  uniform vec4 uTiles; uniform vec2 uTexel, uGo, uGs; uniform vec3 uOff;
  uniform float uNT, uFrame, uHtMax, uFollow, uVH, uTop, uDens, uSoft, uBump, uWarp, uEX, uLayer, uD, uDbg;
  uniform sampler2D uTex3; uniform float uUse3, uDz, uNz; uniform vec2 uAt, uT3;` + TILE + `
  float lay3(float k, vec2 q){ // one level of the 3D atlas; q as in tile(): x 0..1, s 0..1 from north
    float c = mod(k, uAt.x), r = floor(k / uAt.x);
    vec2 tp = clamp(q * uT3, vec2(.5), uT3 - .5); // stay half a texel inside the tile
    return texture2D(uTex3, (vec2(c * uT3.x, r * uT3.y) + tp) / (uAt * uT3)).r;
  }
  float data3(vec2 q, float zM){ // zM = metres above sea level, levels of uDz m (centre at (k + .5) * uDz)
    float f = clamp(zM / uDz - .5, 0., uNz - 1.), k0 = floor(f), k1 = min(k0 + 1., uNz - 1.);
    return mix(lay3(k0, q), lay3(k1, q), f - k0) * 255.;
  }
  mat2 rot(float a){ float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
  void main(){
    float v = (uLayer + .5) / uD;
    vec2 q = vUv;
    float gh = texture2D(uHt, q).r * uHtMax;
    float base = gh * uFollow, y = base + v * uVH;
    if (y < gh) { gl_FragColor = vec4(0.); return; }
    float px = uUse3 > .5 ? data3(q, y / uEX) : tile(uFrame, q) * 255.;
    float cov = max(clamp(sqrt(px / ${PX_REF.toFixed(1)}) * uDens, 0., 1.), uDbg);
    if (cov < .004) { gl_FragColor = vec4(0.); return; }
    // world metres; non-commensurate tile sizes and rotations so the 64^3 noise never repeats visibly over the grid
    vec3 w = vec3(uGo.x + q.x * uGs.x, y / uEX, uGo.y + q.y * uGs.y) - uOff;
    vec3 wq = w; wq.xz += (texture(uNoise, w * vec3(1. / 4100., 1. / 1500., 1. / 4100.)).b - .5) * 1100. * uWarp;
    vec3 w2 = wq; w2.xz = rot(.65) * w2.xz; vec3 w3 = wq; w3.xz = rot(1.24) * w3.xz;
    float n = .5 * texture(uNoise, wq * vec3(1. / 4600., 1. / 1500., 1. / 4600.)).r
            + .3 * texture(uNoise, w2 * vec3(1. / 1700., 1. / 600., 1. / 1700.) + .37).r
            + .2 * texture(uNoise, w3 * vec3(1. / 3100., 1. / 1100., 1. / 3100.) + .71).g;
    // lumpy top surface; uTop is the mean top above the base
    float tn = texture(uNoise, vec3(wq.x / 2600., .31, wq.z / 2600.)).r * .6 + texture(uNoise, vec3(w2.x / 900., .77, w2.z / 900.)).g * .4;
    float topL = uUse3 > .5 ? uVH : uTop * (1. + uBump * (tn - .5) * 1.6); // 3D data: hh runs 0..1 over the volume height, the data decides where the top is
    float hh = (y - base) / topL;
    float prof = uUse3 > .5 ? 1. : (1. - smoothstep(1. - .5 * uSoft - .05, 1., hh)) * (1. - .3 * clamp(hh, 0., 1.));
    // coverage remap: thick fog fills the slab; thin fog breaks into separate billows instead of a uniform haze (no ground bias in 3D mode so the 3D cloud floor is preserved)
    float thr = 1. - cov, e = .08 + .3 * uSoft, gBias = uUse3 > .5 ? 0. : (1. - hh) * ${GROUND_BILLOW_BIAS.toFixed(2)};
    float s = smoothstep(thr - e, thr + e, n + gBias);
    float dens = s * prof * (.35 + .65 * cov) * (.8 + .5 * (n - .5));
    gl_FragColor = vec4(clamp(dens, 0., 1.), 0., 0., 1.);
  }`;

/* Bake B: density plus the transmittance from the voxel straight up to the top of the volume (sun slant applied at render) */
const BAKE_B = `
  precision highp float; precision highp sampler3D; varying vec2 vUv;
  uniform sampler3D uA; uniform float uLayer, uD, uVH, uK;
  void main(){
    float v = (uLayer + .5) / uD, tau = 0.;
    for (int k = 0; k < 10; k++) tau += texture(uA, vec3(vUv, v + (1. - v) * (float(k) + .5) / 10.)).r;
    tau *= (1. - v) * uVH * uK / 10.;
    gl_FragColor = vec4(texture(uA, vec3(vUv, v)).r, exp(-tau), 0., 1.);
  }`;

/* Voxel render: two hour volumes A and B blended by uMixT; with advection the two are shifted along the wind so the noise drifts
   instead of cross-fading. Rays jump over columns the coarse occupancy grid marks empty. */
const VOX_FS = COMMON_U + `
  uniform sampler3D uVolA, uVolB; uniform sampler2D uOcc; uniform vec2 uOccN, uDrift; uniform float uEdge;
  uniform float uVHa, uVHb, uMixT, uK, uShadow, uSkip, uFlowOn, uFlowT, uWindScale, uDriftS;
  uniform sampler2D uWind;
#ifdef MRT
  layout(location = 1) out highp vec4 pc_depth;
#endif
  float detailNoise(vec3 q, vec2 qg){ // fine noise; with the wind field it drifts along the flow (two-phase flow noise, Neyret 2003 / Vlachos 2010)
    if (uFlowOn < .5) return texture(uNoise, (q + uOff) / ${DETAIL_NOISE_TILE_M.toFixed(1)}).g;
    vec2 wv = (texture(uWind, qg).rg * 255. - 128.) * uWindScale; vec3 vel = vec3(wv.x, 0., -wv.y);
    const float PER = ${FLOW_CYCLE_SEC.toFixed(1)};
    float c0 = floor(uFlowT / PER), c1 = floor(uFlowT / PER + .5), f0 = fract(uFlowT / PER), f1 = fract(uFlowT / PER + .5), w0 = 1. - abs(2. * f0 - 1.), w1 = 1. - w0;
    float n0 = texture(uNoise, (q - vel * f0 * PER) / ${DETAIL_NOISE_TILE_M.toFixed(1)} + fract(vec3(.7548776, .5698403, .4142136) * c0)).g;
    float n1 = texture(uNoise, (q - vel * f1 * PER) / ${DETAIL_NOISE_TILE_M.toFixed(1)} + fract(vec3(.7548776, .5698403, .4142136) * (c1 + 37.))).g;
    return .5 + (w0 * (n0 - .5) + w1 * (n1 - .5)) * inversesqrt(w0 * w0 + w1 * w1);
  }
  void main(){
#ifdef MRT
    pc_depth = vec4(1., 0., 0., 1.);
#endif
` + RAY + `
    float invSy = 1. / max(uSun.y, .15);
    vec2 rxz = vec2(abs(rd.x) < 1e-6 ? 1e-6 : rd.x, abs(rd.z) < 1e-6 ? 1e-6 : rd.z);
    vec2 occMax = ceil(uOccN) - 1., cellSz = uGs / uOccN;
    vec2 dA0 = clamp(-uDrift * uMixT, -${MAX_VOLUME_SHIFT_FRAC.toFixed(2)}, ${MAX_VOLUME_SHIFT_FRAC.toFixed(2)});
    vec2 dB0 = clamp(uDrift * (1. - uMixT), -${MAX_VOLUME_SHIFT_FRAC.toFixed(2)}, ${MAX_VOLUME_SHIFT_FRAC.toFixed(2)});
    float fi = 0., WD = 0.;
    for (int it = 0; it < 96; it++) {
      if (fi >= N) break;
      float u0 = (fi + jit) / N, u1 = (fi + 1. + jit) / N;
      float ta = t0 + (t1 - t0) * u0 * u0, tb = t0 + (t1 - t0) * u1 * u1, dt = tb - ta, t = .5 * (ta + tb);
      fi += 1.;
      vec3 p = ro + rd * t;
      vec2 g = (p.xz - uGo) / uGs, qg = clamp(g, 0., 1.);
      float og = length((g - qg) * uGs);
      if (og > uEdge * 1.45) continue; // well past the noisy edge fade: zero density, never sample mirrored edge texels
      vec2 cell = min(floor(g * uOccN), occMax);
      vec2 oc = uSkip > 0. && og == 0. ? texelFetch(uOcc, ivec2(cell), 0).rg : vec2(1.);
      float colTop = oc.y * uHtMax * uFollow + max(uVHa, uVHb); bool emp = oc.x < .5; // a column with no fog, or a ray above its fog layer
      if (emp || p.y > colTop) { // empty coarse column, or above its fog layer: jump to where the ray leaves the column
        vec2 bmin = uGo + cell * cellSz, bmax = bmin + cellSz;
        vec2 tt = (mix(bmin, bmax, step(0., rxz)) - p.xz) / rxz;
        float tE = t + max(min(tt.x, tt.y), 0.) + .5;
        if (!emp && rd.y < -1e-5) tE = min(tE, t + (p.y - colTop) / -rd.y); // above the layer only: never jump past where the ray reaches the fog top (a descending ray would skip fog in the column, giving a 320 m grid)
        if (tE >= t1) break;
        fi = max(fi, floor(sqrt((tE - t0) / (t1 - t0)) * N - jit));
        continue;
      }
      float gh = texture2D(uHt, qg).r * uHtMax;
      if (p.y < gh) continue;
      float base = gh * uFollow, va = (p.y - base) / uVHa, vb = (p.y - base) / uVHb;
      if (va < 0. || min(va, vb) > 1.) continue;
      float inside = og > 0. ? 1. - smoothstep(0., uEdge, og * (.55 + .9 * texture(uNoise, vec3(p.x / 2300., .37, p.z / 2300.)).r)) : 1.; // noisy edge only outside the city box (saves a 3D noise fetch on every interior sample)
      if (inside < .002) continue;
      vec2 dA = dA0, dB = dB0;
      if (uFlowOn > .5 && uDriftS > 0.) { vec2 wv = clamp((texture(uWind, qg).rg * 255. - 128.) * uWindScale * uDriftS / uGs, -${MAX_VOLUME_SHIFT_FRAC.toFixed(2)}, ${MAX_VOLUME_SHIFT_FRAC.toFixed(2)}); wv.y = -wv.y; dA = -wv * uMixT; dB = wv * (1. - uMixT); } // larger shapes follow the terrain-aware wind without wrapping mirrored copies across the domain
      vec2 uvA = clamp(qg + dA, vec2(.003), vec2(.997)), uvB = clamp(qg + dB, vec2(.003), vec2(.997));
      if (og > 0.) {
        vec2 wob = (texture(uNoise, vec3(p.x / 2400., .5, p.z / 2400.)).rb - .5) * .06;
        uvA = clamp(uvA + wob, vec2(.005), vec2(.995));
        uvB = clamp(uvB + wob, vec2(.005), vec2(.995));
      }
      vec2 s = uMixT >= .999 ? (vb <= 1. ? texture(uVolB, vec3(uvB, vb)).rg : vec2(0., 1.))
             : (va <= 1. ? texture(uVolA, vec3(uvA, va)).rg : vec2(0., 1.));
      if (uMixT > .001 && uMixT < .999) s = mix(s, vb <= 1. ? texture(uVolB, vec3(uvB, vb)).rg : vec2(0., 1.), uMixT);
      float d = s.r * inside;
      if (d < .002) continue;
      // fine erosion close to the camera only (fades out where steps get long, so it cannot alias into streaks)
      float wD = (1. - smoothstep(50., 300., dt)) * uDetail;
      if (wD > .01) { float e = detailNoise(vec3(p.x, p.y / uEX * 2.5, p.z), qg); d *= mix(1., .35 + 1.3 * e, wD * .7); }
      float tr = mix(1., s.g, uShadow);
      float sh = pow(tr, invSy);
      vec3 L = uAmb * (.4 + .6 * sqrt(tr)) + uSunCol * (sh + .2 * sqrt(sh)) * ph * uSunI;
      L += uMoonCol * phm * max(uMoon.y, 0.) * sqrt(tr);
      L += vec3(1., .55, .22) * uCity * .02 * (1. - va) * (.4 + .6 * d);
      float a = 1. - exp(-d * uK * dt);
      C += T * a * L; WD += T * a * t; T *= 1. - a;
      if (T < .02) break;
    }
    gl_FragColor = vec4(C, 1. - T);
#ifdef MRT
    { float fa = 1. - T, td = fa > .02 ? clamp(WD / fa / ${MAX_RAY_DIST_M.toFixed(1)}, 0., .9) : 1., sc = td * 255.; pc_depth = vec4(floor(sc) / 255., fract(sc), 0., 1.); } // opacity-weighted fog depth, packed in 16 bits
#endif
  }`;

/* running average for still-frame refinement */
/* 1-in-16 temporal resolve: the pixel traced this frame takes the new value; the other 15 reproject last frame's fog with the camera
   matrices (at the scene depth, or part-way into the fog layer for sky pixels) and are clamped to the new low-res neighbourhood to limit ghosting */
const TAA_FS = `precision highp float; varying vec2 vUv;
  layout(location = 1) out highp vec4 pc_depth;
  uniform sampler2D uSmall, uSmallD, uHist, uHistD, uDepthR; uniform mat4 uInvProjR, uPrevVP; uniform mat3 uCamRotR; uniform vec3 uCamR;
  uniform float uNearR, uFarR, uEndR, uYmaxR, uHasD; uniform vec2 uSubR, uFullR, uSmallN;
  // Catmull-Rom history read (9 bilinear taps -> 5): plain bilinear softens the fog a little more every frame it is reused
  vec4 histCR(vec2 uv){
    vec2 sz = uFullR, pos = uv * sz, c = floor(pos - .5) + .5, f = pos - c;
    vec2 w0 = f * (-.5 + f * (1. - .5 * f)), w1 = 1. + f * f * (-2.5 + 1.5 * f), w2 = f * (.5 + f * (2. - 1.5 * f)), w3 = f * f * (-.5 + .5 * f);
    vec2 wm = w1 + w2, o = w2 / wm, p0 = (c - 1.) / sz, p3 = (c + 2.) / sz, pm = (c + o) / sz;
    vec4 r = texture2D(uHist, vec2(pm.x, p0.y)) * wm.x * w0.y + texture2D(uHist, vec2(p0.x, pm.y)) * w0.x * wm.y + texture2D(uHist, pm) * wm.x * wm.y
           + texture2D(uHist, vec2(p3.x, pm.y)) * w3.x * wm.y + texture2D(uHist, vec2(pm.x, p3.y)) * wm.x * w3.y;
    return max(r, 0.);
  }
  float unpackD(vec4 d){ return d.r + d.g / 255.; }
  void main(){
    vec2 px = floor(vUv * uFullR), blk = floor(px / 4.), inb = px - blk * 4.;
    vec2 suv = (blk + .5) / uSmallN;
    vec4 cur = texture2D(uSmall, suv);
    if (inb == uSubR) { gl_FragColor = cur; pc_depth = texture2D(uSmallD, suv); return; }
    // neighbourhood statistics from bilinear taps around this pixel's own position (no 4x4 block grid in the clamp box)
    vec4 m1 = vec4(0.), m2 = vec4(0.), mn = vec4(1e3), mx = vec4(-1e3);
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec4 q = texture2D(uSmall, vUv + vec2(float(i), float(j)) * .75 / uSmallN); m1 += q; m2 += q * q; mn = min(mn, q); mx = max(mx, q); }
    m1 /= 9.; vec4 sig = sqrt(max(m2 / 9. - m1 * m1, 0.)) * 1.5 + .02;
    vec4 lo = max(mn, m1 - sig) - .015, hi = min(mx, m1 + sig) + .015; // variance clip, never wider than the plain min/max box
    float dpx = texture2D(uDepthR, vUv).r;
    vec4 v = uInvProjR * vec4(vUv * 2. - 1., 1., 1.); vec3 dv = normalize(v.xyz / v.w), rd = normalize(uCamRotR * dv);
    float t = 1e9, tf = -1.;
    if (uHasD > .5) { float dd = unpackD(texture2D(uHistD, vUv)); if (dd < .98) tf = dd * ${MAX_RAY_DIST_M.toFixed(1)}; } // last frame's fog depth at this pixel
    if (dpx < uEndR) { float vz = (uNearR * uFarR) / ((uFarR - uNearR) * dpx - uFarR); t = -vz / -dv.z; }
    if (tf > 0.) t = min(t, tf);
    else if (abs(rd.y) > 1e-4) { float a = -uCamR.y / rd.y, b = (uYmaxR - uCamR.y) / rd.y, t0 = max(min(a, b), 0.), t1 = min(max(a, b), t0 + ${MAX_RAY_DIST_M.toFixed(1)}); if (t1 > t0) t = min(t, t0 + .35 * (t1 - t0)); }
    t = min(t, ${MAX_RAY_DIST_M.toFixed(1)});
    vec4 c = uPrevVP * vec4(uCamR + rd * t, 1.);
    vec2 puv = c.xy / c.w * .5 + .5;
    if (c.w <= 0. || any(lessThan(puv, vec2(0.))) || any(greaterThan(puv, vec2(1.)))) { gl_FragColor = texture2D(uSmall, vUv); pc_depth = texture2D(uSmallD, vUv); return; }
    gl_FragColor = clamp(histCR(puv), lo, hi);
    pc_depth = uHasD > .5 ? texture2D(uHistD, puv) : vec4(1., 0., 0., 1.);
  }`;

const ACC_FS = `precision highp float; varying vec2 vUv; uniform sampler2D uPrev, uNew; uniform float uW;
  void main(){ gl_FragColor = mix(texture2D(uPrev, vUv), texture2D(uNew, vUv), uW); }`;

const COMP_FS = `
  precision highp float; varying vec2 vUv; uniform sampler2D uScene, uFog, uDepthC; uniform vec2 uFogTexel; uniform float uNearC, uFarC, uEndC, uBlur, uMix, uStreet, uGlow;
  uniform sampler2D uFogD; uniform float uUp; uniform vec2 uFogN, uFogAt;` + LAND_HAZE + `
  float lin(vec2 uv){ float d = texture2D(uDepthC, uv).r; return -(uNearC * uFarC) / ((uFarC - uNearC) * d - uFarC); }
  const vec2 AROUND[8] = vec2[8](vec2(1., 0.), vec2(1.), vec2(0., 1.), vec2(-1., 1.), vec2(-1., 0.), vec2(-1.), vec2(0., -1.), vec2(1., -1.));
  float away(vec2 uv){ return 1. / (1.0001 - texture2D(uDepthC, uv).r); } // goes with the distance
  /* Clouds with fewer pixels than the screen (clouds/steady.js): each pixel takes them only from places that are about as far away. Where there is none, for a wire in front of the sky,
     it gets the part of the sky's cloud that lies before it: uFogD has the mean distance of that cloud (1 = 40 km). */
  vec4 fogUp(vec2 uv){
    if (uFogN == vec2(textureSize(uDepthC, 0))) return texture2D(uFog, uv); // as many pixels as the screen
    vec2 p = uv * uFogN - .5, i = floor(p), w = p - i; float a0 = away(uv), W = 0., most = 0.; vec4 sum = vec4(0.), back = sum; vec2 ub = uv;
    for (int k = 0; k < 4; k++) {
      vec2 o = vec2(float(k & 1), float(k >> 1)), u = (i + o + .5) / uFogN; float a = away(u + uFogAt), b = (o.x > .5 ? w.x : 1. - w.x) * (o.y > .5 ? w.y : 1. - w.y); vec4 q = texture2D(uFog, u);
      if (abs(a - a0) < .1 * min(a, a0)) { sum += q * b; W += b; }
      if (a > most) { most = a; back = q; ub = u; }
    }
    if (W > .02) return sum / W;
    return a0 < most ? back * (1. - exp(-lin(uv) / max(texture2D(uFogD, ub).r * 40000., 1.))) : back;
  }
  vec3 shade(vec3 c, vec2 uv, vec4 f){
    f *= uMix;
    // from the street at night the volume read as bright blue: greyer and darker there, the same thickness (uStreet is 0 on the weather map)
    f.rgb = mix(f.rgb, vec3(dot(f.rgb, vec3(.2126, .7152, .0722))), .45 * uStreet) * (1. - .42 * uStreet);
    // bright things behind thin fog burn through it (city/lights.js sets how much); thick fog still hides them
    f *= 1. - uGlow * smoothstep(.05, .3, dot(c, vec3(.2126, .7152, .0722))) * (1. - smoothstep(.7, .98, f.a));
    float land = step(texture2D(uDepthC, uv).r, uEndC);
    if (uSkyC.z > .5 && land + uAirC.a > 0.) c = landHaze(c, uv, lin(uv), land, uMix);
    return c * (1. - f.a) + f.rgb;
  }
  void main(){
    vec4 s = texture2D(uScene, vUv), f = uUp > .5 && uUp < 1.5 ? fogUp(vUv) : texture2D(uFog, vUv);
    if (uBlur > 0.) { // depth-aware 3x3 blur of the fog buffer: smooths the dither grain without smearing fog across building edges
      float dc = lin(vUv); vec4 acc = f; float ws = 1.;
      for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
        if (i == 0 && j == 0) continue;
        vec2 uv2 = vUv + vec2(float(i), float(j)) * uFogTexel * 1.25;
        float w = exp(-abs(lin(uv2) - dc) / (dc * .04 + 1.)) * (i == 0 || j == 0 ? .8 : .55) * uBlur;
        acc += texture2D(uFog, uv2) * w; ws += w;
      }
      f = acc / ws;
    }
    vec3 c = s.rgb; bool edge = false;
    if (uUp > 1.5) { // smoothed edges: the colour of such a pixel is part roof and part sky, its depth is only one of the two. Each part gets its own cloud, or roofs have a bright rim and wires turn into beads
      vec2 px = 1. / vec2(textureSize(uDepthC, 0)), un = vUv, uf = vUv; float an = away(vUv), af = an;
      for (int k = 0; k < 9; k++) { vec2 u = vUv + vec2(float(k % 3 - 1), float(k / 3 - 1)) * px; float a = k == 4 ? af : away(u); if (a < an) { an = a; un = u; } if (a > af) { af = a; uf = u; } }
      edge = af > 1.25 * an;
      if (edge) { // F: the far side as it looks two pixels from here, away from any bit of the near side. cov: how much of this pixel the near side covers
        vec3 F = texture2D(uScene, uf).rgb, e[8]; float most = 1e9; bool ok[8]; vec2 at[8];
        for (int k = 0; k < 8; k++) { at[k] = vUv + 2. * AROUND[k] * px; ok[k] = away(at[k]) > .9 * af; e[k] = texture2D(uScene, at[k]).rgb; }
        for (int k = 0; k < 8; k++) if (ok[k]) { float d = 0.; for (int j = 0; j < 8; j++) if (ok[j]) d += distance(e[k], e[j]); if (d < most) { most = d; F = e[k]; uf = at[k]; } } // the one most like the others: a few of them may have a bit of a wire too
        if (away(vUv) > .9 * af && dot(c - F, vec3(1.)) > 0.) { F = c; uf = vUv; } // between a wire and a roof hardly any sky is left to choose from
        most = .0004; for (int k = 0; k < 9; k++) { vec3 d = texture2D(uScene, vUv + vec2(float(k % 3 - 1), float(k / 3 - 1)) * px).rgb - F; most = max(most, dot(d, d)); }
        float cov = min(sqrt(dot(c - F, c - F) / most), 1.); bool thin = false;
        for (int k = 0; k < 4; k++) { vec2 o = 2. * px * AROUND[k]; thin = thin || min(away(un + o), away(un - o)) > 1.25 * an; }
        if (thin) { vec3 q = max(1. - c / max(F, .001), (c - F) / max(1. - F, .001)); cov = clamp(max(q.r, max(q.g, q.b)), 0., 1.); } // a wire may cover no pixel here completely, so none shows its colour: at least this much of the far side is hidden
        c = (1. - cov) * shade(F, uf, fogUp(uf)) + (cov > .01 ? cov * shade(max((c - (1. - cov) * F) / cov, 0.), un, fogUp(un)) : vec3(0.));
      } else f = fogUp(vUv);
    }
    gl_FragColor = vec4(edge ? c : shade(c, vUv, f), 1.);
    gl_FragColor = linearToOutputTexel(gl_FragColor);
  }`;

/* tileable 3D value noise, 64^3 RGBA8: R = low frequency fbm, G = detail fbm, B = independent low-frequency field for the warp. Built once (~100 ms). */
function makeNoise3D(THREE, soft) {
  const N = 64, data = new Uint8Array(N * N * N * 4);
  let seed = 1337; const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const lat = (f) => { const a = new Float32Array(f * f * f); for (let i = 0; i < a.length; i++) a[i] = rnd(); return a; };
  const sm = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  function vnoise(a, f, x, y, z) { // periodic in [0,1)
    const px = x * f, py = y * f, pz = z * f, ix = Math.floor(px), iy = Math.floor(py), iz = Math.floor(pz), fx = sm(px - ix), fy = sm(py - iy), fz = sm(pz - iz);
    const g = (i, j, k) => a[(((k % f) + f) % f * f + ((j % f) + f) % f) * f + (((i % f) + f) % f)];
    const l = (a0, b0, t) => a0 + (b0 - a0) * t;
    return l(l(l(g(ix, iy, iz), g(ix + 1, iy, iz), fx), l(g(ix, iy + 1, iz), g(ix + 1, iy + 1, iz), fx), fy), l(l(g(ix, iy, iz + 1), g(ix + 1, iy, iz + 1), fx), l(g(ix, iy + 1, iz + 1), g(ix + 1, iy + 1, iz + 1), fx), fy), fz);
  }
  const layers = [[[2, 4, 8], [.55, .3, .15]], [[8, 16, 32], [.55, .3, .15]], [[2, 3, 6], [.6, .3, .1]]].map(([fs, ws]) => ({ fs, ws, l: fs.map(lat) }));
  for (let z = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const o = ((z * N + y) * N + x) * 4;
    layers.forEach((L, c) => { let v = 0; L.fs.forEach((f, k) => { v += L.ws[k] * vnoise(L.l[k], f, x / N, y / N, z / N); }); data[o + c] = Math.max(0, Math.min(255, Math.round((v - .5) * 2.2 * 255 + 128))); });
    data[o + 3] = 255;
  }
  if (soft) { // A = round domes (skydeck.js puff3): 1 - the squared distance to the nearest of 4 x 4 x 4 scattered points, at three sizes of the same field
    const F = 4, pt = lat(F).length && Array.from({ length: F * F * F * 3 }, rnd), D = new Float32Array(N * N * N), c = N / F;
    for (let z = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const X = (x + .5) / c, Y = (y + .5) / c, Z = (z + .5) / c, a = Math.floor(X), b = Math.floor(Y), e = Math.floor(Z); let m = 9;
      for (let k = -1; k < 2; k++) for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) {
        const q = 3 * ((((e + k + F) % F) * F + ((b + j + F) % F)) * F + ((a + i + F) % F)), u = a + i + pt[q] - X, v = b + j + pt[q + 1] - Y, w = e + k + pt[q + 2] - Z, d = u * u + v * v + w * w; if (d < m) m = d;
      }
      D[(z * N + y) * N + x] = Math.max(0, 1 - m);
    }
    const at = (x, y, z, s) => D[(((z * s) % N) * N + ((y * s) % N)) * N + ((x * s) % N)];
    for (let z = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) data[((z * N + y) * N + x) * 4 + 3] = Math.round(255 * (.6 * at(x, y, z, 1) + .28 * at(x, y, z, 2) + .12 * at(x, y, z, 4)));
  }
  const t = new THREE.Data3DTexture(data, N, N, N); t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType;
  t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.generateMipmaps = true; t.needsUpdate = true; // the mip levels are read by skydeck.js only (textureLod)
  return t;
}

/* fog top (m) at fractional hour h from the hourly series: clamp each hour, then a gaussian blend over +-smooth hours (continuous in h) */
export function topAt(series, h, P) {
  if (P.topSrc === 'fixed') return P.topFixed;
  if (!series || !series.length) return 200;
  const n = series.length, val = (i) => { const x = series[Math.max(0, Math.min(n - 1, i))]; return x == null ? 200 : Math.min(P.topMax, Math.max(P.topMin, x)); };
  if (!(P.smooth > 0)) return val(Math.round(h));
  const sg = P.smooth / 2, R = Math.ceil(P.smooth * 1.5); let ws = 0, acc = 0;
  for (let i = Math.floor(h) - R; i <= Math.ceil(h) + R; i++) { const w = Math.exp(-((i - h) ** 2) / (2 * sg * sg)); ws += w; acc += w * val(i); }
  return acc / ws;
}

// @sec: createFogVol controller
/// Create the volumetric fog controller (march + 3D voxel bake + TAA + occupancy skipping).
export function createFogVol({ THREE, scene, EX, isTouch, getMeta, getTerrainH, toast, tier0, params, soft = false, tech = null, spill = null, landAt = null, landVersion }) { // tech: a technique of its own (clouds/film.js), on top of soft
  const P = { ...DEFAULTS, ...(params || {}) };
  const noiseTex = makeNoise3D(THREE, soft);
  const sheets = createSheets({ THREE, scene, EX, isTouch, getMeta, getTerrainH, toast });
  const quadGeo = new THREE.BufferGeometry(); quadGeo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const V2 = () => new THREE.Vector2(), V3 = () => new THREE.Vector3();
  const U = {
    uDepth: { value: null }, uTex: { value: null }, uHt: { value: null },
    uInvProj: { value: new THREE.Matrix4() }, uCamRot: { value: new THREE.Matrix3() }, uCam: { value: V3() },
    uNear: { value: 8 }, uFar: { value: 90000 }, uEnd: { value: .99999 } /* depth from which on it is sky */, uTime: { value: 0 }, uDens: { value: 1 }, uH: { value: 300 * EX }, uYmax: { value: 900 }, uHtMax: { value: 1 },
    uFrame: { value: 0 }, uNT: { value: 1 }, uJit: { value: 0 }, uDown: { value: 0 }, uTiles: { value: new THREE.Vector4() }, uTexel: { value: V2() },
    uGo: { value: V2() }, uGs: { value: new THREE.Vector2(1, 1) }, uOff: { value: V3() },
    uSun: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: V3() }, uMoon: { value: new THREE.Vector3(0, -1, 0) }, uAmb: { value: new THREE.Vector3(.3, .36, .5) }, uMoonCol: { value: V3() },
    uAA: { value: V2() }, uSubOn: { value: 0 }, uSub: { value: V2() }, uFull: { value: V2() },
    uDbg: { value: new URLSearchParams(location.search).has('fogdbg') ? 0.6 : 0 }, uNoise: { value: noiseTex }, uSunI: { value: 0 }, uCity: { value: 0 }, uEX: { value: EX },
    uSteps: { value: 8 }, uOct: { value: 2 }, uFollow: { value: 1 }, uSoft: { value: .35 }, uDetail: { value: 1 }, uWarp: { value: 1 }, uDither: { value: 1 },
    uEdge: { value: 3000 }, uVolA: { value: null }, uVolB: { value: null }, uVHa: { value: 300 }, uVHb: { value: 300 }, uMixT: { value: 0 }, uDrift: { value: V2() },
    uWind: { value: null }, uWindScale: { value: 0.1 }, uDriftS: { value: 0 }, uFlowOn: { value: 0 }, uFlowT: { value: 0 },
    uOcc: { value: null }, uOccN: { value: new THREE.Vector2(1, 1) }, uSkip: { value: 1 }, uK: { value: .0231 }, uShadow: { value: 1 },
  };
  const quad = (fs, uni, defs) => { const m = new THREE.ShaderMaterial({ uniforms: uni, vertexShader: VERT, fragmentShader: fs, depthTest: false, depthWrite: false, defines: defs }); const s = new THREE.Scene(), me = new THREE.Mesh(quadGeo, m); me.frustumCulled = false; s.add(me); return s; };
  const marchScene = quad(FOG_FS, U), voxScene = quad(VOX_FS, U), voxMRTScene = quad(VOX_FS, U, { MRT: 1 });
  const deck = createSkyDeck({ THREE, EX, isTouch, quad, ortho, getOrigin: () => getMeta(), soft });
  Object.assign(U, deck.uniforms);
  const hills = spill && landAt && soft && !(tech && tech.march) ? spill.createSpill({ THREE, quad, ortho, U, deck, deckFn: DECK_U + DECK_AT, landAt, landVersion, params: () => P }) : null; // low cloud that runs over the land (clouds/spill.js)
  let skyScene = null, skyMRTScene = null, sky3 = false; // sky3: this frame is drawn as one sky
  const skyScenes = () => { if (!skyScene) { const fs = skyShader(COMMON_U, RAY_HEAD, RAY_TAIL, MAX_RAY_DIST_M.toFixed(1), soft, tech, hills && { fun: spill.SPILL_MARCH }); skyScene = quad(fs, U); skyMRTScene = quad(fs, U, { MRT: 1 }); } };
  const CU = { uScene: { value: null }, uFog: { value: null }, uDepthC: { value: null }, uFogTexel: { value: V2() }, uNearC: { value: 8 }, uFarC: { value: 90000 }, uEndC: { value: .99999 }, uBlur: { value: 1 }, uMix: { value: 1 }, uStreet: { value: 0 }, uGlow: { value: 0 }, uFogD: { value: null }, uUp: { value: 0 }, uFogN: { value: V2() }, uFogAt: { value: V2() } };
  if (tech) Object.assign(U, tech.uniforms(THREE, deck.uniforms));
  const even = soft && (!tech || tech.even); // no random start for the samples
  const own = tech ? tech.create({ THREE, quad, ortho, U, deck, params: () => P }) : null;
  let onStreet = 0, nightness = 0, airK = 1, airGlow = 0; // the composite gets the product of the first two: nothing changes by day or from above
  const airNow = () => { // at night the haze is dark, a little warm from the lights of the city, more so under low cloud
    const k = deck.uniforms.uAirK.value = Math.max(1, airK * P.air), g = airGlow, a = .92 * nightness * Math.min(1, (k - 1) / 3), c = [.01 + .046 * g, .009 + .038 * g, .017 + .035 * g];
    CU.uAirC.value.set(...c, a); const d = 1 - .42 * onStreet * nightness; deck.uniforms.uAirC.value.set(...c.map((v) => v / d), a); // the last pass darkens the clouds by d (uStreet), so that both come out alike
  };
  Object.assign(CU, { uInvProj: U.uInvProj, uCamRot: U.uCamRot, uCam: U.uCam, uHaze: deck.uniforms.uHaze, uHazeLo: deck.uniforms.uHazeLo, uAirK: deck.uniforms.uAirK, uAirC: { value: new THREE.Vector4() }, uSkyC: { value: new THREE.Vector4(0, 0, 0, EX) } });
  const compScene = quad(COMP_FS, CU);
  const AU = { uPrev: { value: null }, uNew: { value: null }, uW: { value: 1 } };
  const TU = { uSmall: { value: null }, uSmallD: { value: null }, uHist: { value: null }, uHistD: { value: null }, uHasD: { value: 0 }, uDepthR: { value: null }, uInvProjR: U.uInvProj, uPrevVP: { value: new THREE.Matrix4() }, uCamRotR: U.uCamRot, uCamR: U.uCam,
    uNearR: U.uNear, uFarR: U.uFar, uEndR: U.uEnd, uYmaxR: U.uYmax, uSubR: { value: V2() }, uFullR: { value: V2() }, uSmallN: { value: V2() } };
  const taaScene = quad(TAA_FS, TU);
  const curVP = new THREE.Matrix4(), lastVP = new THREE.Matrix4();
  const BAYER = [0, 10, 2, 8, 5, 15, 7, 13, 1, 11, 3, 9, 4, 14, 6, 12].map((k) => [k & 3, k >> 2]); // 4x4 visiting order, spread out
  const accScene = quad(ACC_FS, AU);
  // voxel bake passes (uniform objects shared with U where the value is the same for every hour)
  const BA = { uTex: { value: null }, uHt: U.uHt, uNoise: U.uNoise, uTiles: { value: new THREE.Vector4() }, uTexel: { value: V2() }, uGo: U.uGo, uGs: U.uGs, uOff: { value: V3() }, uNT: U.uNT, uFrame: { value: 0 }, uHtMax: U.uHtMax,
    uFollow: U.uFollow, uVH: { value: 300 }, uTop: { value: 200 }, uDens: U.uDens, uSoft: U.uSoft, uBump: { value: .25 }, uWarp: U.uWarp, uEX: U.uEX, uLayer: { value: 0 }, uD: { value: 24 }, uDbg: U.uDbg,
    uTex3: { value: null }, uUse3: { value: 0 }, uDz: { value: 25 }, uNz: { value: 24 }, uAt: { value: V2() }, uT3: { value: new THREE.Vector2(214, 203) } };
  const BB = { uA: { value: null }, uLayer: BA.uLayer, uD: BA.uD, uVH: BA.uVH, uK: { value: .0231 } };
  const bakeAScene = quad(BAKE_A, BA), bakeBScene = quad(BAKE_B, BB);
  BB.uSig = { value: deck.SIG_BAKE };
  const cityAScene = quad(CITY_A, BA), cityBScene = quad(CITY_B, BB);

  let tier = isTouch ? 2 : 3, want = true, ready = false, last = null, lastNow = 0, tex = null, htTex = null, grid = null, lastL = null, wx = null, topM = 200, wide = false; // wide: a place without the city's fog files, only the wide clouds (openWide)
  const qs = new URLSearchParams(location.search); if (qs.has('tier')) tier = Math.max(0, Math.min(3, +qs.get('tier') || 0));
  const baseTier = tier || 3;
  const dts = []; let sceneRT = null, fogRT = null, motionRT = null, smallRT = null, histRT = [null, null], histCur = 0, lastFogTex = null, lastFogDepth = null, nextFogDepth = null, taaN = 0, accRT = [null, null], rtW = 0, rtH = 0, rtMs = -1, rtScale = -1;
  const sz = new THREE.Vector2();

  // ---- voxel state: hour volume cache, occupancy, refinement
  const cache = []; // { k, rt, ver, vh, used }
  let scratch = null, volKey = '', bakeVer = 0, bakeMs = 0, bakes = 0, frameNo = 0;
  let spritePx = null, spriteW = 0, occTex = null, occKey = '', htU8 = null, windMax = 0;
  let accN = 0, accCur = 0, lastKey = '', lastMoveT = -1e9, lastFullT = 0, phase = 'off', lastR = null, lastScn = null, lastCam = null;
  let motionKey = '', lastKeyT = -1e9, lastFastT = -1e9, running = false; const camEls = new Float64Array(32);
  let stepMin = 60, groundM = null, windTex = null, windKey = '';
  /* terrain-aware wind for data hour k (fogflow.solveWind, ~20 ms on the CPU, only when the quantized wind or top actually changes) */
  function updateWind(hk) {
    if (!P.flow || !grid || !groundM || !wx || !wx.windMs) { U.uFlowOn.value = 0; return; }
    const fi = Math.max(0, Math.min(wx.windMs.length - 1, hk * 60 / stepMin)), i0 = Math.floor(fi), i1 = Math.min(wx.windMs.length - 1, i0 + 1), u = fi - i0;
    const sp0 = wx.windMs[i0], sp1 = wx.windMs[i1], sp = sp0 != null && sp1 != null ? sp0 * (1 - u) + sp1 * u : (sp0 ?? sp1);
    const dir = wx.windDir[Math.round(fi)];
    const qTop = Math.round(topForHour(hk) / 50) * 50, qSp = sp != null ? Math.round(sp * 2) / 2 : null, qDir = dir != null ? Math.round(dir / 10) * 10 : null;
    const key = [qSp, qDir, qTop, P.eddy].join();
    if (key !== windKey && qSp != null && qDir != null) {
      windKey = key;
      const r = solveWind({ w: grid.w, h: grid.h, cellM: grid.cell_m, ground: groundM, topM: qTop, speed: qSp, dirFrom: qDir, eddy: P.eddy, seed: 1 });
      if (!windTex) { windTex = new THREE.DataTexture(new Uint8Array(grid.w * grid.h * 2), grid.w, grid.h, THREE.RGFormat, THREE.UnsignedByteType); windTex.minFilter = windTex.magFilter = THREE.LinearFilter; windTex.flipY = false; }
      windTex.image.data.set(r.rg); windTex.needsUpdate = true; U.uWind.value = windTex; U.uWindScale.value = r.scale; windMs = r.ms;
      let m = 0; for (let q = 0; q < r.rg.length; q++) { const a = Math.abs(r.rg[q] - 128); if (a > m) m = a; } windMax = m * r.scale * 1.42; occKey = '';
    }
    U.uFlowOn.value = windTex ? 1 : 0;
    U.uFlowT.value = U.uFrame.value * (grid.frame_min || 60) * 60 * P.flowSpeed; // simulation seconds, scaled
  }
  let windMs = 0;

  const scaleNow = () => (P.res > 0 ? P.res : TIERS[tier].scale);
  const vres = () => P.vres || (isTouch ? 1 : 2), vlayers = () => P.vlayers || (isTouch ? 16 : 24);
  const rtOpts = { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false };
  const mrt = (w, h) => { const r = new THREE.WebGLMultipleRenderTargets(w, h, 2, rtOpts); r.texture[1].minFilter = r.texture[1].magFilter = THREE.NearestFilter; return r; }; // [0] colour + opacity, [1] packed fog depth (nearest: packed values must not blend)
  function disposeRT() {
    if (sceneRT) { sceneRT.dispose(); sceneRT.depthTexture && sceneRT.depthTexture.dispose(); }
    [fogRT, motionRT, accRT[0], accRT[1], smallRT, histRT[0], histRT[1]].forEach((r) => r && r.dispose());
    sceneRT = fogRT = motionRT = smallRT = null; accRT = [null, null]; histRT = [null, null]; accN = 0; lastFogTex = null; lastFogDepth = null;
  }
  let msOver = -1; // app.js (beta, Settings > Performance): -1 = tier default, otherwise the sample count wanted for the scene target
  const msNow = () => (msOver >= 0 ? msOver : TIERS[tier].ms);
  function ensureRT(renderer) {
    const T = TIERS[tier], sc = scaleNow(); renderer.getDrawingBufferSize(sz);
    const w = Math.max(2, sz.x | 0), h = Math.max(2, sz.y | 0);
    if (sceneRT && w === rtW && h === rtH && msNow() === rtMs && sc === rtScale) return;
    disposeRT(); rtW = w; rtH = h; rtMs = msNow(); rtScale = sc;
    const dt = new THREE.DepthTexture(w, h); dt.format = THREE.DepthFormat; dt.type = THREE.UnsignedIntType;
    sceneRT = new THREE.WebGLRenderTarget(w, h, { samples: msNow(), depthTexture: dt, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, type: THREE.UnsignedByteType, colorSpace: THREE.SRGBColorSpace });
    const fw = Math.max(2, Math.round(w * sc)), fh = Math.max(2, Math.round(h * sc));
    fogRT = new THREE.WebGLRenderTarget(fw, fh, rtOpts);
    const mk = soft ? (sc > .75 ? .5 : .7) : .5; motionRT = new THREE.WebGLRenderTarget(Math.max(2, Math.round(fw * mk)), Math.max(2, Math.round(fh * mk)), rtOpts);
    accRT = [new THREE.WebGLRenderTarget(fw, fh, rtOpts), new THREE.WebGLRenderTarget(fw, fh, rtOpts)];
    if (!soft) { smallRT = mrt(Math.ceil(fw / 4), Math.ceil(fh / 4)); histRT = [mrt(fw, fh), mrt(fw, fh)]; }
    U.uDepth.value = sceneRT.depthTexture; CU.uScene.value = sceneRT.texture; CU.uDepthC.value = sceneRT.depthTexture;
  }

  /* ---- hour volumes */
  function ensureVolStore() {
    if (!grid) return false;
    const w = grid.w * vres(), h = grid.h * vres(), d = vlayers(), key = w + 'x' + h + 'x' + d + (sky3 ? 'xs' : '');
    if (scratch && key === volKey) return true;
    cache.forEach((e) => e.rt.dispose()); cache.length = 0; if (scratch) scratch.dispose();
    const o = { depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, type: THREE.UnsignedByteType, format: THREE.RedFormat };
    scratch = new THREE.WebGL3DRenderTarget(w, h, d, o); setupVolTex(scratch.texture, THREE.RedFormat);
    volKey = key; BA.uD.value = d; BB.uA.value = scratch.texture;
    return true;
  }
  function setupVolTex(t, f) { t.format = f; t.type = THREE.UnsignedByteType; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.wrapR = THREE.ClampToEdgeWrapping; t.generateMipmaps = false; }
  function newVolRT() {
    const [w, h, d] = volKey.split('x').map(Number);
    const f = sky3 ? THREE.RGBAFormat : THREE.RGFormat; // one sky: density, light from above, light through the whole column
    const r = new THREE.WebGL3DRenderTarget(w, h, d, { depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, type: THREE.UnsignedByteType, format: f });
    setupVolTex(r.texture, f); return r;
  }
  function clearVolStore() { cache.forEach((e) => e.rt.dispose()); cache.length = 0; if (scratch) { scratch.dispose(); scratch = null; } volKey = ''; }
  const hoursOf = (k) => k * (grid ? grid.frame_min || 60 : 60) / 60; // data hour k -> hours since the start
  function topForHour(hk) { // hk = hours since the start of the fog data
    if (P.topSrc === 'fixed') return P.topFixed;
    if (wx && wx.series) return topAt(wx.series, hk * 60 / stepMin, P);
    if (wx && wx.top != null) return Math.min(P.topMax, Math.max(P.topMin, wx.top));
    return 200;
  }
  function windOffset(hours, out) { // metres the noise has drifted with the mean wind after `hours`
    if (wx && wx.wind && P.advect > 0) out.set(wx.wind[0], 0, wx.wind[1]).multiplyScalar(hours * 3600 * P.advect); else out.set(0, 0, 0);
    return out;
  }
  /* ---- 3D fog data (guide 04): index.json fog3d atlases, decoded on demand, 8 frames kept */
  let d3Canvas = null, d3Ctx = null, tvCanvas = null, tvCtx = null;
  const d3 = { info: null, base: '', sfx: '', keep: [], pending: new Set(), missing: new Set(),
    zero: null, cache: createLru(8, (e) => { e.dead = true; if (e.tex && !e.empty) e.tex.dispose(); if (e.bmp) e.bmp.close(); }) };
  const d3On = () => !!(P.data3d && d3.info && grid && usable(d3.info, grid));
  function d3Fail(id) { d3.pending.delete(id); d3.missing.add(id); }
  const d3Url = (kf) => (kf.src === 'f' ? tv.dir : d3.base) + kf.vol + (kf.src === 'f' ? '' : d3.sfx); // fog5 file names carry a content hash, no suffix needed
  function d3Commit(id, info, top, src, bmp) { // uploads the decoded atlas directly to WebGL (zero 1M-pixel JS copy) and builds coarse colMax at half-res
    if (d3.info !== info) { d3.pending.delete(id); if (bmp) bmp.close(); return; }
    try {
      const W = info.cols * info.w, H = info.rows * info.h;
      if (src.width !== W || src.height !== H) throw new Error('atlas size');
      const tex = new THREE.Texture(src);
      tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
      tex.generateMipmaps = false; tex.flipY = false; tex.needsUpdate = true;
      // Coarse 320 m occupancy only needs 2x2 subsampled cells: draw into a half-size scratch canvas (4x fewer pixels to read back)
      const sw = Math.max(1, W >> 1), sh = Math.max(1, H >> 1);
      if (!d3Canvas || d3Canvas.width !== sw || d3Canvas.height !== sh) {
        d3Canvas = document.createElement('canvas'); d3Canvas.width = sw; d3Canvas.height = sh;
        d3Ctx = d3Canvas.getContext('2d', { willReadFrequently: true });
      }
      d3Ctx.drawImage(src, 0, 0, sw, sh);
      const rgba = d3Ctx.getImageData(0, 0, sw, sh).data;
      const w = info.w, h = info.h, nz = info.nz, cols = info.cols, cm = new Uint8Array(w * h);
      const hw = w >> 1, hh = h >> 1;
      for (let k = 0; k <= top && k < nz; k++) {
        const ox = (k % cols) * hw, oy = ((k / cols) | 0) * hh;
        for (let y = 0; y < hh; y++) {
          const rowSrc = ((oy + y) * sw + ox) << 2, rowDst = (y << 1) * w;
          for (let x = 0; x < hw; x++) { if (rgba[rowSrc + (x << 2)] >= 1) cm[rowDst + (x << 1)] = 255; }
        }
      }
      d3.cache.set(id, { k: id, tex, bmp: bmp || null, colMax: cm, topLayer: top }, d3.keep);
      d3.pending.delete(id);
    } catch (e) { if (bmp) bmp.close(); d3Fail(id); }
  }
  function d3Load(kf) { // starts decoding key frame kf off the main thread via createImageBitmap when available (falls back to Image)
    const I = d3.info; if (!kf || !I || d3.cache.has(kf.id) || d3.pending.has(kf.id) || d3.missing.has(kf.id)) return;
    if (kf.src === 'f' && kf.vol && !tvInfoOk()) { d3.missing.add(kf.id); return; }
    if (!kf.vol) {
      if (kf.src === 'f' && !kf.empty) { d3.missing.add(kf.id); return; }
      // no file for this hour or 5-minute frame = the data says no fog: an explicit empty entry (never the 2D fallback)
      if (!d3.zero) { d3.zero = new THREE.DataTexture(new Uint8Array([0]), 1, 1, THREE.RedFormat, THREE.UnsignedByteType); d3.zero.needsUpdate = true; }
      d3.cache.set(kf.id, emptyEntry(kf.id, I, d3.zero), d3.keep); return;
    }
    const id = kf.id, top = kf.top != null ? kf.top : I.nz - 1, info = I, url = d3Url(kf);
    d3.pending.add(id);
    if (typeof createImageBitmap === 'function' && typeof fetch === 'function') {
      fetch(url).then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.blob(); })
        .then((blob) => createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }).catch(() => createImageBitmap(blob)))
        .then((bmp) => d3Commit(id, info, top, bmp, bmp))
        .catch(() => d3Fail(id));
      return;
    }
    const img = new Image();
    img.onload = () => d3Commit(id, info, top, img, null);
    img.onerror = () => d3Fail(id);
    img.src = url;
  }
  function d3State(kf) { // { e } loaded, { loading } coming, {} none for this key frame (no file, failed, or off)
    if (!d3.info) return {};
    const e = d3.cache.get(kf.id); if (e) return { e };
    d3Load(kf); return d3.pending.has(kf.id) ? { loading: true } : {};
  }
  /* ---- 5-minute fog frames (guide 08 part B, lab switch travel): fog5/index.json -> a key frame line (fogtravel.js); the hourly tile sheets of fog5 decode on demand, 3 kept */
  const tv = { src: null, dir: '', parsed: null, lines: new Map(), lineSig: '', fetching: false, poll: null, shown: null, bad: false, stride: 1, hps: 0, lastH: null, lastT: 0, lastChange: 0, pendingIdx: null,
    sheets: createLru(3, (e) => { e.dead = true; if (e.tex) e.tex.dispose(); }), pending: new Set(), failed: new Set() };
  const tvInfoOk = () => !!(tv.parsed && d3.info && ['nz', 'dz_m', 'cols', 'rows', 'w', 'h'].every((q) => tv.parsed.info[q] === d3.info[q]));
  const tvOn = () => !!(P.travel && tv.parsed && !tv.bad && grid && (grid.frame_min || 60) === 60);
  function tvLine() { // the key frames for the current stride (hourly frames outside the window, 5-minute frames inside it)
    const n = U.uNT.value, v3 = d3On(), sig = [tv.parsed.generated, tv.parsed.frames.length, n, tv.stride, d3.info ? 1 : 0, d3.base, v3 ? 1 : 0].join('|');
    if (sig !== tv.lineSig) { tv.lines.clear(); tv.lineSig = sig; }
    let L = tv.lines.get(tv.stride);
    if (!L) { L = buildLine({ n, files: d3.info ? d3.info.files : null, top_layer: d3.info ? d3.info.top_layer : null }, tv.parsed, tv.stride, v3); tv.lines.set(tv.stride, L); }
    return L;
  }
  function tvCommit(name, pr, src, bmp) { // decodes one fog5 tile sheet using a reusable scratch canvas
    tv.pending.delete(name);
    if (tv.parsed !== pr && !(tv.parsed && tv.parsed.frames.some((f) => f.tile === name))) { if (bmp) bmp.close(); return; }
    try {
      const g = pr.info, W = src.width, H = src.height; if (W % g.w || H % g.h || W < g.w || H < g.h) throw new Error('sheet size');
      if (!tvCanvas || tvCanvas.width !== W || tvCanvas.height !== H) {
        tvCanvas = document.createElement('canvas'); tvCanvas.width = W; tvCanvas.height = H;
        tvCtx = tvCanvas.getContext('2d', { willReadFrequently: true });
      }
      tvCtx.drawImage(src, 0, 0);
      const rgba = tvCtx.getImageData(0, 0, W, H).data, px = new Uint8Array(W * H);
      for (let i = 0, j = 0; i < px.length; i++, j += 4) px[i] = rgba[j];
      if (bmp) bmp.close();
      const tex = new THREE.DataTexture(px, W, H, THREE.RedFormat, THREE.UnsignedByteType);
      tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping; tex.generateMipmaps = false; tex.flipY = false; tex.needsUpdate = true;
      tv.sheets.set(name, { tex, px, W, H, cols: W / g.w, rows: H / g.h }, tv.keepSheets);
    } catch (e) { if (bmp) bmp.close(); tv.failed.add(name); tv.bad = true; bakeVer++; } // a bad sheet: back to the hourly data for good (until a newer index)
  }
  function tvSheet(kf) { // the decoded tile sheet of a fog5 frame, or null while it loads
    const e = tv.sheets.get(kf.tile); if (e) return e;
    if (tv.pending.has(kf.tile) || tv.failed.has(kf.tile)) return null;
    tv.pending.add(kf.tile); const name = kf.tile, pr = tv.parsed, url = tv.dir + name;
    if (typeof createImageBitmap === 'function' && typeof fetch === 'function') {
      fetch(url).then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.blob(); })
        .then((blob) => createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }).catch(() => createImageBitmap(blob)))
        .then((bmp) => tvCommit(name, pr, bmp, bmp))
        .catch(() => { tv.pending.delete(name); tv.failed.add(name); tv.bad = true; bakeVer++; });
      return null;
    }
    const img = new Image();
    img.onload = () => tvCommit(name, pr, img, null);
    img.onerror = () => { tv.pending.delete(name); tv.failed.add(name); tv.bad = true; bakeVer++; };
    img.src = url; return null;
  }
  function tvApply(parsed) { // make an index current
    tv.parsed = parsed; tv.lines.clear(); tv.lineSig = ''; tv.failed.clear(); tv.bad = false; tv.shown = null; bakeVer++; occKey = ''; lastVsig = null;
  }
  async function tvFetch() { // read fog5/index.json (fixed name: never cached); a newer one replaces the current one at a moment the frames on screen do not change
    if (!tv.src || tv.fetching) return; tv.fetching = true;
    try {
      const r = await fetch(tv.src.url, { cache: 'no-store' }); if (!r.ok) throw new Error('http ' + r.status);
      const parsed = parseIndex(await r.json(), tv.src.t0ms);
      if (!parsed) { if (!tv.parsed) tv.bad = true; return; }
      if (!isNewer(tv.parsed, parsed)) return;
      if (!tv.parsed) tvApply(parsed); else tv.pendingIdx = parsed; // swapped in prepVoxel once the shown frames would not change
    } catch (e) { if (!tv.parsed) tv.bad = true; } finally { tv.fetching = false; }
  }
  function tvSync() { // lab switch or source changed: fetch now, and every 5 minutes while on
    const want5 = !!(P.travel && tv.src);
    if (want5 && !tv.parsed && !tv.bad && !tv.fetching) tvFetch();
    if (want5 && !tv.poll) tv.poll = setInterval(tvFetch, 300000);
    if (!want5 && tv.poll) { clearInterval(tv.poll); tv.poll = null; }
  }
  const hourlyKf = (k) => ({ id: k, hk: hoursOf(k), src: 'h', k, tile: null, slot: -1, vol: d3.info && d3.info.files ? d3.info.files[k] || null : null, top: d3.info && d3.info.top_layer && d3.info.top_layer[k] != null ? d3.info.top_layer[k] : null, kind: 'observed' });
  let lastVsig = null;
  function bakeHour(renderer, e, kf, d3e) {
    const t0 = performance.now(); let top = topForHour(kf.hk) * EX, vh = top * (1 + P.bump * .8) + 4; const D = vlayers();
    if (d3e && sky3) { // one sky: the data as it is (absolute heights, no noise); skydeck.js puts the billows on while drawing
      vh = top = Math.min(d3.info.nz, d3e.topLayer + 2) * d3.info.dz_m * EX; BA.uTex3.value = d3e.tex; BA.uUse3.value = 1;
    } else if (d3e) {
      // Smooth the 3D volume ceiling with topForHour(kf.hk) so integer 25m steps in d3e.topLayer never rescale the 24 voxel layers abruptly between 5-min frames
      const d3Vh = volumeHeight(d3e.topLayer, d3.info, EX);
      vh = kf.src === 'f' ? Math.max(d3Vh, Math.min((d3.info.nz + 1) * d3.info.dz_m * EX, top + 50 * EX)) : d3Vh;
      top = vh; BA.uTex3.value = d3e.tex; BA.uUse3.value = 1;
    } else BA.uUse3.value = 0;
    const sh = kf.src === 'f' && !d3e ? tv.sheets.get(kf.tile) : null; // 3D data: the 2D tile is not read
    if (sh) { BA.uTex.value = sh.tex; BA.uTiles.value.set(sh.cols, sh.rows, grid.w, grid.h); BA.uTexel.value.set(1 / sh.W, 1 / sh.H); BA.uFrame.value = kf.slot; }
    else { BA.uTex.value = U.uTex.value; BA.uTiles.value.copy(U.uTiles.value); BA.uTexel.value.copy(U.uTexel.value); BA.uFrame.value = kf.k; }
    // For 5-minute travel frames, keep uOff anchored to the rounded hour so VOX_FS's terrain-aware wind drift (dA, dB) smoothly carries the billows without fighting a per-5-min night-average uOff shift
    BA.uTop.value = top; BA.uVH.value = vh; windOffset(kf.src === 'f' ? Math.round(kf.hk) : kf.hk, BA.uOff.value);
    for (let l = 0; l < D; l++) { BA.uLayer.value = l; renderer.setRenderTarget(scratch, l); renderer.render(sky3 ? cityAScene : bakeAScene, ortho); }
    for (let l = 0; l < D; l++) { BA.uLayer.value = l; renderer.setRenderTarget(e.rt, l); renderer.render(sky3 ? cityBScene : bakeBScene, ortho); }
    e.k = kf.id; e.hk = kf.hk; e.kf = kf; e.ver = bakeVer; e.vh = vh; e.stamp = ++bakes; e.src3 = d3e ? 1 : 0; e.d3 = d3e || null;
    bakeMs = performance.now() - t0; // CPU-side submit time (the GPU work is asynchronous); bench() measures it synchronously
  }
  function getVol(renderer, kf, budget, keep, d3e) {
    let e = cache.find((c) => c.k === kf.id);
    if (e && e.ver === bakeVer && e.src3 === (d3e ? 1 : 0)) { e.used = frameNo; return e; }
    if (budget.n <= 0) return e || null; // stale (or nothing): reuse what there is, bake next frame
    if (kf.src === 'f' && !d3e && !tvSheet(kf)) return e || null; // the 2D tile sheet of this 5-minute frame is still loading
    if (!e) {
      if (cache.length < 3) { e = { k: kf.id, rt: newVolRT(), ver: -1 }; cache.push(e); }
      else { e = cache.filter((c) => !keep.includes(c.k)).sort((a, b) => a.used - b.used)[0]; }
    }
    budget.n--; bakeHour(renderer, e, kf, d3e); e.used = frameNo; return e;
  }

  /* ---- coarse occupancy (320 m columns) from the sprite pixels, for hours kA and kB, dilated so drift and filtering never cut fog off */
  function readSprite(img) {
    try {
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
      const cx = c.getContext('2d', { willReadFrequently: true }); cx.drawImage(img, 0, 0);
      const d = cx.getImageData(0, 0, img.width, img.height).data, out = new Uint8Array(img.width * img.height);
      for (let i = 0, j = 0; i < out.length; i++, j += 4) out[i] = d[j];
      spritePx = out; spriteW = img.width;
    } catch (e) { spritePx = null; } // unreadable: no skipping
  }
  function updateOcc(kfA, kfB, d3A, d3B, span) { // span = hours between the two key frames (the drift between them)
    if (!grid) return;
    const kA = kfA.id, kB = kfB.id, ow = Math.ceil(grid.w / OCC_CELLS), oh = Math.ceil(grid.h / OCC_CELLS);
    const drift = P.advect > 0 && wx && wx.wind ? Math.hypot(wx.wind[0], wx.wind[1]) * 3600 * span * P.advect : 0;
    const fdrift = P.flow && U.uFlowOn.value ? windMax * 3600 * span * P.advect : 0;
    const r = 1 + Math.ceil(Math.max(drift, fdrift) / (OCC_CELLS * grid.cell_m));
    const sh = (kf) => (kf.src === 'f' ? tv.sheets.get(kf.tile) : null), shA = sh(kfA), shB = sh(kfB);
    const key = [kA, kB, ow, oh, r, U.uDbg.value > 0, !!spritePx, U.uDens.value > 0, d3A ? 1 : 0, !!shA, !!shB].join(',');
    if (key === occKey && occTex) return; occKey = key;
    const raw = new Uint8Array(ow * oh);
    if (d3A && U.uDbg.value <= 0) { // 3D data: a cell is occupied when any of its columns has fog at any level
      for (const cm of [d3A.colMax, d3B.colMax]) for (let y = 0; y < grid.h; y++) { const oy = Math.floor(y / OCC_CELLS) * ow; for (let x = 0; x < grid.w; x++) if (cm[y * grid.w + x] >= 1) raw[oy + Math.floor(x / OCC_CELLS)] = 255; }
    } else if (U.uDbg.value > 0) raw.fill(255);
    else for (const kf of [kfA, kfB]) {
      const fiv = kf.src === 'f', S = fiv ? sh(kf) : null, px = fiv ? (S && S.px) : spritePx, W = fiv ? (S && S.W) : spriteW, cols = fiv ? (S && S.cols) : grid.cols, k = fiv ? kf.slot : kf.k;
      if (!px) { raw.fill(255); continue; } // unreadable: no skipping
      const tr = Math.floor(k / cols), tc = k - tr * cols, x0 = tc * grid.w, y0 = tr * grid.h;
      for (let y = 0; y < grid.h; y++) {
        const row = (y0 + y) * W + x0, oy = Math.floor(y / OCC_CELLS) * ow;
        for (let x = 0; x < grid.w; x++) if (px[row + x] > 0) raw[oy + Math.floor(x / OCC_CELLS)] = 255;
      }
    }
    // G = highest ground in the (dilated) cell, so rays also skip the clear air above the fog layer of that column
    const gmax = new Uint8Array(ow * oh);
    if (htU8) for (let y = 0; y < grid.h; y++) for (let x = 0; x < grid.w; x++) { const o = Math.floor(y / OCC_CELLS) * ow + Math.floor(x / OCC_CELLS); if (htU8[y * grid.w + x] > gmax[o]) gmax[o] = htU8[y * grid.w + x]; }
    const occ = new Uint8Array(ow * oh * 2);
    for (let y = 0; y < oh; y++) for (let x = 0; x < ow; x++) {
      let m = 0, g = 0;
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        const yy = y + dy, xx = x + dx; if (yy < 0 || yy >= oh || xx < 0 || xx >= ow) continue;
        if (raw[yy * ow + xx]) m = 255; if (gmax[yy * ow + xx] > g) g = gmax[yy * ow + xx];
      }
      occ[(y * ow + x) * 2] = m; occ[(y * ow + x) * 2 + 1] = htU8 ? Math.min(255, g + 1) : 255;
    }
    if (occTex && (occTex.image.width !== ow || occTex.image.height !== oh)) { occTex.dispose(); occTex = null; }
    if (!occTex) { occTex = new THREE.DataTexture(occ, ow, oh, THREE.RGFormat, THREE.UnsignedByteType); occTex.minFilter = occTex.magFilter = THREE.NearestFilter; occTex.flipY = false; }
    else occTex.image.data.set(occ);
    occTex.needsUpdate = true; U.uOcc.value = occTex;
    U.uOccN.value.set(grid.w / OCC_CELLS, grid.h / OCC_CELLS); // the grid measured in occupancy cells (the last cell may be partial)
  }

  /* everything that depends on settings, time or weather */
  function applyTop() {
    const h = wx ? wx.at : 0; topM = topAt(wx && wx.series, h, P);
    if (P.topSrc !== 'fixed' && wx && !wx.series && wx.top != null) topM = Math.min(P.topMax, Math.max(P.topMin, wx.top));
    const top = topM * EX, mx = U.uHtMax.value;
    U.uH.value = top;
    if (P.mode !== 'voxel') U.uYmax.value = mx * P.follow + top + 2;
    windOffset(U.uFrame.value * (grid ? grid.frame_min || 60 : 60) / 60, U.uOff.value);
  }
  let lastBakeSig = '', paramVer = 0, passes = 0;
  function applyParams() {
    U.uFollow.value = P.follow; U.uSoft.value = P.soft; U.uDetail.value = P.detail; U.uWarp.value = P.warp; U.uDither.value = even && sky3 ? -1 : P.dither; if (tech && tech.set) tech.set(U, P);
    U.uEdge.value = P.edgeFade; BA.uBump.value = P.bump; U.uShadow.value = P.shadow; U.uSkip.value = P.skip ? 1 : 0;
    const K = BASE_EXTINCTION_PER_M / EX; U.uK.value = K; BB.uK.value = K * SHADOW_EXTINCTION_RATIO; // shadow uses a lower extinction: forward scattering lets more sun through
    if (P.mode === 'sheets') { if (tier !== 0) setTier(0, 'lab'); }
    else if (soft) { const q = { sharp: 3, saver: 1 }[P.quality] || baseTier; if (tier !== q) setTier(q, 'menu'); }
    else if (tier === 0) setTier(baseTier, 'lab');
    const bSig = [P.mode, P.follow, P.soft, P.bump, P.warp, P.advect, P.topSrc, P.topFixed, P.topMin, P.topMax, P.smooth, P.vres, P.vlayers, P.data3d, P.travel].join('|');
    if (bSig !== lastBakeSig) { lastBakeSig = bSig; bakeVer++; occKey = ''; }
    deck.uniforms.uClose.value = P.close ? 1 : 0; deck.uniforms.uBelly.value = P.belly || 0; deck.uniforms.uBright.value = P.bright || 0; deck.uniforms.uUnder.value = P.under ? 1 : 0; deck.uniforms.uVeil.value = P.veil ? 1 : 0; deck.uniforms.uHiDist.value = P.hiDist ? 1 : 0; airNow(); paramVer++;
    applyTop(); if (lastL) setLight(lastL); tvSync();
  }
  let lightSig = '', softLight = '';
  function setLight(L) {
    if (!L) return; lastL = L;
    nightness = Math.min(1, Math.max(0, -L.sunEl / 8)); airNow(); CU.uStreet.value = onStreet * nightness;
    const lin = (a) => a.map((x) => Math.pow(Math.max(x, 0), 2.2));
    const hor = lin(L.hor), zen = lin(L.zen), fl = [.22, .28, .42].map((x) => x * P.night); // night floor close to the daytime fog colour so night fog stays visible
    U.uAmb.value.set(...hor.map((h, i) => Math.max(h * .65 + zen[i] * .35, fl[i]) * 1.3));
    U.uSun.value.set(...L.sunDir); U.uSunCol.value.set(...L.sunCol); U.uSunI.value = (Math.max(L.sunDir[1], 0) > 0 ? 1.1 : 0) * P.sun;
    U.uMoon.value.set(...L.moonDir); U.uMoonCol.value.set(.35, .42, .6).multiplyScalar(.28 * L.illum * P.night);
    const film = (x) => (x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14); // the sky dome's own tone curve (sky.js), so far haze meets the drawn horizon without a line
    for (const [u, k] of [[U.uHaze, 1], [U.uHazeLo, .55]]) if (u) u.value.set(...L.hor.map((h) => Math.min(1, film(Math.max(h, 0) * k * (L.expo || 1)))));
    U.uCity.value = Math.min(1, Math.max(0, (-L.sunEl - 4) / 10));
    lightSig = [U.uAmb.value.toArray(), U.uSun.value.toArray(), U.uSunCol.value.toArray(), U.uSunI.value, U.uMoon.value.toArray(), U.uMoonCol.value.toArray(), U.uCity.value].join();
    softLight = [...U.uAmb.value.toArray(), ...U.uSun.value.toArray(), ...U.uSunCol.value.toArray(), U.uSunI.value, ...U.uMoon.value.toArray(), ...U.uMoonCol.value.toArray(), U.uCity.value].map((x) => x.toFixed(2)).join();
  }

  function setTier(n, why) {
    n = Math.max(0, Math.min(3, n)); if (n === tier) return; tier = n;
    if (n === 0) { disposeRT(); if (last && !sheets.ready) sheets.build(last.png, last.g).then(() => sheets.setVisible(want)); else sheets.setVisible(want); }
    else sheets.setVisible(false);
    if (tier0) tier0(n, why);
  }

  function build(png, g) {
    last = { png, g }; ready = false; dts.length = 0;
    return new Promise((resolve) => {
      new THREE.TextureLoader().load(png, (t) => {
        t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
        if (tex) tex.dispose(); tex = t; readSprite(t.image);
        const meta = getMeta(), terrainH = getTerrainH(), wm = g.w * g.cell_m, hm = g.h * g.cell_m, ox = g.x0 - meta.x0, oz = -(g.y0 - meta.y0);
        // ground height texture (scene units, 1 texel per fog cell), 8 bit: height / uHtMax
        const w = g.w, h = g.h, raw = new Float32Array(w * h); let mx = 1;
        for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) { // row 0 = north (z = oz - hm), same as the sprite
          const x = ox + (c + .5) / w * wm, z = oz - hm + (r + .5) / h * hm, v = terrainH ? Math.max(terrainH.at(x, z), 0) : 0; raw[r * w + c] = v; if (v > mx) mx = v;
        }
        const u8 = new Uint8Array(w * h); for (let k = 0; k < u8.length; k++) u8[k] = Math.round(raw[k] / mx * 255);
        if (htTex) htTex.dispose(); htTex = new THREE.DataTexture(u8, w, h, THREE.RedFormat, THREE.UnsignedByteType); htTex.minFilter = htTex.magFilter = THREE.LinearFilter; htTex.needsUpdate = true; htTex.flipY = false;
        htU8 = u8; U.uHt.value = htTex; U.uHtMax.value = mx; U.uTex.value = t; grid = g;
        groundM = new Float32Array(raw.length); for (let k = 0; k < raw.length; k++) groundM[k] = raw[k] / EX; windKey = '';
        U.uTiles.value.set(g.cols, g.rows, g.w, g.h); U.uNT.value = g.cols * g.rows; U.uTexel.value.set(1 / t.image.width, 1 / t.image.height);
        U.uGo.value.set(ox, oz - hm); U.uGs.value.set(wm, hm);
        applyParams();
        ready = true; if (tier === 0) sheets.build(png, g); resolve(true);
      }, undefined, () => { toast('Fog layer unavailable'); resolve(false); });
    });
  }

  function camMoved(camera) {
    const a = camera.matrixWorld.elements, b = camera.projectionMatrix.elements; let moved = false;
    for (let i = 0; i < 16; i++) {
      if (Math.abs(camEls[i] - a[i]) > 1e-4 * (1 + Math.abs(a[i]))) moved = true; camEls[i] = a[i];
      if (Math.abs(camEls[16 + i] - b[i]) > 1e-6 * (1 + Math.abs(b[i]))) moved = true; camEls[16 + i] = b[i];
    }
    return moved;
  }
  function setCamUniforms(camera) {
    U.uInvProj.value.copy(camera.projectionMatrixInverse); U.uCamRot.value.setFromMatrix4(camera.matrixWorld); U.uCam.value.copy(camera.position);
    U.uPix.value = 2 * Math.tan((camera.fov || 50) * Math.PI / 360) / Math.max(rtH * rtScale, 1);
    U.uNear.value = CU.uNearC.value = camera.near; U.uFar.value = CU.uFarC.value = camera.far;
  }
  function stepsFor(vox) { const T = TIERS[tier]; return Math.min(48, P.steps > 0 ? P.steps : (vox ? (deck.on ? (soft ? T.csteps : T.ssteps) : T.vsteps) : T.steps)); }
  function fogPass(renderer, target, steps, jit) {
    U.uSteps.value = steps; U.uJit.value = jit; passes++;
    renderer.setRenderTarget(target); renderer.render(P.mode === 'voxel' ? (target.isWebGLMultipleRenderTargets ? (sky3 ? skyMRTScene : voxMRTScene) : (sky3 ? skyScene : voxScene)) : marchScene, ortho);
  }
  /// The hills that matter are those in view: around somebody on the road, ahead of a camera high up
  function hillsAt(camera) {
    const e = camera.matrixWorld.elements, x = -e[8], z = -e[10], l = Math.hypot(x, z) || 1, up = camera.position.y / EX - (landAt(camera.position.x, camera.position.z) || 0), f = Math.min(Math.max(up - 40, 0) * 9, 2600);
    return { x: camera.position.x + x / l * f, z: camera.position.z + z / l * f };
  }
  /* the same for a place without the city's fog: the wide clouds alone. The frame is hours since t0ms of setSky */
  function prepWide(renderer) {
    const L = lastL || { sunDir: [0, 1, 0], moonDir: [0, -1, 0] }, s = deck.prep(renderer, { ms: tv.t0ms + U.uFrame.value * 3600000, sunDir: L.sunDir, moonDir: L.moonDir, wind: null, city: null });
    if (!s) return lastVsig;
    U.uYmax.value = deck.maxTopM * EX; U.uCityOn.value = 0; U.uFlowOn.value = 0;
    const px = P.redraw === 'always' || tech ? .01 : Math.max(Math.abs(U.uCam.value.y / EX - deck.maxTopM), 250) * U.uPix.value * .8, sh = deck.shift;
    return (lastVsig = `wide|${s}|${Math.round(sh.x / px)},${Math.round(sh.y / px)}`);
  }
  /* pick and (if needed) bake the hour volumes for the shown time; sets the voxel uniforms; returns a state signature */
  function prepVoxel(renderer) {
    const one = !!(P.oneSky && deck.on && (wide || d3On())); if (one !== sky3) { sky3 = one; U.uDither.value = even && one ? -1 : P.dither; bakeVer++; lastVsig = null; occKey = ''; if (one) skyScenes(); }
    if (wide) return one ? prepWide(renderer) : null;
    if (!ensureVolStore()) return null;
    frameNo++;
    const f = Math.max(0, Math.min(U.uNT.value - 1, U.uFrame.value)), now = performance.now();
    const trav = tvOn();
    let kfA, kfB, mixT, next;
    if (trav) { // 5-minute frames inside the fog5 window, hourly outside; one blend between two key frames always
      const hnow = hoursOf(f);
      if (tv.lastH !== null && hnow !== tv.lastH) { const dt = Math.max(0.001, (now - tv.lastT) / 1000); tv.hps = tv.hps * 0.7 + 0.3 * (Math.abs(hnow - tv.lastH) / dt); tv.lastChange = now; }
      if (now - tv.lastChange > 500) tv.hps = 0;
      tv.lastH = hnow; tv.lastT = now;
      const want = strideFor(tv.hps, tv.parsed.stepMin); // every 5-minute frame, or every third while playing faster than one frame per 0.5 s (with a little hysteresis)
      if (want !== tv.stride && (want === 3 ? strideFor(tv.hps * 1.2, tv.parsed.stepMin) === 3 : strideFor(tv.hps * 0.8, tv.parsed.stepMin) === 1)) tv.stride = want;
      if (tv.pendingIdx) { // a newer index: swap when the two frames on screen are the same in it (hashed names), so nothing visibly changes
        const old = tv.stride, np = tv.pendingIdx, L2 = buildLine({ n: U.uNT.value, files: d3.info ? d3.info.files : null, top_layer: d3.info ? d3.info.top_layer : null }, np, old, d3On());
        if (swapIsInvisible(tv.shown, L2, hnow)) { tv.pendingIdx = null; tvApply(np); }
      }
      const L = tvLine(), br = bracket(L, hnow, P.travelEase || 0);
      kfA = br.a; kfB = br.b; mixT = kfB !== kfA ? br.mix : 0; next = L[Math.min(L.length - 1, br.i + 2)];
      tv.shown = { a: kfA, b: kfB };
      tv.keepSheets = [kfA.tile, kfB.tile, next && next.tile];
      if (next && next.src === 'f' && !next.vol) tvSheet(next); // prefetch the next sheet
    } else {
      const kA = Math.floor(f), kB = Math.min(kA + 1, U.uNT.value - 1);
      mixT = kB > kA ? f - kA : 0; kfA = hourlyKf(kA); kfB = hourlyKf(kB); next = hourlyKf(kB + 1);
    }
    const budget = { n: cache.some((c) => c.ver === bakeVer) ? 1 : 2 }; // bake at most one volume per frame once something is on screen
    // 3D data (guide 04): both key frames of a blend come from 3D files or both from the 2D tile; while a file is still loading the previous volume stays up
    let d3A = null, d3B = null;
    if (d3On()) {
      d3.keep = [kfA.id, kfB.id];
      const sA = d3State(kfA), sB = mixT > .001 ? d3State(kfB) : sA; if (next && next.vol) d3Load(next);
      if (sA.e && sB.e) { d3A = sA.e; d3B = sB.e; }
      else if ((sA.loading || sB.loading) && lastVsig && cache.some((c) => c.ver === bakeVer)) return lastVsig;
    }
    const keep = [kfA.id, kfB.id];
    let eA = getVol(renderer, kfA, budget, keep, d3A), eB = mixT > .001 ? getVol(renderer, kfB, budget, keep, d3B) : null;
    if (!eA && eB) { eA = eB; mixT = 0; }
    if (!eA) return null;
    if (!eB) { eB = eA; if (eA.k !== kfB.id) mixT = 0; }
    if (d3A && eA.src3 !== eB.src3 && lastVsig) return lastVsig;   // never blend a 3D-baked hour with a 2D-baked one: keep the previous picture until the other hour is baked (next frame)
    U.uVolA.value = eA.rt.texture; U.uVolB.value = eB.rt.texture; U.uVHa.value = eA.vh; U.uVHb.value = eB.vh; U.uMixT.value = mixT;
    U.uYmax.value = U.uHtMax.value * P.follow + Math.max(eA.vh, eB.vh) + 2;
    const span = eB.hk > eA.hk ? eB.hk - eA.hk : (trav && eA.kf && eA.kf.src === 'f' ? tv.parsed.stepMin / 60 : (grid ? (grid.frame_min || 60) / 60 : 1)); // hours between the two volumes: the drift between them is the wind over that time
    const ds = grid ? 3600 * span * P.advect : 0; U.uDriftS.value = ds;
    if (P.advect > 0 && wx && wx.wind && grid) U.uDrift.value.set(wx.wind[0] * ds / U.uGs.value.x, wx.wind[1] * ds / U.uGs.value.y);
    else U.uDrift.value.set(0, 0);
    updateWind(eA.hk);
    if (sky3) {
      const ms = tv.t0ms + hoursOf(f) * 3600000, L = lastL || { sunDir: [0, 1, 0], moonDir: [0, -1, 0] };
      const ds_ = deck.prep(renderer, { ms, sunDir: L.sunDir, moonDir: L.moonDir, wind: U.uFlowOn.value && windTex ? { tex: windTex, scale: U.uWindScale.value, key: windKey } : null,
        city: { x: U.uGo.value.x, z: U.uGo.value.y, w: U.uGs.value.x, h: U.uGs.value.y } });
      if (!ds_) return lastVsig; // the first frame is still loading
      U.uYmax.value = Math.max(deck.maxTopM * EX, eA.vh, eB.vh); U.uCityOn.value = d3A && d3B ? 1 : 0; if (!soft) U.uDens3.value = P.density3 || 1;
      if (soft) { // what has moved less than a pixel on the nearest cloud is not drawn again
        const px = P.redraw === 'always' || tech ? .01 : Math.max(Math.abs(U.uCam.value.y / EX - deck.maxTopM), 250) * U.uPix.value * .8, sh = deck.shift;
        return (lastVsig = `soft|${ds_}|${Math.round(sh.x / px)},${Math.round(sh.y / px)}|${eA.k}:${eA.stamp}|${eB.k}:${eB.stamp}|${mixT.toFixed(P.redraw === 'always' || tech ? 5 : 2)}`);
      }
      return (lastVsig = `sky|${ds_}|${U.uFlowT.value.toFixed(1)}|${eA.k}:${eA.stamp}|${eB.k}:${eB.stamp}|${mixT.toFixed(4)}`);
    }
    updateOcc(eA.kf, eB.kf, d3A && d3B && eA.src3 && eB.src3 ? d3A : null, d3A && d3B && eA.src3 && eB.src3 ? d3B : null, span); // 3D occupancy only when both volumes are 3D
    return (lastVsig = `${U.uFlowOn.value}:${U.uFlowT.value.toFixed(2)}|${eA.k}:${eA.stamp}|${eB.k}:${eB.stamp}|${mixT.toFixed(4)}`);
  }

  /* guide 08 B.4: at the real wind speed the fine detail moves more than a pixel per frame once playback is fast, and reprojecting the 1-in-16 history would ghost it.
     More than 0.5 m of drift per rendered frame (60 per second) at the current playback rate: no history this frame (the half-resolution path has none). Real time x1 is 0.08 m. */
  function fastFlow() {
    if (!P.flow || !U.uFlowOn.value || !wx || !wx.windMs) return false;
    const hps = tv.hps || 0, sp = wx.windMs[Math.max(0, Math.min(wx.windMs.length - 1, Math.round(U.uFrame.value * (grid ? grid.frame_min || 60 : 60) / stepMin)))] || 0;
    return sp * P.flowSpeed * hps * 3600 / 60 > 0.5;
  }
  function renderFrame(renderer, scn, camera, plain) { // plain (optional): how app.js wants the scene drawn when the fog pass is not running (beta: through its own multisampled target)
    const draw = plain || (() => renderer.render(scn, camera));
    lastR = renderer; lastScn = scn; lastCam = camera;
    if (tier === 0 || !ready || !want || CU.uMix.value < 0.01) { phase = 'off'; draw(); return; }
    const vox = P.mode === 'voxel', prev = renderer.getRenderTarget(), now = performance.now();
    ensureRT(renderer);
    if (!tvOn()) { const hnow = hoursOf(U.uFrame.value); if (tv.lastH !== null && hnow !== tv.lastH) { const dt = Math.max(0.001, (now - tv.lastT) / 1000); tv.hps = tv.hps * 0.7 + 0.3 * (Math.abs(hnow - tv.lastH) / dt); tv.lastChange = now; } if (now - tv.lastChange > 500) tv.hps = 0; tv.lastH = hnow; tv.lastT = now; }
    let vsig = vox ? prepVoxel(renderer) : '';
    if (vox && vsig === null) { renderer.setRenderTarget(prev); draw(); phase = 'waiting for data'; return; }
    setCamUniforms(camera);
    if (hills && sky3 && deck.frame && hills.frame(renderer, hillsAt(camera), now, deck.frame.a.wind)) { vsig += `|${now}`; U.uYmax.value += spill.SPILL.reach * EX; } // the fog on the hills moves on every frame
    renderer.setRenderTarget(sceneRT); renderer.render(scn, camera); CU.uUp.value = 0;
    if (!vox) { // procedural march: unchanged pipeline (its noise drifts with wall time, so every frame is new)
      fogPass(renderer, fogRT, stepsFor(false), 0); CU.uFog.value = fogRT.texture; CU.uBlur.value = qs.get('blur') === '0' ? 0 : P.blur;
      CU.uFogTexel.value.set(1 / fogRT.width, 1 / fogRT.height); phase = 'march';
    } else {
      if (camMoved(camera)) { lastMoveT = now; accN = 0; }
      const calm = soft && sky3, key = calm ? [vsig, softLight, paramVer, U.uDens3.value, rtW, rtH, rtScale, bakeVer].join('|') : [vsig, U.uDens.value, lightSig, U.uDbg.value, rtW, rtH, rtScale, U.uOff.value.x, U.uOff.value.z, bakeVer].join('|');
      if (key !== lastKey) { lastKey = key; accN = 0; if (calm) { if (now - lastKeyT < 50) lastFastT = now; running = now - lastKeyT < 1500; lastKeyT = now; } }
      if (now - lastKeyT > 1500) running = false;
      if (now - lastFullT > STILL_REFRESH_MS && accN >= (calm ? SOFT_PASSES : P.accum)) accN = 0; // refresh now and then (catches scene changes the fog cannot see)
      const blur0 = qs.get('blur') === '0' ? 0 : P.blur;
      curVP.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      if (calm && tech) {
        const sh = deck.moved, r = own.frame({ renderer, trace: (rt, n, jit) => fogPass(renderer, rt, n, jit), steps: stepsFor(true), tier, key, moved: lastMoveT === now, moveNow: sh, w: rtW * rtScale, h: rtH * rtScale, depth: sceneRT.depthTexture, vp: curVP, now, camera });
        CU.uFog.value = r.tex; CU.uFogTexel.value.set(1 / r.w, 1 / r.h); CU.uBlur.value = r.blur; phase = r.phase;
        if (r.dist) { CU.uUp.value = rtMs > 0 ? 2 : 1; CU.uFogD.value = r.dist; CU.uFogN.value.set(r.w, r.h); CU.uFogAt.value.set(r.at, r.at * r.w / r.h); }
      } else if (calm) { // no pixel has a random start here, so one pass is a finished picture: half resolution while things move, then full, then a few passes for smooth outlines
        const moving = now - Math.max(lastMoveT, lastFastT) < MOTION_LINGER_MS;
        if (moving) {
          if (key !== motionKey || lastMoveT === now) { deck.uniforms.uFind.value = 24; fogPass(renderer, motionRT, stepsFor(true), 0); deck.uniforms.uFind.value = 40; motionKey = key; }
          CU.uFog.value = motionRT.texture; CU.uFogTexel.value.set(1 / motionRT.width, 1 / motionRT.height); accN = 0; phase = 'moving (half resolution)';
        } else {
          if (accN < (running ? 1 : SOFT_PASSES)) { // while the clock runs one pass is enough, the next one is due soon
            const o = SOFT_AA[accN]; U.uAA.value.set(o[0] / fogRT.width, o[1] / fogRT.height); fogPass(renderer, fogRT, stepsFor(true), accN / SOFT_PASSES); U.uAA.value.set(0, 0);
            const dst = accRT[accCur ^ 1]; AU.uPrev.value = accRT[accCur].texture; AU.uNew.value = fogRT.texture; AU.uW.value = 1 / (accN + 1);
            renderer.setRenderTarget(dst); renderer.render(accScene, ortho); accCur ^= 1; accN++; lastFullT = now; phase = 'refining';
          } else phase = accN < SOFT_PASSES ? 'waiting' : 'still (fog reused)';
          CU.uFog.value = accRT[accCur].texture; CU.uFogTexel.value.set(1 / fogRT.width, 1 / fogRT.height); motionKey = '';
        }
        CU.uBlur.value = scaleNow() < .75 || moving ? 1 : 0; // only to keep the edges of buildings clean where the fog has fewer pixels than the screen
      } else if (P.motion && now - lastMoveT < MOTION_LINGER_MS && P.taa && !soft && lastFogTex && !fastFlow()) { // camera moving: trace 1 pixel in 16 at full quality, reproject the rest
        const [ox, oy] = BAYER[taaN++ & 15];
        U.uSubOn.value = 1; U.uSub.value.set(ox, oy); U.uFull.value.set(fogRT.width, fogRT.height);
        fogPass(renderer, smallRT, stepsFor(true), 0); U.uSubOn.value = 0;
        let dst = histRT[histCur ^ 1]; if (dst.texture[0] === lastFogTex) { histCur ^= 1; dst = histRT[histCur ^ 1]; }
        TU.uSmall.value = smallRT.texture[0]; TU.uSmallD.value = smallRT.texture[1]; TU.uHist.value = lastFogTex; TU.uHistD.value = lastFogDepth; TU.uHasD.value = lastFogDepth ? 1 : 0; TU.uDepthR.value = sceneRT.depthTexture; TU.uPrevVP.value.copy(lastVP);
        TU.uSubR.value.set(ox, oy); TU.uFullR.value.set(fogRT.width, fogRT.height); TU.uSmallN.value.set(smallRT.width, smallRT.height);
        renderer.setRenderTarget(dst); renderer.render(taaScene, ortho); histCur ^= 1;
        CU.uFog.value = dst.texture[0]; nextFogDepth = dst.texture[1]; CU.uFogTexel.value.set(1 / fogRT.width, 1 / fogRT.height); CU.uBlur.value = blur0 * .5; accN = 0; phase = 'moving (1 in 16)';
      } else if (P.motion && now - lastMoveT < MOTION_LINGER_MS) { // camera moving: half resolution, fewer steps, no refinement
        fogPass(renderer, motionRT, Math.max(6, Math.round(stepsFor(true) * P.motionSteps)), 0);
        CU.uFog.value = motionRT.texture; CU.uFogTexel.value.set(1 / motionRT.width, 1 / motionRT.height); CU.uBlur.value = blur0; accN = 0; phase = 'moving';
      } else if (P.accum > 0) {
        if (accN < P.accum) { // one more jittered full-quality pass, averaged in
          fogPass(renderer, fogRT, stepsFor(true), accN === 0 ? 0 : (accN * 0.6180339887) % 1);
          const dst = accRT[accCur ^ 1]; AU.uPrev.value = accRT[accCur].texture; AU.uNew.value = fogRT.texture; AU.uW.value = 1 / (accN + 1);
          renderer.setRenderTarget(dst); renderer.render(accScene, ortho); accCur ^= 1; accN++; lastFullT = now; phase = 'refining';
        } else phase = 'still (fog reused)';
        CU.uFog.value = accRT[accCur].texture; CU.uFogTexel.value.set(1 / fogRT.width, 1 / fogRT.height); CU.uBlur.value = blur0 * Math.max(0, 1 - (accN - 1) / 4);
      } else {
        fogPass(renderer, fogRT, stepsFor(true), 0); CU.uFog.value = fogRT.texture; CU.uFogTexel.value.set(1 / fogRT.width, 1 / fogRT.height); CU.uBlur.value = blur0; phase = 'every frame';
      }
    }
    if (vox) { lastFogTex = CU.uFog.value; lastFogDepth = nextFogDepth; nextFogDepth = null; lastVP.copy(curVP); }
    // above a veil of high cloud no street burns through it: they are dimmed like the ground beside them
    CU.uGlow.value = (scene.userData.fogGlow || 0) * (P.veil ? 1 - Math.min(1, Math.max(0, camera.position.y / 6000 - 1)) : 1); CU.uSkyC.value.z = sky3 && vox ? 1 : 0;
    if (CU.uSkyC.value.z) { const r = deck.uniforms.uDeckRW.value; CU.uSkyC.value.x = r.x + r.z / 2; CU.uSkyC.value.y = r.y + r.w / 2; }
    renderer.setRenderTarget(prev); renderer.render(compScene, ortho);
  }

  /* lab benchmark: median ms of the fog pass alone (GPU-synchronised with a 1-pixel read), plus a synchronised bake of one hour */
  function bench(n = 5, opts = {}) {
    const r = lastR; if (!r || !fogRT || tier === 0) return null;
    const gl = r.getContext(), px = new Uint8Array(4), vox = P.mode === 'voxel', prev = r.getRenderTarget();
    if (lastCam) setCamUniforms(lastCam);
    if (vox) prepVoxel(r);
    if (own && vox && sky3) { // a technique of its own: whole frames of it, as while the camera moves
      ensureRT(r); const ts = [], one = () => { own.frame({ renderer: r, trace: (rt, n_, jit) => fogPass(r, rt, n_, jit), steps: stepsFor(true), tier, key: 'bench', moved: true, moveNow: deck.moved, w: rtW * rtScale, h: rtH * rtScale, depth: sceneRT.depthTexture, vp: curVP, now: performance.now(), camera: lastCam }); r.setRenderTarget(fogRT); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
      one(); for (let i = 0; i < n; i++) { const t0 = performance.now(); one(); ts.push(performance.now() - t0); }
      r.setRenderTarget(prev); ts.sort((a, b) => a - b); return { ms: ts[ts.length >> 1], min: ts[0], steps: 0, res: scaleNow(), mode: own.name || 'own', size: [Math.round(rtW * rtScale), Math.round(rtH * rtScale)], info: info() };
    }
    const taa = opts.motion && P.taa && !soft && vox, steps = opts.motion && !taa ? Math.max(6, Math.round(stepsFor(vox) * P.motionSteps)) : stepsFor(vox), target = taa ? smallRT : opts.motion ? motionRT : fogRT;
    if (taa) { U.uSubOn.value = 1; U.uSub.value.set(1, 2); U.uFull.value.set(fogRT.width, fogRT.height); }
    const times = [];
    fogPass(r, target, steps, 0); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); // warm-up
    for (let i = 0; i < n; i++) { const t0 = performance.now(); fogPass(r, target, steps, 0); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); times.push(performance.now() - t0); }
    let bake = null;
    if (vox && opts.bake !== false && cache.length) {
      const e = cache[0], t0 = performance.now(); bakeHour(r, e, e.kf, e.d3 && !e.d3.dead ? e.d3 : null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); bake = performance.now() - t0;
    }
    r.setRenderTarget(prev); accN = 0; U.uSubOn.value = 0;
    times.sort((a, b) => a - b);
    return { ms: times[times.length >> 1], min: times[0], steps, res: scaleNow() * (opts.motion ? .5 : 1), mode: P.mode, bakeMs: bake, size: [target.width, target.height], info: info() };
  }

  const stats = () => { if (!dts.length) return { med: 0, p95: 0 }; const s = [...dts].sort((a, b) => a - b); return { med: s[s.length >> 1], p95: s[Math.min(s.length - 1, Math.floor(s.length * .95))] }; };
  function info() {
    if (!tier) return 'fog tier 0 (sheets)';
    const vox = P.mode === 'voxel', st = stepsFor(vox);
    if (!vox) return `fog march tier ${tier} (${st} steps, ${Math.round(scaleNow() * 100)}% res) top ${Math.round(topM)} m`;
    const [w, h, d] = (volKey || '0x0x0').split('x');
    return `fog voxel${tvOn() ? ' + 5-min frames' : ''} tier ${tier} (${st} steps, ${Math.round(scaleNow() * 100)}% res, ${w}x${h}x${d} voxels) top ${Math.round(topM)} m\n${phase}${phase === 'refining' ? ' ' + accN + '/' + (soft && sky3 ? SOFT_PASSES : P.accum) : ''}; ${bakes} hour bakes, last ${bakeMs.toFixed(1)} ms submit${U.uFlowOn.value ? `; wind field ${windMs.toFixed(0)} ms` : ''}`;
  }

  return {
    build, renderFrame, bench, info,
    /* hooks for render-on-demand and the Performance settings (app.js): busy = the fog still changes without any input */
    busy() { if (!want || !ready) return false; if (tier === 0) return true; return phase !== 'still (fog reused)'; },
    setMsaa(n) { msOver = n; },
    /// How often the clouds were traced since the start: the playground shows it beside the frame rate, because a page can run at 60 while its clouds move at 10.
    get passes() { return passes; },
    /// Free the graphics memory: the playground swaps whole controllers.
    dispose() { this.setSky(null); this.setTravel(null); this.setData3d(null); disposeRT(); clearVolStore(); deck.dispose(); if (hills) hills.dispose(); if (own) own.dispose(); sheets.clear(); ready = false; want = false; },
    /// How much of the volume is laid over the picture, 0..1: it hands over to the street's own fog on the way down (city/oneworld.js).
    /// 0 seen from above, 1 on the street (city/oneworld.js): tones the night fog down where you stand in it.
    /// Haze of the weather near the street: how many times the clearest day's (city/weather.js airHaze), 1 = none added. glow 0..1: low cloud that sends the city's light back. The setting "air" makes it stronger or weaker.
    setAir(k, glow = 0) { if (k !== airK || glow !== airGlow) { airK = k; airGlow = glow; airNow(); paramVer++; } },
    get air() { return deck.uniforms.uAirK.value; },
    setStreet(k) { onStreet = k; airNow(); CU.uStreet.value = onStreet * nightness; },
    setMix(k) { CU.uMix.value = k; if (tier === 0) sheets.setVisible(want && k > 0.5); },
    clear() { ready = false; sheets.clear(); },
    get ready() { return ready || sheets.ready; },
    get tier() { return tier; },
    setTier,
    setVisible(v) { want = v; if (tier === 0) sheets.setVisible(v); },
    /* soft: 1 = the measured amount of cloud, less = see through it (the shape of the clouds stays) */
    setDensity(v) { if (soft) { U.uDens3.value = v * v; const d = .33 * Math.max(v, .1); if (d !== U.uDens.value) { U.uDens.value = d; if (!sky3) { bakeVer++; occKey = ''; } } sheets.setDensity(v); return; } if (v !== U.uDens.value) { U.uDens.value = v; bakeVer++; occKey = ''; } sheets.setDensity(v); },
    setFrame(f) { if (f !== U.uFrame.value) { U.uFrame.value = f; applyTop(); } sheets.setFrame(f); },
    /* weather for the shown time: at = fractional index into the weather series, series = fog_top_m, step_min = weather step,
       wind_ms/wind_dir = hourly arrays (dir = from, degrees). { top } alone keeps the old behaviour. */
    setWeather(w) {
      if (!w) return;
      if (w.step_min) stepMin = w.step_min;
      const nw = { windMs: w.wind_ms || null, windDir: w.wind_dir || null, top: w.top, at: w.at != null ? w.at : 0, series: w.series || null, windSrc: w.wind_ms || null, wind: wx && wx.windSrc && wx.windSrc === w.wind_ms ? wx.wind : null };
      if (!nw.wind && w.wind_ms && w.wind_dir) { // mean wind vector (towards) in scene axes: x east, z = -north
        let ex = 0, ez = 0, n = 0; w.wind_ms.forEach((s, i) => { const d = w.wind_dir[i]; if (s == null || d == null) return; const r = d * Math.PI / 180; ex += -Math.sin(r) * s; ez += Math.cos(r) * s; n++; });
        nw.wind = n ? [ex / n, ez / n] : null;
      }
      const seriesChanged = !wx || wx.series !== nw.series || wx.windSrc !== nw.windSrc;
      wx = nw; if (seriesChanged) bakeVer++; applyTop();
    },
    /* guide 04: the index.json "fog3d" entry (or null), the folder of the files and the cache-busting suffix; live nights only (replay nights call it with null) */
    setData3d(info, base, sfx) {
      d3.info = info || null; d3.base = base || ''; d3.sfx = sfx || ''; d3.pending.clear(); d3.missing.clear(); lastVsig = null;
      for (const k of d3.cache.keys()) { const e = d3.cache.get(k); e.dead = true; if (e.tex && !e.empty) e.tex.dispose(); }
      d3.cache = createLru(8, (e) => { e.dead = true; if (e.tex && !e.empty) e.tex.dispose(); });
      if (info) { BA.uDz.value = info.dz_m; BA.uNz.value = info.nz; BA.uAt.value.set(info.cols, info.rows); BA.uT3.value.set(info.w, info.h); }
      bakeVer++; occKey = '';
    },
    get data3d() { return d3On(); },
    /* guide 08 B: src = { url: fog5/index.json, t0ms: time of data hour 0 } or null; used when the lab switch travel is on (live nights, beta) */
    setTravel(src) {
      if (tv.poll) { clearInterval(tv.poll); tv.poll = null; }
      tv.src = src ? { url: src.url, t0ms: src.t0ms } : null; tv.dir = src ? src.url.replace(/[^/]*$/, '') : '';
      tv.parsed = null; tv.pendingIdx = null; tv.bad = false; tv.lines.clear(); tv.lineSig = ''; tv.shown = null; tv.failed.clear(); tv.pending.clear();
      for (const k of tv.sheets.keys()) { const e = tv.sheets.get(k); e.dead = true; if (e.tex) e.tex.dispose(); }
      tv.sheets = createLru(3, (e) => { e.dead = true; if (e.tex) e.tex.dispose(); });
      lastVsig = null; bakeVer++; occKey = ''; tvSync();
    },
    get travel() { return tvOn(); },
    /* the one sky of the wide view and the city: src = { url: sky/index.json, t0ms } or null (live nights, beta) */
    setSky(src) { tv.t0ms = src ? src.t0ms : 0; deck.setSource(src ? { url: src.url, index: src.index, frame: src.frame } : null, () => { lastVsig = null; }); lastVsig = null; bakeVer++; },
    get oneSky() { return !!(P.oneSky && deck.on && (wide || d3On())); },
    /// In place of build() for a place outside the city (clouds/anywhere.js): no fog files, only the wide clouds that setSky brings. Needs a soft technique. The ground under the city's box is moved out of sight.
    openWide() { wide = ready = true; U.uEnd.value = CU.uEndC.value = .9999998; /* the near plane is at 0.3 m there, so .99999 is only 20 km away and far hills would count as sky */ U.uGo.value.set(1e7, 1e7); applyParams(); },
    skyInfo() { return deck.frame; }, hills, hillsAt,
    /* the kind (observed | interpolated | forecast) of the 5-minute fog frame at app time f (data hours), or null outside the 5-minute window or with the switch off */
    travelKind(f) { if (!tvOn()) return null; return kindAt(tvLine(), hoursOf(f)); },
    setLight,
    get params() { return { ...P }; },
    setParams(patch) { Object.assign(P, patch || {}); applyParams(); },
    get topM() { return topM; },
    stats,
    update(camera, dist, tSec) {
      U.uTime.value = tSec; sheets.update(camera, dist, tSec);
      const now = performance.now(); if (lastNow) { dts.push(now - lastNow); if (dts.length > 60) dts.shift(); } lastNow = now;
      if (P.auto && dts.length === 60 && tier > 0) { // governor: one notch down after a slow window, never back up in the same session
        const med = stats().med;
        if (med > 22) { dts.length = 0; setTier(tier - 1, med.toFixed(0) + ' ms median'); }
      }
    },
  };
}
