/* Going back in time in the middle of a ride (docs/game/REWIND.md): time stops, you stand along your own way as you were (render/echoes.js), you choose a moment, fly back to it and ride on from there. core/rewind.js keeps the past, this is what happens on the screen.
     rewind = createRewind({ ..., go }); go = { can() may one now, game(), online(), clock() is it an event with friends, whose time runs on, look(p) your clothes on p, freeze(), thaw(undone or null, mark) back to riding, tick() the shared clock, mark(rows ago) your saved ride up to there, saved() a spot was saved }
   A spot is one such moment that is kept: the flag beside the arrow (or C) puts you back there at once, as often as you like, however long ago it is. One at a time; it is gone when another game begins.
   stage: '' riding, 'pick' choosing, 'fly' on the way back, 'wait' there, until a finger, key or button is touched. */
import { TICK_HZ } from '../core/const.js';
import { createPast, PAST } from '../core/rewind.js';
import { createEchoes, cssTint } from '../render/echoes.js';
import { createTimeCam } from '../render/timecam.js';
import { createRewindView } from '../ui/rewind.js';
import { padsOf, touched } from '../ui/pad.js';
import { drawY } from '../render/scale.js';

const PX = 70, NEAR = 56;                      // pixels dragged for a second; how near a tap has to be to a copy of you
const FLY = [0.55, 0.06, 1.5], SLOW = [0.2, 1.1]; // seconds the way back takes, and more for each second gone back, and at most; how slowly time starts again, and for how long
const HINT = 'Drag along your way, or tap yourself';

