/* A board to look at from near, by itself: the skater page's Board tab (open/studio.js). Made from a build of skater/workshop.js, so every measure is where the ride has it: the same lines as the side
   view in open/bench.js, given their width. In the street a board is a few boxes (kit.js); this one is made only while it is on show.
     b = createBoard(THREE); b.set(build, { deck, grip, wheels, trucks }) as often as you like, it is made again only when something changed; b.lean(rad) tips the deck over and the axles steer as they would
   b.measure(key, end, side) is where that measure of the workshop sits, as lines and places for words; b.apart(end, 0..1) takes the outer bushing off the kingpin; b.ghost(end, z, 0..1) makes one wheel see-through;
   b.hit(ray) is the part a ray meets, { part, end }.
   b.group: nose to +x, up +y, metres, 0 at the middle of the deck. b.end(e): how far ahead the axle of the 'front' or 'rear' truck is. Drawing only. */
import { truckPoints } from '../skater/truck_points.js';
import { deckLine } from '../skater/deck_line.js';
import { sectionOf, cutOf, profileOf } from '../skater/wheel_wear.js';
import { sandedMap, sandedUv, TILE } from './sanded.js';
import { STRIP_KEYS, flatsIn, EIGHTH, beyond, facts, flatTo, footIn, lineOf, plateOf, weightsOf } from '../skater/workshop.js';

const MM = 0.001, BOLTS = [0, 54], GRIP = 0x20242c, STEEL = 0xb9c0c9, DARK = 0x15181e, CORE = 0x2b3038, SPOKE = 0x4a525e;
/* a ring of rubber: how wide it is at the end by the hanger, in the middle and at the washer */
const RUBBER = { cone: [1, 0.82, 0.62], barrel: [1, 1, 1], fatcone: [1, 1, 0.8], chubby: [1, 1.08, 1], eliminator: [1, 1, 0.8] };

/** How far a kick has risen (mm) over the deck at x. far: { nose, tail }, each [where the wood ends, where it stops being flat], mm from the middle between the trucks. */
const endAt = (far, x) => (x > 0 ? far.nose : far.tail);
function kicked(shape, far, x) { if (shape === 'none' || (shape === 'single' && x > 0)) return 0; const [L, flat] = endAt(far, x), span = Math.max(20, L - flat), u = Math.max(0, Math.abs(x) - flat) / span; return (0.4 * span + 15) * u * u * (1.6 - 0.6 * u); }

/** How far out the core sits in its wheel, from the middle (mm). It stays at the end of the hanger, so an inset wheel reaches in over that; the track (hardware.js) already says where that puts the wheel's middle. */
const setOf = (w) => { const wide = Math.max(w.width, w.patch); return (-w.core / 100) * Math.max(0, (wide - Math.min(w.coreW, wide - 2)) / 2 - 1); };
/** How high the wood stands across the deck, over its middle: v from -1 to 1. */
const across = { radial: (v) => v * v, tub: (v) => Math.max(0, (Math.abs(v) - 0.45) / 0.55) ** 1.6, w: (v) => Math.max(0, (Math.abs(v) - 0.4) / 0.6) ** 1.6 + 0.3 * Math.exp(-((v / 0.16) ** 2)) - 0.3 };
/* a sole, seen from above, toes to +y; mm */
const SOLE = Array.from({ length: 33 }, (_, i) => { const a = (i * Math.PI) / 16, y = Math.sin(a); return [Math.cos(a) * (43 + 7 * y - 9 * Math.exp(-(((y + 0.1) / 0.35) ** 2))), 142 * y]; });

