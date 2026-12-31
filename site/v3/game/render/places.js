/* Marks the places where something can be joined: a ring on the ground, a column of light to find it by, and a name once you are near and can see the spot: no building or hill in between.
   The place you are on your way to has a taller column, seen from across the city, and arrows on the road that lead there.
   list = [{ x, y, z, color, text, big, quiet }], y in true metres; big: its name is readable from further away; quiet: nothing is drawn unless one is on the way there. world: its roofs and ground hide the names behind them. Drawn only while update() is given show = true. */
import { drawY, VIEW_EX } from './scale.js';

const FAR = 700, NEAR = 90, NAME = 110, SMALL = 60, SIZE = 0.038, RING = 4, TALL = 40, AT = 14; // draw distance of the columns, of the rings, of big and of small names (m), height of a name against its distance, ring radius, column height, and the column is gone once you are this near
const GOAL_TALL = 7.5, GOAL_WIDE = 3, ARROWS = 16, GOAL = 0x5ef2ff; // the goal's column against the others, and the most arrows on the road

/** Names that would cover each other as seen from the rider are set one above the other, the nearest lowest.
    list = [{ a, e, w }]: bearing, height above the horizon and half the width, all as angles, nearest first. SIZE is their height. Changes e. */
export function stack(list, high = SIZE) {
  for (let i = 1; i < list.length; i++) for (let j = 0, p = list[i], n = 0; j < i; j++) { // from the start again after each move up
    const q = list[j], turn = Math.abs(Math.atan2(Math.sin(p.a - q.a), Math.cos(p.a - q.a)));
    if (turn < p.w + q.w && Math.abs(p.e - q.e) < high * 0.98 && n++ < list.length) { p.e = q.e + high; j = -1; }
  }
  return list;
}

const STEP = 3, CLEAR = 4; // how often a line of sight is looked at (m), and how much of its far end is left out: a place may be right against a wall

/** Can the point `to` be seen from `eye`, both in drawn space? A walk along the line between them over the roofs and the ground of game/world (trees do not count). */
export function inSight(world, eye, to) {
  const dx = to.x - eye.x, dy = to.y - eye.y, dz = to.z - eye.z, d = Math.hypot(dx, dz);
  for (let r = STEP; r < d - CLEAR; r += STEP) {
    const f = r / d, x = eye.x + dx * f, z = eye.z + dz * f, y = (eye.y + dy * f) / VIEW_EX; // back to true metres
    if (world.roofAt?.(x, z) > y || world.terrain?.at(x, z) > y) return false;
  }
  return true;
}

