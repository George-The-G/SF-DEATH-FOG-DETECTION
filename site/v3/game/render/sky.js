/* Game sky (P1-D): the viewer's live sun, moon and stars (../../sky.js), plus what a street in fog needs on top of it: a haze band with
   the orange glow of the city, the scene fog (THREE.FogExp2, so every material that keeps fog: true matches), and two lights for them.
   Render only. */
import { createSky as createViewerSky } from '../../sky.js';
import { QUALITY } from './city.js';

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix3 = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

/** Colours and levels for a sun elevation (degrees), fog amount 0..1 and low cloud cover 0..1. Colours are sRGB triples. bright: the clear mountain air of a level, a bluer sky and a stronger sun when there is no fog. */
export function lightFor(sunEl, fog, cloud = 0, bright = false) {
  const night = 1 - smooth(-8, 4, sunEl), dusk = smooth(-10, 0, sunEl) * (1 - smooth(2, 16, sunEl)), clear = bright ? 1 - smooth(0.12, 0.35, fog) : 0;
  const day = mix3(mix3([0.66, 0.72, 0.79], [0.56, 0.72, 0.90], clear), [0.80, 0.82, 0.84], fog), dark = mix3([0.07, 0.085, 0.15], [0.34, 0.325, 0.37], fog); // lit from below by the city: fog reads as fog at night
  const keyBase = mix3([0.95, 0.9, 0.8], [1.14, 1.04, 0.88], clear);
  const skyBase = mix3([0.85, 0.9, 1.0], [0.76, 0.86, 1.02], clear);
  const gndBase = mix3([0.5, 0.47, 0.43], [0.44, 0.40, 0.34], clear);
  return {
    night,
    fogColor: mix3(mix3(day, dark, night), [0.55, 0.38, 0.34], dusk * 0.6),
    skyLight: mix3(mix3(skyBase, [0.8, 0.81, 0.83], cloud), [0.42, 0.47, 0.66], night),
    ground: mix3(gndBase, [0.24, 0.18, 0.16], night),
    keyColor: mix3(mix3(keyBase, [0.26, 0.32, 0.48], night), [0.95, 0.55, 0.3], dusk).map((v) => v * (1 - 0.6 * fog) * (1 - 0.7 * cloud)),
  };
}

/** Exp2 fog density: clear air still ends the world at the draw distance; fog 1 leaves about 70 m of street. */
const CLEAR_FOG = 0.1, CLEAR_DRAW = 36000; // the fog amount of clear air (city/weather.js), and how far one sees through it: the same air the clouds are seen through (skydeck.js)
export function fogDensity(fog, drawDistance) { return 1.7 / drawDistance + fog * fog * (3.7 / 180); }

/** Share of windows lit at a local minute of the day (busiest after dusk, quiet in the small hours). */
export function litFraction(minute) {
  const h = (((minute / 60) % 24) + 24) % 24;
  const keys = [[0, 0.2], [3, 0.07], [6, 0.22], [8, 0.3], [12, 0.15], [17, 0.35], [20, 0.45], [22, 0.35], [24, 0.2]];
  for (let i = 1; i < keys.length; i++) if (h <= keys[i][0]) return keys[i - 1][1] + (keys[i][1] - keys[i - 1][1]) * (h - keys[i - 1][0]) / (keys[i][0] - keys[i - 1][0]);
  return 0.2;
}

/* The band is a flat sheet across the view. In the city it stands at depth .999, about 600 m ahead. On a level (uBack) it lies behind all land: there one sees for miles, and a sheet in front of the
   far hills cuts them off along a line that moves as the camera turns. The scene fog grows with the distance and is all the haze the land needs. */
