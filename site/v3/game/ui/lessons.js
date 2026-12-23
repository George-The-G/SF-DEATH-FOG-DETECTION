/* Teaches the one-thumb controls without words: a path is drawn where the thumb should go, and a ball runs along it as fast as the thumb should.
   The lessons come in order, but any one can be picked under Pause, Tricks. Doing the trick counts whenever it happens, shown or not.
   LESSONS, pathOf() and createProgress() have no DOM and are tested by tests_js/game/lessons.test.mjs, which rides every path as drawn. */
import { T } from '../sim/tricks.js';

const SIDE = 46; // px from the side of the screen to a push, as in thumb_ui.js
/* at: where the path begins. 'side' = by the foot, 'above' = over the line, 'deck' = in the steering area, under the thumb if one is there.
   path: [x, y, ms] from there. On the deck 1 is a full lean across or a full crouch up; elsewhere px. The first point is the start. y is up. hold: ms the thumb then stays
   flips: mirrored for a regular rider. min: m/s it needs. tricks: ids that count, slide: the way to stand in one (s.style); without either the frame decides (see watch). times: how often until it is learned */
export const LESSONS = [
  { id: 'push', name: 'Push', say: 'Swipe down by your foot', at: 'side', path: [[0, 0], [0, -190, 330]], min: 0 },
  { id: 'steer', name: 'Carve', say: 'Left and right along the bottom', at: 'deck', path: [[0, 0], [0.75, 0, 350], [-0.75, 0, 700]], hold: 300, min: 2, times: 4 },
  { id: 'tuck', name: 'Tuck', say: 'Forward and hold', at: 'deck', path: [[0, 0], [0, 1.1, 350]], hold: 900, min: 2 },
  { id: 'brake', name: 'Brake', say: 'All the way back and hold', at: 'deck', path: [[0, 0], [0, -1, 250]], hold: 1100, min: 4 },
  { id: 'ollie', name: 'Ollie', say: 'Up, above the line', at: 'above', path: [[0, 0], [0, 130, 170]], min: 2, tricks: [T.OLLIE] },
  { id: 'kickflip', name: 'Kickflip', say: 'Up to a side, let go', at: 'above', path: [[-48, 0], [48, 96, 180]], flips: true, min: 3, tricks: [T.KICKFLIP] },
  { id: 'heelflip', name: 'Heelflip', say: 'Up to the other side, let go', at: 'above', path: [[48, 0], [-48, 96, 180]], flips: true, min: 3, tricks: [T.HEELFLIP] },
  { id: 'shuvit', name: 'Pop shove-it', say: 'Flat to a side, let go', at: 'above', path: [[-65, 30], [65, 30, 150]], flips: true, min: 3, tricks: [T.SHUVIT] },
  { id: 'treflip', name: '360 flip', say: 'Flat to the other side, let go', at: 'above', path: [[65, 30], [-65, 30, 150]], flips: true, min: 3, tricks: [T.TREFLIP] },
  { id: 'impossible', name: 'Impossible', say: 'Up and straight back down', at: 'above', path: [[-9, 0], [-9, 110, 140], [9, 110, 20], [9, 40, 80]], min: 3, tricks: [T.IMPOSSIBLE] },
  { id: 'spin', name: 'Ollie 180', say: 'Up, then hold to a side', at: 'above', path: [[-50, 0], [-50, 115, 100], [50, 115, 180]], hold: 500, min: 3, tricks: [T.S180, T.S360] },
  { id: 'squat', name: 'Squat slide', say: 'A quick swipe to a side, and stay', at: 'deck', path: [[0, 0], [1.2, 0, 110]], hold: 900, min: 6, slide: 1 },
  { id: 'glove', name: 'Hand down', say: 'Forward, then a quick swipe', at: 'deck', path: [[0, 0], [0, 1, 250], [1.2, 1, 110]], hold: 900, min: 6, slide: 2 },
  { id: 'stand', name: 'Stand-up slide', say: 'Back, then a quick swipe', at: 'deck', path: [[0, 0], [0, -0.8, 250], [1.2, -0.8, 110]], hold: 900, min: 6, slide: 0 },
  { id: 'slide180', name: '180 slide', say: 'Low to one side, sweep over and back, then low again', at: 'deck', path: [[0, 0], [-0.8, 0.95, 350], [-0.8, 0.95, 250], [0.8, -0.7, 115], [0.8, 0.9, 150]], hold: 700, min: 7, tricks: [T.SLIDE_180] },
  { id: 'slide360', name: '360 slide', say: 'Low to one side, wait, then sweep further, and stay back', at: 'deck', path: [[0, 0], [-0.9, 0.95, 350], [-0.9, 0.95, 350], [1.2, -0.8, 190]], hold: 1000, min: 8, tricks: [T.SLIDE_360] },
];
const TIMES = 3;
export const byId = (id) => LESSONS.find((q) => q.id === id) || null;