export function createPlaceView({ THREE, scene, world }) {
  const ringGeo = new THREE.RingGeometry(RING - 0.25, RING, 40).rotateX(-Math.PI / 2), beamGeo = new THREE.CylinderGeometry(0.3, 0.3, TALL, 8, 1, true).translate(0, TALL / 2, 0);
  const fade = beamGeo.attributes.position, shade = new Float32Array(fade.count * 4).fill(1); for (let i = 0; i < fade.count; i++) if (fade.getY(i) > 1) shade[i * 4 + 3] = 0; // full at the foot, gone at the top
  beamGeo.setAttribute('color', new THREE.BufferAttribute(shade, 4));
  const look = { transparent: true, depthWrite: false, toneMapped: false, fog: false }; // blended, not added: against a daytime sky added light turns solid white
  const ringMat = new THREE.MeshBasicMaterial({ ...look, opacity: 0.4, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), beamMat = new THREE.MeshBasicMaterial({ ...look, opacity: 0.32, side: THREE.DoubleSide, vertexColors: true });
  const group = new THREE.Group(), o = new THREE.Object3D(), c = new THREE.Color(); let rings = null, beams = null, labels = [], places = [], goal = -1, way = []; const named = []; // named: the names in sight
  /* an arrow head lying on the road, pointing along +x; long, because it is seen from low down */
  const arrowGeo = new THREE.BufferGeometry(); arrowGeo.setAttribute('position', new THREE.Float32BufferAttribute([2.4, 0, 0, -1.6, 0, -1.3, -0.5, 0, 0, 2.4, 0, 0, -0.5, 0, 0, -1.6, 0, 1.3], 3));
  const arrowMat = new THREE.MeshBasicMaterial({ color: 0x5ef2ff, transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false, fog: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 });
  const arrows = new THREE.InstancedMesh(arrowGeo, arrowMat, ARROWS); arrows.frustumCulled = false; arrows.count = 0; group.add(arrows);
  group.visible = false; group.name = 'places'; scene.add(group);
  for (const [g, m] of [[ringGeo, ringMat], [beamGeo, beamMat]]) { const q = new THREE.InstancedMesh(g, m, 1); q.setColorAt(0, c); q.visible = false; q.name = 'sample'; group.add(q); } // for their shaders, before there are any (sample.js)

  function label(text, color) {
    const cv = document.createElement('canvas'), g = cv.getContext('2d'), font = '600 48px "Barlow Semi Condensed", system-ui, sans-serif'; g.font = font;
    cv.width = Math.min(1024, Math.ceil(g.measureText(text).width) + 56); cv.height = 76;
    /* Bare view (ui/tokens.css): white lettering with a dark halo, on a line in the place's colour */
    g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle'; g.shadowColor = 'rgba(9,15,30,.95)'; g.shadowBlur = 9; g.fillStyle = '#fff';
    g.lineWidth = 9; g.lineJoin = 'round'; g.strokeStyle = 'rgba(9,15,30,.8)'; g.strokeText(text, cv.width / 2, cv.height / 2 - 2, cv.width - 40); g.fillText(text, cv.width / 2, cv.height / 2 - 2, cv.width - 40);
    g.fillStyle = `#${c.setHex(color).getHexString()}`; g.fillRect(26, cv.height - 11, cv.width - 52, 4);
    const map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace;
    /* read through trees, cars and houses, and through fog: the fog is laid over the picture by depth afterwards, so lettering is written as if it were right in front of you */
    const mat = new THREE.SpriteMaterial({ map, transparent: true, alphaTest: 0.35, depthFunc: THREE.AlwaysDepth, depthWrite: true, toneMapped: false, fog: false });
    mat.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace(/}\s*$/, 'gl_FragDepth = 0.0; }'); };
    const s = new THREE.Sprite(mat); s.renderOrder = 20; s.userData.w = cv.width / cv.height; return s;
  }
  const paint = () => { if (beams) { places.forEach((p, i) => beams.setColorAt(i, c.setHex(i === goal ? GOAL : p.color))); beams.instanceColor.needsUpdate = true; } };
  function clear() { goal = -1; way = []; for (const m of [rings, beams]) if (m) { group.remove(m); m.dispose(); } for (const s of labels) { group.remove(s); s.material.map.dispose(); s.material.dispose(); } rings = beams = null; labels = []; }
  return {
    set(list) {
      clear(); places = list; if (!list.length) return;
      rings = new THREE.InstancedMesh(ringGeo, ringMat, list.length); beams = new THREE.InstancedMesh(beamGeo, beamMat, list.length);
      for (const m of [rings, beams]) { m.frustumCulled = false; group.add(m); for (let i = 0; i < list.length; i++) m.setColorAt(i, c.setHex(list[i].color)); }
      labels = list.map((p) => { const s = label(p.text, p.color); s.position.set(p.x, drawY(p.y, 4.4), p.z); group.add(s); return s; });
    },
    /// The place you are on your way to, as its index in the list, or -1.
    setGoal(i) { if (i !== goal) { goal = i; paint(); } },
    /// Arrows on the road: [[x, y, z, tx, tz]...] in true metres, t the way to go. Empty for none.
    setWay(points) { way = points; },
    /// focus and eye (the camera) are in drawn space, t in seconds.
    update(show, focus, t, eye) {
      group.visible = show && places.length > 0; if (!group.visible) return;
      arrows.count = Math.min(ARROWS, way.length);
      for (let i = 0; i < arrows.count; i++) { // each points down the slope to the next one, and a pulse runs along them
        const p = way[i], q = way[i + 1] || p, y = drawY(p[1], 0.14), flat = Math.hypot(q[0] - p[0], q[2] - p[2]);
        o.position.set(p[0], y, p[2]); o.rotation.set(0, Math.atan2(-p[4], p[3]), flat > 1 ? Math.atan2(drawY(q[1], 0.14) - y, flat) : 0, 'YZX'); o.scale.setScalar(1 + 0.35 * Math.max(0, Math.sin(t * 5 - i * 0.7))); o.updateMatrix(); arrows.setMatrixAt(i, o.matrix);
      }
      arrows.instanceMatrix.needsUpdate = true; o.rotation.set(0, 0, 0, 'XYZ');
      let count = 0;
      places.forEach((p, i) => {
        const d = Math.hypot(p.x - focus.x, p.z - focus.z), pulse = 1 + 0.06 * Math.sin(t * 3 + i);
        o.position.set(p.x, drawY(p.y, 0.12), p.z); const on = i === goal, seen = on || !p.quiet; o.scale.setScalar(seen && d < NEAR ? pulse : 0.0001); o.updateMatrix(); rings.setMatrixAt(i, o.matrix);
        const w = Math.max(1, d / 60) * (on ? GOAL_WIDE : 1); if (seen && (d < FAR || on) && d > AT) o.scale.set(w, on ? GOAL_TALL : 1, w); else o.scale.setScalar(0.0001); o.updateMatrix(); beams.setMatrixAt(i, o.matrix); // wider with distance, so it stays a line on a phone
        const s = labels[i]; s.visible = seen && d > AT && (on || d < (p.big ? NAME : SMALL)) && (!eye || inSight(world, eye, { x: p.x, y: drawY(p.y, 4.4), z: p.z })); if (!s.visible) return; // once there, the button says where you are
        const h = Math.max(0.7, d * SIZE), k = named[count] || (named[count] = {}); count++; s.scale.set(h * s.userData.w, h, 1);
        k.s = s; k.d = d; k.a = Math.atan2(p.z - focus.z, p.x - focus.x); k.e = (drawY(p.y, 4.4) - focus.y) / d; k.w = h * s.userData.w / d / 2;
      });
      named.length = count; stack(named.sort((a, b) => a.d - b.d)); for (const k of named) k.s.position.y = focus.y + k.e * k.d;
      rings.instanceMatrix.needsUpdate = beams.instanceMatrix.needsUpdate = true;
    },
    dispose() { clear(); scene.remove(group); arrows.dispose(); for (const m of [ringGeo, beamGeo, arrowGeo, ringMat, beamMat, arrowMat]) m.dispose(); },
  };
}
