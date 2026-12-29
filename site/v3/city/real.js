/* What the level generator's steps bring to a part of the city (spikes/pointcloud/photo.py): the color of every roof, the color of the ground, true cliffs, and bushes that can be seen from a street.
   Only a city whose file names ROOFS, PHOTO, NEAR, PATCH and BUSHES has them (city/laser.js filesOf); for any other city nothing here is loaded.
     putRoofs(squares, buffer)          gives squares[i].roof, three bytes a building, 0 0 0 = not known; laser.js draws them
     const R = await loadReal({ F, get, read })   { box, photo: a picture, bushes, ground, before }; photo and bushes are null if they did not load
     world.photo = R; world.bushes = R.bushes     for game/render/city.js and dress.js */
import { readBrush } from '../game/render/brush.js';
import { loadGround } from './ground.js';
import { parseGround } from './laser.js';
import { VIEW_EX, ENTITY_SCALE } from '../game/render/scale.js';

const TILE = /^lasercity\/(try\/)?[a-z]+\.[0-9a-f]+\.(bin|webp)$/, KINDS = ['ROOFS', 'PHOTO', 'NEAR', 'PATCH', 'BUSHES'];
/// The names of these files in a city's list, or nothing unless all of them are there.
export function realFiles(s) {
  if (!KINDS.every((k) => typeof s[k] === 'string' && TILE.test(s[k]) && s[`${k}_BYTES`] > 0) || !/^game\/data\/terrain_[a-z]+\.bin$/.test(s.patch || '') || !(Array.isArray(s.photoBox) && s.photoBox.length === 4 && s.photoBox.every(Number.isFinite))) return {};
  return Object.fromEntries([...KINDS.flatMap((k) => [k, `${k}_BYTES`]), 'patch', 'photoBox'].map((k) => [k, s[k]]));
}

export function putRoofs(squares, buffer) {
  const dv = new DataView(buffer); if (dv.getUint32(0, true) !== 0x31465244) throw new Error('roof colors: not the right file');
  for (let i = 0, n = dv.getUint32(4, true), o = 8; i < n; i++) { const q = squares[dv.getUint32(o, true)], k = dv.getUint32(o + 4, true); if (!q || q.foot.length !== k) throw new Error('roof colors: made for another city'); q.roof = new Uint8Array(buffer, o + 8, k * 3); o += 8 + k * 3 + (4 - k * 3 % 4) % 4; }
}

/// ground: with the true cliffs; before(): as the trees of the file stand on it. It is read when asked for and kept by nobody.
export async function loadReal({ F, get, read, ground: had = null }) { // had: the ground with the cliffs, if it is laid already
  const files = () => get(F.GROUND, F.GROUND_BYTES).then(parseGround), from = (m) => (p) => (m.has(p) ? Promise.resolve(m.get(p)) : read(p)), before = async () => (await loadGround(from(await files()))).terrain;
  const lay = async () => { const [own, patch, near] = await Promise.all([files(), get(F.PATCH, F.PATCH_BYTES), get(F.NEAR, F.NEAR_BYTES)]); return (await loadGround(from(own.set(F.patch, patch)), near)).terrain; }, without = (what, or = () => null) => (e) => { console.warn(`${what} left out:`, e); return or(); }; // the city opens without any of these files
  const [ground, bushes, photo] = await Promise.all([had || lay().catch(without('finer ground', before)), get(F.BUSHES, F.BUSHES_BYTES).then(readBrush).catch(without('bushes')), read(F.PHOTO).then((b) => createImageBitmap(new Blob([b], { type: 'image/webp' }), { colorSpaceConversion: 'none' })).catch(without('the colors of the ground'))]);
  return { box: F.photoBox, bushes, ground, before, photo };
}

/// Bushes as the street draws things: heights stretched, on the ground at(x, z) that is drawn there.
export function standBushes(B, { at }) {
  const y = Float32Array.from(B.y, (v, i) => { const g = at(B.x[i], B.z[i]); return (g === g ? g : v) * VIEW_EX; }); return { ...B, y, h: B.h.map((v) => v * ENTITY_SCALE) }; // on the drawn ground, which follows the survey to about half a metre
}

