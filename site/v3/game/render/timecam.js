/* The view while time stands still (open/rewind.js): the camera swings round to stand ahead of you and look back up the road, as far out as it takes to see half of the way you came, or as much of it as there is to be seen without you getting tiny. It follows you along that way while you choose.
   A finger moves it over the road, two zoom and turn it: from then on it stays where it was put, and only comes along when you would leave the picture. whole() shows all of the way from above, and again is back to you. On the way back in time it comes round behind you.
     view = createTimeCam({ THREE, camera, groundAt, roofAt, trees }), trees() the standing trees or null; begin(way) with points { x, y, z } from the oldest to now, as drawn; every frame update(s, h, dt, home, moving) with home 0 to 1 on the way back, moving: is the choice being moved; then end(), and after the follow cam has placed the camera, back(dt) eases over to it. In drawn space, like camera.js. */
import { drawY } from './scale.js';
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v)), CLEAR = 0.9, OVER = 0.45, IN = 0.75, LOW = 0.1, EYE = 0.95, ease = (k) => k * k * (3 - 2 * k); // metres over the ground; seconds back to the follow cam, and into this view; rad it looks down past him, to keep him clear of the bar; metres of his middle over the road
export const SHARE = 0.55, PRICE = 0.1, OUT = [1.35, 1.6, 1.9, 2.3, 2.8, 3.4, 4], MOST_OUT = OUT[OUT.length - 1]; // how much of the way the first view tries to show; what going twice as far out has to bring, in parts of the way; how far out it may go for that, the nearest first, or he gets too small to see what he does
const STEEP = 0.95, BOX = { x: 0.92, hi: 0.9 }, HIM = { x: 0.7, up: 0.12 }, NEAREST = 0.55, LEADS = [0, 0.22, 0.4], LEANS = [0, 0.25], CELL = 2, SWINGS = [0, 0.5], WOOD = 70, BUSH = 4, OVERLEAF = 6; // rad looking down from far out; the part of the picture that counts as seen, and how much less of it there is for his middle, so that all of him is in it; how far behind you it may look, in parts of its distance, how much steeper, rad, and how far beside you, in halves of the picture's width; m: squares of trees, how far from the way they are looked at, up to what height leaves reach the ground, and how far up it goes to look over them
/** rad off from straight ahead of you; metres away; metres up; the lens in degrees. An upright screen has room above, one on its side has room to the sides. */
export const reachOf = (aspect) => { const k = clamp((aspect - 0.6) / 0.9, 0, 1); return { turn: 0.5 + 0.28 * k, away: 7.4 - 1.2 * k, up: 2.5 - 0.7 * k, fov: 74 - 10 * k }; };

