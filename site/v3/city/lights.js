/* Street lights over the whole city, for the views from higher up: one warm dot per lamp post of the road graph, all in one draw.
   The posts are the ones the street view puts its lamps on (game/render/city.js), so a dot turns into a lamp as you come down.
   Render only, and nothing is loaded for it: the caller hands over the graph it already has. */
import { VIEW_EX } from '../game/render/scale.js';
import { lampPosts } from '../game/render/city.js';
import { create as createLandmarks } from './landmarks.js';

const LAMP_H = 7.5;            // m above the street
/* How far the city's lights and lit streets show through thin fog seen from high up at night, 0..1. The one setting for it: fog2.js reads
   what is put on the scene from it. It is only set while Street life is on, so the weather map reads as it always has. */
export const GLOW_THROUGH_FOG = 0.85;
const NEAR = 220, FAR = 520;   // m from the camera: unseen nearer than NEAR (the real lamps are there), full beyond FAR

/** x, y, z (scene units) and a fixed random rank 0..1 for every post. The rank says which dots go first when they would crowd. */
export function lampDots(graph, ex = VIEW_EX) {
  const posts = lampPosts(graph), a = new Float32Array(posts.length * 4);
  posts.forEach((p, i) => { a.set([p.x, (p.y + LAMP_H) * ex, p.z, ((Math.imul(i + 1, 2654435761) >>> 8) % 1024) / 1024], i * 4); });
  return a;
}

const VS = `
  attribute float rank; uniform float uPx, uK; varying float vA; varying float vTone;
  void main(){
    vec4 mv = viewMatrix * vec4(position, 1.);
    float d = -mv.z;
    float keep = clamp(2200. / max(d, 1.), .12, 1.);          // far off, fewer and brighter dots instead of a grey wash
    float size = clamp(uPx * 5. / max(d, 1.), 1.6 * uK, 7. * uK);
    vA = smoothstep(${NEAR.toFixed(1)}, ${FAR.toFixed(1)}, d) * (1. - smoothstep(keep - .06, keep + .001, rank)) * mix(1., 1.5, 1. - keep);
    vTone = fract(rank * 37.);
    gl_PointSize = vA > .003 ? size : 0.;
    gl_Position = projectionMatrix * mv;
  }`;
const FS = `
  uniform float uNight; varying float vA; varying float vTone;
  void main(){
    float r = length(gl_PointCoord - .5) * 2.;
    float a = (1. - smoothstep(.25, 1., r)) * vA * uNight;
    if (a < .01) discard;
    vec3 col = mix(vec3(1., .54, .16), vec3(1., .8, .48), step(.8, vTone));  // sodium, with some newer white-warm lamps
    gl_FragColor = vec4(col * a * .8, 1.);
    #include <colorspace_fragment>
  }`;

/** world is accepted for symmetry with the other city parts; the graph carries the street heights. */
export function create({ THREE, scene, graph, world = null, measured = false }) {
  const dots = lampDots(graph || (world && world.graph)), n = dots.length / 4;
  const geo = new THREE.BufferGeometry(), buf = new THREE.InterleavedBuffer(dots, 4);
  geo.setAttribute('position', new THREE.InterleavedBufferAttribute(buf, 3, 0));
  geo.setAttribute('rank', new THREE.InterleavedBufferAttribute(buf, 1, 3));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uNight: { value: 1 }, uPx: { value: 1000 }, uK: { value: 1 } },
    vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const mesh = new THREE.Points(geo, mat); mesh.name = 'city-lights'; mesh.frustumCulled = false; mesh.renderOrder = 5;
  const size = new THREE.Vector2();
  mesh.onBeforeRender = (renderer, _s, camera) => {
    renderer.getDrawingBufferSize(size);
    mat.uniforms.uPx.value = size.y * camera.projectionMatrix.elements[5] * 0.5; // pixels per metre at 1 m
    mat.uniforms.uK.value = Math.max(1, renderer.getPixelRatio());
  };
  scene.add(mesh);
  const landmarks = createLandmarks({ THREE, scene, measured });
  return {
    count: n,
    /** cameraHeight: metres above the ground. night: 0 (day) to 1. */
    update(cameraHeight, night = 1) {
      mat.uniforms.uNight.value = night; mesh.visible = night > 0.01 && cameraHeight > 40;
      landmarks.update(night, cameraHeight < 9e4);
      // cameraHeight 1e5 is city/oneworld.js saying Street life is off
      scene.userData.fogGlow = cameraHeight < 9e4 ? GLOW_THROUGH_FOG * night * Math.min(1, Math.max(0, (cameraHeight - 250) / 900)) : 0;
    },
    dispose() { landmarks.dispose(); scene.userData.fogGlow = 0; scene.remove(mesh); geo.dispose(); mat.dispose(); },
  };
}
