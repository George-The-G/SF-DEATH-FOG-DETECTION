/* Going back in time in the middle of a ride (docs/game/REWIND.md): time stops, you stand along your own way as you were (render/echoes.js), you choose a moment, fly back to it and ride on from there. core/rewind.js keeps the past, this is what happens on the screen.
     rewind = createRewind({ ..., go }); go = { can() may one now, game(), online(), clock() is it an event with friends, whose time runs on, look(p) your clothes on p, freeze(), thaw(undone or null, mark) back to riding, tick() the shared clock, mark(rows ago) your saved ride up to there, saved() a spot was saved, undoing(tick) online: what you did after that tick of the city is undone, nothing is when left out }
   A spot is one such moment that is kept: the flag beside the arrow (or C) puts you back there at once, as often as you like, however long ago it is. One at a time; it is gone when another game begins.
   stage: '' riding, 'pick' choosing, 'fly' on the way back, 'wait' there, until a finger, key or button is touched. */
import { TICK_HZ } from '../core/const.js';
import { createPast, PAST } from '../core/rewind.js';
import { createEchoes, cssTint } from '../render/echoes.js';
import { createTimeCam } from '../render/timecam.js';
import { createRewindView } from '../ui/rewind.js';
import { padsOf, touched } from '../ui/pad.js';
import { drawY } from '../render/scale.js';

const PX = 70, NEAR = 56, GRAB = 40;           // pixels dragged for a second; how near a tap has to be to a copy of you, and a finger to you to take you along
const LOOK = 240, POINTS = 40, FAR = 12, CLEAR = 60, DOT = 0.017, DOTS = 40;                   // ticks of the way the camera looks back along; points of it, for the camera; metres from which the line on the road is drawn broader, and from which the haze thins; the dot for you, in parts of how far off it is, and from how many metres on
const FLY = [0.55, 0.06, 1.5], SLOW = [0.2, 1.1]; // seconds the way back takes, and more for each second gone back, and at most; how slowly time starts again, and for how long
const HINT = 'Slide the bar. Drag the road to look around';

