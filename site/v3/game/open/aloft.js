/* The map of a level: from the street up over its road, fly around as over San Francisco, and down again anywhere. It is the level itself, drawn by the same scene, camera and renderer; only the camera moves.
   Shared with San Francisco: the way up and down (../../city/arrive.js), the camera's handling (../../play/camera.js), bar, pins and cards (../../city/guide.js), what moves (../../city/above.js) and the way out to the
   Overworld (../../city/outward.js). This file joins them for a level. ../app.js loads it when it is first wanted.
     const map = createAloft({...}); map.up({ x, z, h }): the camera leaves the street; every frame: map.frame(now, dt); map.close() at any time.
   go = { city() -> the running city, name(q), words(q) of a place, top(q) -> the run that begins there or null, places(), dress(body) as your skater looks, standing(x, z, r), tune(chase), crew(), offer(), approach(),
     start(route), leave() to the Overworld, draw(focus, dt, t, k): the picture, k = how much of the street's haze is left }. */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { mapCamera } from '../../play/camera.js';
import { createLanding, poseOf, DROP, REARM } from '../../city/arrive.js';
import { createAbove, onTap } from '../../city/above.js';
import { createGuide } from '../../city/guide.js';
import { onOutward } from '../../city/outward.js';
import { spotRoute } from '../../city/levels.js';
import { ICON_WORLD } from '../../icons.js';
import { shortName } from '../world/activities.js';
import { createRoadLines } from '../render/lead.js';
import { VIEW_EX } from '../render/scale.js';
import { layWay } from './lead.js';

const UP = 620, BACK = 420;          // the first time up: this far above and behind the skater (m), as in San Francisco
const MARGIN = 700;                  // how far beside the roads one may look (m)
const DETAIL = 1500, STILL = 95;     // camera lower than this over the ground: the fine ground and the streets follow (m); far up and still, a picture is drawn this often (ms)
const STAND = 160;                   // parked cars and waiting people are drawn this near to what one looks at (m)
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Where one may look and how far away: the box round all roads, kept inside the level's own ground. */
export function landOf(roads, box) {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity; for (const r of roads) for (let i = 0; i < r.px.length; i++) { x0 = Math.min(x0, r.px[i]); x1 = Math.max(x1, r.px[i]); z0 = Math.min(z0, r.pz[i]); z1 = Math.max(z1, r.pz[i]); }
  const far = Math.min(7500, Math.max(3000, 1.55 * Math.max(x1 - x0, z1 - z0)));
  return { inside: { x0: Math.max(box.x0, x0 - MARGIN), z0: Math.max(box.z0, z0 - MARGIN), x1: Math.min(box.x1, x1 + MARGIN), z1: Math.min(box.z1, z1 + MARGIN) }, far };
}
/** How much of the street's haze is left at a height over the ground (m): from high up it would hide the land. */
export const hazeAt = (h) => 1 - 0.8 * smooth(200, 2600, h);
/** A place on the level's roads in words. */
export function whereabouts(roads, x, z) {
  let best = null, d = Infinity, s = 0; const o = {}; for (const r of roads) { r.project(x, z, 0, r.length, o); if (o.d < d) { best = r; d = o.d; s = o.s; } }
  if (!best) return { road: null, d, s, words: '' };
  const name = shortName(best.name), m = Math.round(s / 100) * 100; return { road: best, d, s, words: d > 40 ? 'On a side road' : m < 100 ? `Top of ${name}` : `${name}, ${m < 950 ? `${m} m` : `${(m / 1000).toFixed(1)} km`} from the top` };
}

