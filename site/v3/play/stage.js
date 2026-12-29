/* A playground with a scene of its own, from one list of variants: the panel, the A/B line, the settings and the camera are those of every other playground (play.js, camera.js). Start one with
   `node tools/play/playground.mjs new <id>`; docs/PLAYGROUNDS.md.
     stage({ title, intro, variants, views, ground, light, a, b })
       variants  [{ id, name, how, good, bad, controls, make }], one or more; controls as in play.js: [key, label, 'range', min, max, step] | [key, label, 'check'] | [key, label, 'pick', [[value, text], ...]]
                 values   what the settings start at
                 make({ THREE, group, scene, camera, values }) builds it into group, and may return { set(values), frame(seconds, step) }, or a promise of them. Use the app's own code in it.
       views     [{ id, name, p: [x, y, z], t: [x, y, z] }], the first is where it opens; ground(x, z): height, default flat at 0; light: false if the variants bring their own; a, b: which two it opens with */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { start } from './play.js';
import { mapCamera } from './camera.js';

export async function stage({ title, intro = '', variants, views, ground = () => 0, light = true, a = variants[0].id, b = (variants[1] || variants[0]).id }) {
  const canvas = document.querySelector('canvas') || document.body.appendChild(document.createElement('canvas')), renderer = new THREE.WebGLRenderer({ canvas, antialias: true }), scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(50, 1, .05, 40000);
  canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;touch-action:none'; scene.background = new THREE.Color(0xa9bfd4);
  if (light) { const sun = new THREE.DirectionalLight(0xfff1dc, 2.2); sun.position.set(3, 6, 4); scene.add(sun, new THREE.HemisphereLight(0xdfeaff, 0x5a5f55, 1.3)); }
  const controls = new OrbitControls(camera, canvas), look = mapCamera({ controls, ground, clear: .2, near: .5, polar: 1.7 }), size = () => { renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); };
  addEventListener('resize', size); size();
  const sides = { A: null, B: null }; let mode = 'A', cut = .5;
  const drop = (s) => { if (!s) return; scene.remove(s.group); s.group.traverse((o) => { o.geometry?.dispose(); for (const m of [o.material].flat()) m?.dispose?.(); }); };
  const G = {
    title, intro, param: 'variant', list: variants, start: { A: a, B: b }, both: variants.length > 1, clock: false, views,
    async use(id, side) {
      const v = variants.find((x) => x.id === id), group = new THREE.Group(), values = { ...v.values }, made = (await v.make({ THREE, group, scene, camera, values })) || {}; drop(sides[side]); sides[side] = { id, group, values, made }; group.visible = false; scene.add(group);
    },
    id: (side) => sides[side]?.id, values: (side) => sides[side].values, set(side, v) { const s = sides[side]; Object.assign(s.values, v); s.made.set?.(s.values); }, show(m, c) { mode = m; cut = c; },
  };
  const host = { THREE, scene, camera, controls, renderer, q: new URLSearchParams(window.__playq || location.search), isTouch: matchMedia('(pointer: coarse)').matches, hour: 0, fly: look.fly, invalidate() {}, setPlaying() {}, setSpeed() {} };
  const seen = (k) => { for (const s of ['A', 'B']) if (sides[s]) sides[s].group.visible = s === k; renderer.render(scene, camera); };
  let last = performance.now();
  renderer.setAnimationLoop((now) => {
    const step = Math.min(.1, (now - last) / 1000); last = now; look.frame(now); for (const s of ['A', 'B']) if (sides[s] && (mode === 'both' || mode === s)) sides[s].made.frame?.(now / 1000, step);
    if (mode !== 'both') { seen(mode); return; }
    const w = innerWidth, h = innerHeight, x = Math.round(w * cut); renderer.setScissorTest(true); renderer.setScissor(0, 0, x, h); seen('A'); renderer.setScissor(x, 0, w - x, h); seen('B'); renderer.setScissorTest(false);
  });
  await G.use(a, 'A'); if (variants.length > 1) await G.use(b, 'B');
  window.__ready = window.__liveFull = true; await start(title, host, async () => G); return { host, playground: G };
}