export function createBoard(THREE) {
  const group = new THREE.Group(), T = THREE, X = new T.Vector3(1, 0, 0), Y = new T.Vector3(0, 1, 0); group.name = 'board';
  const paints = new Map(); // materials outlive a rebuild: with the last one gone its shader goes too, and every step of a slider would build it again
  let stance = 1, key = '', loose = {}, made = [], trucks = [], ends = {}, geo = {}, whole = null, off = [], veil = {}, tag = null; const V = (p) => new T.Vector3(p[0] * MM, p[1] * MM, p[2] * MM);
  let grain = null; // the picture of a sanded surface, made once and shared by all the wheels
  const drop = () => { for (const o of made) o.dispose(); made = []; trucks = []; off = []; veil = {}; geo = {}; group.clear(); };
  const keep = (o) => { made.push(o); return o; };

  /** Deck: stations along it, each a shallow bowl across. low, high: which part of the thickness; inset: how much narrower and shorter. pads: where the trucks sit, [from, to] along the deck; the wood under them is level at a height of `seat`, cut away or left standing. */
  function deckShape(b, W, far, line, low, high, inset, pads, seat) {
    const C = 18, HALF = 28.5, P = [], at = [], race = b.shape === 'none', mid = (far.nose[0] - far.tail[0]) / 2, E = (far.nose[0] + far.tail[0]) / 2 - inset, X = [...Array.from({ length: 81 }, (_, i) => mid - E * Math.cos((Math.PI * i) / 80)), ...(b.micro ? line.edges.flatMap((e) => Array.from({ length: 7 }, (_, i) => e - 6 + 2 * i)) : []), ...pads.flatMap(([p, q]) => [p - 0.01, p, q, q + 0.01])].filter((x) => Math.abs(x - mid) <= E).sort((p, q) => p - q), N = X.length - 1;
    for (let i = 0; i <= N; i++) {
      const x = X[i], [L, flat] = endAt(far, x), a = Math.abs(x), s = x < 0 ? 0 : 1, over = Math.max(0, a - flat), span = Math.max(20, L - flat), u = over / span, round = race ? 90 : 105;
      const end = Math.min(1, (L - a) / round), waist = race ? 1 - 0.05 * Math.cos(Math.min(1, a / flat) * Math.PI / 2) : 1, tip = race || (s && b.shape === 'single') ? 0.45 : 0.2;
      const half = Math.max(4, W * waist * (tip + (1 - tip) * Math.sqrt(Math.max(0, 1 - (1 - end) ** 2))) - inset), up = kicked(b.shape, far, x) + line.at(x);
      at.push([x, half, up, b.concave * (1 - Math.min(1, u * 1.5)), pads.some(([p, q]) => x >= p && x <= q), Math.min(0.6, HALF / half)]);
    }
    const spot = (i, c, top) => { const [x, half, up, bowl, pad, m] = at[i], v = c < 6 ? -1 + ((1 - m) * c) / 5 : c > 12 ? 1 - ((1 - m) * (18 - c)) / 5 : ((c - 9) / 3) * m; // the sides of a mount lie between two rows
      const wood = up + bowl * across[b.contour](v), cut = pad && c > 5 && c < 13, foot = !cut ? wood + low : inset ? Math.max(wood + low, seat) : seat; return [x * MM, (top ? Math.max(wood + high, foot) : foot) * MM, half * v * MM]; }, quad = (p, q, r, s) => P.push(...p, ...q, ...r, ...p, ...r, ...s);
    for (let i = 0; i < N; i++) { for (let c = 0; c < C; c++) { quad(spot(i, c, 1), spot(i, c + 1, 1), spot(i + 1, c + 1, 1), spot(i + 1, c, 1)); quad(spot(i, c, 0), spot(i + 1, c, 0), spot(i + 1, c + 1, 0), spot(i, c + 1, 0)); } quad(spot(i, C, 1), spot(i, C, 0), spot(i + 1, C, 0), spot(i + 1, C, 1)); quad(spot(i, 0, 1), spot(i + 1, 0, 1), spot(i + 1, 0, 0), spot(i, 0, 0)); }
    for (let c = 0; c < C; c++) { quad(spot(0, c, 1), spot(0, c, 0), spot(0, c + 1, 0), spot(0, c + 1, 1)); quad(spot(N, c, 1), spot(N, c + 1, 1), spot(N, c + 1, 0), spot(N, c, 0)); }
    const g = keep(new T.BufferGeometry()); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.computeVertexNormals(); return g;
  }

  /* the middle of a weight, in mm of the deck's own frame */
  const hung = (w) => { const { b, inner, far, line } = whole, x = inner - w.behind * 25.4; return { x, y: kicked(b.shape, far, x) + line.at(x) - 5.5 - w.below }; };

  /* a wheel's core: the ring the urethane is bonded to with its valley or grooves, the hub round the bearings, and what stands between them. bare: how far out the ring is at its inner and outer end; clad: is there urethane left on it */
  const FACE = { valley: [[-0.75, 0], [-0.35, 3], [0.35, 3], [0.75, 0]], grooves: [[-0.75, 0], [-0.55, 2], [-0.4, 0], [-0.2, 0], [0, 2], [0.2, 0], [0.4, 0], [0.55, 2], [0.75, 0]] }; // as solved: FORMS in tools/gear-lab/core_shapes.mjs
  function coreOf(to, w, bare, core, wide, at, z, clad, m, m2, { turned, add }) {
    const h = wide / 2, line = [[-1, 0], ...((clad && FACE[w.face]) || []), [1, 0]], hub = 14, thick = core < 19 ? 0 : 3, tube = (l) => turned(to, [...l, l[0]], at(0), [0, 0, z], m, 48);
    const out = line.map(([u, deep]) => [bare[0] + (bare[1] - bare[0]) * (u + 1) / 2 - deep, u * h]); tube([[thick ? core - thick : 11.2, -h], ...out, [thick ? core - thick : 11.2, h]].concat(thick ? line.slice(1, -1).reverse().map(([u, deep]) => [core - thick - deep, u * h]) : [])); if (!thick) return;
    tube([[11.2, -h], [hub, -h], [hub, h], [11.2, h]]); const n = w.disc === 'spokes3' ? 3 : w.disc === 'spokes5' ? 5 : 8, open = w.disc !== 'closed', far = core - thick - 1.2, long = far - hub + 1; if (!open) tube([[hub - 0.5, -4], [far, -4], [far, 4], [hub - 0.5, 4]]);
    for (let i = 0; i < n; i++) { const a = 2 * Math.PI * i / n, r = hub - 0.5 + long / 2, o = add(to, new T.BoxGeometry(long * MM, (open ? 9 : 3) * MM, (open ? Math.min(14, wide - 6) : wide - 6) * MM), m2), p = at(0); o.position.set((p[0] + r * Math.cos(a)) * MM, (p[1] + r * Math.sin(a)) * MM, p[2] * MM); o.rotation.z = a; }
  }

  function make(b, c) {
    drop(); const { hw } = facts(b), kept = (k, how) => { if (!paints.has(k)) paints.set(k, how()); return paints.get(k); }, mat = (hex, shine = 12) => kept(`${hex} ${shine}`, () => new T.MeshPhongMaterial({ color: hex, shininess: shine, specular: shine > 20 ? 0x777777 : 0x1c1c1c, emissive: hex, emissiveIntensity: 0.3 }));
    /* urethane as a road has sanded it: coarse 0 to 1. The bumps are only in how the light falls, which costs next to nothing */
    const sanded = (hex, coarse) => { const n = Math.round(coarse * 10) / 10; return kept(`${hex} sanded ${n}`, () => { const c = new T.Color(hex), dim = 1 - 0.35 * n * (0.3 * c.r + 0.59 * c.g + 0.11 * c.b); c.multiplyScalar(dim); /* on a light wheel bright light would wash the pits out */ const m = new T.MeshPhongMaterial({ color: c, shininess: 30 - 24 * n, specular: n > 0.5 ? 0x2a2a2a : 0x4a4a4a, emissive: c, emissiveIntensity: 0.3 - 0.16 * n }); m.map = m.bumpMap = grain ||= sandedMap(T); m.bumpScale = 0.6 + 5 * n; return m; }); };
    const metal = mat(c.trucks, 50), steel = mat(STEEL, 70), dark = mat(DARK);
    const add = (to, geo, m) => { const o = new T.Mesh(keep(geo), m); o.userData = tag; to.add(o); return o; };
    const block = (to, x, y, z, w, h, d, m) => add(to, new T.BoxGeometry(w * MM, h * MM, d * MM), m).position.set(x * MM, y * MM, z * MM);
    /* a rod between two points in mm; r1 at the first one */
    const rod = (to, p, q, r1, r2, m, sides = 18) => { const a = new T.Vector3(...p).multiplyScalar(MM), d = new T.Vector3(...q).multiplyScalar(MM).sub(a), l = d.length(); if (l < 1e-5) return; const o = add(to, new T.CylinderGeometry(r2 * MM, r1 * MM, l, sides), m); o.position.copy(a).addScaledVector(d, 0.5); o.quaternion.setFromUnitVectors(Y, d.normalize()); };
    /* something turned on a lathe: [radius, height] in mm, standing on p and pointing along d */
    const turned = (to, line, p, d, m, sides = 28) => { const o = add(to, new T.LatheGeometry(line.map(([r, h]) => new T.Vector2(r * MM, h * MM)), sides), m); o.position.set(p[0] * MM, p[1] * MM, p[2] * MM); o.quaternion.setFromUnitVectors(Y, new T.Vector3(...d).normalize()); return o; };

    /* burn a flat into a wheel that was turned: whatever stands out past `level` (mm from the axle) on the side `way` of it (rad) is gone. Fine steps round it, or a small one falls between two */
    const burn = (g, level, way) => { const p = g.attributes.position, x = Math.cos(way), z = Math.sin(way); for (let i = 0; i < p.count; i++) { const out = p.getX(i) * x + p.getZ(i) * z - level * MM; if (out > 0) p.setXYZ(i, p.getX(i) - out * x, p.getY(i), p.getZ(i) - out * z); } g.computeVertexNormals(); };

    /* nothing of a truck but its bolts comes up through its baseplate, however it was set: what would is cut off level with the plate's top, at a height of y mm */
    const under = (group, end, y) => group.traverse((o) => {
      if (!o.isMesh || o.userData.end !== end || o.userData.bolt || (o.userData.part !== 'trucks' && o.userData.part !== 'bushings')) return;
      const m = new T.Matrix4(); for (let q = o; q !== group; q = q.parent) { q.updateMatrix(); m.premultiply(q.matrix); }
      const p = o.geometry.attributes.position, v = new T.Vector3(), back = m.clone().invert(); for (let i = 0; i < p.count; i++) if (v.fromBufferAttribute(p, i).applyMatrix4(m).y > y * MM) { v.y = y * MM; v.applyMatrix4(back); p.setXYZ(i, v.x, v.y, v.z); }
    });
    /* a flat piece cut to a shape in mm, `thick` through, its edges broken by `soft`; its middle lies in the plane of the shape */
    const slab = (to, shape, thick, soft, m) => { const g = new T.ExtrudeGeometry(shape, { depth: Math.max(0.1, thick - 2 * soft), bevelEnabled: true, bevelThickness: soft, bevelSize: soft, bevelOffset: -soft, bevelSegments: 2, curveSegments: 10 }); g.translate(0, 0, -(thick / 2 - soft)); g.scale(MM, MM, MM); return add(to, g, m); };

    const IN = 25.4, W = (b.width * IN) / 2, bolt = (e) => 1000 * (e === 'front' ? hw.lf : hw.lr) - 1000 * hw[e].dxAxle, past = beyond(b), wood = (e, k) => [bolt(e) + past[k], bolt(e) + flatTo(past[k])], far = { nose: wood('front', 'nose'), tail: wood('rear', 'tail') };
    const inner = bolt('front'), line = deckLine(lineOf(b)), seat = b.flush - 5.5; tag = { part: 'deck' }; whole = { W, b, bolt, hw, inner, far, line };
    /* how far a baseplate, and the riser over it, reach out along the deck */
    const reach = (e) => { const at = truckPoints(b[e]), C = b[e].cupDia / 2; return Math.max(67, at.to(7 + b[e].cupDepth, (C + 4) * 0.75, at.mouth)[0] + 5, b[e].riser ? at.tip[0] + 13 : 0); }, pads = [[-bolt('rear') - reach('rear') - 1, -bolt('rear') + 15], [bolt('front') - 15, bolt('front') + reach('front') + 1]];
    const wood1 = (low, high, inset, m) => add(group, deckShape(b, W, far, line, low, high, inset, pads, seat), m); wood1(-5.5, 5.5, 0, mat(c.deck)); wood1(-1.8, 1.4, -0.25, mat(new T.Color(c.deck).multiplyScalar(0.62).getHex())); /* the plies */ wood1(5.6, 6.6, 3, mat(c.grip ?? GRIP, 2));
    tag = { part: 'deck', weight: true }; for (const w of weightsOf(b)) {
      const { x, y } = hung(w), thick = plateOf(w.lb); block(group, x, y, 0, 100, thick, 80, mat(0x8d949b, 40)); for (const n of [-36, 36]) for (const z of [-26, 26]) { rod(group, [x + n, y + w.below, z], [x + n, y - thick / 2 - 2, z], 3, 3, steel, 10); rod(group, [x + n, y - thick / 2, z], [x + n, y - thick / 2 - 3.5, z], 6, 5, steel, 6); }
    }
    for (const e of ['front', 'rear']) {
      const t = b[e], pad = t.riser * EIGHTH, m = hw[e], dir = e === 'front' ? 1 : -1, x0 = dir * bolt(e), a = (t.angle * Math.PI) / 180, s = Math.sin(a), k = Math.cos(a), P = (x, y, z = 0) => [x0 + dir * x, b.flush - 5.5 - y, z], tall = Math.max(t.bs.high, t.rs.high);
      const at = truckPoints(t), { hub, axle, tip: cup } = at, along = (n) => P(hub[0] + n * s, hub[1] + n * k), kp = [dir * s, -k, 0], nose = (n) => P(...at.to(n, 0, at.mouth)); // nose: along the pivot line, from the mouth of the cup
      ends[e] = dir * 1000 * (e === 'front' ? hw.lf : hw.lr) * MM;
      geo[e] = { P, at, nose, hub, along, kp, axle, cup, a, s, k, pad, t, tall, dir, x0, zc: (m.trackWidth * 1000) / 2, R: b.wheels.dia / 2 };
      // what is screwed to the deck: riser, plate, the seat of the kingpin, the cup of the pivot
      tag = { part: 'deck', end: e }; if (pad > 0) { const far = Math.max(67, at.tip[0] + 12); block(group, ...P((far - 13) / 2, pad / 2), far + 14, pad, 56, dark); } tag = { part: 'trucks', end: e };
      const C = t.cupDia / 2, rubber1 = (duro, soft, hard1) => new T.Color().setHSL(0.13 - 0.13 * Math.min(1, Math.max(0, (duro - soft) / (hard1 - soft))), 0.85, 0.5).getHex(), body = mat(new T.Color(c.trucks).multiplyScalar(0.8).getHex(), 50);
      /* cast in one piece: a wedge under the boardside bushing, a hollow, and the house of the pivot cup at the outer end. The plate reaches as far as that house. */
      const wall = C + 4, lap = (n, m2, from) => at.to(n, m2, from), sit = at.to(0, -2, at.seat), floor = pad + 5, low1 = (p) => [p[0], Math.max(p[1], floor + 1)], lipIn = low1(lap(0, -wall, at.mouth)), lipOut = lap(0, wall, at.mouth), back = lap(7 + t.cupDepth, wall * 0.75, at.mouth), far = Math.max(67, back[0] + 5);
      const plate1 = new T.Shape(); { const x0 = -13, x1 = far, h = 27, q = 7; plate1.moveTo(x0 + q, -h); plate1.lineTo(x1 - q, -h); plate1.quadraticCurveTo(x1, -h, x1, -h + q); plate1.lineTo(x1, h - q); plate1.quadraticCurveTo(x1, h, x1 - q, h); plate1.lineTo(x0 + q, h); plate1.quadraticCurveTo(x0, h, x0, h - q); plate1.lineTo(x0, -h + q); plate1.quadraticCurveTo(x0, -h, x0 + q, -h); }
      const flat1 = slab(group, plate1, 6, 0.8, body); flat1.rotation.set(-Math.PI / 2, 0, dir > 0 ? 0 : Math.PI); flat1.position.set(x0 * MM, (b.flush - 5.5 - pad - 3) * MM, 0);
      const sideOf = (draw) => { const S = new T.Shape(), v = ([x, y]) => [x0 + dir * x, b.flush - 5.5 - y]; draw({ move: (p) => S.moveTo(...v(p)), line: (p) => S.lineTo(...v(p)), curve: (q, p) => S.quadraticCurveTo(...v(q), ...v(p)) }); return S; };
      const inSeat = lap(-15, 0, sit), outSeat = lap(15, 0, sit), dip = [(outSeat[0] + lipIn[0]) / 2, pad + 9];
      slab(group, sideOf(({ move, line, curve }) => { move([Math.min(-6, inSeat[0] - 6), pad + 3]); line([Math.min(-4, inSeat[0] - 2), pad + 12]); line(inSeat); line(outSeat); curve(lap(6, -14, outSeat), dip); curve([lipIn[0] - 2, pad + 7], lipIn); line(lipOut); curve(lap(6, 1, lipOut), back); line([far - 4, pad + 3]); }), 2 * wall - 4, 1.8, body);
      rod(group, along(-(t.gap / 2 + t.bs.high + 9)), along(-(t.gap / 2 + t.bs.high + 2)), 15.5, 15, body, 28); rod(group, nose(5), nose(-0.8), C + 3, C + 2, body, 28); rod(group, nose(t.cupDepth), nose(-1.6), C, C, mat(rubber1(t.cupDuro, 75, 100), 30), 28); // the seat, and the cup's urethane, which stands out a little
      tag = { ...tag, bolt: true }; for (const z of [-20.5, 20.5]) for (const x of BOLTS) { { const y = line.at(x0 + dir * x); rod(group, [x0 + dir * x, y + 6, z], [x0 + dir * x, y + 8, z], 4.6, 4, steel, 10); } rod(group, P(x, pad + 5, z), P(x, pad + 12, z), 5, 5, steel, 6); }
      // the stack on the kingpin
      tag = { part: 'bushings', end: e }; const foot = t.gap / 2 + t.rs.high + 9, slip = (far) => { const g = new T.Group(); group.add(g); off.push({ g, e, far, way: new T.Vector3(...kp).multiplyScalar(MM) }); return g; };
      rod(group, along(-(t.gap / 2 + t.bs.high + 8)), along(foot + 3), 4.6, 4.6, steel); rod(slip(50), along(foot - 6), along(foot), 8, 8, steel, 6);
      for (const [q, way] of [[t.bs, -1], [t.rs, 1]]) {
        const rubber = way > 0 ? slip(20) : group, plate = way > 0 ? slip(34) : group, r = q.dia / 2, [r0, r1, r2] = RUBBER[q.shape].map((v) => v * r), hard = rubber1(q.duro, 74, 96), d = kp.map((v) => v * way), stepped = q.shape === 'eliminator', tall = q.high;
        turned(rubber, stepped ? [[5, 0], [r0, 0.8], [r0, tall * 0.55], [r2, tall * 0.6], [r2, tall - 0.8], [5, tall]] : [[5, 0], [r0 - 0.8, 0], [r0, 1], [r1, tall / 2], [r2, tall - 1], [r2 - 0.8, tall], [5, tall]], along(way * t.gap / 2), d, mat(hard, 30));
        const w = { small_flat: 9.5, large_flat: 13, cup: 12.5, large_cup: 14 }[q.washer], deep = q.washer.includes('cup') ? q.cupH : 0, lean = deep * Math.tan((q.wall * Math.PI) / 180); turned(plate, [[5, tall], ...(deep ? [[w - 1, tall], [w - 1 + lean, tall - deep], [w + 0.4 + lean, tall - deep], [w + 0.4, tall + 1.6]] : [[w, tall], [w, tall + 1.8]]), [5, tall + 1.8]], along(way * t.gap / 2), d, steel);
      }
      // what turns: hanger, axle and wheels, about the line from the cup through the middle of the bushings
      tag = { part: 'trucks', end: e }; const turn = new T.Group(); turn.name = 'truck'; const mid = P(...hub); turn.position.set(mid[0] * MM, mid[1] * MM, 0); group.add(turn); const inner = new T.Group(); inner.position.copy(turn.position).negate(); turn.add(inner);
      trucks.push({ turn, axis: new T.Vector3(dir * k, s, 0), cos: k * dir });
      const A = P(...axle), half = t.hanger / 2, ring = t.gap / 2; turned(inner, [[6, -ring], [14.6, -ring], [14.6, -ring - t.seatDepth], [16.2, -ring - t.seatDepth], [17, 0], [16.2, ring + t.seatDepth], [14.6, ring + t.seatDepth], [14.6, ring], [6, ring]], mid, kp, metal);
      /* the hanger: a beam round the axle, hollowed where the bushings are, and a yoke in the plane of the pivot line that narrows round their ring to the nose of the pivot */
      const clear1 = Math.hypot(t.offset, t.rake), waist = Math.min(11.5, Math.max(4, clear1 - 11)); turned(inner, [[0, -half], [9, -half], [10.2, -half + 1.5], [11.5, -30], [11.5, -27], [waist, -15], [waist, 15], [11.5, 27], [11.5, 30], [10.2, half - 1.5], [9, half], [0, half]], A, [0, 0, 1], metal, 24);
      const yoke = new T.Shape(), wide1 = Math.min(half - 5, 62), top = -Math.max(0, t.offset), r1 = Math.min(8, C - 1.5), neck = t.piv - t.cupDepth - 1; // across the board, and along the pivot line from the middle of the bushings
      yoke.moveTo(-wide1, top - 5); yoke.lineTo(wide1, top - 5); yoke.lineTo(wide1, top + 6); yoke.quadraticCurveTo(30, top + 10, 21, 5); yoke.quadraticCurveTo(17, 22, r1, neck); yoke.lineTo(-r1, neck); yoke.quadraticCurveTo(-17, 22, -21, 5); yoke.quadraticCurveTo(-30, top + 10, -wide1, top + 6); yoke.closePath();
      const eye = new T.Path(); eye.absarc(0, 0, 15.4, 0, 2 * Math.PI, true); yoke.holes.push(eye); if (top - 5 > -16) { yoke.holes.length = 0; }
      const web = slab(inner, yoke, Math.max(8, t.gap + 1), 1.4, metal), u = new T.Vector3(dir * k, s, 0), n1 = new T.Vector3(...kp); web.position.set(mid[0] * MM, mid[1] * MM, 0); web.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(new T.Vector3().crossVectors(u, n1), u, n1));
      rod(inner, P(...at.to(17, 0)), nose(1), 9, r1, metal); rod(inner, nose(0), nose(t.cupDepth - 1), r1, r1 * 0.8, metal);
      const w = b.wheels, R = w.dia / 2, wide = Math.max(w.width, w.patch), cut = sectionOf(w), zc = geo[e].zc, core = Math.min(w.coreDia / 2, R - 5), coreW = Math.min(w.coreW, wide - 2), set1 = setOf(w), end = half + coreW; /* the axle is as long wherever the core sits in the wheel */ rod(inner, [A[0], A[1], -end - 5], [A[0], A[1], end + 5], 4, 4, steel);
      tag = { part: 'wheels', end: e }; for (const z of [-1, 1]) {
        const see = (m, part = '') => { const c = kept(`${e}${z} ${m.uuid}`, () => m.clone()); (veil[`${e}${z}${part}`] ||= []).push(c); return c; };
        const o = [A[0], A[1], z * zc], hubs = z * set1, worn = b.worn[(e === 'rear' ? 2 : 0) + (z > 0 ? 1 : 0)], gone = [Math.min(worn.in, 32) * MM, Math.min(worn.out, 32) * MM, STRIP_KEYS.map((k) => worn[k] * MM)], bar = cutOf(cut, ...gone), P = profileOf(cut, ...gone), rc = cut.rc / MM, bare = [bar.road[0][0], bar.road.at(-1)[0]].map((r) => Math.min(core + 0.3, r > rc + 0.05 ? r - 0.25 : r + 0.05)), low = P.radius / MM, flats = flatsIn(worn); // bar: what the rides have left of it. bare: how far out the core is seen at its inner and outer end, just under the urethane until that is gone
        /* the core, wherever it is set: open to both sides of it */
        if (P.core < 0.98) {
          const sides = flats.length ? 120 : 48, parts = worn.grit > 0.02 ? [[bar.inner], [bar.road, 1], [bar.outer]].filter(([l]) => l.length) : [[[...bar.inner, ...bar.road, ...bar.outer]]]; // what the road touches is a surface of its own: the walls keep the smooth skin of the mold
          for (const [line, road] of parts) { const wheel = turned(inner, line, o, [0, 0, z], see(road ? sanded(c.wheels, worn.grit) : mat(c.wheels, 30)), sides); for (const [f, place] of flats) burn(wheel.geometry, low - f, -z + place * Math.PI / 180); /* turned up and to the front, where it is seen */ if (road) sandedUv(wheel.geometry, line, sides, TILE(worn.grit)); }
        } const cz = z * zc + hubs, at1 = (n) => [A[0], A[1], cz + z * n]; coreOf(inner, w, bare, core, coreW, at1, z, P.core < 0.98, see(mat(CORE), 'c'), see(mat(SPOKE), 'c'), { turned, add }); rod(inner, at1(-coreW / 2 + 2), at1(coreW / 2 - 2), 11.2, 11.2, see(steel, 'c'), 24); /* the bearings */ rod(inner, at1(coreW / 2 - 2), at1(coreW / 2 + 4), 6.5, 6.5, steel, 6);
      }
      under(group, e, b.flush - 5.7 - pad);
    }
  }
  /* what a measure is drawn along: lines through points in mm of the deck's own frame, and where its number goes. Null for what has no place to point at. */
  function lines(key, end, side) {
    const { W, b, bolt, hw, inner, far, line: deck } = whole, G = geo[end], { P, at: spot, nose, hub, along, kp, axle, cup, a, s, k, pad, t, dir, x0, zc, R } = G, y = 14, w = b.wheels, wide = Math.max(w.width, w.patch), low = deck.at(0), top = b.concave + 9;
    const one = (p, q, more = []) => ({ lines: [[p, q], ...more], at: p.map((v, i) => (v + q[i]) / 2) }), foot = spot.foot, inch = (n) => Array.from({ length: 41 }, (_, i) => n[1] + ((n[0] - n[1]) * i) / 40), z1 = W + 12, tick = (x, y1) => [[x, y1 - 9, z1], [x, y1 + 9, z1]], line = [P(...spot.to(t.piv + 12, 0)), P(...spot.to(-Math.max(0, t.offset) - 42, 0))];
    if (key === 'heavy' || key === 'behind' || key === 'below') { const q = weightsOf(b)[+side]; if (!q) return null; const { x, y: mid } = hung(q), z = W + 12;
      if (key === 'behind') return { ...one([inner, -16, z], [x, -16, z], [[[inner, -5, z], [inner, -27, z]], [[x, -16, z], [x, mid, z]]]) }; if (key === 'heavy') return { lines: [], at: [x, mid, 40] };
      /* where each truck's pivot line crosses the upright through its axle: through these two the deck leans */
      return { ...one([x, mid + q.below, z], [x, mid, z]), dashes: [['front', 'rear'].map((e) => { const g = geo[e], n = (g.hub[0] - g.axle[0]) / g.k; const p = g.P(g.axle[0], g.hub[1] + n * g.s); return [p[0], p[1], z]; })] }; }
    if (side) { const q = t[side], tall = q.high, way = side === 'rs' ? 1 : -1, n = way * (t.gap / 2 + tall * 0.5) + (way > 0 ? 20 * (loose[end] || 0) : 0), c = along(n), r = q.dia / 2, u = [dir * k * r, s * r, 0]; if (key === 'high') return one(along(way > 0 ? n - tall / 2 : n + tall / 2).map((v, i) => v + 1.15 * u[i]), along(way > 0 ? n + tall / 2 : n - tall / 2).map((v, i) => v + 1.15 * u[i]));
      return key === 'dia' ? one(c.map((v, i) => v - u[i]), c.map((v, i) => v + u[i])) : { lines: [], at: c.map((v, i) => v + 1.25 * u[i]) }; }
    const at1 = { front: bolt('front') - footIn(b)[0] * 25.4, rear: -bolt('rear') + footIn(b)[1] * 25.4 }, sole = (e) => { const r = (e === 'front' ? 50 : 88) * (Math.PI / 180), c = Math.cos(r), q = Math.sin(r); return SOLE.map(([p, n]) => [at1[e] + p * q + n * c, deck.at(at1[e]) + top, stance * (n * q - p * c)]); };
    switch (key) {
      case 'length': return one([-far.tail[0], y, W + 18], [far.nose[0], y, W + 18]);
      case 'width': return one([0, y, -W], [0, y, W]);
      case 'wb': return one([-bolt('rear'), y, 0], [bolt('front'), y, 0]);
      case 'axles': return one([-1000 * hw.lr, y, 0], [1000 * hw.lf, y, 0], ['front', 'rear'].map((e) => { const g = geo[e], x = g.dir * 1000 * (e === 'front' ? hw.lf : hw.lr); return [[x, y, 0], g.P(...g.axle)]; }));
      case 'concave': case 'contour': { const rail = low + 9 + b.concave * across[b.contour](1), cut = Array.from({ length: 33 }, (_, i) => { const v = 1 - i / 16; return [0, low + 9 + b.concave * across[b.contour](v), v * W]; }); /* a cut through the deck, and how deep it hangs under its rails */ return { ...one([0, rail, W], [0, rail + 1, W], [cut]), dashes: [[[0, rail, W], [0, rail, -W]]] }; }
      /* the curve itself beside the rail, over the straight line it is measured from */
      case 'rocker': case 'rockAt': case 'rockF': case 'rockR': {
        const q = (x) => [x, 7 + deck.bend(x), z1], s = (x) => [x, 7 + deck.flat(x), z1], x0 = deck.low, on = (x) => Math.max(-far.tail[0], Math.min(far.nose[0], x)), [xF, xR] = deck.ends.map(on), curve = inch([xF, xR]).map(q), dashes = [[s(Math.max(xF, inner)), s(Math.min(xR, -inner))]], y0 = 7 + Math.max(0, -b.rocker) + 16;
        if (key === 'rocker') return { ...one(s(x0), q(x0), [curve]), dashes }; const [p, r] = key === 'rockAt' ? [0, x0] : [x0, key === 'rockF' ? xF : xR];
        return { ...one([p, y0, z1], [r, y0, z1], [curve, tick(p, y0), ...(deck.ends.includes(r) || key === 'rockAt' ? [tick(r, y0)] : [])]), dashes };
      }
      case 'micro': { const e = deck.edges[0], y0 = 7 + deck.bend(e); return one([e, y0 - b.micro, z1], [e, y0, z1], [[[e - 40, y0 - b.micro, z1], [e, y0 - b.micro, z1]], [[e, y0, z1], [e + 40, y0, z1]]]); }
      case 'dropLen': case 'dropAt': { const [xF, xR] = deck.edges, mid = (xF + xR) / 2, across1 = (x) => [[x, 8 + deck.bend(x), -W], [x, 8 + deck.bend(x), W + 24]], z2 = W + 18; return { ...(key === 'dropLen' ? one([xR, y, z2], [xF, y, z2], [across1(xF), across1(xR)]) : one([0, y, z2], [mid, y, z2], [across1(xF), across1(xR)])), dashes: ['front', 'rear'].map(sole) }; }
      case 'flush': return one(P(-14, b.flush), P(-14, 0));
      case 'footF': case 'footR': { const e = key === 'footF' ? 'front' : 'rear', from = e === 'front' ? bolt('front') : -bolt('rear'); return { lines: [[[from, top, 0], [at1[e], top, 0]], sole(e)], dashes: [sole(e === 'front' ? 'rear' : 'front')], at: [at1[e], top, 0] }; }
      case 'riser': return pad ? one(P(74, 0), P(74, pad)) : { lines: [], at: P(74, 4) };
      case 'angle': { const n = 46, arc = Array.from({ length: 13 }, (_, i) => P(cup[0] - n * Math.cos((a * i) / 12), cup[1] + n * Math.sin((a * i) / 12))); return { lines: [[P(...cup), P(cup[0] - 62, cup[1])], arc], dashes: [line], at: arc[6] }; }
      case 'height': return one(P(axle[0], pad), P(...axle));
      case 'rake': return { ...one(P(...foot), P(...axle)), dashes: [line] };
      case 'offset': return { ...one(P(...hub), P(...foot)), dashes: [line] };
      case 'kpb': return one(P(t.kpo, pad + t.bpa), P(...hub));
      case 'bpa': return one(P(t.kpo, pad), P(t.kpo, pad + t.bpa));
      case 'gap': return one(along(-t.gap / 2), along(t.gap / 2));
      case 'tall': return one(along(-t.gap / 2 - t.bs.high), along(-t.gap / 2));
      case 'kpo': return one(P(0, pad), P(t.kpo, pad));
      case 'seatDepth': { const u = [dir * k * 18, s * 18, 0], q = (n) => along(n).map((v, i) => v + u[i]); return one(q(t.gap / 2), q(t.gap / 2 + t.seatDepth)); }
      case 'piv': return one(P(...hub), P(...cup));
      case 'cupDepth': return one(nose(0), nose(t.cupDepth));
      case 'cupDia': return one(P(...spot.to(0, -t.cupDia / 2, spot.mouth)), P(...spot.to(0, t.cupDia / 2, spot.mouth)));
      case 'cupDuro': return { lines: [], at: P(...spot.mouth) };
      case 'hanger': return one(P(axle[0], axle[1] + 16, -t.hanger / 2), P(axle[0], axle[1] + 16, t.hanger / 2));
      case 'wheel': return one(P(axle[0], axle[1] - R, zc + b.wheels.patch / 2 + 6), P(axle[0], axle[1] + R, zc + b.wheels.patch / 2 + 6));
      case 'lipR': case 'lip': return one(P(axle[0], axle[1] + R + 4, zc + wide / 2 - Math.max(1, w.lipR)), P(axle[0], axle[1] + R + 4, zc + wide / 2)); // the edge alone
      case 'wheelW': return one(P(axle[0], axle[1] + R + 4, zc - wide / 2), P(axle[0], axle[1] + R + 4, zc + wide / 2));
      case 'core': case 'coreW': case 'face': case 'disc': { const cw = Math.min(w.coreW, wide - 2), m = zc + setOf(w), q = (z) => P(axle[0], axle[1] - Math.min(w.coreDia / 2, R - 5) - 3, z); return { ...one(q(m - cw / 2), q(m + cw / 2)), dashes: [[P(axle[0], axle[1] - R - 3, zc - wide / 2), P(axle[0], axle[1] - R - 3, zc + wide / 2)]] }; }
      case 'coreDia': { const c = Math.min(w.coreDia / 2, R - 5), z = zc + wide / 2 + 4; return one(P(axle[0], axle[1] - c, z), P(axle[0], axle[1] + c, z)); }
      case 'patch': return one(P(axle[0], axle[1] + R + 4, zc - b.wheels.patch / 2), P(axle[0], axle[1] + R + 4, zc + b.wheels.patch / 2));
      default: return null;
    }
  }
  return {
    group,
    /// 1 goofy, -1 regular: which way the feet point.
    set stance(v) { stance = v; },
    /// How far the baseplates sit in the wood, m.
    get flush() { return whole ? whole.b.flush * MM : 0; },
    /// How far ahead the front step of its micro drop is, m.
    get step() { return whole ? whole.line.edges[0] * MM : 0; },
    measure(key, end = 'front', side = null) { const m = whole && geo[end] ? lines(key, end, side) : null; return m && { lines: m.lines.map((l) => l.map(V)), dashes: (m.dashes || []).map((l) => l.map(V)), at: V(m.at) }; },
    apart(end, x) { loose = { [end]: x }; for (const o of off) o.g.position.copy(o.way).multiplyScalar(o.e === end ? o.far * x : 0); },
    /// urethane: only that turns to glass, and the core stays.
    ghost(end, z, x, urethane = false) { for (const k in veil) { const o = k === `${end}${z}` || (!urethane && k === `${end}${z}c`) ? 1 - 0.86 * x : 1; for (const m of veil[k]) if (m.opacity !== o) { if (m.transparent !== o < 1) { m.transparent = o < 1; m.depthWrite = o === 1; m.needsUpdate = true; } m.opacity = o; } } },
    hit(ray) { const h = ray.intersectObject(group, true).find((q) => q.object.userData.part && q.object.material.opacity > 0.5); return h ? h.object.userData : null; },
    set(build, c) { const k = JSON.stringify([build, c]); if (k === key) return false; key = k; make(build, c); return true; },
    end: (e) => ends[e] || 0,
    /// The wheels stay level while the deck goes over by phi: each hanger turns about its own line until its axle is level again, and that is what steers it (tan steer = sin lean x tan angle).
    lean(phi) { group.rotation.x = phi; for (const t of trucks) t.turn.quaternion.setFromAxisAngle(t.axis, -Math.atan(Math.tan(phi) / t.cos)); },
    dispose() { drop(); for (const m of paints.values()) m.dispose(); paints.clear(); grain?.dispose(); grain = null; },
  };
}
