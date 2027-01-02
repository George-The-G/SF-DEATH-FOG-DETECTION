/* Watching what you filmed, and your own saved rides: plays a clip (core/clip.js) in the city itself, through the camera in the filmer's hand or on the hood, or one that follows the skater (render/lens.js), and makes a video of the chosen stretch.
     cinema = createCinema({ ... }); cinema.open(clip, back, said); every frame: cinema.frame(dt); back() is called when the player is done.
   paint(focus, dt) draws the city around a spot; canvas is what it ends up on. sharp(ratio) sets how finely it is drawn, 0 for as usual. cams: the player may change how the camera films (clip.cam); without it every clip is locked on, with auto zoom, whatever it has kept. */
import { createFilm, movedBy } from '../core/clip.js';
import { openRide, closeRide } from '../core/reel.js';
import { createLens, camOf, mountOf, rigOf, orbitFrom, hides, blocks } from '../render/lens.js';
import { createFilmRoad } from '../render/marks.js';
import { sliceable } from './slice.js';
import { createClipView, VIDEO_MOST } from '../ui/clip.js';
import { createVideo, sizeFor, FPS } from '../ui/video.js';
import { drawY } from '../render/scale.js';

const TICK = 60, WARM = 24, SEEK = 20, NEAREST = 1.6; // pictures drawn before the first one that counts, while the streets there are built; a bigger step along the clip than SEEK rows is a cut; metres from a camera nobody holds within which somebody would fill the picture

