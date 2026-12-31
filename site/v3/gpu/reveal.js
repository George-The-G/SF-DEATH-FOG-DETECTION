/* What a ride will need later, shown while a loading screen covers the picture: the fence that begins at 160 m, the power line behind the hill. A phone needs up to half a second to make the shaders of such a thing
   when it first comes into sight, and shows no picture meanwhile. One thing of each kind is enough, because shaders belong to a material and the layout of a shape, not to a place.
     const R = createReveal();  R.show(scene) just before the scene is drawn -> back(), to be called right after it: nobody else sees the difference */
const drawn = (o) => (o.isMesh || o.isLine || o.isPoints) && o.material && o.geometry?.attributes?.position?.count > 0 && Object.values(o.geometry.attributes).every((a) => a.count > 0) && (!o.isInstancedMesh || o.instanceMatrix.count > 0); // one without any numbers yet is asked again in the next picture
const kindOf = (o, m) => [m.uuid, o.type, o.instanceColor ? 'c' : '', o.isInstancedMesh ? 'i' : '', o.geometry.index ? 'x' : '', ...Object.entries(o.geometry.attributes).map(([k, a]) => `${k}${a.itemSize}${a.array?.constructor.name}`)].join('|');

export function createReveal() {
  const seen = new Set();
  return {
    show(scene) {
      const was = [], chosen = new Set(), open = new Set(); // open: chosen things and all they hang on
      scene.traverse((o) => { if (!drawn(o)) return; let fresh = false; for (const m of [].concat(o.material)) { if (!m || m.visible === false) continue; const k = kindOf(o, m); if (!seen.has(k)) { seen.add(k); fresh = true; } } if (fresh) { chosen.add(o); for (let p = o; p && !open.has(p); p = p.parent) open.add(p); } });
      if (!chosen.size) return () => {};
      const walk = (o, shown) => { // shown: it is in sight anyway
        const now = shown && o.visible; if (!now && !open.has(o)) { if (o.visible && !shown) { was.push([o, true, o.frustumCulled, o.layers.mask]); o.visible = false; } return; }
        if (chosen.has(o)) { was.push([o, o.visible, o.frustumCulled, o.layers.mask]); o.visible = true; o.frustumCulled = false; } else if (!now) { was.push([o, o.visible, o.frustumCulled, o.layers.mask]); o.visible = true; o.layers.mask = 0; /* only its children are meant */ }
        for (const c of o.children) walk(c, now);
      };
      walk(scene, true); return () => { for (const [o, v, f, l] of was) { o.visible = v; o.frustumCulled = f; o.layers.mask = l; } };
    },
    get kinds() { return seen.size; },
  };
}