export function createTimeCam({ THREE, camera, groundAt, roofAt = null, trees = () => null }) {
  const V = () => new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), from = V(), fromQ = new THREE.Quaternion(), aim = V(), f = V(), off = V(), way = V(), want = V(), pos = V(), p = V(), probe = new THREE.PerspectiveCamera(), was = { a: 0, r: 0, y: 0 };
  let fov0 = 60, t = 0, left = 0, side = 0, h1 = 0, lift = 0, zoom = 1, near = 1, first = 1, turn = 0.5, most = 8, path = [], lead = 0, lean = 0, swing = 0, swung = 0, aside = 0 /* rad it looks past you to where you came from: in the first view, now, and wanted */, leaves = new Map(), yaw = 0, spin = 0, tilt = 0, held = null, all = false, low = -0.4 /* where the controls begin, from -1 below to 1 */; // held: { x, y, z, yaw } where it was put; spin: what is left of its turn since it was let go, rad
  const roof = (x, z) => (roofAt ? roofAt(x, z) : -Infinity), ground = (x, z) => drawY(groundAt(x, z)), save = () => { from.copy(camera.position); fromQ.copy(camera.quaternion); fov0 = camera.fov; };
  /* how far the camera is at a zoom, and how steeply it looks down: the further out, the more from above */
  const reach = (z, aspect = camera.aspect || 1) => { const r = reachOf(aspect), low = Math.atan2(r.up, r.away); return { d: Math.hypot(r.away, r.up) * z, e: low + (STEEP - low) * ease(clamp(Math.log(z) / Math.log(12), 0, 1)) }; };
  const place = (c, a, d, e, up, out) => out.set(c.x + Math.cos(a) * Math.cos(e) * d, c.y + Math.sin(e) * d + up, c.z + Math.sin(a) * Math.cos(e) * d);
  /* how much higher the camera has to be for a free sight of c from q: 0, or metres. A hill or a house in between counts */
  const blocked = (q, c, n = 10) => { let need = Math.max(0, ground(q.x, q.z) + CLEAR - q.y); for (let i = 2; i <= n; i++) { const k = i / n, x = c.x + (q.x - c.x) * k, z = c.z + (q.z - c.z) * k, y = c.y + (q.y - c.y) * k, top = Math.max(ground(x, z) + 0.4, roof(x, z) + 0.5); if (top > y) need = Math.max(need, (top - y) / k); } return need; };
  /* the trees near the way, as squares of CELL metres: where their leaves begin and end, as drawn */
  const cell = (x, z) => Math.floor(x / CELL) * 1e6 + Math.floor(z / CELL);
  function plant(S) {
    leaves = new Map(); if (!S || !S.n || !S.h || !S.r || !path.length) return; let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (const o of path) { x0 = Math.min(x0, o.x); x1 = Math.max(x1, o.x); z0 = Math.min(z0, o.z); z1 = Math.max(z1, o.z); }
    for (let k = 0; k < S.n; k++) {
      const x = S.x[k], z = S.z[k]; if (x < x0 - WOOD || x > x1 + WOOD || z < z0 - WOOD || z > z1 + WOOD) continue; const r = S.r[k], h = S.h[k], y = groundAt(x, z), lo = h < BUSH ? -Infinity : drawY(y + h * 0.25), top = drawY(y + h);
      for (let u = x - r; u < x + r + CELL; u += CELL) for (let w = z - r; w < z + r + CELL; w += CELL) { if (Math.hypot(u - x, w - z) > r + CELL * 0.4) continue; const c = cell(u, w), o = leaves.get(c); if (!o) leaves.set(c, [lo, top]); else { o[0] = Math.min(o[0], lo); o[1] = Math.max(o[1], top); } }
    }
  }
  /* how much higher it has to be to look over the leaves between q and c: 0, or metres */
  const leafy = (q, c, most = 24) => {
    if (!leaves.size) return 0; let need = 0; const n = Math.min(most, Math.ceil(Math.hypot(q.x - c.x, q.z - c.z) / CELL));
    for (let i = 1; i <= n; i++) { const k = i / n, y = c.y + (q.y - c.y) * k, o = leaves.get(cell(c.x + (q.x - c.x) * k, c.z + (q.z - c.z) * k)); if (o && y > o[0] && y < o[1]) need = Math.max(need, (o[1] - y) / k); }
    return need;
  };
  const inBox = (v) => v.z < 1 && Math.abs(v.x) < BOX.x && v.y > low && v.y < BOX.hi, himIn = (v) => inBox(v) && Math.abs(v.x) < HIM.x && v.y > low + HIM.up;
  const pose = (q, c, sw = 0) => { probe.aspect = camera.aspect || 1; probe.fov = reachOf(probe.aspect).fov; probe.far = 5000; probe.position.copy(q); probe.lookAt(c); probe.rotateOnWorldAxis(UP, sw); probe.rotateX(-LOW); probe.updateProjectionMatrix(); probe.updateMatrixWorld(); };
  /* the part of the way that is in the picture from q, and not behind a hill or a house */
  const seen = (q, c, sight = true, sw = 0) => { pose(q, c, sw); let n = 0; for (const o of path) { p.set(o.x, o.y + EYE, o.z); want.copy(p); if (inBox(p.project(probe)) && !(sight && (blocked(q, want, 6) > 1.5 || leafy(q, want, 16) > 1.5))) n++; } return n / (path.length || 1); };
  const high = (d) => Math.max(16, d * 0.5); // how far up it may be lifted
  const lifted = (q, c, d) => { const a = Math.min(high(d), blocked(q, c)); want.copy(q); want.y += a; const b = leafy(want, c); return a + (b <= OVERLEAF ? b : 0); };
  const ownYaw = (home) => h1 + (turn + (Math.PI - turn) * home) * side;
  function start(h) { // the nearest view that shows enough of the way: the freer side first, or else the one it is on already
    const r = reachOf(camera.aspect || 1), q = V(), c = V(), at = reach(OUT[0]), l = blocked(place(aim, h + r.turn, at.d, at.e, 0, q), aim), m = blocked(place(aim, h - r.turn, at.d, at.e, 0, q), aim), one = Math.abs(l - m) < 0.7 ? Math.sign(wrap(was.a - h)) || 1 : l < m ? 1 : -1; let best = -1; const half = Math.atan(Math.tan(r.fov * Math.PI / 360) * (camera.aspect || 1));
    look: for (const z of OUT) for (const le of LEANS) for (const ld of LEADS) for (const s of [one, -one]) for (const k of [1, 0.65, 0.35]) for (const b of SWINGS) {
      const { d, e } = reach(z), a = h + r.turn * k * s, sw = b ? s * b * half : 0, cost = PRICE * Math.log2(z) + (b ? 0.04 : 0); shift(aim, h, ld * d, c); place(c, a, d, e + le, 0, q); if (seen(q, c, false, sw) < Math.min(SHARE, best + cost)) continue;
      const up = Math.min(high(d), blocked(q, c)); q.y += up; pose(q, c, sw); if (!himIn(p.copy(aim).project(probe))) continue; const over = leafy(q, aim); if (over <= OVERLEAF) q.y += over; const n = seen(q, c, true, sw) * (over > OVERLEAF ? 0.5 : 1);
      if (n - cost > best + 0.01) { best = n - cost; near = z; side = s; turn = r.turn * k; lead = ld; lean = le; swing = sw; } if (n >= SHARE) break look;
    }
    if (!side) side = one; first = near; swung = aside = swing;
  }
  /* the point it looks at, some way behind you */
  const shift = (c, h, d, out) => out.set(c.x - Math.cos(h) * d, c.y, c.z - Math.sin(h) * d);
  /* all of the way, from above: lying across a wide screen with now at the right, like the bar, and up an upright one with now at the bottom */
  function over() {
    const lo = V().set(Infinity, Infinity, Infinity), hi = V().set(-Infinity, -Infinity, -Infinity), c = V(), q = V(); for (const o of path) { p.set(o.x, o.y + EYE, o.z); lo.min(p); hi.max(p); } c.addVectors(lo, hi).multiplyScalar(0.5); const a = path[0], b = path[path.length - 1], h = Math.hypot(b.x - a.x, b.z - a.z) > 1 ? Math.atan2(b.z - a.z, b.x - a.x) : h1, mine = (camera.aspect || 1) > 1 ? h + Math.PI / 2 : h;
    let z = 1; for (; z < 300; z *= 1.08) { const { d, e } = reach(z); place(c, mine, d, Math.min(1.45, e + tilt + lean), 0, q); if (seen(q, c, false) >= 1) break; }
    near = z; most = Math.max(most, z * 1.5); held = { x: c.x, y: c.y, z: c.z, yaw: mine }; all = true; aside = 0;
  }
  const hold = () => { if (!held) held = { x: f.x, y: f.y, z: f.z, yaw }; all = false; return held; };
  const free = () => { if (!held) return; held = null; all = false; aside = swing; off.copy(f).sub(shift(aim, h1, lead * reach(zoom).d, want)); spin = wrap(yaw - ownYaw(0)); };
  /* not off into the country: it stays near the way, and as high as the way is there */
  function near1(o) {
    let best = Infinity, x = 0, y = 0, z = 0; for (let i = 0; i < path.length; i++) { const a = path[i], b = path[Math.min(path.length - 1, i + 1)], u = b.x - a.x, w = b.z - a.z, l = u * u + w * w, k = l > 0 ? clamp(((o.x - a.x) * u + (o.z - a.z) * w) / l, 0, 1) : 0, d = Math.hypot(a.x + u * k - o.x, a.z + w * k - o.z); if (d < best) { best = d; x = a.x + u * k; y = a.y + (b.y - a.y) * k; z = a.z + w * k; } }
    if (best === Infinity) return; const r = 15 + reach(near).d * 0.5; if (best > r) { o.x = x + (o.x - x) * r / best; o.z = z + (o.z - z) * r / best; } o.y = y + EYE;
  }
  return {
    begin(points = []) { save(); path = points; t = left = side = lift = spin = tilt = 0; zoom = near = 1; most = 8; lead = lean = swing = swung = aside = 0; held = null; all = false; off.set(0, 0, 0); plant(trees()); },
    /** How high the controls reach, as a part of the picture, 0 to 1. */
    clear(part) { low = clamp(part * 2 - 0.96, -0.6, 0); },
    /** Nearer or further, by a factor. */
    zoomBy(k) { near = clamp(near * k, NEAREST, most); all = false; }, get zoom() { return near; },
    /** The road moves with the finger: pixels, and how many of them the picture is high. */
    pan(dx, dy, tall) { if (!side) return; const o = hold(), { d, e } = reach(near), m = 2 * d * Math.tan(camera.fov * Math.PI / 360) / (tall || 1), up = dy * m / Math.max(0.35, Math.sin(e + tilt + lean)), x = dx * m, c = Math.cos(o.yaw), s = Math.sin(o.yaw); o.x -= s * x + c * up; o.z += c * x - s * up; near1(o); },
    /** Round the middle of the picture, and steeper: rad. */
    orbit(a, b = 0) { if (!side) return; hold().yaw += a; tilt = clamp(tilt + b, -0.6, 0.6); },
    /** All of the way at once, or back to you. Returns whether it is all of it now. */
    whole() { if (!side) return false; if (held) { free(); near = first; tilt = 0; } else over(); return !!held; },
    /** Was it put somewhere, and no longer follows you? */ get held() { return !!held; }, /** How far off it is, in metres. */ get far() { return reach(zoom).d; },
    /** How much of the way is in the picture now, 0 to 1. */ get share() { return seen(camera.position, f, false, swung); },
    update(s, h, dt, home = 0, moving = false) {
      aim.set(s.x, drawY(s.y, s.air || 0) + EYE, s.z); t += dt; const k = side ? 1 - Math.exp(-dt * 7) : 1; if (home && held) free();
      if (!side) { was.a = Math.atan2(from.z - aim.z, from.x - aim.x); was.r = Math.hypot(from.x - aim.x, from.z - aim.z); was.y = from.y - aim.y; h1 = h; start(h); zoom = near; shift(aim, h1, lead * reach(zoom).d, f); yaw = ownYaw(0); way.set(0, 0, -1).applyQuaternion(fromQ).multiplyScalar(was.r + 3).add(from).sub(aim); }
      else h1 += wrap(h - h1) * (1 - Math.exp(-dt * (home ? 8 : 3)));
      const ez = ease(home), by = Math.sin(Math.PI * ez), pull = 1 - Math.exp(-dt * 9); zoom *= (near ** (1 - ez) / zoom) ** (1 - Math.exp(-dt * (home ? 14 : 9)));
      if (held) { // he would leave the picture: it comes along
        if (moving) { p.copy(aim).project(camera); if (!himIn(p)) { const g = 1 - Math.exp(-dt * 6); held.x += (aim.x - held.x) * g; held.y += (aim.y - held.y) * g; held.z += (aim.z - held.z) * g; all = false; } }
        want.set(held.x, held.y, held.z); f.lerp(want, all ? pull : 1 - Math.exp(-dt * 30)); yaw += wrap(held.yaw - yaw) * (all ? pull : 1 - Math.exp(-dt * 30));
      } else { const q = Math.exp(-dt * 9) * (1 - ez); off.multiplyScalar(q); spin *= q; shift(aim, h1, lead * reach(zoom).d * (1 - ez), f).add(off); yaw = ownYaw(ez) + spin; }
      const r = reach(zoom), e = ease(Math.min(1, t / IN)), d = r.d * (1 - 0.42 * by), rise = clamp(r.e + (tilt + lean) * (1 - ez), 0.12, 1.45); // coming round it stays over the road, out of the bushes
      place(f, yaw, d, rise, 0.7 * by, want); p.copy(want); lift += (lifted(p, held ? f : aim, d) - lift) * k; place(f, yaw, d, rise, 0.7 * by + lift, pos);
      if (e < 1) { const a1 = Math.atan2(pos.z - f.z, pos.x - f.x), r1 = Math.hypot(pos.x - f.x, pos.z - f.z), a = was.a + wrap(a1 - was.a) * e, r2 = was.r + (r1 - was.r) * e; pos.set(f.x + Math.cos(a) * r2, f.y + was.y + (pos.y - f.y - was.y) * e, f.z + Math.sin(a) * r2); } // round you, not through you
      pos.y = Math.max(pos.y, ground(pos.x, pos.z) + CLEAR); camera.position.copy(pos); camera.lookAt(want.copy(f).addScaledVector(way, 1 - e)); swung += (aside - swung) * pull; camera.rotateOnWorldAxis(UP, swung * e * (1 - ez)); camera.rotateX(-LOW * e);
      const fov = reachOf(camera.aspect || 1).fov; camera.fov = fov0 + (fov - fov0) * e; camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    },
    end() { save(); left = OVER; },
    get easing() { return left > 0; },
    back(dt) { if (left <= 0) return; left -= dt; const m = ease(Math.max(0, left / OVER)); camera.position.lerp(from, m); camera.quaternion.slerp(fromQ, m); camera.fov += (fov0 - camera.fov) * m; camera.updateProjectionMatrix(); camera.updateMatrixWorld(); },
  };
}