export function createAloft({ canvas, camera, scene, renderer, world, routes, box, entities, groundAt, trips, createChaseCamera, go }) {
  const roads = routes.filter((r) => !r.of), { inside, far } = landOf(roads, box), heightAt = (x, z) => groundAt(x, z) * VIEW_EX, near0 = camera.near, V = () => new THREE.Vector3();
  const facing = camera.quaternion.clone(), controls = new OrbitControls(camera, canvas); camera.quaternion.copy(facing); // it turns the camera as it is made
  const look = mapCamera({ controls, ground: heightAt, clear: 12, far, inside }); controls.enabled = false; canvas.style.touchAction = 'none';
  const lines = createRoadLines({ THREE, scene, camera, pixels: () => innerHeight, ways: roads.map((r) => ({ way: layWay(world, r.px.map((x, i) => [x, r.pz[i]]), 0), color: r.color })) });
  const landing = createLanding({ THREE, create: createChaseCamera, groundAt, roofAt: world.roofAt ? (x, z) => world.roofAt(x, z) * VIEW_EX : undefined, tune: go.tune });
  const people = Object.assign(Object.create(entities), { dispose() {} }), covered = { covered: true, air: 0 }, focus = { x: 0, y: 0, z: 0 }, was = { p: V(), q: new THREE.Quaternion() };
  let state = 'off', city = null, above = null, guide = null, trip = null, armed = false, me = null, body = null, home = null, told = 0, drawn = 0, undo = [];

  // @sec: what one reads and taps
  const spotNear = (x, z) => { // the street below, or the nearest place of a road where there is none
    const r = world.nearestRoad(x, z, 400); if (r) return spotRoute(world, x, z); const w = whereabouts(roads, x, z), q = w.road && w.road.at(w.s, {}); return q ? spotRoute(world, q.x, q.z) : null;
  };
  const dropIn = () => { const t = controls.target, route = spotNear(t.x, t.z); if (route) down(route); };
  const back = () => { const route = me && spotRoute(world, me.x, me.z, me.h); if (route) down(route); else dropIn(); };
  const level = {
    name: go.name, words: go.words, word: (q) => (q[0].kind === 'up' ? 'Cars' : go.name(q)), last: () => me, back,
    land: (q) => { const run = go.top(q), route = run || spotRoute(world, q[0].x, q[0].z); if (route) down(route); },
    here() { const t = controls.target, r = spotNear(t.x, t.z); return r ? whereabouts(roads, r.start.x, r.start.z).words : ''; },
  };
  const host = { THREE, camera, controls, heightAt, spotCards: true, selected: () => -1, select() {}, invalidate() {}, flyTo: (p, t, ms) => look.fly(p.toArray(), t.toArray(), ms) };
  const out = document.createElement('button'); out.type = 'button'; out.className = 'cl-out'; out.innerHTML = `${ICON_WORLD}<span>World</span>`; out.setAttribute('aria-label', 'Zoom out to the Overworld: roads in other places'); out.onclick = () => go.leave(); out.hidden = true;
  function open() {
    city = go.city(); document.body.classList.add('cl-level'); document.body.append(out);
    above = createAbove({ THREE, scene, entities: people, city, heightAt, covered, pixelRatio: () => renderer.getPixelRatio() });
    guide ||= createGuide({ host, world, levels: roads.map((r, index) => ({ id: r.id, index, name: shortName(r.name), zone: '', color: r.color, route: r })), places: go.places(), above, conditions: () => '', land: (route) => down(route), dropIn, play() {}, modes: [], goal: () => '', crew: go.crew, visit, offer: go.offer, level });
    undo = [onTap(canvas, () => state === 'above', (x, y) => { const o = above.pick(x, y, innerWidth, innerHeight, camera); if (o) guide.thing({ ...o }); else guide.close(); }),
      onOutward(canvas, () => state === 'above' && camera.position.distanceTo(controls.target) >= controls.maxDistance * .985, () => { if (state === 'above') go.leave(); })];
    const key = (e) => { if (e.code !== 'Escape' || state !== 'above') return; e.preventDefault(); back(); }; addEventListener('keydown', key); undo.push(() => removeEventListener('keydown', key));
  }
  const show = (on) => { guide.show(on); out.hidden = !on; if (on) guide.update(camera.position.distanceTo(controls.target)); };

  // @sec: up and down
  const fov = () => (innerWidth < innerHeight ? 62 : 50); // as San Francisco's map
  /// From the street, where the camera stands now. at = { x, z, h }: your skater.
  function up(at) {
    me = { x: at.x, z: at.z, h: at.h }; open(); state = 'leaving'; show(false); armed = false;
    const t = new THREE.Vector3(at.x, heightAt(at.x, at.z), at.z), from = home || new THREE.Vector3(-Math.cos(at.h) * BACK, UP, -Math.sin(at.h) * BACK), pos = t.clone().add(from); pos.y = Math.max(pos.y, heightAt(pos.x, pos.z) + 60);
    const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(pos, t, new THREE.Vector3(0, 1, 0))); body = { ...at, y: groundAt(at.x, at.z) };
    trip = trips.trip({ p: pos, q, fov: fov() }, poseOf(camera), false); trip.done = () => { state = 'above'; body = null; controls.target.copy(t); look.here(); controls.enabled = true; show(true); };
  }
  /// Down to the start of a route. then(): once the player stands there.
  function down(route, then = null) {
    if (state !== 'above') return; state = 'going'; controls.enabled = false; look.here(); show(false);
    home = camera.position.clone().sub(controls.target); if (home.length() < REARM) home.setLength(700);
    const { x, z, h } = route.start; body = { x, z, h, y: groundAt(x, z), speed: 0, vx: 0, vz: 0, air: 0, kind: 'skater' }; go.dress(body);
    trip = trips.trip(poseOf(camera), landing(body), true); trip.done = () => { close(); trips.settle(); go.start(route); then?.(); };
  }
  /// Down to a friend: a little uphill of where they are now.
  function visit(id) { const c = go.crew(), q = c && c.spot(id), route = q && spotRoute(world, q.x, q.z, q.h); if (route) down(route, () => c.goTo(id)); else guide.message('No sign of them on the street right now.'); }
  /// The map is gone, wherever the camera is.
  function close() {
    if (state === 'off') return; state = 'off'; trip = body = null; controls.enabled = false; for (const f of undo) f(); undo = []; show(false); above.setVisible(false); above.dispose(); above = null; lines.show(0);
    out.remove(); document.body.classList.remove('cl-level'); camera.near = near0; camera.updateProjectionMatrix();
  }

  // @sec: frame
  function frame(now, dt) {
    if (state === 'off') return;
    if (state === 'above') { look.frame(now); if (camera.fov !== fov()) { camera.fov = fov(); camera.updateProjectionMatrix(); } } else { if (state === 'going') go.approach(); const t = trip; if (t.step(dt)) { t.done(); if (state === 'off') return; } } // landed: the game draws from here
    const free = state === 'above', c = camera.position, h = Math.max(0, c.y - heightAt(c.x, c.z)), t = free ? controls.target : body, dist = free ? c.distanceTo(t) : Math.hypot(c.x - t.x, c.y - heightAt(t.x, t.z), c.z - t.z);
    if (free) {
      if (dist > REARM && controls.enabled) armed = true; else if (armed && !look.flying && dist < DROP) { dropIn(); return; }
      if (now - told > 400) { told = now; guide.refresh(); guide.call(); } guide.update(dist);
      if (dist > 3500 && now - drawn < STILL && was.p.equals(c) && was.q.equals(camera.quaternion)) return; // nothing to see but dots: ten pictures a second do
    }
    const step = Math.min(.25, drawn ? (now - drawn) / 1000 : 0); drawn = now; was.p.copy(c); was.q.copy(camera.quaternion);
    const near = Math.min(8, Math.max(near0, h * .03)); if (Math.abs(near - camera.near) > .02 * near) { camera.near = near; camera.updateProjectionMatrix(); } camera.updateMatrixWorld();
    if (h < DETAIL || !focus.set) { focus.x = t.x; focus.z = t.z; focus.y = heightAt(t.x, t.z); focus.set = true; } // from higher up nobody sees the difference, and nothing is built for where one only passes over
    city.advance(step, t); covered.air = 1 - smooth(18, 260, h);
    above.update(t, dist, step, [...(dist < DETAIL ? go.standing(t.x, t.z, STAND) : []), ...(body ? [body] : [])]); lines.show(smooth(45, 260, h));
    go.draw(focus, step, now / 1000, hazeAt(h));
  }
  return { up, down, back, dropIn, close, frame, controls, look, inside, far, get state() { return state; }, get guide() { return guide; }, dispose() { close(); controls.dispose(); lines.dispose(); guide?.dispose(); } };
}
