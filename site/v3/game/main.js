/* Death Fog game page: starts the game (app.js) in game.html, owns the frame loop, and reads its settings from the address. */
import { createGameApp } from './app.js';
import { takeLink, keepCrew, readCrew } from './net/invite.js';
import { keepWanted } from './net/switch.js';
import { onNewer } from '../fresh.js';
import { openRoad } from '../held.js';
import { GPU, straws } from '../gpu/index.js';
import { dropChip } from '../city/letgo.js';

const Q = new URLSearchParams(location.search), $ = (id) => document.getElementById(id), list = (k) => (Q.get(k) || '').split(',').filter(Boolean), num = (k) => (Q.has(k) ? Number(Q.get(k)) : undefined);
/// On for everyone, off with ?feat=-<slug>.
const on = (slug) => !list('feat').includes(`-${slug}`);
/// What goes along in the address on the way back to the Overworld: beta, and what was switched off.
const overQuery = () => { const q = [Q.get('beta') === '1' && 'beta=1', !(on('sim2') && on('outlook')) && `feat=${['-sim2', '-outlook'].filter((k) => list('feat').includes(k)).join()}`].filter(Boolean).join('&'); return q ? `?${q}` : ''; };
/* This page is a level, or a run that a script asks for. San Francisco is played in the app's own page, and that is where this page's bare address leads; a copy of the game by itself (tools/game/publish/build.mjs, the server one runs at home) has no such page and starts here */
const HOME = `./${Q.get('beta') === '1' ? '?beta=1' : ''}`; const BARE = !['track', 'mode', 'test', 'stub', 'play', 'bench', 'clip'].some((k) => Q.has(k)); if (BARE && !Q.has('online') && /\/game(\.html)?$/.test(location.pathname)) location.replace(HOME);
const isTouch = matchMedia('(pointer: coarse)').matches, testing = Q.get('test') === '1';
const say = (t) => { $('loadmsg').textContent = t; };
function fail(e) { console.error(e); if (HOST) { HOST.failed(true); return; } $('load').hidden = false; $('load').classList.add('bad'); say('The game could not start. Reload to try again.'); $('loaderr').textContent = String((e && e.message) || e); if (Q.get('from') === 'overworld') { const a = document.createElement('a'); a.href = `overworld.html${Q.get('beta') === '1' ? '?beta=1' : ''}`; a.textContent = 'Back to the Overworld'; a.style.cssText = 'color:inherit;padding:12px'; $('load').append(a); } }

/* a friend's link to a level (?crew=<code>, net/invite.js): online, and next to them. Where nothing can be kept the code stays in the address */
const LINK = Q.get('friends') === '1' && Q.get('track') ? takeLink(location.search) : null;
if (LINK) { keepCrew(() => sessionStorage, LINK.code, Date.now()); keepWanted(() => localStorage, true); if (readCrew(() => sessionStorage).code === LINK.code) history.replaceState(history.state, '', LINK.search + location.hash); }

