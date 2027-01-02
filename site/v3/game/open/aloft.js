/* The map of a level: from the street up over its road, fly around as over San Francisco, and down again anywhere. It is the level itself, drawn by the same scene, camera and renderer; only the camera moves.
   Shared with San Francisco: the way up and down (../../city/arrive.js), the camera's handling (../../play/camera.js), bar, pins and cards (../../city/guide.js), what moves (../../city/above.js) and the way out to the
   Overworld (../../city/outward.js). This file joins them for a level. ../app.js loads it when it is first wanted.
     const map = createAloft({...}); map.up({ x, z, h }): the camera leaves the street, map.arrive(view, run): one comes to it from the Overworld; every frame: map.frame(now, dt); map.close() at any time.
   go = { city() -> the running city, name(q), words(q) of a place, top(q) -> the run that begins there or null, places(), dress(body) as your skater looks, standing(x, z, r), tune(chase), crew(), offer(), approach(),
     start(route), leave() to the Overworld, draw(focus, dt, t, k): the picture, k = how much of the street's haze is left,
     frame: what mapframe.js needs beside the runs { name, now(), weather(), rows(), choose(kind, id) }, or null: only the bar and World, as before }. */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { mapCamera } from '../../play/camera.js';
import { createLanding, poseOf, DROP, REARM } from '../../city/arrive.js';
import { createAbove, onTap, reachAt } from '../../city/above.js';
import { createGuide, groundUnder, unmoved } from '../../city/guide.js';
import { onOutward } from '../../city/outward.js';
import { spotRoute } from '../../city/levels.js';
import { createFlyover, FLY, smooth as swing } from '../../city/flyover.js';
import { createMapFrame, runsOf } from './mapframe.js';
import { choices } from '../world/runs.js';
import { ICON_WORLD } from '../../icons.js';
import { shortName } from '../world/activities.js';
import { createRoadLines } from '../render/lead.js';
import { VIEW_EX } from '../render/scale.js';
import { layWay } from './lead.js';
import { away } from '../core/units.js';
import { padNav, orbitPad } from '../../ui/padnav.js';

const UP = 620, BACK = 420;          // the first time up: this far above and behind the skater (m), as in San Francisco
const MARGIN = 700;                  // how far beside the roads one may look (m)
const DETAIL = 1500, STILL = 95;     // camera lower than this over the ground: the fine ground and the streets follow (m); far up and still, a picture is drawn this often (ms)
const STAND = 160;                   // parked cars and waiting people are drawn this near to what one looks at (m)
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const SLANT = .85;                   // how steeply one looks down on a run that was picked (radians)

/** Where the camera stands to have a run in the picture: { p, t }. The run lies up and down a tall picture and across a wide one, its top at the far or the left end. wide: width of the picture by its height, fov in degrees. */
export function viewOfRun(route, wide, fov, heightAt) {
  const { px, pz } = route, n = px.length, tall = wide < 1, a = [px[0], pz[0]], b = [px[n - 1], pz[n - 1]], d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; let ux = (b[0] - a[0]) / d, uz = (b[1] - a[1]) / d; if (!tall) [ux, uz] = [-uz, ux]; // from the middle of the run towards the camera
  let l0 = Infinity, l1 = -Infinity, w0 = Infinity, w1 = -Infinity; for (let i = 0; i < n; i++) { const l = px[i] * ux + pz[i] * uz, w = -px[i] * uz + pz[i] * ux; l0 = Math.min(l0, l); l1 = Math.max(l1, l); w0 = Math.min(w0, w); w1 = Math.max(w1, w); }
  const l = (l0 + l1) / 2, w = (w0 + w1) / 2, x = l * ux - w * uz, z = l * uz + w * ux, half = Math.max((l1 - l0) / 2 * Math.sin(SLANT) / .62, (w1 - w0) / 2 / wide / .8, 120), far = half / Math.tan(fov * Math.PI / 360) + (l1 - l0) / 2 * Math.cos(SLANT), y = heightAt(x, z);
  return { p: [x + ux * Math.cos(SLANT) * far, y + Math.sin(SLANT) * far, z + uz * Math.cos(SLANT) * far], t: [x, y, z] };
}