const HAZE_VS = `varying vec2 vNdc; uniform float uBack; void main(){ vNdc = position.xy; gl_Position = vec4(position.xy, mix(.999, 1., uBack), 1.); }`;
const BACK_FROM = 0.12; // fog below which a level's sky needs no band: the clouds bring their own haze (skydeck.js)
const HAZE_FS = `precision highp float;
  varying vec2 vNdc;
  uniform mat4 uInvProj; uniform mat3 uCamRot; uniform vec3 uFog, uGlow; uniform float uFogAmt, uMix, uClear, uBack;
  void main(){
    vec4 v = uInvProj * vec4(vNdc, 1., 1.);
    float up = normalize(uCamRot * (v.xyz / v.w)).y;
    float band = 1. - smoothstep(0., .08 + uFogAmt * .7, up);      // fog climbs the sky as it thickens
    band *= mix(1., smoothstep(${BACK_FROM.toFixed(2)} * uBack, .2 + .15 * uBack, uFogAmt), uClear);           // clear air: no band without fog
    float a = uMix * max(band, smoothstep(.12, .75, uFogAmt) * .9);     // thick enough, it takes the stars too
    vec3 col = uFog + uGlow * (1. - smoothstep(0., .3, up)) * (1. - smoothstep(-.1, 0., -up));
    gl_FragColor = vec4(mix(col / 12.92, pow((col + .055) / 1.055, vec3(2.4)), step(.04045, col)), a);
    #include <colorspace_fragment>
  }`;

const CLOCK = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' });
/** Minute of the day in San Francisco. */
export function localMinute(ms) { const p = CLOCK.formatToParts(ms), n = (t) => +p.find((x) => x.type === t).value; return n('hour') * 60 + n('minute'); }

/** shared: the weather app's own sky object (../../sky.js), which then draws the sun, moon and stars and keeps its own lights. setMix(k) says how much of
    the street's haze and fog is on, 0 from above to 1 on the street.
    place: { lat, lon } of a level; San Francisco without it. Returns at once; `ready` resolves when the sun, moon and stars are in. setTime takes the game clock in epoch ms. */
