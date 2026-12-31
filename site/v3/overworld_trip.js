/* The one flight between the flat map of the Overworld and the map of a place, with nothing drawn in between: the place's own page (San Francisco, or a level) flies its camera, and the flat map is a sheet over that
   picture which opens on the way down and closes on the way up. High up the camera looks straight down, so a point on the ground lies on the same spot of both pictures while one gives way to the other.
   The map around the place comes first and goes last, because the page of a place ends some way outside it. Only plain numbers; overworld.js draws the sheet, overworld_drop.js and overworld_lift.js bring the pages together. */
import { between, cameraOf, groundOf, metresPerPixel, poseOf, zoomFor } from './overworld_fly.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const CREEP = 0.16; // doublings a second that the picture moves on by while something is waited for, so that it never stands still. ../app.js draws back from the city just as fast
const FLIGHT = 1.5, STEADY = 0.62, RIM = [0.42, 0.8], MIDDLE = [0.52, 0.92]; // the fastest part of a flight, as doublings a second for each doubling of its way over 2.4 s; by which share of the way up it looks straight down; over which share the map comes, around the place and over it

/** go = { meta: the ground of the place (x0, y0, crs) with lat and lon, view() -> { w, h, cx, cy } as for createStage(), sheet({ rim, middle, view }): how solid the flat map is and where it stands }. */
export function createTrip(go) {
  const ground = groundOf(go.meta); let running = null;
  /** Straight down on what the flat map shows as v { lat, lon, zoom }, with the lens of the place. */
  const above = (v, fov) => { const [x, z] = ground.to(v.lat, v.lon), q = ground.to(v.lat + 0.01, v.lon); return { x, y: 0, z, half: metresPerPixel(v.lat, v.zoom) * go.view().h / 2, pitch: Math.PI / 2, yaw: Math.atan2(q[0] - x, z - q[1]), fov }; };
  const flatOf = (p) => { const [lat, lon] = ground.from(p.x, p.z); return { lat, lon, zoom: clamp(zoomFor(lat, p.half * 2 / go.view().h), 2, 17) }; };
  /** k: 0 at the camera of the place, 1 at the flat map. -> the view for the camera of the place. */
  function at(low, high, k) {
    const p = between(low, high, k), q = between(low, high, smoothstep(0, STEADY, k)); p.pitch = q.pitch; p.yaw = q.yaw; const c = cameraOf(p), v = go.view(), m = smoothstep(0.05, STEADY, k), dx = (v.w / 2 - v.cx) * m, dy = (v.h / 2 - v.cy) * m;
    go.sheet({ rim: smoothstep(...RIM, k), middle: smoothstep(...MIDDLE, k), view: flatOf(p) });
    return { p: c.at, q: turnOf(c.at, [p.x, p.y, p.z], c.up), fov: p.fov, near: 0, far: c.far * 1.6 + 40000, off: [v.w, v.h, dx, dy, v.w, v.h] };
  }
  /** From k to the end `to` (0 or 1) of the way. It starts at the speed of the creep, so that it goes on from a map that was moving already. */
  function run(way, k, to, then) {
    const from = k, all = Math.abs(to - k) * way.all; let s = 0, v = CREEP, was = 0; const me = running = { way, k, to }, most = way.all / 2.4 * FLIGHT, show = (at1) => { me.k = at1; const view = at(way.low, way.high, at1); way.fly(at1 > 0 ? view : { ...view, p: way.eye.p, q: way.eye.q }); }; // its lowest picture is exactly the one of the place
    const step = (now) => {
      if (running !== me) return; const dt = was ? Math.min(50, now - was) : 0; was = now; /* after a hitch it goes on from where it was */ const left = all - s, want = Math.min(most, Math.sqrt(Math.max(0, left)) * 1.3 + left * 0.6);
      v = want < v ? Math.max(want, v - 9 * dt / 1000) : v + (want - v) * (1 - Math.exp(-dt / 420)); s = Math.min(all, s + v * dt / 1000); if (all - s < 0.004) s = all; show(s >= all ? to : from + (to - from) * s / all); if (s >= all) { running = null; then(); return; } requestAnimationFrame(step);
    };
    show(k); requestAnimationFrame(step);
  }
  const wayOf = (eye, sky, fly) => { const low = poseOf(eye.p, eye.t, eye.fov), high = above(sky, eye.fov); return { low, high, eye, fly, all: Math.max(1, Math.abs(Math.log2(high.half / low.half))) }; };
  return {
    /** From the camera `eye` { p, q, t, fov } of the place up to the flat view `sky`. fly(view) moves that camera. */
    up(eye, sky, fly, then) { run(wayOf(eye, sky, fly), 0, 1, then); },
    /** From the flat map as one sees it down to that camera. */
    down(eye, sky, fly, then) { run(wayOf(eye, sky, fly), 1, 0, then); },
    /** In the middle of the way: back to where it began, from here. What was to happen at the other end does not. */
    turn(then) { if (running) run(running.way, running.k, 1 - running.to, then); },
    stop() { running = null; }, get on() { return !!running; },
  };
}
/** The turn of a camera at p that looks at t with `up` above, as a quaternion. */
export function turnOf(p, t, up) {
  const norm = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], z = norm(p.map((v, i) => v - t[i])), x = norm(cross(up, z)), y = cross(z, x), tr = x[0] + y[1] + z[2];
  if (tr > 0) { const s = 0.5 / Math.sqrt(tr + 1); return [(y[2] - z[1]) * s, (z[0] - x[2]) * s, (x[1] - y[0]) * s, 0.25 / s]; }
  if (x[0] > y[1] && x[0] > z[2]) { const s = 2 * Math.sqrt(1 + x[0] - y[1] - z[2]); return [0.25 * s, (y[0] + x[1]) / s, (z[0] + x[2]) / s, (y[2] - z[1]) / s]; }
  if (y[1] > z[2]) { const s = 2 * Math.sqrt(1 + y[1] - x[0] - z[2]); return [(y[0] + x[1]) / s, 0.25 * s, (z[1] + y[2]) / s, (z[0] - x[2]) / s]; }
  const s = 2 * Math.sqrt(1 + z[2] - x[0] - y[1]); return [(z[0] + x[2]) / s, (z[1] + y[2]) / s, 0.25 * s, (x[1] - y[0]) / s];
}