/** Where the thumb goes on this screen: { pts: [[x, y, t ms], ...], end } in px and ms from the start. deck = place() of thumb_ui.js. */
export function pathOf(q, deck, stance = 1) {
  const { W, H, top, home, held, reach, rise } = deck, m = q.flips && stance < 0 ? -1 : 1; let t = 0, at, kx = 1, ky = 1, pace = 1;
  if (q.at === 'deck') { at = held || home; kx = reach; ky = rise; pace = reach / 78; } else if (q.at === 'above') { at = [W / 2, top - 52]; ky = pace = Math.min(1, (at[1] - H * 0.29) / 130); } else { at = [W - SIDE, Math.max(H * 0.3, Math.min(H * 0.45, top - 202))]; ky = pace = Math.min(1, (top - 12 - at[1]) / 190); } // a small reach is as quick
  const pts = q.path.map(([x, y, ms = 0], i, all) => [at[0] + m * x * kx, Math.min(H - 4, at[1] - y * ky), (t += (q.at === 'deck' ? ms < 200 : i && y !== all[i - 1][1]) ? ms * pace : ms)]);
  return { pts, end: t };
}
/** The thumb on the path at t ms. */
export function along(pts, t) {
  for (let i = 1; i < pts.length; i++) { const [x0, y0, a] = pts[i - 1], [x1, y1, b] = pts[i]; if (t < b) { const k = Math.max(0, (t - a) / (b - a)); return [x0 + (x1 - x0) * k, y0 + (y1 - y0) * k]; } }
  return pts[pts.length - 1];
}

/** What has been done so far. Kept on the device. */
export function createProgress(storage = null) {
  const KEY = 'deathfog.lessons'; let d = { n: {}, pick: '', off: false };
  try { const o = JSON.parse(storage?.getItem(KEY) || 'null'); if (o && typeof o === 'object') d = { n: o.n && typeof o.n === 'object' ? o.n : {}, pick: byId(o.pick) ? o.pick : '', off: !!o.off }; } catch { /* blocked, or not ours */ }
  const save = () => { try { storage?.setItem(KEY, JSON.stringify(d)); } catch { /* blocked */ } };
  const need = (q) => q.times || TIMES, count = (q) => Math.min(need(q), d.n[q.id] | 0), done = (q) => count(q) >= need(q);
  let side = 0, low = 0, deep = 0, slid = [0, 0, 0], again = 0; // again: times a picked one that was learned long ago has been done since
  const api = {
    need, count, done,
    get hints() { return !d.off; }, setHints(v) { d.off = !v; save(); },
    /** The one to work on: the picked one, else the first not yet learned. */
    get now() { return byId(d.pick) || LESSONS.find((q) => !done(q)) || null; },
    get picked() { return !!d.pick; },
    pick(id) { d.pick = byId(id) ? id : ''; again = 0; save(); },
    /** Done once more. Returns the lesson when that finished it: learned now, or picked and practised again. */
    did(id) {
      const q = byId(id); if (!q) return null; let all;
      if (done(q)) { if (d.pick !== id) return null; all = ++again >= need(q); } else { d.n[id] = count(q) + 1; all = done(q); }
      if (all && d.pick === id) d.pick = ''; save(); return all ? q : null;
    },
    /** A local event of the skater. Returns the lesson it belongs to. */
    event(type, a) { return type === 'push' ? byId('push') : type === 'trick' ? LESSONS.find((q) => q.tricks?.includes(a)) || null : null; },
    /** The ones that are no trick: watched in the skater's state, once a frame. */
    watch(s) {
      const roll = s.state === 0 && s.speed > 2, lean = roll && Math.abs(s.sh) > 0.45 ? Math.sign(s.sh) : 0; let id = '';
      if (lean && lean !== side) { if (side) id = 'steer'; side = lean; }
      deep = roll && s.tuck > 0.6 ? deep + 1 : 0; if (deep === 25) id = 'tuck';
      low = roll && s.low < -0.85 ? low + 1 : 0; if (low === 9) id = 'brake';
      if (s.state === 2 && !s.edging) { if (!s.turned) slid[s.style | 0]++; } else if (slid[0] + slid[1] + slid[2]) { const k = slid.indexOf(Math.max(...slid)); if (s.state === 0 && slid[k] >= 24 && !s.turned) id = LESSONS.find((q) => q.slide === k).id; slid = [0, 0, 0]; }
      return byId(id);
    },
  };
  return api;
}