/** Where one may look and how far away: the box round all roads, kept inside the level's own ground. */
export function landOf(roads, box) {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity; for (const r of roads) for (let i = 0; i < r.px.length; i++) { x0 = Math.min(x0, r.px[i]); x1 = Math.max(x1, r.px[i]); z0 = Math.min(z0, r.pz[i]); z1 = Math.max(z1, r.pz[i]); }
  const far = Math.min(7500, Math.max(3000, 1.55 * Math.max(x1 - x0, z1 - z0)));
  return { inside: { x0: Math.max(box.x0, x0 - MARGIN), z0: Math.max(box.z0, z0 - MARGIN), x1: Math.min(box.x1, x1 + MARGIN), z1: Math.min(box.z1, z1 + MARGIN) }, far };
}
export { unmoved };
/** A line over the land, where no street is built, as layWay() makes one on the streets. points: [[x, z], ..] */
export function overLand(points, heightAt, step = 8) {
  const raw = []; for (let i = 1; i < points.length; i++) { const [x0, z0] = points[i - 1], dx = points[i][0] - x0, dz = points[i][1] - z0, L = Math.hypot(dx, dz), k = Math.max(1, Math.round(L / step)); if (L < .01) continue; for (let j = raw.length ? 1 : 0; j <= k; j++) raw.push([x0 + dx * j / k, z0 + dz * j / k, dx / L, dz / L]); }
  const n = raw.length, s = new Float64Array(n); for (let i = 1; i < n; i++) s[i] = s[i - 1] + Math.hypot(raw[i][0] - raw[i - 1][0], raw[i][1] - raw[i - 1][1]); const col = (f) => Float64Array.from(raw, f);
  return { n, length: n ? s[n - 1] : 0, x: col((p) => p[0]), y: col((p) => heightAt(p[0], p[1]) / VIEW_EX + 1), z: col((p) => p[1]), tx: col((p) => p[2]), tz: col((p) => p[3]), s, half: new Float64Array(n).fill(4), turns: [] };
}
/** How much of the street's haze is left at a height over the ground (m): from high up it would hide the land. */
export const hazeAt = (h) => 1 - 0.8 * smooth(200, 2600, h);
/** A place on the level's roads in words. */
export function whereabouts(roads, x, z) {
  let best = null, d = Infinity, s = 0; const o = {}; for (const r of roads) { r.project(x, z, 0, r.length, o); if (o.d < d) { best = r; d = o.d; s = o.s; } }
  if (!best) return { road: null, d, s, words: '' };
  const name = shortName(best.name), m = Math.round(s / 100) * 100; return { road: best, d, s, words: d > 40 ? 'On a side road' : m < 100 ? `Top of ${name}` : `${name}, ${away(m)} from the top` };
}

