/* A board to look at from near, by itself: the skater page's Board tab (open/studio.js). Made from a build of skater/workshop.js, so every measure is where the ride has it: the same lines as the side
   view in open/bench.js, given their width. In the street a board is a few boxes (kit.js); this one is made only while it is on show.
     b = createBoard(THREE); b.set(build, { deck, wheels, trucks }) as often as you like, it is made again only when something changed; b.lean(rad) tips the deck over and the axles steer as they would
   b.measure(key, end, side) is where that measure of the workshop sits, as lines and places for words; b.apart(end, 0..1) takes the outer bushing off the kingpin; b.ghost(end, z, 0..1) makes one wheel see-through;
   b.hit(ray) is the part a ray meets, { part, end }.
   b.group: nose to +x, up +y, metres, 0 at the middle of the deck. b.end(e): how far ahead the axle of the 'front' or 'rear' truck is. Drawing only. */
import { EIGHTH, PAST_BOLT, TIP, facts } from '../skater/workshop.js';

const MM = 0.001, HOLE = 12.7, BOLTS = [0, 54], GRIP = 0x20242c, STEEL = 0xb9c0c9, DARK = 0x15181e, CORE = 0x2b3038;
/* a ring of rubber: how wide it is at the end by the hanger, in the middle and at the washer */
const RUBBER = { cone: [1, 0.82, 0.62], barrel: [1, 1, 1], fatcone: [1, 1, 0.8], chubby: [1, 1.08, 1], eliminator: [1, 1, 0.8] };
/* how far the edge of a wheel is rounded off, mm */
const LIP = { square: 1.5, thin_square: 2.5, beveled: 5, round: 9 };

/** How far a kick has risen (mm) over the deck at x. */
function kicked(shape, L, flat, x) { if (shape === 'none' || (shape === 'single' && x > 0)) return 0; const span = Math.max(20, L - flat), u = Math.max(0, Math.abs(x) - flat) / span; return (0.4 * span + 15) * u * u * (1.6 - 0.6 * u); }