export function createCinema({ cams = false, THREE, camera, entities, groundAt, roofAt = null, canvas, doc, root, paint, sharp = () => {}, store, saveFile, slice = null /* hands over a few seconds of your own ride for the form check page; resolves to what to tell */, dress = null, wear = null, ground = '', meta = null, win = doc.defaultView, make = createVideo, turning = null /* (p, dt): while time runs backwards in the clip, once a picture; p: whoever it is, or null */ }) {
  let old = ''; /* what is said of a video that was made before the camera was moved */ let clip = null, film = null, row = 0, playing = false, back = null, job = null, file = null, was = 0, made = 0; const focus = { x: 0, y: 0, z: 0 }, filming = {}, rig = {}, seen = {};
  const road = createFilmRoad(entities), lens = createLens({ THREE, camera, entities, groundAt, roofAt });
  const view = createClipView({ doc, root, cams, on: {
    slice() { if (job || !slice) return; playing = false; slice(clip, row).then((said) => { if (clip && !job) { file = null; ready(said); } }, (e) => { console.warn('slice:', e); ready('The slice could not be saved.'); }); },
    toggle() { if (job) return; playing = !playing; if (playing && (row >= clip.b - 1 || row < clip.a)) row = clip.a; },
    camera(change) { if (job) return; clip.cam = Object.assign(camOf(clip.cam), change.zoom === 'fixed' ? { mm: Math.round(lens.mm) } : null, change); clip.cam = cam = camOf(clip.cam); view.camera(cam); moved(); if (!playing || change.view || change.from) lens.cut(); }, // a fixed lens starts from the zoom that is on
    seek(to, by = 0) { if (job) return; playing = false; row = Math.max(0, Math.min(clip.n - 1, to === null ? row + by : to)); },
    /* the finger on the picture: from any view the camera is taken in hand where it is, and then goes along with the skater from that side. The video is filmed from there too */
    orbit(a, b) { if (!hand()) return; clip.cam = cam = camOf({ ...cam, turn: cam.turn + a, rise: cam.rise + b }); moved(); }, zoom(f) { if (!hand()) return; clip.cam = cam = camOf({ ...cam, dist: cam.dist * f }); moved(); },
    /* the ride as it was in the end, or with every try and the way back between them (core/reel.js) */
    tries(all) { if (job || !clip.back) return; clip = openRide(closeRide(clip), all); film = createFilm(clip, dress, wear, clip.ground !== ground ? groundAt : null, movedBy(clip, meta)); road.play(clip, film); file = null; mounted = ''; row = was = clip.a; playing = true; lens.cut(); view.show(clip, !!slice && sliceable(clip)); view.camera(cam); ready(); },
    trim(a, b, at) { playing = false; clip.a = a; clip.b = b; row = at; stale(); },
    make: () => { film1().catch((e) => { console.warn('clip video:', e); stopJob('The video could not be made. Try a shorter one.'); }); }, cancel: () => stopJob(''),
    share, save: () => save(), close: () => close(true),
  } });
  const hand = () => { if (job || !cams || !clip) return false; if (cam.view === 'orbit') return true; const o = { ...cam, view: 'orbit' }; clip.cam = cam = camOf({ ...o, ...orbitFrom(camera, film.at(row).it, rigOf(film, row, o, {}).h, cam) }); lens.cut(); view.camera(cam); return true; };
  let dirty = false, cam = camOf(), mount = null, mounted = ''; const stale = () => { if (file) { file = null; view.state('idle'); } dirty = true; }; // the video made earlier is not of this any more
  /* the camera: one may look around after making a video, so that one stays, and another can be made from here */
  const moved = () => { dirty = true; if (!file || old) return; old = 'Made before you moved the camera'; shown(old); };
  const shown = (said, can = true) => view.state('ready', { said, share: can && canShare(), both, again: !!old });
  const fileName = () => `death-fog-${new Date(clip.made).toISOString().slice(0, 16).replace(/[:T]/g, '-')}.mp4`;
  const canShare = () => { try { return !!(file && win.navigator.canShare && win.navigator.canShare({ files: [file] })); } catch { return false; } };

  // @sec: the video
  async function film1() {
    if (job || clip.b - clip.a + 1 > VIDEO_MOST) return; playing = false; const mine = job = { v: null, warm: WARM, at: clip.a, from: clip.a, to: clip.b, busy: true }, size = sizeFor(win.innerWidth, win.innerHeight); file = null; old = ''; view.state('making', { said: 'Making video' });
    const v = await make({ ...size, win }); if (job !== mine) { if (v) v.drop(); return; }
    if (!v) { stopJob('This browser cannot make videos. On an iPhone it takes iOS 16.4 or later.'); return; }
    mine.v = v; mine.busy = false; row = clip.a; lens.cut(); sharp(Math.min(3, Math.max(1, size.width / win.innerWidth, size.height / win.innerHeight)));
  }
  function stopJob(said) { if (job && job.v) job.v.drop(); job = null; sharp(0); if (clip) view.state('idle', { said }); }
  /* one picture of the video; false while the encoder catches up */
  function shoot() {
    const j = job; if (j.busy || !j.v.ready) return false; row = j.at; show(1 / FPS); if (j.warm > 0) { j.warm--; return true; }
    queueMicrotask(() => { // when the page has finished drawing this frame, and before the picture is handed to the screen
      if (job !== j) return;
      try {
        j.v.add(canvas); j.at += TICK / FPS; const k = Math.min(1, (j.at - j.from) / (j.to - j.from + 1)), said = `Making video ${Math.floor(k * 100)}%`; if (said !== j.said) view.state('making', { said: j.said = said });
        if (j.at <= j.to) return; j.busy = true;
        j.v.finish(fileName()).then((f) => { if (job !== j) return; job = null; made++; file = f; sharp(0); row = clip.a; old = ''; shown(`${Math.round(f.size / 104857.6) / 10} MB, no sound`); }, (e) => { console.warn('clip video:', e); if (job === j) stopJob('The video could not be made. Try a shorter one.'); });
      } catch (e) { console.warn('clip video:', e); stopJob('The video could not be made. Try a shorter one.'); }
    });
    return true;
  }
  /* sharing has to start inside a tap, which is why the video is made first */
  function share() {
    if (!file) return; if (!canShare()) { save(); return; }
    win.navigator.share({ files: [file] }).catch((e) => { if (e && e.name === 'AbortError') return; console.warn('share:', e); shown('Sharing did not work here. Save it instead.', false); });
  }
  const both = !win.matchMedia?.('(pointer: coarse)').matches; // a phone's share sheet saves too
  function save() { if (file) saveFile(file.name, file).then((said) => { if (file) shown(said); }); }

  // @sec: the picture
  const eye = { at(r) { const { me, it } = film.at(r); seen.it = it; seen.me = rigOf(film, r, cam, rig) || me; return seen; } }; // as the camera has it
  function show(dt) {
    if (!cam.follow && cam.view !== 'orbit') { // over the chosen stretch, as far as it is in this scene
      const s = film.scene(row), key = `${s} ${clip.a} ${clip.b} ${cam.view} ${cam.from}`;
      if (key !== mounted) { let a = Math.floor(row), b = a; while (a > 0 && film.scene(a - 1) === s) a--; while (b < clip.n - 1 && film.scene(b + 1) === s) b++; const lo = Math.max(a, clip.a), hi = Math.min(b, clip.b); mount = lo < hi ? mountOf(eye, lo, hi) : mountOf(eye, a, b); mounted = key; }
    }
    road.to(row); const q = film.at(row), by = rigOf(film, row, cam, rig), at = by ? q.it : q.me; if (Math.abs(row - was) > SEEK || (!dt && row !== was)) lens.cut(); was = row; // also a small step while it stands still: with no time to ease in, the camera would stay behind
    entities.from(at.x, at.z); entities.begin();
    if (!film.own) { // whoever filmed is there too, and with a camera that is not theirs one sees them do it
      Object.assign(filming, { x: q.it.x, y: q.it.y, z: q.it.z, air: q.it.air || 0, unseen: !by }); if (!by) lens.toward(q.me, q.it, filming); q.me.filming = filming;
      if (q.me.kind === 'skater') { if (!by || !hides(q.me, by, q.it)) entities.skater(q.me); } else if (!by || !blocks(q.me, by, q.it)) entities.vehicle(q.me); // not with their back to the camera, or the roof of their car over half the picture
    }
    entities.skater(q.it); for (const o of q.skaters) if (!by || (by.orbit ? !hides(o, by, q.it) : Math.hypot(o.x - by.x, o.z - by.z) > NEAREST)) entities.skater(o); for (const o of q.cars) if (!by?.orbit || !blocks(o, by, q.it)) entities.vehicle(o); turning?.(clip.fast?.[Math.floor(row)] ? q.it : null, dt); entities.end(dt);
    seen.me = by || q.me; seen.it = q.it; seen.scene = q.scene; lens.update(seen, dt, cam, mount, job ? 0 : view.low); focus.x = at.x; focus.z = at.z; focus.y = drawY(at.y, at.air || 0); paint(focus, dt);
  }
  function close(told) {
    if (!clip) return; if (job) stopJob(''); view.hide(); road.close(); if (dirty) store.trim(clip); const f = back; clip = film = back = file = null; dirty = false; if (told && f) f();
  }
  const ready = (said = '') => view.state('idle', { can: !!win.VideoEncoder, said: win.VideoEncoder ? said : (said ? `${said}${said.endsWith('.') ? '' : '.'} ` : '') + 'This browser cannot make videos. On an iPhone it takes iOS 16.4 or later.' });
  const trying = () => (clip.all && clip.tries ? (clip.fast[Math.floor(row)] ? 'Back in time' : `Try ${clip.tries[Math.floor(row)]} of ${clip.back.length + 1}`) : '');
  return {
    get clip() { return clip; }, get file() { return file; }, get row() { return row; }, get making() { return !!job; }, get count() { return made; }, focus, view,
    open(c, done, said = '') { close(false); clip = c; film = createFilm(c, dress, wear, c.ground !== ground ? groundAt : null, movedBy(c, meta)); road.play(c, film); back = done; cam = camOf(cams ? c.cam : null); mounted = ''; row = was = c.a; playing = true; lens.cut(); view.show(c, !!slice && sliceable(c)); view.camera(cam); ready(said); },
    close: () => close(false),
    frame(dt) {
      if (!clip) return; if (job && !job.busy) { shoot(); view.frame(row, false, trying(), dt); return; }
      if (playing) { row += dt * TICK; if (row >= clip.b) row = clip.a; } // round and round, as clips are watched
      show(playing || view.held ? dt : 0); view.frame(row, playing, trying(), dt);
    },
    destroy() { close(false); view.destroy(); },
  };
}