export function createSky({ THREE, scene, camera, renderer, starsUrl = 'stars.bin', quality = 'med', shared = null, place }) {
  let clear = false, bright = false, mix = 1, base = null, gone = false, when = NaN, applied = NaN;
  const fog = new THREE.FogExp2(0x202028, 0.001); scene.fog = fog;
  const hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 2.2), key = new THREE.DirectionalLight(0xffffff, 1.6);
  if (!shared) scene.add(hemi, key);

  const uni = { uInvProj: { value: new THREE.Matrix4() }, uCamRot: { value: new THREE.Matrix3() }, uFog: { value: new THREE.Color() }, uGlow: { value: new THREE.Color() }, uFogAmt: { value: 0.4 }, uMix: { value: 1 }, uClear: { value: 0 }, uBack: { value: 0 } };
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const mat = new THREE.ShaderMaterial({ uniforms: uni, vertexShader: HAZE_VS, fragmentShader: HAZE_FS, transparent: true, depthWrite: false, depthTest: true });
  const haze = new THREE.Mesh(geo, mat); haze.frustumCulled = false; haze.renderOrder = -900; haze.name = 'haze-band'; scene.add(haze);
  let flat = false; haze.userData.setFlat = (v) => { flat = v; apply(); }; // the playground's way back to the sheet, to compare (play/level.js)

  let amount = 0.4, cloud = 0, draw = (QUALITY[quality] || QUALITY.med).draw, minute = 21 * 60, sunEl = -30;
  const L = { night: 1, litFraction: 0.35, key: new THREE.Color(), keyDir: new THREE.Vector3(0.4, 0.8, 0.35).normalize(), sky: new THREE.Color(), ground: new THREE.Color(), fogColor: new THREE.Color() };

  /* clear air: only fog that is there is drawn. Otherwise the view ends at the draw distance in any weather, and gray haze stands in for low cloud */
  const seen = () => (clear ? Math.max(0, amount - CLEAR_FOG) / (1 - CLEAR_FOG) : amount), density = () => fogDensity(seen(), clear ? CLEAR_DRAW : draw) * mix;
  const showBand = () => { haze.visible = mix > 0.002 && !(uni.uBack.value && uni.uFogAmt.value <= BACK_FROM); }; // a pass over the whole screen less where nothing would show
  function apply() {
    const c = lightFor(sunEl, amount, cloud, bright), srgb = THREE.SRGBColorSpace;
    L.night = c.night; L.litFraction = litFraction(minute);
    L.fogColor.setRGB(...c.fogColor, srgb); L.sky.setRGB(...c.skyLight, srgb); L.ground.setRGB(...c.ground, srgb); L.key.setRGB(...c.keyColor, srgb);
    fog.color.copy(L.fogColor); fog.density = density();
    uni.uFog.value.setRGB(...c.fogColor); // the haze shader writes to the screen directly, so it takes the sRGB values
    uni.uGlow.value.setRGB(0.20 * c.night, 0.10 * c.night, 0.04 * c.night); uni.uClear.value = clear ? 1 : 0; uni.uFogAmt.value = clear ? seen() : Math.max(amount, 0.62 * cloud); uni.uBack.value = bright && clear && !flat ? 1 : 0; showBand(); // low cloud closes the sky as thick fog does, without hiding the street
    scene.userData.gameLight = L;
    hemi.color.copy(L.sky); hemi.groundColor.copy(L.ground); key.color.copy(L.key); key.position.copy(L.keyDir).multiplyScalar(100);
  }

  function setTime(epochMs) {
    when = epochMs;
    if (!base || !Number.isFinite(epochMs) || Math.abs(epochMs - applied) < 30000) return;
    applied = epochMs;
    base.setTime(epochMs);
    const B = base.light;
    if (B) {
      sunEl = B.sunEl;
      const d = B.sunEl > -4 ? B.sunDir : B.moonDir;
      L.keyDir.set(d[0], Math.max(d[1], 0.25), d[2]).normalize();
    }
    minute = localMinute(epochMs);
    apply();
  }
  const ready = (shared ? Promise.resolve(shared) : createViewerSky({ THREE, scene, camera, renderer, starsUrl, place })).then((b) => {
    if (gone) { if (!shared) b.dispose(); return; }
    base = b;
    // the viewer draws its stars over everything; at street level buildings must hide them
    for (const o of scene.children) if (o.isPoints && o.renderOrder === -999) o.material.depthTest = true;
    setTime(when);
  });
  const api = {
    ready, light: L, setTime, /** The light of the sky dome itself, for the clouds, once it is in */ get dome() { return base && base.light; },
    setFog(v) { amount = Math.min(1, Math.max(0, v)); apply(); },
    /** Low cloud cover, 0..1: a grey sky and softer light. */
    setCloud(v) { if (Math.abs(v - cloud) > 0.005) { cloud = v; apply(); } },
    setMix(k) { mix = k; uni.uMix.value = k; showBand(); fog.density = density(); },
    /** true: see as far as the air allows. Needs the clouds themselves in the sky (fog2.js), since no haze stands in for them. */
    setClear(v) { if (v !== clear) { clear = v; apply(); } },
    /** true: the light of clear mountain air, for a level (see lightFor). */
    setBright(v) { if (v !== bright) { bright = v; apply(); } },
    setQuality(name) { draw = (QUALITY[name] || QUALITY.med).draw; apply(); },
    get fog() { return amount; },
    /** Once a frame, after the camera has moved. The fog amount is set through render/fx.js (scene.userData.fogAmount). */
    update(now) {
      const f = scene.userData.fogAmount;
      if (f !== undefined && f !== amount) api.setFog(f);
      if (base && !shared) base.update(now === undefined ? performance.now() : now);
      camera.updateMatrixWorld();
      uni.uInvProj.value.copy(camera.projectionMatrixInverse); uni.uCamRot.value.setFromMatrix4(camera.matrixWorld);
    },
    dispose() { gone = true; if (base && !shared) base.dispose(); scene.remove(haze, hemi, key); geo.dispose(); mat.dispose(); scene.fog = null; delete scene.userData.gameLight; },
  };
  apply();
  return api;
}
