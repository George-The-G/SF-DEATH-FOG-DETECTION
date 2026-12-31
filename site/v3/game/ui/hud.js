/* In-run display: speed and time top left, score and combo top centre, progress along the top edge. Every field is optional. */
import { formatTime, wholeTime } from './menu.js';
import { padHere, padInUse } from './pad.js';
import { speedNum, speedUnit } from '../core/units.js';

export const MPH = 2.236936;
const DRIFT_IDS = new Set([30, 36, 37, 38, 40]); // drift trick ids in sim/tricks.js
const GOOD = 100, LEARNED = 'deathfog.drifted', POPPED = 'deathfog.popped';
/** True when this event is a skater's first real drift. A drift in a bus or the film car teaches nothing. */
export const passesLesson = (kind, type, id, points) => (kind || 'skater') === 'skater' && type === 'trick' && DRIFT_IDS.has(id) && points >= GOOD;

export function createHud({ doc = document, root = doc.body, tidy = false } = {}) { // tidy: no score until there is one
  const el = doc.createElement('div'); el.className = 'df-hud'; el.hidden = true;
  el.innerHTML = '<div class="df-progress"><i></i></div>' +
    '<div class="df-speed"><b>0</b><span></span><div class="df-time"></div><div class="df-boost"><i></i></div></div>' +
    // one column down the middle, so a goal that wraps pushes the rest down instead of covering it
    '<div class="df-mid"><div class="df-score"><b></b><div class="df-goal"></div><div class="df-combo"></div><div class="df-trick"></div><div class="df-cue"></div></div>' +
    '<div class="df-toast" role="status" aria-live="polite"></div>' +
    '<div class="df-coach" role="status" hidden></div>' +
    '<div class="df-drift" hidden><b></b><span></span><div class="df-charge"><i></i></div></div>' +
    '<div class="df-wrong" hidden>Wrong way</div></div>';
  root.appendChild(el);
  const q = (s) => el.querySelector(s);
  const n = { prog: q('.df-progress i'), pbar: q('.df-progress'), speed: q('.df-speed b'), unit: q('.df-speed span'), time: q('.df-time'), boost: q('.df-boost'), bfill: q('.df-boost i'),
    score: q('.df-score b'), combo: q('.df-combo'), trick: q('.df-trick'), goal: q('.df-goal'), cue: q('.df-cue'), toast: q('.df-toast'), wrong: q('.df-wrong'), coach: q('.df-coach'), drift: q('.df-drift'), dpts: q('.df-drift b'), dang: q('.df-drift span'), charge: q('.df-charge i') };
  const cache = new Map();
  let toastTimer = 0, praiseTimer = 0, praising = false, learned = false, popped = false;
  const win = doc.defaultView;
  try { learned = win.localStorage.getItem(LEARNED) === '1'; popped = win.localStorage.getItem(POPPED) === '1'; } catch { /* blocked */ }
  const oneThumb = () => !!doc.querySelector('.df-touch:is(.thumb, .sticks):not([hidden])'), twoSticks = () => !!doc.querySelector('.df-touch.sticks:not([hidden])'); // both read gestures, so there are no buttons to name
  /* what the player presses to drift, on whatever they are holding */
  const driftKey = () => {
    if (doc.querySelector('.df-touch:not([hidden])')) return 'Drift';
    if (!padHere(doc)) try { if ([...(win.navigator.getGamepads?.() || [])].some(Boolean)) return 'RB'; } catch { /* no gamepad API */ }
    return 'Space';
  };
  /* until the first good drift, say how to do one */
  const coach = (s) => {
    if (praising) return;
    const pad = padInUse(doc), thumb = oneThumb() && !pad, off = !api.hints || (thumb && !twoSticks()) || (learned && (popped || !thumb)) || (doc.body.dataset.dfKind || 'skater') !== 'skater' || !!s.riding; // in a bus or the film car a drift costs you
    n.coach.hidden = off;
    if (off) return;
    if (pad) { set(n.coach, (s.speed || 0) < 3 ? 'Hold A to push' : s.drift ? 'Hold the left stick over to keep it sliding' : 'Flick the right stick to a side to slide'); return; }
    if (thumb) { set(n.coach, (s.speed || 0) < 3 ? 'Tap Push to get going' : learned ? 'Flick the right stick up to ollie, and to a side to flip' : s.drift ? (s.drift.level >= 1 ? 'Back to the middle for a boost!' : 'Keep your thumb out there…') : 'Flick the right stick to a side to slide'); return; }
    set(n.coach, s.drift ? (s.drift.level >= 1 ? 'Let go for a boost!' : 'Keep steering…')
      : (s.speed || 0) < 4 ? `Push forward, then hold ${driftKey()} and steer` : `Hold ${driftKey()} and steer`);
  };
  const praise = () => {
    learned = true;
    try { win.localStorage.setItem(LEARNED, '1'); } catch { /* blocked */ }
    if (!api.hints || (oneThumb() && !twoSticks())) return; // one thumb has its own lessons
    praising = true; n.coach.hidden = false; set(n.coach, 'Nice drift! Link another to multiply');
    praiseTimer = setTimeout(() => { praising = false; n.coach.hidden = true; }, 3500);
  };
  const set = (node, text) => { if (cache.get(node) !== text) { cache.set(node, text); node.textContent = text; } };
  const scale = (node, v) => { node.style.transform = `scaleX(${Math.max(0, Math.min(1, v))})`; };
  const toast = (text, kind = '', ms = 1600) => {
    n.toast.textContent = text; n.toast.className = `df-toast ${kind}`; void n.toast.offsetWidth; n.toast.classList.add('on');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => n.toast.classList.remove('on'), ms);
  };

  const api = {
    hints: true, // say how to push, drift and pop until it has been done; one thumb is shown instead (lessons.js)
    update(s = {}) {
      coach(s);
      set(n.speed, String(Math.round(speedNum(s.speed || 0)))); set(n.unit, speedUnit());
      const left = s.limitMs != null ? s.limitMs - (s.timeMs || 0) : null; // count down when the mode has a limit
      set(n.time, left != null ? wholeTime(left) : s.timeMs == null ? '' : doc.body.dataset.dfKind === 'bus' ? wholeTime(s.timeMs - 999) : formatTime(s.timeMs));
      n.time.classList.toggle('low', left != null && left < 10000);
      // one warning line: speed wobble (0..1, the rider falls at 1) matters more than the direction
      const wobble = s.wobble > 0.4 || s.rail > 0.1;
      n.wrong.hidden = !wobble && !s.wrongWay;
      if (!n.wrong.hidden) set(n.wrong, s.rail > 0.1 ? 'Caught in the rail! Ollie out' : wobble ? 'Wobble! Slow down' : 'Wrong way');
      set(n.score, s.score == null || (tidy && !Math.round(s.score)) ? '' : Math.round(s.score).toLocaleString('en-US'));
      set(n.combo, s.pot > 0 ? `+${Math.round(s.pot).toLocaleString('en-US')}${s.combo > 1 ? ` × ${+Number(s.combo).toFixed(1)}` : ''}` : '');
      set(n.trick, s.trick || '');
      set(n.goal, s.goal || ''); set(n.cue, s.cue === 'Use your boost' && oneThumb() ? 'Push over the top' : s.cue || ''); // one thumb has no boost button
      const d = s.drift; // { angle rad (+ right), pts, charge 0..1, level 0..3 } while drifting
      n.drift.hidden = !d;
      if (d) {
        set(n.dpts, `Drift +${Math.round(d.pts || 0).toLocaleString('en-US')}`);
        set(n.dang, `${Math.round(Math.abs(d.angle || 0) * 57.2958)}°`);
        n.drift.dataset.level = String(Math.max(0, Math.min(3, d.level | 0)));
        scale(n.charge, d.charge || 0);
      }
      n.pbar.hidden = s.progress == null; if (s.progress != null) scale(n.prog, s.progress);
      n.boost.hidden = s.boost == null; if (s.boost != null) scale(n.bfill, s.boost);
    },
    toast,
    /* type is an EV name from core/const.js */
    event(type, a, b) {
      const pts = (v) => Math.round(v).toLocaleString('en-US');
      if (!popped && type === 'trick' && (doc.body.dataset.dfKind || 'skater') === 'skater' && a < 30) { popped = true; try { win.localStorage.setItem(POPPED, '1'); } catch { /* blocked */ } }
      if (!learned && passesLesson(doc.body.dataset.dfKind, type, a, b)) praise();
      else if (type === 'bail') toast({ 2: 'Speed wobble', 3: 'Hit a wall', 4: 'Hit a car' }[b] || 'Bail', 'bad');
      else if (type === 'combo_bank' && a > 0) toast(`+${pts(a)}`, 'good');
      else if (type === 'combo_lost' && a > 0) toast(`Lost ${pts(a)}`, 'bad');
      else if (type === 'block_score') toast(`Block +${pts(a)}${b > 1 ? ` × ${+Number(b).toFixed(1)}` : ''}`, 'good');
      else if (type === 'pass_score') toast(`Pass +${pts(a)}`, 'good');
      else if (type === 'checkpoint') toast('Checkpoint');
      else if (type === 'gate') toast(`Gate +${pts(a)}${b > 1 ? `, ${b} in a row` : ''}`, 'good'); // a already includes the chain
      else if (type === 'gate_miss') toast('Chain lost', 'bad');
      else if (type === 'start') toast('Go', 'good');
    },
    show(v) { el.hidden = !v; if (!v) { clearTimeout(toastTimer); n.toast.classList.remove('on'); } },
    destroy() { clearTimeout(toastTimer); clearTimeout(praiseTimer); el.remove(); },
  };
  return api;
}