export function createBoard(THREE) {
  const group = new THREE.Group(), T = THREE, X = new T.Vector3(1, 0, 0), Y = new T.Vector3(0, 1, 0); group.name = 'board';
  const paints = new Map(); // materials outlive a rebuild: with the last one gone its shader goes too, and every step of a slider would build it again
  let key = '', loose = {}, made = [], trucks = [], ends = {}, geo = {}, whole = null, off = [], veil = {}, tag = null; const V = (p) => new T.Vector3(p[0] * MM, p[1] * MM, p[2] * MM);
  const drop = () => { for (const o of made) o.dispose(); made = []; trucks = []; off = []; veil = {}; geo = {}; group.clear(); };
  const keep = (o) => { made.push(o); return o; };

  /** Deck: stations along it, each a shallow bowl across. from, to: which part of the thickness; inset: how much narrower and shorter. */
  function deckShape(b, L, W, flat, low, high, inset) {
    const N = 80, C = 8, P = [], at = [], race = b.shape === 'none';
    for (let i = 0; i <= N; i++) {
      const x = -(L - inset) * Math.cos((Math.PI * i) / N), a = Math.abs(x), s = x < 0 ? 0 : 1, over = Math.max(0, a - flat), span = Math.max(20, L - flat), u = over / span, round = race ? 90 : 105;
      const end = Math.min(1, (L - a) / round), waist = race ? 1 - 0.05 * Math.cos(Math.min(1, a / flat) * Math.PI / 2) : 1, tip = race || (s && b.shape === 'single') ? 0.45 : 0.2;
      const half = Math.max(4, W * waist * (tip + (1 - tip) * Math.sqrt(Math.max(0, 1 - (1 - end) ** 2))) - inset), up = kicked(b.shape, L, flat, x);
      at.push([x, half, up, 7 * (1 - Math.min(1, u * 1.5))]);
    }
    const spot = (i, c, top) => { const [x, half, up, bowl] = at[i], v = (2 * c) / C - 1; return [x * MM, (up + bowl * v * v * v * v + (top ? high : low)) * MM, half * v * MM]; }, quad = (p, q, r, s) => P.push(...p, ...q, ...r, ...p, ...r, ...s);
    for (let i = 0; i < N; i++) { for (let c = 0; c < C; c++) { quad(spot(i, c, 1), spot(i, c + 1, 1), spot(i + 1, c + 1, 1), spot(i + 1, c, 1)); quad(spot(i, c, 0), spot(i + 1, c, 0), spot(i + 1, c + 1, 0), spot(i, c + 1, 0)); } quad(spot(i, C, 1), spot(i, C, 0), spot(i + 1, C, 0), spot(i + 1, C, 1)); quad(spot(i, 0, 1), spot(i + 1, 0, 1), spot(i + 1, 0, 0), spot(i, 0, 0)); }
    for (let c = 0; c < C; c++) { quad(spot(0, c, 1), spot(0, c, 0), spot(0, c + 1, 0), spot(0, c + 1, 1)); quad(spot(N, c, 1), spot(N, c + 1, 1), spot(N, c + 1, 0), spot(N, c, 0)); }
    const g = keep(new T.BufferGeometry()); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.computeVertexNormals(); return g;
  }

  function make(b, c) {
    drop(); const { hw } = facts(b), kept = (k, how) => { if (!paints.has(k)) paints.set(k, how()); return paints.get(k); }, mat = (hex, shine = 12) => kept(`${hex} ${shine}`, () => new T.MeshPhongMaterial({ color: hex, shininess: shine, specular: shine > 20 ? 0x777777 : 0x1c1c1c, emissive: hex, emissiveIntensity: 0.3 }));
    const metal = mat(c.trucks, 50), steel = mat(STEEL, 70), dark = mat(DARK);
    const add = (to, geo, m) => { const o = new T.Mesh(keep(geo), m); o.userData = tag; to.add(o); return o; };
    const block = (to, x, y, z, w, h, d, m) => add(to, new T.BoxGeometry(w * MM, h * MM, d * MM), m).position.set(x * MM, y * MM, z * MM);
    /* a rod between two points in mm; r1 at the first one */
    const rod = (to, p, q, r1, r2, m, sides = 18) => { const a = new T.Vector3(...p).multiplyScalar(MM), d = new T.Vector3(...q).multiplyScalar(MM).sub(a), l = d.length(); if (l < 1e-5) return; const o = add(to, new T.CylinderGeometry(r2 * MM, r1 * MM, l, sides), m); o.position.copy(a).addScaledVector(d, 0.5); o.quaternion.setFromUnitVectors(Y, d.normalize()); };
    /* something turned on a lathe: [radius, height] in mm, standing on p and pointing along d */
    const turned = (to, line, p, d, m, sides = 28) => { const o = add(to, new T.LatheGeometry(line.map(([r, h]) => new T.Vector2(r * MM, h * MM)), sides), m); o.position.set(p[0] * MM, p[1] * MM, p[2] * MM); o.quaternion.setFromUnitVectors(Y, new T.Vector3(...d).normalize()); };

    const IN = 25.4, L = (b.length * IN) / 2, W = (b.width * IN) / 2, bolt = (e) => 1000 * (e === 'front' ? hw.lf : hw.lr) - 1000 * hw[e].dxAxle, out = Math.max(bolt('front'), bolt('rear')) + PAST_BOLT, flat = Math.min(L - 45, Math.max(L - TIP[b.shape], out)); // nose and tail are the same on every length; only a board kept from before that rule may have less left for them
    tag = { part: 'deck' }; whole = { L, W, b, bolt, hw };
    add(group, deckShape(b, L, W, flat, -5.5, 5.5, 0), mat(c.deck)); add(group, deckShape(b, L, W, flat, -1.8, 1.4, -0.25), mat(new T.Color(c.deck).multiplyScalar(0.62).getHex())); /* the plies */ add(group, deckShape(b, L, W, flat, 5.6, 6.6, 3), mat(GRIP, 2));
    for (const e of ['front', 'rear']) {
      const t = b[e], pad = t.riser * EIGHTH, m = hw[e], dir = e === 'front' ? 1 : -1, x0 = dir * bolt(e), a = (t.angle * Math.PI) / 180, s = Math.sin(a), k = Math.cos(a), P = (x, y, z = 0) => [x0 + dir * x, -5.5 - y, z], tall = t.tall === 'tall' ? 17 : 14;
      const hub = [26 + t.kpb * s, pad + t.bpa + t.kpb * k], along = (n) => P(hub[0] + n * s, hub[1] + n * k), kp = [dir * s, -k, 0], axle = [m.dxAxle * 1000, m.rideHeight * 1000], cup = [hub[0] - 25 * k, hub[1] + 25 * s];
      ends[e] = dir * 1000 * (e === 'front' ? hw.lf : hw.lr) * MM;
      geo[e] = { P, hub, along, kp, axle, cup, a, s, k, pad, t, tall, dir, x0, zc: (m.trackWidth * 1000) / 2, R: b.wheels.dia / 2 };
      // what is screwed to the deck: riser, plate, the seat of the kingpin, the cup of the pivot
      tag = { part: 'deck', end: e }; if (pad > 0) block(group, ...P(27, pad / 2), 82, pad, 56, dark); tag = { part: 'trucks', end: e }; block(group, ...P(27, pad + 3), 80, 6, 54, metal);
      const seat = -(t.gap / 2 + tall + 3); rod(group, P(26 - 0.2 * t.kpb * s, pad + 4), along(seat), 17, 15, metal); rod(group, P(-3, pad + 5), P(cup[0] - 5 * k, cup[1] + 5 * s), 14, 9, metal);
      const far = (h) => (h - (e === 'front' ? b.holesF : b.holesR)) * HOLE; for (const z of [-20.5, 20.5]) { for (const x of BOLTS) { rod(group, [x0 + dir * x, 6, z], [x0 + dir * x, 8, z], 4.6, 4, steel, 10); rod(group, P(x, pad + 5, z), P(x, pad + 12, z), 5, 5, steel, 6); } for (let h = 0; h < 4; h++) for (const x of BOLTS) if (far(h)) { const o = x0 + dir * (x + far(h)), r = kicked(b.shape, L, flat, o); rod(group, [o, r - 5.8, z], [o, r + 7, z], 2.6, 2.6, dark, 8); } } // the holes that are free
      // the stack on the kingpin
      tag = { part: 'bushings', end: e }; const foot = t.gap / 2 + tall + 9, slip = (far) => { const g = new T.Group(); group.add(g); off.push({ g, e, far, way: new T.Vector3(...kp).multiplyScalar(MM) }); return g; };
      rod(group, along(-t.kpb), along(foot + 3), 4.6, 4.6, steel); rod(slip(50), along(foot - 6), along(foot), 8, 8, steel, 6);
      for (const [q, way] of [[t.bs, -1], [t.rs, 1]]) {
        const rubber = way > 0 ? slip(20) : group, plate = way > 0 ? slip(34) : group, r = q.dia / 2, [r0, r1, r2] = RUBBER[q.shape].map((v) => v * r), hard = new T.Color().setHSL(0.13 - 0.13 * Math.min(1, Math.max(0, (q.duro - 74) / 22)), 0.85, 0.5).getHex(), d = kp.map((v) => v * way), step = q.shape === 'eliminator';
        turned(rubber, step ? [[5, 0], [r0, 0.8], [r0, tall * 0.55], [r2, tall * 0.6], [r2, tall - 0.8], [5, tall]] : [[5, 0], [r0 - 0.8, 0], [r0, 1], [r1, tall / 2], [r2, tall - 1], [r2 - 0.8, tall], [5, tall]], along(way * t.gap / 2), d, mat(hard, 30));
        const w = { small_flat: 9.5, large_flat: 13, cup: 12.5, large_cup: 14 }[q.washer], deep = q.washer.includes('cup') ? 4 : 0; turned(plate, [[5, tall], ...(deep ? [[w - 1, tall], [w, tall - deep], [w + 1, tall - deep], [w + 0.4, tall + 1.6]] : [[w, tall], [w, tall + 1.8]]), [5, tall + 1.8]], along(way * t.gap / 2), d, steel);
      }
      // what turns: hanger, axle and wheels, about the line from the cup through the middle of the bushings
      tag = { part: 'trucks', end: e }; const turn = new T.Group(); turn.name = 'truck'; const mid = P(...hub); turn.position.set(mid[0] * MM, mid[1] * MM, 0); group.add(turn); const inner = new T.Group(); inner.position.copy(turn.position).negate(); turn.add(inner);
      trucks.push({ turn, axis: new T.Vector3(dir * k, s, 0), cos: k * dir });
      const A = P(...axle), half = t.hanger / 2, ring = t.gap / 2; turned(inner, [[6, -ring], [15, -ring], [16.5, 0], [15, ring], [6, ring]], mid, kp, metal); rod(inner, P(cup[0] - 7 * k, cup[1] + 7 * s), mid, 5, 9, metal);
      for (const z of [-1, 1]) { rod(inner, [A[0], A[1], 0], [A[0], A[1], z * half], 10.5, 8, metal); rod(inner, mid, [A[0], A[1], z * half * 0.5], 10, 7, metal); rod(inner, P(...cup), [A[0], A[1], z * half * 0.3], 7, 7, metal); }
      const w = b.wheels, R = w.dia / 2, lip = Math.min(LIP[w.lip], R * 0.3), wide = w.patch + 1.4 * lip, zc = (m.trackWidth * 1000) / 2, core = Math.min(15, R * 0.55), end = zc + wide / 2; rod(inner, [A[0], A[1], -end - 5], [A[0], A[1], end + 5], 4, 4, steel);
      tag = { part: 'wheels', end: e }; for (const z of [-1, 1]) {
        const see = (m) => { const c = kept(`${e}${z} ${m.uuid}`, () => m.clone()); (veil[`${e}${z}`] ||= []).push(c); return c; };
        const o = [A[0], A[1], z * zc], h = wide / 2, bar = (r) => [[core, -r], [R * 0.72, -h + 1], [R - lip, -h], [R - lip * 0.3, -h + lip * 0.4], [R, -h + lip], [R, h - lip], [R - lip * 0.3, h - lip * 0.4], [R - lip, h], [R * 0.72, h - 1], [core, r]];
        turned(inner, bar(h - 5), o, [0, 0, z], see(mat(c.wheels, 30)), 40); rod(inner, [A[0], A[1], z * (zc - h + 5)], [A[0], A[1], z * (zc + h - 5)], core, core, see(mat(CORE)), 24); rod(inner, [A[0], A[1], z * (zc + h - 5)], [A[0], A[1], z * (zc + h - 4)], core * 0.72, core * 0.72, see(steel), 24); rod(inner, [A[0], A[1], z * (zc + h - 4)], [A[0], A[1], z * (zc + h + 3)], 6.5, 6.5, steel, 6);
      }
    }
  }
  /* what a measure is drawn along: lines through points in mm of the deck's own frame, and where its number goes. Null for what has no place to point at. */
  function lines(key, end, side) {
    const { L, W, b, bolt, hw } = whole, G = geo[end], { P, hub, along, kp, axle, cup, a, s, k, pad, t, tall, dir, x0, zc, R } = G, y = 14, holes = (e) => (e === 'front' ? b.holesF : b.holesR) * HOLE;
    const one = (p, q, more = []) => ({ lines: [[p, q], ...more], at: p.map((v, i) => (v + q[i]) / 2) }), foot = [axle[0] - t.rake * s, axle[1] - t.rake * k], line = [P(cup[0] - 22 * k, cup[1] + 22 * s), P(hub[0] + 40 * k, hub[1] - 40 * s)];
    if (side) { const q = t[side], way = side === 'rs' ? 1 : -1, n = way * (t.gap / 2 + tall * 0.5) + (way > 0 ? 20 * (loose[end] || 0) : 0), c = along(n), r = q.dia / 2, u = [dir * k * r, s * r, 0]; return key === 'dia' ? one(c.map((v, i) => v - u[i]), c.map((v, i) => v + u[i])) : { lines: [], at: c.map((v, i) => v + 1.25 * u[i]) }; }
    switch (key) {
      case 'length': return one([-L, y, W + 18], [L, y, W + 18]);
      case 'width': return one([0, y, -W], [0, y, W]);
      case 'wb': return one([-bolt('rear') + holes('rear'), y, 0], [bolt('front') - holes('front'), y, 0]);
      case 'axles': return one([-1000 * hw.lr, y, 0], [1000 * hw.lf, y, 0], ['front', 'rear'].map((e) => { const g = geo[e], x = g.dir * 1000 * (e === 'front' ? hw.lf : hw.lr); return [[x, y, 0], g.P(...g.axle)]; }));
      case 'holesF': case 'holesR': return holes(end) ? one([x0 - dir * holes(end), y, 0], [x0, y, 0]) : { lines: [], at: [x0 + dir * 27, y, 0] };
      case 'riser': return pad ? one(P(74, 0), P(74, pad)) : { lines: [], at: P(74, 4) };
      case 'angle': { const n = 46, arc = Array.from({ length: 13 }, (_, i) => P(cup[0] + n * Math.cos((a * i) / 12), cup[1] - n * Math.sin((a * i) / 12))); return { lines: [[P(...cup), P(cup[0] + 62, cup[1])], arc], dashes: [line], at: arc[6] }; }
      case 'height': return one(P(axle[0], pad), P(...axle));
      case 'rake': return { ...one(P(...foot), P(...axle)), dashes: [line] };
      case 'offset': return { ...one(P(...hub), P(...foot)), dashes: [line] };
      case 'kpb': return one(P(26, pad + t.bpa), P(...hub));
      case 'bpa': return one(P(26, pad), P(26, pad + t.bpa));
      case 'gap': return one(along(-t.gap / 2), along(t.gap / 2));
      case 'tall': return one(along(-t.gap / 2 - tall), along(-t.gap / 2));
      case 'hanger': return one(P(axle[0], axle[1] + 16, -t.hanger / 2), P(axle[0], axle[1] + 16, t.hanger / 2));
      case 'wheel': return one(P(axle[0], axle[1] - R, zc + b.wheels.patch / 2 + 6), P(axle[0], axle[1] + R, zc + b.wheels.patch / 2 + 6));
      case 'patch': return one(P(axle[0], axle[1] + R + 4, zc - b.wheels.patch / 2), P(axle[0], axle[1] + R + 4, zc + b.wheels.patch / 2));
      default: return null;
    }
  }
  return {
    group,
    measure(key, end = 'front', side = null) { const m = whole && geo[end] ? lines(key, end, side) : null; return m && { lines: m.lines.map((l) => l.map(V)), dashes: (m.dashes || []).map((l) => l.map(V)), at: V(m.at) }; },
    apart(end, x) { loose = { [end]: x }; for (const o of off) o.g.position.copy(o.way).multiplyScalar(o.e === end ? o.far * x : 0); },
    ghost(end, z, x) { for (const k in veil) { const o = k === `${end}${z}` ? 1 - 0.86 * x : 1; for (const m of veil[k]) if (m.opacity !== o) { if (m.transparent !== o < 1) { m.transparent = o < 1; m.depthWrite = o === 1; m.needsUpdate = true; } m.opacity = o; } } },
    hit(ray) { const h = ray.intersectObject(group, true).find((q) => q.object.userData.part && q.object.material.opacity > 0.5); return h ? h.object.userData : null; },
    set(build, c) { const k = JSON.stringify([build, c]); if (k === key) return false; key = k; make(build, c); return true; },
    end: (e) => ends[e] || 0,
    /// The wheels stay level while the deck goes over by phi: each hanger turns about its own line until its axle is level again, and that is what steers it (tan steer = sin lean x tan angle).
    lean(phi) { group.rotation.x = phi; for (const t of trucks) t.turn.quaternion.setFromAxisAngle(t.axis, -Math.atan(Math.tan(phi) / t.cos)); },
    dispose() { drop(); for (const m of paints.values()) m.dispose(); paints.clear(); },
  };
}
