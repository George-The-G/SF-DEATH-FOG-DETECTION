/* The city playground: what play.js needs to know about ways of building the city. The methods are in city/cities.js, their texts in the research journal
   (docs/journal/city/<id>.md, by way of notes.json); variants come from the pipeline (spikes/pointcloud/beta.py)
   as data files, and the app loads them with the code it always uses. Buildings are swapped while the app runs. A city with other streets, ground or wires, and going
   down to the street in it, needs the app to start again with it. */
import { CITIES } from '../city/cities.js';
import { filesOf } from '../city/laser.js';

const RAD = Math.PI / 180, PLACES = [ // name, scene x and z, distance, from which side (degrees from south, counted to the east), how steep
  ['Downtown', 12726, -11596, 1300, 200, .42], ['Alamo Square', 9859, -9636, 260, 250, .42], ['City Hall', 11037, -9987, 420, 60, .42], ['Coit Tower', 12209, -12558, 260, 160, .42],
  ['Pacific Heights', 9645, -11443, 520, 200, .42], ['Palace of Fine Arts', 8459, -12590, 330, 110, .42], ['Twin Peaks', 8791, -7055, 1100, 45, .42], ['Sunset', 4827, -7033, 520, 300, .42], ['Bernal', 11443, -5518, 520, 20, .42], ['Freeway interchange', 12196, -4913, 620, 200, .42], ['Whole city', 8600, -7600, 11000, 0, .85],
];
const pct = (v) => (v > 0 ? `${(v * 100).toFixed(1)}%` : '–'), num = (v) => Math.round(v).toLocaleString('en-US'), FIXED = ['GROUND', 'ROADS', 'WIRES'];
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };

export default async function world(host) {
  const { THREE, scene, city: C } = host, json = (p) => host.read(p).then((b) => JSON.parse(new TextDecoder().decode(b))).catch(() => null);
  const own = await json('lasercity/about.json') || {}, notes = (await json('play/notes.json') || {}).world || {}, names = await json('lasercity/try/index.json') || [], about = new Map([['laser', own], ['today', {}]]);
  await Promise.all(names.map(async (n) => { const a = await json(`lasercity/try/${n}.json`); if (a) about.set(n, a); }));
  const part = (id) => { const [some, all] = (about.get(id) || {}).squares || []; return some < all ? `${some} of ${all} squares are its own, the rest is the laser city` : ''; };
  const list = ['laser', ...names.filter((n) => about.has(n)), 'today'].map((id) => ({ id, name: (CITIES.find((c) => c.id === id) || {}).name || id, how: 'No journal entry yet.', ...notes[id], where: [(notes[id] || {}).where, part(id)].filter(Boolean).join('. ') }));

  const sides = { A: C.id, B: C.id }, made = new Map(); let mode = 'A', turn = 0, dots = null, showDots = false, plain = false, clouds = false;
  const files = (id) => filesOf(host.read, id === 'laser' ? '' : id);
  /// Other streets, ground or wires than those the app started with: only a new start shows them.
  async function restarts(id) {
    if (id === C.id) return false; if (id === C.asked) throw new Error('this city did not load'); if (id === 'today' || C.id === 'today') return true;
    const [a, b] = await Promise.all([files(id), files(C.id)]); return FIXED.some((k) => a[k] !== b[k]);
  }
  function tidy() { for (const [id, m] of made) if (id !== sides.A && id !== sides.B) { C.drop(m); made.delete(id); } } // a phone holds two cities at most
  async function show(m) {
    const t = ++turn, id = sides[mode = m]; while (!window.__ready) await new Promise((r) => setTimeout(r, 150)); if (t !== turn) return;
    if (await restarts(id)) { api.restart({ city: id, side: m }); return new Promise(() => {}); }
    let mesh = id === C.id ? C.own : made.get(id); if (!mesh) { mesh = await C.make(id === 'laser' ? '' : id); if (t !== turn) { C.drop(mesh); return; } made.set(id, mesh); }
    C.show(mesh); bare(); host.fog.setVisible(clouds); tidy(); draw();
  }

  const bare = () => { const m = C.mesh; if (m && m.userData.plain) m.userData.plain(plain); host.invalidate(4); };

  /* where it misses: one dot a place, red = built too high, blue = too low */
  function draw() {
    if (dots) { scene.remove(dots); dots.geometry.dispose(); dots.material.dispose(); dots = null; } const P = about.get(sides[mode]).places; host.invalidate(4); if (!showDots || !P) return;
    const g = new THREE.BufferGeometry(), at = new Float32Array(P.length * 3), col = new Float32Array(P.length * 3), size = new Float32Array(P.length);
    P.forEach(([x, z, , volume, , off], i) => { at.set([x, host.heightAt(x, z) + 14 * host.EX, z], i * 3); col.set(off > 0 ? [1, .35, .25] : [.35, .65, 1], i * 3); size[i] = Math.min(26, 7 + Math.cbrt(volume) * .55); });
    g.setAttribute('position', new THREE.BufferAttribute(at, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('size', new THREE.BufferAttribute(size, 1));
    dots = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, uniforms: { ratio: { value: host.renderer.getPixelRatio() } },
      vertexShader: 'attribute float size; attribute vec3 color; uniform float ratio; varying vec3 c; void main() { c = color; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); gl_PointSize = size * ratio; }',
      fragmentShader: 'varying vec3 c; void main() { float d = length(gl_PointCoord - .5); if (d > .5) discard; gl_FragColor = vec4(d > .38 ? vec3(1.) : c, .9); }' })); dots.renderOrder = 50; dots.frustumCulled = false; scene.add(dots);
  }
  const look = (x, z, r, a, e = .42) => { const y = host.heightAt(x, z) + 6 * host.EX; return { p: [x + Math.sin(a * RAD) * Math.cos(e) * r, y + Math.sin(e) * r, z + Math.cos(a * RAD) * Math.cos(e) * r], t: [x, y, z] }; };
  const go = (x, z, r) => { const v = look(x, z, r, 200); host.fly(v.p, v.t, 1400); };

  const api = {
    title: 'City playground', param: 'city', list, start: { A: 'laser', B: list[1].id }, both: false,
    intro: 'The real app with its city built in different ways. Pick one for each side, choose a place, and flip between them.',
    views: PLACES.map(([name, x, z, r, a, e]) => ({ id: name, name, get p() { return look(x, z, r, a, e).p; }, get t() { return look(x, z, r, a, e).t; } })),
    id: (side) => sides[side], values: () => ({}), set() {}, show,
    async use(id, side) { sides[side] = id; if (side === mode && window.__ready) await show(side); },
    measure() { const i = host.renderer.info; return [['Triangles in this picture', num(i.render.triangles)], ['Drawing steps', num(i.render.calls)], ['Shapes held in memory', num(i.memory.geometries)]]; },
    options: [
      { label: 'Plain shapes', hint: 'Buildings as a bright model, without paint and windows', get: () => plain, set: (v) => { plain = v; bare(); } },
      { label: 'Clouds', hint: 'Off here, so that nothing hides the city', get: () => clouds, set: (v) => { clouds = v; host.fog.setVisible(v); host.invalidate(4); } },
      { label: 'Show where it misses', hint: 'Red: built too high. Blue: too low. Larger dots miss more', get: () => showDots, set: (v) => { showDots = v; draw(); } },
    ],
    extra(box) {
      for (const s of new Set(sides.A === sides.B ? ['A'] : ['A', 'B'])) { const n = notes[sides[s]]; if (n) box.append(el('h3', { textContent: `${s} in the journal: ${n.name}` }), ...[['Score', n.score], ['Looks', n.looks], ['Decision', n.decision]].filter(([, t]) => t).map(([k, t]) => el('p', {}, el('b', { textContent: `${k}: ` }), t))); }
      const [a, b] = ['A', 'B'].map((s) => about.get(sides[s])), row = (label, f) => el('tr', {}, ...[label, f(a), f(b)].map((t) => el('td', { textContent: t })));
      box.append(el('h3', { textContent: 'Measured against the laser points' }), el('table', {}, el('tr', {}, ...['', 'A', 'B'].map((t) => el('td', { textContent: t }))), row('Roofs within half a meter', (o) => pct(o.city)), row('Volume that is off', (o) => (o.off ? `${(o.off / 1e6).toFixed(2)} M m³` : '–')), row('Size of the buildings', (o) => (o.mb ? `${o.mb.toFixed(2)} MB` : '–'))));
      const chips = (title, items) => { if (items.length) box.append(el('h3', { textContent: title }), el('div', { className: 'chips' }, ...items.map(([text, fn]) => el('button', { type: 'button', textContent: text, onclick: fn })))); };
      for (const s of new Set(sides.A === sides.B ? ['A'] : ['A', 'B'])) { const o = about.get(sides[s]); if (o.changed) chips(`${s}: squares that changed most`, o.changed.slice(0, 8).map(([x, z, was, now]) => [`${pct(was)} → ${pct(now)}`, () => go(x, z, 620)])); }
      const o = about.get(sides[mode]); if (o.places) chips(`${mode}: largest misses`, o.places.slice(0, 8).map(([x, z, why, volume]) => [`${num(volume)} m³: ${(o.what || {})[why] || why}`, () => go(x, z, 320)]));
      if (sides[mode] !== C.id) box.append(el('h3', { textContent: 'Skate' }), el('button', { type: 'button', textContent: 'Start the app in this city', onclick: () => api.restart({ city: sides[mode] }) }), el('div', { className: 'hint', textContent: 'The walls you bump into are those of the city the app started with' }));
    },
  };
  return api;
}
