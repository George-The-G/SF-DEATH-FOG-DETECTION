/* Pictures of the game's city from where real photos were taken: same spot, heading, tilt and lens, at true heights. For photos.py; streets, sidewalks, stairs, stop signs, traffic lights (lamps one way green, the other red), ground, buildings, poles and wires only, no trees or people.
     node tools/game/same_view.cjs <city> < [{ x, z, look: degrees from north, tilt, lens: degrees across, w, h, out }]
   Needs Playwright, and THREE_DIR = an unpacked three@0.160.0. */
const fs = require('fs'), path = require('path');
const site = path.resolve(__dirname, '../../site/v3'), three = process.env.THREE_DIR || path.resolve(__dirname, '../../node_modules/three'), EYE = 1.8; // m, a camera on a car or a head
const TYPES = { '.js': 'text/javascript', '.json': 'application/json' };

const page = async ({ city, jobs, EYE }) => {
  const THREE = await import('/three/build/three.module.js'), S = '/site/', on = async (m) => import(S + m), get = async (p) => { const r = await fetch(S + p); if (!r.ok) throw new Error(`${p}: ${r.status}`); return r.arrayBuffer(); };
  const [{ loadWorld, createWorld }, { loadLaserGround, loadLaser }, { loadGround }, { createRoads }, { setViewEx, VIEW_EX }, { createWires }, { loadPoles }, { createSigns }, signView] = await Promise.all(['game/world/index.js', 'city/laser.js', 'city/ground.js', 'game/render/roads.js', 'game/render/scale.js', 'game/render/wires.js', 'city/poles.js', 'game/world/signs.js', 'game/render/signs.js'].map(on));
  const land = await loadLaserGround(get, city), read = async (p) => land.get(p) || get(p), d = await loadWorld({ base: 'v|', read: (u) => read(u.split('|')[1]) }); d.terrain = (await loadGround(read, land.get('near'))).terrain;
  const w = createWorld(d), L = await loadLaser(get, city); w.brush = w.barriers = null; for (const q of (await L.parts()).list) q.put(w, q.what); if (L.signs) { createSigns(w, await L.signs()); w.signs.light = (n, e) => { const g = d.graph; for (let k = g.nodeOff[n]; k < g.nodeOff[n + 1]; k++) if (g.nodeEdge[k] === e) return g.nodeArm[k] === 3 ? 2 : 0; return -1; }; } setViewEx(1);
  const scene = new THREE.Scene(), sun = new THREE.DirectionalLight(0xffffff, 1.8); scene.background = new THREE.Color(0xb9cad8); scene.add(new THREE.HemisphereLight(0xffffff, 0x77808a, 1.9), sun); sun.position.set(3, 6, 2);
  const signs = w.signs ? signView.createSigns({ THREE, parent: scene, world: w, quality: 'high' }) : null, houses = L.build({ THREE, far: false }); scene.add(houses); houses.traverse((o) => { o.visible = true; }); const roads = createRoads({ THREE, scene, graph: d.graph, world: w, quality: 'high' }), over = w.overhead = await loadPoles(get, w, L.poles), wires = createWires({ THREE, parent: scene, material: new THREE.LineBasicMaterial({ color: 0x07080d }) }), R = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }), out = [];
  for (const j of jobs) {
    for (let i = 0; i < 9; i++) roads.update({ x: j.x, z: j.z }); wires.update(over, j, 220); if (signs) signs.update({ x: j.x, z: j.z });
    const G = new THREE.PlaneGeometry(240, 240, 240, 240); G.rotateX(-Math.PI / 2); const A = G.attributes.position; for (let i = 0; i < A.count; i++) { const x = A.getX(i) + j.x, z = A.getZ(i) + j.z, u = w.road.at(x, z, 0, 0); A.setXYZ(i, x, d.terrain.at(x, z) - (u.onRoad ? 0.3 : 0.02), z); } G.computeVertexNormals();
    const hill = new THREE.Mesh(G, new THREE.MeshLambertMaterial({ color: 0x7c8a5a })); scene.add(hill); const cam = new THREE.PerspectiveCamera(2 * Math.atan(Math.tan(j.lens * Math.PI / 360) * j.h / j.w) * 180 / Math.PI, j.w / j.h, 0.2, 1500), a = j.look * Math.PI / 180, t = j.tilt * Math.PI / 180, y = w.surface(j.x, j.z, 0, 0, {}).y + EYE;
    cam.position.set(j.x, y, j.z); cam.lookAt(j.x + Math.sin(a) * Math.cos(t), y + Math.sin(t), j.z - Math.cos(a) * Math.cos(t)); R.setSize(j.w, j.h); R.render(scene, cam); out.push(R.domElement.toDataURL('image/png').split(',')[1]); scene.remove(hill); G.dispose();
  }
  return out;
};

(async () => {
  if (!fs.existsSync(path.join(three, 'build/three.module.js'))) throw new Error('set THREE_DIR to an unpacked three@0.160.0');
  const { chromium } = require('playwright'), jobs = JSON.parse(fs.readFileSync(0)), b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  try {
    const p = await b.newPage(); p.on('pageerror', (e) => console.error(e.message));
    await p.route('http://game.local/**', (r) => { const u = new URL(r.request().url()).pathname; if (u === '/') return r.fulfill({ contentType: 'text/html', body: '<script type="importmap">{"imports":{"three":"/three/build/three.module.js","three/addons/":"/three/examples/jsm/"}}</script>' });
      const f = u.startsWith('/three/') ? path.join(three, path.normalize(u.slice(7))) : path.join(site, path.normalize(u.slice(6))); return fs.existsSync(f) ? r.fulfill({ path: f, contentType: TYPES[path.extname(f)] || 'application/octet-stream' }) : r.fulfill({ status: 404 }); });
    await p.goto('http://game.local/'); const pics = await p.evaluate(page, { city: process.argv[2], jobs: jobs.map(({ out, ...j }) => j), EYE }); pics.forEach((q, i) => fs.writeFileSync(jobs[i].out, Buffer.from(q, 'base64')));
  } finally { await b.close(); }
})().catch((e) => { console.error(e.message); process.exit(1); });
