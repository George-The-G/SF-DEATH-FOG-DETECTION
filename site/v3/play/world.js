/* The city playground: what play.js needs to know about ways of building the city. The methods are in city/cities.js, their texts in the research journal
   (docs/journal/city/<id>.md, by way of notes.json); variants come from the pipeline (spikes/pointcloud/beta.py)
   as data files, and the app loads them with the code it always uses. Cities on the same ground are swapped while the app runs, or stand side by side (pair.js). A city on
   other ground, and going down to the street in one, needs the app to start again with it. */
import { CITIES } from '../city/cities.js';
import { filesOf } from '../city/laser.js';
import { SETS } from '../city/sets.js';
import { createPair } from './pair.js';

const RAD = Math.PI / 180, PLACES = [ // name, scene x and z, distance, from which side (degrees from south, counted to the east), how steep
  ['Downtown', 12726, -11596, 1300, 200, .42], ['Alamo Square', 9859, -9636, 260, 250, .42], ['City Hall', 11037, -9987, 420, 60, .42], ['Coit Tower', 12209, -12558, 260, 160, .42],
  ['Pacific Heights', 9645, -11443, 520, 200, .42], ['Palace of Fine Arts', 8459, -12590, 330, 110, .42], ['Twin Peaks', 8791, -7055, 1100, 45, .42], ['Sunset', 4827, -7033, 520, 300, .42], ['Bernal', 11443, -5518, 520, 20, .42], ['Potrero Hill', 12640, -7900, 520, 200, .7], ['Potrero, a crossing', 12700, -7830, 170, 200, .75], ['Freeway interchange', 12196, -4913, 620, 200, .42], ['Golden Gate Heights', 6700, -7250, 620, 200, .5], ['Vulcan Stairway', 9058, -8223, 110, 60, .5], ['Vallejo Street stairs', 11468, -12045, 110, 60, .5], ['A hill with driveways', 12922, -7600, 230, 10, .3], ['Grandview Park', 6440, -7520, 330, 160, .42], ['Laguna Honda bank', 7180, -7050, 300, 60, .42], ['Whole city', 8600, -7600, 11000, 0, .85],
];
const pct = (v) => (v > 0 ? `${(v * 100).toFixed(1)}%` : '–'), num = (v) => Math.round(v).toLocaleString('en-US');
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };

export default async function world(host, C = createPair(host)) {
  const { THREE, scene } = host, json = (p) => host.read(p).then((b) => JSON.parse(new TextDecoder().decode(b))).catch(() => null);
  const own = await json('lasercity/about.json') || {}, notes = (await json('play/notes.json') || {}).world || {}, names = (await json('lasercity/try/index.json') || []).filter((n) => !SETS[n]), about = new Map([['laser', own], ['today', {}], ...Object.entries(SETS).map(([k, s]) => [k, { ...own, ...s }])]);
  await Promise.all(names.map(async (n) => { const a = await json(`lasercity/try/${n}.json`); if (a) about.set(n, a); }));
  const part = (id) => { const [some, all] = (about.get(id) || {}).squares || []; return some < all ? `${some} of ${all} squares are its own, the rest is the laser city` : ''; };
  const list = ['laser', ...names.filter((n) => about.has(n)), ...Object.keys(SETS), 'today'].map((id) => ({ id, name: (CITIES.find((c) => c.id === id) || {}).name || id, how: 'No journal entry yet.', ...notes[id], where: [(notes[id] || {}).where, part(id)].filter(Boolean).join('. ') }));

  const sides = { A: C.id, B: C.id }, made = new Map(), known = (k) => (list.some((c) => c.id === (host.q && host.q.get(k))) ? host.q.get(k) : null); let mode = 'A', cut = .5, turn = 0, dots = [], showDots = false, plain = false, clouds = false;
  const laserGround = (await filesOf(host.read)).GROUND, ground = (id) => (id === 'today' ? null : id === 'laser' ? laserGround : about.get(id).GROUND);
  /// What to show first: the laser city and the newest idea. If the app started with an idea: that one, and another that can stand beside it.
  const first = about.has(C.id) && C.id !== 'today' ? C.id : 'laser', start = { A: first, B: (first === 'laser' ? list[1] : list.find((c) => c.id !== first && ground(c.id) === ground(first)) || list[0]).id };
  const want = { A: known('a') || start.A, B: known('b') || start.B }; // what the panel is going to ask for
  /// A city on other ground than the app started with: only a new start shows it.
  const restarts = (id) => { if (id === C.id) return false; if (id === C.asked) throw new Error('this city did not load'); return id === 'today' || C.id === 'today' || ground(id) !== ground(C.id) || !!(about.get(C.id) || {}).NEAR; }; // a city with cliffs of its own (city/real.js) can stand beside the plain one, not under it
  const seen = () => (mode === 'both' ? ['A', 'B'] : [mode]);
  function tidy() { for (const [id, c] of made) if (id !== sides.A && id !== sides.B) { made.delete(id); c.then(C.drop, () => {}); } } // two cities at most, beside the one of the start
  function load(id) { if (id === C.id) return C.own; if (!made.has(id)) { const c = C.make(id === 'laser' ? '' : id); made.set(id, c); c.catch(() => made.delete(id)); } return made.get(id); }
  async function put() {
    const t = ++turn; while (!window.__ready) await new Promise((r) => setTimeout(r, 150)); if (t !== turn) return;
    for (const s of seen()) if (restarts(sides[s])) { api.restart({ city: sides[s], side: s }); return new Promise(() => {}); }
    const [a, b] = await Promise.all(seen().map((s) => load(sides[s]))); if (t !== turn) { tidy(); return; }
    C.show(a, b, cut); bare(); host.fog.setVisible(clouds); tidy(); draw();
  }
  async function show(m, at) { if (at !== undefined) cut = at; if (m === 'both' && mode === m) { C.cut(cut); return; } mode = m; await put(); } // called again and again while the line is dragged

  const bare = () => { for (const m of C.meshes) if (m && m.userData && m.userData.plain) m.userData.plain(plain); host.invalidate(4); };

  /* where it misses: one dot a place, red = built too high, blue = too low */
  function draw() {
    for (const d of dots) { scene.remove(d); d.geometry.dispose(); d.material.dispose(); } dots = []; host.invalidate(4); if (showDots) for (const s of seen()) spots(s);
  }
  function spots(s) {
    const P = about.get(sides[s]).places; if (!P) return;
    const g = new THREE.BufferGeometry(), at = new Float32Array(P.length * 3), col = new Float32Array(P.length * 3), size = new Float32Array(P.length);
    P.forEach(([x, z, , volume, , off], i) => { at.set([x, host.heightAt(x, z) + 14 * host.EX, z], i * 3); col.set(off > 0 ? [1, .35, .25] : [.35, .65, 1], i * 3); size[i] = Math.min(26, 7 + Math.cbrt(volume) * .55); });
    g.setAttribute('position', new THREE.BufferAttribute(at, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('size', new THREE.BufferAttribute(size, 1));
    const d = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, uniforms: { ratio: { value: host.renderer.getPixelRatio() } },
      vertexShader: 'attribute float size; attribute vec3 color; uniform float ratio; varying vec3 c; void main() { c = color; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); gl_PointSize = size * ratio; }',
      fragmentShader: 'varying vec3 c; void main() { float d = length(gl_PointCoord - .5); if (d > .5) discard; gl_FragColor = vec4(d > .38 ? vec3(1.) : c, .9); }' })); d.renderOrder = 50; d.frustumCulled = false; if (mode === 'both') C.half(d, s); dots.push(d); scene.add(d);
  }
  const look = (x, z, r, a, e = .42) => { const y = host.heightAt(x, z) + 6 * host.EX; return { p: [x + Math.sin(a * RAD) * Math.cos(e) * r, y + Math.sin(e) * r, z + Math.cos(a * RAD) * Math.cos(e) * r], t: [x, y, z] }; };
  const go = (x, z, r) => { const v = look(x, z, r, 200); host.fly(v.p, v.t, 1400); };

  const api = {
    title: 'City playground', param: 'city', list, start,
    /// Two cities at once: on a computer, and only on the same ground.
    get both() { const g = ground(C.id); return !host.isTouch && !!g && !(about.get(C.id) || {}).NEAR && ground(want.A) === g && ground(want.B) === g; },
    intro: 'The real app with its city built in different ways. Pick one for each side, choose a place, and drag the line or flip between them.',
    views: PLACES.map(([name, x, z, r, a, e]) => ({ id: name, name, get p() { return look(x, z, r, a, e).p; }, get t() { return look(x, z, r, a, e).t; } })),
    id: (side) => sides[side], values: () => ({}), set() {}, show,
    async use(id, side) {
      const was = sides[side]; sides[side] = want[side] = id; if (!seen().includes(side) || !window.__ready) return;
      try { await put(); } catch (e) { if (sides[side] === id) sides[side] = want[side] = was; throw e; } // the picture stayed as it was
    },
    async measure(side) {
      const pair = mode === 'both' && sides.A !== sides.B, t = turn; if (pair) C.show(await load(sides[side])); // alone for a moment
      const n = await C.count(), rows = [['Triangles in this picture', num(n.triangles)], ['Drawing steps', num(n.calls)], ['Shapes held in memory', num(n.shapes)]];
      if (pair && t === turn) await put(); return rows;
    },
    options: [
      { label: 'Plain shapes', hint: 'Buildings as a bright model, without paint and windows', get: () => plain, set: (v) => { plain = v; bare(); } },
      { label: 'Clouds', hint: 'Off here, so that nothing hides the city', get: () => clouds, set: (v) => { clouds = v; host.fog.setVisible(v); host.invalidate(4); } },
      { label: 'Show where it misses', hint: 'Red: built too high. Blue: too low. Larger dots miss more', get: () => showDots, set: (v) => { showDots = v; draw(); } },
    ],
    /// side: the panel of that side; none: the one panel of a phone, for both.
    extra(box, side) {
      const both = side ? [side] : ['A', 'B'], o = both.map((s) => about.get(sides[s])), row = (label, f) => el('tr', {}, ...[label, ...o.map(f)].map((t) => el('td', { textContent: t }))), named = (s, t) => (side ? t[0].toUpperCase() + t.slice(1) : `${s}: ${t}`);
      box.append(el('h3', { textContent: 'Measured against the laser points' }), el('table', {}, ...(side ? [] : [el('tr', {}, ...['', 'A', 'B'].map((t) => el('td', { textContent: t })))]), row('Roofs within half a meter', (o) => pct(o.city)), row('Volume that is off', (o) => (o.off ? `${(o.off / 1e6).toFixed(2)} M m³` : '–')), row('Size of the buildings', (o) => (o.mb ? `${o.mb.toFixed(2)} MB` : '–'))));
      const chips = (title, items) => { if (items.length) box.append(el('h3', { textContent: title }), el('div', { className: 'chips' }, ...items.map(([text, fn]) => el('button', { type: 'button', textContent: text, onclick: fn })))); };
      for (const s of both) { const c = about.get(sides[s]); if (c.changed) chips(named(s, 'squares that changed most'), c.changed.slice(0, 8).map(([x, z, was, now]) => [`${pct(was)} → ${pct(now)}`, () => go(x, z, 620)])); }
      for (const s of side ? [side] : seen()) {
        const c = about.get(sides[s]); if (c.places) chips(named(s, 'largest misses'), c.places.slice(0, 8).map(([x, z, why, volume]) => [`${num(volume)} m³: ${(c.what || {})[why] || why}`, () => go(x, z, 320)]));
        if (sides[s] !== C.id) box.append(el('h3', { textContent: 'Skate' }), el('button', { type: 'button', textContent: 'Start the app in this city', onclick: () => api.restart({ city: sides[s], side: s }) }), el('div', { className: 'hint', textContent: 'The walls you bump into are those of the city the app started with' }));
      }
    },
  };
  return api;
}