export function createRewind({ THREE, scene, camera, canvas, groundAt, roofAt, dress, doc, root, win, go, seconds, storage = null, spots = false, trees, marks = null }) {
  const past = createPast(seconds), echoes = createEchoes({ THREE, scene, groundAt, dress }), cam = createTimeCam({ THREE, camera, groundAt, roofAt, trees }), here = {}, a = {}, b = {}, v = new THREE.Vector3(), w = new THREE.Vector3();
  let stage = '', sel = 0, at = 0, t = 0, to = 0, from = 0, long = 1, slow = 9, fade = 1, gap = 0.95, padWas = null, spot = null, home = false, moving = 0 /* s: the choice was moved just now */, size = 1, news = false /* a spot; is one on the way to it; is it to be told */, used = false; try { used = !!storage?.getItem('deathfog.rewound'); } catch { /* blocked */ }
  const clampSel = (r) => Math.max(past.first, Math.min(past.last, r)), ago = () => (past.last - sel) / TICK_HZ;
  const move = (seconds) => { if (stage !== 'pick') return; sel = clampSel(sel + seconds * TICK_HZ); moving = 0.4; if (seconds < -0.2 || Math.abs(past.last - sel) > 30) view.hint(''); };
  const onScreen = (s, out) => { out.set(s.x, drawY(s.y, s.air || 0) + 0.9, s.z).project(camera); const r = canvas.getBoundingClientRect(); out.x = r.left + (out.x + 1) / 2 * r.width; out.y = r.top + (1 - out.y) / 2 * r.height; return out; };
  const view = createRewindView({ doc, root, win, spots, on: {
    open: () => open(), save: () => confirm(true), spot: () => toSpot(), step: move, to: (f) => move(((past.last - (1 - f) * (past.last - past.first)) - sel) / TICK_HZ), zoom: (f) => { cam.zoomBy(f); seen(); }, whole: () => { cam.whole(); seen(); },
    pan: (dx, dy) => { cam.pan(dx, dy, canvas.getBoundingClientRect().height); seen(); }, orbit: (a, b) => { cam.orbit(a, b); seen(); },
    /* a finger that begins on you takes you along; anywhere else it moves the picture */
    grab: (x, y) => { onScreen(past.body(at, a), v); return v.z < 1 && Math.hypot(v.x - x, v.y - y) < GRAB; },  go: () => confirm(), cancel: () => cancel(),
    /* the finger pulls along the way as it lies on the screen, wherever that goes */
    drag(dx, dy) { past.body(clampSel(at - 20), a); past.body(clampSel(at + 20), b); onScreen(a, v); onScreen(b, w); let x = w.x - v.x, y = w.y - v.y; const l = Math.hypot(x, y); if (l < 4 || v.z > 1 || w.z > 1) { x = 1; y = 0; } else { x /= l; y /= l; } if (Math.abs(x) < 0.6) x = x < 0 ? -0.6 : 0.6; /* to the side always works, too */ move((dx * x + dy * y) / PX); },
    tap(x, y) { let best = NEAR, row = -1; for (const r of echoes.rows()) { past.body(r, a); onScreen(a, v); const d = v.z < 1 ? Math.hypot(v.x - x, (v.y - y) * 0.6) : 1e9; if (d < best) { best = d; row = r; } } if (row >= 0) move((row - sel) / TICK_HZ); },
  } });

  const seen = () => { view.hint(''); view.held(cam.held); };
  /* the way as points, even in metres */
  function way() { const out = [], all = past.way(past.last) - past.way(past.first), add = (r) => { past.body(r, a); out.push({ x: a.x, y: drawY(a.y, a.air || 0), z: a.z }); }; let m = -1; for (let r = past.first; r < past.last; r += 6) { const d = past.way(r) - past.way(past.first); if (m < 0 || d - m >= all / POINTS) { m = d; add(r); } } add(past.last); return out; }
  function open() { if (stage || !go.can() || !past.ready) return; stage = 'pick'; sel = at = past.last; t = moving = 0; fade = size = 1; cam.begin(way()); view.held(false); go.freeze(); still(); go.undoing(); view.show(true, used ? '' : HINT); cam.clear(view.tall); }
  function cancel() { if (stage !== 'pick') return; stage = ''; view.show(false); view.clear(); cam.end(); rolling(); go.thaw(null); tell(); }
  /* the lines on the road: while time stands still only those that were there at the moment shown, and nobody who is moved about draws new ones. Online only yours go: the others ride on */
  let ownOnly = false; const still = () => { ownOnly = go.online(); if (marks) marks.hold = ownOnly ? 'own' : 'all'; }, rolling = (row) => { if (!marks) return; if (row === undefined) { marks.tracks.clear(); marks.all(); } else marks.cut(row, ownOnly); marks.hold = ''; };
  const tell = () => { if (news) { news = false; go.saved(); } };
  /* keep: the moment becomes the spot, too */
  function confirm(keep = false) {
    if (stage !== 'pick') return; let row = past.snap(sel); if (past.last - row < 3) { if (keep) { if (!go.online()) row = past.last; save(row, past.last - row); } cancel(); return; }
    stage = 'fly'; to = row; from = at; t = 0; long = Math.min(FLY[2], FLY[0] + FLY[1] * (past.last - row) / TICK_HZ); from = past.last; view.show(false); if (!used) { used = true; try { storage?.setItem('deathfog.rewound', '1'); } catch { /* blocked */ } }
    if (go.online()) go.undoing(past.when(to)); else past.back(go.game(), to, { keep: true }); // the city is as it was then, already on the way
    if (keep) save(row, past.last - row);
  }
  function save(row, ago) { const m = past.mark(go.game(), row); if (!m) return; spot = { past: m, ride: go.mark(ago), marks: marks?.save(row) }; news = true; }
  const saved = () => !!spot && spot.past.game === go.game();
  function toSpot() {
    if (stage || !go.can() || !saved()) return; go.freeze(); still(); marks?.load(spot.marks, ownOnly); past.recall(go.game(), spot.past); echoes.hide(); if (!go.online()) past.back(go.game(), spot.past.row);
    to = at = spot.past.row; home = true; if (go.online()) go.undoing(past.when(to)); view.away(); there();
  }
  /* standing there, until something is touched */
  function there() { stage = 'wait'; at = to; t = 0; padWas = padsOf(win, doc).map(touched); view.clear(); go.ready(); for (const n of ['pointerdown', 'keydown']) win.addEventListener(n, ride, true); }
  /* there, and somebody touched something */
  function ride(e) {
    if (stage !== 'wait' || e?.repeat) return; for (const n of ['pointerdown', 'keydown']) win.removeEventListener(n, ride, true); let undone;
    if (home) { undone = 0; if (go.online()) past.back(go.game(), to, { now: go.clock() ? go.tick() : undefined }); }
    else if (go.online()) undone = past.back(go.game(), to, { now: go.clock() ? go.tick() : undefined }); else undone = past.cut(to);
    rolling(to); stage = ''; slow = go.online() ? 9 : 0; go.thaw(undone, home ? spot.ride : null); home = false; tell();
  }
  const api = {
    past, get stage() { return stage; }, get on() { return stage !== ''; }, get row() { return to; }, get warped() { return stage === 'pick' || stage === 'fly'; }, /** Seconds back, while choosing. */ get ago() { return stage ? ago() : 0; },
    open, cancel, confirm, move, ride, toSpot, /** Is there a spot to go back to? */ get spot() { return saved(); },
    /// After every tick.
    tick(game, input, riding) { past.tick(game, input, riding); },
    /// Whatever else is about to happen: the game stops, or another one begins.
    drop() { spot = null; home = news = false; if (!stage) return; for (const n of ['pointerdown', 'keydown']) win.removeEventListener(n, ride, true); rolling(stage === 'pick' ? undefined : to); stage = ''; view.show(false); view.clear(); past.clear(); echoes.hide(); },
    /// How fast time runs, once it runs again.
    pace(dt) { if (slow >= SLOW[1]) return 1; slow += dt; const f = Math.min(1, slow / SLOW[1]); return SLOW[0] + (1 - SLOW[0]) * f * f * (3 - 2 * f); },
    /// Every frame, before anything is drawn. can: may the button be there. Returns you as you are to be drawn, or null when time runs.
    frame(dt, can) {
      view.frame(dt, can && !stage, past.ready, saved()); if (!stage) return null; t += dt;
      if (stage === 'pick') { moving -= dt; at += (sel - at) * (1 - Math.exp(-dt * 16)); if (Math.abs(sel - at) < 0.05) at = sel; const most = (past.last - past.first) / TICK_HZ; view.set(ago(), most, cssTint(ago() / (most || 1))); }
      else if (stage === 'fly') {
        const f = Math.min(1, t / long), e = f * f * (3 - 2 * f); at = from + (to - from) * e; fade = 1 - f;
        if (f >= 1) { cam.end(); there(); }
      } else if (padsOf(win, doc).some((g, i) => touched(g) & ~(padWas[i] || 0))) { ride(); if (!stage) return null; } else padWas = padsOf(win, doc).map(touched).map((m, i) => m & (padWas[i] ?? m));
      marks?.show(at, ownOnly); return past.body(at, here);
    },
    begin() { echoes.begin(); },
    /// With the others drawn: you, outside of time, and everything you were. s: as frame() gave you, dressed.
    draw(s, dt) { if (!stage) return; const c = camera.matrixWorld.elements, eye = Math.atan2(-c[10], -c[8]); if (stage === 'pick') echoes.dot(s, ago() * TICK_HZ / (past.last - past.first || 1), cam.far * DOT, Math.min(1, (cam.far - DOTS) / 15), camera); if (stage !== 'wait') echoes.moments(past, stage === 'pick' ? Math.round(sel) : to, dt, { open: stage === 'pick' ? t : 9, look: go.look, gap: gap * Math.sqrt(size), fade, wide: size }); echoes.aura(s, 'me', dt, { eye, wide: stage === 'wait' ? 1 : size, solid: stage === 'wait' ? Math.max(0.45, 1 - t * 2) : 1 }); },
    /// Another player who is outside of time.
    aura(p, dt) { const c = camera.matrixWorld.elements; echoes.aura(p, p.id, dt, { eye: Math.atan2(-c[10], -c[8]) }); },
    end(dt) { echoes.end(dt); },
    /// The camera, while time stands still: true when it was placed here.
    look(s, dt) {
      if (stage !== 'pick' && stage !== 'fly') return false; const far = stage === 'pick' ? LOOK : 40; past.body(clampSel(at - far), a); past.body(clampSel(at + 40), b); const dx = b.x - a.x, dz = b.z - a.z; gap = 0.95 + 0.4 * Math.max(0, 1 - (camera.aspect || 1));
      cam.update(s, dx * dx + dz * dz > 1 ? Math.atan2(dz, dx) : s.h, dt, stage === 'fly' ? Math.min(1, t / long) : 0, moving > 0);
      const w = 1.3 ** Math.round(Math.log(Math.min(30, Math.max(1, cam.far / FAR))) / Math.log(1.3)); if (w !== size) size = w; if (stage === 'pick') view.held(cam.held); return true;
    },
    /// After the follow cam: over to it, softly.
    settle(dt) { cam.back(dt); }, get easing() { return cam.easing; }, /** From far off the haze would hide the road: how much of it is left, 0 to 1. */ get haze() { return stage === 'pick' || stage === 'fly' ? Math.min(1, CLEAR / cam.far) : 1; },
    echoes, view, dispose() { api.drop(); echoes.dispose(); view.destroy(); },
  };
  return api;
}
export { PAST };