/// Trees of the file stand on the ground of before, or on a sidewalk over it. Where a cliff moved the ground they go along; one on a sidewalk stays, unless the ground is above it now.
export function seatTrees(S, { ground, before }) {
  for (let i = 0; i < S.n; i++) { const g = ground.at(S.x[i], S.z[i]), b = before.at(S.x[i], S.z[i]), d = g - b; if (Math.abs(d) > .05) S.y[i] = S.y[i] - b > .2 ? Math.max(S.y[i], g) : S.y[i] + d; }
  return S;
}

// @sec: how it is drawn
/// The ground's picture for the ground shader (GND_FS in game/render/city.js, PHOTO).
export function groundLook(THREE, R) {
  if (!R.photo) return { defines: {}, uniforms: {}, dispose() {} };
  const t = new THREE.Texture(R.photo), [x, z, w, d] = R.box; t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 4; t.needsUpdate = true;
  return { defines: { PHOTO: 1 }, uniforms: { uPhoto: { value: t }, uPhotoBox: { value: new THREE.Vector4(x, z, 1 / w, 1 / d) } }, dispose() { t.dispose(); } };
}
/// A level's plain material (laser.js build, warm) with the roof's own color on all faces that look up. Buildings without one keep the material's.
/// slope: the material of pitched roofs, brown as a whole; the wall under a gable then gets the color of the house's other walls.
export function plainRoofs(m, slope = false) {
  const before = m.onBeforeCompile;
  m.customProgramCacheKey = () => `roofs ${slope} ${before}`; // else three.js takes materials with other changes underneath for the same
  m.onBeforeCompile = (s, ...o) => {
    before.call(m, s, ...o); const put = (k, a, b) => { if (!s[k].includes(a)) throw new Error('plain roofs: the material has changed'); s[k] = s[k].replace(a, b); };
    put('vertexShader', '#include <common>', '#include <common>\nattribute vec3 aRoof; varying vec4 vRoofC;'); put('vertexShader', '#include <defaultnormal_vertex>', 'vRoofC = vec4(pow(aRoof, vec3(2.2)), step(.001, aRoof.r) * step(.2 * length(objectNormal), objectNormal.y));\n#include <defaultnormal_vertex>');
    put('fragmentShader', '#include <common>', '#include <common>\nvarying vec4 vRoofC;'); put('fragmentShader', '#include <color_fragment>', `#include <color_fragment>\nif (vRoofC.a > .5) diffuseColor.rgb = vRoofC.rgb;${slope ? ' else if (vRoofC.r > 0.) diffuseColor.rgb /= diffuse;' : ''}`);
  };
  return m;
}
/// The wall material (BLD_VS, BLD_FS there) with the roof's own color. Buildings without one keep the made-up paint.
export function paintRoofs(m) {
  const put = (k, a, b) => { if (!m[k].includes(a)) throw new Error('real roofs: the wall shader has changed'); m[k] = m[k].replace(a, b); };
  m.vertexShader = `attribute vec3 aRoof; varying vec4 vRoofC;\n${m.vertexShader}`; put('vertexShader', /void main\(\)\s*\{/.exec(m.vertexShader)[0], 'void main(){ vRoofC = vec4(pow(aRoof, vec3(2.2)), step(.001, aRoof.r));');
  m.fragmentShader = `varying vec4 vRoofC;\n${m.fragmentShader}`; put('fragmentShader', 'vec3 onMap = vMapCol;', 'vec3 onMap = vMapCol; if (vRoof > .5 && vRoofC.a > .5) { own = vRoofC.rgb; onMap = mix(vMapCol, vRoofC.rgb * .8, .85); }');
  if (m.fragmentShader.includes('vec3 col = albedo * tint;')) put('fragmentShader', 'vec3 col = albedo * tint;', 'vec3 col = vRoofC.a > .5 ? albedo : albedo * tint;');
  return m;
}