/* a road that the Overworld loaded ahead, or that was played before, opens from the device (held.js) */
const ROAD = Q.get('track') && on('ahead') ? openRoad(Q.get('track')).catch(() => null) : null;
/* opened by the Overworld in a frame, on the way down from the map (../overworld_drop.js) */
const HOST = (() => { try { const h = window.parent !== window && window.parent.__drop; return h && h.frame === window.frameElement ? h : null; } catch { return null; } })(); HOST?.here();
addEventListener('popstate', () => { if (!/\/game(\.html)?$/.test(location.pathname)) location.reload(); }); // reloaded after such a drop: Back only changes the address, and that is the map's
/* One trip from the Overworld to the street and one screen for every place; off with ?feat=-onetrip */
const ONE = on('onetrip') && on('map');
/* The first time a phone opens a level it makes some forty shaders, for five seconds and more, and shows no picture meanwhile. They are made here, beside pictures that nobody sees yet; the time in the game stands still. The next visit has them. The sky's numbers get a moment to arrive, because with a sky all shaders are other ones than without. Where it took long (a first visit), the trees, which come a little later, are waited for as well */
const SKY_MS = 1500, OPEN_MS = 20000, SLOW_MS = 1500;
async function firstPictures(app) {
  const G = app.renderer.gpu, t0 = performance.now(), took = () => performance.now() - t0, fog = app.clouds?.fog, A = G?.opening?.(app.scene, () => !!fog?.waiting && took() < SKY_MS); if (!A) return;
  let slow = false, blur = null; const ready = () => { if (!A.seen || A.left || blur?.left) return false; slow ||= took() > SLOW_MS; return !(slow && app.world.greening); };
  try { for (let done = 0; done < 3 && took() < (A.seen ? OPEN_MS : SKY_MS * 2); done = ready() ? done + 1 : 0) { await new Promise(requestAnimationFrame); app.draw(0); if (A.seen) blur ||= app.early(); } } catch (e) { console.error(e); } finally { G.opening(null); }
}
let RIDES = null; // the ride benchmark (play/bench_ride.js): it brings its own hour and weather, and draws the pictures itself
async function boot() {
  RIDES = Q.get('bench') === 'ride' && Q.get('beta') === '1' && Q.get('track') ? await import('../play/bench_ride.js') : null; if (RIDES) await RIDES.prepare();
  /* a level is opened from the Overworld, and leaving it goes back there: to the very page it came from, or to a new one when there is none */
  const cameFrom = () => { try { const u = new URL(document.referrer); return u.origin === location.origin && /\/overworld(\.html)?$/.test(u.pathname) && history.length > 1; } catch { return false; } };
  const onExit = Q.get('from') === 'overworld' ? () => { if (HOST) HOST.leave(); else if (cameFrom()) history.back(); else location.href = `overworld.html${overQuery()}#${encodeURIComponent(Q.get('track') || '')}`; } : testing ? null : () => { location.href = Q.get('track') ? `overworld.html${overQuery()}#${encodeURIComponent(Q.get('track'))}` : HOME; };
  const app = await createGameApp({
    canvas: $('gl'), root: $('ui'), say, quality: ['low', 'med', 'high'].includes(Q.get('q')) ? Q.get('q') : isTouch ? 'low' : 'med',
    onExit,
    setup: { unseen: () => !!HOST?.waits, road: ROAD, real: list('real'), stub: list('stub'), track: Q.get('track'), aloft: on('map'), oneMap: ONE, outward: ONE && HOST?.soft ? () => HOST.leave() : null, company: on('company'), course: Q.get('beta') === '1' && on('course'), from: Q.get('from'), tidy: Q.get('tidy') === '1', ex: num('ex'), fog: num('fog'), gates: Q.has('gates') ? Q.get('gates') !== '0' : undefined, district: Q.get('district'), cam: Q.get('cam'), seed: num('seed'), density: num('density'), tod: num('tod'), online: Q.has('online') ? Q.get('online') || '1' : null, name: Q.get('name'), events: testing, poses: Q.get('poses') === '1', spots: on('spots'), rewind: on('rewind') && (num('rewind') || true), clipCam: Q.get('clipcam') === '1', slices: Q.get('beta') === '1' && on('slices'), cloth: on('cloth'), storm: Q.get('beta') === '1', night: on('nightsky'), fastCam: on('fastcam'), pads: on('pads'), outlook: on('outlook') && !Q.has('play'), hiDist: on('hidist'), report: Q.get('beta') === '1', newSkater: Q.get('newskater') === '1', sim2: on('sim2'), falls: on('falls'), strangers: on('strangers'), wearIcon: on('wearicon'), preset: Q.get('preset') || undefined, crowds: Q.get('crowds') === '1', parking: Q.get('parking') === '1', friends: Q.get('friends') === '1' && (LINK ? LINK.code : true), travel: on('travel') },
  });
  const S = straws(); let frameErr = 0, loopOn = true, still = false; // still: ready under the map, nobody rides yet
  const loop = (now) => { if (still) { requestAnimationFrame(loop); return; } try { app.frame(now); frameErr = 0; S.good(); } catch (e) { if (frameErr++ < 3) console.error(e); if (S.bad(e)) return; if (frameErr > 60) { fail(e); return; } } if (loopOn) requestAnimationFrame(loop); };
  const high = ONE && Q.get('above') === '1' && !HOST; if (GPU) import('../gpu/lost.js').then((m) => m.watchLost({ canvas: $('gl'), box: $('load'), say, unseen: () => !!HOST?.waits, gone: () => HOST.failed(true) })); app.title();
  if (Q.has('mode')) app.start({ modeId: Q.get('mode'), routeId: Q.get('route') });
  else if (BARE || (Q.get('track') && (Q.has('route') || !testing))) app.start({ modeId: 'roam', routeId: Q.get('route') });
  if (high) { say('Loading the map'); await app.above().catch((e) => console.warn('game:', e.message)); $('load').hidden = true; }

  if (/^\d+$/.test(Q.get('clip') || '')) { // a clip of this road, opened from somewhere else (showClips in app.js)
    const to = new URL(location.href); to.searchParams.delete('clip'); history.replaceState(history.state, '', to); if (app.phase === 'title') app.start({ modeId: 'roam', routeId: Q.get('route') }); app.watch(+Q.get('clip'));
  }

  if (!high) { if (!RIDES && ['title', 'play'].includes(app.phase)) await firstPictures(app); if (!$('load').classList.contains('bad')) $('load').hidden = true; /* else lost.js or fail() says something there */ }

  // @sec: test hook (?test=1): lets tools/game/playtest step the same tick as normal play
  if (testing) {
    let forced = null, auto = true; app.read((input) => forced || input.read());
    window.__game = {
      ready: true, online: app.online, from: app.from, renderer: app.renderer, camera: app.camera, scene: app.scene, clouds: app.clouds, world: app.world, routes: app.routes, events: app.events,
      state: () => (app.phase === 'play' ? 'run' : app.phase), start: app.start, pause: app.pause, resume: app.resume,
      get session() { return app.game && app.game.parts.session; }, get game() { return app.game; }, get body() { return app.body; }, get route() { return app.game && app.game.route; }, get tick() { return app.game ? app.game.tick : 0; },
      get score() { return app.game && app.game.mode.score; }, get app() { return app; }, get status() { return app.game && app.game.mode.status; }, get result() { return app.game && app.game.mode.result; },
      setInput(i) { forced = i; }, stepTicks: app.step, render() { app.draw(1 / 60); },
      autoLoop(v) { if (v && !auto) { auto = true; requestAnimationFrame(loop); } else auto = v; loopOn = v; },
      log: () => app.game && { session: app.game.parts.session, mode: app.choice.modeId, route: app.choice.routeId, runs: Array.from(app.log.rec.runs), hash: app.game.hash() },
    };
  }
  if (RIDES) { loopOn = false; await RIDES.level(app, Q); return; }
  if (onExit) addEventListener('pageshow', (e) => { if (e.persisted && app.phase === 'idle') location.reload(); }); // forward to a level that was left
  if (Q.get('track')) onNewer(() => { if (app.phase === 'idle') location.reload(); else app.newer(() => location.reload()); }); // left open while the site changed: offered in the pause menu, as a ride that could still be saved would be gone
  window.__ready = true; requestAnimationFrame(loop); ROAD?.then((r) => r && setTimeout(() => r.keep(), 4000));
  if (HOST) {
    const ui = $('ui'), cam = app.camera, show = (v) => { ui.style.transition = v ? 'opacity .35s' : ''; ui.style.opacity = v ? '' : '0'; }; show(false); let n = 0; const { near } = cam;
    const wait = () => { if (++n < 6) { requestAnimationFrame(wait); return; } const far = cam.far; HOST.ready({ /** Where its ground lies in the world. */ meta: app.meta, get eye() { const f = app.scene.fog, L = app.scene.userData.gameLight; return { p: cam.position.toArray(), q: cam.quaternion.toArray(), fov: cam.fov, t: app.phase === 'above' ? app.map.seen().t : null, fog: f?.isFogExp2 ? [...f.color.toArray(), f.density] : null, light: L ? { key: L.key.toArray(), dir: L.keyDir.toArray(), sky: L.sky.toArray(), ground: L.ground.toArray(), night: L.night } : null }; }, land() { show(true); app.seen(); }, rest(v) { still = v; }, /** Its frame goes now: the graphics card back at once. */ dark() { still = true; $('gl').given = true; dropChip(app.renderer); }, above: (v) => app.above(v), /** For the level tool (../overworld_ground.js). */ manage: () => app.map.manage(), middle: app.middle, out: () => (ONE ? app.out() : false),
      fly(v) { const put = v && ((c) => { c.position.fromArray(v.p); c.quaternion.fromArray(v.q); c.fov = v.fov; if (v.far) c.far = Math.max(far, v.far); c.setViewOffset(...v.off); c.updateProjectionMatrix(); c.updateMatrixWorld(); }); if (app.phase === 'above') { app.map.lead(put); if (!v) { cam.far = far; app.resize(); } return; } if (!v) { app.fly(null); cam.near = near; cam.clearViewOffset(); app.resize(); return; } app.fly((c) => { c.position.fromArray(v.p); c.quaternion.fromArray(v.q); c.fov = v.fov; c.near = Math.max(near, v.near); c.setViewOffset(...v.off); c.updateProjectionMatrix(); c.updateMatrixWorld(); }); } }); if (ONE && HOST.waits) setTimeout(() => app.readyMap()?.catch(() => {}), 300); }; requestAnimationFrame(wait);
  }
  if (Q.get('ride') && Q.get('beta') === '1' && Q.get('track')) import('../play/ride.js').then((m) => m.show(app, Q)).catch((e) => console.warn('ride unavailable', e));
  if (['clouds', 'world'].includes(Q.get('play')) && Q.get('beta') === '1' && Q.get('track')) import('../play/level.js').then((m) => m.levelGround(app, Q, isTouch, Q.get('play'))).catch((e) => console.warn('playground unavailable', e));
}
boot().catch((e) => { fail(e); if (RIDES) RIDES.failed(e, Q.get('track')); });