export function createRewind({ THREE, scene, camera, canvas, groundAt, roofAt, dress, doc, root, win, go, seconds, storage = null, spots = false }) {
  const past = createPast(seconds), echoes = createEchoes({ THREE, scene, groundAt, dress }), cam = createTimeCam({ THREE, camera, groundAt, roofAt }), here = {}, a = {}, b = {}, v = new THREE.Vector3(), w = new THREE.Vector3();
  let stage = '', sel = 0, at = 0, t = 0, to = 0, from = 0, long = 1, froze = 0, slow = 9, fade = 1, gap = 0.95, padWas = null, spot = null, home = false, news = false /* a spot; is one on the way to it; is it to be told */, used = false; try { used = !!storage?.getItem('deathfog.rewound'); } catch { /* blocked */ }
  const clampSel = (r) => Math.max(past.first, Math.min(past.last, r)), ago = () => (past.last - sel) / TICK_HZ;
  const move = (seconds) => { if (stage !== 'pick') return; sel = clampSel(sel + seconds * TICK_HZ); if (seconds < -0.2 || Math.abs(past.last - sel) > 30) view.hint(''); };
  const onScreen = (s, out) => { out.set(s.x, drawY(s.y, s.air || 0) + 0.9, s.z).project(camera); const r = canvas.getBoundingClientRect(); out.x = r.left + (out.x + 1) / 2 * r.width; out.y = r.top + (1 - out.y) / 2 * r.height; return out; };
  const view = createRewindView({ doc, root, win, spots, on: {
    open: () => open(), save: () => confirm(true), spot: () => toSpot(), step: move, zoom: (f) => cam.zoomBy(f), go: () => confirm(), cancel: () => cancel(),
    /* the finger pulls along the way as it lies on the screen, wherever that goes */
    drag(dx, dy) { past.body(clampSel(at - 20), a); past.body(clampSel(at + 20), b); onScreen(a, v); onScreen(b, w); let x = w.x - v.x, y = w.y - v.y; const l = Math.hypot(x, y); if (l < 4 || v.z > 1 || w.z > 1) { x = 1; y = 0; } else { x /= l; y /= l; } if (Math.abs(x) < 0.6) x = x < 0 ? -0.6 : 0.6; /* to the side always works, too */ move((dx * x + dy * y) / PX); },
    tap(x, y) { let best = NEAR, row = -1; for (const r of echoes.rows()) { past.body(r, a); onScreen(a, v); const d = v.z < 1 ? Math.hypot(v.x - x, (v.y - y) * 0.6) : 1e9; if (d < best) { best = d; row = r; } } if (row >= 0) move((row - sel) / TICK_HZ); },
  } });

  function open() { if (stage || !go.can() || !past.ready) return; stage = 'pick'; sel = at = past.last; t = 0; fade = 1; froze = go.tick(); cam.begin(); go.freeze(); view.show(true, used ? '' : HINT); }
  function cancel() { if (stage !== 'pick') return; stage = ''; view.show(false); view.clear(); cam.end(); go.thaw(null); tell(); }
  const tell = () => { if (news) { news = false; go.saved(); } };
  /* keep: the moment becomes the spot, too */
  function confirm(keep = false) {
    if (stage !== 'pick') return; let row = past.snap(sel); if (past.last - row < 3) { if (keep) { if (!go.online()) row = past.last; save(row, past.last - row); } cancel(); return; }
    stage = 'fly'; to = row; from = at; t = 0; long = Math.min(FLY[2], FLY[0] + FLY[1] * (past.last - row) / TICK_HZ); from = past.last; view.show(false); if (!used) { used = true; try { storage?.setItem('deathfog.rewound', '1'); } catch { /* blocked */ } }
    if (!go.online()) past.back(go.game(), to, { keep: true }); // the city is as it was then, already on the way
    if (keep) save(row, past.last - row);
  }
  function save(row, ago) { const m = past.mark(go.game(), row); if (!m) return; spot = { past: m, ride: go.mark(ago), tick: froze - ago }; news = true; }
  const saved = () => !!spot && spot.past.game === go.game();
  function toSpot() {
    if (stage || !go.can() || !saved()) return; go.freeze(); past.recall(go.game(), spot.past); echoes.hide(); if (!go.online()) past.back(go.game(), spot.past.row);
    to = at = spot.past.row; home = true; view.away(); there();
  }
  /* standing there, until something is touched */
  function there() { stage = 'wait'; at = to; t = 0; padWas = padsOf(win, doc).map(touched); view.clear(); go.ready(); for (const n of ['pointerdown', 'keydown']) win.addEventListener(n, ride, true); }
  /* there, and somebody touched something */
  function ride(e) {
    if (stage !== 'wait' || e?.repeat) return; for (const n of ['pointerdown', 'keydown']) win.removeEventListener(n, ride, true); let undone;
    if (home) { undone = 0; if (go.online()) past.back(go.game(), to, { late: go.clock() ? Math.max(0, go.tick() - spot.tick) : 0 }); }
    else if (go.online()) undone = past.back(go.game(), to, { late: go.clock() ? past.last - to + Math.max(0, go.tick() - froze) : 0 }); else undone = past.cut(to);
    stage = ''; slow = go.online() ? 9 : 0; go.thaw(undone, home ? spot.ride : null); home = false; tell();
  }
  const api = {
    past, get stage() { return stage; }, get on() { return stage !== ''; }, get row() { return to; }, get warped() { return stage === 'pick' || stage === 'fly'; }, /** Seconds back, while choosing. */ get ago() { return stage ? ago() : 0; },
    open, cancel, confirm, move, ride, toSpot, /** Is there a spot to go back to? */ get spot() { return saved(); },
    /// After every tick.
    tick(game, input, riding) { past.tick(game, input, riding); },
    /// Whatever else is about to happen: the game stops, or another one begins.
    drop() { spot = null; home = news = false; if (!stage) return; for (const n of ['pointerdown', 'keydown']) win.removeEventListener(n, ride, true); stage = ''; view.show(false); view.clear(); past.clear(); echoes.hide(); },
    /// How fast time runs, once it runs again.
    pace(dt) { if (slow >= SLOW[1]) return 1; slow += dt; const f = Math.min(1, slow / SLOW[1]); return SLOW[0] + (1 - SLOW[0]) * f * f * (3 - 2 * f); },
    /// Every frame, before anything is drawn. can: may the button be there. Returns you as you are to be drawn, or null when time runs.
    frame(dt, can) {
      view.frame(dt, can && !stage, past.ready, saved()); if (!stage) return null; t += dt;
      if (stage === 'pick') { at += (sel - at) * (1 - Math.exp(-dt * 16)); if (Math.abs(sel - at) < 0.05) at = sel; const most = (past.last - past.first) / TICK_HZ; view.set(ago(), most, cssTint(ago() / (most || 1))); }
      else if (stage === 'fly') {
        const f = Math.min(1, t / long), e = f * f * (3 - 2 * f); at = from + (to - from) * e; fade = 1 - f;
        if (f >= 1) { cam.end(); there(); }
      } else if (padsOf(win, doc).some((g, i) => touched(g) & ~(padWas[i] || 0))) { ride(); if (!stage) return null; } else padWas = padsOf(win, doc).map(touched).map((m, i) => m & (padWas[i] ?? m));
      return past.body(at, here);
    },
    begin() { echoes.begin(); },
    /// With the others drawn: you, outside of time, and everything you were. s: as frame() gave you, dressed.
    draw(s, dt) { if (!stage) return; const c = camera.matrixWorld.elements, eye = Math.atan2(-c[10], -c[8]); if (stage !== 'wait') echoes.moments(past, stage === 'pick' ? Math.round(sel) : to, dt, { open: stage === 'pick' ? t : 9, look: go.look, gap, fade }); echoes.aura(s, 'me', dt, { eye, solid: stage === 'wait' ? Math.max(0.45, 1 - t * 2) : 1 }); },
    /// Another player who is outside of time.
    aura(p, dt) { const c = camera.matrixWorld.elements; echoes.aura(p, p.id, dt, { eye: Math.atan2(-c[10], -c[8]) }); },
    end(dt) { echoes.end(dt); },
    /// The camera, while time stands still: true when it was placed here.
    look(s, dt) {
      if (stage !== 'pick' && stage !== 'fly') return false; past.body(clampSel(at - 40), a); past.body(clampSel(at + 40), b); const dx = b.x - a.x, dz = b.z - a.z; gap = 0.95 + 0.4 * Math.max(0, 1 - (camera.aspect || 1));
      cam.update(s, dx * dx + dz * dz > 1 ? Math.atan2(dz, dx) : s.h, dt, stage === 'fly' ? Math.min(1, t / long) : 0); return true;
    },
    /// After the follow cam: over to it, softly.
    settle(dt) { cam.back(dt); }, get easing() { return cam.easing; },
    echoes, view, dispose() { api.drop(); echoes.dispose(); view.destroy(); },
  };
  return api;
}
export { PAST };