export function createAloft({ canvas, camera, scene, renderer, world, routes, box, entities, groundAt, trips, createChaseCamera, go }) {
  const roads = routes.filter((r) => !r.of), { inside, far } = landOf(roads, box), heightAt = (x, z) => groundAt(x, z) * VIEW_EX, near0 = camera.near, V = () => new THREE.Vector3();
  const facing = camera.quaternion.clone(), controls = new OrbitControls(camera, canvas); camera.quaternion.copy(facing); // it turns the camera as it is made
  const look = mapCamera({ controls, ground: heightAt, clear: 12, far, inside }); controls.enabled = false; canvas.style.touchAction = 'none';
  const lines = createRoadLines({ THREE, scene, camera, pixels: () => innerHeight, ways: roads.map((r) => ({ way: layWay(world, r.px.map((x, i) => [x, r.pz[i]]), 0), color: r.color })) });
  const landing = createLanding({ THREE, create: createChaseCamera, groundAt, roofAt: world.roofAt ? (x, z) => world.roofAt(x, z) * VIEW_EX : undefined, tune: go.tune });
  const people = Object.assign(Object.create(entities), { dispose() {} }), covered = { covered: true, air: 0 }, focus = { x: 0, y: 0, z: 0 }, was = { p: V(), q: new THREE.Quaternion() };
  const runs = go.frame ? runsOf(routes, choices, shortName) : []; let sel = -1, crowd = true, fly = null, led = null;
  let state = 'off', city = null, above = null, guide = null, trip = null, armed = false, me = null, body = null, home = null, tool = null, told = 0, drawn = 0, undo = [], first = null; // first: the run chosen on the Overworld, { route, name, at }, until one picks another or moves the map

  // @sec: what one reads and taps
  const spotNear = (x, z) => { // the street below, or the nearest place of a road where there is none
    const r = world.nearestRoad(x, z, 400); if (r) return spotRoute(world, x, z); const w = whereabouts(roads, x, z), q = w.road && w.road.at(w.s, {}); return q ? spotRoute(world, q.x, q.z) : null;
  };
  const dropIn = () => { const t = controls.target, route = spotNear(t.x, t.z); if (route) down(route); };
  const back = () => { const route = me && spotRoute(world, me.x, me.z, me.h); if (route) down(route); else dropIn(); };
  const middle = () => ({ x: controls.target.x, z: controls.target.z, d: camera.position.distanceTo(controls.target) });
  const chosen = () => { if (first && !led && !fly && !unmoved(first.at, middle())) first = null; /* while the Overworld holds the camera, or on a flight, nobody has moved it */ return first && { index: -1, name: first.name, route: first.route }; };
  const from = (r) => `${r.of || r.id}|${r.from?.id || 'top'}`, runAt = (q) => { const r = go.top(q); return r ? runs.findIndex((o) => from(o.route) === from(r)) : -1; }; // the run of the list that begins at a place
  const level = {
    name: go.name, words: go.words, picked: () => (sel < 0 ? chosen() : { index: sel, name: runs[sel].name, route: runs[sel].route }), word: (q) => (q[0].kind === 'up' ? 'Cars' : go.name(q)), last: () => me, back,
    land: (q) => { const run = go.top(q), route = run || spotRoute(world, q[0].x, q[0].z); if (route) down(route); },
    at(x, z) { const route = spotNear(x, z); return { route, words: route ? whereabouts(roads, route.start.x, route.start.z).words : '' }; },
    pick(q) { const i = runAt(q); if (i < 0) return false; first = null; sel = i === sel ? -1 : i; stopFly(); frame1?.pick(sel, false); return true; }, unpick() { first = null; if (sel >= 0) { sel = -1; stopFly(); frame1?.pick(-1, false); } },
    starts: (run, q) => q[0].kind === 'hill' && from(run.route) === from(q[0].route),
  };
  const host = { THREE, camera, controls, heightAt, selected: () => sel, select() {}, invalidate() {} };
  const out = document.createElement('button'); out.type = 'button'; out.className = 'cl-out'; out.innerHTML = `${ICON_WORLD}<span>World</span>`; out.setAttribute('aria-label', 'Zoom out to the Overworld: roads in other places'); out.onclick = () => go.leave(); out.hidden = true;
  const wide = () => innerWidth / innerHeight, whole = () => viewOfRun(roads.reduce((a, b) => (b.length > a.length ? b : a)), wide(), fov(), heightAt);
  const frame1 = go.frame ? createMapFrame({ name: go.frame.name, runs, go: { ...go.frame, world: () => go.leave(), fly: (on) => (on ? startFly() : endFly()),
    pick(i) { sel = i; first = null; stopFly(); const v = i < 0 ? whole() : viewOfRun(runs[i].route, wide(), fov(), heightAt); look.fly(v.p, v.t, 1600); guide?.choose(null); }, skaters(v) { if (v !== undefined) crowd = v; return crowd; } } }) : null;
  function open() {
    city = go.city(); document.body.classList.add('cl-level'); if (!frame1) document.body.append(out);
    above = createAbove({ THREE, scene, entities: people, city, heightAt, covered, pixelRatio: () => renderer.getPixelRatio() });
    guide ||= createGuide({ host, world, levels: roads.map((r, index) => ({ id: r.id, index, name: shortName(r.name), zone: '', color: r.color, route: r })), places: go.places(), above, conditions: () => '', land: (route) => down(route), dropIn, play() {}, modes: [], goal: () => '', crew: go.crew, visit, offer: go.offer, level });
    undo = [onTap(canvas, () => state === 'above' && !fly, (x, y) => { if (tool) { tool.tap(x, y); return; } const o = above.pick(x, y, innerWidth, innerHeight, camera, reachAt(camera.position.distanceTo(controls.target))); if (o) guide.thing({ ...o }); else guide.tap(x, y); }),
      onOutward(canvas, () => state === 'above' && !tool && camera.position.distanceTo(controls.target) >= controls.maxDistance * .985, () => { if (state === 'above' && !led) go.leave(); }, () => !!go.soon)];
    const key = (e) => { if (e.code !== 'Escape' || state !== 'above' || tool) return; e.preventDefault(); if (frame1?.open) frame1.shut(); else if (fly) endFly(); else if (me) back(); }; addEventListener('keydown', key); undo.push(() => removeEventListener('keydown', key));
    /* with a controller: the stick moves the map, the buttons stand around it, and a list or the View panel has it to itself */
    const nav = padNav(window), $ = (q) => document.querySelector(q), press = (q) => { const e = $(q); if (e?.getClientRects().length) e.click(); }, here = () => state === 'above' && !led && !tool;
    undo.push(nav.layer({ el: () => document.body, open: here, z: 10, ordered: true, zones: ['.lv-top', '.cl-pins', '.lv-rail', '.cl-bar', '.lv-dock'], not: '.lv-list, .lv-set, .cl-card, .df-menu, .df-ward', first: '.cl-drop', lift: 6, room: () => innerWidth - $('.lv-dock').getBoundingClientRect().right - 24, again: () => $('.cl-drop'),
      map: orbitPad({ camera, controls, canvas, what: 'Choose', may: () => !fly, pick: (x, y) => guide.point(x, y) }), back: () => { if (fly) endFly(); else if (me) back(); else go.leave(); }, menu: () => press('.lv-rail [data-a="map"]'),
      keys: { X: [() => $('.cl-drop span')?.textContent || 'Start skating', () => press('.cl-drop'), () => !!$('.cl-drop')?.getClientRects().length], Y: ['Runs', () => press('.lv-run'), () => runs.length > 1] } }));
    undo.push(nav.layer({ el: () => (here() ? $('.lv-list:not([hidden]), .lv-set:not([hidden])') : null), z: 15, back: () => frame1?.shut(), zones: ['.lv-seg'], not: '.lv-grab' }));
    undo.push(nav.layer({ el: () => (here() ? $('.cl-card:not([hidden])') : null), z: 16, back: () => press('.cl-card [data-x]'), zones: ['.cl-head', '.cl-acts'], first: '.cl-acts button' }));
  }
  const show = (on) => { on &&= !tool; frame1?.show(on); guide.show(on); out.hidden = !on; if (on) guide.update(camera.position.distanceTo(controls.target)); };

  // @sec: flying down a run, as over San Francisco (../../app.js)
  function startFly() {
    const r = (runs[sel] || runs[0]).route, o = {}; r.air ||= createFlyover({ at: (m, q) => { r.at(Math.min(r.length, Math.max(0, m)), o); q.x = o.x; q.z = o.z; }, len: r.length, ground: heightAt, roof: world.roofAt ? (x, z) => world.roofAt(x, z) * VIEW_EX : undefined });
    look.here(); controls.enabled = false; guide.close(); document.body.classList.add('lv-flying'); fly = { r, u: 0, in: 0, p: camera.position.clone(), t: controls.target.clone(), s: 0, v: 0, sec: 0, crew: [], o: {} };
  }
  function stopFly() { if (!fly) return; fly = null; look.here(); controls.enabled = state === 'above'; document.body.classList.remove('lv-flying'); frame1?.landed(); }
  /// Up again to where the map can be read, over the same spot.
  function endFly() { if (!fly) return; stopFly(); const t = controls.target, d = camera.position.clone().sub(t).setY(0).setLength(430), y = heightAt(t.x, t.z); look.fly([t.x + d.x, y + 420, t.z + d.z], [t.x, y, t.z], 1500); }
  function flyStep(dt) {
    const f = fly, a = f.r.air; if (f.in < 1) f.in = Math.min(1, f.in + dt / FLY.entry); else f.u = Math.min(1, f.u + dt / a.secs); if (f.u >= 1) { endFly(); return; }
    const s = (.6 * f.u + .4 * f.u * f.u * (3 - 2 * f.u)) * f.r.length, q = a.pose(s, f.o), e = swing(0, 1, f.in), k = swing(0, .85, f.in); camera.position.set(q.x, q.y, q.z).lerpVectors(f.p, camera.position, e); controls.target.set(q.lx, q.ly, q.lz).lerpVectors(f.t, controls.target, k); camera.lookAt(controls.target);
    f.v = dt ? Math.max(0, (s - f.s) / dt) : f.v; f.s = s; f.sec += dt; a.crew(s, f.v, f.sec, f.crew); for (const c of f.crew) c.y = groundAt(c.x, c.z);
  }

  // @sec: up and down
  const fov = () => (innerWidth < innerHeight ? 62 : 50); // as San Francisco's map
  /// From the street, where the camera stands now. at = { x, z, h }: your skater.
  function up(at, then = null) {
    me = { x: at.x, z: at.z, h: at.h }; sel = -1; first = null; frame1?.pick(-1, false); open(); state = 'leaving'; show(false); armed = false;
    const t = new THREE.Vector3(at.x, heightAt(at.x, at.z), at.z), from = home || new THREE.Vector3(-Math.cos(at.h) * BACK, UP, -Math.sin(at.h) * BACK), pos = t.clone().add(from); pos.y = Math.max(pos.y, heightAt(pos.x, pos.z) + 60);
    const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(pos, t, new THREE.Vector3(0, 1, 0))); body = { ...at, y: groundAt(at.x, at.z) };
    trip = trips.trip({ p: pos, q, fov: fov() }, poseOf(camera), false); trip.done = () => { state = 'above'; body = null; controls.target.copy(t); look.here(); controls.enabled = true; if (then) then(); else { show(true); guide.came(); } };
  }
  /// The map without having been on the street: one comes from the Overworld. view = { p, t }: where the camera stands and what it looks at there; without it all of the level's road; run: where Start skating leads until one picks another or moves the map. -> the view it is in then, as the Overworld needs it.
  function arrive(view = null, run = null) {
    me = null; sel = -1; first = null; frame1?.pick(-1, false); open(); guide.choose(null); state = 'above'; armed = false; body = trip = null; camera.fov = fov(); camera.clearViewOffset(); camera.updateProjectionMatrix();
    const v = view || whole(); camera.position.set(...v.p); controls.target.set(...v.t); look.here(); controls.enabled = true; camera.lookAt(controls.target); look.frame(performance.now());
    if (run) first = { route: run, name: whereabouts(roads, run.start.x, run.start.z).words, at: middle() }; show(true); return seen();
  }
  const seen = () => ({ p: camera.position.toArray(), q: camera.quaternion.toArray(), fov: camera.fov, t: (led?.t || controls.target).toArray() });
  /// Somebody else holds the camera, as the Overworld on the way here: f(camera) on every picture; null: it goes on from its own place.
  function lead(f) {
    if (f && !led) { led = { f, was: { p: camera.position.clone(), t: controls.target.clone() } }; controls.enabled = false; frame1?.show(false); guide?.show(false); } else if (f) led.f = f;
    else if (led) { const w = led.was; led = null; camera.position.copy(w.p); controls.target.copy(w.t); camera.fov = fov(); camera.clearViewOffset(); camera.lookAt(w.t); camera.updateProjectionMatrix(); look.here(); if (state === 'above') { controls.enabled = true; show(true); } }
  }
  /// The level tool has the map: its own pins and lines in place of the runs, and nothing leads off the map (manage.js). -> { set(..), look(points) }
  async function manage() {
    const { createManage } = await import('./manage.js'); if (state !== 'above') throw new Error('the map is not open'); show(false); lines.show(0); const at = new THREE.Vector3();
    const drawLines = (list) => { const sets = [true, false].map((loose) => createRoadLines({ THREE, scene, camera, pixels: () => innerHeight, ways: list.filter((l) => !!l.loose === loose && l.points.length > 1).map((l) => ({ way: loose ? overLand(l.points, heightAt) : layWay(world, l.points, 0), color: l.color })) })); return { show() { sets[0].show(.75); sets[1].show(1); }, dispose() { for (const s of sets) s.dispose(); } }; };
    tool = createManage({ camera, controls, heightAt, drawLines, V: THREE.Vector3, under: (x, y) => groundUnder(camera, heightAt, x, y, at), nearest: (x, z, reach) => world.nearestRoad(x, z, reach) });
    return { set: tool.set, look(pts) { const v = viewOfRun({ px: pts.map((p) => p[0]), pz: pts.map((p) => p[1]) }, wide(), fov(), heightAt); look.fly(v.p, v.t, 1200); } };
  }
  /// On the way out to the Overworld, which gets ready meanwhile: the camera draws back slowly, and the buttons are gone.
  function away() { const t = controls.target.clone(), d = camera.position.clone().sub(t); let k = 1, was1 = 0; stopFly(); lead((c) => { const now = performance.now(), dt = was1 ? Math.min(60, now - was1) : 0; was1 = now; k += k * dt * 6e-5 * Math.min(1, (k - 1) * 40 + .1); c.position.copy(t).addScaledVector(d, k); c.lookAt(t); }); led.t = t; }
  /// Down to the start of a route. then(): once the player stands there.
  function down(route, then = null) {
    if (state !== 'above' || led) return; stopFly(); state = 'going'; controls.enabled = false; look.here(); show(false);
    home = camera.position.clone().sub(controls.target); if (home.length() < REARM) home.setLength(700);
    const { x, z, h } = route.start; body = { x, z, h, y: groundAt(x, z), speed: 0, vx: 0, vz: 0, air: 0, kind: 'skater' }; go.dress(body);
    trip = trips.trip(poseOf(camera), landing(body), true); trip.done = () => { close(); trips.settle(); go.start(route); then?.(); };
  }
  /// Down to a friend: a little uphill of where they are now.
  function visit(id) { const c = go.crew(), q = c && c.spot(id), route = q && spotRoute(world, q.x, q.z, q.h); if (route) down(route, () => c.goTo(id)); else guide.message('No sign of them on the street right now.'); }
  /// The map is gone, wherever the camera is.
  function close() {
    if (state === 'off') return; stopFly(); tool?.close(); led = tool = null; state = 'off'; trip = body = null; controls.enabled = false; for (const f of undo) f(); undo = []; show(false); above.setVisible(false); above.dispose(); above = null; lines.show(0);
    out.remove(); document.body.classList.remove('cl-level'); camera.near = near0; camera.updateProjectionMatrix();
  }

  // @sec: frame
  function frame(now, dt) {
    if (state === 'off') return;
    if (led) led.f(camera); else if (state === 'above') { if (fly) flyStep(dt); else look.frame(now); if (camera.fov !== fov()) { camera.fov = fov(); camera.updateProjectionMatrix(); } } else { if (state === 'going') go.approach(); const t = trip; if (t.step(dt)) { t.done(); if (state === 'off') return; } } // landed: the game draws from here
    const free = state === 'above', c = camera.position, h = Math.max(0, c.y - heightAt(c.x, c.z)), t = free ? controls.target : body, dist = free ? c.distanceTo(t) : Math.hypot(c.x - t.x, c.y - heightAt(t.x, t.z), c.z - t.z);
    if (free) {
      if (led || fly || tool) armed = false; else if (dist > REARM && controls.enabled) armed = true; else if (armed && !look.flying && dist < DROP) { dropIn(); return; }
      if (now - told > 400) { told = now; if (!tool) { guide.refresh(); guide.call(); frame1?.tick(); } } if (tool) tool.frame(); else if (!led) guide.update(dist);
      if (dist > 3500 && now - drawn < STILL && was.p.equals(c) && was.q.equals(camera.quaternion)) return; // nothing to see but dots: ten pictures a second do
    }
    const step = Math.min(.25, drawn ? (now - drawn) / 1000 : 0); drawn = now; was.p.copy(c); was.q.copy(camera.quaternion);
    const near = Math.min(8, Math.max(near0, h * .03)); if (Math.abs(near - camera.near) > .02 * near) { camera.near = near; camera.updateProjectionMatrix(); } camera.updateMatrixWorld();
    if (h < DETAIL || !focus.set) { focus.x = t.x; focus.z = t.z; focus.y = heightAt(t.x, t.z); focus.set = true; } // from higher up nobody sees the difference, and nothing is built for where one only passes over
    city.advance(step, t); covered.air = 1 - smooth(18, 260, h);
    above.update(t, dist, step, [...(dist < DETAIL ? go.standing(t.x, t.z, STAND) : []), ...(body ? [body] : []), ...(fly ? fly.crew : [])], crowd); lines.show(tool ? 0 : smooth(45, 260, h));
    go.draw(focus, step, now / 1000, hazeAt(h));
  }
  return { up, arrive, lead, manage, away, seen, down, back, dropIn, close, frame, controls, look, inside, far, get state() { return state; }, get guide() { return guide; }, dispose() { close(); controls.dispose(); lines.dispose(); guide?.dispose(); frame1?.dispose(); } };
}
