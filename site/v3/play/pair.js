/* One or two cities in the app's scene (city playground only). Two stand in the same picture, each drawn on its side of a line: the ground, the sky and the clouds are drawn once.
     const P = createPair(host);  P.own = the city the app started with;  const c = await P.make('variant');  P.show(P.own, c, .5);  P.cut(.6);  P.show(c);  P.drop(c)
   A city is { mesh: its buildings, roads, trees, over: its wires and their poles (the same real ones for all, when the city has them) }. */
import { createDressing } from '../game/render/dress.js';

const TREES = 'dress-trees', WIRES = 'dress-wires', POLES = 'dress-poles', MINE = [TREES, WIRES, POLES, 'dress-wires-network', 'dress-arms', 'dress-cans']; // what of the dressing belongs to a city; parked cars and crossings are the same in all

/// Draw an object only left (side 'A') or right ('B') of the line, or whole again (null).
export function createCut(THREE, renderer) {
  const gl = renderer.getContext(), V = new THREE.Vector4(); let at = .5;
  const before = (side) => () => { renderer.getCurrentViewport(V); const x = Math.round(V.z * at); gl.enable(gl.SCISSOR_TEST); if (side === 'A') gl.scissor(V.x, V.y, x, V.w); else gl.scissor(V.x + x, V.y, V.z - x, V.w); };
  const on = { A: before('A'), B: before('B') }, after = () => gl.disable(gl.SCISSOR_TEST);
  return {
    set(v) { at = Math.min(1, Math.max(0, v)); },
    half(o, side) { if (!side) { if (o.onAfterRender === after) { delete o.onBeforeRender; delete o.onAfterRender; } } else if (o.onBeforeRender !== on[side]) { o.onBeforeRender = on[side]; o.onAfterRender = after; } },
  };
}

export function createPair(host) {
  const { THREE, scene, renderer, city: R } = host; let own = null, view, a = null, b = null, line = null, second = null;
  const first = () => own || (own = { mesh: R.mesh, id: R.mesh && R.mesh.userData.refine ? R.asked : 'today' }), street = () => scene.getObjectByName('city');
  /// The streets, with everything that belongs to the city of the start in place. null = there are none here.
  const settle = () => view || (view = R.view().then(async (v) => { if (!v) return null; await v.laid; Object.assign(first(), { roads: scene.getObjectByName('laser-freeways'), trees: v.world.trees, over: v.world.overhead }); return settle.done = v; }).catch(() => null));
  const each = (c, side) => { for (const o of [c.mesh, c.roads]) if (o) o.traverse((m) => { if (m.isMesh) line.half(m, side); }); };
  const partOf = (group, n) => group.children.find((o) => o.name === n) || (group.parent && group.parent.children.find((o) => o.name === n)) || null; // trees hang beside the city's group, not in it, to be seen from any height
  const dressed = (group, side) => { for (const n of MINE) { const m = group && partOf(group, n); if (m) m.traverse((o) => { if (o.isMesh || o.isLine) line.half(o, side); }); } };

  function whole() { // back to one city: nothing is cut any more
    if (!b) return; for (const c of [a, b]) each(c, null); dressed(street(), null);
    if (second) { second.dispose(); second.group.removeFromParent(); second = null; } b = null;
  }
  function beside() { // trees and wires near the camera are made for one city at a time (game/render/dress.js), so the right side gets its own
    const v = settle.done, at = street(); if (!v || !at || !v.world.road) return;
    const world = Object.create(v.world); world.trees = b.trees; world.overhead = b.over;
    const group = new THREE.Group(); at.parent.add(group); // beside it: the trees are also seen from high up, where the streets are hidden
    second = { group, ...createDressing({ THREE, parent: group, world, quality: R.quality }) }; for (const m of group.children) if (!MINE.includes(m.name)) m.visible = false;
  }
  function frame() { // before every picture of two cities: they load their near buildings as the camera moves
    b.mesh.visible = a.mesh.visible; R.lod(b.mesh); each(a, 'A'); each(b, 'B'); const at = street(); if (!second || !at) return;
    const f = host.riding ? host.camera.position : host.controls.target; const more = at.visible ? second.update({ x: f.x, z: f.z, eye: host.camera.position, camera: host.camera }) : second.plants(host.camera.position, host.camera); if (more) host.invalidate(2); // its trees are still being built
    for (const n of MINE) { const mine = second.group.children.find((o) => o.name === n), other = partOf(at, n); if (mine && other) { mine.material = other.material; mine.visible = other.visible && (at.visible || n === TREES); } } // the same wind and strength
    dressed(at, 'A'); dressed(second.group, 'B');
  }
  const draw = host.fog.renderFrame; let counted = null;
  host.fog.renderFrame = (...x) => {
    if (b) frame(); if (!counted) return draw(...x);
    const I = renderer.info; I.autoReset = false; I.reset(); try { draw(...x); } finally { counted({ triangles: I.render.triangles, calls: I.render.calls, shapes: I.memory.geometries }); counted = null; I.autoReset = true; } // a picture is drawn in several steps: count them all
  };

  return {
    asked: R.asked, get id() { return R.mesh ? first().id : R.asked; }, get own() { return first(); }, get meshes() { return a ? [a, b].filter(Boolean).map((c) => c.mesh) : [first().mesh]; },
    /// Load another city, whole or not at all.
    async make(name) {
      const L = await R.load(name), v = await settle(), c = {}; first();
      if (v) [c.roads, c.trees, c.over] = await Promise.all([L.roads(THREE, v.world), L.trees(v.world), v.world.overhead && v.world.overhead.network ? v.world.overhead : L.overhead(v.world)]); // the real poles (city/poles.js) are the same whatever the buildings are made of
      c.mesh = R.build(L); return c;
    },
    /// One city, or two with the line at `at` (0 to 1 of the width).
    show(one, two = null, at = .5) {
      first(); if (two === one) two = null; if (two && !line) line = createCut(THREE, renderer); if (line) line.set(at); if (one === a && two === b) return;
      const before = [a || own, b]; whole(); a = one; b = two; R.put(a.mesh, b && b.mesh);
      for (const c of before) if (c && c.roads && c !== a && c !== b) scene.remove(c.roads);
      for (const c of [a, b]) if (c && c.roads) scene.add(c.roads); if (settle.done) { settle.done.world.trees = a.trees; settle.done.world.overhead = a.over; } if (b) beside(); host.invalidate(4);
    },
    /// What the next picture takes: { triangles, calls, shapes }.
    count: () => new Promise((r) => { counted = r; host.invalidate(4); }),
    cut(at) { if (line) line.set(at); host.invalidate(2); },
    half: (o, side) => { if (!line) line = createCut(THREE, renderer); line.half(o, side); },
    drop(c) { if (c === own || c === a || c === b) return; for (const o of [c.mesh, c.roads]) if (o) o.traverse((m) => { if (m.isMesh) { m.geometry.dispose(); if (m.isInstancedMesh) m.dispose(); } }); },
  };
}
