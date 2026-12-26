/* Death Fog game page: starts the game (app.js) in game.html, owns the frame loop, and reads its settings from the address. */
import { createGameApp } from './app.js';

const Q = new URLSearchParams(location.search), $ = (id) => document.getElementById(id), list = (k) => (Q.get(k) || '').split(',').filter(Boolean), num = (k) => (Q.has(k) ? Number(Q.get(k)) : undefined);
const isTouch = matchMedia('(pointer: coarse)').matches, testing = Q.get('test') === '1';
const say = (t) => { $('loadmsg').textContent = t; };
function fail(e) { console.error(e); $('load').hidden = false; $('load').classList.add('bad'); say('The game could not start. Reload to try again.'); $('loaderr').textContent = String((e && e.message) || e); }

async function boot() {
  const app = await createGameApp({
    canvas: $('gl'), root: $('ui'), say, quality: ['low', 'med', 'high'].includes(Q.get('q')) ? Q.get('q') : isTouch ? 'low' : 'med',
    setup: { real: list('real'), stub: list('stub'), district: Q.get('district'), cam: Q.get('cam'), seed: num('seed'), density: num('density'), tod: num('tod'), online: Q.has('online') ? Q.get('online') || '1' : null, name: Q.get('name'), events: testing, classic: Q.get('menu') === 'modes', poses: Q.get('poses') === '1', clipCam: Q.get('clipcam') === '1', newSkater: Q.get('newskater') === '1', crowds: Q.get('crowds') === '1', parking: Q.get('parking') === '1', realSpeed: Q.get('realspeed') === '1', friends: Q.get('friends') === '1' },
  });
  let frameErr = 0, loopOn = true;
  const loop = (now) => { try { app.frame(now); frameErr = 0; } catch (e) { if (frameErr++ < 3) console.error(e); if (frameErr > 60) { fail(e); return; } } if (loopOn) requestAnimationFrame(loop); };
  $('load').hidden = true; app.title();
  if (Q.has('mode')) app.start({ modeId: Q.get('mode'), routeId: Q.get('route') });

  // @sec: test hook (?test=1): lets tools/game/playtest step the same tick as normal play
  if (testing) {
    let forced = null, auto = true; app.read((input) => forced || input.read());
    window.__game = {
      ready: true, online: app.online, from: app.from, renderer: app.renderer, camera: app.camera, scene: app.scene, world: app.world, routes: app.routes, events: app.events,
      state: () => (app.phase === 'play' ? 'run' : app.phase), start: app.start, pause: app.pause, resume: app.resume,
      get session() { return app.game && app.game.parts.session; }, get game() { return app.game; }, get body() { return app.body; }, get route() { return app.game && app.game.route; }, get tick() { return app.game ? app.game.tick : 0; },
      get score() { return app.game && app.game.mode.score; }, get status() { return app.game && app.game.mode.status; }, get result() { return app.game && app.game.mode.result; },
      setInput(i) { forced = i; }, stepTicks: app.step, render() { app.draw(1 / 60); },
      autoLoop(v) { if (v && !auto) { auto = true; requestAnimationFrame(loop); } else auto = v; loopOn = v; },
      log: () => app.game && { session: app.game.parts.session, mode: app.choice.modeId, route: app.choice.routeId, runs: Array.from(app.log.rec.runs), hash: app.game.hash() },
    };
  }
  window.__ready = true; requestAnimationFrame(loop);
}
boot().catch(fail);