const REST = 800, SHOWN = 7000, QUIET = 20000, HIT = 700; // ms between two runs of the ball; how long a path not asked for stays, and stays away; how long a hit shows
/** The path on the screen. where() = place() of thumb_ui.js, or null when one thumb is not in use. */
export function createLessons({ doc = document, root = doc.body, storage = null, where, onLearned = () => {} }) {
  const p = createProgress(storage), win = doc.defaultView, el = doc.createElement('div'); el.className = 'df-lesson'; el.setAttribute('aria-hidden', 'true');
  el.innerHTML = '<svg><path class="under"/><path class="line"/><path class="under tip"/><path class="line tip"/><circle class="under" r="13"/><circle class="line" r="13"/><circle class="ball" r="9"/></svg><b></b>';
  root.appendChild(el);
  const all = (s) => [...el.querySelectorAll(s)], lines = all('path:not(.tip)'), tips = all('.tip'), rings = all('circle:not(.ball)'), ball = el.querySelector('.ball'), name = el.querySelector('b'), still = win.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  let shown = null, key = '', path = null, t0 = 0, from = 0, rest = 0, hit = 0;
  const mark = () => { if (doc.body) doc.body.dataset.dfHints = p.hints ? 'on' : 'off'; };
  const hide = () => { if (shown) { el.classList.remove('on', 'hit'); delete el.dataset.id; shown = null; key = ''; } };
  function draw(q, deck, stance) {
    path = pathOf(q, deck, stance); const { pts } = path, [ex, ey] = pts[pts.length - 1], [px, py] = pts[pts.length - 2], a = Math.atan2(ey - py, ex - px), r = (d, k) => `${(ex + 15 * Math.cos(a + d) * k).toFixed(1)} ${(ey + 15 * Math.sin(a + d) * k).toFixed(1)}`;
    const line = `M${pts.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}`; for (const n of lines) n.setAttribute('d', line);
    for (const n of tips) n.setAttribute('d', `M${r(2.5, 1)}L${ex.toFixed(1)} ${ey.toFixed(1)}L${r(-2.5, 1)}`);
    for (const n of rings) { n.setAttribute('cx', pts[0][0].toFixed(1)); n.setAttribute('cy', pts[0][1].toFixed(1)); }
    name.textContent = q.name; const half = q.name.length * 5 + 8, low = ey >= Math.max(...pts.map((o) => o[1])) && ey > py, y = low ? ey + 24 : Math.min(...pts.map((o) => o[1])) - 24; name.style.transform = `translate(${Math.min(deck.W - half, Math.max(half, ex)).toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%)`;
  }
  mark();
  return {
    progress: p,
    get hints() { return p.hints; }, setHints(v) { p.setHints(v); mark(); if (!v) hide(); },
    practise(id) { p.pick(id); if (!p.hints) { p.setHints(true); mark(); } rest = 0; },
    event(type, a) { this.did(p.event(type, a)); },
    did(q) { if (!q) return; if (shown === q) { hit = win.performance.now() + HIT; el.classList.add('hit'); } const l = p.did(q.id); if (l) onLearned(l); },
    /** Once a drawn frame. open: in the open world, where a lesson nobody asked for may show too. */
    frame(s, { open = true } = {}) {
      const deck = where(), now = win.performance.now(); if (!deck || s.kind && s.kind !== 'skater') { hide(); return; }
      this.did(p.watch(s));
      if (now < hit) return; el.classList.remove('hit');
      let q = p.now; const picked = p.picked; if (!p.hints || !q || (!open && !picked) || s.state === 1 || s.state === 2 || s.state === 4) { hide(); return; }
      if ((s.speed || 0) < q.min - (shown === q ? 0.7 : 0)) { q = LESSONS[0]; if (!picked && p.done(q)) { hide(); return; } } // too slow for it: get going first. Someone who knows how sees the feet at the sides (thumb_ui.js)
      if (!picked && q !== LESSONS[0]) { if (now < rest) { hide(); return; } if (shown === q && now - from > SHOWN) { rest = now + QUIET; hide(); return; } }
      const k = [q.id, s.stance, deck.W, deck.H, Math.round(deck.top), ...(q.at === 'deck' && deck.held || [])].join();
      if (k !== key) { if (shown !== q) from = now; if (shown !== q || q.at !== 'deck') t0 = now; shown = q; key = k; draw(q, deck, s.stance || 1); el.dataset.id = q.id; el.classList.add('on'); }
      el.classList.toggle('dim', q.at === 'deck' ? !!deck.held : deck.busy); // a thumb is at it
      const t = still ? 0 : (now - t0) % (path.end + (q.hold || 0) + REST), [x, y] = along(path.pts, t);
      ball.setAttribute('cx', x.toFixed(1)); ball.setAttribute('cy', y.toFixed(1)); ball.style.opacity = t > path.end + (q.hold || 0) + 60 ? 0 : 1; // gone = let go
    },
    hide,
    destroy() { el.remove(); if (doc.body) delete doc.body.dataset.dfHints; },
  };
}
