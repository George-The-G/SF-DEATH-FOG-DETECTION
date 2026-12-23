/* In-run display: speed and time top left, score and combo top centre, progress along the top edge. Every field is optional. */
import { formatTime } from './menu.js';
import { FLIPS } from './thumb.js';

export const MPH = 2.236936;
const DRIFT_IDS = new Set([30, 36, 37, 38, 40]); // drift trick ids in sim/tricks.js
const GOOD = 100, LEARNED = 'deathfog.drifted', POPPED = 'deathfog.popped', FLIPPED = 'deathfog.flips';
const TIP = { every: 45000, show: 7000 }; // ms between two hints about a flip not landed yet, and how long one stays
/** True when this event is a skater's first real drift. A drift in a bus or the film car teaches nothing. */
export const passesLesson = (kind, type, id, points) => (kind || 'skater') === 'skater' && type === 'trick' && DRIFT_IDS.has(id) && points >= GOOD;

export function createHud({ doc = document, root = doc.body } = {}) {
  const el = doc.createElement('div'); el.className = 'df-hud'; el.hidden = true;
  el.innerHTML = '<div class="df-progress"><i></i></div>' +
    '<div class="df-speed"><b>0</b><span>mph</span><div class="df-time"></div><div class="df-boost"><i></i></div></div>' +
    // one column down the middle, so a goal that wraps pushes the rest down instead of covering it
    '<div class="df-mid"><div class="df-score"><b></b><div class="df-goal"></div><div class="df-combo"></div><div class="df-trick"></div><div class="df-cue"></div></div>' +
    '<div class="df-toast" role="status" aria-live="polite"></div>' +
    '<div class="df-coach" role="status" hidden></div>' +
    '<div class="df-drift" hidden><b></b><span></span><div class="df-charge"><i></i></div></div>' +
    '<div class="df-wrong" hidden>Wrong way</div></div>';
  root.appendChild(el);
  const q = (s) => el.querySelector(s);
  const n = { prog: q('.df-progress i'), pbar: q('.df-progress'), speed: q('.df-speed b'), time: q('.df-time'), boost: q('.df-boost'), bfill: q('.df-boost i'),
    score: q('.df-score b'), combo: q('.df-combo'), trick: q('.df-trick'), goal: q('.df-goal'), cue: q('.df-cue'), toast: q('.df-toast'), wrong: q('.df-wrong'), coach: q('.df-coach'), drift: q('.df-drift'), dpts: q('.df-drift b'), dang: q('.df-drift span'), charge: q('.df-charge i') };
  const cache = new Map();
  let toastTimer = 0, praiseTimer = 0, praising = false, learned = false, popped = false, tipAt = 0, tip = null; const flipped = new Set();
  const win = doc.defaultView;
  try { learned = win.localStorage.getItem(LEARNED) === '1'; popped = win.localStorage.getItem(POPPED) === '1'; for (const id of JSON.parse(win.localStorage.getItem(FLIPPED) || '[]')) flipped.add(id); } catch { /* blocked */ }
  const oneThumb = () => !!doc.querySelector('.df-touch:is(.thumb, .sticks):not([hidden])'), twoSticks = () => !!doc.querySelector('.df-touch.sticks:not([hidden])'); // both read gestures, so there are no buttons to name
  /* what the player presses to drift, on whatever they are holding */
  const driftKey = () => {
    if (doc.querySelector('.df-touch:not([hidden])')) return 'Drift';
    try { if ([...(win.navigator.getGamepads?.() || [])].some(Boolean)) return 'RB'; } catch { /* no gamepad API */ }
    return 'Space';
  };
  /* until the first good drift, say how to do one */
  /* a flip not landed yet, now and then while rolling along: they are all easy, once you know the swipe */
  const flipTip = (s) => {
    const now = win.performance.now(), left = FLIPS.filter((q) => !flipped.has(q.id)); if (!tipAt) tipAt = now - TIP.every + 8000;
    if (!left.length || s.drift || (s.speed || 0) < 3) return null;
    if (now - tipAt > TIP.every) { tipAt = now; tip = left[0]; } return tip && !flipped.has(tip.id) && now - tipAt < TIP.show ? `${tip.name}: above the line, swipe ${tip.say[api.stance < 0 ? 1 : 0]}, let go` : null;
  };
  const coach = (s) => {
    if (praising) return;
    const thumb = oneThumb(), off = (learned && (popped || !thumb)) || (doc.body.dataset.dfKind || 'skater') !== 'skater' || !!s.riding; // in a bus or the film car a drift costs you
    const more = off && thumb && !twoSticks() && (doc.body.dataset.dfKind || 'skater') === 'skater' && !s.riding ? flipTip(s) : null; if (more) { n.coach.hidden = false; set(n.coach, more); return; }
    n.coach.hidden = off;
    if (off) return;
    if (thumb) { set(n.coach, (s.speed || 0) < 3 ? (twoSticks() ? 'Tap Push to get going' : 'Swipe down at the side to push') : learned ? 'Above the line: swipe up to ollie, flick to a side to flip' : s.drift ? (s.drift.level >= 1 ? 'Back to the middle for a boost!' : 'Keep your thumb out there…') : twoSticks() ? 'Flick the right stick to a side to slide' : 'Swipe fast to a side to slide'); return; }
    set(n.coach, s.drift ? (s.drift.level >= 1 ? 'Let go for a boost!' : 'Keep steering…')
      : (s.speed || 0) < 4 ? `Push forward, then hold ${driftKey()} and steer` : `Hold ${driftKey()} and steer`);
  };
  const praise = () => {
    learned = praising = true;
    try { win.localStorage.setItem(LEARNED, '1'); } catch { /* blocked */ }
    n.coach.hidden = false; set(n.coach, 'Nice drift! Link another to multiply');
    praiseTimer = setTimeout(() => { praising = false; n.coach.hidden = true; }, 3500);
  };
  const set = (node, text) => { if (cache.get(node) !== text) { cache.set(node, text); node.textContent = text; } };
  const scale = (node, v) => { node.style.transform = `scaleX(${Math.max(0, Math.min(1, v))})`; };
  const toast = (text, kind = '') => {
    n.toast.textContent = text; n.toast.className = `df-toast ${kind}`; void n.toast.offsetWidth; n.toast.classList.add('on');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => n.toast.classList.remove('on'), 1600);
  };

  const api = {
    stance: 1, // the rider's, for the way a flip goes
    update(s = {}) {
      coach(s);
      set(n.speed, String(Math.round((s.speed || 0) * MPH)));
      const left = s.limitMs != null ? s.limitMs - (s.timeMs || 0) : null; // count down when the mode has a limit
      set(n.time, left != null ? formatTime(left) : s.timeMs == null ? '' : formatTime(s.timeMs));
      n.time.classList.toggle('low', left != null && left < 10000);
      // one warning line: speed wobble (0..1, the rider falls at 1) matters more than the direction
      const wobble = s.wobble > 0.4;
      n.wrong.hidden = !wobble && !s.wrongWay;
      if (!n.wrong.hidden) set(n.wrong, wobble ? 'Wobble! Slow down' : 'Wrong way');
      set(n.score, s.score == null ? '' : Math.round(s.score).toLocaleString('en-US'));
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
      if (type === 'trick' && FLIPS.some((q) => q.id === a) && !flipped.has(a) && (doc.body.dataset.dfKind || 'skater') === 'skater') { flipped.add(a); try { win.localStorage.setItem(FLIPPED, JSON.stringify([...flipped])); } catch { /* blocked */ } }
      const pts = (v) => Math.round(v).toLocaleString('en-US');
      if (!popped && type === 'trick' && (doc.body.dataset.dfKind || 'skater') === 'skater' && a < 30) { popped = true; try { win.localStorage.setItem(POPPED, '1'); } catch { /* blocked */ } }
      if (!learned && passesLesson(doc.body.dataset.dfKind, type, a, b)) praise();
      else if (type === 'bail') toast({ 2: 'Speed wobble', 3: 'Hit a wall', 4: 'Hit a car' }[b] || 'Bail', 'bad');
      else if (type === 'combo_bank' && a > 0) toast(`+${pts(a)}`, 'good');
      else if (type === 'combo_lost' && a > 0) toast(`Lost ${pts(a)}`, 'bad');
      else if (type === 'block_score') toast(`Block +${pts(a)}${b > 1 ? ` × ${+Number(b).toFixed(1)}` : ''}`, 'good');
      else if (type === 'pass_score') toast(`PASS +${pts(a)}`, 'good');
      else if (type === 'checkpoint') toast('CHECKPOINT');
      else if (type === 'gate') toast(`GATE +${pts(a)}${b > 1 ? `, ${b} in a row` : ''}`, 'good'); // a already includes the chain
      else if (type === 'gate_miss') toast('CHAIN LOST', 'bad');
      else if (type === 'start') toast('GO', 'good');
    },
    show(v) { el.hidden = !v; if (!v) { clearTimeout(toastTimer); n.toast.classList.remove('on'); } },
    destroy() { clearTimeout(toastTimer); clearTimeout(praiseTimer); el.remove(); },
  };
  return api;
}
